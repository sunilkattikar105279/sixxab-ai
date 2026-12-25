// SIXXAB Agri price desk (sixxab.ai/agri/desk): farmer groups, their crop lots, and what each sale really paid.
// Records are audit events in the network home org, like SIXXAB Tech. The gates live here, on the server. No fee, no bids, no
// buyers and no money. audit_log is append-only, so nothing here stores a
// farmer's name, a phone number or the sign-in email: a person is an account id, and a group is checked by its short code.
import { CROP_ID, median, type MarketPrice } from './agri-feed.js';
import { GATES, PACKS, packOf, type Gates } from './agri.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class AgriError extends Error {}
export class AgriLimitError extends AgriError {}
export const AGRI_EVENTS = ['agri.checks', 'agri.group', 'agri.group_status', 'agri.lot', 'agri.withdraw', 'agri.sale'] as const;
type Kind = (typeof AGRI_EVENTS)[number];
export interface AgriWho { userId: string; label: string; admin: boolean }

/** The launch checks a free price desk needs. Selling, fees and payments need all of GATES. */
export const PILOT_CHECKS = ['law', 'privacy', 'grievance', 'data'] as const;
export interface Group { id: string; at: string; userId: string; name: string; town: string; district: string; state: string; members: number; status: 'pending' | 'approved' | 'declined' }
export interface DeskLot { id: string; at: string; userId: string; crop: string; qty: number; grade: string; ask: number; days: number; status: 'open' | 'sold' | 'withdrawn' }
export interface Sale { id: string; at: string; userId: string; lotId: string; crop: string; qty: number; market: string; district: string; state: string; got: number; shown: number | null; shownOn: string }
export interface Desk { checks: Record<string, Gates>; groups: Group[]; lots: DeskLot[]; sales: Sale[] }

const LIMITS = { perUserDay: 30, perDay: 600 }, DAY_MS = 86_400_000;
const PERSONAL = /[^\s@]+@[^\s@]+\.[a-z]{2,}|(?<!\d)(?:\+?\d[ -]?){10,14}(?!\d)/i;
function need(ok: unknown, message: string): asserts ok { if (!ok) throw new AgriError(message); }
const text = (v: unknown, min: number, max: number, what: string): string => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  need(t.length >= min, `Add the ${what}`); need(!PERSONAL.test(t), 'Take out the phone number or email address'); return t;
};
const num = (v: unknown, min: number, max: number, what: string): number => { const n = Math.round(Number(v)); need(v !== '' && v != null && Number.isFinite(n) && n >= min && n <= max, `Check the ${what}`); return n; };

/** What SIXXAB asks a group to read out before approving it, so nobody can join in another group's name. */
export const groupCode = (userId: string): string => userId.replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase();

/** Folds the event log, oldest first. */
export function computeAgri(events: AuditEvent[]): Desk {
  const checks: Record<string, Gates> = {}, groups = new Map<string, Group>(), lots = new Map<string, DeskLot>(), sales: Sale[] = [];
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    if (e.action === 'agri.checks') checks[d.state] = d.checks;
    else if (e.action === 'agri.group') groups.set(d.record.id, { ...d.record, at: e.at, status: 'pending' });
    else if (e.action === 'agri.group_status') { const g = groups.get(d.id); if (g) groups.set(d.id, { ...g, status: d.status }); }
    else if (e.action === 'agri.lot') lots.set(d.record.id, { ...d.record, at: e.at, status: 'open' });
    else if (e.action === 'agri.withdraw') { const l = lots.get(d.id); if (l?.status === 'open') lots.set(d.id, { ...l, status: 'withdrawn' }); }
    else if (e.action === 'agri.sale') { const l = lots.get(d.record.lotId); if (l?.status === 'open') { lots.set(l.id, { ...l, status: 'sold' }); sales.push({ ...d.record, at: e.at }); } }
  }
  return { checks, groups: [...groups.values()], lots: [...lots.values()], sales };
}
export const loadAgri = async (store: Store, home: string): Promise<Desk> => computeAgri(await store.listAuditByActions(home, [...AGRI_EVENTS]));

/** Only a state whose law we have read can open, and only while every pilot check is done. */
const readStates = PACKS.filter((p) => p.src.length > 0);
export const stateOpen = (d: Desk, state: string): boolean => { const p = packOf(state); return p.n === state && readStates.includes(p) && PILOT_CHECKS.every((k) => d.checks[p.id]?.[k] === true); };
const latestGroup = (d: Desk, who: AgriWho): Group | null => d.groups.filter((g) => g.userId === who.userId).pop() ?? null;
/** The desk itself: an approved group in an open state, or SIXXAB. */
export function maySeePrices(d: Desk, who: AgriWho | null): boolean {
  if (!who) return false;
  const g = latestGroup(d, who);
  return who.admin || (g?.status === 'approved' && stateOpen(d, g.state));
}
function member(d: Desk, who: AgriWho): Group {
  const g = latestGroup(d, who); need(g?.status === 'approved', 'Your group has not been approved yet'); need(stateOpen(d, g.state), `The price desk is not open in ${g.state}`); return g;
}
function limit(d: Desk, who: AgriWho, now = Date.now()) {
  const day = [...d.groups, ...d.lots, ...d.sales].filter((x) => now - Date.parse(x.at) < DAY_MS);
  if (day.length >= LIMITS.perDay || day.filter((x) => x.userId === who.userId).length >= LIMITS.perUserDay) throw new AgriLimitError('That is a lot for one day. Please try again tomorrow.');
}

type Input = Record<string, unknown>;
export type Lookup = (crop: string) => Promise<MarketPrice[]>;
interface Ctx { write: (action: Kind, detail: Record<string, unknown>) => Promise<void>; who: AgriWho; b: Input; d: Desk; lookup: Lookup }
type Act = (x: Ctx) => Promise<void>;
const MEMBER: Record<string, Act> = {
  async group({ write, who, b, d }) {
    const state = String(b.state ?? ''); need(stateOpen(d, state), 'The price desk is not open in this state yet'); limit(d, who);
    need(b.agree === true, 'Please agree to the notice first');
    const old = latestGroup(d, who); need(!old || old.status === 'declined', 'You have already sent your group');
    const record = { id: newId(), userId: who.userId, name: text(b.name, 3, 100, 'name of the group'), town: text(b.town, 2, 60, 'town'), district: text(b.district, 2, 60, 'district'), state, members: num(b.members, 1, 100_000, 'number of farmers') };
    await write('agri.group', { record, summary: `${record.name} asked to join the price desk` });
  },
  async lot({ write, who, b, d }) {
    member(d, who); limit(d, who);
    const crop = String(b.crop ?? ''); need(CROP_ID.test(crop) && crop.length <= 80, 'Pick a crop from the list');
    const record = { id: newId(), userId: who.userId, crop, qty: num(b.qty, 1, 100_000, 'quantity'), grade: text(b.grade, 1, 60, 'grade'), ask: num(b.ask, 1, 10_000_000, 'price you hope for'), days: num(b.days, 0, 365, 'days until ready') };
    await write('agri.lot', { record, summary: 'Saved a crop lot' });
  },
  async withdraw({ write, who, b, d }) {
    const l = d.lots.find((x) => x.id === b.id && x.userId === who.userId); need(l, 'That lot was not found'); need(l.status === 'open', 'This lot is already closed');
    await write('agri.withdraw', { id: l.id, summary: 'Took back a crop lot' });
  },
  async sale({ write, who, b, d, lookup }) {
    member(d, who); limit(d, who);
    const l = d.lots.find((x) => x.id === b.id && x.userId === who.userId); need(l, 'That lot was not found'); need(l.status === 'open', 'This lot is already closed');
    const market = text(b.market, 2, 120, 'market'), district = text(b.district, 2, 60, 'district'), state = text(b.state, 2, 60, 'state'), got = num(b.got, 1, 10_000_000, 'price you were paid');
    // The compared price is read here, never taken from the browser. If the feed is down the sale is saved without it.
    const seen = (await lookup(l.crop).catch(() => [])).find((p) => p.m === market && p.dist === district && p.st === state);
    const record = { id: newId(), userId: who.userId, lotId: l.id, crop: l.crop, qty: l.qty, market, district, state, got, shown: seen?.price ?? null, shownOn: seen?.date ?? '' };
    await write('agri.sale', { record, summary: 'Recorded a sale' });
  },
};
const ADMIN: Record<string, Act> = {
  async checks({ write, b }) {
    const p = PACKS.find((x) => x.id === b.state); need(p && readStates.includes(p), 'We have not read the law in this state, so it cannot open');
    const c = (b.checks ?? {}) as Input;
    await write('agri.checks', { state: p.id, checks: Object.fromEntries(GATES.map(([k]) => [k, c[k] === true])), summary: `Launch checks saved for ${p.n}` });
  },
  async group_review({ write, b, d }) {
    const g = d.groups.find((x) => x.id === b.id); need(g, 'That group was not found'); need(b.status === 'approved' || b.status === 'declined', 'Pick approve or decline');
    await write('agri.group_status', { id: g.id, status: b.status, summary: `${g.name}: ${b.status}` });
  },
};
export async function actAgri(store: Store, home: string, who: AgriWho, b: Input, lookup: Lookup): Promise<void> {
  const name = String(b.action), own = (o: object) => Object.prototype.hasOwnProperty.call(o, name);
  need(own(MEMBER) || (own(ADMIN) && who.admin), 'You cannot do that');
  const write: Ctx['write'] = (action, detail) => store.audit({ id: newId(), orgId: home, at: nowIso(), actor: who.admin ? who.label : `Agri group ${groupCode(who.userId)}`, action, taskId: null, detail });
  await (own(MEMBER) ? MEMBER : ADMIN)[name]({ write, who, b, d: await loadAgri(store, home), lookup });
}

/** How close our prices were to real sales: the middle gap, in percent of the price we showed. */
function resultOf(sales: Sale[]) {
  const gaps = sales.filter((x) => x.shown).map((x) => (Math.abs(x.got - x.shown!) / x.shown!) * 100);
  return { sales: sales.length, compared: gaps.length, gap: gaps.length ? Math.round(median(gaps) * 10) / 10 : null };
}
const coded = <T extends Group | null>(g: T) => g && { ...g, code: groupCode(g.userId) };
/** What one person may see: a group sees its own records, SIXXAB sees all, a visitor sees which states are open. */
export function viewAgri(d: Desk, who: AgriWho | null) {
  const open = readStates.filter((p) => stateOpen(d, p.n)).map((p) => p.n), admin = who?.admin ?? false;
  const mine = <T extends { userId: string }>(a: T[]) => a.filter((x) => x.userId === who?.userId).reverse(), sales = mine(d.sales);
  return { open, admin, label: who?.label ?? '', prices: maySeePrices(d, who), group: who ? coded(latestGroup(d, who)) : null, lots: mine(d.lots), sales, result: resultOf(admin ? d.sales : sales), groups: admin ? [...d.groups].reverse().map((g) => coded(g)) : [], checks: admin ? d.checks : {} };
}
export type AgriView = ReturnType<typeof viewAgri>;
