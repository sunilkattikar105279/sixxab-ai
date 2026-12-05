// SIXXAB Brands plans: the paid monthly plans on brands.sixxab.ai and the record of each payment for them.
// Checkout runs through core/payments.ts (Stripe in USD, PayPal, Razorpay in INR with UPI AutoPay), the same way as the
// marketing plans; payments land here as 'brands.payment' events so the two catalogs never mix. Prices are the owner's
// final prices (Dec 5, 2026). Live charges still stay off until PAYMENTS_LIVE is "yes".
import { newId, nowIso, type Store } from './store.js';
import { draftInvoice, setInvoiceStatus, setPlan } from './billing.js';
import type { Provider } from './marketing.js';

export type BrandPlanId = 'brand-start' | 'brand-grow' | 'brand-scale';
export interface BrandPlan {
  id: BrandPlanId; name: string; stage: string; priceUsd: number; priceInr: number; includes: string[]; checkout: true;
}

/** Monthly prices: Start ₹499 / $9, Grow ₹1,999 / $29, Scale ₹7,999 / $99. Free needs no checkout; Run is custom. */
export const BRAND_PLANS: BrandPlan[] = [
  { id: 'brand-start', name: 'Start', stage: 'Startup', priceUsd: 9, priceInr: 499, checkout: true, includes: ['Publish your website and store, 50 products', 'WhatsApp orders', 'Customer CRM, 1,000 contacts', '10 maker contacts a month', 'Compliance checklist'] },
  { id: 'brand-grow', name: 'Grow', stage: 'Struggle', priceUsd: 29, priceInr: 1999, checkout: true, includes: ['500 products', 'Marketplace listings', 'Story engine and ad creatives', 'Relationship flows', 'CRM, 10,000 contacts'] },
  { id: 'brand-scale', name: 'Scale', stage: 'Scale and Success', priceUsd: 99, priceInr: 7999, checkout: true, includes: ['COO operations hub', 'Store POS with one stock view', 'Quick commerce and export desk', 'B2B sales CRM', 'Monthly strategy call'] },
];

export const getBrandPlan = (id: unknown): BrandPlan | undefined => BRAND_PLANS.find((p) => p.id === id);
export const isBrandPlanId = (id: unknown): id is BrandPlanId => Boolean(getBrandPlan(id));

export const BRAND_EVENTS = ['brands.payment', 'brands.subscription', 'brands.checkout'];

export interface BrandPayment {
  provider: Provider; ref: string; subscriptionId: string; planId: BrandPlanId; amount: number; currency: string; mode: 'test' | 'live';
  kind: 'first' | 'renewal'; payer: string; at: string;
}
export interface BrandSubscription {
  planId: BrandPlanId; planName: string; provider: Provider; subscriptionId: string; mode: 'test' | 'live'; status: 'active' | 'cancelled';
  startedAt: string; lastPaidAt: string; amount: number; currency: string;
}

const LABEL: Record<Provider, string> = { stripe: 'card', paypal: 'PayPal', razorpay: 'Razorpay' };

/** Records a brand plan payment once per provider reference. Live payments also set the plan and a paid invoice. */
export async function recordBrandPayment(store: Store, orgId: string, p: Omit<BrandPayment, 'at'>, by: string): Promise<{ recorded: boolean }> {
  const plan = getBrandPlan(p.planId);
  if (!plan) throw new Error('Unknown plan');
  if (!p.ref) throw new Error('A payment needs its reference');
  const done = await store.listAuditByActions(orgId, ['brands.payment']);
  if (done.some((e) => e.detail.provider === p.provider && e.detail.ref === p.ref)) return { recorded: false };
  const at = nowIso();
  await store.audit({ id: newId(), orgId, at, actor: by, action: 'brands.payment', taskId: null, detail: { ...p, summary: `${p.mode === 'test' ? 'Test payment' : 'Payment'} received: Brands ${plan.name}, ${p.amount} ${p.currency} by ${LABEL[p.provider] ?? p.provider}` } });
  if (p.mode === 'live') {
    await setPlan(store, orgId, { name: `Brands ${plan.name}`, monthlyFee: p.amount, currency: p.currency }, by);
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
      planId: last.planId, planName: getBrandPlan(last.planId)?.name ?? last.planId, provider: last.provider, subscriptionId: last.subscriptionId, mode: last.mode,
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
