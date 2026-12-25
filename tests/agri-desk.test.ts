// SIXXAB Agri price desk: the gates the server holds, and how daily prices are read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { PILOT_CHECKS, actAgri, loadAgri, viewAgri, type AgriWho } from '../core/agri-desk.js';
import { AgriFeedError, cropPrices, tidyFeed, type MarketPrice } from '../core/agri-feed.js';

const HOME = 'home', person = (id: string, admin = false): AgriWho => ({ userId: id, label: `${id}@example.com`, admin });
const boss = person('boss', true), asha = person('asha'), ravi = person('ravi');
const checks = Object.fromEntries(PILOT_CHECKS.map((k) => [k, true]));
const GROUP = { name: 'Miraj Growers', town: 'Miraj', district: 'Sangli', state: 'Maharashtra', members: 400, agree: true };
const LOT = { crop: 'onion', qty: 100, grade: '45 mm', ask: 2000, days: 5 };
const prices = async (): Promise<MarketPrice[]> => [{ st: 'Maharashtra', dist: 'Sangli', m: 'Sangli', price: 2000, lo: 1000, hi: 2500, date: '2026-12-25', kinds: [] }];
function setup(lookup = prices) {
  const store = new MemoryStore();
  return { act: (w: AgriWho, action: string, x: object = {}) => actAgri(store, HOME, w, { action, ...x }, lookup), see: async (w: AgriWho | null) => viewAgri(await loadAgri(store, HOME), w) };
}
async function running(lookup = prices) {
  const x = setup(lookup);
  await x.act(boss, 'checks', { state: 'mh', checks }); await x.act(asha, 'group', GROUP);
  await x.act(boss, 'group_review', { id: (await x.see(boss)).groups[0].id, status: 'approved' });
  return x;
}

test('the desk stays shut until the pilot checks are done, and only SIXXAB can do them', async () => {
  const { act, see } = setup();
  await assert.rejects(act(asha, 'group', GROUP), /not open/);
  await assert.rejects(act(asha, 'checks', { state: 'mh', checks }), /cannot do that/);
  await assert.rejects(act(boss, 'constructor'), /cannot do that/);
  for (const k of PILOT_CHECKS) { await act(boss, 'checks', { state: 'mh', checks: { ...checks, [k]: false } }); await assert.rejects(act(asha, 'group', GROUP), /not open/, k); }
  await act(boss, 'checks', { state: 'mh', checks }); await act(asha, 'group', GROUP);
  assert.deepEqual((await see(null)).open, ['Maharashtra']);
});

test('a state whose law we have not read can never open', async () => {
  const { act, see } = setup();
  await assert.rejects(act(boss, 'checks', { state: 'xx', checks }), /not read/);
  assert.deepEqual((await see(null)).open, []);
});

test('only an approved group sees prices or saves a lot, and closing the state stops it again', async () => {
  const { act, see } = setup();
  await act(boss, 'checks', { state: 'mh', checks }); await act(asha, 'group', GROUP);
  assert.equal((await see(asha)).prices, false); await assert.rejects(act(asha, 'lot', LOT), /not been approved/);
  await act(boss, 'group_review', { id: (await see(boss)).groups[0].id, status: 'approved' });
  assert.equal((await see(asha)).prices, true); await act(asha, 'lot', LOT);
  await act(boss, 'checks', { state: 'mh', checks: { ...checks, privacy: false } });
  assert.equal((await see(asha)).prices, false); await assert.rejects(act(asha, 'lot', LOT), /not open/);
});

test('a group sees its own records only, and a visitor sees none', async () => {
  const { act, see } = await running(); await act(asha, 'lot', LOT);
  const other = await see(ravi), guest = await see(null);
  assert.deepEqual([other.lots.length, other.groups.length, other.group, other.sales.length], [0, 0, null, 0]);
  assert.deepEqual([guest.lots.length, guest.groups.length, guest.group], [0, 0, null]);
  const id = (await see(asha)).lots[0].id;
  await assert.rejects(act(ravi, 'withdraw', { id }), /not found/);
});

test('a sale is compared with the price the server read, not one the browser sends', async () => {
  const { act, see } = await running(); await act(asha, 'lot', LOT);
  const id = (await see(asha)).lots[0].id;
  await act(asha, 'sale', { id, state: 'Maharashtra', district: 'Sangli', market: 'Sangli', got: 1800, shown: 1 });
  const v = await see(asha);
  assert.deepEqual([v.sales[0].shown, v.sales[0].got, v.lots[0].status], [2000, 1800, 'sold']);
  assert.deepEqual((await see(boss)).result, { sales: 1, compared: 1, gap: 10 });
  await assert.rejects(act(asha, 'sale', { id, state: 'Maharashtra', district: 'Sangli', market: 'Sangli', got: 1 }), /already/);
});

test('a sale is still saved when the price source is down or the market is unknown', async () => {
  const { act, see } = await running(async () => { throw new AgriFeedError('down'); });
  await act(asha, 'lot', LOT); const id = (await see(asha)).lots[0].id;
  await act(asha, 'sale', { id, state: 'Maharashtra', district: 'Sangli', market: 'Sangli', got: 1800 });
  assert.equal((await see(asha)).sales[0].shown, null); assert.deepEqual((await see(boss)).result, { sales: 1, compared: 0, gap: null });
});

test('phone numbers, emails and bad numbers are refused', async () => {
  const { act } = await running();
  await assert.rejects(act(ravi, 'group', { ...GROUP, name: 'Ravi 98765 43210' }), /phone number/);
  await assert.rejects(act(ravi, 'group', { ...GROUP, agree: false }), /agree/);
  await assert.rejects(act(asha, 'lot', { ...LOT, grade: 'call a@b.com' }), /phone number/);
  for (const bad of [{ qty: 0 }, { qty: 'x' }, { ask: -1 }, { crop: '../secret' }, { crop: '' }]) await assert.rejects(act(asha, 'lot', { ...LOT, ...bad }));
});

const row = (m: string, date: string, lo: number, hi: number, modal: number) => ['Maharashtra', 'Sangli', `${m} APMC`, 'Onion', 'Local', 'FAQ', date, lo, hi, modal, null, null];
test('the feed keeps one price a market from its newest day and drops impossible rows', () => {
  const out = tidyFeed({ generated: '2026-12-25T08:15:24+00:00', rows: [row('A', '2026-12-24', 1, 9000, 1500), row('A', '2026-12-25', 1000, 3000, 2000), row('A', '2026-12-25', 1000, 3000, 2200), row('B', '2026-12-25', 3000, 1000, 2000), row('C', '2026-12-25', 1, 99999, 90000), row('D', '2026-12-25', 1800, 2200, 2000), ['junk'], null] });
  assert.deepEqual(out.map((x) => [x.m, x.price]), [['A', 2100], ['D', 2000]]);
  assert.throws(() => tidyFeed({ rows: 'no' }), AgriFeedError);
});

test('the feed only reads a known file name, once, and keeps the last good answer when the source fails', async () => {
  let calls = 0, ok = true; const urls: string[] = [], cache = new Map();
  const get = async (u: string) => { calls += 1; urls.push(u); if (!ok) throw new Error('offline'); return new Response(JSON.stringify({ generated: 'g', rows: [row('A', '2026-12-25', 1000, 3000, 2000)] })); };
  await assert.rejects(cropPrices('../../x', get, 0, cache), AgriFeedError); assert.equal(calls, 0);
  await cropPrices('onion', get, 0, cache); await cropPrices('onion', get, 60_000, cache); assert.equal(calls, 1); assert.match(urls[0], /^https:\/\/raw\.githubusercontent\.com\/.+\/onion\.json$/);
  ok = false; assert.equal((await cropPrices('onion', get, 7_200_000, cache)).prices.length, 1);
  await assert.rejects(cropPrices('onion', get, 200_000_000, cache), AgriFeedError);
});

test('the log that cannot be erased never holds a group’s sign-in email', async () => {
  const s = new MemoryStore(), agree = { name: 'Miraj Growers', town: 'Miraj', district: 'Sangli', state: 'Maharashtra', members: 40, agree: true };
  const boss = person('boss', true), ravi = person('ravi-1234-5678'), no = async () => [];
  await actAgri(s, HOME, boss, { action: 'checks', state: 'mh', checks: { law: true, privacy: true, grievance: true, data: true } }, no);
  await actAgri(s, HOME, ravi, { action: 'group', ...agree }, no);
  const own = (await s.listAuditByActions(HOME, ['agri.group']));
  assert.equal(own.length, 1);
  assert.doesNotMatch(JSON.stringify(own), /@/);
  const d = await loadAgri(s, HOME);
  assert.equal(viewAgri(d, ravi).group?.code, 'RAVI1234');
  assert.equal(viewAgri(d, boss).groups[0].code, 'RAVI1234');
});
