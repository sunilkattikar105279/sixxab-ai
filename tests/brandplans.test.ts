// SIXXAB Brands plans: the catalog at the owner's final prices, checkout through Stripe and Razorpay (fetch mocked, so
// nothing leaves the test), webhooks recording brand payments apart from marketing ones, and the plan picked on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { BRAND_PLANS, computeBrandBilling, getBrandPlan, loadBrandBilling, recordBrandPayment } from '../core/brandplans.js';
import { loadMarketing } from '../core/marketing.js';
import { createRazorpaySubscription, createStripeCheckout, handleRazorpayEvent, handleStripeEvent, PAYPAL_BRANDS_PRODUCT_ID } from '../core/payments.js';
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

test('brand plans: the final prices, in rupees and dollars', () => {
  assert.deepEqual(BRAND_PLANS.map((p) => [p.id, p.priceInr, p.priceUsd]), [['brand-start', 499, 9], ['brand-grow', 1999, 29], ['brand-scale', 7999, 99]]);
  assert.equal(getBrandPlan('starter'), undefined);
  assert.ok(PAYPAL_BRANDS_PRODUCT_ID);
});

test('brand plans: Stripe checkout names the Brands plan and is off without keys', async () => {
  const { f, calls } = fakeFetch({ 'POST https://api.stripe.com/v1/checkout/sessions': () => ({ json: { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' } }) });
  await assert.rejects(createStripeCheckout({}, { planId: 'brand-start', orgId: ORG, successUrl: 'https://x/app', cancelUrl: 'https://x/app' }, f), /aren't connected/);
  await assert.rejects(createStripeCheckout({ STRIPE_SECRET_KEY: 'sk_live_x' }, { planId: 'brand-start', orgId: ORG, successUrl: 'https://x/app', cancelUrl: 'https://x/app' }, f), /live charges stay off/);
  const s = await createStripeCheckout(STRIPE_TEST, { planId: 'brand-grow', orgId: ORG, successUrl: 'https://x/app', cancelUrl: 'https://x/app' }, f);
  assert.equal(s.id, 'cs_test_1');
  const form = new URLSearchParams(calls[0].body);
  assert.equal(form.get('line_items[0][price_data][unit_amount]'), '2900');
  assert.equal(form.get('line_items[0][price_data][product_data][name]'), 'SIXXAB Brands Grow');
  assert.equal(form.get('metadata[plan]'), 'brand-grow');
});

test('brand plans: Razorpay subscription in INR at ₹499', async () => {
  const { f, calls } = fakeFetch({
    'GET https://api.razorpay.com/v1/plans': () => ({ json: { items: [] } }),
    'POST https://api.razorpay.com/v1/plans': () => ({ json: { id: 'plan_B1' } }),
    'POST https://api.razorpay.com/v1/subscriptions': () => ({ json: { id: 'sub_B1', short_url: 'https://rzp.io/i/abc' } }),
  });
  const s = await createRazorpaySubscription(RZP_TEST, { planId: 'brand-start', orgId: ORG }, f);
  assert.equal(s.url, 'https://rzp.io/i/abc');
  const plan = JSON.parse(calls[1].body);
  assert.equal(plan.item.amount, 49900);
  assert.equal(plan.item.currency, 'INR');
  assert.equal(plan.item.name, 'SIXXAB Brands Start');
  assert.equal(JSON.parse(calls[2].body).notes.plan, 'brand-start');
});

test('brand plans: webhooks record brand payments apart from marketing, with renewals and cancellations', async () => {
  const store = new MemoryStore();
  const orgs = [ORG];
  const meta = { orgId: ORG, plan: 'brand-scale' };
  const completed = { id: 'evt', type: 'checkout.session.completed', livemode: false, data: { object: { id: 'cs_test_9', status: 'complete', payment_status: 'paid', client_reference_id: ORG, metadata: meta, subscription: 'sub_9', amount_total: 9900, currency: 'usd' } } };
  assert.equal(await handleStripeEvent(store, completed, orgs), 'recorded');
  assert.equal(await handleStripeEvent(store, completed, orgs), 'recorded');
  assert.equal(await handleStripeEvent(store, { id: 'e', type: 'invoice.paid', data: { object: { id: 'in_1', billing_reason: 'subscription_cycle', amount_paid: 9900, currency: 'usd', parent: { subscription_details: { metadata: meta, subscription: 'sub_9' } } } } }, orgs), 'recorded renewal');
  let b = await loadBrandBilling(store, ORG);
  assert.equal(b.payments.length, 2);
  assert.equal(b.subscription?.planName, 'Scale');
  assert.equal(b.subscription?.status, 'active');
  assert.equal(b.subscription?.mode, 'test');
  assert.equal((await loadMarketing(store, ORG, null)).payments.length, 0, 'marketing sees no brand payments');
  assert.equal(await loadPlan(store, ORG), null, 'test payments set no plan');
  assert.equal(await handleStripeEvent(store, { id: 'e', type: 'customer.subscription.deleted', data: { object: { id: 'sub_9', metadata: meta } } }, orgs), 'recorded cancellation');
  b = await loadBrandBilling(store, ORG);
  assert.equal(b.subscription?.status, 'cancelled');

  const rzpSub = { id: 'sub_R1', paid_count: 1, notes: { orgId: ORG, plan: 'brand-start' } };
  assert.equal(await handleRazorpayEvent(store, RZP_TEST, { event: 'subscription.charged', payload: { subscription: { entity: rzpSub }, payment: { entity: { id: 'pay_1', amount: 49900, currency: 'INR' } } } }, orgs), 'recorded');
  b = await loadBrandBilling(store, ORG);
  assert.equal(b.subscription?.planName, 'Start');
  assert.equal(b.subscription?.amount, 499);
  assert.equal(b.subscription?.currency, 'INR');
});

test('brand plans: a live payment sets the plan; an open Razorpay page shows as pending for three days', async () => {
  const store = new MemoryStore();
  await recordBrandPayment(store, ORG, { provider: 'razorpay', ref: 'sub_L', subscriptionId: 'sub_L', planId: 'brand-grow', amount: 1999, currency: 'INR', mode: 'live', kind: 'first', payer: '' }, 'razorpay');
  assert.deepEqual(await loadPlan(store, ORG), { name: 'Brands Grow', monthlyFee: 1999, currency: 'INR' });
  const now = Date.parse('2026-12-05T12:00:00Z');
  const open = [{ action: 'brands.checkout', at: '2026-12-04T12:00:00Z', detail: { provider: 'razorpay', ref: 'sub_P', planId: 'brand-start' } }];
  assert.equal(computeBrandBilling(open, now).pendingRazorpay?.ref, 'sub_P');
  assert.equal(computeBrandBilling(open, now + 5 * 86_400_000).pendingRazorpay, null);
});

test('brand plans: the plan picked on the brands page travels through sign-up', () => {
  assert.equal(brandPlanFromSearch('?next=start&from=brands&plan=brand-grow'), 'brand-grow');
  assert.equal(brandPlanFromSearch('?next=start&plan=brand-grow'), null);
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
