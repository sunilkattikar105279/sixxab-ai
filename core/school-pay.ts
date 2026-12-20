// One-time course payments for SIXXAB School cohorts: Stripe Checkout in US dollars (cards, Apple Pay, Google Pay) and a
// Razorpay payment link in rupees (UPI, cards, netbanking). Same keys and the same live switch as core/payments.ts: test
// keys move no real money, and live keys charge only once PAYMENTS_LIVE is "yes". Server side only.
import { paymentSetup, razorpayCall, stripeCall, type PayEnv } from './payments.js';
import { priceFor, recordSchoolPayment, SchoolError, type Cohort, type Enrollment } from './school.js';
import type { Store } from './store.js';

const RZP_PAGE = /^https:\/\/(rzp\.io|([a-z0-9-]+\.)?razorpay\.com)\//;
const courseName = (c: Cohort) => `SIXXAB School: ${c.name}, cohort ${c.number} (weeks 3 to ${c.weeks.length})`;

/** Which way this learner pays: Razorpay in India, Stripe elsewhere, and whether it is switched on. */
export function payOptions(env: PayEnv, en: Enrollment, cohort: Cohort) {
  const setup = paymentSetup(env);
  const price = priceFor(cohort, en.country);
  const p = price.currency === 'INR' ? setup.razorpay : setup.stripe;
  return { provider: price.currency === 'INR' ? 'razorpay' as const : 'stripe' as const, ...price, connected: p.connected, mode: p.mode, note: p.note };
}

/** Starts a payment and returns the provider's hosted page. */
export async function startSchoolPayment(env: PayEnv, cohort: Cohort, en: Enrollment, urls: { back: string }, fetchImpl: typeof fetch = fetch): Promise<{ url: string }> {
  if (en.status !== 'enrolled') throw new SchoolError('Payment opens once you have a seat');
  if (en.payment) throw new SchoolError('Your payment is already recorded');
  const o = payOptions(env, en, cohort);
  if (!o.connected) throw new SchoolError(`${o.note} Your seat is kept; we'll email you when payment opens.`);
  if (o.provider === 'stripe') {
    const form: Record<string, string> = {
      mode: 'payment',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(o.amount * 100),
      'line_items[0][price_data][product_data][name]': courseName(cohort),
      client_reference_id: en.id,
      'metadata[kind]': 'school',
      'metadata[cohortId]': cohort.id,
      'metadata[enrollmentId]': en.id,
      success_url: `${urls.back}?paid=stripe&ref={CHECKOUT_SESSION_ID}`,
      cancel_url: urls.back,
      allow_promotion_codes: 'false',
    };
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(en.email)) form.customer_email = en.email;
    const s = await stripeCall<{ url?: string }>(String(env.STRIPE_SECRET_KEY).trim(), '/checkout/sessions', { form }, fetchImpl);
    if (!s.url) throw new SchoolError('Card payment did not open; please try again');
    return { url: s.url };
  }
  const link = await razorpayCall<{ id?: string; short_url?: string }>(env, '/payment_links', {
    json: {
      amount: o.amount * 100, currency: 'INR', accept_partial: false, description: courseName(cohort),
      customer: { name: en.name, ...(en.email ? { email: en.email } : {}) }, notify: { sms: false, email: false }, reminder_enable: false,
      notes: { kind: 'school', cohortId: cohort.id, enrollmentId: en.id },
      callback_url: `${urls.back}?paid=razorpay`, callback_method: 'get',
    },
  }, fetchImpl);
  if (!/^plink_\w+$/.test(link.id ?? '') || !RZP_PAGE.test(link.short_url ?? '')) throw new SchoolError('UPI payment did not open; please try again');
  return { url: link.short_url! };
}

interface StripeSession { status?: string; payment_status?: string; livemode?: boolean; amount_total?: number | null; currency?: string | null; metadata?: Record<string, string>; id?: string }
interface RzpLink { id?: string; status?: string; amount_paid?: number; currency?: string; notes?: Record<string, string> | unknown[] }

/** Checks a returned payment with the provider and records it. Returns false while it isn't paid yet. */
export async function confirmSchoolPayment(store: Store, env: PayEnv, home: string, cohort: Cohort, en: Enrollment, provider: unknown, ref: unknown, by: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const r = String(ref ?? '');
  if (provider === 'stripe') {
    if (!/^cs_(test|live)_\w+$/.test(r)) throw new SchoolError('That payment reference doesn\'t look right');
    if (!paymentSetup(env).stripe.connected) throw new SchoolError('Card payments aren\'t connected');
    const s = await stripeCall<StripeSession>(String(env.STRIPE_SECRET_KEY).trim(), `/checkout/sessions/${r}`, {}, fetchImpl);
    return recordStripe(store, home, cohort, en.id, { ...s, id: r }, by);
  }
  if (provider === 'razorpay') {
    if (!/^plink_\w+$/.test(r)) throw new SchoolError('That payment reference doesn\'t look right');
    if (!paymentSetup(env).razorpay.connected) throw new SchoolError('UPI payments aren\'t connected');
    const link = await razorpayCall<RzpLink>(env, `/payment_links/${r}`, {}, fetchImpl);
    return recordRazorpay(store, env, home, cohort, en.id, { ...link, id: r }, by);
  }
  throw new SchoolError('Unknown payment method');
}

/** Records a paid Stripe session after checking it belongs to this sign-up. */
export async function recordStripe(store: Store, home: string, cohort: Cohort, enrollmentId: string, s: StripeSession, by: string): Promise<boolean> {
  const m = s.metadata ?? {};
  if (m.kind !== 'school' || m.cohortId !== cohort.id || m.enrollmentId !== enrollmentId) throw new SchoolError('This payment belongs to another sign-up');
  if (s.status !== 'complete' || s.payment_status !== 'paid') return false;
  await recordSchoolPayment(store, home, cohort, enrollmentId, {
    provider: 'stripe', ref: String(s.id ?? ''), amount: typeof s.amount_total === 'number' ? s.amount_total / 100 : cohort.priceUsd,
    currency: String(s.currency ?? 'usd').toUpperCase(), mode: s.livemode ? 'live' : 'test',
  }, by);
  return true;
}

/** Records a paid Razorpay link after checking it belongs to this sign-up. */
export async function recordRazorpay(store: Store, env: PayEnv, home: string, cohort: Cohort, enrollmentId: string, link: RzpLink, by: string): Promise<boolean> {
  const n = (Array.isArray(link.notes) ? {} : link.notes ?? {}) as Record<string, string>;
  if (n.kind !== 'school' || n.cohortId !== cohort.id || n.enrollmentId !== enrollmentId) throw new SchoolError('This payment belongs to another sign-up');
  if (link.status !== 'paid') return false;
  await recordSchoolPayment(store, home, cohort, enrollmentId, {
    provider: 'razorpay', ref: String(link.id ?? ''), amount: typeof link.amount_paid === 'number' ? link.amount_paid / 100 : cohort.priceInr,
    currency: String(link.currency ?? 'INR').toUpperCase(), mode: paymentSetup(env).razorpay.mode === 'live' ? 'live' : 'test',
  }, by);
  return true;
}
