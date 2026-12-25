// SIXXAB Health: /api/care (/api/health is the uptime check). Records live in their own Supabase project.
// GET  (signed in)   → the caller's desks and the chosen one (?desk=<id>); for SIXXAB admins also launch checks and orders.
// POST (signed in)   → { action, desk, ... } see core/health-desk.ts. Returns the new state.
// POST (no sign-in)  → { action: 'withdraw', code } only. There is no public enquiry form yet (docs/health.md).
import { isAdmin } from '../../core/automation.js';
import { act, view, withdraw, type Who } from '../../core/health-desk.js';
import { HealthError, HealthRestStore, type HealthStore, type Row } from '../../core/health-store.js';
import { HttpError, handle, json, normalizeSupabaseUrl, readJson, requireUser } from '../context.js';

export function healthStore(env: Record<string, string | undefined> = process.env): HealthStore {
  const url = normalizeSupabaseUrl(env.HEALTH_SUPABASE_URL), key = env.HEALTH_SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new HttpError(503, 'The SIXXAB Health database is not set up yet');
  // Health records must never land in the main project, whose log cannot be erased.
  if (url === normalizeSupabaseUrl(env.SUPABASE_URL)) throw new HttpError(503, 'SIXXAB Health needs its own database');
  return new HealthRestStore(url, key);
}

async function whoIs(request: Request): Promise<Who> {
  const { label } = await requireUser(request);
  return { email: label.toLowerCase(), admin: isAdmin(label, process.env.ADMIN_EMAILS) };
}
/** Refusals reach the person as written; anything else becomes the plain 500 in handle(). */
async function told<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { if (e instanceof HealthError) throw new HttpError(e.status, e.message); throw e; }
}

export const GET = handle(async (request) => {
  const who = await whoIs(request);
  return json(await told(() => view(healthStore(), who, new URL(request.url).searchParams.get('desk'))));
});

export const POST = handle(async (request) => {
  const b = await readJson<Row>(request, 16_000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  if (b.action === 'withdraw') return json({ ok: true, ...(await told(() => withdraw(healthStore(), b))) });
  const who = await whoIs(request);
  return json(await told(async () => { const s = healthStore(), out = await act(s, who, b); return { ok: true, ...out, state: await view(s, who, typeof b.desk === 'string' ? b.desk : null) }; }));
});
