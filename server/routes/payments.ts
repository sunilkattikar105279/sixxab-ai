// Payment provider webhooks. No sign-in: each notice is checked with the provider before anything is recorded.
// POST /api/payments?provider=stripe   (Stripe-Signature header, STRIPE_WEBHOOK_SECRET)
// POST /api/payments?provider=paypal   (verified with PayPal's verify-webhook-signature API, PAYPAL_WEBHOOK_ID)
// POST /api/payments?provider=razorpay (X-Razorpay-Signature header, RAZORPAY_WEBHOOK_SECRET)
// Events handled: first payment, monthly renewals and cancellations of a marketing plan or a SIXXAB Brands plan, and
// Homsaya and sector catalogue orders (Razorpay payment_link.paid, tagged kind=homsaya or shop-<sector>), and one-time SIXXAB School course payments (Stripe checkout.session.completed, Razorpay payment_link.paid, tagged kind=school).
import { handlePaypalEvent, handleRazorpayEvent, handleStripeEvent, verifyPaypalWebhook, verifyRazorpaySignature, verifyStripeSignature, type PayEnv } from '../../core/payments.js';
import { handle, HttpError, json, store } from '../context.js';
import { RLF_COHORT_1 } from '../../core/school.js';
import { recordRazorpay, recordStripe } from '../../core/school-pay.js';
import { HOMSAYA, localBook } from '../../core/local-pay.js';
import { payEvent } from '../../core/pay-page.js';
import { SECTOR_SHOPS } from '../../core/sector-catalog.js';
import { SHOP_KIND, shopBook } from '../../core/sector-shop.js';
import { findHome } from './network.js';

/** A SIXXAB School course payment (one-time, tagged kind=school): recorded on the cohort, not on a workspace plan. */
async function schoolEvent(provider: 'stripe' | 'razorpay', event: Record<string, unknown>, env: PayEnv): Promise<string | null> {
  const s = store();
  if (provider === 'stripe') {
    if (event.type !== 'checkout.session.completed') return null;
    const o = ((event.data as { object?: Record<string, unknown> } | undefined)?.object ?? {}) as Record<string, unknown>;
    const m = (o.metadata ?? {}) as Record<string, string>;
    if (m.kind !== 'school') return null;
    if (m.cohortId !== RLF_COHORT_1.id) return 'ignored: unknown cohort';
    const home = await findHome(s);
    if (!home) return 'ignored: no school home';
    return (await recordStripe(s, home, RLF_COHORT_1, m.enrollmentId ?? '', { ...(o as object), livemode: Boolean(event.livemode) }, 'stripe')) ? 'recorded school payment' : 'not paid yet';
  }
  if (event.event !== 'payment_link.paid') return null;
  const link = ((event.payload as { payment_link?: { entity?: Record<string, unknown> } } | undefined)?.payment_link?.entity ?? {}) as Record<string, unknown>;
  const n = (Array.isArray(link.notes) ? {} : link.notes ?? {}) as Record<string, string>;
  if (n.kind !== 'school') return null;
  if (n.cohortId !== RLF_COHORT_1.id) return 'ignored: unknown cohort';
  const home = await findHome(s);
  if (!home) return 'ignored: no school home';
  return (await recordRazorpay(s, env, home, RLF_COHORT_1, n.enrollmentId ?? '', link, 'razorpay')) ? 'recorded school payment' : 'not paid yet';
}

const MAX_BODY = 256_000;

/** The order book a payment notice belongs to: undefined when it is not one of these, null when the home org is not set up. */
export async function orderBook(kind: string) {
  const sector = Object.keys(SECTOR_SHOPS).find((x) => SHOP_KIND(x) === kind);
  if (kind !== HOMSAYA && !sector) return undefined;
  const s = store(), home = await findHome(s);
  return !home ? null : sector ? shopBook(s, home, sector, null) : localBook(s, home, null);
}

export const GET = handle(async () => json({ ok: true, accepts: 'POST from Stripe, PayPal or Razorpay' }));

export const POST = handle(async (request) => {
  const env = process.env as PayEnv;
  const provider = new URL(request.url).searchParams.get('provider');
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw new HttpError(413, 'Request too large');
  if (provider === 'stripe') {
    const secret = env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!secret || !env.STRIPE_SECRET_KEY?.trim()) throw new HttpError(503, 'Card payments are not connected');
    if (!(await verifyStripeSignature(raw, request.headers.get('stripe-signature') ?? '', secret))) throw new HttpError(400, 'Signature check failed');
    const school = await schoolEvent('stripe', JSON.parse(raw), env);
    if (school) return json({ received: true, result: school });
    const s = store();
    const result = await handleStripeEvent(s, JSON.parse(raw), await s.listOrgIds());
    return json({ received: true, result });
  }
  if (provider === 'paypal') {
    if (!env.PAYPAL_WEBHOOK_ID?.trim()) throw new HttpError(503, 'PayPal is not connected');
    if (!(await verifyPaypalWebhook(env, request.headers, raw))) throw new HttpError(400, 'Signature check failed');
    const s = store();
    const result = await handlePaypalEvent(s, env, JSON.parse(raw), await s.listOrgIds());
    return json({ received: true, result });
  }
  if (provider === 'razorpay') {
    const secret = env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (!secret || !env.RAZORPAY_KEY_ID?.trim()) throw new HttpError(503, 'Razorpay is not connected');
    if (!(await verifyRazorpaySignature(raw, request.headers.get('x-razorpay-signature') ?? '', secret))) throw new HttpError(400, 'Signature check failed');
    const event = JSON.parse(raw) as Record<string, unknown>, order = await payEvent(orderBook, event);
    if (order) return json({ received: true, result: order });
    const school = await schoolEvent('razorpay', event, env);
    if (school) return json({ received: true, result: school });
    const s = store();
    const result = await handleRazorpayEvent(s, env, JSON.parse(raw), await s.listOrgIds());
    return json({ received: true, result });
  }
  throw new HttpError(404, 'Unknown provider');
});
