// Business OS phase 2 (Revenue): outcome meter, KPI board, usage wallet, the "Answered or it's free" guarantee and
// pay per booking. Money never moves by itself: credits, top-ups and booking invoices are admin actions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import type { Contact } from '../core/crm.js';
import type { Appointment } from '../core/appointments.js';
import { addNewContact, loadCrm, recordTouch } from '../core/crm.js';
import { ANSWER_MINUTES, applyGuaranteeCredit, charge, computeOutcomes, guaranteeReview, kpiBoard, loadWallet, markOutcomeBilled, outcomeBill, priceOf, replyMinutes, setCap, setOutcomeTerms, topUp } from '../core/os-revenue.js';
import { osAction, osState } from '../server/routes/os.js';

const ORG = 'aaaaaaaa-0000-4000-8000-000000000001';
const noAdmin = () => { throw new Error('Admins only'); };
const admin = () => undefined;
const M = '2026-11';
const lead = (id: string, created: string, touch: string | null, extra: Partial<Contact> = {}): Contact => ({
  id, name: `Lead ${id}`, company: '', title: '', email: '', phone: '', website: '', address: '', niche: '', city: '', size: '', source: 'phone', sourceDetail: '', stage: 'lead',
  value: 0, notes: '', research: '', nextStep: '', checkFirst: '', createdAt: created, updatedAt: touch ?? created, lastTouch: touch,
  history: touch ? [{ at: touch, by: 'Front Desk', kind: 'call', text: 'Called back' }] : [], ...extra,
} as unknown as Contact);
const appt = (id: string, at: string, outcome: Appointment['outcome'] = null): Appointment => ({ id, contactId: id, at, minutes: 30, bookedAt: at, via: 'funnel', keyHash: '', status: 'booked', cancelledAt: null, confirmedAt: null, reminders: [], outcome, outcomeAt: null });

test('the outcome meter counts what really happened, and hours saved shows its one assumption', () => {
  const contacts = [
    lead('a', `${M}-02T10:00:00Z`, `${M}-02T10:03:00Z`),
    lead('b', `${M}-03T10:00:00Z`, `${M}-03T12:30:00Z`),
    lead('c', `${M}-04T10:00:00Z`, null),
    lead('old', '2027-02-10T10:00:00Z', '2027-02-10T10:01:00Z'),
    lead('won', `${M}-01T10:00:00Z`, `${M}-01T10:10:00Z`, { stage: 'won', value: 1200, updatedAt: `${M}-20T10:00:00Z` } as Partial<Contact>),
    lead('out', `${M}-05T10:00:00Z`, null, { source: 'apollo' } as Partial<Contact>),
  ];
  const o = computeOutcomes({ contacts, appts: [appt('a', `${M}-05T15:00:00Z`, 'showed'), appt('b', `${M}-06T15:00:00Z`)], quotes: [], reviews: [], agentTasks: 3, aiCostUsd: 1.234, currency: 'USD' }, M);
  assert.equal(o.leads, 4, 'inbound only, this month only');
  assert.equal(o.answered, 3); assert.equal(o.answeredInTime, 2); assert.equal(o.missed, 2); assert.equal(o.medianReplyMinutes, 10);
  assert.equal(o.booked, 2); assert.equal(o.showed, 1); assert.equal(o.wonValue, 1200); assert.equal(o.aiCostUsd, 1.23);
  assert.equal(o.hoursSaved, Math.round(((3 * 6 + 3 * 20) / 60) * 10) / 10);
  assert.equal(replyMinutes(contacts[0]), 3);
  const k = kpiBoard(o, [{ name: 'Calls answered', target: '95% or more' }, { name: 'New reviews a month', target: '10 or more' }]);
  assert.deepEqual(k.map((x) => [x.name, x.value, x.status]), [['Enquiries answered in an hour', '50%', 'low'], ['Enquiry to booked', '50%', 'good'], ['Show rate', '50%', 'low'], ['Quote to won', '—', 'none'], ['New reviews a month', '0', 'low']]);
});

test('the wallet charges only what the balance and the monthly cap allow, with a partner markup on top', async () => {
  const s = new MemoryStore();
  await assert.rejects(charge(s, ORG, 'sms', 10, 'x', 'Front Desk'), /balance is too low/);
  await assert.rejects(topUp(s, ORG, 0, '', 'admin'), /between/);
  await topUp(s, ORG, 5, 'paid by UPI', 'admin');
  await setCap(s, ORG, 1, 'owner');
  assert.equal(priceOf('sms', 10), 0.2); assert.equal(priceOf('sms', 10, 50), 0.3);
  await charge(s, ORG, 'sms', 40, 'reminders', 'Front Desk');
  await assert.rejects(charge(s, ORG, 'sms', 20, 'more', 'Front Desk'), /monthly cap of \$1/);
  const w = await loadWallet(s, ORG);
  assert.equal(w.balance, 4.2); assert.equal(w.spentThisMonth, 0.8); assert.deepEqual(w.byKind, { sms: 0.8 });
  await setCap(s, ORG, null, 'owner');
  assert.equal((await charge(s, ORG, 'sms', 20, 'more', 'Front Desk')).cap, null);
});

test('the guarantee finds enquiries left over an hour, and an admin credits the month once', async () => {
  const s = new MemoryStore();
  const contacts = [lead('a', `${M}-02T10:00:00Z`, `${M}-02T10:30:00Z`), lead('b', `${M}-03T10:00:00Z`, `${M}-03T11:30:00Z`), lead('c', `${M}-04T10:00:00Z`, null)];
  const r = guaranteeReview(contacts, M, 297, [], Date.parse(`${M}-28T00:00:00Z`));
  assert.equal(ANSWER_MINUTES, 60);
  assert.deepEqual(r.missed.map((x) => [x.id, x.waitedMinutes]), [['b', 90], ['c', null]]);
  assert.equal(r.credit, 297); assert.equal(r.eligible, true);
  const clean = guaranteeReview([contacts[0]], M, 297, []);
  assert.equal(clean.eligible, false); assert.equal(clean.credit, 0);
  await assert.rejects(applyGuaranteeCredit(s, ORG, clean, 'USD', 'admin'), /no guarantee credit/);
  await assert.rejects(applyGuaranteeCredit(s, ORG, { ...r, month: '2999-01' }, 'USD', 'admin'), /after it ends/);
  await applyGuaranteeCredit(s, ORG, r, 'USD', 'admin');
  await assert.rejects(applyGuaranteeCredit(s, ORG, r, 'USD', 'admin'), /already credited/);
});

test('pay per booking counts the month\'s bookings (or kept ones) and is invoiced once by an admin', async () => {
  const s = new MemoryStore();
  await assert.rejects(setOutcomeTerms(s, ORG, { perBooking: 0 }, 'admin'), /fee per booking/);
  const t = await setOutcomeTerms(s, ORG, { perBooking: 40, currency: 'USD' }, 'admin');
  const appts = [appt('a', `${M}-05T15:00:00Z`, 'showed'), appt('b', `${M}-06T15:00:00Z`, 'no-show'), { ...appt('c', `${M}-07T15:00:00Z`), status: 'cancelled' as const }, appt('d', '2027-04-01T15:00:00Z')];
  assert.deepEqual(outcomeBill(t, appts, M), { count: 2, amount: 80 });
  assert.deepEqual(outcomeBill({ ...t, countShowsOnly: true }, appts, M), { count: 1, amount: 40 });
  await assert.rejects(markOutcomeBilled(s, ORG, '2999-01', 2, 80, 'USD', 'admin'), /after it ends/);
  await Promise.allSettled([markOutcomeBilled(s, ORG, M, 2, 80, 'USD', 'admin'), markOutcomeBilled(s, ORG, M, 2, 80, 'USD', 'admin')]);
  assert.equal(s.auditLog.filter((e) => e.action === 'os.outcome.billed').length, 1, 'a double click bills once');
  await assert.rejects(markOutcomeBilled(s, ORG, M, 2, 80, 'USD', 'admin'), /already billed/);
});

test('credits and booking charges go on the next invoice once, and a credit never takes it below zero', async () => {
  const s = new MemoryStore();
  const { setPlan, draftInvoice } = await import('../core/billing.js');
  await setPlan(s, ORG, { name: 'AI Employee', monthlyFee: 297, currency: 'USD' }, 'admin');
  await markOutcomeBilled(s, ORG, M, 3, 120, 'USD', 'admin');
  await applyGuaranteeCredit(s, ORG, { month: M, eligible: true, missed: [{ id: 'x', name: 'x', waitedMinutes: null }], credit: 297, credited: false }, 'USD', 'admin');
  const inv = await draftInvoice(s, ORG, '2026-12', 'admin');
  assert.deepEqual(inv.lines.map((l) => l.amount), [297, 120, -297]);
  assert.equal(inv.total, 120);
  const next = await draftInvoice(s, ORG, '2027-01', 'admin');
  assert.deepEqual(next.lines.map((l) => l.amount), [297], 'nothing is carried twice');
});

test('the Business OS shows the revenue numbers; only admins move money', async () => {
  const s = new MemoryStore(), o = 'https://sixxab.ai';
  const id = await addNewContact(s, ORG, { name: 'Caller', phone: '+12145550100', source: 'phone' }, 'Inbound', 'call');
  await recordTouch(s, ORG, id, 'Called back', 'Front Desk', 'call');
  const st = await osState(s, ORG, o);
  assert.equal(st.revenue.months.length, 2);
  assert.equal(st.revenue.months[0].outcomes.leads, 1); assert.equal(st.revenue.months[0].outcomes.answeredInTime, 1);
  assert.equal(st.revenue.months[0].kpis.length, 5); assert.equal(st.revenue.wallet.balance, 0);
  await osAction(s, ORG, 'owner', { action: 'wallet.cap', cap: 25 }, o, noAdmin);
  for (const action of ['wallet.topup', 'guarantee.apply', 'outcome.terms', 'outcome.billed'])
    await assert.rejects(osAction(s, ORG, 'owner', { action, amount: 10, month: '2026-11', perBooking: 5 }, o, noAdmin), /Admins only/, action);
  await osAction(s, ORG, 'admin@sixxab.ai', { action: 'wallet.topup', orgId: ORG, amount: 20 }, o, admin);
  assert.equal((await osState(s, ORG, o)).revenue.wallet.balance, 20);
  assert.equal((await osState(s, ORG, o)).revenue.wallet.cap, 25);
  assert.equal((await loadCrm(s, ORG)).contacts.length, 1);
});
