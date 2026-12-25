// SIXXAB Campus: /api/campus.
// GET  (no sign-in) → whether the forms are open. With a sign-in: also your own records; for admins, everything.
// POST (signed in)  → { action: 'request' | 'agree' | 'withdraw' | 'partner' | 'interest' | 'erase_me' }
// POST (admin)      → { action: 'settings' | 'stage' | 'offer' | 'partner_review' | 'fee' | 'erase' }
// core/campus-store.ts holds every gate. The only email is an alert to SIXXAB admins, without personal details.
import { isAdmin } from '../../core/automation.js';
import { CampusError, CampusLimitError, actCampus, campusAlert, loadCampus, viewCampus, type CampusWho } from '../../core/campus-store.js';
import { alertRecipients } from '../../core/notify.js';
import { SectorError } from '../../core/sector-kit.js';
import type { Store } from '../../core/store.js';
import { HttpError, handle, json, readJson, requireUser, store as platformStore } from '../context.js';
import { mailEnabled, sendMail } from '../mail.js';
import { claimHome, findHome } from './network.js';
import { sectorStore } from './sector.js';

const signedIn = (r: Request) => /^Bearer\s+\S/i.test(r.headers.get('authorization') ?? '');

async function caller(request: Request): Promise<{ store: Store; home: string | null; who: CampusWho | null }> {
  if (!signedIn(request)) { const s = platformStore(); return { store: s, home: await findHome(s), who: null }; }
  const { store, userId, orgId, label } = await requireUser(request), admin = isAdmin(label, process.env.ADMIN_EMAILS);
  return { store, home: admin ? await claimHome(store, orgId, label) : await findHome(store), who: { userId, orgId, label, admin } };
}

/** Refusals reach the person as written; anything else becomes the plain 500 in handle(). */
async function told<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) {
    if (e instanceof CampusError) throw new HttpError(e instanceof CampusLimitError ? 429 : 400, e.message);
    if (e instanceof SectorError) throw new HttpError(e.status, e.message);
    throw e;
  }
}
const alertsOn = (who: CampusWho | null) => (who?.admin ? { alerts: mailEnabled(process.env) && alertRecipients(process.env).length > 0 } : {});

export const GET = handle(async (request) => {
  const { store, home, who } = await caller(request);
  return json(await told(async () => ({ ...viewCampus(await loadCampus(store, home, sectorStore()), who), ...alertsOn(who) })));
});

export const POST = handle(async (request) => {
  if (!signedIn(request)) throw new HttpError(401, 'Please sign in');
  const b = await readJson<Record<string, unknown>>(request, 8_000), { store, home, who } = await caller(request);
  if (!home || !who) throw new HttpError(503, 'SIXXAB Campus opens soon');
  return json(await told(async () => {
    const kit = sectorStore(); await actCampus(store, home, kit, who, b);
    const desk = await loadCampus(store, home, kit), alert = campusAlert(String(b.action), desk.c, alertRecipients(process.env), new URL('/campus#desk', request.url).href);
    if (alert) await sendMail(alert, process.env, fetch); // never throws: a failed alert does not lose the request
    return { ok: true, state: { ...viewCampus(desk, who), ...alertsOn(who) } };
  }));
});
