// SIXXAB Campus (sixxab.ai/campus): study requests, institutions and investor interest.
// Records are audit events in the network home org, like SIXXAB Tech. The gates live here, on the server: a browser or an AI
// agent cannot open the forms, show a student to an institution without the student's yes, or charge a fee where it is banned.
// audit_log is append-only, so it holds ids only: the email and what the person wrote sit in sixxab_sector_contacts, which can
// be erased. That table's triggers also refuse real people until the shared launch checks are done and the region is open.
import { CAMPUS_BUSINESS_CONSENT, CAMPUS_CONSENT, CAMPUS_GATES, DEALS, LEAD, PARTNER_KINDS, nameKey, successFee } from './campus.js';
import { CHECKS, CONSENT_VERSION, type Check, type Region, type SectorStore } from './sector-kit.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class CampusError extends Error {}
export class CampusLimitError extends CampusError {}
export const CAMPUS_EVENTS = ['campus.settings', 'campus.request', 'campus.stage', 'campus.offer', 'campus.agree', 'campus.withdraw', 'campus.fee', 'campus.partner', 'campus.partner_status', 'campus.interest', 'campus.interest_erased'] as const;
type Kind = (typeof CAMPUS_EVENTS)[number];
const SECTOR = 'campus', REGION = 'in';
export const MAX_FEE = 10;
const LIMITS = { perUserDay: 10, perDay: 300 }, DAY_MS = 86_400_000;

export interface CampusWho { userId: string; orgId: string; label: string; admin: boolean }
export interface CampusRequest { id: string; at: string; userId: string; contactId: string; who: 'student' | 'parent'; from: string; country: string; deal: string; inst: string; consent: string; stage: string; offered: string[]; agreed: string[]; withdrawn: boolean; fee: number }
export interface CampusPartner { id: string; at: string; userId: string; contactId: string; name: string; kind: string; country: string; web: string; proof: string; status: 'pending' | 'approved' | 'declined' | 'left' }
export interface CampusInterest { id: string; at: string; userId: string; contactId: string; erased: boolean }
export interface Campus { gates: Record<string, boolean>; cleared: string[]; requests: CampusRequest[]; partners: CampusPartner[]; interests: CampusInterest[] }
/** Everything one request needs: the records, the shared launch checks, and the erasable details by contact id. */
export interface CampusDesk { c: Campus; region: Region | null; people: Map<string, { email: string; said: string }> }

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
    else if (e.action === 'campus.interest') interests.push({ ...d.record, at: e.at, erased: false });
    else if (e.action === 'campus.interest_erased') { const x = interests.find((y) => y.id === d.id); if (x) x.erased = true; }
    else if (!r) continue;
    else if (e.action === 'campus.stage') r.stage = d.stage;
    else if (e.action === 'campus.offer') { r.offered = [...new Set([...r.offered, d.partnerId])]; if (d.agreed) r.agreed = [...new Set([...r.agreed, d.partnerId])]; }
    else if (e.action === 'campus.agree') r.agreed = [...new Set([...r.agreed, d.partnerId])];
    else if (e.action === 'campus.withdraw') r.withdrawn = true;
    else if (e.action === 'campus.fee') r.fee = d.fee;
  }
  return { gates, cleared, requests: [...requests.values()], partners: [...partners.values()], interests };
}
const ownChecks = (g: Record<string, boolean>) => CAMPUS_GATES.every(([k]) => g[k] === true);
export async function loadCampus(store: Store, home: string | null, kit: SectorStore): Promise<CampusDesk> {
  const c = computeCampus(home ? await store.listAuditByActions(home, [...CAMPUS_EVENTS]) : []), region = (await kit.regions(SECTOR)).find((r) => r.region === REGION) ?? null;
  const ids = [...c.requests, ...c.partners, ...c.interests].map((x) => x.contactId), rows = ids.length ? await kit.contactsById(ids) : [];
  return { c, region, people: new Map(rows.map((r) => [r.id, { email: r.email ?? '', said: r.need ?? '' }])) };
}
export const campusOpen = ({ c, region }: CampusDesk): boolean => region?.open === true && ownChecks(c.gates);
/** Staff are named in the log. Everyone else is an account id, so no email stays behind after an erasure. */
const actor = (who: CampusWho) => (who.admin ? who.label : `member ${who.userId}`);
const write = (store: Store, home: string, who: CampusWho, action: Kind, detail: Record<string, unknown>) => store.audit({ id: newId(), orgId: home, at: nowIso(), actor: actor(who), action, taskId: null, detail });
const keepPerson = async (kit: SectorStore, who: CampusWho, role: string, said: string, consent: string) => (await kit.addContact({ sector: SECTOR, region: REGION, sample: false, role, name: 'Campus account', phone: '', email: who.label.toLowerCase(), need: said, lang: 'en', source: 'campus-desk' }, consent)).id;

function limit(c: Campus, who: CampusWho, now = Date.now()) {
  const recent = [...c.requests, ...c.partners, ...c.interests].filter((x) => now - Date.parse(x.at) < DAY_MS);
  if (recent.length >= LIMITS.perDay || recent.filter((x) => x.userId === who.userId).length >= LIMITS.perUserDay) throw new CampusLimitError('That is a lot for one day. Please try again tomorrow.');
}
const accept = (desk: CampusDesk, who: CampusWho) => { need(campusOpen(desk), 'SIXXAB Campus is not open for requests yet'); limit(desk.c, who); };
const findRequest = (c: Campus, id: unknown): CampusRequest => { const r = c.requests.find((x) => x.id === id && !x.withdrawn); need(r, 'That request was not found'); return r; };
const ownRequest = (c: Campus, id: unknown, who: CampusWho) => { const r = findRequest(c, id); need(r.userId === who.userId, 'That request was not found'); return r; };
const approved = (c: Campus, id: unknown): CampusPartner => { const p = c.partners.find((x) => x.id === id && x.status === 'approved'); need(p, 'Pick an approved institution'); return p; };

interface Ask { store: Store; home: string; kit: SectorStore; who: CampusWho; b: Record<string, unknown>; c: Campus; desk: CampusDesk }
type Act = (x: Ask) => Promise<void>;
/** Blanks the details first: if that fails nothing is marked erased and the person can try again. */
async function eraseOne({ store, home, kit, who }: Ask, x: CampusRequest | CampusPartner | CampusInterest, kind: 'request' | 'partner' | 'interest') {
  await kit.erase(x.contactId, actor(who));
  if (kind === 'partner') await write(store, home, who, 'campus.partner_status', { id: x.id, status: 'left', summary: 'Institution left and its contact was erased' });
  else await write(store, home, who, kind === 'request' ? 'campus.withdraw' : 'campus.interest_erased', { id: x.id, summary: 'Details erased' });
}
const findAny = (c: Campus, id: unknown): [CampusRequest | CampusPartner | CampusInterest, 'request' | 'partner' | 'interest'] => {
  const r = c.requests.find((x) => x.id === id && !x.withdrawn), p = c.partners.find((x) => x.id === id && x.status !== 'left'), i = c.interests.find((x) => x.id === id && !x.erased);
  if (r) return [r, 'request']; if (p) return [p, 'partner']; need(i, 'That record was not found'); return [i, 'interest'];
};
/** What a signed-in person may do. */
const MEMBER: Record<string, Act> = {
  async request({ store, home, kit, who, b, desk }) {
    accept(desk, who);
    need(b.who === 'student' || b.who === 'parent', 'If you are under 18, please ask a parent or guardian to send this request');
    need(typeof b.deal === 'string' && Object.hasOwn(DEALS, b.deal), 'Choose which fits');
    need(b.deal !== 'school' || b.who === 'parent', 'A parent or guardian must ask about a school place');
    need(b.consent === true, 'Please agree to be contacted first');
    const want = noContact(text(b.want, 200)); need(want.length >= 3, 'Add the course and start date');
    const record = { id: newId(), userId: who.userId, contactId: '', who: b.who, from: place(b.from, 'country you live in'), country: place(b.country, 'country to study in'), deal: b.deal, inst: noContact(text(b.inst, 160)), consent: CONSENT_VERSION };
    record.contactId = await keepPerson(kit, who, record.who, want, CAMPUS_CONSENT);
    await write(store, home, who, 'campus.request', { record, summary: 'New study request' });
  },
  async agree({ store, home, who, b, c }) {
    const r = ownRequest(c, b.id, who); need(r.offered.includes(b.partnerId as string), 'That institution was not found'); approved(c, b.partnerId);
    await write(store, home, who, 'campus.agree', { id: r.id, partnerId: b.partnerId, consent: CONSENT_VERSION, summary: 'Student agreed to be passed on' });
  },
  async withdraw(x) { await eraseOne(x, ownRequest(x.c, x.b.id, x.who), 'request'); },
  /** Erases everything this person has sent. */
  async erase_me(x) {
    const own = <T extends { userId: string }>(l: T[]) => l.filter((y) => y.userId === x.who.userId);
    for (const r of own(x.c.requests)) if (!r.withdrawn) await eraseOne(x, r, 'request');
    for (const p of own(x.c.partners)) if (p.status !== 'left') await eraseOne(x, p, 'partner');
    for (const i of own(x.c.interests)) if (!i.erased) await eraseOne(x, i, 'interest');
  },
  async partner({ store, home, kit, who, b, c, desk }) {
    accept(desk, who); need(!c.partners.some((x) => x.userId === who.userId && (x.status === 'pending' || x.status === 'approved')), 'You have already sent your institution');
    need(PARTNER_KINDS.includes(b.kind as string), 'Pick the type');
    const record = { id: newId(), userId: who.userId, contactId: '', name: noContact(text(b.name, 120)), kind: b.kind, country: place(b.country, 'country'), web: link(b.web, 'the website'), proof: link(b.proof, 'the regulator’s or board’s page that lists you') };
    need(record.name.length >= 2, 'Add the name');
    record.contactId = await keepPerson(kit, who, b.kind === 'Coaching or tutoring' ? 'coaching' : 'college', noContact(text(b.need, 200)) || 'Wants to join', CAMPUS_BUSINESS_CONSENT);
    await write(store, home, who, 'campus.partner', { record, summary: `${record.name} asked to join SIXXAB Campus` });
  },
  async interest({ store, home, kit, who, b, desk }) {
    accept(desk, who); const want = noContact(text(b.want, 200)), ticket = noContact(text(b.ticket, 60));
    need(want.length >= 3, 'Say what you are looking for');
    const record = { id: newId(), userId: who.userId, contactId: await keepPerson(kit, who, 'investor', ticket ? `${want}. Size: ${ticket}` : want, CAMPUS_BUSINESS_CONSENT) };
    await write(store, home, who, 'campus.interest', { record, summary: 'Investor interest' });
  },
};
/** What only SIXXAB may do. */
const ADMIN: Record<string, Act> = {
  /** For someone who asks by email to be erased. */
  async erase(x) { const [r, kind] = findAny(x.c, x.b.id); await eraseOne(x, r, kind); },
  /** One list on screen: Campus's own checks here, the shared six in the database. The forms open when all are ticked. */
  async settings({ store, home, kit, who, b }) {
    const g = (b.gates ?? {}) as Record<string, unknown>, own = Object.fromEntries(CAMPUS_GATES.map(([k]) => [k, g[k] === true])), shared = Object.fromEntries(CHECKS.map((k) => [k, g[k] === true])) as Record<Check, boolean>, list = Array.isArray(b.cleared) ? b.cleared : [];
    const cleared = [...new Set(list)].filter((k): k is string => typeof k === 'string' && successFee(k.split(':')[0] ?? '', k.split(':')[1] ?? '').ok === 'yes');
    await kit.setRegion(SECTOR, REGION, { checks: shared, open: ownChecks(own) && CHECKS.every((k) => shared[k]) }, who.label);
    await write(store, home, who, 'campus.settings', { gates: own, cleared, summary: 'Launch checks saved' });
  },
  async stage({ store, home, who, b, c }) { const r = findRequest(c, b.id); need(LEAD.includes(b.stage as string), 'Pick a stage'); await write(store, home, who, 'campus.stage', { id: r.id, stage: b.stage, summary: `Request moved to ${b.stage}` }); },
  async offer({ store, home, who, b, c }) {
    const r = findRequest(c, b.id), p = approved(c, b.partnerId), agreed = !!r.inst && nameKey(r.inst) === nameKey(p.name);
    await write(store, home, who, 'campus.offer', { id: r.id, partnerId: p.id, agreed, summary: agreed ? `Request passed to ${p.name}` : `Asked the student about ${p.name}` });
  },
  async partner_review({ store, home, who, b, c }) {
    const p = c.partners.find((x) => x.id === b.id && x.status !== 'left'); need(p, 'That institution was not found'); need(b.status === 'approved' || b.status === 'declined', 'Pick approve or decline');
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
export async function actCampus(store: Store, home: string, kit: SectorStore, who: CampusWho, b: Record<string, unknown>): Promise<void> {
  const name = String(b.action), member = Object.hasOwn(MEMBER, name);
  need(member || (Object.hasOwn(ADMIN, name) && who.admin), 'You cannot do that');
  const desk = await loadCampus(store, home, kit);
  await (member ? MEMBER : ADMIN)[name]({ store, home, kit, who, b, c: desk.c, desk });
}

/** What one person may see. An institution sees a student only when approved and only after the student agreed. */
export function viewCampus(desk: CampusDesk, who: CampusWho | null) {
  const { c, region, people } = desk, email = (x: { contactId: string }) => people.get(x.contactId)?.email ?? '', said = (x: { contactId: string }) => people.get(x.contactId)?.said ?? '';
  // A recorded fee outlives the person's details, because the accounts need it. Only SIXXAB sees it, with no contact.
  const admin = who?.admin ?? false, live = c.requests.filter((r) => !r.withdrawn), shown = admin ? c.requests.filter((r) => !r.withdrawn || r.fee) : live, names = new Map(c.partners.map((p) => [p.id, p]));
  const institutions = (r: CampusRequest) => r.offered.flatMap((id) => { const p = names.get(id); return p?.status === 'approved' ? [{ id, name: p.name, country: p.country, web: p.web, agreed: r.agreed.includes(id) }] : []; });
  const show = (r: CampusRequest) => ({ id: r.id, at: r.at, who: r.who, from: r.from, country: r.country, deal: r.deal, want: said(r), inst: r.inst, stage: r.stage, institutions: institutions(r), erased: r.withdrawn, contact: admin ? email(r) : '', fee: admin ? r.fee : 0 });
  const mine = who ? c.partners.filter((p) => p.userId === who.userId) : [], ok = new Set(mine.filter((p) => p.status === 'approved').map((p) => p.id));
  return {
    open: campusOpen(desk), admin, me: who?.label ?? '',
    requests: who ? shown.filter((r) => admin || r.userId === who.userId).map((r) => ({ ...show(r), mine: r.userId === who.userId })) : [],
    students: live.filter((r) => r.agreed.some((id) => ok.has(id))).map((r) => ({ id: r.id, want: said(r), from: r.from, country: r.country, who: r.who, stage: r.stage, contact: email(r) })),
    partners: (admin ? c.partners : mine).filter((p) => p.status !== 'left').map(({ userId, contactId, ...p }) => ({ ...p, need: said({ contactId }), contact: admin ? email({ contactId }) : '', mine: userId === who?.userId })),
    interests: c.interests.filter((x) => !x.erased && (admin || x.userId === who?.userId)).map((x) => ({ id: x.id, want: said(x), contact: admin ? email(x) : '' })),
    gates: admin ? { ...c.gates, ...region?.checks } : {}, cleared: admin ? c.cleared : [],
  };
}

const ALERTS_PER_DAY = 20;
const ALERT: Record<string, string> = { request: 'New study request', partner: 'New institution to check', interest: 'New investor interest' };
/** The alert to SIXXAB after something new arrives, or null. It holds no personal details: those stay on the desk. */
export function campusAlert(action: string, c: Campus, to: string[], url: string, now = Date.now()): { to: string[]; subject: string; text: string } | null {
  const what = Object.hasOwn(ALERT, action) ? ALERT[action] : undefined; if (!what || !to.length) return null;
  const today = [...c.requests, ...c.partners, ...c.interests].filter((x) => now - Date.parse(x.at) < DAY_MS).length;
  if (today > ALERTS_PER_DAY) return null;
  return { to, subject: `${what} on SIXXAB Campus`, text: `${what}. Open the desk to read it and reply:\n${url}\n\nThis email leaves out personal details on purpose.${today === ALERTS_PER_DAY ? '\nThis is the last alert for 24 hours. More may be waiting on the desk.' : ''}` };
}
