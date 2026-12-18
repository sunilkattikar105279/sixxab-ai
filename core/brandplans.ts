// SIXXAB Brands plans: Free, Store and Pro on brands.sixxab.ai (monthly or yearly), and the record of each payment for them.
// Checkout runs through core/payments.ts (Razorpay in INR with UPI AutoPay; Stripe and PayPal once dollar prices are set),
// the same way as the marketing plans; payments land here as 'brands.payment' events so the two catalogs never mix.
// Live charges still stay off until PAYMENTS_LIVE is "yes".
import { newId, nowIso, type Store } from './store.js';
import { draftInvoice, setInvoiceStatus, setPlan } from './billing.js';
import type { Provider } from './marketing.js';

export type BrandTier = 'free' | 'store' | 'pro';
export type BrandPlanId = 'brand-store' | 'brand-store-yearly' | 'brand-pro' | 'brand-pro-yearly';
export interface BrandPlan {
  id: BrandPlanId; name: string; tier: Exclude<BrandTier, 'free'>; period: 'monthly' | 'yearly';
  /** What checkout charges each period, in rupees (a year's total for yearly plans). */
  priceInr: number;
  /** The rupee price per month, shown on the pages (yearly plans: the year's total divided by 12). */
  perMonthInr: number;
  /** US dollar price for each period. 0 until the owner sets dollar prices: card and PayPal checkout stay off. */
  priceUsd: number;
  stage: string; includes: string[]; checkout: true;
}

/** What each tier really includes today. The dashboard enforces these limits (core/brandhub.ts). */
export const BRAND_TIER_FEATURES: Record<BrandTier, { name: string; includes: string[] }> = {
  free: { name: 'Free', includes: [
    'Brand Co-founder chat, 15 questions a day',
    'Maker shortlist from the Supplier Scout and your own supplier list',
    'Workspace with the six-stage tracker and 18 brand agents',
    'Store builder: draft and preview up to 10 products',
  ] },
  store: { name: 'Store', includes: [
    'Everything in Free',
    'Publish your store at brands.sixxab.ai/s/your-brand',
    'Up to 50 products in your catalog',
    'WhatsApp orders with a UPI pay link',
    'Orders list with status tracking',
    'Brand Co-founder chat, 50 questions a day',
  ] },
  pro: { name: 'Pro', includes: [
    'Everything in Store',
    'Up to 200 products in your catalog',
    'Brand Co-founder chat, 200 questions a day',
    'Your store without the SIXXAB Brands badge',
    'Download your orders as a spreadsheet (CSV)',
  ] },
};

/** The owner's prices (Dec 18, 2026): Store ₹100 a month or ₹80 a month billed yearly; Pro ₹499 a month or ₹399 a month
 * billed yearly. They replace Start, Grow and Scale. Dollar prices are not set yet. */
export const BRAND_PLANS: BrandPlan[] = [
  { id: 'brand-store', name: 'Store', tier: 'store', period: 'monthly', priceInr: 100, perMonthInr: 100, priceUsd: 0, stage: 'Startup', checkout: true, includes: BRAND_TIER_FEATURES.store.includes },
  { id: 'brand-store-yearly', name: 'Store', tier: 'store', period: 'yearly', priceInr: 960, perMonthInr: 80, priceUsd: 0, stage: 'Startup', checkout: true, includes: BRAND_TIER_FEATURES.store.includes },
  { id: 'brand-pro', name: 'Pro', tier: 'pro', period: 'monthly', priceInr: 499, perMonthInr: 499, priceUsd: 0, stage: 'Struggle to Scale', checkout: true, includes: BRAND_TIER_FEATURES.pro.includes },
  { id: 'brand-pro-yearly', name: 'Pro', tier: 'pro', period: 'yearly', priceInr: 4788, perMonthInr: 399, priceUsd: 0, stage: 'Struggle to Scale', checkout: true, includes: BRAND_TIER_FEATURES.pro.includes },
];

/** Plans sold before Dec 18, 2026, kept only so an old record still shows a name and a tier. Not sold any more. */
const RETIRED: Record<string, { name: string; tier: Exclude<BrandTier, 'free'> }> = {
  'brand-start': { name: 'Start', tier: 'store' }, 'brand-grow': { name: 'Grow', tier: 'pro' }, 'brand-scale': { name: 'Scale', tier: 'pro' },
};

export const getBrandPlan = (id: unknown): BrandPlan | undefined => BRAND_PLANS.find((p) => p.id === id);
export const isBrandPlanId = (id: unknown): id is BrandPlanId => Boolean(getBrandPlan(id));
/** The tier a recorded plan id gives, retired ids included. */
export const tierOfPlanId = (id: unknown): Exclude<BrandTier, 'free'> | null => getBrandPlan(id)?.tier ?? RETIRED[String(id)]?.tier ?? null;
const planNameOf = (id: string) => getBrandPlan(id)?.name ?? RETIRED[id]?.name ?? id;

export const BRAND_EVENTS = ['brands.payment', 'brands.subscription', 'brands.checkout'];

export interface BrandPayment {
  provider: Provider; ref: string; subscriptionId: string; planId: string; amount: number; currency: string; mode: 'test' | 'live';
  kind: 'first' | 'renewal'; payer: string; at: string;
}
export interface BrandSubscription {
  planId: string; tier: Exclude<BrandTier, 'free'> | null; period: 'monthly' | 'yearly'; planName: string; provider: Provider; subscriptionId: string; mode: 'test' | 'live'; status: 'active' | 'cancelled';
  startedAt: string; lastPaidAt: string; amount: number; currency: string;
}

const LABEL: Record<Provider, string> = { stripe: 'card', paypal: 'PayPal', razorpay: 'Razorpay' };

/** Records a brand plan payment once per provider reference. Live payments also set the plan and a paid invoice. */
export async function recordBrandPayment(store: Store, orgId: string, p: Omit<BrandPayment, 'at'>, by: string): Promise<{ recorded: boolean }> {
  const tier = tierOfPlanId(p.planId);
  if (!tier) throw new Error('Unknown plan');
  const name = planNameOf(p.planId);
  const yearly = getBrandPlan(p.planId)?.period === 'yearly';
  if (!p.ref) throw new Error('A payment needs its reference');
  const done = await store.listAuditByActions(orgId, ['brands.payment']);
  if (done.some((e) => e.detail.provider === p.provider && e.detail.ref === p.ref)) return { recorded: false };
  const at = nowIso();
  await store.audit({ id: newId(), orgId, at, actor: by, action: 'brands.payment', taskId: null, detail: { ...p, summary: `${p.mode === 'test' ? 'Test payment' : 'Payment'} received: Brands ${name}${yearly ? ' (yearly)' : ''}, ${p.amount} ${p.currency} by ${LABEL[p.provider] ?? p.provider}` } });
  if (p.mode === 'live') {
    await setPlan(store, orgId, { name: `Brands ${name}`, monthlyFee: yearly ? Math.round(p.amount / 12) : p.amount, currency: p.currency }, by);
    const inv = await draftInvoice(store, orgId, at.slice(0, 7), by);
    if (inv.status !== 'paid') await setInvoiceStatus(store, orgId, inv.id, 'paid', by);
  }
  return { recorded: true };
}

export async function recordBrandCancellation(store: Store, orgId: string, provider: Provider, subscriptionId: string, by: string): Promise<void> {
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'brands.subscription', taskId: null, detail: { provider, subscriptionId, status: 'cancelled', summary: `Brands plan cancelled (${provider})` } });
}

export interface BrandBilling {
  subscription: BrandSubscription | null; payments: BrandPayment[];
  /** A Razorpay page opened in the last three days and not paid yet: the app offers "Check my payment" for it. */
  pendingRazorpay: { ref: string; planId: string; at: string } | null;
}

/** Rebuilds the brand plan state from the business's events (oldest first). */
export function computeBrandBilling(events: { action: string; at: string; detail: Record<string, unknown> }[], now = Date.now()): BrandBilling {
  const payments: BrandPayment[] = [];
  const cancelled = new Set<string>();
  let lastRzp: { ref: string; planId: string; at: string } | null = null;
  for (const e of events) {
    const d = e.detail;
    if (e.action === 'brands.payment') payments.push({ ...(d as unknown as Omit<BrandPayment, 'at'>), at: e.at });
    if (e.action === 'brands.subscription' && d.status === 'cancelled') cancelled.add(`${d.provider}:${d.subscriptionId}`);
    if (e.action === 'brands.checkout' && d.provider === 'razorpay') lastRzp = { ref: String(d.ref ?? ''), planId: String(d.planId ?? ''), at: e.at };
  }
  const last = payments.at(-1);
  let subscription: BrandSubscription | null = null;
  if (last) {
    const first = payments.find((p) => p.subscriptionId === last.subscriptionId && p.provider === last.provider) ?? last;
    subscription = {
      planId: last.planId, planName: planNameOf(last.planId), tier: tierOfPlanId(last.planId), period: getBrandPlan(last.planId)?.period ?? 'monthly', provider: last.provider, subscriptionId: last.subscriptionId, mode: last.mode,
      status: cancelled.has(`${last.provider}:${last.subscriptionId}`) ? 'cancelled' : 'active', startedAt: first.at, lastPaidAt: last.at, amount: last.amount, currency: last.currency,
    };
  }
  const active = subscription?.status === 'active';
  const pendingRazorpay = lastRzp && !active && now - Date.parse(lastRzp.at) <= 72 * 3_600_000 && !payments.some((p) => p.provider === 'razorpay' && p.subscriptionId === lastRzp!.ref) ? lastRzp : null;
  return { subscription, payments: payments.slice().reverse(), pendingRazorpay };
}

export async function loadBrandBilling(store: Store, orgId: string): Promise<BrandBilling> {
  return computeBrandBilling(await store.listAuditByActions(orgId, BRAND_EVENTS));
}
