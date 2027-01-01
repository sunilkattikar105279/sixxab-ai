// The sector catalogue (SIXXAB Bazaar first): who may order, when money may be taken, and what each person can see.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkAd } from '../core/bazaar.js';
import { payEvent } from '../core/pay-page.js';
import { SECTOR_SHOPS } from '../core/sector-catalog.js';
import { CHECKS, OWN_DESK_ONLY, ROLES, SectorMemoryStore, eraseContact } from '../core/sector-kit.js';
import { loadShop, shopBook, type ShopWho } from '../core/sector-shop.js';
import { SECTORS } from '../core/sectors.js';
import { MemoryStore } from '../core/store.js';
import { postShop, shopState, type ShopDeps } from '../server/routes/shop.js';

const owner: ShopWho = { userId: 'o', label: 'owner@example.com', admin: true }, asha: ShopWho = { userId: 'asha-1', label: 'asha@example.com', admin: false }, ravi: ShopWho = { ...asha, userId: 'ravi-1' };
const person = { name: 'Asha Patil', phone: '+919800000001', lang: 'en', consent: true }, lines = [{ id: 'shop-desk', qty: 3 }];
const env = { RAZORPAY_KEY_ID: 'rzp_test_abcdefghijkl', RAZORPAY_KEY_SECRET: 's'.repeat(24), RAZORPAY_WEBHOOK_SECRET: 'w'.repeat(24) };
type L = Record<string, any>;
async function setup({ region = true, on = true } = {}) {
  const store = new MemoryStore(), kit = new SectorMemoryStore(); let link: L = {}; const calls: string[] = [];
  if (region) await kit.setRegion('bazaar', 'in', { checks: Object.fromEntries(CHECKS.map((c) => [c, true])) as never, open: true }, 'owner');
  const fetchImpl = (async (u: string, i: RequestInit = {}) => { calls.push(u); if (u.endsWith('/cancel')) link.status = 'cancelled'; else if (i.body) link = { ...JSON.parse(String(i.body)), id: 'plink_1', short_url: 'https://rzp.io/i/abc', status: 'created' }; return new Response(JSON.stringify(link)); }) as typeof fetch;
  const d = (who: ShopWho | null): ShopDeps => ({ store, home: 'home', kit, who, sector: 'bazaar', env, origin: 'https://sixxab.ai', fetchImpl });
  const post = (who: ShopWho | null, b: L) => postShop(d(who), b) as Promise<L>, see = (who: ShopWho | null) => shopState(d(who));
  if (on) await post(owner, { action: 'open', open: true });
  const order = async () => { await post(asha, { action: 'order', role: 'shop', lines, ...person }); return (await loadShop(store, 'home', 'bazaar')).orders[0].id; };
  return { store, kit, post, see, order, calls, link: () => link, pay: (x: L) => Object.assign(link, x), first: async () => (await loadShop(store, 'home', 'bazaar')).orders[0] };
}
const fails = (p: Promise<unknown>, status: number, re: RegExp) => assert.rejects(p, (e: { status: number; message: string }) => { assert.equal(e.status, status, e.message); assert.match(e.message, re); return true; });

test('every sector catalogue is complete in three languages, uses known roles and real pages, and passes the advert check', () => {
  for (const [id, s] of Object.entries(SECTOR_SHOPS)) {
    const sector = SECTORS.find((x) => x.id === id)!; assert.ok(sector, id); assert.ok(!OWN_DESK_ONLY.includes(id)); assert.ok(s.path.startsWith(sector.path));
    for (const r of s.roles) { assert.ok(ROLES[id].includes(r.id), `${id} ${r.id}`); assert.ok(r.name.every(Boolean)); }
    assert.equal(new Set(s.items.map((i) => i.id)).size, s.items.length);
    for (const i of s.items) { assert.ok(i.price === null || (Number.isInteger(i.price) && i.price > 0)); assert.equal([...i.name, ...i.about].filter((w) => w.trim()).length, 6, i.id); if (id === 'bazaar') for (const w of [...i.name, ...i.about]) assert.deepEqual(checkAd(w), [], w); }
    assert.match(fs.readFileSync('vercel.json', 'utf8'), /\|shop\|/);
  }
});
test('the landing words are complete in three languages and pass the advert check', () => {
  const t = JSON.parse(fs.readFileSync('content/bazaar/landing.json', 'utf8')), shape = (v: unknown): unknown => (Array.isArray(v) ? v.map(shape) : typeof v === 'string' ? Boolean(v.trim()) : Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, shape(x)])));
  assert.deepEqual(shape(t.hi), shape(t.en)); assert.deepEqual(shape(t.mr), shape(t.en));
  for (const l of ['en', 'hi', 'mr']) for (const w of JSON.stringify(t[l]).split('"')) assert.deepEqual(checkAd(w), [], w);
});
test('nobody can order until the owner switches it on and India is open', async () => {
  const a = await setup({ on: false }); await fails(a.post(asha, { action: 'order', role: 'shop', lines, ...person }), 409, /not taking orders/);
  const b = await setup({ region: false }); await fails(b.post(asha, { action: 'order', role: 'shop', lines, ...person }), 409, /not open here yet/); assert.equal((await b.see(null)).open, false); assert.equal(await b.first(), undefined, 'no order is left behind');
  const c = await setup(); await fails(c.post(null, { action: 'order', lines }), 401, /sign in/); await fails(c.post(asha, { action: 'open', open: false }), 403, /cannot/); await fails(c.post(asha, { action: 'order', role: 'bank', lines, ...person }), 400, /kind of business/);
  await fails(c.post(asha, { action: 'order', role: 'shop', lines: [{ id: 'shop-desk', qty: 99 }], ...person }), 400, /basket/); await fails(c.post(asha, { action: 'order', role: 'shop', lines, ...person, consent: false }), 400, /consent/);
});
test('an order is confirmed by SIXXAB, paid once, and never holds a name or phone', async () => {
  const x = await setup(), id = await x.order(); assert.doesNotMatch(JSON.stringify((await x.store.listAuditByActions('home', ['bazaar.shop_order']))), /Asha|98000|example\.com/);
  await fails(x.post(asha, { action: 'pay', id }), 409, /confirmed the price/); await fails(x.post(asha, { action: 'stage', id, stage: 'confirmed' }), 403, /cannot/);
  await x.post(owner, { action: 'stage', id, stage: 'confirmed' }); assert.equal((await x.first()).quote, 1497); await fails(x.post(ravi, { action: 'pay', id }), 404, /not found/);
  assert.ok((await x.post(asha, { action: 'pay', id })).url); assert.equal(x.link().callback_url, `https://sixxab.ai/bazaar/shop?order=${id}`); assert.equal(x.link().notes.kind, 'shop-bazaar'); assert.doesNotMatch(JSON.stringify(x.link()), /Asha|98000/);
  x.pay({ status: 'paid', amount_paid: 149_700 }); const event = { event: 'payment_link.paid', payload: { payment_link: { entity: x.link() } } }, books = async (k: string) => (k === 'shop-bazaar' ? shopBook(x.store, 'home', 'bazaar', null) : undefined);
  assert.equal(await payEvent(books, event), 'recorded order payment'); assert.equal((await x.post(asha, { action: 'pay_check', id })).paid, true); assert.equal((await x.store.listAuditByActions('home', ['bazaar.shop_paid'])).length, 1);
  assert.equal(await payEvent(books, { ...event, payload: { payment_link: { entity: { ...x.link(), notes: { kind: 'homsaya', jobId: id } } } } }), null, 'another project\'s payment is not ours');
});
test('switching orders off or stopping an order shuts its payment page, and a paid one waits for a refund', async () => {
  const x = await setup(), id = await x.order(); await x.post(owner, { action: 'stage', id, stage: 'confirmed' }); await x.post(asha, { action: 'pay', id }); await x.post(owner, { action: 'open', open: false }); assert.equal(x.link().status, 'cancelled'); await fails(x.post(asha, { action: 'pay', id }), 409, /not open yet/);
  const y = await setup(), id2 = await y.order(); await y.post(owner, { action: 'stage', id: id2, stage: 'confirmed' }); await y.post(asha, { action: 'pay', id: id2 }); y.pay({ status: 'paid', amount_paid: 149_700 }); await y.post(asha, { action: 'pay_check', id: id2 });
  await y.post(asha, { action: 'stop', id: id2 }); await fails(y.post(owner, { action: 'refunded', id: id2, ref: 'x' }), 400, /refund number/); await y.post(owner, { action: 'refunded', id: id2, ref: 'rfnd_abcdefgh' }); assert.equal((await y.first()).refunded, 'rfnd_abcdefgh');
});
test('only the board shows contact details, and erasing removes them', async () => {
  const x = await setup(); await x.order(); assert.equal((await x.see(null)).orders.length, 0); assert.equal((await x.see(ravi)).orders.length, 0);
  const mine = await x.see(asha); assert.equal(mine.board, null); assert.ok(!('ref' in mine.orders[0]) && !('userId' in mine.orders[0]));
  const board = (await x.see(owner)).board!; assert.equal(board[0].contact!.name, 'Asha Patil'); await eraseContact(x.kit, 'bazaar', board[0].contact!.id, 'owner@example.com', async () => 1); assert.equal((await x.see(owner)).board![0].contact, null);
});
