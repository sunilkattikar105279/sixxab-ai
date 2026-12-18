// The SIXXAB Brands founder dashboard (sixxab.ai/brands/app): plan limits, the home summary, the founder's store and
// product catalog, their own supplier list and the orders their published store takes.
// Storage: the store settings, its products and the supplier list are snapshots in memories (the latest one wins);
// conversations and orders are audit events. Nothing here spends money or messages anyone: a customer's order goes to
// the founder on WhatsApp from the customer's own phone, and a UPI link only opens the customer's own payment app.
import { loadBrandBilling, BRAND_TIER_FEATURES, type BrandTier } from './brandplans.js';
import { newId, nowIso, type Store } from './store.js';

// ---- Plans and limits ----

export interface TierLimits { chatsPerDay: number; products: number; publish: boolean; badge: boolean; csv: boolean }
/** What each plan allows. Admins get Pro limits so they can test everything. */
export const TIER_LIMITS: Record<BrandTier, TierLimits> = {
  free: { chatsPerDay: 15, products: 10, publish: false, badge: true, csv: false },
  store: { chatsPerDay: 50, products: 50, publish: true, badge: true, csv: false },
  pro: { chatsPerDay: 200, products: 200, publish: true, badge: false, csv: true },
};

/** The plan a business is on now: its active brand plan, or Free. */
export async function brandTier(store: Store, orgId: string, admin = false): Promise<BrandTier> {
  if (admin) return 'pro';
  const { subscription } = await loadBrandBilling(store, orgId);
  return subscription?.status === 'active' && subscription.tier ? subscription.tier : 'free';
}

// ---- Categories (the same 24 as the brands pages, content/brands/brands.js) ----

export interface BrandCategory { name: string; group: string; madeIn: string; margin: string; firstOrder: string }
const C = (name: string, group: string, madeIn: string, margin: string, firstOrder: string): BrandCategory => ({ name, group, madeIn, margin, firstOrder });
export const BRAND_CATEGORIES: BrandCategory[] = [
  C('Farm honey', 'Agri and rural', 'Satara, Uttarakhand, Kashmir', '40 to 55%', '100 to 500 kg'),
  C('Jaggery', 'Agri and rural', 'Kolhapur, Sangli, Muzaffarnagar', '30 to 45%', '500 to 1,000 kg'),
  C('Millets', 'Agri and rural', 'Karnataka, Maharashtra, Rajasthan', '35 to 50%', '200 to 500 kg'),
  C('Cold-pressed oils', 'Agri and rural', 'Tamil Nadu, Gujarat, Rajasthan', '40 to 55%', '200 to 500 litres'),
  C('A2 ghee', 'Agri and rural', 'Gujarat, Rajasthan, Punjab', '30 to 45%', '50 to 200 kg'),
  C('Pickles and papad', 'Agri and rural', 'Maharashtra, Gujarat, Andhra Pradesh', '40 to 55%', '100 to 500 kg'),
  C('Snacks', 'Food', 'Indore, Rajkot, Pune', '35 to 50%', '300 to 500 kg'),
  C('Coffee', 'Food', 'Chikmagalur, Coorg', '45 to 60%', '50 to 100 kg'),
  C('Tea', 'Food', 'Assam, Darjeeling, Nilgiris', '50 to 65%', '50 to 100 kg'),
  C('Spices', 'Food', 'Kerala, Guntur, Unjha', '40 to 55%', '100 to 500 kg'),
  C('Ayurveda', 'Food', 'Kerala, Haridwar', '55 to 70%', '500 units'),
  C('Perfume', 'Beauty', 'Kannauj, Mumbai', '60 to 75%', '100 to 500 bottles'),
  C('Skincare', 'Beauty', 'Baddi, Mumbai, Ahmedabad', '60 to 75%', '500 to 2,000 units'),
  C('Haircare', 'Beauty', 'Baddi, Delhi NCR', '55 to 70%', '500 to 2,000 units'),
  C('Men’s grooming', 'Beauty', 'Mumbai, Baddi', '55 to 70%', '500 units'),
  C('Personal care', 'Beauty', 'Baddi, Ahmedabad, Mumbai', '50 to 65%', '500 to 2,000 units'),
  C('Candles', 'Home', 'Delhi NCR, Pune', '55 to 70%', '100 to 300 pieces'),
  C('Home fragrance', 'Home', 'Kannauj, Bengaluru', '55 to 70%', '200 to 500 units'),
  C('Home care', 'Home', 'Ahmedabad, Delhi NCR, Hyderabad', '40 to 55%', '500 to 2,000 units'),
  C('Footwear', 'Fashion', 'Agra, Chennai, Kanpur', '45 to 60%', '300 to 1,000 pairs'),
  C('Apparel', 'Fashion', 'Tiruppur, Ludhiana, Jaipur', '50 to 65%', '100 to 500 pieces'),
  C('Ethnic wear', 'Fashion', 'Surat, Jaipur, Varanasi', '50 to 65%', '50 to 300 pieces'),
  C('Jewellery', 'Fashion', 'Jaipur, Mumbai, Surat', '55 to 75%', '50 to 200 pieces'),
  C('Bags', 'Fashion', 'Kolkata, Kanpur, Dharavi', '50 to 65%', '100 to 300 pieces'),
];

// ---- Text cleaning ----

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const line = (v: unknown, max: number) => clean(v, max).replace(/\s*\n\s*/g, ' ');
const money = (v: unknown, max = 10_000_000): number => {
  const n = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(n) && n >= 0 && n <= max ? n : 0;
};
const httpsUrl = (v: unknown): string => {
  const s = line(v, 500);
  if (!s) return '';
  try { const u = new URL(s); return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : ''; } catch { return ''; }
};

// ---- The founder's store ----

export interface StoreProduct { id: string; name: string; price: number; mrp: number; description: string; imageUrl: string; inStock: boolean }
export interface BrandShop {
  name: string; slug: string; tagline: string; about: string; city: string;
  /** WhatsApp number orders go to, digits only with the country code (91… for India). */
  whatsapp: string;
  /** UPI ID customers pay to (name@bank) and the name it shows. */
  upiId: string; upiName: string;
  /** Optional payment page of the founder's own (Razorpay, Stripe, PayPal, Instamojo or Cashfree) for card and
   * netbanking. Money goes straight to the founder's account; SIXXAB never handles it. */
  payLink: string;
  status: 'draft' | 'live'; updatedAt: string; publishedAt: string | null;
  /** Published by a SIXXAB admin for testing: shown with Pro limits whatever the plan. Set only by the server. */
  admin?: boolean;
  products: StoreProduct[];
}

export const SHOP_PREFIX = 'Brand shop settings\n';
const PRODUCTS_PREFIX = 'Brand shop products ';
export const SHOP_LINK_PREFIX = 'Brand shop link: ';
export const SUPPLIERS_PREFIX = 'Brand suppliers\n';
/** Snapshot memories the agents' recall leaves out (core/runtime.ts). */
export const BRAND_HUB_PREFIXES = [SHOP_PREFIX, PRODUCTS_PREFIX, SHOP_LINK_PREFIX, SUPPLIERS_PREFIX];
/** A memory holds at most 25,000 characters, so products are saved in pages. */
const PAGE_CHARS = 20_000;
export const MAX_PRODUCTS = Math.max(...Object.values(TIER_LIMITS).map((l) => l.products));

const RESERVED = new Set(['app', 'admin', 'api', 'start', 's', 'shop', 'shops', 'store', 'brands', 'brand', 'www', 'sixxab', 'login', 'help', 'support', 'test']);
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
export function slugify(v: unknown): string {
  return String(v ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
}
export const isValidSlug = (s: string) => SLUG_RE.test(s) && !s.includes('--') && !RESERVED.has(s);
/** Hosts of payment pages a founder can link for card and netbanking. Anything else is refused, so a store can't send
 * shoppers to a look-alike page. */
export const PAY_LINK_HOSTS = ['rzp.io', 'razorpay.me', 'pages.razorpay.com', 'buy.stripe.com', 'paypal.me', 'www.paypal.me', 'imjo.in', 'www.instamojo.com', 'payments.cashfree.com'];
/** The founder's payment link if it is an https page on a known payment provider, else ''. */
export function payLinkOf(v: unknown): string {
  const raw = String(v ?? '').trim().slice(0, 300);
  if (!raw) return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !PAY_LINK_HOSTS.includes(u.hostname.toLowerCase())) return '';
    return u.toString();
  } catch { return ''; }
}

export const UPI_RE = /^[a-z0-9][a-z0-9._-]{1,255}@[a-z][a-z0-9]{1,63}$/i;

/** Checks what the store form sent. Returns the clean store or a plain reason. Status and dates are kept from before. */
export function checkShop(input: Record<string, unknown>, productLimit: number): { ok: true; shop: Omit<BrandShop, 'status' | 'updatedAt' | 'publishedAt'> } | { ok: false; error: string } {
  const name = line(input.name, 80);
  if (!name) return { ok: false, error: 'Give your store a name.' };
  const slug = slugify(input.slug || name);
  if (!isValidSlug(slug)) return { ok: false, error: 'Pick a store link of 3 to 40 letters, numbers or hyphens (and not a reserved word like "app").' };
  const digits = String(input.whatsapp ?? '').replace(/[^\d]/g, '').replace(/^0+/, '');
  // A 10-digit Indian mobile number gets India's country code, so wa.me links reach it.
  const whatsapp = /^[6-9]\d{9}$/.test(digits) ? `91${digits}` : digits;
  if (whatsapp && (whatsapp.length < 10 || whatsapp.length > 15)) return { ok: false, error: 'Enter the WhatsApp number with its country code, like 91 98765 43210.' };
  const upiId = line(input.upiId, 120).toLowerCase();
  if (upiId && !UPI_RE.test(upiId)) return { ok: false, error: 'That UPI ID doesn\'t look right. It looks like yourname@bank.' };
  const payLink = payLinkOf(input.payLink);
  if (String(input.payLink ?? '').trim() && !payLink) return { ok: false, error: 'Use a payment page link from Razorpay, Stripe, PayPal, Instamojo or Cashfree, starting with https://.' };
  const raw = Array.isArray(input.products) ? input.products : [];
  if (raw.length > productLimit) return { ok: false, error: `Your plan takes up to ${productLimit} products. Remove some, or upgrade for more.` };
  const products: StoreProduct[] = [];
  const ids = new Set<string>();
  for (const [i, p] of (raw as Record<string, unknown>[]).entries()) {
    if (!p || typeof p !== 'object') continue;
    const pname = line(p.name, 80);
    if (!pname) return { ok: false, error: `Product ${i + 1} needs a name.` };
    const price = money(p.price);
    if (!(price > 0)) return { ok: false, error: `Give ${pname} a price in rupees.` };
    const mrp = money(p.mrp);
    let id = /^[a-z0-9-]{4,40}$/.test(String(p.id ?? '')) ? String(p.id) : newId().slice(0, 8);
    while (ids.has(id)) id = newId().slice(0, 8);
    ids.add(id);
    products.push({ id, name: pname, price, mrp: mrp > price ? mrp : 0, description: clean(p.description, 400), imageUrl: httpsUrl(p.imageUrl), inStock: p.inStock !== false });
  }
  return { ok: true, shop: { name, slug, tagline: line(input.tagline, 120), about: clean(input.about, 800), city: line(input.city, 60), whatsapp, upiId, upiName: line(input.upiName, 60) || name, payLink, products } };
}

/** Why a store can't go live yet, if anything is missing. */
export function publishBlocker(shop: BrandShop, limits: TierLimits): string | null {
  if (!limits.publish) return 'Publishing your store comes with the Store plan. You can keep building and previewing it on Free.';
  if (!shop.products.length) return 'Add at least one product before you publish.';
  if (!shop.whatsapp) return 'Add the WhatsApp number orders should go to before you publish.';
  return null;
}

export async function loadShop(store: Store, orgId: string): Promise<BrandShop | null> {
  const m = await store.latestMemoryWithPrefix(orgId, SHOP_PREFIX);
  if (!m) return null;
  try {
    const { pages, version, ...meta } = JSON.parse(m.text.slice(SHOP_PREFIX.length)) as Omit<BrandShop, 'products'> & { pages: number; version: string };
    const products: StoreProduct[] = [];
    for (let i = 0; i < pages; i++) {
      const pm = await store.latestMemoryWithPrefix(orgId, `${PRODUCTS_PREFIX}${version} ${i}\n`);
      if (pm) products.push(...(JSON.parse(pm.text.slice(pm.text.indexOf('\n') + 1)) as StoreProduct[]));
    }
    return { ...meta, payLink: payLinkOf(meta.payLink), products };
  } catch { return null; }
}

/** Saves the whole store: product pages first, then the settings that point at them, so a reader never sees half. */
export async function saveShop(store: Store, orgId: string, shop: BrandShop): Promise<void> {
  const version = newId().replace(/-/g, '').slice(0, 12);
  const pages: StoreProduct[][] = [[]];
  for (const p of shop.products) {
    const cur = pages[pages.length - 1];
    if (cur.length && JSON.stringify([...cur, p]).length > PAGE_CHARS) pages.push([p]); else cur.push(p);
  }
  const at = nowIso();
  for (const [i, page] of pages.entries()) {
    await store.remember({ id: newId(), orgId, kind: 'note', text: `${PRODUCTS_PREFIX}${version} ${i}\n${JSON.stringify(page)}`, agentId: null, at });
  }
  const { products: _skip, ...meta } = shop;
  await store.remember({ id: newId(), orgId, kind: 'note', text: `${SHOP_PREFIX}${JSON.stringify({ ...meta, version, pages: pages.length })}`, agentId: null, at });
}

/** The org whose store answers to this link: the latest claim, and only while that store still uses the link. */
export async function findShopOrg(store: Store, slug: string): Promise<string | null> {
  if (!isValidSlug(slug)) return null;
  const orgId = await store.orgWithMemoryText(`${SHOP_LINK_PREFIX}${slug}`);
  if (!orgId) return null;
  const shop = await loadShop(store, orgId);
  return shop?.slug === slug ? orgId : null;
}

/** Saves the store form. Claims the link when it changes; refuses a link another live or draft store already uses. */
export async function saveShopForm(store: Store, orgId: string, input: Record<string, unknown>, tier: BrandTier, by: string): Promise<BrandShop> {
  const checked = checkShop(input, TIER_LIMITS[tier].products);
  if (!checked.ok) throw new Error(checked.error);
  const before = await loadShop(store, orgId);
  if (before?.slug !== checked.shop.slug) {
    const owner = await findShopOrg(store, checked.shop.slug);
    if (owner && owner !== orgId) throw new Error('Another store already uses that link. Pick another one.');
    await store.remember({ id: newId(), orgId, kind: 'note', text: `${SHOP_LINK_PREFIX}${checked.shop.slug}`, agentId: null, at: nowIso() });
  }
  const shop: BrandShop = { ...checked.shop, status: before?.status ?? 'draft', publishedAt: before?.publishedAt ?? null, updatedAt: nowIso(), admin: before?.admin };
  // A live store that no longer qualifies (an emptied catalog, no WhatsApp number) goes back to draft.
  if (shop.status === 'live' && publishBlocker(shop, TIER_LIMITS[tier])) shop.status = 'draft';
  await saveShop(store, orgId, shop);
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'brands.store.saved', taskId: null, detail: { slug: shop.slug, products: shop.products.length, summary: `Store saved: ${shop.name}, ${shop.products.length} products` } });
  return shop;
}

export async function setShopStatus(store: Store, orgId: string, status: 'draft' | 'live', tier: BrandTier, by: string, admin = false): Promise<BrandShop> {
  const shop = await loadShop(store, orgId);
  if (!shop) throw new Error('Build your store first.');
  if (status === 'live') {
    const why = publishBlocker(shop, TIER_LIMITS[tier]);
    if (why) throw new Error(why);
  }
  const next: BrandShop = { ...shop, status, updatedAt: nowIso(), publishedAt: status === 'live' ? shop.publishedAt ?? nowIso() : shop.publishedAt, admin: status === 'live' ? admin : shop.admin };
  await saveShop(store, orgId, next);
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: status === 'live' ? 'brands.store.published' : 'brands.store.unpublished', taskId: null, detail: { slug: shop.slug, summary: status === 'live' ? `Store published at /s/${shop.slug}` : 'Store taken offline' } });
  return next;
}

/** What a visitor sees: a live store whose owner's plan still allows publishing. No order history, no owner details
 * beyond what the founder chose to show (WhatsApp number and UPI ID). */
export interface PublicShop { name: string; slug: string; tagline: string; about: string; city: string; whatsapp: string; upiId: string; upiName: string; payLink: string; badge: boolean; products: StoreProduct[] }
export async function publicShop(store: Store, slug: string): Promise<{ orgId: string; shop: PublicShop } | null> {
  const orgId = await findShopOrg(store, slug);
  if (!orgId) return null;
  const shop = await loadShop(store, orgId);
  if (!shop || shop.status !== 'live') return null;
  const tier = await brandTier(store, orgId, shop.admin === true);
  const limits = TIER_LIMITS[tier];
  if (!limits.publish) return null;
  const { name, tagline, about, city, whatsapp, upiId, upiName } = shop;
  return { orgId, shop: { name, slug: shop.slug, tagline, about, city, whatsapp, upiId, upiName, payLink: payLinkOf(shop.payLink), badge: limits.badge, products: shop.products.slice(0, limits.products) } };
}

// ---- Orders ----

export const ORDER_STATUSES = ['new', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export interface OrderLine { id: string; name: string; qty: number; price: number }
export interface BrandOrder { id: string; number: string; at: string; items: OrderLine[]; total: number; customer: string; area: string; note: string; status: OrderStatus }

/** Checks a customer's order against the live catalog. Prices come from the catalog, never from the visitor. Only a
 * first name and an area are kept: the phone number reaches the founder in the customer's own WhatsApp message. */
export function checkOrder(shop: PublicShop, body: Record<string, unknown>): { ok: true; order: Omit<BrandOrder, 'id' | 'number' | 'at' | 'status'> } | { ok: false; error: string } {
  const raw = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]).slice(0, 50) : [];
  const items: OrderLine[] = [];
  for (const it of raw) {
    const p = shop.products.find((x) => x.id === it?.id && x.inStock);
    const qty = Math.floor(Number(it?.qty));
    if (!p || !(qty >= 1 && qty <= 99)) continue;
    const had = items.find((x) => x.id === p.id);
    if (had) had.qty = Math.min(99, had.qty + qty); else items.push({ id: p.id, name: p.name, qty, price: p.price });
  }
  if (!items.length) return { ok: false, error: 'Add something to your order first.' };
  const customer = line(body.customer, 60);
  if (!customer) return { ok: false, error: 'Tell the store your name.' };
  const total = Math.round(items.reduce((s, x) => s + x.qty * x.price, 0) * 100) / 100;
  return { ok: true, order: { items, total, customer, area: line(body.area, 60), note: clean(body.note, 300) } };
}

export async function recordOrder(store: Store, orgId: string, order: Omit<BrandOrder, 'id' | 'number' | 'at' | 'status'>): Promise<BrandOrder> {
  const id = newId();
  const at = nowIso();
  const number = `${at.slice(2, 10).replace(/-/g, '')}-${id.slice(0, 4).toUpperCase()}`;
  await store.audit({ id: newId(), orgId, at, actor: 'store visitor', action: 'brands.order', taskId: null, detail: { orderId: id, number, ...order, summary: `New store order ${number}: ${order.items.length} item${order.items.length === 1 ? '' : 's'}, ₹${order.total}` } });
  return { id, number, at, status: 'new', ...order };
}

export async function setOrderStatus(store: Store, orgId: string, orderId: string, status: unknown, by: string): Promise<void> {
  if (!(ORDER_STATUSES as readonly unknown[]).includes(status)) throw new Error('Unknown order status');
  const orders = await loadOrders(store, orgId);
  const o = orders.find((x) => x.id === orderId);
  if (!o) throw new Error('That order was not found');
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'brands.order.status', taskId: null, detail: { orderId, status, summary: `Order ${o.number} marked ${status}` } });
}

/** Orders newest first, each with its latest status. */
export async function loadOrders(store: Store, orgId: string, sinceIso?: string): Promise<BrandOrder[]> {
  const events = await store.listAuditByActions(orgId, ['brands.order', 'brands.order.status'], sinceIso);
  const byId = new Map<string, BrandOrder>();
  for (const e of events) {
    const d = e.detail as Record<string, unknown>;
    if (e.action === 'brands.order') {
      byId.set(String(d.orderId), { id: String(d.orderId), number: String(d.number ?? ''), at: e.at, items: (d.items as OrderLine[]) ?? [], total: Number(d.total) || 0, customer: String(d.customer ?? ''), area: String(d.area ?? ''), note: String(d.note ?? ''), status: 'new' });
    } else {
      const o = byId.get(String(d.orderId));
      if (o && (ORDER_STATUSES as readonly unknown[]).includes(d.status)) o.status = d.status as OrderStatus;
    }
  }
  return [...byId.values()].reverse();
}

export function ordersCsv(orders: BrandOrder[]): string {
  const q = (v: unknown) => { const s = String(v ?? ''); return /[",\n]|^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
  const rows = [['Order', 'Date', 'Customer', 'Area', 'Items', 'Total (INR)', 'Status', 'Note']];
  for (const o of orders) rows.push([o.number, o.at.slice(0, 10), o.customer, o.area, o.items.map((x) => `${x.qty} x ${x.name}`).join('; '), String(o.total), o.status, o.note]);
  return rows.map((r) => r.map(q).join(',')).join('\n');
}

/** Per visitor and per store caps for the public order form, kept in memory. */
export class OrderLimiter {
  private readonly hits = new Map<string, { start: number; n: number }>();
  constructor(private readonly perVisitorHour = 10, private readonly perStoreDay = 300) {}
  private take(key: string, windowMs: number, max: number, now: number): boolean {
    const h = this.hits.get(key);
    const cur = !h || now - h.start >= windowMs ? { start: now, n: 0 } : h;
    if (cur.n >= max) return false;
    cur.n++; this.hits.set(key, cur);
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (now - v.start >= 86_400_000) this.hits.delete(k);
    return true;
  }
  allow(visitor: string, slug: string, now = Date.now()): boolean {
    return this.take(`v:${visitor}`, 3_600_000, this.perVisitorHour, now) && this.take(`s:${slug}`, 86_400_000, this.perStoreDay, now);
  }
}

/** The WhatsApp message the customer sends the founder, and the UPI link for paying. */
export function orderMessage(shop: PublicShop, o: BrandOrder): string {
  return [`Hi ${shop.name}, I'd like to order (order ${o.number}):`, ...o.items.map((x) => `- ${x.qty} x ${x.name} (₹${x.price})`), `Total: ₹${o.total}`, `Name: ${o.customer}`, ...(o.area ? [`Area: ${o.area}`] : []), ...(o.note ? [`Note: ${o.note}`] : [])].join('\n');
}
export function upiLink(shop: PublicShop, o: BrandOrder): string | null {
  if (!shop.upiId) return null;
  const q = new URLSearchParams({ pa: shop.upiId, pn: shop.upiName || shop.name, am: o.total.toFixed(2), cu: 'INR', tn: `Order ${o.number}` });
  return `upi://pay?${q.toString().replace(/\+/g, '%20')}`;
}

// ---- Suppliers ----

export const SUPPLIER_STATUSES = ['shortlisted', 'contacted', 'sampling', 'approved', 'dropped'] as const;
export interface BrandSupplier { id: string; name: string; city: string; makes: string; link: string; status: (typeof SUPPLIER_STATUSES)[number]; notes: string }
export function checkSuppliers(raw: unknown): BrandSupplier[] {
  const list = Array.isArray(raw) ? (raw as Record<string, unknown>[]).slice(0, 100) : [];
  const out: BrandSupplier[] = [];
  for (const s of list) {
    const name = line(s?.name, 80);
    if (!name) continue;
    out.push({
      id: /^[a-z0-9-]{4,40}$/.test(String(s.id ?? '')) ? String(s.id) : newId().slice(0, 8), name, city: line(s.city, 60), makes: line(s.makes, 120), link: httpsUrl(s.link),
      status: (SUPPLIER_STATUSES as readonly unknown[]).includes(s.status) ? s.status as BrandSupplier['status'] : 'shortlisted', notes: clean(s.notes, 400),
    });
  }
  return out;
}
export async function loadSuppliers(store: Store, orgId: string): Promise<BrandSupplier[]> {
  const m = await store.latestMemoryWithPrefix(orgId, SUPPLIERS_PREFIX);
  try { return m ? JSON.parse(m.text.slice(SUPPLIERS_PREFIX.length)) as BrandSupplier[] : []; } catch { return []; }
}
export async function saveSuppliers(store: Store, orgId: string, raw: unknown, by: string): Promise<BrandSupplier[]> {
  const list = checkSuppliers(raw);
  const text = `${SUPPLIERS_PREFIX}${JSON.stringify(list)}`;
  if (text.length > 24_000) throw new Error('That supplier list is too long. Shorten some notes.');
  await store.remember({ id: newId(), orgId, kind: 'note', text, agentId: null, at: nowIso() });
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'brands.suppliers.saved', taskId: null, detail: { count: list.length, summary: `Supplier list saved: ${list.length} makers` } });
  return list;
}

// ---- Co-founder chat usage ----

/** Midnight in India (UTC+5:30), when the daily question count starts again. */
export function istDayStart(now = Date.now()): number {
  const IST = 5.5 * 3_600_000;
  return Math.floor((now + IST) / 86_400_000) * 86_400_000 - IST;
}

export interface ChatUsage { usedToday: number; limit: number; left: number; resetsAt: string; started: number; startedLast7: number }
export async function chatUsage(store: Store, orgId: string, tier: BrandTier, now = Date.now()): Promise<ChatUsage> {
  const events = await store.listAuditByActions(orgId, ['brands.chat']);
  const dayStart = istDayStart(now);
  const usedToday = events.filter((e) => Date.parse(e.at) >= dayStart).length;
  const firsts = events.filter((e) => (e.detail as Record<string, unknown>).first === true);
  const limit = TIER_LIMITS[tier].chatsPerDay;
  return { usedToday, limit, left: Math.max(0, limit - usedToday), resetsAt: new Date(dayStart + 86_400_000).toISOString(), started: firsts.length, startedLast7: firsts.filter((e) => Date.parse(e.at) >= now - 7 * 86_400_000).length };
}

/** Counts one question. Only the conversation id is kept, never the question. */
export async function recordChat(store: Store, orgId: string, conversationId: string, first: boolean, by: string): Promise<void> {
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'brands.chat', taskId: null, detail: { conversationId, first, summary: first ? 'Started a Brand Co-founder chat' : 'Asked the Brand Co-founder' } });
}

// ---- Home summary ----

export interface BrandHome {
  tier: BrandTier; planName: string; features: string[]; limits: TierLimits;
  chat: ChatUsage;
  store: { status: 'none' | 'draft' | 'live'; name: string; slug: string; products: number };
  orders30: { count: number; total: number };
  suppliers: number;
}
export async function brandHome(store: Store, orgId: string, admin = false, now = Date.now()): Promise<BrandHome> {
  const tier = await brandTier(store, orgId, admin);
  const [chat, shop, orders, suppliers] = await Promise.all([
    chatUsage(store, orgId, tier, now), loadShop(store, orgId), loadOrders(store, orgId, new Date(now - 30 * 86_400_000).toISOString()), loadSuppliers(store, orgId),
  ]);
  return {
    tier, planName: BRAND_TIER_FEATURES[tier].name, features: BRAND_TIER_FEATURES[tier].includes, limits: TIER_LIMITS[tier], chat,
    store: shop ? { status: shop.status, name: shop.name, slug: shop.slug, products: shop.products.length } : { status: 'none', name: '', slug: '', products: 0 },
    orders30: { count: orders.filter((o) => o.status !== 'cancelled').length, total: Math.round(orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0) * 100) / 100 },
    suppliers: suppliers.length,
  };
}
