// SIXXAB Brands plans for the signed-in business.
// GET  /api/brandplans → the plans (Store and Pro, monthly or yearly, plus what Free includes), the business's brand plan and payments, which payment providers (providers) can
//                         take a payment now (connected, mode and a note; never a key) and whether to show the plans.
// POST /api/brandplans { action: 'checkout', planId, provider } → a Stripe, PayPal or Razorpay (INR) page to send the browser to
// POST /api/brandplans { action: 'milestone', milestone }       → the owner marks brand progress (first sale, reorders, ONDC, quick commerce)
// POST /api/brandplans { action: 'confirm', provider, ref }    → record a finished checkout when the browser comes back, or when
//                                                                the owner presses "Check my payment" after Razorpay
// Provider webhooks (/api/payments) record renewals and cancellations. Live charges stay off until PAYMENTS_LIVE is "yes".
import { BRAND_PLANS, BRAND_TIER_FEATURES, getBrandPlan, loadBrandBilling } from '../../core/brandplans.js';
import { brandMilestones, isBrandMilestone, loadBrandStart, recordBrandMilestone } from '../../core/brandstart.js';
import {
  confirmPaypalSubscription, confirmRazorpaySubscription, confirmStripeSession, createPaypalSubscription, createRazorpaySubscription, createStripeCheckout,
  paymentSetup, type PayEnv,
} from '../../core/payments.js';
import { loadBusinessProfile } from '../../core/profile.js';
import type { SupabaseStore } from '../../core/supabase-store.js';
import { handle, HttpError, json, readJson, requireUser } from '../context.js';

const payEnv = () => process.env as PayEnv;

/** Where checkout sends the browser back: the Brands dashboard (back: 'brands') or the workspace. */
function returnBase(request: Request, back: unknown): string {
  const u = new URL(request.url);
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !local) throw new HttpError(400, 'Checkout needs a secure connection');
  return `${u.protocol}//${u.host}${back === 'brands' ? '/brands/app' : '/app'}`;
}

async function view(store: SupabaseStore, orgId: string) {
  const [billing, brandStart, profile, milestones] = await Promise.all([loadBrandBilling(store, orgId), loadBrandStart(store, orgId), loadBusinessProfile(store, orgId), brandMilestones(store, orgId)]);
  const p = paymentSetup(payEnv());
  return {
    plans: BRAND_PLANS, free: BRAND_TIER_FEATURES.free, ...billing, milestones,
    currency: profile?.currency === 'USD' ? 'USD' : profile?.currency === 'INR' || brandStart ? 'INR' : 'USD',
    providers: { stripe: p.stripe, paypal: p.paypal, razorpay: p.razorpay },
    show: Boolean(brandStart || billing.subscription || billing.payments.length),
  };
}

export const GET = handle(async (request) => {
  const { store, orgId } = await requireUser(request);
  return json(await view(store, orgId));
});

export const POST = handle(async (request) => {
  const { store, orgId, label } = await requireUser(request);
  const b = await readJson(request, 4_000) as Record<string, unknown>;
  try {
    if (b.action === 'checkout') {
      const plan = getBrandPlan(b.planId);
      if (!plan) throw new HttpError(400, 'Pick Store or Pro');
      const base = returnBase(request, b.back);
      const cancelUrl = `${base}?brands=cancelled`;
      const audit = (provider: string, ref: string, how: string) => store.audit({ id: crypto.randomUUID(), orgId, at: new Date().toISOString(), actor: label, action: 'brands.checkout', taskId: null, detail: { provider, planId: plan.id, ref, summary: `Opened ${how} checkout for the Brands ${plan.name} plan (${plan.period})` } });
      if (b.provider === 'stripe') {
        const s = await createStripeCheckout(payEnv(), { planId: plan.id, orgId, email: label.includes('@') ? label : undefined, successUrl: `${base}?brands=stripe&ref={CHECKOUT_SESSION_ID}`, cancelUrl });
        await audit('stripe', s.id, 'card');
        return json({ url: s.url });
      }
      if (b.provider === 'paypal') {
        const s = await createPaypalSubscription(payEnv(), { planId: plan.id, orgId, returnUrl: `${base}?brands=paypal`, cancelUrl });
        await audit('paypal', s.id, 'PayPal');
        return json({ url: s.url });
      }
      if (b.provider === 'razorpay') {
        const s = await createRazorpaySubscription(payEnv(), { planId: plan.id, orgId });
        await audit('razorpay', s.id, 'Razorpay (INR)');
        return json({ url: s.url });
      }
      throw new HttpError(400, 'Pay by UPI, card or PayPal');
    }
    if (b.action === 'milestone') {
      if (!isBrandMilestone(b.milestone)) throw new HttpError(400, 'Unknown milestone');
      await recordBrandMilestone(store, orgId, b.milestone, label);
      return json(await view(store, orgId));
    }
    if (b.action === 'confirm') {
      const ref = String(b.ref ?? '');
      const paid = b.provider === 'stripe' ? await confirmStripeSession(store, payEnv(), orgId, ref, label)
        : b.provider === 'paypal' ? await confirmPaypalSubscription(store, payEnv(), orgId, ref, label)
          : b.provider === 'razorpay' ? await confirmRazorpaySubscription(store, payEnv(), orgId, ref, label)
            : (() => { throw new HttpError(400, 'Unknown payment provider'); })();
      return json({ paid, ...(await view(store, orgId)) });
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, e instanceof Error ? e.message : 'Could not update the plan');
  }
  throw new HttpError(400, 'Unknown action');
});
