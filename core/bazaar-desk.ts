// SIXXAB Bazaar desks: what each person may see and do. The same gates also run in Postgres (migration 0004).
// SIXXAB introduces buyers and sellers. It takes no payment and no share, and paying never changes what anyone sees.
import { CHECK_NAME } from './sector-kit.js';
import { BazaarError, type BazaarStore, type Row } from './bazaar-store.js';

export interface Who { email: string; admin: boolean }
export interface Desk { id: string; kind: 'shop' | 'wholesaler' | 'brand'; name: string; city: string; state: string; grp: number; sample: boolean; papers_by: string | null; status: string }

/** Same order as content/bazaar/meta.json "groups" (a test compares them). */
export const GROUPS = ['Food and grocery', 'Fashion and jewellery', 'Home and hardware', 'Electronics and phones', 'Health and beauty', 'Vehicles and parts', 'Books, toys and leisure', 'Department and value stores', 'Wholesale and trade supply'];
export const UNITS = ['kg', 'tonnes', 'pieces', 'boxes', 'tins', 'litres', 'metres'];
export const MAX_OPEN = 50;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@,;"<>|]{1,80}@[^\s@,;"<>|]{1,100}\.[a-z]{2,24}$/;
// Every seller in the trade reads the product line, so it must not carry a person's contact details.
const CONTACT = /\S+@\S+\.\S+|(?:\d[\s().-]?){10,}/;
const HISTORY = 100, LIVE = 500;
const DAY = 864e5, YEAR = 366 * DAY;

const text = (v: unknown, what: string, min: number, max: number): string => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (s.length < min || s.length > max) throw new BazaarError(`${what}: use ${min} to ${max} characters`);
  return s;
};
const id = (v: unknown): string => { if (typeof v !== 'string' || !UUID.test(v)) throw new BazaarError('Not found', 404); return v; };
const num = (v: unknown, what: string, min: number, max: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < min || n > max) throw new BazaarError(`${what}: use ${min} to ${max}`);
  return n;
};
const oneOf = (v: unknown, list: string[], what: string): string => { if (typeof v !== 'string' || !list.includes(v)) throw new BazaarError(`Choose a ${what}`); return v; };
const group = (v: unknown) => Math.trunc(num(v, 'Trade', 0, GROUPS.length - 1));
/** A day from yesterday (it may still be yesterday somewhere) up to a year ahead. */
function day(v: unknown, what: string): string {
  const t = typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== v) throw new BazaarError(`${what}: pick a date`);
  if (t < Date.now() - 2 * DAY || t > Date.now() + YEAR) throw new BazaarError(`${what}: pick a date within a year`);
  return v as string;
}
const emails = (v: unknown): string[] => {
  const out = [...new Set(text(v, 'Emails', 5, 1000).toLowerCase().split(/[\s,;]+/).filter(Boolean))];
  if (out.length > 10 || out.some((e) => !EMAIL.test(e))) throw new BazaarError('Add 1 to 10 valid emails');
  return out;
};
const log = (s: BazaarStore, actor: string, action: string, ref: unknown = null) => s.add('log', { sector: 'bazaar', actor, action, ref: ref === null ? null : String(ref) });
const newest = { order: 'created_at.desc' };

/** The desks a person may open: their own, plus sample desks for an admin. An admin never opens a real desk. */
export async function desksFor(s: BazaarStore, who: Who): Promise<Desk[]> {
  if (who.admin) return (await s.list('desks', { sample: 'true', status: 'approved' }, newest)) as unknown as Desk[];
  const mine = (await s.list('members', { email: who.email })).map((m) => String(m.desk_id));
  return (await s.list('desks', { id: mine, status: 'approved' }, newest)) as unknown as Desk[];
}
async function deskOf(s: BazaarStore, who: Who, v: unknown, seller: boolean): Promise<Desk> {
  const d = (await desksFor(s, who)).find((x) => x.id === v && (x.kind !== 'shop') === seller);
  if (!d) throw new BazaarError('This desk is not open to you', 403);
  return d;
}

const quoteView = (q: Row) => ({ id: q.id, price: Number(q.price_minor) / 100, gst: Number(q.gst), freight: Number(q.freight_minor) / 100, days: Number(q.days), waste: Number(q.waste), deliver_on: q.deliver_on, declined: q.declined_at != null });
const needView = (n: Row) => ({ id: n.id, want: n.want, grp: Number(n.grp), qty: Number(n.qty), unit: n.unit, city: n.city, state: n.state, by_date: n.by_date, stage: n.stage, created_at: n.created_at });

export async function view(s: BazaarStore, who: Who, wanted?: string | null) {
  const desks = await desksFor(s, who), desk = desks.find((d) => d.id === wanted) ?? desks[0] ?? null;
  const base = { me: who, desks: desks.map(({ id: i, name, kind }) => ({ id: i, name, kind })), desk, groups: GROUPS, units: UNITS, needs: [] as Row[], admin: who.admin ? await adminView(s) : null };
  if (!desk) return base;
  return { ...base, needs: desk.kind === 'shop' ? await shopNeeds(s, desk) : await sellerNeeds(s, desk) };
}

const today = (add = 0) => new Date(Date.now() + add * DAY).toISOString().slice(0, 10);
/** Yesterday still counts: it may be yesterday somewhere. */
const expired = (n: Row) => String(n.by_date) < today(-1);
const merge = (...lists: Row[][]) => [...new Map(lists.flat().map((r) => [r.id, r])).values()];

async function shopNeeds(s: BazaarStore, desk: Desk): Promise<Row[]> {
  // Everything still moving, then recent history, so an old order never drops off the end of a long list.
  const [live, past] = await Promise.all([s.list('needs', { desk_id: desk.id, stage: ['open', 'chosen', 'ordered'] }, { ...newest, limit: LIVE }), s.list('needs', { desk_id: desk.id, stage: ['delivered', 'cancelled'] }, { ...newest, limit: HISTORY })]);
  const needs = [...live, ...past], quotes = await s.list('quotes', { need_id: needs.map((n) => String(n.id)) }, { ...newest, limit: 5000 });
  const sellers = new Map((await s.list('desks', { id: [...new Set(quotes.map((q) => String(q.desk_id)))] }, { limit: 5000 })).map((d) => [d.id, d]));
  // A quote nobody can accept any more (declined, seller closed or papers withdrawn) is left out, unless it won.
  const usable = (q: Row) => { const d = sellers.get(q.desk_id); return q.declined_at == null && d?.status === 'approved' && (d.sample === true || d.papers_by != null); };
  return needs.map((n) => ({ ...needView(n), expired: n.stage === 'open' && expired(n), win: n.win, quotes: quotes.filter((q) => q.need_id === n.id && (q.id === n.win || usable(q))).map((q) => { const d = sellers.get(q.desk_id); return { ...quoteView(q), name: d?.name ?? 'Seller', city: d?.city ?? '', papers: d?.papers_by != null }; }) }));
}

/** A seller sees open requests in their own trade, and their own quotes. Never another seller, a rival price or how many quoted. */
async function sellerNeeds(s: BazaarStore, desk: Desk): Promise<Row[]> {
  const [inTrade, won, recent] = await Promise.all([s.list('needs', { stage: 'open', grp: String(desk.grp) }, { ...newest, limit: LIVE }), s.list('needs', { win_desk: desk.id, stage: ['chosen', 'ordered'] }, { ...newest, limit: LIVE }), s.list('quotes', { desk_id: desk.id }, { ...newest, limit: HISTORY })]);
  const quotedOn = await s.list('needs', { id: recent.map((q) => String(q.need_id)) }, { ...newest, limit: HISTORY });
  const shops = await s.list('desks', { id: [...new Set([...inTrade, ...won, ...quotedOn].map((n) => String(n.desk_id)))] }, { limit: 5000 });
  const from = new Set(shops.filter((d) => d.sample === desk.sample && d.status === 'approved').map((d) => d.id));
  const all = merge(won, inTrade.filter((n) => from.has(n.desk_id)), quotedOn);
  const mine = new Map((await s.list('quotes', { desk_id: desk.id, need_id: all.map((n) => String(n.id)) }, { limit: 5000 })).map((q) => [q.need_id, q]));
  return all.filter((n) => mine.has(n.id) || !expired(n)).map((n) => {
    const q = mine.get(n.id), mineWon = !!q && n.win === q.id, declined = q?.declined_at != null;
    // Until an order is confirmed, everyone who quoted sees the same "waiting", so a choice and a refusal stay between those two.
    const stage = mineWon || (n.stage === 'open' && !q) || n.stage === 'cancelled' ? n.stage : declined ? 'declined' : ['open', 'chosen'].includes(String(n.stage)) ? 'waiting' : 'lost';
    return { ...needView(n), stage, won: mineWon, declined, buyer: mineWon ? shops.find((d) => d.id === n.desk_id)?.name ?? 'The shop' : 'A shop', quotes: q ? [quoteView(q)] : [] };
  });
}

async function adminView(s: BazaarStore) {
  const [regions, desks, members, orders, entries] = await Promise.all([
    s.list('regions', { sector: 'bazaar' }), s.list('desks', {}, { ...newest, limit: 500 }), s.list('members', {}, { limit: 1000 }),
    s.list('needs', { stage: ['chosen', 'ordered', 'delivered'] }, newest), s.list('log', { sector: 'bazaar' }, { order: 'at.desc', limit: 50 })]);
  return { regions, checks: Object.entries(CHECK_NAME), desks: desks.map((d) => ({ ...d, members: members.filter((m) => m.desk_id === d.id).map((m) => m.email) })), orders: orders.map(needView), log: entries };
}

type Act = (s: BazaarStore, who: Who, b: Row) => Promise<void>;
const needAdmin = (who: Who) => { if (!who.admin) throw new BazaarError('SIXXAB admins only', 403); };
const moved = (rows: Row[]) => { if (!rows.length) throw new BazaarError('This changed while you were looking. Reload and try again.', 409); };
const minor = (v: unknown, what: string, min: number) => Math.round(num(v, what, min, 1e9) * 100);

async function addNeed(s: BazaarStore, d: Desk, b: Row, by: string): Promise<Row> {
  if ((await s.list('needs', { desk_id: d.id, stage: 'open' })).length >= MAX_OPEN) throw new BazaarError(`Close some requests first: ${MAX_OPEN} can be open at once`, 429);
  const want = text(b.want, 'Product', 3, 160);
  if (CONTACT.test(want)) throw new BazaarError('Leave out phone numbers and emails. The seller you choose will see your shop’s name');
  const qty = Math.round(num(b.qty, 'Quantity', 0.01, 1e7) * 100) / 100;
  return s.add('needs', { desk_id: d.id, posted_by: by, want, grp: group(b.grp ?? d.grp), qty, unit: oneOf(b.unit, UNITS, 'unit'), city: d.city, state: d.state, by_date: day(b.by_date, 'Needed by') });
}
/** The request a seller may quote on. Another trade's request, or a closed one, looks the same as a missing one. */
async function openNeed(s: BazaarStore, d: Desk, v: unknown): Promise<Row> {
  const n = (await s.list('needs', { id: id(v), stage: 'open', grp: String(d.grp) }))[0];
  const shop = n && (await s.list('desks', { id: String(n.desk_id), kind: 'shop', sample: String(d.sample), status: 'approved' }))[0];
  if (!n || !shop || expired(n)) throw new BazaarError('This request is no longer open', 409);
  return n;
}
async function addQuote(s: BazaarStore, d: Desk, b: Row, by: string): Promise<void> {
  if (!d.sample && !d.papers_by) throw new BazaarError('SIXXAB has not checked your papers yet, so you cannot quote', 409);
  const n = await openNeed(s, d, b.id);
  await s.add('quotes', { need_id: n.id, desk_id: d.id, sent_by: by, price_minor: minor(b.price, 'Price', 0.01), gst: num(b.gst, 'GST', 0, 40), freight_minor: minor(b.freight, 'Freight', 0), days: Math.trunc(num(b.days, 'Credit days', 0, 180)), waste: num(b.waste, 'Waste', 0, 90), deliver_on: day(b.deliver_on, 'Delivery') });
}

const ACTIONS: Record<string, Act> = {
  // ---- shop ----
  async need(s, who, b) { await addNeed(s, await deskOf(s, who, b.desk, false), b, who.email); },
  async choose(s, who, b) {
    const d = await deskOf(s, who, b.desk, false), n = id(b.id), q = (await s.list('quotes', { id: id(b.quote), need_id: n }))[0];
    if (!q || q.declined_at != null) throw new BazaarError('Choose one of this request’s live quotes', 409);
    moved(await s.change('needs', { id: n, desk_id: d.id, stage: 'open' }, { stage: 'chosen', win: String(q.id), chosen_by: who.email }));
  },
  async received(s, who, b) {
    const d = await deskOf(s, who, b.desk, false), n = id(b.id);
    moved(await s.change('needs', { id: n, desk_id: d.id, stage: 'ordered' }, { stage: 'delivered', received_by: who.email }));
  },
  async cancel(s, who, b) {
    const d = await deskOf(s, who, b.desk, false), n = id(b.id);
    moved(await s.change('needs', { id: n, desk_id: d.id, stage: ['open', 'chosen'] }, { stage: 'cancelled', cancelled_by: who.email }));
  },
  // ---- wholesaler or brand ----
  async quote(s, who, b) { await addQuote(s, await deskOf(s, who, b.desk, true), b, who.email); },
  async confirm(s, who, b) {
    const d = await deskOf(s, who, b.desk, true), n = id(b.id), q = (await s.list('quotes', { need_id: n, desk_id: d.id }))[0];
    if (!q) throw new BazaarError('Not found', 404);
    moved(await s.change('needs', { id: n, stage: 'chosen', win: String(q.id) }, { stage: 'ordered', confirmed_by: who.email }));
  },
  async decline(s, who, b) { const d = await deskOf(s, who, b.desk, true); await s.decline(id(b.id), d.id, who.email); },
  // ---- SIXXAB admin ----
  async samples(s, who) {
    needAdmin(who);
    if ((await s.list('desks', { sample: 'true', status: 'approved' }, { limit: 1 })).length) throw new BazaarError('The sample desks are already there', 409);
    const desk = async (kind: string, name: string, city: string, grp: number) => (await s.add('desks', { kind, name, city, state: 'Maharashtra', grp, sample: true, approved_by: who.email })) as unknown as Desk;
    const shop = await desk('shop', 'Sample kirana, Sangli', 'Sangli', 0);
    await desk('shop', 'Sample garment shop, Kolhapur', 'Kolhapur', 1);
    const one = await desk('wholesaler', 'Sample traders, Sangli', 'Sangli', 0), two = await desk('wholesaler', 'Sample traders, Pune', 'Pune', 0);
    await desk('brand', 'Sample textile mill, Ichalkaranji', 'Ichalkaranji', 1);
    const n = await addNeed(s, shop, { want: 'Toor dal, machine cleaned', qty: 500, unit: 'kg', by_date: today(7) }, who.email);
    await addQuote(s, one, { id: n.id, price: 118, gst: 0, freight: 0, days: 0, waste: 1, deliver_on: today(3) }, who.email);
    await addQuote(s, two, { id: n.id, price: 112, gst: 0, freight: 3500, days: 0, waste: 3, deliver_on: today(5) }, who.email);
    await log(s, who.email, 'samples_added');
  },
  async desk_add(s, who, b) {
    needAdmin(who);
    await s.addDesk({ kind: oneOf(b.kind, ['shop', 'wholesaler', 'brand'], 'kind'), name: text(b.name, 'Name', 2, 120), city: text(b.city, 'Town', 2, 80), state: text(b.state, 'State', 2, 80), grp: group(b.grp), sample: b.sample !== false }, emails(b.emails), who.email);
  },
  async papers(s, who, b) {
    needAdmin(who);
    await log(s, who.email, b.on === true ? 'papers_checked' : 'papers_unchecked', id(b.id)); // logged first: no log, no change
    moved(await s.change('desks', { id: id(b.id), status: 'approved' }, { papers_by: b.on === true ? who.email : null }));
  },
  async desk_close(s, who, b) { needAdmin(who); await s.closeDesk(id(b.id), who.email); },
  async member_add(s, who, b) { needAdmin(who); await s.addMembers(id(b.id), emails(b.email), who.email); },
  async member_remove(s, who, b) { needAdmin(who); await s.removeMember(id(b.id), text(b.email, 'Email', 5, 200).toLowerCase(), who.email); },
};

export async function act(s: BazaarStore, who: Who, b: Row): Promise<void> {
  const f = typeof b.action === 'string' && Object.prototype.hasOwnProperty.call(ACTIONS, b.action) ? ACTIONS[b.action] : null;
  if (!f) throw new BazaarError('Unknown action');
  await f(s, who, b);
}
