// SIXXAB Brands plans: the catalog at the owner's final prices, checkout through Stripe and Razorpay (fetch mocked, so
// nothing leaves the test), webhooks recording brand payments apart from marketing ones, and the plan picked on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { BRAND_PLANS, BRAND_TIER_FEATURES, computeBrandBilling, getBrandPlan, loadBrandBilling, recordBrandPayment, tierOfPlanId } from '../core/brandplans.js';
import { loadMarketing } from '../core/marketing.js';
import { createRazorpaySubscription, createStripeCheckout, handleRazorpayEvent, handleStripeEvent, PAYPAL_BRANDS_PRODUCT_ID, RAZORPAY_YEARLY_COUNT } from '../core/payments.js';
import { loadPlan } from '../core/billing.js';
import { brandPlanFromSearch } from '../src/lib/brandstart.js';

const ORG = 'org-brand';
const STRIPE_TEST = { STRIPE_SECRET_KEY: 'sk_test_abc', STRIPE_WEBHOOK_SECRET: 'whsec_test' };
const RZP_TEST = { RAZORPAY_KEY_ID: 'rzp_test_abc', RAZORPAY_KEY_SECRET: 'rsecret', RAZORPAY_WEBHOOK_SECRET: 'rwhsec' };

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

test('brand plans: Free, Store and Pro at the owner\'s prices, monthly or yearly, with no dollar prices yet', () => {
  assert.deepEqual(BRAND_PLANS.map((p) => [p.id, p.tier, p.period, p.priceInr, p.perMonthInr, p.priceUsd]), [
    ['brand-store', 'store', 'monthly', 100, 100, 0], ['brand-store-yearly', 'store', 'yearly', 960, 80, 0],
    ['brand-pro', 'pro', 'monthly', 499, 499, 0], ['brand-pro-yearly', 'pro', 'yearly', 4788, 399, 0],
  ]);
  assert.equal(getBrandPlan('starter'), undefined);
  assert.equal(getBrandPlan('brand-start'), undefined, 'Start, Grow and Scale are no longer sold');
  assert.equal(tierOfPlanId('brand-grow'), 'pro', 'a retired plan still maps to a tier');
  assert.equal(tierOfPlanId('brand-store-yearly'), 'store');
  assert.equal(tierOfPlanId('agency'), null);
  assert.ok(PAYPAL_BRANDS_PRODUCT_ID);
  assert.deepEqual(BRAND_TIER_FEATURES.pro.includes.filter((f) => /products/.test(f)), ['Up to 200 products in your catalog']);
});

test('brand plans: card and PayPal checkout wait for dollar prices; Stripe is off without keys', async () => {
  const { f, calls } = fakeFetch({ 'POST https://api.stripe.com/v1/checkout/sessions': () => ({ json: { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' } }) });
  await assert.rejects(createStripeCheckout({}, { planId: 'brand-store', orgId: ORG, successUrl: 'https://x/app', cancelUrl: 'https://x/app' }, f), /aren't connected/);
  await assert.rejects(createStripeCheckout(STRIPE_TEST, { planId: 'brand-pro', orgId: ORG, successUrl: 'https://x/app', cancelUrl: 'https://x/app' }, f), /paid in rupees for now/);
  await assert.rejects(createStripeCheckout(STRIPE_TEST, { planId: 'brand-grow' as never, orgId: ORG, successUrl: 'https://x/app', cancelUrl: 'https://x/app' }, f), /Pick a plan/);
  assert.equal(calls.length, 0, 'nothing was sent to Stripe');
});

test('brand plans: Razorpay subscription in INR at ₹100 a month, and ₹960 once a year for 10 years', async () => {
  const { f, calls } = fakeFetch({
    'GET https://api.razorpay.com/v1/plans': () => ({ json: { items: [] } }),
    'POST https://api.razorpay.com/v1/plans': () => ({ json: { id: 'plan_B1' } }),
    'POST https://api.razorpay.com/v1/subscriptions': () => ({ json: { id: 'sub_B1', short_url: 'https://rzp.io/i/abc' } }),
  });
  const s = await createRazorpaySubscription(RZP_TEST, { planId: 'brand-store', orgId: ORG }, f);
  assert.equal(s.url, 'https://rzp.io/i/abc');
  const plan = JSON.parse(calls[1].body);
  assert.equal(plan.item.amount, 10000);
  assert.equal(plan.item.currency, 'INR');
  assert.equal(plan.period, 'monthly');
  assert.equal(plan.item.name, 'SIXXAB Brands Store');
  assert.equal(JSON.parse(calls[2].body).notes.plan, 'brand-store');
  assert.equal(JSON.parse(calls[2].body).total_count, 120);

  const y = fakeFetch({
    'GET https://api.razorpay.com/v1/plans': () => ({ json: { items: [] } }),
    'POST https://api.razorpay.com/v1/plans': () => ({ json: { id: 'plan_Y1' } }),
    'POST https://api.razorpay.com/v1/subscriptions': () => ({ json: { id: 'sub_Y1', short_url: 'https://rzp.io/i/y' } }),
  });
  await createRazorpaySubscription(RZP_TEST, { planId: 'brand-pro-yearly', orgId: ORG }, y.f);
  const yplan = JSON.parse(y.calls[1].body);
  assert.equal(yplan.period, 'yearly');
  assert.equal(yplan.item.amount, 478800);
  assert.equal(yplan.item.name, 'SIXXAB Brands Pro (yearly)');
  assert.equal(JSON.parse(y.calls[2].body).total_count, RAZORPAY_YEARLY_COUNT);
});

test('brand plans: webhooks record brand payments apart from marketing, with renewals and cancellations', async () => {
  const store = new MemoryStore();
  const orgs = [ORG];
  const meta = { orgId: ORG, plan: 'brand-pro' };
  const completed = { id: 'evt', type: 'checkout.session.completed', livemode: false, data: { object: { id: 'cs_test_9', status: 'complete', payment_status: 'paid', client_reference_id: ORG, metadata: meta, subscription: 'sub_9', amount_total: 9900, currency: 'usd' } } };
  assert.equal(await handleStripeEvent(store, completed, orgs), 'recorded');
  assert.equal(await handleStripeEvent(store, completed, orgs), 'recorded');
  assert.equal(await handleStripeEvent(store, { id: 'e', type: 'invoice.paid', data: { object: { id: 'in_1', billing_reason: 'subscription_cycle', amount_paid: 9900, currency: 'usd', parent: { subscription_details: { metadata: meta, subscription: 'sub_9' } } } } }, orgs), 'recorded renewal');
  let b = await loadBrandBilling(store, ORG);
  assert.equal(b.payments.length, 2);
  assert.equal(b.subscription?.planName, 'Pro');
  assert.equal(b.subscription?.tier, 'pro');
  assert.equal(b.subscription?.status, 'active');
  assert.equal(b.subscription?.mode, 'test');
  assert.equal((await loadMarketing(store, ORG, null)).payments.length, 0, 'marketing sees no brand payments');
  assert.equal(await loadPlan(store, ORG), null, 'test payments set no plan');
  assert.equal(await handleStripeEvent(store, { id: 'e', type: 'customer.subscription.deleted', data: { object: { id: 'sub_9', metadata: meta } } }, orgs), 'recorded cancellation');
  b = await loadBrandBilling(store, ORG);
  assert.equal(b.subscription?.status, 'cancelled');

  const rzpSub = { id: 'sub_R1', paid_count: 1, notes: { orgId: ORG, plan: 'brand-store-yearly' } };
  assert.equal(await handleRazorpayEvent(store, RZP_TEST, { event: 'subscription.charged', payload: { subscription: { entity: rzpSub }, payment: { entity: { id: 'pay_1', amount: 96000, currency: 'INR' } } } }, orgs), 'recorded');
  b = await loadBrandBilling(store, ORG);
  assert.equal(b.subscription?.planName, 'Store');
  assert.equal(b.subscription?.period, 'yearly');
  assert.equal(b.subscription?.amount, 960);
  assert.equal(b.subscription?.currency, 'INR');
});

test('brand plans: a live payment sets the plan; an open Razorpay page shows as pending for three days', async () => {
  const store = new MemoryStore();
  await recordBrandPayment(store, ORG, { provider: 'razorpay', ref: 'sub_L', subscriptionId: 'sub_L', planId: 'brand-pro-yearly', amount: 4788, currency: 'INR', mode: 'live', kind: 'first', payer: '' }, 'razorpay');
  assert.deepEqual(await loadPlan(store, ORG), { name: 'Brands Pro', monthlyFee: 399, currency: 'INR' });
  const now = Date.parse('2026-12-05T12:00:00Z');
  const open = [{ action: 'brands.checkout', at: '2026-12-04T12:00:00Z', detail: { provider: 'razorpay', ref: 'sub_P', planId: 'brand-store' } }];
  assert.equal(computeBrandBilling(open, now).pendingRazorpay?.ref, 'sub_P');
  assert.equal(computeBrandBilling(open, now + 5 * 86_400_000).pendingRazorpay, null);
});

test('brand plans: the plan picked on the brands page travels through sign-up', () => {
  assert.equal(brandPlanFromSearch('?next=start&from=brands&plan=brand-pro-yearly'), 'brand-pro-yearly');
  assert.equal(brandPlanFromSearch('?next=start&from=brands&plan=brand-grow'), null, 'retired plans are not picked');
  assert.equal(brandPlanFromSearch('?next=start&plan=brand-store'), null);
  assert.equal(brandPlanFromSearch('?from=brands&plan=agency'), null);
});

test('brands page test: sign-up links carry the page, and each business is counted once per page', async () => {
  const { brandPageFromSearch } = await import('../src/lib/brandstart.js');
  const { brandSignupCounts, isBrandPage, recordBrandSignup } = await import('../core/brandstart.js');
  assert.equal(brandPageFromSearch('?next=start&from=brands&v=start'), 'start');
  assert.equal(brandPageFromSearch('?next=start&from=brands&v=full'), 'full');
  assert.equal(brandPageFromSearch('?next=start&v=start'), null);
  assert.equal(brandPageFromSearch('?from=brands&v=other'), null);
  assert.equal(isBrandPage('start'), true);
  assert.equal(isBrandPage('x'), false);
  const store = new MemoryStore();
  assert.equal(await recordBrandSignup(store, 'o1', 'start', 'a'), true);
  assert.equal(await recordBrandSignup(store, 'o1', 'full', 'a'), false, 'counted once');
  await recordBrandSignup(store, 'o2', 'full', 'b');
  await recordBrandSignup(store, 'o3', 'start', 'c');
  assert.deepEqual(await brandSignupCounts(store, ['o1', 'o2', 'o3', 'o4']), { start: 2, full: 1 });
});

test('brand progress: the owner marks each milestone once, agents can recall it, and admin counts brands that sell', async () => {
  const { brandMilestones, brandProgressCounts, isBrandMilestone, recordBrandMilestone, recordBrandSignup } = await import('../core/brandstart.js');
  assert.equal(isBrandMilestone('first-sale'), true);
  assert.equal(isBrandMilestone('signup'), false);
  const store = new MemoryStore();
  await recordBrandSignup(store, 'o1', 'start', 'a');
  await recordBrandSignup(store, 'o2', 'full', 'b');
  assert.equal(await recordBrandMilestone(store, 'o1', 'repeat-orders', 'a'), true);
  assert.equal(await recordBrandMilestone(store, 'o1', 'first-sale', 'a'), true);
  assert.equal(await recordBrandMilestone(store, 'o1', 'first-sale', 'a'), false, 'marked once');
  assert.deepEqual(await brandMilestones(store, 'o1'), ['first-sale', 'repeat-orders'], 'in the fixed order');
  assert.ok((await store.recall('o1', 'brand progress first sale')).some((m) => /Brand progress, marked by the owner on \d{4}-\d{2}-\d{2}: First sale/.test(m.text)));
  assert.deepEqual(await brandProgressCounts(store, ['o1', 'o2', 'o3']), { brands: 2, 'first-sale': 1, 'repeat-orders': 1, ondc: 0, 'quick-commerce': 0 });
});
