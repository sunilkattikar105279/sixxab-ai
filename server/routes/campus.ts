// SIXXAB Campus: /api/campus.
// GET  (no sign-in) → whether the forms are open. With a sign-in: also your own records; for admins, everything.
// POST (signed in)  → { action: 'request' | 'agree' | 'withdraw' | 'partner' | 'interest' }
// POST (admin)      → { action: 'settings' | 'stage' | 'offer' | 'partner_review' | 'fee' }
// core/campus-store.ts holds every gate. Nothing here sends a message or moves money.
import { isAdmin } from '../../core/automation.js';
import { CampusError, CampusLimitError, actCampus, computeCampus, loadCampus, viewCampus, type CampusWho } from '../../core/campus-store.js';
import type { Store } from '../../core/store.js';
import { HttpError, handle, json, readJson, requireUser, store as platformStore } from '../context.js';
import { claimHome, findHome } from './network.js';

const signedIn = (r: Request) => /^Bearer\s+\S/i.test(r.headers.get('authorization') ?? '');

async function caller(request: Request): Promise<{ store: Store; home: string | null; who: CampusWho | null }> {
  if (!signedIn(request)) { const s = platformStore(); return { store: s, home: await findHome(s), who: null }; }
  const { store, userId, orgId, label } = await requireUser(request), admin = isAdmin(label, process.env.ADMIN_EMAILS);
  return { store, home: admin ? await claimHome(store, orgId, label) : await findHome(store), who: { userId, orgId, label, admin } };
}

export const GET = handle(async (request) => {
  const { store, home, who } = await caller(request);
  return json(viewCampus(home ? await loadCampus(store, home) : computeCampus([]), who));
});

export const POST = handle(async (request) => {
  if (!signedIn(request)) throw new HttpError(401, 'Please sign in');
  const b = await readJson<Record<string, unknown>>(request, 8_000), { store, home, who } = await caller(request);
  if (!home || !who) throw new HttpError(503, 'SIXXAB Campus opens soon');
  try { await actCampus(store, home, who, b); } catch (e) { if (e instanceof CampusError) throw new HttpError(e instanceof CampusLimitError ? 429 : 400, e.message); throw e; }
  return json({ ok: true, state: viewCampus(await loadCampus(store, home), who) });
});
