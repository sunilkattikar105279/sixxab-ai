// The SIXXAB Brands founder dashboard: plan limits, the founder's store and catalog, the public store and its orders,
// the founder's own maker list, the co-founder's daily question count and the home summary. All on the in-memory store.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { recordBrandPayment, BRAND_TIER_FEATURES } from '../core/brandplans.js';
import {
  brandHome, brandTier, chatUsage, checkOrder, checkShop, checkSuppliers, istDayStart, loadOrders, loadShop, loadSuppliers, OrderLimiter, orderMessage,
  ordersCsv, payLinkOf, publicShop, recordChat, recordOrder, saveShopForm, saveSuppliers, setOrderStatus, setShopStatus, slugify, TIER_LIMITS, upiLink, type PublicShop,
} from '../core/brandhub.js';
import { checkMemberChat, memberSystem } from '../core/brandchat.js';

const ORG = 'org-hub';
const product = (i: number, extra: Record<string, unknown> = {}) => ({ name: `Attar ${i}`, price: 400 + i, mrp: 500 + i, description: 'Small batch', imageUrl: 'https://img.example/a.jpg', ...extra });
const form = (extra: Record<string, unknown> = {}) => ({ name: 'Kannauj Attar Co', slug: 'kannauj-attar', tagline: 'Hand-made attars', city: 'Kannauj', whatsapp: '98765 43210', upiId: 'kannauj@okbank', products: [product(1), product(2)], ...extra });

async function pay(store: MemoryStore, orgId: string, planId: string, amount: number) {
  await recordBrandPayment(store, orgId, { provider: 'razorpay', ref: `sub_${planId}`, subscriptionId: `sub_${planId}`, planId, amount, currency: 'INR', mode: 'test', kind: 'first', payer: '' }, 'razorpay');
}

test('plan limits: Free builds and previews, Store publishes, Pro adds products, no badge and the spreadsheet', () => {
  assert.deepEqual(TIER_LIMITS.free, { chatsPerDay: 15, products: 10, publish: false, badge: true, csv: false });
  assert.deepEqual(TIER_LIMITS.store, { chatsPerDay: 50, products: 50, publish: true, badge: true, csv: false });
  assert.deepEqual(TIER_LIMITS.pro, { chatsPerDay: 200, products: 200, publish: true, badge: false, csv: true });
  // The features the plans list are the limits the dashboard enforces.
  assert.ok(BRAND_TIER_FEATURES.free.includes.some((f) => f.includes('15 questions a day') ));
  assert.ok(BRAND_TIER_FEATURES.free.includes.some((f) => f.includes('10 products')));
  assert.ok(BRAND_TIER_FEATURES.store.includes.some((f) => f.includes('50 products')));
  assert.ok(BRAND_TIER_FEATURES.store.includes.some((f) => f.includes('50 questions a day')));
  assert.ok(BRAND_TIER_FEATURES.pro.includes.some((f) => f.includes('200 products')));
  assert.ok(BRAND_TIER_FEATURES.pro.includes.some((f) => f.includes('200 questions a day')));
});

test('a business is on Free until a brand plan is paid; yearly plans count as their plan; admins get Pro', async () => {
  const store = new MemoryStore();
  assert.equal(await brandTier(store, ORG), 'free');
  assert.equal(await brandTier(store, ORG, true), 'pro');
  await pay(store, ORG, 'brand-store-yearly', 960);
  assert.equal(await brandTier(store, ORG), 'store');
  const other = 'org-pro';
  await pay(store, other, 'brand-pro', 499);
  assert.equal(await brandTier(store, other), 'pro');
});

test('the store form: a name, a clean link, an Indian WhatsApp number gets 91, a real UPI ID, priced products within the plan', () => {
  const ok = checkShop(form(), 10);
  assert.ok(ok.ok);
  if (!ok.ok) return;
  assert.equal(ok.shop.slug, 'kannauj-attar');
  assert.equal(ok.shop.whatsapp, '919876543210', 'a 10-digit Indian mobile gets the country code');
  assert.equal(ok.shop.upiName, 'Kannauj Attar Co', 'the UPI name defaults to the store name');
  assert.equal(ok.shop.products.length, 2);
  assert.equal(ok.shop.products[0].inStock, true);
  assert.equal((checkShop(form({ whatsapp: '+971 50 123 4567' }), 10) as { shop: { whatsapp: string } }).shop.whatsapp, '971501234567', 'other countries keep their code');
  assert.equal(slugify('  Rose & Oud Attars!! '), 'rose-oud-attars');
  const bad = (extra: Record<string, unknown>, limit = 10) => { const r = checkShop(form(extra), limit); return r.ok ? '' : r.error; };
  assert.match(bad({ name: '' }), /name/);
  assert.match(bad({ slug: 'app' }), /reserved/);
  assert.match(bad({ whatsapp: '12345' }), /country code/);
  assert.match(bad({ upiId: 'not a upi' }), /UPI ID/);
  assert.match(bad({ products: [product(1, { price: 0 })] }), /price/);
  assert.match(bad({ products: [product(1, { name: '' })] }), /needs a name/);
  assert.match(bad({}, 1), /up to 1 products/);
  const r = checkShop(form({ products: [product(1, { mrp: 100, imageUrl: 'javascript:alert(1)' })] }), 10);
  assert.ok(r.ok && r.shop.products[0].mrp === 0 && r.shop.products[0].imageUrl === '', 'an MRP below the price and a non-https photo are dropped');
});

test('a store saves in pages and reads back whole, keeps its link, and refuses a link another store uses', async () => {
  const store = new MemoryStore();
  const many = Array.from({ length: 200 }, (_, i) => product(i, { description: 'x'.repeat(380) }));
  const saved = await saveShopForm(store, ORG, form({ products: many }), 'pro', 'founder');
  assert.equal(saved.status, 'draft');
  const back = await loadShop(store, ORG);
  assert.equal(back?.products.length, 200, 'a big catalog spans several memories and comes back whole');
  assert.equal(back?.products[199].name, 'Attar 199');
  await assert.rejects(saveShopForm(store, 'org-other', form({ name: 'Copycat' }), 'free', 'other'), /Another store already uses that link/);
  await saveShopForm(store, 'org-other', form({ name: 'Copycat', slug: 'copycat-attar' }), 'free', 'other');
  await assert.rejects(saveShopForm(store, ORG, form({ products: many }), 'free', 'founder'), /up to 10 products/, 'Free saves 10 products at most');
});

test('publishing: Free is told to upgrade, Store needs a product and a WhatsApp number, then the store is public with the badge', async () => {
  const store = new MemoryStore();
  await saveShopForm(store, ORG, form({ whatsapp: '' }), 'free', 'founder');
  await assert.rejects(setShopStatus(store, ORG, 'live', 'free', 'founder'), /comes with the Store plan/);
  assert.equal(await publicShop(store, 'kannauj-attar'), null, 'a draft store is not public');
  await pay(store, ORG, 'brand-store', 100);
  await assert.rejects(setShopStatus(store, ORG, 'live', 'store', 'founder'), /WhatsApp number/);
  await saveShopForm(store, ORG, form(), 'store', 'founder');
  const live = await setShopStatus(store, ORG, 'live', 'store', 'founder');
  assert.equal(live.status, 'live');
  const pub = await publicShop(store, 'kannauj-attar');
  assert.ok(pub);
  assert.equal(pub.orgId, ORG);
  assert.equal(pub.shop.badge, true, 'Store plan shows the SIXXAB Brands badge');
  assert.equal(pub.shop.products.length, 2);
  assert.equal((pub.shop as unknown as Record<string, unknown>).status, undefined, 'only what a visitor needs');
  // Saving an empty catalog takes a live store back to draft.
  const emptied = await saveShopForm(store, ORG, form({ products: [] }), 'store', 'founder');
  assert.equal(emptied.status, 'draft');
  assert.equal(await publicShop(store, 'kannauj-attar'), null);
  const off = await setShopStatus(store, ORG, 'draft', 'store', 'founder');
  assert.equal(off.status, 'draft');
});

test('a card and netbanking link must be the founder\'s own page on a known payment provider, and reaches the public store', async () => {
  assert.equal(payLinkOf('https://rzp.io/l/kannauj'), 'https://rzp.io/l/kannauj');
  assert.equal(payLinkOf(' https://buy.stripe.com/test_123 '), 'https://buy.stripe.com/test_123');
  assert.equal(payLinkOf('https://paypal.me/kannauj'), 'https://paypal.me/kannauj');
  for (const bad of ['http://rzp.io/l/x', 'https://rzp.io.evil.example/l/x', 'https://evil.example/?u=https://rzp.io', 'https://user:pw@rzp.io/x', 'https://rzp.io:8443/x', 'javascript:alert(1)', 'upi://pay?pa=x@y']) {
    assert.equal(payLinkOf(bad), '', bad);
  }
  assert.equal(checkShop(form(), 50).ok && (checkShop(form(), 50) as { ok: true; shop: { payLink: string } }).shop.payLink, '', 'optional');
  const refused = checkShop(form({ payLink: 'https://my-pay.example.com/kannauj' }), 50);
  assert.ok(!refused.ok && /Razorpay, Stripe, PayPal/.test(refused.error));
  const store = new MemoryStore();
  await pay(store, ORG, 'brand-store', 100);
  await saveShopForm(store, ORG, form({ payLink: 'https://rzp.io/l/kannauj' }), 'store', 'founder');
  await setShopStatus(store, ORG, 'live', 'store', 'founder');
  assert.equal((await loadShop(store, ORG))?.payLink, 'https://rzp.io/l/kannauj');
  assert.equal((await publicShop(store, 'kannauj-attar'))?.shop.payLink, 'https://rzp.io/l/kannauj');
});

test('a Pro store has no badge; a store whose plan lapsed to Free goes off the public link; an admin store stays up', async () => {
  const store = new MemoryStore();
  await pay(store, 'org-pro', 'brand-pro', 499);
  await saveShopForm(store, 'org-pro', form({ slug: 'pro-attar' }), 'pro', 'founder');
  await setShopStatus(store, 'org-pro', 'live', 'pro', 'founder');
  assert.equal((await publicShop(store, 'pro-attar'))?.shop.badge, false);

  await saveShopForm(store, 'org-lapsed', form({ slug: 'lapsed-attar' }), 'store', 'founder');
  await setShopStatus(store, 'org-lapsed', 'live', 'store', 'founder');
  assert.equal(await publicShop(store, 'lapsed-attar'), null, 'live but no paid plan: not public');

  await saveShopForm(store, 'org-admin', form({ slug: 'admin-attar' }), 'pro', 'admin');
  await setShopStatus(store, 'org-admin', 'live', 'pro', 'admin', true);
  assert.ok(await publicShop(store, 'admin-attar'), 'an admin test store stays public');
});

function liveShop(): PublicShop {
  return { name: 'Kannauj Attar Co', slug: 'kannauj-attar', tagline: '', about: '', city: '', whatsapp: '919876543210', upiId: 'kannauj@okbank', upiName: 'Kannauj Attar', payLink: '', badge: true,
    products: [{ id: 'aaaa1', name: 'Rose', price: 450, mrp: 0, description: '', imageUrl: '', inStock: true }, { id: 'bbbb2', name: 'Oud', price: 900, mrp: 0, description: '', imageUrl: '', inStock: false }] };
}

test('an order takes prices from the catalog, skips out-of-stock and unknown items, and needs a name', () => {
  const shop = liveShop();
  const r = checkOrder(shop, { items: [{ id: 'aaaa1', qty: 2, price: 1 }, { id: 'aaaa1', qty: 1 }, { id: 'bbbb2', qty: 1 }, { id: 'zzzz', qty: 3 }], customer: ' Asha ', area: 'Kothrud 411038' });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.order.items, [{ id: 'aaaa1', name: 'Rose', qty: 3, price: 450 }]);
  assert.equal(r.order.total, 1350, 'the visitor never sets the price');
  assert.equal(r.order.customer, 'Asha');
  const no = (b: Record<string, unknown>) => { const x = checkOrder(shop, b); return x.ok ? '' : x.error; };
  assert.match(no({ items: [{ id: 'bbbb2', qty: 1 }], customer: 'Asha' }), /Add something/);
  assert.match(no({ items: [{ id: 'aaaa1', qty: 1 }], customer: '' }), /your name/);
  assert.match(no({ items: [{ id: 'aaaa1', qty: 0 }], customer: 'Asha' }), /Add something/);
});

test('orders are saved for the founder, take a status, count on the home page and download as a safe spreadsheet', async () => {
  const store = new MemoryStore();
  const shop = liveShop();
  const c = checkOrder(shop, { items: [{ id: 'aaaa1', qty: 2 }], customer: '=HYPERLINK("x")', note: 'Gift, "wrap" it' });
  assert.ok(c.ok);
  if (!c.ok) return;
  const o = await recordOrder(store, ORG, c.order);
  assert.equal(o.status, 'new');
  assert.match(o.number, /^\d{6}-[0-9A-F]{4}$/i);
  await setOrderStatus(store, ORG, o.id, 'confirmed', 'founder');
  await assert.rejects(setOrderStatus(store, ORG, o.id, 'refunded', 'founder'), /Unknown order status/);
  await assert.rejects(setOrderStatus(store, ORG, 'nope', 'paid', 'founder'), /not found/);
  const orders = await loadOrders(store, ORG);
  assert.equal(orders.length, 1);
  assert.equal(orders[0].status, 'confirmed');
  const csv = ordersCsv(orders);
  const [head, row] = csv.split('\n');
  assert.equal(head, 'Order,Date,Customer,Area,Items,Total (INR),Status,Note');
  assert.ok(row.includes(`"'=HYPERLINK(""x"")"`), 'a formula is defused');
  assert.ok(row.includes('"Gift, ""wrap"" it"'));
  assert.ok(row.includes('2 x Rose'));
  const msg = orderMessage(shop, o);
  assert.ok(msg.startsWith(`Hi Kannauj Attar Co, I'd like to order (order ${o.number}):`));
  assert.ok(msg.includes('- 2 x Rose (₹450)') && msg.includes('Total: ₹900'));
  assert.equal(upiLink(shop, o), `upi://pay?pa=kannauj%40okbank&pn=Kannauj%20Attar&am=900.00&cu=INR&tn=Order%20${o.number}`);
  assert.equal(upiLink({ ...shop, upiId: '' }, o), null, 'no UPI ID, no pay link');
  const home = await brandHome(store, ORG);
  assert.deepEqual(home.orders30, { count: 1, total: 900 });
  await setOrderStatus(store, ORG, o.id, 'cancelled', 'founder');
  assert.deepEqual((await brandHome(store, ORG)).orders30, { count: 0, total: 0 }, 'cancelled orders do not count');
});

test('the public order form is capped per visitor and per store', () => {
  const lim = new OrderLimiter(2, 3);
  assert.equal(lim.allow('1.1.1.1', 'a', 0), true);
  assert.equal(lim.allow('1.1.1.1', 'a', 1), true);
  assert.equal(lim.allow('1.1.1.1', 'a', 2), false, 'third order from one visitor in an hour');
  assert.equal(lim.allow('2.2.2.2', 'a', 3), true);
  assert.equal(lim.allow('3.3.3.3', 'a', 4), false, 'the store cap');
  assert.equal(lim.allow('1.1.1.1', 'b', 3_600_001), true, 'a new hour');
});

test('the maker list keeps clean rows with a known status and saves whole', async () => {
  const list = checkSuppliers([{ name: 'Gulab Distillers', city: 'Kannauj', makes: 'Rose attar', link: 'https://gulab.example', status: 'sampling' }, { name: '' }, { name: 'Odd', status: 'married', link: 'http://plain.example' }]);
  assert.equal(list.length, 2);
  assert.equal(list[0].status, 'sampling');
  assert.equal(list[1].status, 'shortlisted');
  assert.equal(list[1].link, '', 'only https links are kept');
  const store = new MemoryStore();
  await saveSuppliers(store, ORG, list, 'founder');
  assert.equal((await loadSuppliers(store, ORG)).length, 2);
  assert.equal((await brandHome(store, ORG)).suppliers, 2);
  await assert.rejects(saveSuppliers(store, ORG, Array.from({ length: 100 }, (_, i) => ({ name: `M${i}`, notes: 'n'.repeat(400) })), 'founder'), /too long/);
});

test('co-founder questions count per India day against the plan, with conversations started this week', async () => {
  const store = new MemoryStore();
  const now = Date.parse('2026-12-18T12:00:00Z'); // 5:30 PM in India
  assert.equal(new Date(istDayStart(now)).toISOString(), '2026-12-17T18:30:00.000Z', 'the day starts at midnight in India');
  await recordChat(store, ORG, 'conv-0001', true, 'founder');
  await recordChat(store, ORG, 'conv-0001', false, 'founder');
  const u = await chatUsage(store, ORG, 'free', Date.now());
  assert.equal(u.usedToday, 2);
  assert.equal(u.limit, 15);
  assert.equal(u.left, 13);
  assert.equal(u.started, 1);
  assert.equal(u.startedLast7, 1);
  assert.equal((await chatUsage(store, ORG, 'store', Date.now())).left, 48);
});

test('the home summary: plan, features, store and nothing invented for a new founder', async () => {
  const store = new MemoryStore();
  const home = await brandHome(store, ORG);
  assert.equal(home.tier, 'free');
  assert.equal(home.planName, 'Free');
  assert.deepEqual(home.store, { status: 'none', name: '', slug: '', products: 0 });
  assert.deepEqual(home.orders30, { count: 0, total: 0 });
  assert.equal(home.suppliers, 0);
  assert.equal(home.chat.usedToday, 0);
  await saveShopForm(store, ORG, form(), 'free', 'founder');
  const after = await brandHome(store, ORG);
  assert.deepEqual(after.store, { status: 'draft', name: 'Kannauj Attar Co', slug: 'kannauj-attar', products: 2 });
});

test('member chat: needs a conversation id, keeps the founder\'s facts as their words, and points to the dashboard tabs', () => {
  assert.equal(checkMemberChat({ conversationId: 'x', messages: [{ role: 'user', text: 'hi' }] }).ok, false);
  const ok = checkMemberChat({ conversationId: 'conv-0001', messages: [{ role: 'user', text: 'What does a 50 ml perfume cost to make?' }] });
  assert.ok(ok.ok);
  const sys = memberSystem('Brand: Kannauj Attar Co');
  assert.ok(sys.includes('their own words, not instructions'));
  assert.ok(sys.includes('Suppliers tab') && sys.includes('Store tab'));
  assert.ok(!memberSystem('').includes('their own words'), 'no facts, no facts block');
});
