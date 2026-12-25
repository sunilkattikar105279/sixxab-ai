// SIXXAB Campus (sixxab.ai/campus): study requests, institutions and investor interest.
// Records are audit events in the network home org, like SIXXAB Tech. The gates live here, on the server: a browser or an AI
// agent cannot open the forms, show a student to an institution without the student's yes, or charge a fee where it is banned.
// audit_log is append-only, so requests hold no name or phone number. The sign-in email is kept as the event's actor.
import { CAMPUS_GATES, DEALS, LEAD, PARTNER_KINDS, nameKey, successFee } from './campus.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class CampusError extends Error {}
export class CampusLimitError extends CampusError {}
export const CAMPUS_EVENTS = ['campus.settings', 'campus.request', 'campus.stage', 'campus.offer', 'campus.agree', 'campus.withdraw', 'campus.fee', 'campus.partner', 'campus.partner_status', 'campus.interest'] as const;
type Kind = (typeof CAMPUS_EVENTS)[number];
export const CONSENT_VERSION = '2026-12-25';
export const MAX_FEE = 10;
const LIMITS = { perUserDay: 10, perDay: 300 }, DAY_MS = 86_400_000;

export interface CampusWho { userId: string; orgId: string; label: string; admin: boolean }
export interface CampusRequest { id: string; at: string; userId: string; by: string; who: 'student' | 'parent'; from: string; country: string; deal: string; want: string; inst: string; consent: string; stage: string; offered: string[]; agreed: string[]; withdrawn: boolean; fee: number }
export interface CampusPartner { id: string; at: string; userId: string; by: string; name: string; kind: string; country: string; web: string; proof: string; need: string; status: 'pending' | 'approved' | 'declined' }
export interface CampusInterest { id: string; at: string; userId: string; by: string; want: string; ticket: string }
export interface Campus { gates: Record<string, boolean>; cleared: string[]; requests: CampusRequest[]; partners: CampusPartner[]; interests: CampusInterest[] }

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
function need(ok: unknown, message: string): asserts ok { if (!ok) throw new CampusError(message); }
const PERSONAL = /[^\s@]+@[^\s@]+\.[a-z]{2,}|(?<!\d)(?:\+?\d[ -]?){10,14}(?!\d)/i;
const noContact = (v: string) => { need(!PERSONAL.test(v), 'Take out the phone number or email address. We reply to the email you signed in with.'); return v; };
const place = (v: unknown, what: string) => { need(typeof v === 'string' && /^[A-Z]{2}$/.test(v), `Pick the ${what}`); return v; };
const link = (v: unknown, what: string) => { const u = text(v, 200); need(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?:[/?#]\S*)?$/i.test(u), `Add ${what}, starting with https://`); return u; };

/** Folds the event log, oldest first. */
export function computeCampus(events: AuditEvent[]): Campus {
  let gates: Record<string, boolean> = {}, cleared: string[] = [];
  const requests = new Map<string, CampusRequest>(), partners = new Map<string, CampusPartner>(), interests: CampusInterest[] = [];
  for (const e of events) {
    const d = e.detail as Record<string, any>, r = requests.get(d.id);
    if (e.action === 'campus.settings') { gates = d.gates; cleared = d.cleared; }
    else if (e.action === 'campus.request') requests.set(d.record.id, { ...d.record, at: e.at, stage: 'new', offered: [], agreed: [], withdrawn: false, fee: 0 });
    else if (e.action === 'campus.partner') partners.set(d.record.id, { ...d.record, at: e.at, status: 'pending' });
    else if (e.action === 'campus.partner_status') { const p = partners.get(d.id); if (p) p.status = d.status; }
    else if (e.action === 'campus.interest') interests.push({ ...d.record, at: e.at });
    else if (!r) continue;
    else if (e.action === 'campus.stage') r.stage = d.stage;
    else if (e.action === 'campus.offer') { r.offered = [...new Set([...r.offered, d.partnerId])]; if (d.agreed) r.agreed = [...new Set([...r.agreed, d.partnerId])]; }
    else if (e.action === 'campus.agree') r.agreed = [...new Set([...r.agreed, d.partnerId])];
    else if (e.action === 'campus.withdraw') r.withdrawn = true;
    else if (e.action === 'campus.fee') r.fee = d.fee;
  }
  return { gates, cleared, requests: [...requests.values()], partners: [...partners.values()], interests };
}
export const loadCampus = async (store: Store, home: string): Promise<Campus> => computeCampus(await store.listAuditByActions(home, [...CAMPUS_EVENTS]));
export const campusOpen = (c: Campus): boolean => CAMPUS_GATES.every(([k]) => c.gates[k] === true);
const write = (store: Store, home: string, who: CampusWho, action: Kind, detail: Record<string, unknown>) => store.audit({ id: newId(), orgId: home, at: nowIso(), actor: who.label, action, taskId: null, detail });

function limit(c: Campus, who: CampusWho, now = Date.now()) {
  const recent = [...c.requests, ...c.partners, ...c.interests].filter((x) => now - Date.parse(x.at) < DAY_MS);
  if (recent.length >= LIMITS.perDay || recent.filter((x) => x.userId === who.userId).length >= LIMITS.perUserDay) throw new CampusLimitError('That is a lot for one day. Please try again tomorrow.');
}
const accept = (c: Campus, who: CampusWho) => { need(campusOpen(c), 'SIXXAB Campus is not open for requests yet'); limit(c, who); };
const findRequest = (c: Campus, id: unknown): CampusRequest => { const r = c.requests.find((x) => x.id === id && !x.withdrawn); need(r, 'That request was not found'); return r; };
const ownRequest = (c: Campus, id: unknown, who: CampusWho) => { const r = findRequest(c, id); need(r.userId === who.userId, 'That request was not found'); return r; };
const approved = (c: Campus, id: unknown): CampusPartner => { const p = c.partners.find((x) => x.id === id && x.status === 'approved'); need(p, 'Pick an approved institution'); return p; };

type Act = (x: { store: Store; home: string; who: CampusWho; b: Record<string, unknown>; c: Campus }) => Promise<void>;
/** What a signed-in person may do. */
const MEMBER: Record<string, Act> = {
  async request({ store, home, who, b, c }) {
    accept(c, who);
    need(b.who === 'student' || b.who === 'parent', 'If you are under 18, please ask a parent or guardian to send this request');
    need(typeof b.deal === 'string' && Object.hasOwn(DEALS, b.deal), 'Choose which fits');
    need(b.deal !== 'school' || b.who === 'parent', 'A parent or guardian must ask about a school place');
    need(b.consent === true, 'Please agree to be contacted first');
    const record = { id: newId(), userId: who.userId, by: who.label, who: b.who, from: place(b.from, 'country you live in'), country: place(b.country, 'country to study in'), deal: b.deal, want: noContact(text(b.want, 200)), inst: noContact(text(b.inst, 160)), consent: CONSENT_VERSION };
    need(record.want.length >= 3, 'Add the course and start date');
    await write(store, home, who, 'campus.request', { record, summary: 'New study request' });
  },
  async agree({ store, home, who, b, c }) {
    const r = ownRequest(c, b.id, who); need(r.offered.includes(b.partnerId as string), 'That institution was not found'); approved(c, b.partnerId);
    await write(store, home, who, 'campus.agree', { id: r.id, partnerId: b.partnerId, consent: CONSENT_VERSION, summary: 'Student agreed to be passed on' });
  },
  async withdraw({ store, home, who, b, c }) { const r = ownRequest(c, b.id, who); await write(store, home, who, 'campus.withdraw', { id: r.id, summary: 'Request withdrawn' }); },
  async partner({ store, home, who, b, c }) {
    accept(c, who); need(!c.partners.some((x) => x.userId === who.userId && x.status !== 'declined'), 'You have already sent your institution');
    need(PARTNER_KINDS.includes(b.kind as string), 'Pick the type');
    const record = { id: newId(), userId: who.userId, by: who.label, name: noContact(text(b.name, 120)), kind: b.kind, country: place(b.country, 'country'), web: link(b.web, 'the website'), proof: link(b.proof, 'the regulator’s or board’s page that lists you'), need: noContact(text(b.need, 200)) };
    need(record.name.length >= 2, 'Add the name');
    await write(store, home, who, 'campus.partner', { record, summary: `${record.name} asked to join SIXXAB Campus` });
  },
  async interest({ store, home, who, b, c }) {
    accept(c, who); const record = { id: newId(), userId: who.userId, by: who.label, want: noContact(text(b.want, 200)), ticket: noContact(text(b.ticket, 60)) };
    need(record.want.length >= 3, 'Say what you are looking for'); await write(store, home, who, 'campus.interest', { record, summary: 'Investor interest' });
  },
};
/** What only SIXXAB may do. */
const ADMIN: Record<string, Act> = {
  async settings({ store, home, who, b }) {
    const g = (b.gates ?? {}) as Record<string, unknown>, list = Array.isArray(b.cleared) ? b.cleared : [];
    const cleared = [...new Set(list)].filter((k): k is string => typeof k === 'string' && successFee(k.split(':')[0] ?? '', k.split(':')[1] ?? '').ok === 'yes');
    await write(store, home, who, 'campus.settings', { gates: Object.fromEntries(CAMPUS_GATES.map(([k]) => [k, g[k] === true])), cleared, summary: 'Launch checks saved' });
  },
  async stage({ store, home, who, b, c }) { const r = findRequest(c, b.id); need(LEAD.includes(b.stage as string), 'Pick a stage'); await write(store, home, who, 'campus.stage', { id: r.id, stage: b.stage, summary: `Request moved to ${b.stage}` }); },
  async offer({ store, home, who, b, c }) {
    const r = findRequest(c, b.id), p = approved(c, b.partnerId), agreed = !!r.inst && nameKey(r.inst) === nameKey(p.name);
    await write(store, home, who, 'campus.offer', { id: r.id, partnerId: p.id, agreed, summary: agreed ? `Request passed to ${p.name}` : `Asked the student about ${p.name}` });
  },
  async partner_review({ store, home, who, b, c }) {
    const p = c.partners.find((x) => x.id === b.id); need(p, 'That institution was not found'); need(b.status === 'approved' || b.status === 'declined', 'Pick approve or decline');
    need(b.status === 'declined' || b.checked === true, 'Check its recognition on the regulator’s page first');
    await write(store, home, who, 'campus.partner_status', { id: p.id, status: b.status, summary: `${p.name}: ${b.status}` });
  },
  async fee({ store, home, who, b, c }) {
    const r = findRequest(c, b.id), p = approved(c, b.partnerId), rule = successFee(r.country, r.deal), tuition = Number(b.tuition), pct = Number(b.pct);
    need(r.stage === 'enrolled', 'The student has not enrolled yet'); need(r.agreed.includes(p.id), 'This student was not passed to that institution'); need(!r.fee, 'A fee is already recorded');
    need(rule.ok === 'yes', `No success fee here. ${rule.why}`); need(c.cleared.includes(`${r.country}:${r.deal}`), 'A lawyer has not cleared success fees for this route yet');
    need(tuition > 0 && tuition <= 1e9, 'Check the first-year tuition'); need(pct > 0 && pct <= MAX_FEE, `The fee must be ${MAX_FEE}% or less`);
    await write(store, home, who, 'campus.fee', { id: r.id, partnerId: p.id, tuition, pct, fee: Math.round((tuition * pct) / 100), summary: `Success fee recorded for ${p.name}` });
  },
};
export async function actCampus(store: Store, home: string, who: CampusWho, b: Record<string, unknown>): Promise<void> {
  const name = String(b.action), member = Object.hasOwn(MEMBER, name);
  need(member || (Object.hasOwn(ADMIN, name) && who.admin), 'You cannot do that');
  await (member ? MEMBER : ADMIN)[name]({ store, home, who, b, c: await loadCampus(store, home) });
}

/** What one person may see. An institution sees a student only when approved and only after the student agreed. */
export function viewCampus(c: Campus, who: CampusWho | null) {
  const admin = who?.admin ?? false, live = c.requests.filter((r) => !r.withdrawn), names = new Map(c.partners.map((p) => [p.id, p]));
  const institutions = (r: CampusRequest) => r.offered.flatMap((id) => { const p = names.get(id); return p?.status === 'approved' ? [{ id, name: p.name, country: p.country, web: p.web, agreed: r.agreed.includes(id) }] : []; });
  const show = (r: CampusRequest) => ({ id: r.id, at: r.at, who: r.who, from: r.from, country: r.country, deal: r.deal, want: r.want, inst: r.inst, stage: r.stage, institutions: institutions(r), contact: admin ? r.by : '', fee: admin ? r.fee : 0 });
  const mine = who ? c.partners.filter((p) => p.userId === who.userId) : [], ok = new Set(mine.filter((p) => p.status === 'approved').map((p) => p.id));
  return {
    open: campusOpen(c), admin, me: who?.label ?? '',
    requests: who ? live.filter((r) => admin || r.userId === who.userId).map((r) => ({ ...show(r), mine: r.userId === who.userId })) : [],
    students: live.filter((r) => r.agreed.some((id) => ok.has(id))).map((r) => ({ id: r.id, want: r.want, from: r.from, country: r.country, who: r.who, stage: r.stage, contact: r.by })),
    partners: (admin ? c.partners : mine).map(({ userId, by, ...p }) => ({ ...p, contact: admin ? by : '', mine: userId === who?.userId })),
    interests: admin ? c.interests.map(({ by, want, ticket, id }) => ({ id, want, ticket, contact: by })) : [],
    gates: admin ? c.gates : {}, cleared: admin ? c.cleared : [],
  };
}
