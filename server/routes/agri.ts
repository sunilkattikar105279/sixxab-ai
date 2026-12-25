// SIXXAB Agri price desk: /api/agri.
// GET  (no sign-in)   → which states are open. Signed in: also your own group, lots and sales; for admins, all groups.
// GET  ?crop=<id>     → today's market prices for one crop. Approved groups in an open state, and admins.
// POST (signed in)    → { action: 'group' | 'lot' | 'withdraw' | 'sale' }; admins also 'checks' | 'group_review'
// core/agri-desk.ts holds every gate. Nothing here sends a message, charges a fee or moves money.
import { AgriError, AgriLimitError, actAgri, computeAgri, loadAgri, maySeePrices, viewAgri, type AgriWho } from '../../core/agri-desk.js';
import { AgriFeedError, cropPrices } from '../../core/agri-feed.js';
import { isAdmin } from '../../core/automation.js';
import type { Store } from '../../core/store.js';
import { HttpError, handle, json, readJson, requireUser, store as platformStore } from '../context.js';
import { claimHome, findHome } from './network.js';

const signedIn = (r: Request) => /^Bearer\s+\S/i.test(r.headers.get('authorization') ?? '');
async function caller(request: Request): Promise<{ store: Store; home: string | null; who: AgriWho | null }> {
  if (!signedIn(request)) { const s = platformStore(); return { store: s, home: await findHome(s), who: null }; }
  const { store, userId, orgId, label } = await requireUser(request), admin = isAdmin(label, process.env.ADMIN_EMAILS);
  return { store, home: admin ? await claimHome(store, orgId, label) : await findHome(store), who: { userId, label, admin } };
}

export const GET = handle(async (request) => {
  const { store, home, who } = await caller(request), desk = home ? await loadAgri(store, home) : computeAgri([]), crop = new URL(request.url).searchParams.get('crop');
  if (crop === null) return json(viewAgri(desk, who));
  if (!who) throw new HttpError(401, 'Please sign in');
  if (!maySeePrices(desk, who)) throw new HttpError(403, 'Prices open once your group is approved');
  try { return json(await cropPrices(crop)); } catch (e) { if (e instanceof AgriFeedError) throw new HttpError(503, e.message); throw e; }
});

export const POST = handle(async (request) => {
  if (!signedIn(request)) throw new HttpError(401, 'Please sign in');
  const b = await readJson<Record<string, unknown>>(request, 8_000), { store, home, who } = await caller(request);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  if (!home || !who) throw new HttpError(503, 'The price desk opens soon');
  try { await actAgri(store, home, who, b, async (crop) => (await cropPrices(crop)).prices); } catch (e) { if (e instanceof AgriError) throw new HttpError(e instanceof AgriLimitError ? 429 : 400, e.message); throw e; }
  return json({ ok: true, state: viewAgri(await loadAgri(store, home), who) });
});
