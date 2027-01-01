// Orders for the SIXXAB sector projects (SIXXAB Bazaar first). Same rules as Homsaya: the server prices the basket, a person at SIXXAB
// confirms it, only then can the customer pay. Orders are audit events in the home org, which can never be changed, so they hold no
// name, phone, email or free text: contact details go to the erasable sector table and the order keeps only that row's id.
import { basketTotal, priceFrom, type OrderLine } from './local-catalog.js';
import { moneyEvent, refundProblem, type PayBook, type PayOrder } from './pay-page.js';
import { sectorShop, type SectorShop } from './sector-catalog.js';
import type { ContactRow, SectorStore } from './sector-kit.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class ShopError extends Error { constructor(message: string, public status = 400) { super(message); } }
export const SHOP_STAGES = ['new', 'confirmed', 'active', 'done'] as const;
export type ShopStage = (typeof SHOP_STAGES)[number];
const KINDS = ['open', 'order', 'stage', 'pay_link', 'paid', 'refunded'] as const;
type Kind = (typeof KINDS)[number];
export interface ShopWho { userId: string; label: string; admin: boolean }
export interface ShopOrder extends PayOrder { at: string; role: string; ref: string; stage: ShopStage | 'stopped'; lines: OrderLine[] }
export interface ShopState { open: boolean; orders: ShopOrder[] }
type Input = Record<string, unknown>;

const LIMITS = { perUserDay: 10, perDay: 300 }, DAY_MS = 86_400_000;
const PROVIDER: ShopWho = { userId: 'razorpay', label: 'razorpay', admin: true };
function need(ok: unknown, message: string, status = 400): asserts ok { if (!ok) throw new ShopError(message, status); }
/** Events carry the sector's own prefix, so the live dashboard counts them under the right project. */
const eventOf = (sector: string, kind: Kind) => `${sector}.shop_${kind}`;
export const shopEvents = (sector: string) => KINDS.map((k) => eventOf(sector, k));

/** Folds the event log, oldest first. */
export function computeShop(sector: string, events: AuditEvent[]): ShopState {
  let open = false; const orders = new Map<string, ShopOrder>(), cut = `${sector}.shop_`.length;
  for (const e of events) {
    const d = e.detail as Record<string, any>, kind = e.action.slice(cut) as Kind, o = orders.get(d.id);
    if (kind === 'open') open = d.open === true;
    else if (kind === 'order') orders.set(d.record.id, { ...d.record, at: e.at, stage: 'new', quote: null });
    else if (kind === 'stage') { if (o && o.stage !== 'done' && o.stage !== 'stopped') orders.set(o.id, { ...o, stage: d.stage, ...(d.quote == null ? {} : { quote: d.quote }) }); } // a closed order stays closed
    else if (o) orders.set(o.id, { ...o, ...moneyEvent(o, kind, d, e.at) }); // money is remembered even on a closed order
  }
  return { open, orders: [...orders.values()] };
}
export const loadShop = async (store: Store, home: string, sector: string): Promise<ShopState> => computeShop(sector, await store.listAuditByActions(home, shopEvents(sector)));

const write = (store: Store, home: string, sector: string, who: ShopWho) => (kind: Kind, detail: Input) =>
  store.audit({ id: newId(), orgId: home, at: nowIso(), actor: who.admin ? who.label : `${sectorShop(sector)!.name} customer ${who.userId.slice(0, 8)}`, action: eventOf(sector, kind), taskId: null, detail });

/** Everything wrong with an order, found before the contact details are saved. */
export function checkOrder(shop: SectorShop, s: ShopState, who: ShopWho, b: Input): { role: string; lines: OrderLine[] } {
  need(s.open, `${shop.name} is not taking orders yet. Please check back soon.`, 409);
  const recent = s.orders.filter((o) => Date.now() - Date.parse(o.at) < DAY_MS);
  need(recent.length < LIMITS.perDay && recent.filter((o) => o.userId === who.userId).length < LIMITS.perUserDay, 'That is a lot for one day. Please try again tomorrow.', 429);
  const role = shop.roles.find((r) => r.id === b.role), lines = priceFrom(shop.items, b.lines);
  need(role, 'Pick your kind of business'); need(lines, 'Check what is in your basket');
  return { role: role.id, lines };
}
export const saveOrder = (store: Store, home: string, sector: string, who: ShopWho, record: ReturnType<typeof checkOrder>, ref: string) =>
  write(store, home, sector, who)('order', { record: { id: newId(), userId: who.userId, ref, ...record }, summary: 'Ordered from the catalogue' });

/** Steps that change an order or the shop. Returns which payment pages to shut, if any. */
export async function actShop(store: Store, home: string, sector: string, who: ShopWho, b: Input): Promise<((o: ShopOrder) => boolean) | null> {
  const s = await loadShop(store, home, sector), save = write(store, home, sector, who), o = s.orders.find((x) => x.id === b.id);
  if (b.action === 'stop') {
    need(o && (who.admin || o.userId === who.userId), 'That order was not found', 404); need(o.stage !== 'done' && o.stage !== 'stopped', 'This order is already closed');
    await save('stage', { id: o.id, stage: 'stopped', summary: 'Stopped an order' });
    return (x) => x.id === o.id;
  }
  need(who.admin && ['open', 'stage', 'refunded'].includes(String(b.action)), 'You cannot do that', 403);
  if (b.action === 'open') {
    need(typeof b.open === 'boolean', 'Say open or closed'); await save('open', { open: b.open, summary: `Catalogue orders ${b.open ? 'open' : 'closed'}` });
    return b.open ? null : () => true;
  }
  need(o, 'That order was not found', 404);
  if (b.action === 'refunded') {
    const why = refundProblem(o, b.ref); need(!why, why ?? ''); await save('refunded', { id: o.id, ref: b.ref, summary: 'Noted a refund' });
    return null;
  }
  need(o.stage !== 'done' && o.stage !== 'stopped', 'This order is already closed');
  const next = SHOP_STAGES[SHOP_STAGES.indexOf(o.stage) + 1]; need(b.stage === next, `The next step is: ${next}`);
  let quote: number | null = null;
  if (next === 'confirmed') { const sum = basketTotal(o.lines); quote = Number(b.quote === undefined || b.quote === '' ? (sum.quote ? NaN : sum.total) : b.quote); need(Number.isInteger(quote) && quote >= 1 && quote <= 10_000_000, 'Add the amount in rupees'); }
  await save('stage', { id: o.id, stage: next, quote, summary: `Order moved to ${next}` });
  return null;
}
export const SHOP_KIND = (sector: string) => `shop-${sector}`;
export function shopBook(store: Store, home: string, sector: string, kit: Pick<SectorStore, 'regions'> | null, who: ShopWho = PROVIDER): PayBook<ShopOrder> {
  const shop = sectorShop(sector)!;
  return {
    kind: SHOP_KIND(sector),
    orders: async () => (await loadShop(store, home, sector)).orders,
    open: async () => (await loadShop(store, home, sector)).open && Boolean((await kit?.regions(sector))?.some((r) => r.region === shop.region && r.open && r.checks.pay)),
    title: () => shop.name, back: () => shop.path,
    save: (what, detail, byProvider) => write(store, home, sector, byProvider ? PROVIDER : who)(what, detail),
  };
}
/** What each person may see. Only SIXXAB admins get the board, with the contact details of people who have not been erased. */
export function viewShop(s: ShopState, who: ShopWho | null, pay: { ready: boolean; mode: 'test' | 'live' | null }, regionOpen: boolean, people: ContactRow[] = []) {
  const base = { open: s.open && regionOpen, switched: s.open, pay, admin: Boolean(who?.admin) };
  if (!who) return { ...base, orders: [], board: null };
  const plain = ({ ref: _ref, userId: _user, link: _link, tries: _tries, ...o }: ShopOrder) => o;
  const contact = (ref: string) => { const c = people.find((x) => x.id === ref); return c && !c.erased_at ? { id: c.id, name: c.name, phone: c.phone, email: c.email } : null; };
  return { ...base, label: who.label, orders: s.orders.filter((o) => o.userId === who.userId).reverse().map(plain), board: who.admin ? [...s.orders].reverse().map((o) => ({ ...plain(o), contact: contact(o.ref) })) : null };
}
