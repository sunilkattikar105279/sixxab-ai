// Invoices: the sums are right to the paisa, numbers run in order and never repeat, nothing is edited, and no customer detail is stored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addUp, billsCsv, computeBills, goodGstin, indiaDay, loadBills, missingForPrint, overdueBills, owed, yearOf, type Invoice } from '../core/bills.js';
import { MemoryStore } from '../core/store.js';
import { SupabaseStore } from '../core/supabase-store.js';
import { loadFlow } from '../core/workflow.js';
import { allBills, postFlow, seenFlow } from '../server/routes/flow.js';

const home = 'home', org = 'aaaaaaaa-1';
const fails = (p: Promise<unknown>, status: number, re: RegExp) => assert.rejects(p, (e: { status: number; message: string }) => { assert.equal(e.status, status, e.message); assert.match(e.message, re); return true; });
async function shop(tax: Record<string, unknown> = { status: 'regular', prefix: 'sal', incl: true, days: 7 }) {
  const store = new MemoryStore(), call = (o: string | undefined) => (b: Record<string, unknown>) => postFlow({ store, home, label: o ? 'salma@example.com' : 'owner', org: o, live: true, runtime: async () => { throw new Error('no AI here'); } }, b), me = call(org), sixxab = call(undefined);
  await me({ action: 'join', pack: 'own-workshop', area: 'Wakad' }); await sixxab({ action: 'pilot', orgId: org, on: true });
  await me({ action: 'items', items: [{ name: 'Turned part', price: 118, hsn: '8487', rate: 18 }, { name: 'Tooling', price: null, hsn: '8207', rate: 18 }, { name: 'Fresh milk', price: 50, hsn: '0401', rate: 0 }, { name: 'No code', price: 10 }] }); await me({ action: 'tax', ...tax });
  /** A case taken to the payment step. */
  const sale = async (item = 'i1', qty = 1, more: object = {}) => { const { state } = await me({ action: 'start', item, qty, ...more }), c = state.cases.reduce((a, x) => (x.no > a.no ? x : a)); for (const step of ['enquiry', 'visit', 'quote']) await me({ action: 'approve', id: c.id, step, how: 'self' }); return c.id; };
  const bill = async (id: string, more: object = {}) => (await me({ action: 'invoice', id, ...more })).state.bills!.invoices[0];
  return { store, me, sixxab, sale, bill };
}

test('GST is worked out to the paisa, with and without GST in the price, inside and outside the state', () => {
  const l = (price: number, rate: number, qty = 1) => [{ name: 'x', qty, price, hsn: '', rate }], pick = (x: ReturnType<typeof addUp>) => [x.taxable, x.cgst, x.sgst, x.igst, x.roundOff, x.total];
  assert.deepEqual(pick(addUp(l(118, 18), true, true, false)), [10000, 900, 900, 0, 0, 11800]); assert.deepEqual(pick(addUp(l(100, 18), true, false, true)), [10000, 0, 0, 1800, 0, 11800]);
  assert.deepEqual(pick(addUp(l(100, 18), true, true, false)), [8475, 763, 763, 0, -1, 10000]); assert.deepEqual(pick(addUp(l(99, 5), true, false, false)), [9900, 248, 248, 0, 4, 10400]); assert.deepEqual(pick(addUp(l(100, 18), false, true, false)), [10000, 0, 0, 0, 0, 10000]);
  for (let price = 1; price < 3000; price += 7) for (const rate of [0, 3, 5, 18, 40]) for (const inter of [true, false]) { const x = addUp(l(price, rate, 3), true, true, inter); assert.equal(x.total, price * 300, 'a price with GST in it stays the price'); assert.equal(x.taxable + x.cgst + x.sgst + x.igst + x.roundOff, x.total); assert.ok(Math.abs(x.roundOff) <= 2); }
});
test('the financial year and the day follow India, not the server', () => { assert.equal(indiaDay('2027-03-31T18:29:00Z'), '2027-03-31'); assert.equal(indiaDay('2027-03-31T18:31:00Z'), '2027-04-01'); assert.equal(yearOf('2027-03-31'), '2627'); assert.equal(yearOf('2027-04-01'), '2728'); assert.equal(yearOf('2099-12-31'), '9900'); });
test('invoices are numbered in order, one for each case, and practice ones have their own numbers', async () => {
  const x = await shop(), a = await x.sale(), b = await x.sale('i1', 2), p = await x.sale('i1', 1, { sample: true }), y = yearOf(indiaDay(Date.now()));
  const one = await x.bill(a), two = await x.bill(b), pr = await x.bill(p); assert.deepEqual([one.code, two.code, pr.code], [`SAL/${y}/0001`, `SAL/${y}/0002`, 'PRACTICE-1']); assert.ok(one.code.length <= 16); assert.equal(two.total, 23600); assert.equal(one.kind, 'tax');
  await fails(x.me({ action: 'invoice', id: a }), 409, /already has/);
});
test('twenty taps at once make one invoice and one number, and never a repeat', async () => {
  const x = await shop(), a = await x.sale(), b = await x.sale(); await Promise.allSettled(Array.from({ length: 20 }, (_, n) => x.me({ action: 'invoice', id: n % 2 ? a : b }))); await Promise.allSettled([a, b].map((id) => x.me({ action: 'invoice', id })));
  const all = (await loadBills(x.store, org)).invoices; assert.deepEqual(all.map((i) => i.no).sort(), [1, 2]); assert.deepEqual(new Set(all.map((i) => i.caseId)).size, 2);
});
test('the database refuses a second row with the same id, and other errors are not hidden', async () => {
  const reply = (status: number, body: string) => new SupabaseStore('https://x.supabase.co', 'sb_secret_x', (async () => new Response(body || null, { status })) as typeof fetch), e = { id: 'a', orgId: 'o', at: '', actor: '', action: 'bill.invoice', taskId: null, detail: {} };
  assert.equal(await reply(201, '').auditOnce(e), true); assert.equal(await reply(409, '{"code":"23505","message":"duplicate key value"}').auditOnce(e), false);
  await assert.rejects(reply(409, '{"code":"23503","message":"foreign key"}').auditOnce(e)); await assert.rejects(reply(500, 'down').auditOnce(e));
});
test('an invoice needs an agreed quote, a price, a GST rate and a code', async () => {
  const x = await shop(), { state } = await x.me({ action: 'start', item: 'i1' }); await fails(x.me({ action: 'invoice', id: state.cases[0].id }), 409, /quote first/);
  const t = await x.sale('i2'); await fails(x.me({ action: 'invoice', id: t }), 400, /agreed price of Tooling/); await fails(x.me({ action: 'invoice', id: t, prices: { i2: 0 } }), 400, /agreed price/); assert.equal((await x.bill(t, { prices: { i2: 5000 } })).total, 500000);
  await fails(x.me({ action: 'invoice', id: await x.sale('i4') }), 400, /GST rate of No code/); await fails(x.me({ action: 'items', items: [{ name: 'Part', price: 1, rate: 12 }] }), 400, /GST rate/); await fails(x.me({ action: 'items', items: [{ name: 'Part', price: 1, hsn: '12345' }] }), 400, /4, 6 or 8/);
  const fixed = await x.sale('i1'); assert.equal((await x.bill(fixed, { prices: { i1: 1 } })).total, 11800, 'a listed price cannot be changed on the invoice');
});
test('no GST is charged by a business that may not charge it, and the document is named correctly', async () => {
  const none = await shop({ status: 'none', prefix: 'INV', incl: true, days: 0 }), a = await none.bill(await none.sale()); assert.deepEqual([a.kind, a.cgst + a.sgst + a.igst, a.total, a.lines[0].rate], ['bill', 0, 11800, 0]);
  const comp = await shop({ status: 'composition', prefix: 'INV', incl: true, days: 0 }), id = await comp.sale(); await fails(comp.me({ action: 'invoice', id, inter: true }), 400, /another state/); const c = await comp.bill(id); assert.deepEqual([c.kind, c.composition, c.cgst], ['supply', true, 0]);
  const reg = await shop(); assert.equal((await reg.bill(await reg.sale('i3'))).kind, 'supply', 'only nil-rated items'); assert.equal((await reg.bill(await reg.sale(), { inter: true })).igst, 1800);
});
test('part payments add up, too much is refused, and two at once count once', async () => {
  const x = await shop(), i = await x.bill(await x.sale()), pay = (amount: unknown, method = 'upi') => x.me({ action: 'paid', id: i.id, amount, method });
  for (const bad of [0, -5, 118.005, 'x', 119]) await fails(pay(bad), 400, /./); await fails(pay(10, 'barter'), 400, /how it was paid/); await pay(18.5);
  await Promise.allSettled([pay(99.5), pay(99.5)]); const now = (await loadBills(x.store, org)).invoices[0]; assert.equal(owed(now), 0); assert.equal(now.payments.length, 2); await fails(pay(1), 409, /already paid/);
});
test('the payment step waits for the money or for the owner to say it comes later', async () => {
  const x = await shop(), id = await x.sale(), i = await x.bill(id), go = (proof: string[]) => x.me({ action: 'approve', id, step: 'pay', how: 'self', proof }); await fails(go(['money']), 400, /still has money due/);
  assert.equal((await go(['credit'])).state.cases[0].step, 'deliver'); assert.ok(i.owed > 0);
  const paid = await x.sale(), j = await x.bill(paid); await x.me({ action: 'paid', id: j.id, amount: 118, method: 'cash' }); await fails(x.me({ action: 'approve', id: paid, step: 'pay', how: 'self', proof: ['credit'] }), 400, /has arrived/); await x.me({ action: 'approve', id: paid, step: 'pay', how: 'self', proof: ['money'] });
});
test('a wrong invoice is cancelled by a credit note, never changed, and its number is not used again', async () => {
  const x = await shop(), id = await x.sale(), i = await x.bill(id); await fails(x.me({ action: 'credit', id: i.id, reason: 'Asha called' }), 400, /Pick why/); await x.me({ action: 'credit', id: i.id, reason: 'wrong' }); await fails(x.me({ action: 'credit', id: i.id, reason: 'wrong' }), 409, /already/); await fails(x.me({ action: 'paid', id: i.id, amount: 1, method: 'upi' }), 409, /cancelled/);
  const again = await x.bill(id); assert.equal(again.no, 2); const [old] = (await loadBills(x.store, org)).invoices; assert.match(old.credit!.code, /^CN\/\d{4}\/0001$/); assert.equal(old.total, 11800); assert.equal(owed(old), 0);
});
test('late payments show in the totals and the morning briefing; practice ones do not', async () => {
  const x = await shop({ status: 'none', prefix: 'INV', incl: true, days: 7 }); const i = await x.bill(await x.sale()); await x.bill(await x.sale('i1', 1, { sample: true })); const later = new Date(Date.now() + 9 * 86_400_000);
  assert.deepEqual(await overdueBills(x.store, org), []); const late = await overdueBills(x.store, org, later); assert.equal(late.length, 1); assert.match(late[0], new RegExp(`Overdue: ${i.code}, ₹118`));
});
test('another business and SIXXAB cannot see or touch an invoice, and a paused business cannot bill', async () => {
  const x = await shop(), id = await x.sale(), i = await x.bill(id); await fails(x.sixxab({ action: 'paid', id: i.id, amount: 1, method: 'upi' }), 409, /own workspace/); assert.equal((await x.sixxab({ action: 'switch', scope: 'water', on: true })).state.bills, null);
  const other = (b: Record<string, unknown>) => postFlow({ store: x.store, home, label: 'b', org: 'bbbbbbbb-2', live: true, runtime: async () => { throw new Error(); } }, b); await other({ action: 'join', pack: 'own-shop', area: 'Wakad' }); await x.sixxab({ action: 'pilot', orgId: 'bbbbbbbb-2', on: true }); await fails(other({ action: 'credit', id: i.id, reason: 'wrong' }), 404, /not found/);
  await x.sixxab({ action: 'pilot', orgId: org, on: false }); await fails(x.me({ action: 'paid', id: i.id, amount: 1, method: 'upi' }), 409, /not switched on/);
});
test('before printing, the phone checks what the GST rules ask for', () => {
  assert.ok(goodGstin('27AAPFU0939F1ZV')); assert.ok(!goodGstin('27AAPFU0939F1ZW')); assert.ok(!goodGstin('27aapfu0939f1zv'));
  const s = { name: 'Salma Salon', address: 'Wakad, Pune 411057', gstin: '27AAPFU0939F1ZV' }, none = { name: '', address: '', gstin: '', state: 'Maharashtra (27)' }, i = { kind: 'tax' as const, b2b: false, total: 11800 };
  assert.deepEqual(missingForPrint(i, s, none), []); assert.deepEqual(missingForPrint({ ...i, total: 5_000_000 }, s, none), ['buyer']); assert.deepEqual(missingForPrint({ ...i, b2b: true }, { ...s, gstin: '' }, { ...none, state: '' }), ['sellergstin', 'buyer', 'buyergstin', 'state']); assert.deepEqual(missingForPrint({ ...i, kind: 'bill', total: 9_000_000 }, { ...s, gstin: '' }, none), []);
});
test('the accountant\'s file adds up, leaves practice out and cannot run a formula', async () => {
  const x = await shop(); await x.me({ action: 'items', items: [{ name: '=HYPERLINK("x"), part', price: 118, hsn: '8487', rate: 18 }, { name: '-5 litre can', price: 118, hsn: '8487', rate: 18 }] }); const i = await x.bill(await x.sale()); await x.bill(await x.sale('i1', 1, { sample: true })); await x.me({ action: 'credit', id: i.id, reason: 'returned' });
  const csv = billsCsv((await loadBills(x.store, org)).invoices as Invoice[]), rows = csv.trim().split('\r\n'); assert.equal(rows.length, 3); assert.match(rows[1], /"'=HYPERLINK\(""x""\), part"/); assert.match(rows[1], /100\.00,9\.00,9\.00,0\.00,118\.00/); assert.match(rows[2], /^Credit note,.*,-100,-9,-9,0,-118,/); assert.doesNotMatch(csv, /PRACTICE|NaN/); const j = await x.bill(await x.sale('i2')); await x.me({ action: 'credit', id: j.id, reason: 'returned' }); assert.equal(billsCsv((await loadBills(x.store, org)).invoices).match(/'-5 litre can/g)!.length, 2);
});
test('nothing in the bills names a customer, and a cancelled or paid event for an unknown invoice is ignored', async () => {
  const x = await shop(); await x.bill(await x.sale(), { buyer: 'Asha Patil', name: 'Asha Patil', gstin: '27AAPFU0939F1ZV' }); assert.doesNotMatch(JSON.stringify(x.store.auditLog), /Asha|27AAPFU/);
  assert.equal(computeBills([{ id: 'q', orgId: org, at: '', actor: '', action: 'bill.paid', taskId: null, detail: { id: 'none', amount: 1 } }]).invoices.length, 0); assert.ok((await loadFlow(x.store, org)).cases.length);
});
test('a payment and a cancellation saved at the same moment both stay, whatever the clocks say', async () => {
  const x = await shop(), i = await x.bill(await x.sale()); await Promise.allSettled([x.me({ action: 'paid', id: i.id, amount: 118, method: 'upi' }), x.me({ action: 'credit', id: i.id, reason: 'wrong' })]);
  const log = x.store.auditLog.filter((e) => e.action.startsWith('bill.')); assert.equal(log.filter((e) => e.action === 'bill.paid').length, 1);
  for (const order of [log, [...log].reverse()]) { const [v] = computeBills(order).invoices; assert.equal(v.payments.length, 1, 'the money is not hidden'); assert.ok(v.credit); assert.equal(owed(v), 0); }
});
test('moving items in the price list does not stop an invoice, and two items cannot share a name', async () => {
  const x = await shop(), id = await x.sale(); await x.me({ action: 'items', items: [{ name: 'New first', price: 9 }, { name: 'Turned part', price: 200, hsn: '848790', rate: 5 }] }); const i = await x.bill(id); assert.deepEqual([i.lines[0].price, i.lines[0].hsn, i.lines[0].rate], [118, '848790', 5]);
  await fails(x.me({ action: 'items', items: [{ name: 'Part', price: 1 }, { name: 'part', price: 2 }] }), 400, /same name/);
});
test('the letters before a number are fixed once a year has an invoice', async () => {
  const x = await shop(), set = (prefix: string) => x.me({ action: 'tax', status: 'regular', prefix, incl: false, days: 0 }); await set('ABC'); await x.bill(await x.sale()); await fails(set('XYZ'), 409, /financial year/); await set('ABC');
});
test('a long list keeps every unpaid invoice on the screen and every invoice in the file', async () => {
  const x = await shop(), i = await x.bill(await x.sale()), row = x.store.auditLog.find((e) => e.id === i.id)!; for (let n = 0; n < 260; n++) { x.store.auditLog.push({ ...row, id: `old-${n}` }, { ...row, id: `p-${n}`, action: 'bill.paid', detail: { id: `old-${n}`, amount: 11800, method: 'upi' } }); }
  const { state } = await x.sixxab({ action: 'switch', scope: 'water', on: true }); assert.equal(state.bills, null); const v = (await seenFlow({ store: x.store, home, org })).bills!; assert.ok(v.more); assert.ok(v.invoices.some((k) => k.id === i.id && k.owed > 0)); assert.ok(v.invoices.length <= 201); assert.equal((await allBills({ store: x.store, org })).invoices.length, 261); await assert.rejects(allBills({ store: x.store }));
});

test('an advance gets its own receipt number, counts on the invoice, and can be given back once', async () => {
  const x = await shop(), id = await x.sale('i1', 10), y = yearOf(indiaDay(Date.now())), take = (amount: unknown) => x.me({ action: 'advance', id, amount, method: 'upi' });
  for (const bad of [0, -1, 10.5, 'x', 1181]) await fails(take(bad), 400, /./); await take(500); await fails(take(700), 400, /whole bill/); await take(100);
  const s = await loadBills(x.store, org); assert.deepEqual(s.advances.map((a) => a.code), [`RV/${y}/0001`, `RV/${y}/0002`]); assert.ok(s.advances.every((a) => Math.abs(a.taxable + a.cgst + a.sgst - a.amount) <= 2));
  await fails(x.me({ action: 'approve', id, step: 'pay', how: 'self', proof: ['money'] }), 400, /rest comes later/); await x.me({ action: 'approve', id, step: 'pay', how: 'self', proof: ['part'] });
  const i = await x.bill(id); assert.equal(i.owed, 118000 - 60000); assert.equal(i.payments.length, 2); await fails(x.me({ action: 'refund', id: s.advances[0].id }), 409, /on an invoice/); await fails(take(1), 409, /has an invoice/); await x.me({ action: 'paid', id: i.id, amount: 580, method: 'cash' });
  await x.me({ action: 'credit', id: i.id, reason: 'cancelled' }); await x.me({ action: 'refund', id: s.advances[0].id }); await fails(x.me({ action: 'refund', id: s.advances[0].id }), 409, /already/); const again = await x.bill(id); assert.equal(again.owed, 118000 - 10000, 'the advance still held moves to the new invoice');
  {
    const { invoices, advances } = await allBills({ store: x.store, org }), rows = billsCsv(invoices as Invoice[], advances).trim().split('\r\n').slice(1).map((l) => l.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.map((v) => v.replace(/,$/, ''))), total = (n: number) => Math.round(rows.reduce((k, v) => k + Number(v[n] || 0), 0) * 100);
    const live = (invoices as Invoice[]).filter((k) => !k.credit), cash = live.flatMap((k) => k.payments).reduce((k, p) => k + p.amount, 0); assert.ok(rows.some((v) => v[0] === 'Advance set against invoice'));
    assert.equal(total(12), live.flatMap((k) => k.lines).reduce((k, l) => k + l.taxable, 0), 'tax value is counted once'); assert.equal(total(16), live.reduce((k, v) => k + v.total, 0)); assert.equal(total(17), cash + 58000, 'money is counted once, and the cancelled bill still shows what was paid on it');
  }
  const csv = billsCsv(...(Object.values(await allBills({ store: x.store, org })).slice(1) as [Invoice[], never])); assert.match(csv, /Receipt voucher \(advance\),RV/); assert.match(csv, /Refund voucher,RF\/\d{4}\/0001,.*-500/);
});
test('ten advances at once take ten different numbers or are refused, never the same one', async () => {
  const x = await shop(), id = await x.sale('i1', 100); await Promise.allSettled(Array.from({ length: 10 }, () => x.me({ action: 'advance', id, amount: 10, method: 'upi' }))); const a = (await loadBills(x.store, org)).advances; assert.equal(new Set(a.map((v) => v.no)).size, a.length); assert.ok(a.length >= 1);
});
test('an advance larger than the final bill must be partly returned first', async () => {
  const x = await shop(), id = await x.sale('i2'); await x.me({ action: 'advance', id, amount: 900, method: 'bank' }); await fails(x.me({ action: 'invoice', id, prices: { i2: 500 } }), 409, /more than this bill/); assert.equal((await x.bill(id, { prices: { i2: 900 } })).owed, 90000 * 0);
});
