// SIXXAB Bazaar work that waits for a person: each desk's books (stock, money owed, campaigns), the jobs the rules find in
// them, and the drafts made from those jobs. The same gates also run in Postgres (migration 0006).
// Drafts come from fixed rules, not AI. Approving posts a stock request on the desk, or keeps words for a person to send.
// Nothing here sends a message, publishes or pays.
import { checkAd, deskWork, lateDays, reorder, type Rec } from './bazaar.js';
import { CONTACT, DAY, day, id, lines, num, oneOf, text, today } from './bazaar-input.js';
import { BazaarError, type BazaarStore, type Row } from './bazaar-store.js';
import type { Desk } from './bazaar-desk.js';

export const UNITS = ['kg', 'tonnes', 'pieces', 'boxes', 'tins', 'litres', 'metres'];
export const DRAFT_KIND: Record<string, string> = { stock: 'order', due: 'reminder', camp: 'campaign' };
const BLANK = /\[[A-Z][A-Z ]*\]/, REMIND_AGAIN = 7 * DAY, MAX_RECORDS = 300, HISTORY = 30;
const YEARS_BACK = 5 * 366;
const newest = { order: 'created_at.desc' };
const rupees = (n: number) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)}`;
const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const amount = (n: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n);

interface StockData { unit: string; stock: number; daily: number; lead: number; pack: number }
interface DueData { amount: number; due: string }
interface CampData { product: string; offer: string; terms: string; link: string; ends: string; budget: number; cap: number; spent: number; leads: number }

/** What each kind of record holds. Anything else that was sent is dropped. */
const READ: Record<string, (b: Row) => StockData | DueData | CampData> = {
  stock: (b) => ({ unit: oneOf(b.unit, UNITS, 'unit'), stock: num(b.stock, 'In stock now', 0, 1e7), daily: num(b.daily, 'Sold in a day', 0, 1e6), lead: Math.trunc(num(b.lead, 'Days to arrive', 0, 120)), pack: num(b.pack, 'Pack size', 0, 1e6) || 1 }),
  due: (b) => ({ amount: num(b.amount, 'Amount', 1, 1e8), due: day(b.due, 'Due date', YEARS_BACK) }),
  camp: (b) => ({
    product: text(b.product, 'Product', 2, 80), offer: text(b.offer, 'Offer', 5, 160), terms: text(b.terms, 'Terms', 5, 300), link: text(b.link, 'Address or link', 3, 200),
    ends: day(b.ends, 'Offer ends'), budget: num(b.budget, 'Monthly budget', 1, 1e8), cap: num(b.cap, 'Most to pay per enquiry', 1, 1e6), spent: num(b.spent ?? 0, 'Spent so far', 0, 1e8), leads: Math.trunc(num(b.leads ?? 0, 'Enquiries so far', 0, 1e6)),
  }),
};

/** A received order the shop has not counted into its stock figure yet. */
const uncounted = (r: Row, n?: Row) => n?.stage === 'delivered' && n.unit === (r.data as StockData).unit && Date.parse(String(r.counted_at)) <= Date.parse(String(n.received_at));
/** Stock already on its way: approved orders not cancelled, and received ones until the shop next counts its stock. */
function comingFor(r: Row, approved: Row[], needs: Map<unknown, Row>): number {
  return approved.filter((d) => d.record_id === r.id && d.need_id).reduce((sum, d) => {
    const n = needs.get(d.need_id), live = ['open', 'chosen', 'ordered'].includes(String(n?.stage)) || uncounted(r, n);
    return live ? sum + Number(n?.qty) : sum;
  }, 0);
}
const approvedNow = (r: Row, approved: Row[]) => approved.find((d) => d.record_id === r.id && Number(d.rev) === Number(r.rev));

/** One desk record in the shape the shared rules read (core/bazaar.ts). */
function asRec(r: Row, approved: Row[], needs: Map<unknown, Row>): Rec {
  const at = Date.parse(String(r.created_at)), base = { id: String(r.id), at, name: String(r.name) };
  if (r.kind === 'stock') return { t: 'stock', ...base, ...(r.data as StockData), coming: comingFor(r, approved, needs) };
  if (r.kind === 'due') { const d = r.data as DueData; return { t: 'due', ...base, amount: d.amount, due: d.due, limit: 0 }; }
  const d = r.data as CampData;
  return { t: 'camp', ...base, status: !approvedNow(r, approved) ? 'draft' : d.spent > 0 ? 'live' : 'approved', budget: d.budget, spent: d.spent, leads: d.leads, cap: d.cap };
}

async function books(s: BazaarStore, desk: Desk) {
  const records = await s.list('records', { desk_id: desk.id }, { ...newest, limit: MAX_RECORDS });
  const drafts = await s.list('drafts', { record_id: records.map((r) => String(r.id)), status: ['waiting', 'approved', 'rejected'] }, { ...newest, limit: 5000 });
  const approved = drafts.filter((d) => d.status === 'approved');
  const needs = new Map((await s.list('needs', { id: approved.filter((d) => d.need_id).map((d) => String(d.need_id)) }, { limit: 5000 })).map((n) => [n.id, n]));
  return { records, drafts, approved, needs, recs: records.map((r) => asRec(r, approved, needs)) };
}

export async function workView(s: BazaarStore, desk: Desk): Promise<Row> {
  const { records, drafts, approved, needs, recs } = await books(s, desk), name = new Map(records.map((r) => [r.id, r.name])), rev = new Map(records.map((r) => [r.id, Number(r.rev)]));
  const waiting = new Set(drafts.filter((d) => d.status === 'waiting').map((d) => d.record_id));
  const reminded = new Set(approved.filter((d) => d.kind === 'reminder' && Date.now() - Date.parse(String(d.decided_at)) < REMIND_AGAIN).map((d) => d.record_id));
  const show = (d: Row) => ({ id: d.id, kind: d.kind, name: name.get(d.record_id), body: d.body, final: d.final, qty: d.qty === null ? null : Number(d.qty), unit: d.unit, by_date: d.by_date, budget: d.budget_minor === null ? null : Number(d.budget_minor) / 100, status: d.status, stale: rev.get(d.record_id) !== Number(d.rev), edited: d.edited, reason: d.reason, made_by: d.made_by, decided_by: d.decided_by, decided_at: d.decided_at, created_at: d.created_at });
  return {
    waiting: drafts.filter((d) => d.status === 'waiting').map(show),
    decided: drafts.filter((d) => d.status !== 'waiting').sort((a, b) => Date.parse(String(b.decided_at)) - Date.parse(String(a.decided_at))).slice(0, HISTORY).map(show),
    jobs: deskWork(recs, Date.now(), today()).filter((j) => !waiting.has(j.id) && !reminded.has(j.id)).map((j) => ({ record: j.id, when: j.when, text: j.text, can: j.agent !== 'studio' })),
    records: records.map((r, i) => ({ arrived: r.kind === 'stock' && approved.some((d) => d.record_id === r.id && uncounted(r, needs.get(d.need_id))), id: r.id, kind: r.kind, name: r.name, data: r.data, coming: r.kind === 'stock' ? comingFor(r, approved, needs) : 0, status: (recs[i] as { status?: string }).status ?? null })),
  };
}

const LATE_CLEAR = 7, LATE_FIRM = 21;
function reminder(desk: Desk, name: string, d: DueData, late: number): string {
  const owed = `${rupees(d.amount)} was due on ${nice(d.due)}`;
  const ask = late <= LATE_CLEAR ? `A friendly reminder: ${owed}. Which day suits you to pay?`
    : late <= LATE_FIRM ? `${owed} and is still open. Please pay this week, or tell us the day you can.`
    : `${owed} and is now ${late} days late. Please pay within three days, or call us to agree a date. New credit has to wait until this is settled.`;
  return `Namaste ${name}, this is ${desk.name}. ${ask} If you have already paid, please ignore this message. Thank you.`;
}
const campaign = (desk: Desk, c: CampData): string => [
  'POST FOR INSTAGRAM, FACEBOOK OR GOOGLE', `${c.product} at ${desk.name}, ${desk.city}.`, `${c.offer}. Until ${nice(c.ends)}.`, `Terms: ${c.terms}`, `Find us: ${c.link}`, '',
  'WHATSAPP, ONLY TO CUSTOMERS WHO AGREED', `Namaste from ${desk.name}. ${c.product}: ${c.offer}, until ${nice(c.ends)}. Terms: ${c.terms} ${c.link}. Reply STOP to end messages.`].join('\n');

/** The draft for one record, or the reason there is nothing to prepare. */
function draftFor(desk: Desk, r: Row, rec: Rec): Row {
  if (rec.t === 'stock') {
    const need = reorder(rec), days = Math.floor(need.days);
    if (!need.now || need.qty <= 0) throw new BazaarError('This item does not need ordering yet', 409);
    const by = today(Math.max(1, Math.trunc(rec.lead)));
    return { qty: need.qty, unit: rec.unit, by_date: by, body: `You have ${amount(rec.stock)} ${rec.unit} and sell about ${amount(rec.daily)} a day, so stock lasts ${days} day${days === 1 ? '' : 's'}.${rec.coming ? ` ${amount(rec.coming)} ${rec.unit} is already on order.` : ''} Ask sellers to quote for ${amount(need.qty)} ${rec.unit}, needed by ${nice(by)}.` };
  }
  if (rec.t === 'due') {
    const late = lateDays(rec.due, today());
    if (late <= 0) throw new BazaarError('This payment is not late yet', 409);
    return { body: reminder(desk, rec.name, r.data as DueData, late) };
  }
  const c = r.data as CampData;
  if ((rec as { status?: string }).status !== 'draft') throw new BazaarError('This campaign is already approved. Change it to prepare a new one', 409);
  if (c.ends < today()) throw new BazaarError('This offer has ended. Change the end date first', 409);
  return { budget_minor: Math.round(c.budget * 100), body: campaign(desk, c) };
}

async function one(s: BazaarStore, table: 'records' | 'drafts', desk: Desk, v: unknown): Promise<Row> {
  const r = (await s.list(table, { id: id(v), desk_id: desk.id }))[0];
  if (!r) throw new BazaarError('Not found', 404);
  return r;
}

type Work = (s: BazaarStore, desk: Desk, b: Row, by: string) => Promise<void>;
export const WORK: Record<string, Work> = {
  async record_save(s, desk, b, by) {
    const kind = oneOf(b.kind, desk.kind === 'shop' ? ['stock', 'due', 'camp'] : ['due', 'camp'], 'kind'), name = text(b.name, 'Name', kind === 'stock' ? 3 : 2, 120), data = READ[kind](b);
    if (CONTACT.test(name)) throw new BazaarError('Leave out phone numbers and emails. A name is enough');
    if (!b.id) { await s.add('records', { desk_id: desk.id, kind, name, data, updated_by: by }); return; }
    if (!(await s.change('records', { id: id(b.id), desk_id: desk.id, kind }, { name, data, updated_by: by })).length) throw new BazaarError('That record was not found', 404);
  },
  async record_erase(s, desk, b, by) { await s.eraseRecord(id(b.id), desk.id, by); },
  async prepare(s, desk, b, by) {
    const r = await one(s, 'records', desk, b.id), { recs, drafts } = await books(s, desk), rec = recs.find((x) => x.id === r.id);
    if (!rec) throw new BazaarError('Not found', 404);
    if (drafts.some((d) => d.record_id === r.id && d.status === 'waiting')) throw new BazaarError('A draft for this is already waiting for a decision', 409);
    await s.add('drafts', { desk_id: desk.id, record_id: r.id, rev: r.rev, kind: DRAFT_KIND[String(r.kind)], made_by: by, ...draftFor(desk, r, rec) });
  },
  async approve(s, desk, b, by) {
    const d = await one(s, 'drafts', desk, b.id);
    if (d.kind === 'order') return s.approve(String(d.id), desk.id, by, { final: null, qty: Math.round(num(b.qty, 'Quantity', 0.01, 1e7) * 100) / 100, by_date: day(b.by_date, 'Needed by') });
    const final = lines(b.final, 'Message', 10, 4000), blank = final.match(BLANK);
    if (blank) throw new BazaarError(`Fill in ${blank[0]} first`);
    if (d.kind === 'campaign') {
      const [bad] = checkAd(final), r = await one(s, 'records', desk, d.record_id);
      if (bad) throw new BazaarError(`Change “${bad[0]}”: ${bad[1]}`);
      if ((r.data as CampData).ends < today()) throw new BazaarError('This offer has ended. Change the end date first', 409);
    }
    await s.approve(String(d.id), desk.id, by, { final, qty: null, by_date: null });
  },
  async reject(s, desk, b, by) {
    const reason = typeof b.reason === 'string' && b.reason.trim() ? text(b.reason, 'Reason', 2, 300) : null;
    if (!(await s.change('drafts', { id: id(b.id), desk_id: desk.id, status: 'waiting' }, { status: 'rejected', decided_by: by, reason })).length) throw new BazaarError('This was already decided, or its record changed', 409);
  },
  async work_samples(s, desk, _b, by) {
    if (!desk.sample) throw new BazaarError('Samples are for sample desks only', 403);
    if ((await s.list('records', { desk_id: desk.id }, { limit: 1 })).length) throw new BazaarError('This desk already has records', 409);
    await sampleWork(s, desk, by);
  },
};

/** Made-up books for a sample desk. */
export async function sampleWork(s: BazaarStore, desk: Desk, by: string): Promise<void> {
  const add = (kind: string, name: string, data: object) => s.add('records', { desk_id: desk.id, kind, name, data, updated_by: by });
  if (desk.kind === 'shop') {
    await add('stock', 'Sunflower oil, 1 litre pouch', { unit: 'pieces', stock: 18, daily: 9, lead: 2, pack: 12 });
    await add('stock', 'Basmati rice, loose', { unit: 'kg', stock: 140, daily: 6, lead: 3, pack: 25 });
  }
  await add('due', 'Sample customer A', { amount: 2450, due: today(-6) });
  await add('due', 'Sample customer B', { amount: 11800, due: today(-26) });
  await add('camp', 'Festival week', { product: 'Festival grocery box', offer: '10% off on bills above ₹2,000', terms: 'One offer per bill, while the week lasts.', link: 'Main Road, near the bus stand', ends: today(14), budget: 6000, cap: 40, spent: 0, leads: 0 });
}
