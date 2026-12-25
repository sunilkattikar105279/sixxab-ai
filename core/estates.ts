// SIXXAB Estates (sixxab.ai/estates): needs, homes, builders, channel partners and deals for Maharashtra.
// Records are audit events in the network home org, so no new tables are needed. The gates live here, on the server:
// an AI agent or a browser can't move a deal past a check that has not been met.
import { CURRENCIES, type FirmKind } from './estates-build.js';
import { AGENT_NO as AGENT, agentValid } from './estates-agents.js';
import { LEAD_EVENT, recordEnquiry } from './leads.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class EstatesError extends Error {}
export class EstatesLimitError extends EstatesError {}

export const ESTATES_EVENTS = [
  'estates.settings', 'estates.need', 'estates.need_withdraw', 'estates.listing', 'estates.listing_status', 'estates.claim', 'estates.claim_status',
  'estates.partner', 'estates.partner_status', 'estates.supplier', 'estates.deal', 'estates.agency', 'estates.agency_status',
  'estates.contact', 'estates.tenancy', 'estates.rent', 'estates.repair', 'estates.staff', 'estates.company', 'estates.firm', 'estates.firm_status', 'estates.job'] as const;
export const SUPPLIER_STAGES = ['found', 'checked', 'contacted', 'meeting', 'agreement_sent', 'partner', 'not_now'] as const;
export const DEAL_STAGES = ['qualified', 'visit', 'negotiating', 'registered', 'fee_paid', 'lost'] as const;
export type SupplierStage = (typeof SUPPLIER_STAGES)[number];
export type DealStage = (typeof DEAL_STAGES)[number];
export type NeedRole = 'buyer' | 'renter' | 'investor' | 'build';
export type Review = 'pending' | 'approved' | 'declined';

export interface Settings {
  agentNo: string; agentExpiry: string; legal: boolean; privacy: boolean; gst: boolean; live: boolean;
  /** Set by the server, never saved: whether the shared Maharashtra launch checks are all ticked (platform standard, Wave 3). Unset means not checked here. */
  region?: boolean;
}
export interface Need { id: string; at: string; role: NeedRole; want: string; name: string; phone: string; email: string; source: string; userId: string; consentText: string; withdrawn: boolean }
export interface Listing { id: string; at: string; userId: string; by: string; kind: 'sale' | 'rent'; title: string; place: string; price: number; phone: string; status: Review }
export interface Claim { id: string; at: string; userId: string; by: string; reraId: string; company: string; supplierId: string; role: string; phone: string; status: Review }
export interface Partner { id: string; at: string; userId: string; by: string; name: string; agentNo: string; expiry: string; districts: string; phone: string; status: Review }
export interface Supplier { id: string; stage: SupplierStage; feePercent: number | null; agreementRef: string; at: string }
export interface Deal {
  id: string; at: string; needId: string; kind: 'project' | 'sale' | 'rent'; refId: string; supplierId: string; partnerId: string; stage: DealStage;
  value: number; feePercent: number; feeDisclosed: boolean; agreementNo: string;
}
/** A property agency with its own private desk. Its records live in its own workspace, never in SIXXAB's. */
export interface Agency { id: string; at: string; userId: string; orgId: string; by: string; name: string; slug: string; city: string; team: number; phone: string; status: Review; plan: string; until: string; staff: string[] }
/** One contact with a person who asked, logged by the team. */
export interface Contact { id: string; at: string; needId: string; kind: 'message' | 'call' | 'email' | 'visit' | 'no_answer'; note: string; next: string; by: string }
export interface Tenancy { id: string; at: string; place: string; tenant: string; phone: string; owner: string; rent: number; deposit: number; dueDay: number; start: string; end: string; agreementNo: string; policeDone: boolean; ended: boolean }
export interface Rent { id: string; at: string; tenancyId: string; amount: number; ref: string }
export interface Repair { id: string; at: string; tenancyId: string; what: string; urgent: boolean; done: boolean; cost: number }
/** A contractor, architect, engineer, interior or supply firm that asked to join. The public sees its name, kind and cities once approved. */
export interface Firm { id: string; at: string; userId: string; by: string; name: string; kind: FirmKind; cities: string; licence: string; web: string; phone: string; status: Review }
/** One construction job on a desk. It records money; it never moves it. */
export interface BuildJob { id: string; at: string; needId: string; client: string; phone: string; place: string; what: string; firm: string; contractRef: string; currency: (typeof CURRENCIES)[number]; value: number; paid: number; stagesDone: number; start: string; due: string; closed: boolean }
/** A developer, builder or investing company the team added by hand, with where it was found. Never a private person. */
export interface Company { id: string; at: string; name: string; kind: 'developer' | 'builder' | 'investor'; city: string; web: string; phone: string; email: string; source: string; by: string }
export const AGENCY_PLANS = ['pilot', 'solo', 'team', 'managed'] as const;
/** People who may open the desk on each plan, the owner included. */
export const AGENCY_SEATS: Record<(typeof AGENCY_PLANS)[number], number> = { pilot: 5, solo: 2, team: 10, managed: 25 };
export interface Estates { firms: Firm[]; jobs: BuildJob[]; companies: Company[]; contacts: Contact[]; tenancies: Tenancy[]; rents: Rent[]; repairs: Repair[]; agencies: Agency[]; settings: Settings; needs: Need[]; listings: Listing[]; claims: Claim[]; partners: Partner[]; suppliers: Supplier[]; deals: Deal[] }

export const CONSENT_BUILD = 'I agree that SIXXAB may contact me about this request and share it with matched contractors, architects and suppliers. I can withdraw at any time.';
export const CONSENT_TEXT = 'I agree that SIXXAB may contact me about this request and share it with matched sellers. I can withdraw at any time.';
export const MAX_FEE = 12;
const LIMITS = { perHour: 40, perDay: 250 };
export const PHONE = /^\+?[0-9][0-9 -]{8,16}$/;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RERA = /^P[A-Z]?[0-9]{11,13}$/;
/** Any state's project number, for a builder's claim only. Deals still need a MahaRERA number: we hold no other state's agent registration. */
const ANY_RERA = /^(?:P[A-Z]?[0-9]{11,13}|(?:TOR\/)?PRM\/KA\/RERA\/[0-9]{3,4}\/[0-9]{2,4}\/PR\/[0-9A-Z]{4,8}\/[0-9]{4,8})$/;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NONE: Settings = { agentNo: '', agentExpiry: '', legal: false, privacy: false, gst: false, live: false };

export const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const oneOf = <T extends string>(v: unknown, list: readonly T[], what: string): T => {
  if (!(list as readonly unknown[]).includes(v)) throw new EstatesError(`Pick a valid ${what}`);
  return v as T;
};
export const need = (ok: unknown, message: string): void => { if (!ok) throw new EstatesError(message); };
const contact = (phone: string, email = '') => {
  need(phone || email, 'Add a mobile number or an email address');
  need(!phone || PHONE.test(phone), 'That mobile number does not look right');
  need(!email || EMAIL.test(email), 'That email address does not look right');
};

/** Folds the event log, oldest first. The newest event for a record wins. */
export function computeEstates(events: AuditEvent[]): Estates {
  let settings = NONE;
  const needs = new Map<string, Need>(), listings = new Map<string, Listing>(), claims = new Map<string, Claim>();
  const partners = new Map<string, Partner>(), suppliers = new Map<string, Supplier>(), deals = new Map<string, Deal>(), agencies = new Map<string, Agency>();
  const contacts = new Map<string, Contact>(), tenancies = new Map<string, Tenancy>(), rents = new Map<string, Rent>(), repairs = new Map<string, Repair>(), companies = new Map<string, Company>(), firms = new Map<string, Firm>(), jobs = new Map<string, BuildJob>();
  const review = (m: Map<string, { status: Review }>, d: Record<string, unknown>) => { const x = m.get(String(d.id)); if (x) x.status = d.status as Review; };
  for (const e of events) {
    const d = (e.detail ?? {}) as Record<string, unknown>;
    const rec = { ...(d.record as object), at: e.at };
    const id = String((d.record as { id?: string } | undefined)?.id ?? '');
    if (e.action === 'estates.settings') settings = { ...NONE, ...(d.record as Settings) };
    else if (e.action === 'estates.need') needs.set(id, { ...(rec as Need), withdrawn: false });
    else if (e.action === 'estates.need_withdraw') { const n = needs.get(String(d.id)); if (n) Object.assign(n, { withdrawn: true, name: 'Withdrawn', phone: '', email: '', want: '' }); for (const c of contacts.values()) if (c.needId === String(d.id)) Object.assign(c, { note: '', next: '' }); for (const j of jobs.values()) if (j.needId === String(d.id) && !j.contractRef) Object.assign(j, { client: 'Withdrawn', phone: '', place: '', what: '', closed: true }); }
    else if (e.action === 'estates.listing') listings.set(id, { ...(rec as Listing), status: 'pending' });
    else if (e.action === 'estates.listing_status') review(listings, d);
    else if (e.action === 'estates.claim') claims.set(id, { ...(rec as Claim), status: 'pending' });
    else if (e.action === 'estates.claim_status') review(claims, d);
    else if (e.action === 'estates.partner') partners.set(id, { ...(rec as Partner), status: 'pending' });
    else if (e.action === 'estates.partner_status') review(partners, d);
    else if (e.action === 'estates.agency') agencies.set(id, { ...(rec as Agency), status: 'pending', plan: '', until: '', staff: [] });
    else if (e.action === 'estates.agency_status') { const x = agencies.get(String(d.id)); if (x) Object.assign(x, { status: d.status, plan: d.plan, until: d.until }); }
    else if (e.action === 'estates.staff') { const x = agencies.get(String(d.id)); if (x) x.staff = (d.emails as string[]) ?? []; }
    else if (e.action === 'estates.firm') firms.set(id, { ...(rec as Firm), status: 'pending' });
    else if (e.action === 'estates.firm_status') review(firms, d);
    else if (e.action === 'estates.job') jobs.set(id, rec as BuildJob);
    else if (e.action === 'estates.company') companies.set(id, rec as Company);
    else if (e.action === 'estates.contact') contacts.set(id, rec as Contact);
    else if (e.action === 'estates.tenancy') tenancies.set(id, rec as Tenancy);
    else if (e.action === 'estates.rent') rents.set(id, rec as Rent);
    else if (e.action === 'estates.repair') repairs.set(id, rec as Repair);
    else if (e.action === 'estates.supplier') suppliers.set(id, rec as Supplier);
    else if (e.action === 'estates.deal') deals.set(id, rec as Deal);
  }
  return {
    firms: [...firms.values()], jobs: [...jobs.values()], companies: [...companies.values()], contacts: [...contacts.values()], tenancies: [...tenancies.values()], rents: [...rents.values()], repairs: [...repairs.values()], agencies: [...agencies.values()], settings, needs: [...needs.values()], listings: [...listings.values()], claims: [...claims.values()], partners: [...partners.values()], suppliers: [...suppliers.values()], deals: [...deals.values()],
  };
}

export const loadEstates = async (store: Store, home: string) => computeEstates(await store.listAuditByActions(home, [...ESTATES_EVENTS]));

export const write = (store: Store, home: string, by: string, action: (typeof ESTATES_EVENTS)[number], detail: Record<string, unknown>) =>
  store.audit({ id: newId(), orgId: home, at: nowIso(), actor: by, action, taskId: null, detail });

export { agentValid };
/** Homes for rent and resale can open first; builder projects also need our own MahaRERA registration. */
export const openFor = (s: Settings, today: string) => { const homes = s.live && s.region !== false; return { homes, projects: homes && agentValid(s, today) }; };

/** regionOpen: whether the shared Maharashtra launch checks are all ticked; agency desks pass true, as they trade under their own registration. */
export async function saveSettings(store: Store, home: string, input: Record<string, unknown>, by: string, regionOpen = true): Promise<Settings> {
  const s: Settings = { agentNo: text(input.agentNo, 20).toUpperCase(), agentExpiry: text(input.agentExpiry, 10), legal: input.legal === true, privacy: input.privacy === true, gst: input.gst === true, live: input.live === true };
  need(!s.agentNo || AGENT.test(s.agentNo), 'A MahaRERA agent number starts with A');
  need(!s.agentNo || DAY.test(s.agentExpiry), 'Add the date the agent registration expires');
  need(!s.live || (s.legal && s.privacy), 'Going live needs the lawyer check and the approved privacy notice');
  need(!s.live || regionOpen, 'Going live needs all six Maharashtra launch checks ticked first');
  await write(store, home, by, 'estates.settings', { record: s, summary: `Estates settings saved, ${s.live ? 'live' : 'not live'}` });
  return s;
}

/** A public request, with no sign-in. It is kept only with consent, and also lands in the CRM as a lead. */
export async function addNeed(store: Store, home: string, input: Record<string, unknown>, userId = '', now = Date.now()): Promise<Need> {
  const n = {
    id: newId(), role: oneOf(input.role, ['buyer', 'renter', 'investor', 'build'] as const, 'kind of request'), want: text(input.want, 300), name: text(input.name, 80),
    phone: text(input.phone, 18), email: text(input.email, 120).toLowerCase(), source: text(input.source, 40).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'site', userId, consentText: input.role === 'build' ? CONSENT_BUILD : CONSENT_TEXT,
  };
  need(n.want.length >= 5, 'Tell us the place, size and budget');
  need(n.name.length >= 2, 'Please add your name');
  contact(n.phone, n.email);
  need(input.consent === true, 'Please tick the consent box so we may contact you');
  const recent = (await loadEstates(store, home)).needs.filter((x) => !x.source.startsWith('import-') && now - Date.parse(x.at) < 86_400_000);
  if (recent.length >= LIMITS.perDay || recent.filter((x) => now - Date.parse(x.at) < 3_600_000).length >= LIMITS.perHour) throw new EstatesLimitError('We have had many requests just now. Please try again in an hour.');
  await write(store, home, 'Estates site', 'estates.need', { record: n, summary: `New ${n.role} request` });
  await recordEnquiry(store, home, {
    name: n.name, email: n.email, phone: n.phone, message: `${n.role}: ${n.want}`, contactSource: 'website', what: 'SIXXAB Estates site', leadSource: 'direct', paid: false, postId: '', formId: '', channel: 'form', ref: n.id, by: 'Estates site',
    niche: `SIXXAB Estates: ${n.role === 'build' ? 'construction' : n.role} request`,
  });
  return { ...n, at: nowIso(), withdrawn: false };
}

export async function withdrawNeed(store: Store, home: string, id: unknown): Promise<void> {
  const n = (await loadEstates(store, home)).needs.find((x) => x.id === id);
  need(n, 'That request was not found');
  if (!n!.withdrawn) await write(store, home, 'Requester', 'estates.need_withdraw', { id: n!.id, summary: 'A request was withdrawn: do not contact' });
}

/** Erases one request and the CRM lead it made: name, phone, email and what was asked go from every record (core/erase.ts). */
export async function eraseNeed(store: Store, home: string, id: unknown, by: string): Promise<number> {
  const n = (await loadEstates(store, home)).needs.find((x) => x.id === id);
  need(n, 'That request was not found');
  need(typeof store.erasePerson === 'function', 'Erasing is not set up here yet');
  if (!n!.withdrawn) await write(store, home, by, 'estates.need_withdraw', { id: n!.id, summary: 'Erased: do not contact' });
  const lead = (await store.listAuditByActions(home, [LEAD_EVENT])).find((e) => e.detail.ref === n!.id);
  const contactId = lead && typeof lead.detail.contactId === 'string' ? lead.detail.contactId : undefined;
  return store.erasePerson!(home, { needId: n!.id, ...(contactId ? { contactId } : {}) }, by);
}

type Who = { userId: string; label: string };
export async function addListing(store: Store, home: string, who: Who, input: Record<string, unknown>): Promise<Listing> {
  const l = { id: newId(), userId: who.userId, by: who.label, kind: oneOf(input.kind, ['sale', 'rent'] as const, 'listing type'), title: text(input.title, 120), place: text(input.place, 100), price: Math.round(Number(input.price)), phone: text(input.phone, 18) };
  need(l.title.length >= 5 && l.place.length >= 3, 'Describe the home and add its area and city');
  need(l.price >= 1000 && l.price <= 5e10, 'Add a price in rupees');
  contact(l.phone);
  need(input.owner === true, 'Confirm that you own the home or have written authority');
  need(l.kind === 'rent' || input.completed === true, 'Only completed homes can be listed for resale');
  await write(store, home, who.label, 'estates.listing', { record: l, summary: `Home listed for ${l.kind}: ${l.place}` });
  return { ...l, at: nowIso(), status: 'pending' };
}

export async function addClaim(store: Store, home: string, who: Who, input: Record<string, unknown>): Promise<void> {
  const c = { id: newId(), userId: who.userId, by: who.label, reraId: text(input.reraId, 50).toUpperCase(), company: text(input.company, 140), supplierId: text(input.supplierId, 60), role: text(input.role, 80), phone: text(input.phone, 18) };
  need(ANY_RERA.test(c.reraId), 'Add the RERA project number, for example P51800028936');
  need(c.company.length >= 3 && c.role.length >= 2, 'Add the company and your role in it');
  contact(c.phone);
  await write(store, home, who.label, 'estates.claim', { record: c, summary: `${c.company} asked to manage ${c.reraId}` });
}

export async function addPartner(store: Store, home: string, who: Who, input: Record<string, unknown>, today: string): Promise<void> {
  const p = { id: newId(), userId: who.userId, by: who.label, name: text(input.name, 100), agentNo: text(input.agentNo, 20).toUpperCase(), expiry: text(input.expiry, 10), districts: text(input.districts, 160), phone: text(input.phone, 18) };
  need(p.name.length >= 2 && p.districts.length >= 3, 'Add your name and the districts you cover');
  need(AGENT.test(p.agentNo) && DAY.test(p.expiry), 'Add your MahaRERA agent number and its expiry date');
  need(p.expiry >= today, 'That agent registration has expired');
  contact(p.phone);
  await write(store, home, who.label, 'estates.partner', { record: p, summary: `${p.name} applied as a channel partner` });
}

/** A person at SIXXAB approves each home, builder and partner after checking it. */
export async function reviewRecord(store: Store, home: string, kind: unknown, id: unknown, status: unknown, by: string, today: string): Promise<void> {
  const k = oneOf(kind, ['listing', 'claim', 'partner', 'firm'] as const, 'record');
  const st = oneOf(status, ['pending', 'approved', 'declined'] as const, 'decision');
  const s = await loadEstates(store, home);
  const rec = (k === 'listing' ? s.listings : k === 'claim' ? s.claims : k === 'firm' ? s.firms : s.partners).find((x) => x.id === id);
  need(rec, 'That record was not found');
  if (k === 'partner' && st === 'approved') need((rec as Partner).expiry >= today, 'That agent registration has expired');
  await write(store, home, by, `estates.${k}_status`, { id, status: st, summary: `${k} ${st}` });
}

export async function saveSupplier(store: Store, home: string, input: Record<string, unknown>, by: string): Promise<void> {
  const fee = input.feePercent === '' || input.feePercent == null ? null : Number(input.feePercent);
  const r = { id: text(input.id, 60), stage: oneOf(input.stage, SUPPLIER_STAGES, 'stage'), feePercent: fee, agreementRef: text(input.agreementRef, 200) };
  need(r.id, 'Pick a supplier');
  need(fee === null || (fee > 0 && fee <= MAX_FEE), `The fee must be between 0 and ${MAX_FEE}%`);
  need(r.stage !== 'partner' || (fee !== null && r.agreementRef.length >= 3), 'A partner needs a signed fee agreement: add its reference and the fee');
  await write(store, home, by, 'estates.supplier', { record: r, summary: `Supplier ${r.id} moved to ${r.stage}` });
}

/** An agency asks for its own desk. SIXXAB switches it on after talking to them; nothing is charged here. */
export async function addAgency(store: Store, home: string, who: Who & { orgId: string }, input: Record<string, unknown>): Promise<void> {
  const a = { id: newId(), userId: who.userId, orgId: who.orgId, by: who.label, name: text(input.name, 100), slug: text(input.name, 100).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40), city: text(input.city, 60), team: Math.min(5000, Math.max(1, Math.round(Number(input.team)) || 1)), phone: text(input.phone, 18) };
  need(a.name.length >= 3 && a.slug.length >= 3 && a.city.length >= 3, 'Add the agency name, in English letters, and its city');
  contact(a.phone);
  const { agencies } = await loadEstates(store, home);
  need(who.orgId && who.orgId !== home, 'This workspace already runs SIXXAB Estates');
  need(!agencies.some((x) => x.orgId === who.orgId && x.status !== 'declined'), 'Your agency has already asked for a desk');
  need(!agencies.some((x) => x.slug === a.slug), 'That name is taken: add your city to it');
  await write(store, home, who.label, 'estates.agency', { record: a, summary: `${a.name} asked for an agency desk` });
}

export async function reviewAgency(store: Store, home: string, input: Record<string, unknown>, by: string, today: string): Promise<void> {
  const status = oneOf(input.status, ['pending', 'approved', 'declined'] as const, 'decision'), a = (await loadEstates(store, home)).agencies.find((x) => x.id === input.id);
  need(a, 'That agency was not found');
  const plan = status === 'approved' ? oneOf(input.plan, AGENCY_PLANS, 'plan') : '', until = status === 'approved' ? text(input.until, 10) : '';
  need(status !== 'approved' || (DAY.test(until) && until >= today), 'Add the date the plan runs to');
  await write(store, home, by, 'estates.agency_status', { id: a!.id, status, plan, until, summary: `Agency desk for ${a!.name}: ${status}` });
}
export const agencyOpen = (a: Agency | undefined, today: string): a is Agency => Boolean(a && a.status === 'approved' && a.until >= today);

/** Creates or moves a deal. Every later stage keeps the checks of the stages before it. */
export async function saveDeal(store: Store, home: string, input: Record<string, unknown>, by: string, today: string, regionOpen = true): Promise<Deal> {
  const s = await loadEstates(store, home);
  const old = s.deals.find((x) => x.id === input.id);
  need(!input.id || old, 'That deal was not found');
  const pick = (k: keyof Deal) => (input[k] === undefined ? old?.[k] : input[k]);
  const d: Deal = {
    id: old?.id ?? newId(), at: nowIso(), needId: text(pick('needId'), 40), kind: oneOf(pick('kind'), ['project', 'sale', 'rent'] as const, 'deal type'), refId: text(pick('refId'), 40), supplierId: text(pick('supplierId'), 20),
    partnerId: text(pick('partnerId'), 40), stage: oneOf(pick('stage') ?? 'qualified', DEAL_STAGES, 'stage'), value: Math.max(0, Math.round(Number(pick('value')) || 0)), feePercent: Number(pick('feePercent')) || 0,
    feeDisclosed: pick('feeDisclosed') === true, agreementNo: text(pick('agreementNo'), 80),
  };
  const n = s.needs.find((x) => x.id === d.needId);
  need(n, 'Pick the request this deal is for');
  need(d.feePercent >= 0 && d.feePercent <= MAX_FEE, `The fee must be between 0 and ${MAX_FEE}%`);
  need(n!.role !== 'build', 'This is building work: start a construction job for it');
  if (d.stage !== 'lost') {
    need(!n!.withdrawn, 'This person withdrew consent: close the deal as lost');
    const open = openFor({ ...s.settings, region: regionOpen }, today);
    const step = DEAL_STAGES.indexOf(d.stage);
    if (d.partnerId) need(s.partners.some((p) => p.id === d.partnerId && p.status === 'approved' && p.expiry >= today), 'That partner has no valid, approved MahaRERA registration');
    if (d.kind === 'project') need(RERA.test(d.refId), 'Add the MahaRERA project number');
    else need(s.listings.some((l) => l.id === d.refId && l.status === 'approved' && l.kind === d.kind), 'Pick an approved home');
    if (step >= DEAL_STAGES.indexOf('visit')) {
      need(d.kind === 'project' ? open.projects : open.homes, d.kind === 'project' ? 'Builder visits open once our own MahaRERA agent registration is saved and Estates is live' : 'Visits open once Estates is live');
      if (d.kind === 'project') need(s.suppliers.some((x) => x.id === d.supplierId && x.stage === 'partner'), 'This builder has not signed a fee agreement yet');
    }
    if (step >= DEAL_STAGES.indexOf('negotiating')) need(d.feeDisclosed && d.feePercent > 0 && d.value > 0, 'Add the deal value and the fee, and confirm both sides saw it in writing');
    if (step >= DEAL_STAGES.indexOf('registered')) need(d.agreementNo.length >= 3, 'Add the registered agreement number');
  }
  await write(store, home, by, 'estates.deal', { record: d, summary: `Deal moved to ${d.stage}` });
  return d;
}

export const feeOf = (d: Pick<Deal, 'value' | 'feePercent'>, gst: boolean) => { const fee = Math.round(d.value * d.feePercent / 100); return { fee, gst: gst ? Math.round(fee * 0.18) : 0 }; };

/** What anyone may see: no names, phones or owner details. */
export function publicView(s: Estates, today: string) {
  return {
    open: openFor(s.settings, today), agentNo: agentValid(s.settings, today) ? s.settings.agentNo : '', consentText: CONSENT_TEXT,
    listings: openFor(s.settings, today).homes ? s.listings.filter((l) => l.status === 'approved').map(({ id, kind, title, place, price }) => ({ id, kind, title, place, price })) : [],
    // Companies with a signed fee agreement. Never the fee, its reference, a contact or an investor.
    firms: s.firms.filter((f) => f.status === 'approved').map(({ id, name, kind, cities }) => ({ id, name, kind, cities })),
    partners: s.suppliers.filter((x) => x.stage === 'partner').flatMap((x) => { const c = s.companies.find((y) => y.id === x.id); return c?.kind === 'investor' ? [] : [{ id: x.id, name: c?.name ?? '', city: c?.city ?? '' }]; }),
  };
}

export function memberView(s: Estates, userId: string, today: string) {
  const claims = s.claims.filter((c) => c.userId === userId), mine = s.partners.filter((p) => p.userId === userId);
  const needs = s.needs.filter((n) => n.userId === userId && !n.withdrawn);
  const active = mine.find((p) => p.status === 'approved' && p.expiry >= today);
  const own = new Set(claims.filter((c) => c.status === 'approved').map((c) => c.reraId));
  const line = (d: Deal) => ({ id: d.id, at: d.at, kind: d.kind, refId: d.refId, stage: d.stage, value: d.value, feePercent: d.feeDisclosed ? d.feePercent : null });
  return {
    needs, listings: s.listings.filter((l) => l.userId === userId), claims, partners: mine, firms: s.firms.filter((f) => f.userId === userId),
    myDeals: s.deals.filter((d) => needs.some((n) => n.id === d.needId)).map(line),
    // A partner sees the contact only for deals assigned to them, while consent stands.
    partnerDeals: active ? s.deals.filter((d) => d.partnerId === active.id).map((d) => { const n = s.needs.find((x) => x.id === d.needId); return { ...line(d), want: n?.want ?? '', name: n?.name ?? '', phone: n?.phone ?? '' }; }) : [],
    // A builder sees progress on its own projects, without the buyer's contact.
    builderDeals: s.deals.filter((d) => d.kind === 'project' && own.has(d.refId)).map(line),
  };
}
