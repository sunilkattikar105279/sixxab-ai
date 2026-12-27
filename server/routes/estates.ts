// SIXXAB Estates: /api/estates.
// GET  (no sign-in)  → what is open, approved homes, consent wording. With a sign-in: also your own records; for admins, everything.
// POST (no sign-in)  → { action: 'need' | 'withdraw' }
// POST (signed in)   → { action: 'listing' | 'claim' | 'partner' | 'firm' }
// Agencies: ?desk=agency (signed in) opens the caller's own agency desk, stored in the caller's own workspace, once SIXXAB switched it
// on. ?agency=<slug> (no sign-in) is that agency's public page and form. 'agency' asks for a desk; 'agency_review' is SIXXAB only.
// An agency's staff, added by its owner, open the same desk but cannot change its settings or its staff.
// POST (admin)       → { action: 'settings' | 'review' | 'supplier' | 'deal' | 'import' | 'companies' | 'contact' | 'tenancy' | 'rent' | 'job' | 'repair' | 'staff' }. A person decides each; core/estates.ts holds the gates.
import { isAdmin } from '../../core/automation.js';
import {
  EstatesError, EstatesLimitError, addAgency, addClaim, addListing, addNeed, addPartner, loadEstates, memberView, publicView, reviewAgency, reviewRecord, agencyOpen, eraseNeed, saveDeal, saveSettings, saveSupplier, withdrawNeed,
} from '../../core/estates.js';
import { addCompanies, addFirm, addRent, importLeads, logContact, saveJob, saveRepair, saveStaff, saveTenancy } from '../../core/estates-ops.js';
import type { Store } from '../../core/store.js';
import { HttpError, handle, json, readJson, requireUser, store as platformStore } from '../context.js';
import { CHECK_NAME, type Region } from '../../core/sector-kit.js';
import { claimHome, findHome } from './network.js';
import { sectorStore } from './sector.js';

/** SIXXAB's own Estates opens in Maharashtra only once the shared launch checks there are all ticked (platform standard, Wave 3).
 *  An unreachable database reads as closed. Tests swap the lookup. */
let regionLookup = async (): Promise<Region | null> => (await sectorStore().regions('estates')).find((r) => r.region === 'in-mh') ?? null;
export const setRegionLookup = (f: () => Promise<Region | null>) => { regionLookup = f; };
const mhRegion = async (): Promise<Region | null> => { try { return await regionLookup(); } catch { return null; } };

// The business day in India, where every agreement and registration date is read.
const todayIndia = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const signedIn = (r: Request) => /^Bearer\s+\S/i.test(r.headers.get('authorization') ?? '');
export interface Caller { userId: string; orgId: string; label: string; admin: boolean }
export interface Desk { home: string; admin: boolean; owner?: boolean; agency: { name: string; slug: string; plan: string; until: string } | null }

async function caller(request: Request): Promise<{ store: Store; home: string | null; who: Caller | null }> {
  if (!signedIn(request)) { const s = platformStore(); return { store: s, home: await findHome(s), who: null }; }
  const { store, userId, orgId, label } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  return { store, home: admin ? await claimHome(store, orgId, label) : await findHome(store), who: { userId, orgId, label, admin } };
}

/** Which desk a request is for. An agency desk is only ever the caller's own workspace, or the public side of an open agency. */
export async function resolveDesk(store: Store, home: string, who: Caller | null, params: URLSearchParams, today = todayIndia()): Promise<Desk> {
  const slug = params.get('agency'), own = params.get('desk') === 'agency';
  if (!slug && !own) return { home, admin: who?.admin ?? false, agency: null };
  if (own && !who) throw new HttpError(401, 'Please sign in');
  const { agencies } = await loadEstates(store, home);
  const open = agencies.filter((x) => x.status === 'approved');
  const a = own ? open.find((x) => x.orgId === who!.orgId) ?? open.find((x) => onStaff(x, who!) && agencyOpen(x, today)) : open.find((x) => x.slug === slug);
  if (!agencyOpen(a, today)) throw new HttpError(own ? 403 : 404, own ? 'Your agency desk is not open' : 'This agency page is not open');
  return { home: a.orgId, admin: own, owner: own && a.orgId === who!.orgId, agency: { name: a.name, slug: a.slug, plan: own ? a.plan : '', until: own ? a.until : '' } };
}

const onStaff = (a: { staff: string[] }, who: Caller) => a.staff.includes(who.label.toLowerCase());

export async function view(store: Store, home: string, who: Caller | null, desk: Desk = { home, admin: who?.admin ?? false, agency: null }, today = todayIndia()) {
  const s = await loadEstates(store, desk.home);
  const root = !desk.agency ? s : who ? await loadEstates(store, home) : null;
  const mh = desk.agency ? null : await mhRegion();
  if (!desk.agency) s.settings.region = !!mh?.open;
  const mine = who ? root!.agencies.filter((a) => a.orgId === who.orgId).pop() ?? root!.agencies.find((a) => a.status === 'approved' && onStaff(a, who)) ?? null : null;
  const agency = mine && who && mine.orgId !== who.orgId ? { ...mine, staff: [], phone: '', by: '' } : mine;
  return { ...publicView(s, today), desk: desk.agency && { ...desk.agency, owner: desk.owner ?? false }, admin: desk.admin, me: who ? { ...memberView(s, who.userId, today), agency } : null, all: desk.admin ? s : null, ...(desk.admin && !desk.agency ? { mh: { open: !!mh?.open, checks: mh?.checks ?? null, changedBy: mh?.changedBy ?? null, changedAt: mh?.changedAt ?? null, names: CHECK_NAME } } : {}) };
}

export async function act(store: Store, root: string, who: Caller | null, b: Record<string, unknown>, desk: Desk = { home: root, admin: who?.admin ?? false, agency: null }, today = todayIndia()): Promise<Record<string, unknown>> {
  const home = desk.home;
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
    if (b.action === 'firm') { await addFirm(store, home, who, b); return { ok: true }; }
    if (b.action === 'agency') { await addAgency(store, root, who, b); return { ok: true }; }
    if (b.action === 'agency_review') {
      if (!who.admin || desk.agency) throw new HttpError(403, 'SIXXAB admins only');
      await reviewAgency(store, root, b, who.label, today);
      return { ok: true };
    }
    if (!desk.admin) throw new HttpError(403, 'Admins only');
    if (desk.agency && !desk.owner && (b.action === 'settings' || b.action === 'staff')) throw new HttpError(403, 'Only the agency owner can change this');
    if (b.action === 'erase_need') return { ok: true, erased: await eraseNeed(store, home, b.id, who.label) };
    if (b.action === 'import') return { ok: true, ...(await importLeads(store, home, b, who.label)) };
    if (b.action === 'companies') return { ok: true, ...(await addCompanies(store, home, b, who.label)) };
    if (b.action === 'contact') await logContact(store, home, b, who.label);
    else if (b.action === 'tenancy') await saveTenancy(store, home, b, who.label);
    else if (b.action === 'job') await saveJob(store, home, b, who.label);
    else if (b.action === 'rent') await addRent(store, home, b, who.label);
    else if (b.action === 'repair') await saveRepair(store, home, b, who.label);
    else if (b.action === 'staff') { if (!desk.agency) throw new HttpError(400, 'Staff belong to an agency desk'); await saveStaff(store, root, home, b, who.label); }
    else if (b.action === 'settings') await saveSettings(store, home, b, who.label, desk.agency ? true : !!(await mhRegion())?.open);
    else if (b.action === 'review') await reviewRecord(store, home, b.kind, b.id, b.status, who.label, today);
    else if (b.action === 'supplier') await saveSupplier(store, home, b, who.label);
    else if (b.action === 'deal') await saveDeal(store, home, b, who.label, today, desk.agency ? true : !!(await mhRegion())?.open);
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
  return json(await view(store, home, who, await resolveDesk(store, home, who, new URL(request.url).searchParams)));
});

export const POST = handle(async (request) => {
  const b = await readJson<Record<string, unknown>>(request, 16_000);
  const { store, home, who } = await caller(request);
  if (!home) throw new HttpError(503, 'SIXXAB Estates opens soon');
  const desk = await resolveDesk(store, home, who, new URL(request.url).searchParams);
  const out = await act(store, home, who, b, desk);
  return json(who ? { ...out, state: await view(store, home, who, desk) } : out);
});
