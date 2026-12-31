// SIXXAB Local: /api/local (core/local-desk.ts holds the gates; docs/local.md).
// GET  (no sign-in)  → which services are open. Signed in: also your own jobs and work; for SIXXAB admins, the board.
// POST (no sign-in)  → { action: 'enquiry', biz, area, name, phone, email, consent, ms, website } from a landing page.
// POST (signed in)   → { action: 'job' | 'partner' } with contact details, or 'stop' | 'finish'; admins also 'open' | 'stage' | 'assign' | 'partner_review'.
// Contact details go through the shared sector kit, so the six launch checks, consent, erasure and the CRM lead all apply.
import { isAdmin } from '../../core/automation.js';
import { business } from '../../core/local.js';
import { LocalError, actLocal, checkAsk, checkRequest, computeLocal, loadLocal, saveRequest, viewLocal, type LocalWho } from '../../core/local-desk.js';
import { LIMITS, SIGNED_IN_LIMITS, SectorError, takeEnquiry, type SectorStore } from '../../core/sector-kit.js';
import type { Store } from '../../core/store.js';
import { HttpError, handle, json, readJson, requireUser, store as platformStore } from '../context.js';
import { claimHome, findHome } from './network.js';
import { sectorStore } from './sector.js';

const MIN_FILL_MS = 2_500;
type Body = Record<string, unknown>;
const signedIn = (r: Request) => /^Bearer\s+\S/i.test(r.headers.get('authorization') ?? '');
async function caller(request: Request): Promise<{ store: Store; home: string | null; who: LocalWho | null }> {
  if (!signedIn(request)) { const s = platformStore(); return { store: s, home: await findHome(s), who: null }; }
  const { store, userId, orgId, label } = await requireUser(request), admin = isAdmin(label, process.env.ADMIN_EMAILS);
  return { store, home: admin ? await claimHome(store, orgId, label) : await findHome(store), who: { userId, label, admin } };
}
export interface Deps { store: Store; home: string; kit: SectorStore; who: LocalWho | null }
/** Saves the person's details where they can be erased, and makes the CRM lead. The words are ours, never free text. */
async function contact({ store, home, kit }: Deps, b: Body, area: string, role: string, extra = ''): Promise<string> {
  const x = business(b.biz)!;
  const { id } = await takeEnquiry(kit, { store, home }, {
    sector: 'local', region: 'in', role, name: b.name, phone: b.phone, email: b.email, lang: b.lang, consent: b.consent,
    need: `${x.name}, ${area}${extra}`, source: `local-${x.id}`,
  }, Date.now(), b.action === 'enquiry' ? LIMITS : SIGNED_IN_LIMITS);
  return id;
}

export const GET = handle(async (request) => {
  const { store, home, who } = await caller(request);
  return json(viewLocal(home ? await loadLocal(store, home) : computeLocal([]), who));
});

/** Everything a POST does, apart from finding out who is asking. Tests run this with stores in memory. */
export async function postLocal(deps: Deps, b: Body) {
  const { store, home, who } = deps;
  try {
    if (b.action === 'enquiry') {
      // A bot fills the hidden field: thank it and record nothing.
      if (b.website) return { ok: true };
      if (!(Number(b.ms) >= MIN_FILL_MS)) throw new HttpError(429, 'That was quick. Please check your details and send again.');
      const { area } = checkAsk(await loadLocal(store, home), b);
      await contact(deps, b, area, 'customer', b.parent === true ? ', asked by a parent or guardian' : '');
      return { ok: true };
    }
    if (!who) throw new HttpError(401, 'Please sign in');
    if (b.action === 'job' || b.action === 'partner') {
      const record = checkRequest(await loadLocal(store, home), who, b);
      const size = 'size' in record ? `, size ${record.size}, ${record.slot.toLowerCase()}` : `, ${record.people} people`;
      const ref = await contact(deps, b, record.area, b.action === 'job' ? 'customer' : 'partner', size);
      // If this fails, the person is still on the owner's list, where they can be called back or erased.
      await saveRequest(store, home, who, b.action, record, ref);
    } else await actLocal(store, home, who, b);
  } catch (e) { if (e instanceof LocalError || e instanceof SectorError) throw new HttpError(e.status, e.message); throw e; }
  return { ok: true, state: viewLocal(await loadLocal(store, home), who) };
}

export const POST = handle(async (request) => {
  const b = await readJson<Body>(request, 8_000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  const { store, home, who } = await caller(request);
  if (!home) throw new HttpError(503, 'SIXXAB Local opens soon');
  return json(await postLocal({ store, home, who, kit: sectorStore() }, b));
});
