// Loads the ten dummy SIXXAB Brands users into a STAGING Supabase project, never production.
// Usage (from the repo root):
//   node --import tsx scripts/seed-staging.ts --dry-run          # prints what it would create, touches nothing
//   SEED_TARGET=staging STAGING_SUPABASE_URL=https://<ref>.supabase.co STAGING_SUPABASE_SERVICE_ROLE_KEY=... \
//   STAGING_SEED_PASSWORD=... node --import tsx scripts/seed-staging.ts --project-ref=<ref>
// Safety: it runs only with SEED_TARGET=staging, with its own STAGING_* variable names (so production values set
// as SUPABASE_* are never picked up), with --project-ref matching the URL, and refuses a URL equal to SUPABASE_URL.
// Every user has a reserved example.com address, so no mail can reach a real person. Payments are test-mode records
// only: no provider is called and no plan is set. Running it twice is safe: existing users are reused.
import { SupabaseStore } from '../core/supabase-store.js';
import { saveBrandStart, recordBrandSignup, recordBrandMilestone } from '../core/brandstart.js';
import { getBrandPlan, recordBrandPayment, recordBrandCancellation, loadBrandBilling } from '../core/brandplans.js';
import { PERSONAS, isDummyEmail, type BrandPersona } from '../tests/support/brand-personas.js';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const ref = process.argv.slice(2).find((a) => a.startsWith('--project-ref='))?.split('=')[1] ?? '';
const founders = PERSONAS.filter((p) => !p.anonymous);

function plan(p: BrandPersona): string {
  const bits = [`${p.id} ${p.email}`, `page ${p.page}`, p.plan === 'free' ? 'free' : `${p.plan} test payment by ${p.provider}`];
  if (p.billing === 'cancels') bits.push('then cancelled');
  if (p.milestones?.length) bits.push(`milestones ${p.milestones.join(', ')}`);
  if (p.admin) bits.push('admin (add the address to ADMIN_EMAILS on staging)');
  return bits.join(' · ');
}

if (dryRun) {
  console.log('Dry run: nothing is created.');
  for (const p of founders) console.log(`- ${plan(p)}`);
  process.exit(0);
}

const fail = (msg: string): never => { console.error(`Refusing to seed: ${msg}`); process.exit(1); };
if (process.env.SEED_TARGET !== 'staging') fail('set SEED_TARGET=staging.');
const url = (process.env.STAGING_SUPABASE_URL ?? '').replace(/\/+$/, '');
const key = process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY ?? '';
const password = process.env.STAGING_SEED_PASSWORD ?? '';
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) fail('STAGING_SUPABASE_URL must look like https://<ref>.supabase.co.');
if (!ref || url !== `https://${ref}.supabase.co`) fail('--project-ref=<ref> must match STAGING_SUPABASE_URL.');
if (process.env.SUPABASE_URL && process.env.SUPABASE_URL.replace(/\/+$/, '') === url) fail('the staging URL is the same as SUPABASE_URL.');
if (!key) fail('STAGING_SUPABASE_SERVICE_ROLE_KEY is missing.');
if (password.length < 12) fail('STAGING_SEED_PASSWORD must be at least 12 characters.');
for (const p of founders) if (!isDummyEmail(p.email)) fail(`${p.id} does not have a dummy address.`);

const headers = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };

/** Finds or creates the auth user for a dummy address (email confirmed, so no mail is sent). */
async function userFor(p: BrandPersona): Promise<string> {
  const created = await fetch(`${url}/auth/v1/admin/users`, { method: 'POST', headers, body: JSON.stringify({ email: p.email, password, email_confirm: true, user_metadata: { test_user: true, persona: p.id } }) });
  if (created.ok) return String((await created.json()).id);
  for (let page = 1; page <= 20; page++) {
    const res = await fetch(`${url}/auth/v1/admin/users?page=${page}&per_page=200`, { headers });
    if (!res.ok) throw new Error(`Listing users failed (${res.status})`);
    const users = ((await res.json()).users ?? []) as { id: string; email?: string }[];
    const found = users.find((u) => u.email === p.email);
    if (found) return found.id;
    if (users.length < 200) break;
  }
  throw new Error(`Could not create ${p.email} (${created.status})`);
}

const store = new SupabaseStore(url, key);
for (const p of founders) {
  const userId = await userFor(p);
  const orgId = (await store.orgForUser(userId)) ?? (await store.provisionWorkspace(userId, p.name));
  if (p.brandStart) await saveBrandStart(store, orgId, p.brandStart, p.email);
  if (!p.admin) await recordBrandSignup(store, orgId, p.page, p.email);
  if (p.plan !== 'free') {
    const bp = getBrandPlan(p.plan)!;
    const usd = p.currency === 'USD';
    const sub = `seed_${p.id}`;
    await recordBrandPayment(store, orgId, { provider: p.provider!, ref: sub, subscriptionId: sub, planId: bp.id, amount: usd ? bp.priceUsd : bp.priceInr, currency: usd ? 'USD' : 'INR', mode: 'test', kind: 'first', payer: p.email }, 'seed');
    if (p.billing === 'cancels' && (await loadBrandBilling(store, orgId)).subscription?.status !== 'cancelled') await recordBrandCancellation(store, orgId, p.provider!, sub, 'seed');
  }
  for (const m of p.milestones ?? []) await recordBrandMilestone(store, orgId, m, p.email);
  console.log(`seeded ${plan(p)}`);
}
console.log(`Done: ${founders.length} dummy users on ${url}. Sign in with any of them and STAGING_SEED_PASSWORD.`);
