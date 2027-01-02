// Business OS phase 1, second part: paying for a plan, trial emails, built-in booking links and lead to cash (quotes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { computeAccess, dueTrialMail, getOsPayable, loadAccess, markTrialMail, OS_PLAN_EVENTS, startTrial, trialMail } from '../core/os-plans.js';
import { handleStripeEvent, createStripeCheckout } from '../core/payments.js';
import { addNewContact, loadCrm } from '../core/crm.js';
import { answerQuote, createQuote, findQuote, loadQuotes, markSent } from '../core/os-quotes.js';
import { bookingLink, ensureBookingLink } from '../core/os-links.js';
import { postQuote, showQuote } from '../server/routes/quote.js';
import { osAction, osState, sendTrialMail } from '../server/routes/os.js';

const ORG = 'aaaaaaaa-0000-4000-8000-000000000001', OTHER = 'bbbbbbbb-0000-4000-8000-000000000002', DAY = 86_400_000;
const noAdmin = () => { throw new Error('Admins only'); };

test('the self-serve plans can be bought at checkout, in dollars or rupees', async () => {
  assert.deepEqual(getOsPayable('os-employee'), { id: 'os-employee', name: 'AI Employee', priceUsd: 297, priceInr: 9_999, checkout: true });
  assert.equal(getOsPayable('os-growth'), undefined); assert.equal(getOsPayable('employee'), undefined);
  let form: URLSearchParams | null = null;
  const fake = (async (_u: string, init: RequestInit) => { form = new URLSearchParams(String(init.body)); return new Response(JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/x' })); }) as typeof fetch;
  await createStripeCheckout({ STRIPE_SECRET_KEY: 'sk_test_x' }, { planId: 'os-team', orgId: ORG, successUrl: 'https://sixxab.ai/app', cancelUrl: 'https://sixxab.ai/app' }, fake);
  assert.equal(form!.get('line_items[0][price_data][unit_amount]'), '99700');
  assert.equal(form!.get('line_items[0][price_data][product_data][name]'), 'SIXXAB AI Team');
  assert.equal(form!.get('line_items[0][price_data][recurring][interval]'), 'month');
});

test('a live payment switches the plan on; a test payment never does; cancelling switches it off', async () => {
  const s = new MemoryStore();
  const paid = (mode: boolean, id: string) => ({ type: 'checkout.session.completed', livemode: mode, data: { object: { id, status: 'complete', payment_status: 'paid', client_reference_id: ORG, metadata: { orgId: ORG, plan: 'os-employee' }, subscription: 'sub_1', amount_total: 29_700, currency: 'usd', livemode: mode } } });
  await handleStripeEvent(s, paid(false, 'cs_test_a') as never, [ORG]);
  assert.equal((await loadAccess(s, ORG)).status, 'free', 'test keys never give a free plan');
  await handleStripeEvent(s, paid(true, 'cs_live_b') as never, [ORG]);
  await handleStripeEvent(s, paid(true, 'cs_live_b') as never, [ORG]);
  const a = await loadAccess(s, ORG);
  assert.equal(a.status, 'active'); assert.equal(a.plan.id, 'employee');
  assert.equal(s.auditLog.filter((e) => e.action === 'os.payment').length, 2, 'the same payment counts once');
  assert.equal(s.auditLog.filter((e) => e.action === 'billing.plan').at(-1)!.detail.monthlyFee, 297);
  await handleStripeEvent(s, { type: 'customer.subscription.deleted', data: { object: { id: 'sub_other', metadata: { orgId: ORG, plan: 'os-employee' } } } } as never, [ORG]);
  assert.equal((await loadAccess(s, ORG)).status, 'active', 'another subscription does not cancel this plan');
  await handleStripeEvent(s, { type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', metadata: { orgId: ORG, plan: 'os-employee' } } } } as never, [ORG]);
  assert.equal((await loadAccess(s, ORG)).status, 'free');
});

test('trial emails go out once each: welcome, 4 days left, last day, ended, and stop once they pay', async () => {
  const s = new MemoryStore(), t0 = Date.parse('2027-01-02T06:00:00Z');
  await startTrial(s, ORG, 'employee', 'owner@acme.com', t0);
  const stage = async (t: number) => dueTrialMail(await s.listAuditByActions(ORG, OS_PLAN_EVENTS), t)?.stage ?? null;
  assert.equal(await stage(t0), 'welcome'); await markTrialMail(s, ORG, 'welcome');
  assert.equal(await stage(t0 + 5 * DAY), null);
  assert.equal(await stage(t0 + 10.5 * DAY), 'day10'); await markTrialMail(s, ORG, 'day10');
  assert.equal(await stage(t0 + 11 * DAY), null);
  assert.equal(await stage(t0 + 13.5 * DAY), 'lastday'); await markTrialMail(s, ORG, 'lastday');
  assert.equal(await stage(t0 + 14.5 * DAY), 'ended'); await markTrialMail(s, ORG, 'ended');
  assert.equal(await stage(t0 + 15 * DAY), null);
  assert.equal(await markTrialMail(s, ORG, 'ended'), false);
  const m = trialMail('day10', computeAccess(s.auditLog, t0), 'Acme HVAC', 'https://sixxab.ai/app?tab=os');
  assert.match(m.subject, /4 days left/); assert.match(m.text, /Acme HVAC/); assert.doesNotMatch(m.text, /card number|guarantee/i);
  const phone = new MemoryStore(); await startTrial(phone, ORG, 'team', '+919800000000', t0);
  assert.equal(dueTrialMail(await phone.listAuditByActions(ORG, OS_PLAN_EVENTS), t0), null, 'no email address, no email');
});

test('the trial welcome email is sent by the API once, only when email is set up', async () => {
  const s = new MemoryStore(), sent: string[] = [];
  const mailer = (async (m: { to: string[]; subject: string }) => { sent.push(`${m.to[0]}|${m.subject}`); return { sent: true, detail: '' }; }) as never;
  await startTrial(s, ORG, 'employee', 'owner@acme.com');
  const had = [process.env.RESEND_API_KEY, process.env.MAIL_FROM];
  process.env.RESEND_API_KEY = 're_test_key';
  try {
    assert.equal(await sendTrialMail(s, ORG, 'https://sixxab.ai', Date.now(), mailer), false, 'no real sender address, no email');
    process.env.MAIL_FROM = 'SIXXAB AI <hello@sixxab.ai>';
    const failing = (async () => ({ sent: false, detail: 'down' })) as never;
    assert.equal(await sendTrialMail(s, ORG, 'https://sixxab.ai', Date.now(), failing), false);
    assert.equal(await sendTrialMail(s, ORG, 'https://sixxab.ai', Date.now(), mailer), true, 'a failed email is tried again');
    assert.equal(await sendTrialMail(s, ORG, 'https://sixxab.ai', Date.now(), mailer), false);
  } finally {
    if (had[0] === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = had[0];
    if (had[1] === undefined) delete process.env.MAIL_FROM; else process.env.MAIL_FROM = had[1];
  }
  assert.deepEqual(sent, ['owner@acme.com|Your AI Employee free trial has started']);
});

test('every business gets a booking link: its own, or the built-in booking page', async () => {
  const s = new MemoryStore();
  assert.equal(await bookingLink(s, ORG), null);
  const b = await ensureBookingLink(s, ORG, 'https://sixxab.ai', 'owner@acme.com');
  assert.ok(b.builtIn); assert.match(b.url, /^https:\/\/sixxab\.ai\/q\/[A-Za-z0-9_-]{32}$/);
  assert.deepEqual(await ensureBookingLink(s, ORG, 'https://sixxab.ai', 'x'), b, 'made once');
  const st = await osState(s, ORG, 'https://sixxab.ai');
  assert.equal(st.links.booking, b.url); assert.equal(st.links.bookingBuiltIn, true);
});

test('lead to cash: a quote link is private, accepted once with a typed full name, and moves the deal to won', async () => {
  const s = new MemoryStore();
  const cid = await addNewContact(s, ORG, { name: 'Maria Lopez', company: 'Lopez Home', email: 'maria@x.com', source: 'phone' }, 'owner', 'new');
  const c = (await loadCrm(s, ORG)).contacts[0];
  await assert.rejects(createQuote(s, ORG, c, { items: [] }, 'owner'), /at least one line/);
  await assert.rejects(createQuote(s, ORG, c, { items: [{ name: 'AC', qty: 1, price: 100 }], payUrl: 'javascript:alert(1)' }, 'owner'), /https/);
  const q = await createQuote(s, ORG, c, { title: 'AC replacement', items: [{ name: '3-ton unit', qty: 1, price: 4200 }, { name: 'Install', qty: 2, price: 450.5 }], payUrl: 'https://buy.stripe.com/abc', validDays: 14 }, 'owner');
  assert.equal(q.total, 5101); assert.match(q.token, /^[0-9a-f]{32}$/); assert.equal(q.customer, 'Maria Lopez, Lopez Home');
  assert.equal((await findQuote(s, q.token))?.orgId, ORG);
  assert.equal(await findQuote(s, 'f'.repeat(32)), null);
  await markSent(s, ORG, q.id, 'owner');
  assert.equal((await loadCrm(s, ORG)).contacts[0].stage, 'proposal');
  await assert.rejects(answerQuote(s, q.token, true, 'Maria', '1.1.1.1'), /full name/);
  await assert.rejects(answerQuote(s, q.token, true, 'Maria Lopez', '1.1.1.1', Date.now() + 20 * DAY), /expired/);
  const done = await answerQuote(s, q.token, true, 'Maria Lopez', '1.1.1.1');
  assert.equal(done.status, 'accepted'); assert.equal(done.signedName, 'Maria Lopez');
  await assert.rejects(answerQuote(s, q.token, false, '', '1.1.1.1'), /already accepted/);
  assert.equal((await loadCrm(s, ORG)).contacts.find((x) => x.id === cid)!.stage, 'won');
  const answer = s.auditLog.find((e) => e.action === 'os.quote.answer')!;
  assert.ok(!JSON.stringify(answer.detail).includes('1.1.1.1'), 'the network address is stored only as a hash');
  assert.equal((await loadQuotes(s, OTHER)).length, 0);
});

test('the customer quote page shows the quote, takes the signature, and then shows the pay button', async () => {
  const s = new MemoryStore();
  await addNewContact(s, ORG, { name: 'Lee Chan', source: 'website' }, 'owner', 'new');
  const c = (await loadCrm(s, ORG)).contacts[0];
  const { quote } = await osAction(s, ORG, 'owner', { action: 'quote.create', contactId: c.id, quote: { title: 'Tune-up <b>plan</b>', items: [{ name: 'Tune-up', qty: 2, price: 99 }], payUrl: 'https://buy.stripe.com/t' } }, 'https://sixxab.ai', noAdmin) as { quote: { token: string; url: string } };
  assert.equal(quote.url, `https://sixxab.ai/quote/${quote.token}`);
  const url = `https://sixxab.ai/api/platform?route=quote&t=${quote.token}`;
  const page = await (await showQuote(new Request(url), s)).text();
  assert.match(page, /Tune-up &lt;b&gt;plan&lt;\/b&gt;/); assert.match(page, /\$198\.00/); assert.match(page, /Accept and sign/);
  assert.doesNotMatch(page, /buy\.stripe\.com/, 'no pay button before acceptance');
  const post = (body: Record<string, string>) => postQuote(new Request(url, { method: 'POST', headers: { 'x-forwarded-for': '9.9.9.9' }, body: new URLSearchParams(body).toString() }), s);
  assert.match(await (await post({ answer: 'accept', name: 'Lee Chan' })).text(), /Tick the box/);
  const after = await (await post({ answer: 'accept', name: 'Lee Chan', agree: 'yes' })).text();
  assert.match(after, /Accepted by Lee Chan/); assert.match(after, /href="https:\/\/buy\.stripe\.com\/t"/); assert.doesNotMatch(after, /Accept and sign/);
  assert.equal((await showQuote(new Request('https://sixxab.ai/quote/zzz'), s)).status, 404);
});

test('old or late subscription notices never change the plan, and a second paid plan cannot be bought on top', async () => {
  const s = new MemoryStore();
  const first = (sub: string, plan: string, ref: string) => ({ type: 'checkout.session.completed', livemode: true, data: { object: { id: ref, status: 'complete', payment_status: 'paid', client_reference_id: ORG, metadata: { orgId: ORG, plan }, subscription: sub, amount_total: 99_700, currency: 'usd', livemode: true } } });
  const renewal = (sub: string, plan: string, ref: string) => ({ type: 'invoice.paid', livemode: true, data: { object: { id: ref, billing_reason: 'subscription_cycle', parent: { subscription_details: { metadata: { orgId: ORG, plan }, subscription: sub } }, amount_paid: 29_700, currency: 'usd' } } });
  const cancel = (sub: string, plan: string) => ({ type: 'customer.subscription.deleted', data: { object: { id: sub, metadata: { orgId: ORG, plan } } } });
  await handleStripeEvent(s, first('sub_team', 'os-team', 'cs_live_t') as never, [ORG]);
  await handleStripeEvent(s, renewal('sub_old', 'os-employee', 'in_1') as never, [ORG]);
  assert.equal((await loadAccess(s, ORG)).plan.id, 'team', 'a renewal of another subscription does not downgrade');
  const inv = s.auditLog.filter((e) => e.action === 'invoice.status').at(-1)!;
  assert.equal(inv.detail.status, 'paid', 'the paid month is invoiced as paid');
  await handleStripeEvent(s, cancel('sub_team', 'os-team') as never, [ORG]);
  assert.equal((await loadAccess(s, ORG)).status, 'free');
  await handleStripeEvent(s, first('sub_team', 'os-team', 'cs_live_t2') as never, [ORG]);
  await handleStripeEvent(s, renewal('sub_team', 'os-team', 'in_2') as never, [ORG]);
  assert.equal((await loadAccess(s, ORG)).status, 'free', 'a late notice for a cancelled subscription is ignored');
  await handleStripeEvent(s, first('sub_emp', 'os-employee', 'cs_live_e') as never, [ORG]);
  assert.equal((await loadAccess(s, ORG)).plan.id, 'employee');
  await assert.rejects(osAction(s, ORG, 'me', { action: 'checkout', plan: 'team', provider: 'stripe' }, 'https://sixxab.ai', noAdmin), /already on AI Employee/);
});
