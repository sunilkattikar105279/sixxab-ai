// SIXXAB Bazaar desks: /api/bazaar. Signed-in people only; there is no public form here (enquiries use /api/sector).
// GET  → the caller's desks and the chosen one (?desk=<id>); for SIXXAB admins also desks, orders, launch checks and the log.
// POST → { action, desk, ... } see core/bazaar-desk.ts. Returns the new state. Launch checks are changed through /api/sector.
import { isAdmin } from '../../core/automation.js';
import { act, view, type Who } from '../../core/bazaar-desk.js';
import { BazaarError, BazaarRestStore, type BazaarStore, type Row } from '../../core/bazaar-store.js';
import { HttpError, handle, json, normalizeSupabaseUrl, readJson, requireUser } from '../context.js';

export function bazaarStore(env: Record<string, string | undefined> = process.env): BazaarStore {
  const url = normalizeSupabaseUrl(env.SUPABASE_URL), key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new HttpError(503, 'The SIXXAB Bazaar database is not set up yet');
  return new BazaarRestStore(url, key);
}
async function whoIs(request: Request): Promise<Who> {
  const { label } = await requireUser(request);
  return { email: label.toLowerCase(), admin: isAdmin(label, process.env.ADMIN_EMAILS) };
}
/** Refusals reach the person as written; anything else becomes the plain 500 in handle(). */
async function told<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { if (e instanceof BazaarError) throw new HttpError(e.status, e.message); throw e; }
}

export const GET = handle(async (request) => {
  const who = await whoIs(request);
  return json(await told(() => view(bazaarStore(), who, new URL(request.url).searchParams.get('desk'))));
});

export const POST = handle(async (request) => {
  const who = await whoIs(request), b = await readJson<Row>(request, 16_000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  return json(await told(async () => { const s = bazaarStore(); await act(s, who, b); return { ok: true, state: await view(s, who, typeof b.desk === 'string' ? b.desk : null) }; }));
});
