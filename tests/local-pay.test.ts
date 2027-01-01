// The Homsaya catalogue, orders and payment: prices come from the server, and nothing is recorded as paid until Razorpay says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUSINESSES, checkAd } from '../core/local.js';
import { WINDOWS } from '../core/fulfil.js';
import { CATALOG, basketTotal, priceLines } from '../core/local-catalog.js';
import { localBook } from '../core/local-pay.js';
import { payEvent, payReady } from '../core/pay-page.js';
import { loadLocal, viewLocal, type LocalWho } from '../core/local-desk.js';
import { CHECKS, SectorMemoryStore } from '../core/sector-kit.js';
import { MemoryStore } from '../core/store.js';
import { postLocal } from '../server/routes/local.js';

const owner: LocalWho = { userId: 'o', label: 'owner@example.com', admin: true }, asha: LocalWho = { userId: 'asha-1', label: 'asha@example.com', admin: false }, ravi: LocalWho = { userId: 'ravi-1', label: 'ravi@example.com', admin: false };
const person = { name: 'Asha Patil', phone: '+919800000001', lang: 'en', consent: true };
const env = { RAZORPAY_KEY_ID: 'rzp_test_abcdefghijkl', RAZORPAY_KEY_SECRET: 's'.repeat(24), RAZORPAY_WEBHOOK_SECRET: 'w'.repeat(24) };
const lines = [{ id: 'everyday', qty: 10 }, { id: 'saree', qty: 2 }];
type L = Record<string, any>;
async function setup(checks: Record<string, boolean> = {}) {
  const store = new MemoryStore(), kit = new SectorMemoryStore(), links = new Map<string, L>(), calls: string[] = [];
  await kit.setRegion('local', 'in', { checks: { ...Object.fromEntries(CHECKS.map((c) => [c, true])), ...checks } as never, open: true }, 'owner');
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    calls.push(`${init.method ?? 'GET'} ${url}`); const id = /payment_links\/(\w+)(\/cancel)?$/.exec(url)?.[1], ref = /reference_id=(.+)$/.exec(url)?.[1];
    if (ref) return new Response(JSON.stringify({ payment_links: [...links.values()].filter((l) => l.reference_id === ref) }));
    if (url.endsWith('/cancel')) { const l = links.get(id!)!; if (l.status !== 'created') return new Response('{}', { status: 400 }); l.status = 'cancelled'; return new Response(JSON.stringify(l)); }
    if (!id) { const b = JSON.parse(String(init.body)); if ([...links.values()].some((l) => l.reference_id === b.reference_id)) return new Response(JSON.stringify({ error: { description: 'reference_id already used' } }), { status: 400 }); const l = { ...b, id: `plink_${links.size + 1}`, short_url: 'https://rzp.io/i/abc', status: 'created', amount_paid: 0 }; links.set(l.id, l); return new Response(JSON.stringify(l)); }
    return new Response(JSON.stringify(links.get(id)));
  }) as typeof fetch;
  const post = (who: LocalWho | null, b: L, e: L = env) => postLocal({ store, home: 'home', kit, who, env: e, origin: 'https://sixxab.ai', fetchImpl }, b) as Promise<L>;
  await post(owner, { action: 'open', biz: 'press', open: true }); await post(owner, { action: 'auto', on: false, fee: 0 }); // these tests move each step by hand
  const tomorrow = new Date(Date.now() + 5.5 * 3_600_000 + 86_400_000).toISOString().slice(0, 10), job = async () => (await loadLocal(store, 'home')).jobs[0];
  const order = async () => { await post(asha, { action: 'job', biz: 'press', area: 'Wakad', slot: WINDOWS[2], on: tomorrow, address: 'Flat 402, Sai Heights, Wakad', lines, ...person }); const j = await job(); await post(owner, { action: 'stage', id: j.id, stage: 'visit' }); return j.id; };
  const quoted = async () => { const id = await order(); await post(owner, { action: 'stage', id, stage: 'quoted' }); return id; };
  return { store, kit, links, calls, post, job, order, quoted };
}
const fails = (p: Promise<unknown>, status: number, re: RegExp) => assert.rejects(p, (e: { status: number; message: string }) => { assert.equal(e.status, status, e.message); assert.match(e.message, re); return true; });

test('every service has a catalogue in three languages that keeps to its advertising rules', () => {
  for (const b of BUSINESSES) {
    const items = CATALOG[b.id]; assert.ok(items.length >= 2, b.id); assert.equal(new Set(items.map((i) => i.id)).size, items.length);
    for (const i of items) { assert.ok(i.price === null || (Number.isInteger(i.price) && i.price > 0)); assert.ok(i.max >= 1); for (const w of [...i.name, ...i.about]) assert.ok(w.trim(), `${b.id} ${i.id}`); assert.equal(i.name.length, 3); assert.equal(i.about.length, 3); assert.deepEqual(checkAd(b.id, `${i.name[0]}. ${i.about[0]}`), [], `${b.id} ${i.id}`); }
    assert.ok(items.some((i) => i.price === (b.id === 'press' ? b.price * 40 : b.price)), `${b.id} sells its headline price`);
  }
});
test('a basket is priced from the catalogue, whatever the browser says', () => {
  assert.deepEqual(priceLines('press', [{ id: 'saree', qty: 2, price: 1 }]), [{ id: 'saree', qty: 2, price: 60 }]);
  for (const bad of [null, [], {}, [null], [{ id: 'nope', qty: 1 }], [{ id: 'saree', qty: 0 }], [{ id: 'saree', qty: -1 }], [{ id: 'saree', qty: 1.5 }], [{ id: 'saree', qty: 51 }], [{ id: 'saree', qty: 1 }, { id: 'saree', qty: 1 }], [{ id: 'log', qty: 1 }]]) assert.equal(priceLines('press', bad), null, JSON.stringify(bad));
  assert.deepEqual(basketTotal(priceLines('water', [{ id: 'log', qty: 240 }, { id: 'meter', qty: 1 }])!), { total: 6000, quote: true });
});
test('an order is quoted at its catalogue price, then paid once', async () => {
  const x = await setup(), id = await x.order(); await fails(x.post(asha, { action: 'pay', id }), 409, /confirmed the price/); assert.equal(x.calls.length, 0);
  await x.post(owner, { action: 'stage', id, stage: 'quoted' }); assert.equal((await x.job()).quote, 300);
  assert.equal((await x.post(asha, { action: 'pay', id })).url, 'https://rzp.io/i/abc'); await x.post(asha, { action: 'pay', id }); assert.equal(x.links.size, 1, 'the second tap opens the same page');
  const l = x.links.get('plink_1')!; assert.equal(l.amount, 30_000); assert.equal(l.reference_id, id); assert.equal(l.callback_url, `https://sixxab.ai/local/app?order=${id}`); assert.doesNotMatch(JSON.stringify(l), /Asha|98000|example\.com/, 'no personal detail goes to Razorpay');
  assert.equal((await x.post(asha, { action: 'pay_check', id })).paid, false); assert.equal((await x.job()).paid, undefined);
  Object.assign(l, { status: 'paid', amount_paid: 30_000 }); const r = await x.post(asha, { action: 'pay_check', id }); assert.equal(r.paid, true); assert.equal(r.state.jobs[0].paid.mode, 'test');
  assert.equal(await payEvent(async (k) => (k === 'homsaya' ? localBook(x.store, 'home', null) : undefined), { event: 'payment_link.paid', payload: { payment_link: { entity: l } } }), 'recorded order payment');
  assert.equal((await x.store.listAudit('home')).filter((e) => e.action === 'local.paid').length, 1, 'recorded once'); assert.ok(!('url' in await x.post(asha, { action: 'pay', id })));
});
test('payment stays shut unless Razorpay, India, the payment check and the service are all ready', async () => {
  const x = await setup(), id = await x.quoted(); await fails(x.post(asha, { action: 'pay', id }, {}), 409, /not open yet/);
  await x.post(owner, { action: 'open', biz: 'press', open: false }); await fails(x.post(asha, { action: 'pay', id }), 409, /not open yet/);
  const on = [{ open: true, checks: Object.fromEntries(CHECKS.map((c) => [c, true])) }] as never, noPay = [{ open: true, checks: { pay: false } }] as never, shut = [{ open: false, checks: { pay: true } }] as never;
  assert.equal(payReady(env, on).ready, true); assert.equal(payReady(env, noPay).ready, false); assert.equal(payReady(env, shut).ready, false); assert.equal(payReady({}, on).ready, false);
  assert.equal(payReady({ ...env, RAZORPAY_KEY_ID: 'rzp_live_abcdefghijkl' }, on).ready, false, 'live keys need PAYMENTS_LIVE=yes');
});
test('only the customer can pay for or look up an order', async () => {
  const x = await setup(), id = await x.quoted();
  for (const action of ['pay', 'pay_check']) { await fails(x.post(ravi, { action, id }), 404, /not found/); await fails(x.post(null, { action, id }), 401, /sign in/i); }
});
test('a payment for another order, another amount or another currency is never recorded', async () => {
  const x = await setup(), id = await x.quoted(); await x.post(asha, { action: 'pay', id }); const l = x.links.get('plink_1')!, good = { ...l, status: 'paid', amount_paid: 30_000 };
  const send = (e: L) => payEvent(async (k) => (k === 'homsaya' ? localBook(x.store, 'home', null) : undefined), { event: 'payment_link.paid', payload: { payment_link: { entity: e } } });
  for (const bad of [{ ...good, amount_paid: 100 }, { ...good, currency: 'USD' }, { ...good, id: 'plink_9' }, { ...good, notes: { kind: 'homsaya', jobId: 'other' } }, { ...good, status: 'created' }]) { assert.match((await send(bad))!, /^ignored|^not paid/); assert.equal((await x.job()).paid, undefined); }
  assert.equal(await send({ ...good, notes: { kind: 'school' } }), null, 'School payments are left to School');
  Object.assign(l, { status: 'paid', amount_paid: 100 }); await fails(x.post(asha, { action: 'pay_check', id }), 409, /does not match/);
});
test('a stopped order that was paid waits for a refund, and a partner never sees the payment', async () => {
  const x = await setup(), id = await x.quoted(); await x.post(asha, { action: 'pay', id }); Object.assign(x.links.get('plink_1')!, { status: 'paid', amount_paid: 30_000 }); await x.post(asha, { action: 'pay_check', id });
  const s = await loadLocal(x.store, 'home'); assert.ok(!('link' in viewLocal(s, asha).jobs![0]));
  await fails(x.post(owner, { action: 'refunded', id, ref: 'rfnd_abcdefgh' }), 400, /Stop the order first/); await x.post(asha, { action: 'stop', id });
  await fails(x.post(asha, { action: 'refunded', id, ref: 'rfnd_abcdefgh' }), 403, /cannot/); await fails(x.post(owner, { action: 'refunded', id, ref: 'yes' }), 400, /refund number/);
  await x.post(owner, { action: 'refunded', id, ref: 'rfnd_abcdefgh' }); assert.equal((await x.job()).refunded, 'rfnd_abcdefgh'); await fails(x.post(owner, { action: 'refunded', id, ref: 'rfnd_abcdefgh' }), 400, /no payment to refund/);
});
const live = { ...env, RAZORPAY_KEY_ID: 'rzp_live_abcdefghijkl', PAYMENTS_LIVE: 'yes' };
test('stopping an order or closing its service shuts the payment page', async () => {
  const x = await setup(), id = await x.quoted(); await x.post(asha, { action: 'pay', id }); await x.post(asha, { action: 'stop', id }); assert.equal(x.links.get('plink_1')!.status, 'cancelled');
  const y = await setup(), id2 = await y.quoted(); await y.post(asha, { action: 'pay', id: id2 }); await y.post(owner, { action: 'open', biz: 'press', open: false }); assert.equal(y.links.get('plink_1')!.status, 'cancelled');
});
test('a payment made just before the order was stopped is recorded, so a refund is due', async () => {
  const x = await setup(), id = await x.quoted(); await x.post(asha, { action: 'pay', id }); Object.assign(x.links.get('plink_1')!, { status: 'paid', amount_paid: 30_000 });
  await x.post(asha, { action: 'stop', id }); assert.equal((await x.job()).paid!.amount, 300);
});
test('a page that expired is replaced, and only then', async () => {
  const x = await setup(), id = await x.quoted(); await x.post(asha, { action: 'pay', id }); const l = x.links.get('plink_1')!; assert.ok(l.expire_by > Date.now() / 1000 + 3600);
  l.status = 'partially_paid'; await fails(x.post(asha, { action: 'pay', id }), 409, /still being checked/); assert.equal(x.links.size, 1);
  l.status = 'expired'; await x.post(asha, { action: 'pay', id }); assert.equal(x.links.size, 2); assert.equal((await x.job()).link!.id, 'plink_2'); assert.ok(x.links.get('plink_2')!.reference_id.length <= 40, 'Razorpay allows 40 characters');
});
test('if saving the page failed, or two taps came at once, the same page is found again', async () => {
  const x = await setup(), id = await x.quoted(), audit = x.store.audit.bind(x.store); let down = true;
  x.store.audit = async (e) => { if (e.action === 'local.pay_link' && down) throw new Error('database down'); return audit(e); };
  await assert.rejects(x.post(asha, { action: 'pay', id }), /database down/); down = false; assert.ok((await x.post(asha, { action: 'pay', id })).url); assert.equal(x.links.size, 1);
  const y = await setup(), id2 = await y.quoted(); await Promise.all([y.post(asha, { action: 'pay', id: id2 }), y.post(asha, { action: 'pay', id: id2 })]); assert.equal(y.links.size, 1);
});
test('a test payment does not count once the live keys are in', async () => {
  const x = await setup(), id = await x.quoted(); await x.post(asha, { action: 'pay', id }); Object.assign(x.links.get('plink_1')!, { status: 'paid', amount_paid: 30_000 }); await x.post(asha, { action: 'pay_check', id });
  assert.ok((await x.post(asha, { action: 'pay', id }, live)).url); assert.equal(x.links.size, 2); Object.assign(x.links.get('plink_2')!, { status: 'paid', amount_paid: 30_000 });
  await x.post(asha, { action: 'pay_check', id }, live); assert.equal((await x.job()).paid!.mode, 'live'); assert.ok(!('url' in await x.post(asha, { action: 'pay', id }, live)));
});
