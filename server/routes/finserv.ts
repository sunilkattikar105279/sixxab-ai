// SIXXAB Finserv: /api/finserv, the adviser desk. Records live in finserv_ tables of the main
// Supabase project (sample pilot), or in a separate project when FINSERV_SUPABASE_* is set (needed before real people).
// GET  (signed in)   → the caller's desks and the chosen one (?desk=<id>); for SIXXAB admins also desks, launch checks and the log.
// POST (signed in)   → { action, desk, ... } see core/finserv-desk.ts. Returns the new state.
// POST (no sign-in)  → { action: 'withdraw', code } only. There is no public request form yet (docs/finserv.md).
import { isAdmin } from '../../core/automation.js';
import { act, view, withdraw, type Who } from '../../core/finserv-desk.js';
import { FinservError, FinservRestStore, type FinservStore, type Row } from '../../core/finserv-store.js';
import { HttpError, handle, json, normalizeSupabaseUrl, readJson, requireUser } from '../context.js';

const MAX_BYTES = 16_000;

export function finservStore(env: Record<string, string | undefined> = process.env): FinservStore {
  const own = [env.FINSERV_SUPABASE_URL, env.FINSERV_SUPABASE_SERVICE_ROLE_KEY].map((v) => v?.trim());
  // One without the other is a mistake: falling back to the main project would put records in the wrong place.
  if (!own[0] !== !own[1]) throw new HttpError(503, 'Set both FINSERV_SUPABASE_URL and FINSERV_SUPABASE_SERVICE_ROLE_KEY, or neither');
  const url = normalizeSupabaseUrl(own[0] || env.SUPABASE_URL), key = own[1] || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new HttpError(503, 'The SIXXAB Finserv database is not set up yet');
  return new FinservRestStore(url, key);
}
/** In the main project every sixxab.ai function holds the key to these tables, so it stays sample-only: India cannot open. */
export function sharedDatabase(env: Record<string, string | undefined> = process.env): boolean {
  const own = env.FINSERV_SUPABASE_URL?.trim();
  return !own || normalizeSupabaseUrl(own) === normalizeSupabaseUrl(env.SUPABASE_URL);
}

async function whoIs(request: Request): Promise<Who> {
  const { label } = await requireUser(request);
  return { email: label.toLowerCase(), admin: isAdmin(label, process.env.ADMIN_EMAILS) };
}
/** Refusals reach the person as written; anything else becomes the plain 500 in handle(). */
async function told<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { if (e instanceof FinservError) throw new HttpError(e.status, e.message); throw e; }
}

export const GET = handle(async (request) => {
  const who = await whoIs(request);
  return json(await told(() => view(finservStore(), who, new URL(request.url).searchParams.get('desk'))));
});

export const POST = handle(async (request) => {
  const b = await readJson<Row>(request, MAX_BYTES);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  if (b.action === 'withdraw') return json({ ok: true, ...(await told(() => withdraw(finservStore(), b))) });
  const who = await whoIs(request);
  if (b.action === 'open' && b.on === true && who.admin && sharedDatabase()) throw new HttpError(409, 'Real people need a separate SIXXAB Finserv database first. This one is for samples.');
  return json(await told(async () => {
    const s = finservStore(), out = await act(s, who, b);
    return { ok: true, ...out, state: await view(s, who, typeof b.desk === 'string' ? b.desk : null) };
  }));
});
