// The SIXXAB Business OS plan ladder and the 14-day free trial.
// Self-serve plans (AI Employee, AI Team, Partner) start with a 14-day free trial: no card, one trial per business.
// When it ends the business drops back to Free OS unless a person has switched a paid plan on (activatePlan, admins only).
// Done-with-you plans (Founder, Growth, Enterprise) are 12-month contracts, set up by the SIXXAB team.
// Everything is an append-only audit event, like the rest of the platform; nothing here charges anyone.
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';
import { setPlan } from './billing.js';
import { OsError, stableId } from './os-errors.js';

export const TRIAL_DAYS = 14;
const DAY_MS = 86_400_000;

export const OS_MODULES = ['crm', 'audit', 'booking', 'pages', 'inbox', 'reviews', 'receptionist', 'speed-to-lead', 'editions', 'campaigns', 'funnels', 'cxo-agents', 'partner'] as const;
export type OsModule = (typeof OS_MODULES)[number];

export type OsPlanId = 'free' | 'employee' | 'team' | 'partner' | 'founder' | 'growth' | 'enterprise';
export interface OsLimits { pages: number; bookingLinks: number; editions: number; aiActionsPerMonth: number | null; reviewRequestsPerMonth: number }
export interface OsPlan {
  id: OsPlanId; name: string; who: string;
  /** Monthly price in US dollars and in rupees; null where the rupee price is set per deal. */
  usd: number; inr: number | null;
  selfServe: boolean; trialDays: number; contractMonths: number;
  features: string[]; modules: OsModule[]; limits: OsLimits;
}

const BASE: OsModule[] = ['crm', 'audit', 'booking', 'pages'];
const EMPLOYEE: OsModule[] = [...BASE, 'inbox', 'reviews', 'receptionist', 'speed-to-lead', 'editions'];
const TEAM: OsModule[] = [...EMPLOYEE, 'campaigns', 'funnels'];
const ALL: OsModule[] = [...OS_MODULES];

export const OS_PLANS: OsPlan[] = [
  { id: 'free', name: 'Free OS', who: 'Solo owners trying it', usd: 0, inr: 0, selfServe: true, trialDays: 0, contractMonths: 0,
    features: ['CRM and pipeline', '1 booking link and 1 website page', 'Free AI Business Audit', '50 AI actions a month'], modules: BASE,
    limits: { pages: 1, bookingLinks: 1, editions: 0, aiActionsPerMonth: 50, reviewRequestsPerMonth: 0 } },
  { id: 'employee', name: 'AI Employee', who: 'Local businesses', usd: 297, inr: 9_999, selfServe: true, trialDays: TRIAL_DAYS, contractMonths: 0,
    features: ['AI receptionist and speed-to-lead', 'Unified inbox across email, WhatsApp, calls and chat', 'Review requests and AI review replies', 'Booking links and 5 website pages', '1 industry edition'], modules: EMPLOYEE,
    limits: { pages: 5, bookingLinks: 3, editions: 1, aiActionsPerMonth: 1_000, reviewRequestsPerMonth: 300 } },
  { id: 'team', name: 'AI Team', who: 'Growing businesses', usd: 997, inr: 29_999, selfServe: true, trialDays: TRIAL_DAYS, contractMonths: 0,
    features: ['Everything in AI Employee', 'CMO, sales, support and finance agents', 'Funnels and campaigns', 'All industry editions, 25 pages'], modules: TEAM,
    limits: { pages: 25, bookingLinks: 10, editions: 99, aiActionsPerMonth: 5_000, reviewRequestsPerMonth: 2_000 } },
  { id: 'partner', name: 'Partner', who: 'Agencies and CxO Network members', usd: 497, inr: 14_999, selfServe: true, trialDays: TRIAL_DAYS, contractMonths: 0,
    features: ['Everything in AI Team for your own business', 'Your brand on client workspaces', 'Sell SIXXAB plans with a revenue share'], modules: ALL.filter((m) => m !== 'cxo-agents'),
    limits: { pages: 25, bookingLinks: 10, editions: 99, aiActionsPerMonth: 5_000, reviewRequestsPerMonth: 2_000 } },
  { id: 'founder', name: 'Founder', who: 'Startups and small firms', usd: 5_000, inr: null, selfServe: false, trialDays: 0, contractMonths: 12,
    features: ['Founder Orchestrator, strategy and roadmap', '18 executive agents', 'Done-with-you setup'], modules: ALL,
    limits: { pages: 50, bookingLinks: 25, editions: 99, aiActionsPerMonth: null, reviewRequestsPerMonth: 5_000 } },
  { id: 'growth', name: 'Growth', who: 'Mid-size firms', usd: 20_000, inr: null, selfServe: false, trialDays: 0, contractMonths: 12,
    features: ['Everything in Founder', 'Full AI workforce and integrations', 'Fractional AI CxO'], modules: ALL,
    limits: { pages: 200, bookingLinks: 100, editions: 99, aiActionsPerMonth: null, reviewRequestsPerMonth: 20_000 } },
  { id: 'enterprise', name: 'Enterprise', who: 'Large firms', usd: 50_000, inr: null, selfServe: false, trialDays: 0, contractMonths: 12,
    features: ['AI governance and value map', 'Agents for each business unit', 'Private deployment and SLAs'], modules: ALL,
    limits: { pages: 1_000, bookingLinks: 500, editions: 99, aiActionsPerMonth: null, reviewRequestsPerMonth: 100_000 } },
];

export const planById = (id: string): OsPlan | undefined => OS_PLANS.find((p) => p.id === id);
export const trialPlans = (): OsPlan[] => OS_PLANS.filter((p) => p.trialDays > 0);

export const OS_PLAN_EVENTS = ['os.trial', 'os.plan'];

export type AccessStatus = 'free' | 'trial' | 'trial-ended' | 'active';
export interface OsAccess {
  plan: OsPlan; status: AccessStatus;
  /** The plan being tried, while in a trial or after it ended. */
  trialPlan: OsPlanId | null; trialEndsAt: string | null; daysLeft: number;
  /** True once this business has used its one free trial. */
  trialUsed: boolean;
  modules: OsModule[]; limits: OsLimits;
}

/** Works out the business's plan and trial from its events, as of now. */
export function computeAccess(events: Pick<AuditEvent, 'action' | 'at' | 'detail'>[], now = Date.now()): OsAccess {
  const free = planById('free')!;
  const trial = events.find((e) => e.action === 'os.trial');
  const paid = events.filter((e) => e.action === 'os.plan').at(-1);
  const paidPlan = paid && paid.detail.on !== false ? planById(String(paid.detail.plan)) : undefined;
  const trialPlan = trial ? planById(String(trial.detail.plan)) : undefined;
  const endsAt = trial ? Date.parse(String(trial.detail.endsAt)) : NaN;
  const base = { trialPlan: trialPlan?.id ?? null, trialEndsAt: trial ? new Date(endsAt).toISOString() : null, trialUsed: Boolean(trial) };
  if (paidPlan) return { ...base, plan: paidPlan, status: 'active', daysLeft: 0, modules: paidPlan.modules, limits: paidPlan.limits };
  if (trialPlan && Number.isFinite(endsAt) && now < endsAt) {
    return { ...base, plan: trialPlan, status: 'trial', daysLeft: Math.ceil((endsAt - now) / DAY_MS), modules: trialPlan.modules, limits: trialPlan.limits };
  }
  return { ...base, plan: free, status: trialPlan ? 'trial-ended' : 'free', daysLeft: 0, modules: free.modules, limits: free.limits };
}

export async function loadAccess(store: Store, orgId: string, now = Date.now()): Promise<OsAccess> {
  return computeAccess(await store.listAuditByActions(orgId, OS_PLAN_EVENTS), now);
}

export class PlanError extends OsError {}

/** Starts the one 14-day free trial of a self-serve plan. No card is taken; nothing is charged. */
export async function startTrial(store: Store, orgId: string, planId: string, by: string, now = Date.now()): Promise<OsAccess> {
  const plan = planById(planId);
  if (!plan || plan.trialDays <= 0) throw new PlanError('Free trials are for AI Employee, AI Team and Partner');
  const access = await loadAccess(store, orgId, now);
  if (access.status === 'active') throw new PlanError(`You are already on ${access.plan.name}`);
  if (access.trialUsed) throw new PlanError('This business has already used its free trial');
  const endsAt = new Date(now + plan.trialDays * DAY_MS).toISOString();
  // One id per business, so two taps at once still make one trial.
  const saved = await store.auditOnce({ id: await stableId(`os.trial:${orgId}`), orgId, at: new Date(now).toISOString(), actor: by, action: 'os.trial', taskId: null,
    detail: { plan: plan.id, endsAt, summary: `${plan.name} free trial started: ${plan.trialDays} days, ends ${endsAt.slice(0, 10)}` } });
  if (!saved) throw new PlanError('This business has already used its free trial');
  return loadAccess(store, orgId, now);
}

/** An admin switches a paid plan on (or off) after the customer agrees to pay; it also sets the invoice plan. */
export async function activatePlan(store: Store, orgId: string, planId: string, currency: 'USD' | 'INR', on: boolean, by: string): Promise<OsAccess> {
  const plan = planById(planId);
  if (!plan || plan.id === 'free') throw new PlanError('Pick a paid plan');
  const fee = currency === 'INR' ? plan.inr : plan.usd;
  if (on && fee == null) throw new PlanError(`${plan.name} has no set rupee price; set the plan in Billing instead`);
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'os.plan', taskId: null, detail: { plan: plan.id, on, summary: `${plan.name} ${on ? 'switched on' : 'switched off'}` } });
  // Switching off also sets the invoice plan to zero, so no more invoices are drafted at the old fee.
  await setPlan(store, orgId, on ? { name: plan.name, monthlyFee: fee as number, currency } : { name: `${plan.name} (off)`, monthlyFee: 0, currency }, by);
  return loadAccess(store, orgId);
}

export const hasModule = (a: OsAccess, m: OsModule) => a.modules.includes(m);

/** The rupee or dollar price as shown on the pricing pages. */
export function priceText(p: OsPlan, currency: 'USD' | 'INR'): string {
  if (currency === 'INR') return p.inr == null ? 'On request' : `₹${p.inr.toLocaleString('en-IN')}`;
  return `$${p.usd.toLocaleString('en-US')}`;
}
