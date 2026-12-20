import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { RLF_COHORT_1, enroll, loadEnrollments, payState, priceFor, recordSchoolPayment, roster, seatsLeft, voidSchoolPayment, withdraw, type Cohort } from '../core/school.js';
import { confirmSchoolPayment, startSchoolPayment } from '../core/school-pay.js';

const HOME = 'home-org';
const BEFORE = '2027-01-10';
const small: Cohort = { ...RLF_COHORT_1, seats: 2 };
const adult = (name: string, country: 'IN' | 'US' | 'OTHER' = 'US') => ({ name, country, adult: true });

test('cohort 1 runs Feb 1 to Mar 14, two free weeks, payment due at week 3', () => {
  assert.equal(RLF_COHORT_1.starts, '2027-02-01');
  assert.equal(RLF_COHORT_1.weeks.length, 6);
  assert.deepEqual(RLF_COHORT_1.weeks.filter((w) => w.free).map((w) => w.n), [1, 2]);
  assert.equal(RLF_COHORT_1.payBy, RLF_COHORT_1.weeks[2].starts);
  assert.equal(RLF_COHORT_1.seats, 24);
  assert.deepEqual(priceFor(RLF_COHORT_1, 'IN'), { amount: 1499, currency: 'INR' });
  assert.deepEqual(priceFor(RLF_COHORT_1, 'US'), { amount: 49, currency: 'USD' });
});

test('sign-up needs a name, a country and the 18+ box, and one person signs up once', async () => {
  const s = new MemoryStore();
  await assert.rejects(enroll(s, HOME, small, { userId: 'u1', email: 'a@x.com' }, { name: 'A', country: 'US', adult: true }, BEFORE), /name/);
  await assert.rejects(enroll(s, HOME, small, { userId: 'u1', email: 'a@x.com' }, { name: 'Asha', country: 'XX', adult: true }, BEFORE), /where you live/);
  await assert.rejects(enroll(s, HOME, small, { userId: 'u1', email: 'a@x.com' }, { name: 'Asha', country: 'IN', adult: false }, BEFORE), /18 or older/);
  const a = await enroll(s, HOME, small, { userId: 'u1', email: 'a@x.com' }, adult('Asha', 'IN'), BEFORE);
  const again = await enroll(s, HOME, small, { userId: 'u1', email: 'a@x.com' }, adult('Asha again', 'IN'), BEFORE);
  assert.equal(again.id, a.id);
  assert.equal((await loadEnrollments(s, HOME, small)).length, 1);
});

test('seats fill in sign-up order, then the waitlist; a withdrawal moves the first waiting person up', async () => {
  const s = new MemoryStore();
  await enroll(s, HOME, small, { userId: 'u1', email: 'a@x.com' }, adult('Asha'), BEFORE);
  await enroll(s, HOME, small, { userId: 'u2', email: 'b@x.com' }, adult('Ben'), BEFORE);
  const c = await enroll(s, HOME, small, { userId: 'u3', email: 'c@x.com' }, adult('Chen'), BEFORE);
  assert.equal(c.status, 'waitlist');
  assert.equal(seatsLeft(small, await loadEnrollments(s, HOME, small)), 0);
  await withdraw(s, HOME, small, 'u1', 'a@x.com');
  const list = await loadEnrollments(s, HOME, small);
  assert.equal(list.find((e) => e.userId === 'u3')!.status, 'enrolled');
  assert.equal(list.find((e) => e.userId === 'u1')!.status, 'withdrawn');
});

test('payment state: free before week 3, due for a week, then overdue; paid once recorded; waitlist never pays', async () => {
  const s = new MemoryStore();
  const a = await enroll(s, HOME, small, { userId: 'u1', email: 'a@x.com' }, adult('Asha'), BEFORE);
  assert.equal(payState(small, a, '2027-02-10'), 'free');
  assert.equal(payState(small, a, '2027-02-15'), 'due');
  assert.equal(payState(small, a, '2027-02-22'), 'due');
  assert.equal(payState(small, a, '2027-02-23'), 'overdue');
  assert.equal(await recordSchoolPayment(s, HOME, small, a.id, { provider: 'manual', ref: 'UTR123', amount: 49, currency: 'USD', mode: 'live' }, 'admin'), true);
  assert.equal(await recordSchoolPayment(s, HOME, small, a.id, { provider: 'manual', ref: 'UTR123', amount: 49, currency: 'USD', mode: 'live' }, 'admin'), false);
  const paid = (await loadEnrollments(s, HOME, small))[0];
  assert.equal(payState(small, paid, '2027-03-01'), 'paid');
  await assert.rejects(withdraw(s, HOME, small, 'u1', 'a@x.com'), /support@sunilkattikar.com/);
  await voidSchoolPayment(s, HOME, small, a.id, 'recorded on the wrong person', 'admin');
  assert.equal((await loadEnrollments(s, HOME, small))[0].payment, null);
  assert.equal(payState(small, { ...paid, status: 'waitlist', payment: null }, '2027-03-01'), 'none');
});

test('roster counts seats, waitlist and payments', async () => {
  const s = new MemoryStore();
  const a = await enroll(s, HOME, small, { userId: 'u1', email: 'a@x.com' }, adult('Asha'), BEFORE);
  await enroll(s, HOME, small, { userId: 'u2', email: 'b@x.com' }, adult('Ben'), BEFORE);
  await enroll(s, HOME, small, { userId: 'u3', email: 'c@x.com' }, adult('Chen'), BEFORE);
  await recordSchoolPayment(s, HOME, small, a.id, { provider: 'manual', ref: 'X1', amount: 49, currency: 'USD', mode: 'live' }, 'admin');
  const r = roster(small, await loadEnrollments(s, HOME, small), '2027-02-16');
  assert.deepEqual({ taken: r.taken, left: r.left, waitlist: r.waitlist, paid: r.paid }, { taken: 2, left: 0, waitlist: 1, paid: 1 });
});

test('no payment opens without connected keys; live keys stay off without PAYMENTS_LIVE', async () => {
  const s = new MemoryStore();
  const a = await enroll(s, HOME, RLF_COHORT_1, { userId: 'u1', email: 'a@x.com' }, adult('Asha', 'US'), BEFORE);
  await assert.rejects(startSchoolPayment({}, RLF_COHORT_1, a, { back: 'https://sixxab.ai/school' }), /aren't connected/);
  await assert.rejects(startSchoolPayment({ STRIPE_SECRET_KEY: 'sk_live_abc' }, RLF_COHORT_1, a, { back: 'https://sixxab.ai/school' }), /switch them on/);
});

test('Stripe: a one-time $49 checkout tagged to the sign-up, then confirmed and recorded once', async () => {
  const s = new MemoryStore();
  const a = await enroll(s, HOME, RLF_COHORT_1, { userId: 'u1', email: 'a@x.com' }, adult('Asha', 'US'), BEFORE);
  let sent: URLSearchParams | null = null;
  const fake: typeof fetch = async (url, init) => {
    if (String(url).endsWith('/checkout/sessions')) { sent = new URLSearchParams(String(init?.body)); return new Response(JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' })); }
    return new Response(JSON.stringify({ id: 'cs_test_1', status: 'complete', payment_status: 'paid', amount_total: 4900, currency: 'usd', livemode: false, metadata: { kind: 'school', cohortId: RLF_COHORT_1.id, enrollmentId: a.id } }));
  };
  const env = { STRIPE_SECRET_KEY: 'sk_test_abc' };
  const { url } = await startSchoolPayment(env, RLF_COHORT_1, a, { back: 'https://sixxab.ai/school' }, fake);
  assert.match(url, /^https:\/\/checkout\.stripe\.com\//);
  assert.equal(sent!.get('mode'), 'payment');
  assert.equal(sent!.get('line_items[0][price_data][unit_amount]'), '4900');
  assert.equal(sent!.get('metadata[enrollmentId]'), a.id);
  assert.equal(await confirmSchoolPayment(s, env, HOME, RLF_COHORT_1, a, 'stripe', 'cs_test_1', 'a@x.com', fake), true);
  const en = (await loadEnrollments(s, HOME, RLF_COHORT_1))[0];
  assert.deepEqual([en.payment!.amount, en.payment!.currency, en.payment!.mode], [49, 'USD', 'test']);
});

test('Razorpay: a ₹1,499 payment link for India; a link for someone else is refused', async () => {
  const s = new MemoryStore();
  const a = await enroll(s, HOME, RLF_COHORT_1, { userId: 'u1', email: 'a@x.com' }, adult('Asha', 'IN'), BEFORE);
  let body: Record<string, unknown> = {};
  const fake = (notes: Record<string, string>): typeof fetch => async (url, init) => {
    if (String(url).endsWith('/payment_links')) { body = JSON.parse(String(init?.body)); return new Response(JSON.stringify({ id: 'plink_1', short_url: 'https://rzp.io/i/abc' })); }
    return new Response(JSON.stringify({ id: 'plink_1', status: 'paid', amount_paid: 149900, currency: 'INR', notes }));
  };
  const env = { RAZORPAY_KEY_ID: 'rzp_test_abc', RAZORPAY_KEY_SECRET: 'secret' };
  const good = fake({ kind: 'school', cohortId: RLF_COHORT_1.id, enrollmentId: a.id });
  assert.equal((await startSchoolPayment(env, RLF_COHORT_1, a, { back: 'https://sixxab.ai/school' }, good)).url, 'https://rzp.io/i/abc');
  assert.equal(body.amount, 149900);
  assert.equal(body.currency, 'INR');
  await assert.rejects(confirmSchoolPayment(s, env, HOME, RLF_COHORT_1, a, 'razorpay', 'plink_1', 'a@x.com', fake({ kind: 'school', cohortId: RLF_COHORT_1.id, enrollmentId: 'someone-else' })), /another sign-up/);
  assert.equal(await confirmSchoolPayment(s, env, HOME, RLF_COHORT_1, a, 'razorpay', 'plink_1', 'a@x.com', good), true);
  assert.equal((await loadEnrollments(s, HOME, RLF_COHORT_1))[0].payment!.amount, 1499);
});
