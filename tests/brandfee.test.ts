// SIXXAB's "Only after success" fee on store sales: nothing until a brand sells ₹1 lakh in an India-time month, then 1%
// of that month's sales. Only orders marked paid, shipped or delivered count. Worked out only; nothing is billed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { recordOrder, setOrderStatus, type BrandOrder } from '../core/brandhub.js';
import { brandFee, istMonth, istMonthStart, monthFee, previousMonth, successFees, SUCCESS_FEE } from '../core/brandfee.js';

const order = (at: string, total: number, status: BrandOrder['status']): BrandOrder => ({ id: at + total, number: 'X', at, items: [], total, customer: 'A', area: '', note: '', status });

test('success fee: months run on India time', () => {
  assert.equal(istMonth('2026-12-31T18:29:00Z'), '2026-12');
  assert.equal(istMonth('2026-12-31T18:31:00Z'), '2027-01');
  assert.equal(istMonthStart('2027-01'), '2026-12-31T18:30:00.000Z');
  assert.equal(previousMonth('2027-01'), '2026-12');
  assert.equal(previousMonth('2026-12'), '2026-11');
});

test('success fee: nothing below ₹1 lakh, then 1% of the whole month, counting only paid, shipped and delivered', () => {
  const m = '2026-12';
  const orders = [
    order('2026-12-02T10:00:00Z', 40_000, 'paid'), order('2026-12-03T10:00:00Z', 30_000, 'shipped'), order('2026-12-04T10:00:00Z', 20_000, 'delivered'),
    order('2026-12-05T10:00:00Z', 50_000, 'new'), order('2026-12-06T10:00:00Z', 50_000, 'confirmed'), order('2026-12-07T10:00:00Z', 50_000, 'cancelled'),
    order('2026-11-30T10:00:00Z', 90_000, 'paid'),
  ];
  assert.deepEqual(monthFee(orders, m), { month: m, sales: 90_000, orders: 3, reached: false, fee: 0, toGo: 10_000 });
  const more = [...orders, order('2026-12-08T10:00:00Z', 10_000, 'paid')];
  assert.deepEqual(monthFee(more, m), { month: m, sales: 100_000, orders: 4, reached: true, fee: 1_000, toGo: 0 });
  assert.equal(monthFee([order('2026-12-08T10:00:00Z', 123_456.78, 'delivered')], m).fee, 1234.57);
  assert.equal(SUCCESS_FEE.thresholdInr, 100_000);
  assert.equal(SUCCESS_FEE.rate, 0.01);
});

test('success fee: the founder sees this month, the admin sees every brand that sold', async () => {
  const store = new MemoryStore();
  const big = await recordOrder(store, 'org-a', { items: [{ id: 'p1', name: 'A2 ghee', qty: 1, price: 150_000 }], total: 150_000, customer: 'Asha', area: '', note: '' });
  await recordOrder(store, 'org-a', { items: [{ id: 'p1', name: 'A2 ghee', qty: 1, price: 5_000 }], total: 5_000, customer: 'Ravi', area: '', note: '' });
  const small = await recordOrder(store, 'org-b', { items: [{ id: 'p2', name: 'Honey', qty: 2, price: 400 }], total: 800, customer: 'Meera', area: '', note: '' });
  let fee = await brandFee(store, 'org-a');
  assert.equal(fee.thisMonth.orders, 0, 'new orders are not sales yet');
  await setOrderStatus(store, 'org-a', big.id, 'paid', 'owner');
  await setOrderStatus(store, 'org-b', small.id, 'delivered', 'owner');
  fee = await brandFee(store, 'org-a');
  assert.equal(fee.thisMonth.sales, 150_000);
  assert.equal(fee.thisMonth.fee, 1_500);
  const all = await successFees(store, ['org-a', 'org-b', 'org-c']);
  assert.deepEqual(all.rows.map((r) => [r.orgId, r.sales, r.fee]), [['org-a', 150_000, 1_500], ['org-b', 800, 0]]);
  assert.equal(all.lastMonth, previousMonth(all.thisMonth));
});
