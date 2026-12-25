// SIXXAB Tech: /api/tech.
// GET  (no sign-in) → which countries and income streams are open. With a sign-in: also your own records; for admins, everything.
// POST (signed in)  → { action: 'company' | 'brief' | 'proposal' | 'choose' | 'accept' | 'bench' | 'bench_hide' | 'bench_ask' | 'post' }
// POST (admin)      → { action: 'settings' | 'company_review' | 'brief_review' | 'invoice' | 'post_review' | 'leads' | 'lead' }
// core/tech-store.ts holds every gate. Nothing here sends a message or moves money.
import { isAdmin } from '../../core/automation.js';
import { TechError, TechLimitError, actTech, computeTech, loadTech, viewTech, type TechWho } from '../../core/tech-store.js';
import type { Store } from '../../core/store.js';
import { HttpError, handle, json, readJson, requireUser, store as platformStore } from '../context.js';
import { claimHome, findHome } from './network.js';

const todayIndia = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const signedIn = (r: Request) => /^Bearer\s+\S/i.test(r.headers.get('authorization') ?? '');

async function caller(request: Request): Promise<{ store: Store; home: string | null; who: TechWho | null }> {
  if (!signedIn(request)) { const s = platformStore(); return { store: s, home: await findHome(s), who: null }; }
  const { store, userId, orgId, label } = await requireUser(request), admin = isAdmin(label, process.env.ADMIN_EMAILS);
  return { store, home: admin ? await claimHome(store, orgId, label) : await findHome(store), who: { userId, orgId, label, admin } };
}

export const GET = handle(async (request) => {
  const { store, home, who } = await caller(request), today = todayIndia();
  return json(viewTech(home ? await loadTech(store, home) : computeTech([]), who, today));
});

export const POST = handle(async (request) => {
  if (!signedIn(request)) throw new HttpError(401, 'Please sign in');
  const b = await readJson<Record<string, unknown>>(request, 16_000), { store, home, who } = await caller(request), today = todayIndia();
  if (!home || !who) throw new HttpError(503, 'SIXXAB Tech opens soon');
  try { await actTech(store, home, who, b, today); } catch (e) { if (e instanceof TechError) throw new HttpError(e instanceof TechLimitError ? 429 : 400, e.message); throw e; }
  return json({ ok: true, state: viewTech(await loadTech(store, home), who, today) });
});
