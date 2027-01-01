// The SIXXAB Local portal (sixxab.ai/local/desk): jobs customers ask for, the partners who do them, and SIXXAB's own board.
// Records are audit events in the network home org, like SIXXAB Agri. audit_log is append-only, so a job holds no name, phone,
// email or free text: contact details go to the erasable sector table and the job keeps only that row's id. Payment is in
// core/local-pay.ts; this file only remembers that an order was paid or refunded.
import { onceId } from './bills.js';
import { MAX_CODE_TRIES, PROBLEMS, REPORT_DAYS, WINDOWS, WINDOW_HOURS, actId, indiaTime, offerEnds, areasOf, attention, bookable, booked, openJob, ownerSums, perDay, priced, settle, standing, type Act, type Problem } from './fulfil.js';
import { NEEDS, countWants, needOf, type Want } from './household.js';
import { AREAS, BUSINESSES, SLOTS, STAGES, business, type BusinessId, type Stage } from './local.js';
import { basketTotal, priceLines, type OrderLine } from './local-catalog.js';
import { moneyEvent, refundProblem, type PayOrder } from './pay-page.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class LocalError extends Error { constructor(message: string, public status = 400) { super(message); } }
export const LOCAL_EVENTS = ['local.open', 'local.job', 'local.stage', 'local.assign', 'local.partner', 'local.partner_status', 'local.pay_link', 'local.paid', 'local.refunded',
  'local.auto', 'local.offer', 'local.pass', 'local.take', 'local.step', 'local.miss', 'local.cash', 'local.rate', 'local.issue', 'local.issue_state', 'local.move', 'local.agree', 'local.away', 'local.flag'] as const;
type Kind = (typeof LOCAL_EVENTS)[number];
export interface LocalWho { userId: string; label: string; admin: boolean }
export interface Job extends PayOrder { at: string; biz: BusinessId; area: string; size: number; slot: string; ref: string; stage: Stage | 'stopped'; partnerId: string | null; parent?: boolean;
  /** What was ordered from the catalogue, at the prices on that day. */
  lines?: OrderLine[];
  /** The day it is booked for. Orders from before the autopilot have none. */
  on?: string;
  /** The customer reads this to the provider to start the work. Only the customer ever sees it. */
  code?: string;
  /** The provider being asked now, the ones already asked, and a count that makes each turn's event its own. */
  offer: { partnerId: string; at: string } | null; tried: string[]; turn: number;
  step: 'accepted' | 'onway' | 'started' | null; misses: number; agreed: boolean; doneAt: string | null; fee: number;
  cash: number | null; stars: number | null; issue: { kind: Problem; at: string; state: 'open' | 'answered' | 'closed' } | null;
  /** Nobody is free, or the time passed with nobody found. Cleared when anything changes. */
  flag: 'none' | 'over' | null; quotedAt?: string; /** Problems reported so far. */ reports: number;
  /** A person at SIXXAB had to step in. */
  touched: boolean }
export interface Partner { id: string; at: string; userId: string; biz: BusinessId; area: string; people: number; ref: string; status: 'pending' | 'approved' | 'declined'; areas?: string[]; perDay?: number; /** Takes no work up to and including this day. */ awayUntil?: string | null }
export interface LocalState { open: BusinessId[]; jobs: Job[]; partners: Partner[]; /** The autopilot, and SIXXAB's share of each finished order in percent. */ auto: { on: boolean; fee: number }; noShows: { partnerId: string; at: string }[] }
type Input = Record<string, unknown>;

/** Work our own team or agents do, so it needs no outside partner. */
export const OWN_TEAM: readonly BusinessId[] = ['career', 'frontdesk', 'office', 'factory'];
const LIMITS = { perUserDay: 10, perDay: 300 }, DAY_MS = 86_400_000;
function need(ok: unknown, message: string, status = 400): asserts ok { if (!ok) throw new LocalError(message, status); }
const pick = <T extends string>(v: unknown, from: readonly T[], message: string): T => { const x = from.find((k) => k === v); need(x, message); return x; };
const whole = (v: unknown, min: number, max: number, message: string): number => { const n = Number(v); need(v !== '' && v != null && Number.isInteger(n) && n >= min && n <= max, message); return n; };

/** Folds the event log, oldest first. */
export function computeLocal(events: AuditEvent[]): LocalState {
  let open: BusinessId[] = [], auto: LocalState['auto'] = { on: true, fee: 0 };
  const noShows: LocalState['noShows'] = [];
  const jobs = new Map<string, Job>(), partners = new Map<string, Partner>();
  const change = (id: string, x: Partial<Job>) => { const j = jobs.get(id); if (j && j.stage !== 'done' && j.stage !== 'stopped') jobs.set(id, { ...j, ...x }); }; // a closed job stays closed, whatever arrives late
  const money = (id: string, x: (j: Job) => Partial<Job>) => { const j = jobs.get(id); if (j) jobs.set(id, { ...j, ...x(j) }); }; // money is remembered even on a closed job
  const FULFIL = new Set(['local.offer', 'local.pass', 'local.take', 'local.step', 'local.miss', 'local.cash', 'local.rate', 'local.issue', 'local.issue_state', 'local.move', 'local.agree', 'local.away', 'local.flag']);
  /** The steps after an order is placed. A step that no longer fits, because another got there first, changes nothing. */
  function fulfil(e: AuditEvent, d: Record<string, any>): void {
    if (e.action === 'local.away') { const p = partners.get(d.id); if (p) partners.set(d.id, { ...p, awayUntil: d.until }); return; }
    const j = jobs.get(d.id); if (!j) return;
    const at = e.at, mine = j.partnerId === d.partnerId, asked = j.offer?.partnerId === d.partnerId;
    switch (e.action) {
      case 'local.offer': if (j.stage === 'quoted' && !j.partnerId && !j.offer) change(j.id, { offer: { partnerId: d.partnerId, at }, turn: j.turn + 1, ...(d.byOwner ? { touched: true } : {}) }); break;
      case 'local.take': if (asked && j.stage === 'quoted') change(j.id, { partnerId: d.partnerId, offer: null, stage: 'active', step: 'accepted', fee: d.fee ?? 0, turn: j.turn + 1 }); break;
      case 'local.pass':
        if (!(d.why === 'late' ? asked && !mine : asked || mine) || j.step === 'started') break; // a late pass never removes someone who has just said yes
        if (d.why === 'gone' && mine && openJob(j)) noShows.push({ partnerId: d.partnerId, at });
        change(j.id, { misses: 0, flag: null, partnerId: null, offer: null, step: null, stage: j.stage === 'active' ? 'quoted' : j.stage, tried: [...j.tried, d.partnerId], turn: j.turn + 1 }); break;
      case 'local.step': if (mine && ((d.step === 'onway' && j.step === 'accepted') || (d.step === 'started' && (j.step === 'accepted' || j.step === 'onway')))) change(j.id, { step: d.step }); break;
      case 'local.miss': change(j.id, { misses: j.misses + 1 }); break;
      case 'local.flag': if (!j.partnerId && !j.offer) change(j.id, { flag: d.why }); break;
      case 'local.agree': change(j.id, { agreed: true }); break;
      case 'local.move': if (j.step !== 'started' && j.step !== 'onway') change(j.id, { misses: 0, flag: null, on: d.on, slot: d.slot, partnerId: null, offer: null, step: null, stage: j.stage === 'active' ? 'quoted' : j.stage, tried: [], turn: j.turn + 1 }); break;
      case 'local.cash': if (j.stage === 'done' && j.cash === null) money(j.id, () => ({ cash: d.amount })); break;
      case 'local.rate': if (j.stage === 'done' && j.stars === null) money(j.id, () => ({ stars: d.stars })); break;
      case 'local.issue': money(j.id, () => ({ reports: j.reports + 1, issue: { kind: d.kind, at, state: 'open' } })); break;
      case 'local.issue_state': if (j.issue && j.issue.state !== 'closed') money(j.id, () => ({ issue: { ...j.issue!, state: d.state }, ...(d.byOwner ? { touched: true } : {}) })); break;
    }
  }
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    if (e.action === 'local.open') open = d.open ? [...open.filter((b) => b !== d.biz), d.biz] : open.filter((b) => b !== d.biz);
    else if (e.action === 'local.job') jobs.set(d.record.id, { ...d.record, at: e.at, stage: 'new', partnerId: null, quote: null, offer: null, tried: [], turn: 0, step: null, misses: 0, agreed: false, doneAt: null, fee: 0, cash: null, stars: null, issue: null, flag: null, reports: 0, touched: false });
    else if (e.action === 'local.stage') change(d.id, { stage: d.stage, ...(d.quote == null ? {} : { quote: d.quote }), ...(d.stage === 'done' ? { doneAt: e.at } : {}), ...(d.stage === 'quoted' ? { quotedAt: e.at } : {}), ...(d.byOwner ? { touched: true } : {}), ...(d.stage === 'active' || d.stage === 'done' || d.stage === 'stopped' ? { offer: null } : {}) });
    else if (e.action === 'local.assign') change(d.id, { partnerId: d.partnerId, offer: null, touched: true }); // a choice by hand ends any open offer
    else if (e.action === 'local.auto') auto = { on: d.on, fee: d.fee };
    else if (FULFIL.has(e.action)) fulfil(e, d);
    else if (['local.pay_link', 'local.paid', 'local.refunded'].includes(e.action)) money(d.id, (j) => moneyEvent(j, e.action.slice('local.'.length), d, e.at));
    else if (e.action === 'local.partner') partners.set(d.record.id, { ...d.record, at: e.at, status: 'pending' });
    else if (e.action === 'local.partner_status') { const p = partners.get(d.id); if (p) partners.set(d.id, { ...p, status: d.status }); }
  }
  return { open, jobs: [...jobs.values()], partners: [...partners.values()], auto, noShows };
}
export const loadLocal = async (store: Store, home: string): Promise<LocalState> => computeLocal(await store.listAuditByActions(home, [...LOCAL_EVENTS]));

/** Refuses a request before any contact detail is saved: the business must be switched on and allowed here at all. */
export function checkAsk(s: LocalState, b: Input): { biz: BusinessId; area: string } {
  const x = business(b.biz); need(x, 'Pick a service');
  need(!x.closed, x.closed ?? '', 409);
  need(s.open.includes(x.id), `${x.name} is not open yet. Please check back soon.`, 409);
  need(x.buyer !== 'parent' || b.action === 'partner' || b.parent === true, 'A parent or guardian must send this request');
  return { biz: x.id, area: pick(b.area, AREAS, 'Pick your area') };
}
const startCode = () => String(1000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 9000));
/** Everything wrong with a job or a partner offer, found before the contact details are saved. */
export function checkRequest(s: LocalState, who: LocalWho, b: Input) {
  const base = checkAsk(s, b), mine = [...s.jobs, ...s.partners], recent = mine.filter((r) => Date.now() - Date.parse(r.at) < DAY_MS);
  if (recent.length >= LIMITS.perDay || recent.filter((r) => r.userId === who.userId).length >= LIMITS.perUserDay) throw new LocalError('That is a lot for one day. Please try again tomorrow.', 429);
  if (b.action === 'job' && b.lines !== undefined) {
    const lines = priceLines(base.biz, b.lines); need(lines, 'Check what is in your basket');
    need(typeof b.address === 'string' && b.address.trim().length >= 8, 'Add the full address, with the flat and building');
    const on = String(b.on ?? ''), slot = pick(b.slot, WINDOWS, 'Pick a time'); need(bookable(on, slot), 'Pick a day and time at least two hours from now and within 30 days');
    return { ...base, size: lines.reduce((n, l) => n + l.qty, 0), slot, on, code: startCode(), lines, ...(b.parent === true ? { parent: true } : {}) };
  }
  if (b.action === 'job') return { ...base, size: whole(b.size, 1, 100_000, 'Check the size of the job'), slot: pick(b.slot, SLOTS, 'Pick a time'), ...(b.parent === true ? { parent: true } : {}) };
  need(!s.partners.some((p) => p.userId === who.userId && p.biz === base.biz && p.status !== 'declined'), 'You have already offered this service');
  const people = whole(b.people, 1, 5_000, 'Check the number of people'); if (b.areas === undefined) return { ...base, people };
  const areas = [...new Set(Array.isArray(b.areas) ? b.areas : [])].map((a) => pick(a, AREAS, 'Pick your areas')); need(areas.length, 'Pick your areas');
  return { ...base, area: areas[0], people, areas, perDay: whole(b.perDay, 1, 200, 'Check how many jobs you can do in a day') };
}

interface Ctx { write: (action: Kind, detail: Input) => Promise<void>; /** Saves only the first of many at the same moment. */ claim: (key: string[], action: Kind, detail: Input) => Promise<boolean>; who: LocalWho; b: Input; s: LocalState }
const jobOf = ({ s, b }: Ctx): Job => { const j = s.jobs.find((x) => x.id === b.id); need(j, 'That job was not found', 404); return j; };
const running = (j: Job) => need(j.stage !== 'done' && j.stage !== 'stopped', 'This job is already closed');
const isPartner = (s: LocalState, who: LocalWho, j: Job) => s.partners.some((p) => p.id === j.partnerId && p.userId === who.userId && p.status === 'approved');

const ANYONE: Record<string, (x: Ctx) => Promise<void>> = {
  /** The customer, or SIXXAB, may stop a job that is still open. */
  async stop(x) {
    const j = jobOf(x); need(x.who.admin || j.userId === x.who.userId, 'That job was not found', 404); running(j);
    need(x.who.admin || j.step !== 'started', 'The work has started. Use Get help on this order', 409);
    await x.write('local.stage', { id: j.id, stage: 'stopped', summary: 'Stopped a job', ...(x.who.admin && j.userId !== x.who.userId ? { byOwner: true } : {}) });
  },
  /** The partner doing the work may only say it is finished. */
  async finish(x) {
    const j = jobOf(x); need(isPartner(x.s, x.who, j), 'That job was not found', 404); need(j.stage === 'active', 'Only a running job can be finished');
    need(!booked(j) || j.step === 'started', 'Start the work with the customer’s code first', 409);
    await x.write('local.stage', { id: j.id, stage: 'done', summary: 'Partner finished a job' });
  },
  // ---------- the customer ----------
  /** Says yes to a price SIXXAB set by hand. */
  async agree(x) { const j = owned(x); running(j); need(j.stage === 'quoted' && !priced(j) && !j.agreed, 'There is no price to accept'); await x.write('local.agree', { id: j.id, summary: 'Customer accepted the price' }); },
  async move(x) {
    const j = owned(x); running(j); need(booked(j), 'This order has no fixed day'); need(j.step !== 'started' && j.step !== 'onway', 'The provider is already on the way. Use Get help on this order', 409);
    const on = String(x.b.on ?? ''), slot = pick(x.b.slot, WINDOWS, 'Pick a time'); need(bookable(on, slot), 'Pick a day and time at least two hours from now and within 30 days'); need(j.turn < MAX_TURNS, 'This order has changed too often. Please stop it and order again', 409);
    await x.write('local.move', { id: j.id, on, slot, summary: 'Customer changed the day' });
  },
  async rate(x) { const j = owned(x); need(j.stage === 'done' && j.stars === null && Boolean(j.partnerId), 'You can rate finished work once'); await x.write('local.rate', { id: j.id, stars: whole(x.b.stars, 1, 5, 'Pick one to five stars'), summary: 'Customer rated the work' }); },
  /** Something is wrong. A provider who never came is replaced at once. Work that is not right goes back to the provider first. */
  async problem(x) {
    const j = owned(x), kind = pick(x.b.kind, PROBLEMS, 'Pick what is wrong'); need(j.stage !== 'stopped' || kind === 'money' || kind === 'safety', 'This order was stopped');
    need(!j.doneAt || Date.now() - Date.parse(j.doneAt) < REPORT_DAYS * DAY_MS, 'Please write to support about older orders', 409); need(!j.issue || j.issue.state === 'closed', 'We already have a report on this order', 409); need(j.reports < MAX_REPORTS, 'A person at SIXXAB has your reports on this order and will call you', 409);
    if (kind === 'late') {
      need(booked(j) && j.partnerId && j.stage === 'active' && j.step !== 'started', 'Nobody is due on this order now'); need(Date.now() > windowEnd(j), 'They can still come within the time you picked', 409);
      await x.write('local.pass', { id: j.id, partnerId: j.partnerId, why: 'gone', summary: 'A provider did not come' }); return;
    }
    await x.write('local.issue', { id: j.id, kind, summary: `Customer reported a problem: ${kind}` });
  },
  async solved(x) { const j = owned(x); need(j.issue && j.issue.state !== 'closed', 'There is nothing to close'); await x.write('local.issue_state', { id: j.id, state: 'closed', summary: 'Customer closed a report' }); },
  // ---------- the provider ----------
  async take(x) { const j = jobOf(x), p = askedOf(x, j); await x.write('local.take', { id: j.id, partnerId: p.id, fee: x.s.auto.fee, summary: 'Provider took an order' }); },
  async decline(x) { const j = jobOf(x), p = askedOf(x, j); await x.write('local.pass', { id: j.id, partnerId: p.id, why: 'no', summary: 'Provider declined an order' }); },
  /** Gives back an order already taken. It counts against the provider only when it is given back on the day. */
  async giveback(x) { const j = doing(x); need(j.step !== 'started', 'The work has started', 409); await x.write('local.pass', { id: j.id, partnerId: j.partnerId, why: Date.now() > dayStart(j) ? 'gone' : 'no', summary: 'Provider gave an order back' }); },
  async onway(x) { const j = doing(x); need(j.step === 'accepted', 'You already said so'); await x.write('local.step', { id: j.id, partnerId: j.partnerId, step: 'onway', summary: 'Provider is on the way' }); },
  async begin(x) {
    const j = doing(x); need(j.step === 'accepted' || j.step === 'onway', 'The work has started'); need(j.misses < MAX_CODE_TRIES, 'Too many wrong codes. SIXXAB will call you', 409);
    // Each try takes one of five places before the code is compared, so many guesses sent at once are still five.
    let mine = false; for (let n = j.misses + 1; n <= MAX_CODE_TRIES && !mine; n += 1) mine = await x.claim(['try', j.id, String(j.turn), String(n)], 'local.miss', { id: j.id, summary: 'A start code was tried' });
    need(mine, 'Too many wrong codes. SIXXAB will call you', 409);
    if (String(x.b.code ?? '') !== j.code) { throw new LocalError('That code is not right. Ask the customer to read it from the app'); }
    await x.write('local.step', { id: j.id, partnerId: j.partnerId, step: 'started', summary: 'Work started' });
  },
  async cash(x) { const j = jobOf(x); need(isPartner(x.s, x.who, j), 'That job was not found', 404); need(j.stage === 'done' && j.cash === null && !j.paid && j.quote, 'There is nothing to collect on this order'); await x.write('local.cash', { id: j.id, amount: j.quote, summary: 'Provider was paid by the customer' }); },
  async fixed(x) { const j = jobOf(x); need(isPartner(x.s, x.who, j), 'That job was not found', 404); need(j.issue?.kind === 'quality' && j.issue.state === 'open', 'There is nothing to answer'); await x.write('local.issue_state', { id: j.id, state: 'answered', summary: 'Provider put the work right' }); },
  async away(x) {
    const p = x.s.partners.find((k) => k.id === x.b.id && k.userId === x.who.userId); need(p, 'That service was not found', 404); const until = x.b.until ? String(x.b.until) : null;
    need(until === null || (/^\d{4}-\d{2}-\d{2}$/.test(until) && Number.isFinite(Date.parse(until))), 'Pick a day'); await x.write('local.away', { id: p.id, until, summary: until ? 'Provider is away' : 'Provider is back' });
  },
};
const MAX_TURNS = 12, MAX_REPORTS = 3;
const windowEnd = (j: Job & { on: string }) => indiaTime(j.on, WINDOW_HOURS[j.slot as keyof typeof WINDOW_HOURS]?.[1] ?? 21), dayStart = (j: Job) => indiaTime(j.on!, 0);
const owned = (x: Ctx): Job => { const j = jobOf(x); need(j.userId === x.who.userId, 'That job was not found', 404); return j; };
const askedOf = (x: Ctx, j: Job): Partner => { const p = x.s.partners.find((k) => k.id === j.offer?.partnerId && k.userId === x.who.userId && k.status === 'approved'); need(p, 'This order has gone to someone else', 409); return p; };
const doing = (x: Ctx): Job => { const j = jobOf(x); need(isPartner(x.s, x.who, j), 'That job was not found', 404); need(j.stage === 'active' && booked(j), 'This order is not running'); return j; };
const ADMIN: Record<string, (x: Ctx) => Promise<void>> = {
  async open({ write, b }) {
    const x = business(b.biz); need(x, 'Pick a service'); need(typeof b.open === 'boolean', 'Say open or closed');
    need(!(b.open && x.closed), x.closed ?? '', 409);
    await write('local.open', { biz: x.id, open: b.open, summary: `${x.name}: ${b.open ? 'open' : 'closed'}` });
  },
  async stage(x) {
    const j = jobOf(x); running(j);
    const next = STAGES[STAGES.indexOf(j.stage as Stage) + 1]; need(x.b.stage === next, `The next step is: ${next}`);
    // An order whose items all have a price is quoted at that price unless SIXXAB types another amount.
    const sum = basketTotal(j.lines ?? []), asked = x.b.quote === undefined || x.b.quote === '' ? (sum.quote ? undefined : sum.total || undefined) : x.b.quote;
    const quote = next === 'quoted' ? whole(asked, 1, 10_000_000, 'Add the quoted amount in rupees') : null;
    need(next !== 'active' || OWN_TEAM.includes(j.biz) || x.s.partners.some((p) => p.id === j.partnerId && p.status === 'approved'), 'Choose an approved partner to do the work first');
    await x.write('local.stage', { id: j.id, stage: next, quote, byOwner: true, summary: `Job moved to ${next}` });
  },
  async assign(x) {
    const j = jobOf(x); running(j);
    const p = x.s.partners.find((k) => k.id === x.b.partnerId && k.status === 'approved' && k.biz === j.biz); need(p, 'Pick an approved partner for this service');
    await x.write('local.assign', { id: j.id, partnerId: p.id, summary: 'Chose who does a job' });
  },
  /** The autopilot switch and SIXXAB's share. */
  async auto({ write, b }) { need(typeof b.on === 'boolean', 'Say on or off'); const fee = whole(b.fee, 0, 30, 'The share is 0 to 30 percent'); await write('local.auto', { on: b.on, fee, summary: `Autopilot ${b.on ? 'on' : 'off'}, share ${fee}%` }); },
  /** Sets the price of an order that has no catalogue price. The customer says yes before anyone is sent. */
  async price(x) { const j = jobOf(x); running(j); need(booked(j) && j.stage === 'new', 'This order already has a price'); await x.write('local.stage', { id: j.id, stage: 'quoted', quote: whole(x.b.quote, 1, 10_000_000, 'Add the amount in rupees'), byOwner: true, summary: 'Set a price' }); },
  /** Sends an order to one provider by hand. They still choose to take it. */
  async send(x) {
    const j = jobOf(x); running(j); need(booked(j) && j.stage === 'quoted' && !j.partnerId && !j.offer && (priced(j) || j.agreed), 'This order cannot be sent now', 409);
    const p = x.s.partners.find((k) => k.id === x.b.partnerId && k.status === 'approved' && k.biz === j.biz); need(p, 'Pick an approved partner for this service'); await x.write('local.offer', { id: j.id, partnerId: p.id, byOwner: true, summary: 'Sent an order to a provider' });
  },
  async settled(x) { const j = jobOf(x); need(j.issue && j.issue.state !== 'closed', 'There is nothing to close'); await x.write('local.issue_state', { id: j.id, state: 'closed', byOwner: true, summary: 'SIXXAB closed a report' }); },
  /** Notes a refund the owner has already made in Razorpay. This moves no money. */
  async refunded(x) {
    const j = jobOf(x), why = refundProblem(j, x.b.ref, j.cash !== null); need(!why, why ?? '');
    await x.write('local.refunded', { id: j.id, ref: x.b.ref, summary: 'Noted a refund' });
  },
  async partner_review({ write, b, s }) {
    const p = s.partners.find((k) => k.id === b.id); need(p, 'That partner was not found', 404);
    if (b.status === 'declined') for (const j of s.jobs.filter((k) => openJob(k) && k.step !== 'started' && (k.partnerId === p.id || k.offer?.partnerId === p.id))) await write('local.pass', { id: j.id, partnerId: p.id, why: 'removed', summary: 'A provider was removed' });
    await write('local.partner_status', { id: p.id, status: pick(b.status, ['approved', 'declined'] as const, 'Pick approve or decline'), summary: 'Reviewed a partner' });
  },
};
export const writer = (store: Store, home: string, who: LocalWho): Ctx['write'] => (action, detail) => store.audit({ id: newId(), orgId: home, at: nowIso(), actor: who.admin ? who.label : `Local member ${who.userId.slice(0, 8)}`, action, taskId: null, detail });
/** Saves a checked job or partner offer. `ref` is the id of the erasable contact row. */
export async function saveRequest(store: Store, home: string, who: LocalWho, kind: 'job' | 'partner', record: ReturnType<typeof checkRequest>, ref: string): Promise<void> {
  await writer(store, home, who)(kind === 'job' ? 'local.job' : 'local.partner', { record: { id: newId(), userId: who.userId, ref, ...record }, summary: kind === 'job' ? 'Asked for a service' : 'Offered to be a partner' });
}
export async function actLocal(store: Store, home: string, who: LocalWho, b: Input): Promise<void> {
  const name = String(b.action), has = (o: object) => Object.prototype.hasOwnProperty.call(o, name);
  need(has(ANYONE) || (has(ADMIN) && who.admin), 'You cannot do that', 403);
  await (has(ANYONE) ? ANYONE : ADMIN)[name]({ write: writer(store, home, who), claim: async (key, action, detail) => store.auditOnce({ id: await onceId(home, ...key), orgId: home, at: nowIso(), actor: `Local member ${who.userId.slice(0, 8)}`, action, taskId: null, detail }), who, b, s: await loadLocal(store, home) });
}

/** What one person may see: a customer their own jobs, a partner the jobs given to them, SIXXAB everything. */
export function viewLocal(s: LocalState, who: LocalWho | null, pay: { ready: boolean; mode: 'test' | 'live' | null } = { ready: false, mode: null }) {
  const services = BUSINESSES.map((b) => ({ id: b.id, open: s.open.includes(b.id), closed: b.closed ?? null }));
  if (!who) return { services, pay, auto: s.auto, admin: false, jobs: [], work: [], asked: [], offers: [], board: null };
  const mine = <T extends { userId: string }>(a: T[]) => a.filter((x) => x.userId === who.userId).reverse();
  const plain = ({ ref: _ref, userId: _user, link: _link, tries: _tries, offer, tried: _tried, turn: _turn, misses: _misses, fee: _fee, touched: _touched, reports: _reports, ...j }: Job) => ({ ...j, looking: booked(j as Job) && j.stage === 'quoted' && !j.partnerId, asking: Boolean(offer), needsYes: j.stage === 'quoted' && booked(j as Job) && !priced(j as Job) && !j.agreed });
  /** A partner needs the work, not the customer's payment, start code or stars. */
  const workOnly = (j: Job) => { const { paid, refunded: _refunded, code: _code, ...x } = plain(j); return { ...x, online: Boolean(paid), share: Math.round(((j.quote ?? 0) * j.fee) / 100), wrongCodes: j.misses }; };
  const own = s.partners.filter((p) => p.userId === who.userId && p.status === 'approved'), ids = new Set(own.map((p) => p.id));
  return { services, pay, auto: s.auto, admin: who.admin, label: who.label, jobs: mine(s.jobs).map(plain), work: s.jobs.filter((j) => isPartner(s, who, j)).reverse().map(workOnly),
    /** Orders waiting for this provider's yes or no. No name, phone or address until they say yes. */
    asked: s.jobs.filter((j) => j.offer && ids.has(j.offer.partnerId) && openJob(j)).map((j) => ({ id: j.id, biz: j.biz, area: j.area, on: j.on!, slot: j.slot, lines: j.lines, quote: j.quote, answerBy: new Date(offerEnds(j)).toISOString() })),
    offers: mine(s.partners).map((p) => { const { ref: _ref, userId: _user, ...x } = p; return { ...x, areas: areasOf(p), perDay: perDay(p), ...standing(s, p) }; }),
    board: who.admin ? { jobs: [...s.jobs].reverse().map(({ code: _code, ...j }) => j), partners: [...s.partners].reverse().map((p) => ({ ...p, ...standing(s, p) })), attention: attention(s, OWN_TEAM), sums: ownerSums(s) } : null };
}
export type LocalView = ReturnType<typeof viewLocal>;

// ---------- the autopilot ----------

const AUTOPILOT = 'Homsaya autopilot';
/** Does what the rules say until nothing is left to do. Each act is saved once, however many people load the app at that moment. Returns what it did. */
export async function runAutopilot(store: Store, home: string, now = Date.now(), /** Filled as each act is saved, so a caller can still tell people when a later save fails. */ did: Act[] = []): Promise<{ s: LocalState; did: Act[] }> {
  for (let round = 0; ; round += 1) {
    const s = await loadLocal(store, home), todo = round < 8 ? settle(s, now, OWN_TEAM) : []; if (!todo.length) return { s, did };
    const before = did.length;
    for (const a of todo.slice(0, 50)) if (await store.auditOnce({ id: await actId(home, a), orgId: home, at: nowIso(), actor: AUTOPILOT, action: a.action, taskId: null, detail: a.detail })) did.push(a);
    if (did.length === before) return { s: await loadLocal(store, home), did }; // someone else is doing these, or has done them
  }
}

// ---------- what people would like next ----------

/** One row for each person and need. Its id is made from both, so asking twice, or a thousand times at once, still counts once. The row names no account. */
const wantId = (home: string, who: LocalWho, n: string) => onceId(home, 'want', who.userId, n);
/** Counts a wish for something no one serves yet. It is not an order: nothing is promised and no business is told who asked. */
export async function saveWant(store: Store, home: string, who: LocalWho, b: Input): Promise<void> {
  const n = needOf(b.need); need(n, 'Pick a service'); const area = pick(b.area, AREAS, 'Pick your area');
  await store.auditOnce({ id: await wantId(home, who, n.id), orgId: home, at: nowIso(), actor: 'Homsaya household', action: 'local.want', taskId: null, detail: { need: n.id, area, summary: 'Asked for a new service' } });
}
/** The signed-in person's own wishes, and for SIXXAB the counts. Kept apart from orders, so wishes can never crowd them out. */
export async function viewWants(store: Store, home: string, who: LocalWho | null): Promise<{ wants: { need: string; area: string }[]; demand: ReturnType<typeof countWants> | null }> {
  if (!who) return { wants: [], demand: null };
  const all = (await store.listAuditByActions(home, ['local.want'])).map((e): Want => ({ id: e.id, need: String(e.detail.need), area: String(e.detail.area) }));
  const mine = new Set(await Promise.all(NEEDS.map((n) => wantId(home, who, n.id))));
  return { wants: all.filter((w) => mine.has(w.id)).map((w) => ({ need: w.need, area: w.area })), demand: who.admin ? countWants(all) : null };
}
