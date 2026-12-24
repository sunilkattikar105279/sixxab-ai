// SIXXAB Estates: /api/estates.
// GET  (no sign-in)  → what is open, approved homes, consent wording. With a sign-in: also your own records; for admins, everything.
// POST (no sign-in)  → { action: 'need' | 'withdraw' }
// POST (signed in)   → { action: 'listing' | 'claim' | 'partner' }
// POST (admin)       → { action: 'settings' | 'review' | 'supplier' | 'deal' }. A person decides each; core/estates.ts holds the gates.
import { isAdmin } from '../../core/automation.js';
import {
  EstatesError, EstatesLimitError, addClaim, addListing, addNeed, addPartner, loadEstates, memberView, publicView, reviewRecord, saveDeal, saveSettings, saveSupplier, withdrawNeed,
} from '../../core/estates.js';
import type { Store } from '../../core/store.js';
import { HttpError, handle, json, readJson, requireUser, store as platformStore } from '../context.js';
import { claimHome, findHome } from './network.js';

// The business day in India, where every agreement and registration date is read.
const todayIndia = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const signedIn = (r: Request) => /^Bearer\s+\S/i.test(r.headers.get('authorization') ?? '');
export interface Caller { userId: string; label: string; admin: boolean }

async function caller(request: Request): Promise<{ store: Store; home: string | null; who: Caller | null }> {
  if (!signedIn(request)) { const s = platformStore(); return { store: s, home: await findHome(s), who: null }; }
  const { store, userId, orgId, label } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  return { store, home: admin ? await claimHome(store, orgId, label) : await findHome(store), who: { userId, label, admin } };
}

export async function view(store: Store, home: string, who: Caller | null, today = todayIndia()) {
  const s = await loadEstates(store, home);
  return { ...publicView(s, today), admin: who?.admin ?? false, me: who ? memberView(s, who.userId, today) : null, all: who?.admin ? s : null };
}

export async function act(store: Store, home: string, who: Caller | null, b: Record<string, unknown>, today = todayIndia()): Promise<Record<string, unknown>> {
  try {
    if (b.action === 'need') {
      if (b.website) return { ok: true }; // a bot filled the hidden field: record nothing
      return { ok: true, id: (await addNeed(store, home, b, who?.userId ?? '')).id };
    }
    if (b.action === 'withdraw') { await withdrawNeed(store, home, b.id); return { ok: true }; }
    if (!who) throw new HttpError(401, 'Please sign in');
    if (b.action === 'listing') { await addListing(store, home, who, b); return { ok: true }; }
    if (b.action === 'claim') { await addClaim(store, home, who, b); return { ok: true }; }
    if (b.action === 'partner') { await addPartner(store, home, who, b, today); return { ok: true }; }
    if (!who.admin) throw new HttpError(403, 'Admins only');
    if (b.action === 'settings') await saveSettings(store, home, b, who.label);
    else if (b.action === 'review') await reviewRecord(store, home, b.kind, b.id, b.status, who.label, today);
    else if (b.action === 'supplier') await saveSupplier(store, home, b, who.label);
    else if (b.action === 'deal') await saveDeal(store, home, b, who.label, today);
    else throw new HttpError(400, 'Unknown action');
    return { ok: true };
  } catch (e) {
    if (e instanceof EstatesError) throw new HttpError(e instanceof EstatesLimitError ? 429 : 400, e.message);
    throw e;
  }
}

export const GET = handle(async (request) => {
  const { store, home, who } = await caller(request);
  if (!home) return json({ open: { homes: false, projects: false }, agentNo: '', consentText: '', listings: [], admin: who?.admin ?? false, me: null, all: null });
  return json(await view(store, home, who));
});

export const POST = handle(async (request) => {
  const b = await readJson<Record<string, unknown>>(request, 8_000);
  const { store, home, who } = await caller(request);
  if (!home) throw new HttpError(503, 'SIXXAB Estates opens soon');
  const out = await act(store, home, who, b);
  return json(who ? { ...out, state: await view(store, home, who) } : out);
});
