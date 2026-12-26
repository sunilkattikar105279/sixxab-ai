// Bazaar books and approvals (core/bazaar-approvals.ts, migration 0006). Runs in memory, or on Postgres with BAZAAR_TEST_DB=1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, desksFor, view, type Who } from '../core/bazaar-desk.js';
import { BazaarError, type BazaarStore, type Row } from '../core/bazaar-store.js';
import { freshStore, openRegion } from './bazaar-stores.js';

const boss: Who = { email: 'boss@x.com', admin: true }, [shop, other, seller, stranger] = ['shop', 'other', 'seller', 'stranger'].map((n): Who => ({ email: `${n}@x.com`, admin: false }));
interface Work { waiting: Row[]; decided: Row[]; jobs: { record: string; text: string; can: boolean }[]; records: Row[] }
const inDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const see = async (s: BazaarStore, w: Who) => { const v = await view(s, w); return { work: v.work as unknown as Work, needs: v.needs }; };
const STOCK = { kind: 'stock', name: 'Sunflower oil', unit: 'pieces', stock: 18, daily: 9, lead: 2, pack: 12 };
const DUE = { kind: 'due', name: 'Ramesh', amount: 2450, due: inDays(-6) };
const CAMP = { kind: 'camp', name: 'Diwali', product: 'Gift box', offer: '10% off above ₹2,000', terms: 'One per bill.', link: 'Main Road', ends: inDays(10), budget: 6000, cap: 40 };

async function setUp(sample = true) {
  const s = freshStore();
  if (!sample) await openRegion(s);
  for (const [kind, name, who] of [['shop', 'Test Kirana', shop], ['shop', 'Second Shop', other], ['wholesaler', 'Seller One', seller]] as const) await act(s, boss, { action: 'desk_add', kind, name, city: 'Sangli', state: 'Maharashtra', grp: 0, emails: who.email, sample });
  const D = { shop: (await desksFor(s, shop))[0].id, other: (await desksFor(s, other))[0].id, seller: (await desksFor(s, seller))[0].id };
  const save = async (r: Row, who = shop, desk = D.shop) => { await act(s, who, { action: 'record_save', desk, ...r }); return String((await see(s, who)).work.records.find((x) => x.name === r.name)!.id); };
  const prepare = async (r: Row) => { const id = await save(r); await act(s, shop, { action: 'prepare', desk: D.shop, id }); return { id, draft: (await see(s, shop)).work.waiting.find((d) => d.name === r.name)! }; };
  const doit = (action: string, b: Row, who = shop, desk = D.shop) => act(s, who, { action, desk, ...b });
  return { s, D, save, prepare, doit };
}

test('the rules find the work, and a draft waits for a person', async () => {
  const { s, save, doit } = await setUp(), id = await save(STOCK);
  await save({ ...STOCK, name: 'Plenty of salt', stock: 900 }); await save({ ...DUE, name: 'Not late', due: inDays(5) });
  const { jobs } = (await see(s, shop)).work;
  assert.deepEqual(jobs.map((j) => j.record), [id]);
  await doit('prepare', { id });
  const w = (await see(s, shop)).work;
  assert.equal(w.jobs.length, 0); assert.equal(w.waiting.length, 1); assert.equal(w.waiting[0].qty, 156);
  assert.match(String(w.waiting[0].body), /stock lasts 2 days/);
  assert.equal((await see(s, shop)).needs.length, 0, 'nothing is posted before approval');
  await assert.rejects(doit('prepare', { id }), /already waiting/);
  await assert.rejects(doit('prepare', { id: w.records.find((r) => r.name === 'Plenty of salt')!.id }), /does not need ordering/);
  await assert.rejects(doit('prepare', { id: w.records.find((r) => r.name === 'Not late')!.id }), /not late/);
});

test('approving a stock order posts exactly one request, with the person’s changes, and stops asking', async () => {
  const { s, prepare, doit } = await setUp(), { draft } = await prepare(STOCK);
  await doit('approve', { id: draft.id, qty: '120', by_date: inDays(3) });
  const v = await see(s, shop), d = v.work.decided[0];
  assert.deepEqual(v.needs.map((n) => [n.want, n.qty, n.unit, n.stage]), [['Sunflower oil', 120, 'pieces', 'open']]);
  assert.deepEqual([d.status, d.edited, d.decided_by], ['approved', true, shop.email]);
  assert.equal(v.work.records[0].coming, 120); assert.equal(v.work.jobs.length, 0);
  await assert.rejects(doit('approve', { id: draft.id, qty: 120, by_date: inDays(3) }), /already decided/);
  assert.equal((await see(s, shop)).needs.length, 1);
  await doit('cancel', { id: v.needs[0].id });
  assert.equal((await see(s, shop)).work.jobs.length, 1, 'a cancelled order counts as needed again');
});

test('an order counts as on its way through stock counts, until the shop counts the goods in', async () => {
  const { s, D, prepare, doit } = await setUp(), { id, draft } = await prepare(STOCK), stock = async () => (await see(s, shop)).work.records[0], jobs = async () => (await see(s, shop)).work.jobs.length;
  await doit('approve', { id: draft.id, qty: 156, by_date: inDays(3) });
  const need = String((await see(s, shop)).needs[0].id);
  await act(s, seller, { action: 'quote', desk: D.seller, id: need, price: 100, gst: 5, freight: 0, days: 0, waste: 0, deliver_on: inDays(2) });
  await doit('choose', { id: need, quote: ((await see(s, shop)).needs[0].quotes as Row[])[0].id }); await act(s, seller, { action: 'confirm', desk: D.seller, id: need });
  await doit('record_save', { id, ...STOCK, stock: 9 }); // the daily count, before the goods come
  await assert.rejects(doit('record_save', { id, ...STOCK, unit: 'boxes' }), /still open/);
  await doit('received', { id: need });
  assert.deepEqual([(await stock()).coming, (await stock()).arrived, await jobs()], [156, true, 0]);
  await doit('record_save', { id, ...STOCK, stock: 9, daily: 8 });
  assert.equal((await stock()).coming, 156, 'changing daily sales is not a count');
  await doit('record_save', { id, ...STOCK, stock: 165 });
  assert.deepEqual([(await stock()).coming, (await stock()).arrived], [0, false]);
});

test('approving the same draft many times at once posts one request', async () => {
  const { s, prepare, doit } = await setUp(), { draft } = await prepare(STOCK);
  const r = await Promise.allSettled(Array.from({ length: 5 }, () => doit('approve', { id: draft.id, qty: 156, by_date: inDays(3) })));
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal((await see(s, shop)).needs.length, 1);
});

test('a reminder keeps the exact words approved, refuses blanks, and is not raised again for a week', async () => {
  const { s, prepare, doit } = await setUp(), { draft } = await prepare(DUE);
  assert.match(String(draft.body), /Namaste Ramesh, this is Test Kirana\. A friendly reminder: ₹2,450/);
  await assert.rejects(doit('approve', { id: draft.id, final: 'Please pay by [DATE]. Thank you.' }), /Fill in \[DATE\]/);
  await doit('approve', { id: draft.id, final: String(draft.body) });
  const w = (await see(s, shop)).work;
  assert.deepEqual([w.decided[0].final, w.decided[0].edited, w.decided[0].stale], [draft.body, false, false]); assert.equal(w.jobs.length, 0);
  await doit('record_save', { id: w.records[0].id, ...DUE, amount: 450 });
  assert.equal((await see(s, shop)).work.decided[0].stale, true, 'the old amount must not be sent by mistake');
});

test('a campaign needs clean claims, and changing the offer needs a new approval', async () => {
  const { s, prepare, doit } = await setUp(), { id, draft } = await prepare(CAMP);
  assert.equal(draft.budget, 6000); assert.match(String(draft.body), /Reply STOP/);
  await assert.rejects(doit('approve', { id: draft.id, final: `${draft.body}\nLowest price in Sangli` }), /lowest price/i);
  await doit('approve', { id: draft.id, final: String(draft.body) });
  const status = async () => (await see(s, shop)).work.records[0].status;
  assert.equal(await status(), 'approved');
  await doit('record_save', { id, ...CAMP, spent: 900, leads: 3 });
  assert.equal(await status(), 'live', 'spending so far is progress, not a change'); assert.equal((await see(s, shop)).work.jobs[0].can, false);
  await doit('record_save', { id, ...CAMP, budget: 60000 });
  assert.equal(await status(), 'draft', 'a bigger budget was never approved');
});

test('changing a record withdraws its draft, so old figures cannot be approved', async () => {
  const { s, prepare, doit } = await setUp(), { id, draft } = await prepare(STOCK);
  await doit('record_save', { id, ...STOCK, stock: 500 });
  assert.equal((await see(s, shop)).work.waiting.length, 0);
  await assert.rejects(doit('approve', { id: draft.id, qty: 5, by_date: inDays(3) }), /already decided|changed/);
  assert.equal((await see(s, shop)).needs.length, 0);
});

test('a rejection keeps its reason and lets the work be prepared again', async () => {
  const { s, prepare, doit } = await setUp(), { id, draft } = await prepare(DUE);
  await doit('reject', { id: draft.id, reason: 'He paid today' });
  assert.deepEqual((await see(s, shop)).work.decided.map((d) => [d.status, d.reason]), [['rejected', 'He paid today']]);
  await assert.rejects(doit('reject', { id: draft.id }), /already decided/);
  await doit('prepare', { id });
});

test('erasing a record, or closing the desk, removes the customer’s name everywhere', async () => {
  const { s, D, prepare, doit } = await setUp(), { id, draft } = await prepare(DUE);
  await doit('approve', { id: draft.id, final: String(draft.body) });
  await prepare({ ...DUE, name: 'Sunita' });
  await doit('record_erase', { id });
  const all = async () => JSON.stringify([await s.list('records', {}), await s.list('drafts', {}), await s.list('log', {})]);
  assert.doesNotMatch(await all(), /Ramesh/); assert.match(await all(), /Sunita/);
  await act(s, boss, { action: 'desk_close', id: D.shop });
  assert.doesNotMatch(await all(), /Sunita/);
  assert.equal((await s.list('drafts', { status: 'approved' })).length, 1, 'the decision itself stays');
});

test('nobody reaches another desk’s books or drafts', async () => {
  const { s, D, prepare, doit } = await setUp(), { id, draft } = await prepare(DUE);
  for (const w of [other, seller, stranger]) for (const a of ['record_save', 'prepare', 'approve', 'reject', 'record_erase', 'work_samples']) await assert.rejects(doit(a, { id: draft.id, ...DUE }, w), /not open to you/);
  for (const [a, x] of [['approve', draft.id], ['reject', draft.id], ['prepare', id], ['record_erase', id], ['record_save', id]]) await assert.rejects(doit(String(a), { ...DUE, id: x, final: 'Hello there, pay' }, other, D.other), /[Nn]ot found|already decided/);
  assert.doesNotMatch(JSON.stringify([await view(s, other), await view(s, seller)]), /Ramesh/);
  await assert.rejects(doit('record_save', STOCK, seller, D.seller), /Choose a kind/, 'only shops keep a stock list');
  const real = await setUp(false), r = await real.prepare(DUE);
  await assert.rejects(act(real.s, boss, { action: 'approve', desk: real.D.shop, id: r.draft.id, final: String(r.draft.body) }), /not open to you/, 'an admin cannot approve for a real shop');
  assert.doesNotMatch(JSON.stringify(await view(real.s, boss)), /Ramesh/, 'nor read its books');
});

test('bad details are refused, and unknown ones are dropped', async () => {
  const { s, save, doit } = await setUp();
  for (const [b, m] of [[{ ...STOCK, stock: -1 }, /In stock/], [{ ...STOCK, unit: 'lorries' }, /unit/], [{ ...DUE, name: 'Ramesh 98765 43210' }, /Leave out phone/], [{ ...DUE, due: 'soon' }, /pick a date/], [{ ...CAMP, budget: '' }, /budget/], [{ ...CAMP, kind: 'constructor' }, /kind/], [{ ...CAMP, link: '' }, /link/]] as [Row, RegExp][]) await assert.rejects(doit('record_save', b), m);
  await save({ ...DUE, aadhaar: '1234', desk_id: 'x' });
  assert.deepEqual(Object.keys((await see(s, shop)).work.records[0].data as object).sort(), ['amount', 'due']);
});

test('sample work is for empty sample desks, and the desk still works before the new script is run', async () => {
  const { s, D, doit } = await setUp();
  await doit('work_samples', {}); await assert.rejects(doit('work_samples', {}), /already has records/);
  const w = (await see(s, shop)).work; assert.equal(w.records.length, 5); assert.ok(w.jobs.length >= 4);
  const missing = new Proxy(s, { get: (t, k) => (k === 'list' ? async (table: string, ...a: unknown[]) => { if (table === 'records') throw new BazaarError('not set up', 503); return (t.list as (...x: unknown[]) => unknown)(table, ...a); } : Reflect.get(t, k)) });
  const v = await view(missing, shop); assert.equal(v.work, null); assert.equal(v.desk?.id, D.shop);
  const real = await setUp(false); await assert.rejects(real.doit('work_samples', {}), /sample desks only/);
});
