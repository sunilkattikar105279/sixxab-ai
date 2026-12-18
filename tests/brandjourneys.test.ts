// SIXXAB Brands persona journeys: the ten dummy users from the test plan, replayed end to end on MemoryStore.
// Each journey goes the way a real founder would: onboarding answers on the brands page, the sign-up link, the saved
// brand start, a test-mode payment through the provider's webhook, milestones, and what the admin console counts.
// Provider calls are mocked, so nothing leaves the test. Nothing here changes prices, plans or payments.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { BRAND_PLANS, getBrandPlan, loadBrandBilling } from '../core/brandplans.js';
import {
  brandMilestones, brandProgressCounts, brandSignupCounts, cleanBrandStart, loadBrandStart, recordBrandMilestone, recordBrandSignup, saveBrandStart,
} from '../core/brandstart.js';
import { createPaypalSubscription, createRazorpaySubscription, createStripeCheckout, handleRazorpayEvent, handleStripeEvent } from '../core/payments.js';
import { loadPlan } from '../core/billing.js';
import { checkGuestChat, GuestLimiter, GUEST_TURNS } from '../core/brandchat.js';
import { brandPageFromSearch, brandPlanFromSearch, brandStartFromSearch } from '../src/lib/brandstart.js';
import { PERSONAS, persona, isDummyEmail, type BrandPersona } from './support/brand-personas.js';

const STRIPE_TEST = { STRIPE_SECRET_KEY: 'sk_test_abc', STRIPE_WEBHOOK_SECRET: 'whsec_test' };
const PAYPAL_TEST = { PAYPAL_CLIENT_ID: 'pp_client', PAYPAL_CLIENT_SECRET: 'pp_secret', PAYPAL_ENV: 'sandbox' };
const RZP_TEST = { RAZORPAY_KEY_ID: 'rzp_test_abc', RAZORPAY_KEY_SECRET: 'rsecret', RAZORPAY_WEBHOOK_SECRET: 'rwhsec' };
const org = (p: BrandPersona) => `org-${p.id}`;
const ORGS = PERSONAS.filter((p) => !p.anonymous).map(org);

/** The sign-up link exactly as content/brands/brands.js builds it (signupHref). */
function signupLink(p: BrandPersona): string {
  const q = new URLSearchParams({ next: 'start', from: 'brands', v: p.page });
  const b = p.brandStart ?? {};
  for (const [k, v] of [['cat', b.category], ['stage', b.stage], ['budget', b.budget], ['mkt', b.markets], ['idea', (b.idea ?? '').slice(0, 300)]] as const) if (v) q.set(k, v);
  if (p.plan !== 'free') q.set('plan', p.plan);
  return `?${q.toString()}`;
}

function fakeFetch(routes: Record<string, (body: string) => { status?: number; json: unknown }>) {
  const calls: { method: string; url: string; body: string }[] = [];
  const f = (async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? init.body : '';
    calls.push({ method, url, body });
    const key = Object.keys(routes).find((k) => { const [m, u] = k.split(' '); return m === method && url.startsWith(u); });
    if (!key) return new Response(JSON.stringify({ message: `no route for ${method} ${url}` }), { status: 500 });
    const r = routes[key](body);
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { f, calls };
}

/** Sign-up: what the login page carries from the link, then what the workspace saves. */
async function signUp(store: MemoryStore, p: BrandPersona) {
  const search = signupLink(p);
  assert.equal(brandPageFromSearch(search), p.page, `${p.id}: the link names the page`);
  assert.equal(brandPlanFromSearch(search), p.plan === 'free' ? null : p.plan, `${p.id}: the link carries the picked plan`);
  const draft = brandStartFromSearch(search);
  const clean = cleanBrandStart(draft);
  if (p.brandStart) {
    assert.deepEqual(clean, p.brandStart, `${p.id}: onboarding answers arrive unchanged`);
    await saveBrandStart(store, org(p), clean!, p.email);
  }
  await recordBrandSignup(store, org(p), p.page, p.email);
}

/** A first test-mode payment through the provider's webhook, as the provider would send it. */
async function firstPayment(store: MemoryStore, p: BrandPersona, sub: string) {
  const plan = getBrandPlan(p.plan)!;
  if (p.provider === 'stripe') {
    const ev = { id: `evt_${p.id}`, type: 'checkout.session.completed', livemode: false, data: { object: { id: `cs_test_${p.id}`, status: 'complete', payment_status: 'paid', client_reference_id: org(p), metadata: { orgId: org(p), plan: plan.id }, subscription: sub, amount_total: plan.priceUsd * 100, currency: 'usd' } } };
    return handleStripeEvent(store, ev, ORGS);
  }
  const ev = { event: 'subscription.charged', payload: { subscription: { entity: { id: sub, paid_count: 1, notes: { orgId: org(p), plan: plan.id } } }, payment: { entity: { id: `pay_${p.id}_1`, amount: plan.priceInr * 100, currency: 'INR' } } } };
  return handleRazorpayEvent(store, RZP_TEST, ev, ORGS);
}

/** Runs every founder's journey in one shared store, the way the platform holds all businesses together. */
async function runAll() {
  const store = new MemoryStore();
  for (const p of PERSONAS) {
    if (p.anonymous || p.admin) continue;
    await signUp(store, p);
    if (p.plan !== 'free') assert.equal(await firstPayment(store, p, `sub_${p.id}`), 'recorded', `${p.id}: first payment recorded`);
    for (const m of p.milestones ?? []) assert.equal(await recordBrandMilestone(store, org(p), m, p.email), true);
  }
  return store;
}

test('personas: ten dummy users, every address a reserved test address, every answer one the page offers', () => {
  assert.equal(PERSONAS.length, 10);
  assert.equal(new Set(PERSONAS.map((p) => p.id)).size, 10);
  for (const p of PERSONAS) {
    if (p.anonymous) { assert.equal(p.email, ''); continue; }
    assert.ok(isDummyEmail(p.email), `${p.id} uses a test address`);
    assert.match(p.name, /Test/, `${p.id} is named as a test user`);
    if (p.plan !== 'free') assert.ok(getBrandPlan(p.plan), `${p.id} is on a real plan id`);
  }
  assert.ok(!isDummyEmail('someone@gmail.com'));
  assert.ok(!isDummyEmail('sixxab-test+x@example.com.evil.io'));
  const langs = new Set(PERSONAS.map((p) => p.lang));
  assert.deepEqual([...langs].sort(), ['en', 'hi', 'mr'], 'all three page languages are covered');
});

test('P1 free honey founder: onboarding answers travel through sign-up and fill the workspace, no plan is set', async () => {
  const store = new MemoryStore();
  const p = persona('p1');
  await signUp(store, p);
  assert.deepEqual(await loadBrandStart(store, org(p)), p.brandStart);
  assert.ok((await store.recall(org(p), 'farm honey jars')).length > 0, 'agents can recall what the founder said');
  const b = await loadBrandBilling(store, org(p));
  assert.equal(b.subscription, null);
  assert.equal(await loadPlan(store, org(p)), null);
});

test('P2 jaggery founder on Store: Razorpay test checkout is ₹100 in rupees, the webhook makes the plan active', async () => {
  const store = new MemoryStore();
  const p = persona('p2');
  await signUp(store, p);
  const { f, calls } = fakeFetch({
    'GET https://api.razorpay.com/v1/plans': () => ({ json: { items: [] } }),
    'POST https://api.razorpay.com/v1/plans': () => ({ json: { id: 'plan_P2' } }),
    'POST https://api.razorpay.com/v1/subscriptions': () => ({ json: { id: 'sub_p2', short_url: 'https://rzp.io/i/p2' } }),
  });
  const s = await createRazorpaySubscription(RZP_TEST, { planId: 'brand-store', orgId: org(p) }, f);
  assert.equal(s.id, 'sub_p2');
  assert.equal(JSON.parse(calls[1].body).item.amount, 10000);
  assert.equal(JSON.parse(calls[2].body).notes.orgId, org(p), 'the subscription is tied to this business');
  assert.equal(await firstPayment(store, p, 'sub_p2'), 'recorded');
  assert.equal(await firstPayment(store, p, 'sub_p2'), 'recorded', 'a repeated webhook is safe');
  const b = await loadBrandBilling(store, org(p));
  assert.equal(b.payments.length, 1, 'counted once');
  assert.deepEqual([b.subscription?.planName, b.subscription?.amount, b.subscription?.currency, b.subscription?.status, b.subscription?.mode], ['Store', 100, 'INR', 'active', 'test']);
  assert.equal(await loadPlan(store, org(p)), null, 'a test payment never sets a paid plan');
});

test('P3 personal care founder on Pro: milestones are marked once each and kept in order', async () => {
  const store = new MemoryStore();
  const p = persona('p3');
  await signUp(store, p);
  await firstPayment(store, p, 'sub_p3');
  for (const m of [...p.milestones!].reverse()) assert.equal(await recordBrandMilestone(store, org(p), m, p.email), true);
  assert.equal(await recordBrandMilestone(store, org(p), 'first-sale', p.email), false);
  assert.deepEqual(await brandMilestones(store, org(p)), p.milestones);
  assert.equal((await loadBrandBilling(store, org(p))).subscription?.amount, 499);
});

test('P4 home care brand on Pro billed yearly: ₹4,788 once a year and all four milestones, ONDC and quick commerce included', async () => {
  const store = new MemoryStore();
  const p = persona('p4');
  await signUp(store, p);
  await firstPayment(store, p, 'sub_p4');
  for (const m of p.milestones!) await recordBrandMilestone(store, org(p), m, p.email);
  assert.deepEqual(await brandMilestones(store, org(p)), ['first-sale', 'repeat-orders', 'ondc', 'quick-commerce']);
  const b = await loadBrandBilling(store, org(p));
  assert.deepEqual([b.subscription?.planName, b.subscription?.tier, b.subscription?.period, b.subscription?.amount], ['Pro', 'pro', 'yearly', 4788]);
});

test('P5 US perfume founder: card and PayPal checkout wait for dollar prices, and nothing is sent to Stripe or PayPal', async () => {
  const store = new MemoryStore();
  const p = persona('p5');
  await signUp(store, p);
  const { f, calls } = fakeFetch({ 'POST https://api.stripe.com/v1/checkout/sessions': () => ({ json: { id: 'cs_test_p5', url: 'https://checkout.stripe.com/c/pay/cs_test_p5' } }) });
  for (const planId of ['brand-store', 'brand-pro-yearly'] as const) {
    await assert.rejects(createStripeCheckout(STRIPE_TEST, { planId, orgId: org(p), successUrl: 'https://sixxab.ai/app', cancelUrl: 'https://sixxab.ai/app' }, f), /paid in rupees for now/);
    await assert.rejects(createPaypalSubscription(PAYPAL_TEST, { planId, orgId: org(p), returnUrl: 'https://sixxab.ai/app', cancelUrl: 'https://sixxab.ai/app' }, f), /paid in rupees for now/);
  }
  assert.equal(calls.length, 0);
  assert.equal((await loadBrandBilling(store, org(p))).subscription, null);
});

test('P6 founder who cancels: the cancel webhook shows the yearly plan as cancelled', async () => {
  const store = new MemoryStore();
  const p = persona('p6');
  await signUp(store, p);
  await firstPayment(store, p, 'sub_p6');
  const sub = { id: 'sub_p6', paid_count: 1, notes: { orgId: org(p), plan: 'brand-store-yearly' } };
  assert.equal(await handleRazorpayEvent(store, RZP_TEST, { event: 'subscription.cancelled', payload: { subscription: { entity: sub } } }, ORGS), 'recorded cancellation');
  assert.equal((await loadBrandBilling(store, org(p))).subscription?.status, 'cancelled');
});

test('P7 failed renewal: the failure notice is ignored without recording a payment, and a later cancel still ends the plan', async () => {
  const store = new MemoryStore();
  const p = persona('p7');
  await signUp(store, p);
  await firstPayment(store, p, 'sub_p7');
  const sub = { id: 'sub_p7', paid_count: 1, notes: { orgId: org(p), plan: 'brand-pro' } };
  for (const event of ['subscription.pending', 'subscription.halted']) {
    assert.match(await handleRazorpayEvent(store, RZP_TEST, { event, payload: { subscription: { entity: sub } } }, ORGS), /^ignored/);
  }
  assert.match(await handleStripeEvent(store, { id: 'e7', type: 'invoice.payment_failed', data: { object: { id: 'in_7' } } }, ORGS), /^ignored/);
  assert.equal((await loadBrandBilling(store, org(p))).payments.length, 1, 'no payment is invented');
  assert.equal(await handleRazorpayEvent(store, RZP_TEST, { event: 'subscription.cancelled', payload: { subscription: { entity: sub } } }, ORGS), 'recorded cancellation');
  assert.equal((await loadBrandBilling(store, org(p))).subscription?.status, 'cancelled');
});

test('P7 failed renewal: a halted subscription should stop showing as active', { todo: 'Razorpay subscription.halted is not handled yet, so the plan still shows as active until it is cancelled' }, async () => {
  const store = new MemoryStore();
  const p = persona('p7');
  await firstPayment(store, p, 'sub_p7');
  await handleRazorpayEvent(store, RZP_TEST, { event: 'subscription.halted', payload: { subscription: { entity: { id: 'sub_p7', paid_count: 1, notes: { orgId: org(p), plan: 'brand-grow' } } } } }, ORGS);
  assert.notEqual((await loadBrandBilling(store, org(p))).subscription?.status, 'active');
});

test('P8 anonymous visitor: three free answers, then sign-up; per-visitor and daily caps hold', () => {
  const turns = (n: number) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: i % 2 ? 'answer' : 'question' }));
  assert.equal(GUEST_TURNS, 3);
  for (const n of [1, 3, 5]) assert.ok(checkGuestChat({ messages: turns(n) }).ok, `question ${(n + 1) / 2} is free`);
  const fourth = checkGuestChat({ messages: turns(7) });
  assert.ok(!fourth.ok && fourth.status === 402, 'the fourth question asks for sign-up');
  for (const lang of ['hi', 'mr', 'en'] as const) {
    const r = checkGuestChat({ messages: turns(1), lang });
    assert.ok(r.ok && r.lang === lang);
  }
  const odd = checkGuestChat({ messages: turns(1), lang: 'fr' });
  assert.ok(odd.ok && odd.lang === 'en', 'unknown languages fall back to English');
  const lim = new GuestLimiter(12, 400);
  const t0 = Date.parse('2026-12-18T10:00:00Z');
  for (let i = 0; i < 12; i++) assert.ok(lim.allow('203.0.113.8', t0));
  assert.equal(lim.allow('203.0.113.8', t0), false, 'thirteenth question in an hour is refused');
  assert.ok(lim.allow('203.0.113.9', t0), 'another visitor still gets answers');
  assert.ok(lim.allow('203.0.113.8', t0 + 3_600_001), 'the hour resets');
  const day = new GuestLimiter(1000, 5);
  for (let i = 0; i < 5; i++) assert.ok(day.allow(`v${i}`, t0));
  assert.equal(day.allow('v-new', t0), false, 'the daily cap protects the model bill');
});

test('P9 second business: sees none of P3\'s answers, payments or milestones, and cannot claim P3\'s checkout', async () => {
  const store = await runAll();
  const p3 = persona('p3');
  const p9 = persona('p9');
  assert.deepEqual(await loadBrandStart(store, org(p9)), p9.brandStart, 'P9 sees only its own answers');
  assert.equal((await store.recall(org(p9), 'Ayurvedic hair oil face packs')).filter((m) => /hair oil/i.test(m.text)).length, 0);
  assert.equal((await loadBrandBilling(store, org(p9))).subscription, null);
  assert.deepEqual(await brandMilestones(store, org(p9)), []);
  const stolen = { id: 'evt_x', type: 'checkout.session.completed', livemode: false, data: { object: { id: 'cs_test_x', status: 'complete', payment_status: 'paid', client_reference_id: org(p9), metadata: { orgId: org(p3), plan: 'brand-pro' }, subscription: 'sub_x', amount_total: 2900, currency: 'usd' } } };
  await assert.rejects(handleStripeEvent(store, stolen, ORGS), /another workspace/);
  assert.equal(await handleStripeEvent(store, { ...stolen, data: { object: { ...stolen.data.object, client_reference_id: 'org-unknown', metadata: { orgId: 'org-unknown', plan: 'brand-pro' } } } }, ORGS), 'ignored: unknown workspace');
  assert.equal((await loadBrandBilling(store, org(p3))).payments.length, 1, "P3's billing is untouched");
});

test('P10 admin: sign-ups per page and brand progress add up across all dummy businesses', async () => {
  const store = await runAll();
  const founders = PERSONAS.filter((p) => !p.anonymous && !p.admin);
  const expect = { start: founders.filter((p) => p.page === 'start').length, full: founders.filter((p) => p.page === 'full').length };
  assert.deepEqual(await brandSignupCounts(store, ORGS), expect);
  assert.deepEqual(expect, { start: 3, full: 5 });
  assert.deepEqual(await brandProgressCounts(store, ORGS), { brands: 8, 'first-sale': 3, 'repeat-orders': 2, ondc: 1, 'quick-commerce': 1 });
  const paying = [];
  for (const p of founders) if ((await loadBrandBilling(store, org(p))).subscription?.status === 'active') paying.push(p.id);
  assert.deepEqual(paying, ['p2', 'p3', 'p4', 'p6', 'p7'], 'five test subscriptions before any cancel');
  const prices = Object.fromEntries(BRAND_PLANS.map((p) => [p.id, [p.priceInr, p.perMonthInr]]));
  assert.deepEqual(prices, { 'brand-store': [100, 100], 'brand-store-yearly': [960, 80], 'brand-pro': [499, 499], 'brand-pro-yearly': [4788, 399] }, 'the owner\'s prices from Dec 18');
});

test('API guards: the brands routes answer plainly without set-up, sign-in or a valid question', async () => {
  const saved = { ...process.env };
  try {
    delete process.env.SUPABASE_URL; delete process.env.SUPABASE_ANON_KEY; delete process.env.ANTHROPIC_API_KEY;
    const plans = await import('../server/routes/brandplans.js');
    const chat = await import('../server/routes/brandchat.js');
    let r = await plans.GET(new Request('http://localhost/api/brandplans'));
    assert.equal(r.status, 503, 'no sign-in set up');
    r = await plans.POST(new Request('http://localhost/api/brandplans', { method: 'POST', body: JSON.stringify({ action: 'checkout', planId: 'brand-store', provider: 'razorpay' }) }));
    assert.equal(r.status, 503, 'checkout needs a signed-in founder');
    const post = (body: unknown, headers: Record<string, string> = {}) => chat.POST(new Request('http://localhost/api/brandchat', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
    r = await post({ messages: [{ role: 'user', text: 'hi' }] });
    assert.equal(r.status, 503, 'chat is off without a model key');
    assert.match(String((await r.json()).error), /not set up/);
    process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
    assert.equal((await post({ messages: [] })).status, 400);
    assert.equal((await post('{not json')).status, 400);
    assert.equal((await post('x'.repeat(13_000))).status, 413);
    const seven = Array.from({ length: 7 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: 'q' }));
    const over = await post({ messages: seven });
    assert.equal(over.status, 402);
    assert.match(String((await over.json()).error), /Sign up free/);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
});
