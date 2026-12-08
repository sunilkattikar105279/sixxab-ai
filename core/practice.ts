// SIXXAB Fractional CxO Practice (cxo.sixxab.com): certified executives run a portfolio of 3 to 5 fractional clients,
// each on a monthly retainer. It sits on top of the CxO Network and keeps every record as an append-only audit event
// in the network home org, like the rest of the network, so it needs no schema change.
//
// What runs by itself and what waits for a person:
// - A member sets their own practice profile (seats, engagement models, niche, goal). Goals are goals, never promises.
// - A fractional seat a client needs is a "need". The Head of Coaching (an admin) adds needs from CRM deals and
//   consulting leads; a member logs a client they brought (checked against the CRM and the non-solicit rule, then added
//   to the CRM as their referral).
// - The ranker suggests CxOs for a need. Only a person's Offer press makes an offer: it opens a network staffing request,
//   approves a one-seat team and sends the offer through the existing network flow. Nothing is emailed or texted.
// - Role badges (Certified Fractional CTO and so on) are granted by a person.
// - Money moves only through the existing growth engine and payout flow, where every payout waits for a person.
import { addNewContact, loadCrm } from './crm.js';
import {
  NetworkError, TAKE_RATES, CERTIFICATIONS, NETWORK_INDUSTRIES, clientConflict, createRequest, decideMatch, loadNetwork, protectedClients, sameClient,
  sendOffers, setRequestStatus, type Certification, type Member, type NetworkState, type Source,
} from './network.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

// ---------- Vocabulary ----------

export interface FractionalRole {
  id: string; label: string; title: string; focus: string; triggers: string[]; deliverables: string[]; kpis: string[];
  /** The sixxab.ai agent card whose voice the personal agent borrows, when one exists. */
  agent: string | null;
}

export const FRACTIONAL_ROLES: FractionalRole[] = [
  { id: 'ceo', label: 'CEO / GM', title: 'Fractional CEO', agent: 'ceo', focus: 'Strategy, board, fundraising and turnarounds',
    triggers: ['Founder stretched across every job', 'Investor or board wants a seasoned operator', 'Turnaround or exit planning'],
    deliverables: ['Strategy on a page', 'Operating cadence and scorecard', 'Board pack and investor story'], kpis: ['Revenue growth', 'Cash runway', 'Plan milestones hit'] },
  { id: 'coo', label: 'COO', title: 'Fractional COO', agent: 'coo', focus: 'Operations, process and scaling delivery',
    triggers: ['Delivery quality slipping as volume grows', 'No repeatable processes', 'Founder is the bottleneck'],
    deliverables: ['Process map and SOPs', 'Capacity and hiring plan', 'Weekly operating review'], kpis: ['On-time delivery', 'Gross margin', 'Cost per unit'] },
  { id: 'cfo', label: 'CFO', title: 'Fractional CFO', agent: 'cfo', focus: 'Cash, pricing, reporting and fundraising',
    triggers: ['Cash surprises', 'Raising a round or a loan', 'Pricing and margins unclear'],
    deliverables: ['13-week cash forecast', 'Monthly management pack', 'Pricing and margin review'], kpis: ['Cash runway', 'Gross margin', 'Days sales outstanding'] },
  { id: 'cto', label: 'CTO', title: 'Fractional CTO', agent: 'cto', focus: 'Product technology, architecture, team and vendors',
    triggers: ['Building a product without a technical leader', 'Tech debt slowing releases', 'Choosing or managing an agency'],
    deliverables: ['Technology roadmap', 'Architecture and build-or-buy review', 'Hiring plan for the tech team'], kpis: ['Release frequency', 'Uptime', 'Engineering cost per feature'] },
  { id: 'cio', label: 'CIO', title: 'Fractional CIO', agent: null, focus: 'IT estate, business systems, ERP and IT cost',
    triggers: ['Systems that do not talk to each other', 'ERP or CRM rollout', 'IT cost creeping up'],
    deliverables: ['Systems map and target state', 'Vendor and licence review', 'IT roadmap and budget'], kpis: ['IT cost per employee', 'System adoption', 'Tickets resolved on time'] },
  { id: 'cmo', label: 'CMO', title: 'Fractional CMO', agent: 'cmo', focus: 'Positioning, demand, brand and the marketing team',
    triggers: ['Leads are unpredictable', 'Spending on ads without knowing what works', 'Rebrand or launch'],
    deliverables: ['Positioning and messaging', '90-day demand plan', 'Marketing dashboard'], kpis: ['Qualified leads', 'Cost per acquisition', 'Pipeline from marketing'] },
  { id: 'cro', label: 'CRO / Sales', title: 'Fractional CRO', agent: 'cro', focus: 'Pipeline, sales process and the revenue team',
    triggers: ['Founder-led sales hitting a ceiling', 'Low close rates', 'Building the first sales team'],
    deliverables: ['Sales playbook', 'Pipeline stages and forecast', 'Comp plan and hiring plan'], kpis: ['Win rate', 'Sales cycle length', 'Revenue per rep'] },
  { id: 'cdo', label: 'CDO (data and digital)', title: 'Fractional CDO', agent: null, focus: 'Data platform, analytics and digital transformation',
    triggers: ['Decisions made without data', 'Reporting done by hand', 'Digital transformation stalled'],
    deliverables: ['Data strategy and roadmap', 'KPI dictionary and dashboards', 'Data governance basics'], kpis: ['Reports automated', 'Data quality issues', 'Decisions backed by data'] },
  { id: 'caio', label: 'CAIO (AI)', title: 'Fractional Chief AI Officer', agent: null, focus: 'AI strategy, use cases, agents and governance',
    triggers: ['Board asking for an AI plan', 'Pilots that never reach production', 'Staff using AI with no policy'],
    deliverables: ['AI opportunity map', 'AI policy and governance', 'First agents in production'], kpis: ['Hours saved by AI', 'Use cases live', 'AI incidents'] },
  { id: 'chro', label: 'CHRO', title: 'Fractional CHRO', agent: 'chro', focus: 'Hiring, culture, compensation and HR policy',
    triggers: ['Hiring fast without a process', 'Turnover rising', 'No HR policies or reviews'],
    deliverables: ['Org design and hiring plan', 'Compensation bands', 'Performance review cycle'], kpis: ['Time to hire', 'Regretted attrition', 'Engagement score'] },
  { id: 'ciso', label: 'CISO', title: 'Fractional CISO', agent: 'ciso', focus: 'Security program, compliance and audits',
    triggers: ['Customer security questionnaires', 'SOC 2 or ISO 27001 needed', 'After an incident'],
    deliverables: ['Risk register', 'Security policies', 'Audit readiness plan'], kpis: ['Open high risks', 'Audit findings', 'Time to patch'] },
  { id: 'cpo', label: 'CPO (product)', title: 'Fractional CPO', agent: 'cpo', focus: 'Product strategy, roadmap and discovery',
    triggers: ['Building features nobody uses', 'No product owner', 'Roadmap driven by the loudest customer'],
    deliverables: ['Product strategy', 'Discovery cadence', 'Outcome-based roadmap'], kpis: ['Feature adoption', 'Retention', 'Time to value'] },
  { id: 'cso', label: 'CSO (strategy)', title: 'Fractional Chief Strategy Officer', agent: 'cso', focus: 'Growth strategy, partnerships and M&A',
    triggers: ['Choosing new markets', 'Partnership or acquisition on the table', 'Annual plan needed'],
    deliverables: ['Market and competitor review', 'Growth options with business cases', 'Annual plan'], kpis: ['New revenue lines', 'Partnership revenue', 'Plan adoption'] },
  { id: 'clo', label: 'CLO', title: 'Fractional Chief Legal Officer', agent: 'clo', focus: 'Contracts, risk and compliance, with licensed counsel',
    triggers: ['Contracts piling up', 'Regulatory change', 'Disputes and risk'],
    deliverables: ['Contract templates and playbook', 'Compliance calendar', 'Risk review'], kpis: ['Contract turnaround', 'Open legal risks', 'Outside counsel spend'] },
  { id: 'cco', label: 'CCO (customer)', title: 'Fractional Chief Customer Officer', agent: null, focus: 'Customer success, retention and support',
    triggers: ['Churn rising', 'Support overwhelmed', 'No onboarding process'],
    deliverables: ['Customer journey map', 'Onboarding and success playbook', 'Support model'], kpis: ['Net revenue retention', 'Churn', 'Customer satisfaction'] },
  { id: 'scm', label: 'Supply chain', title: 'Fractional Chief Supply Chain Officer', agent: null, focus: 'Sourcing, inventory and logistics',
    triggers: ['Stock-outs or excess stock', 'Supplier risk', 'Logistics costs rising'],
    deliverables: ['Supplier review', 'Inventory policy', 'Logistics cost plan'], kpis: ['Fill rate', 'Inventory turns', 'Landed cost'] },
  { id: 'esg', label: 'Sustainability', title: 'Fractional Chief Sustainability Officer', agent: null, focus: 'ESG strategy and reporting',
    triggers: ['Customers or investors asking for ESG data', 'Reporting rules coming in', 'Energy costs'],
    deliverables: ['ESG baseline', 'Reduction roadmap', 'Reporting pack'], kpis: ['Emissions baseline', 'Targets on track', 'Reporting deadlines met'] },
];
export const ROLE_IDS = FRACTIONAL_ROLES.map((r) => r.id);
export const roleById = (id: string) => FRACTIONAL_ROLES.find((r) => r.id === id) ?? null;

export interface EngagementModel { id: string; label: string; time: string; hoursPerWeek: number; minUsd: number; maxUsd: number; months: string }

/** SIXXAB's starting ranges for proposals, to be tested with the first clients. Each CxO agrees the final fee. */
export const ENGAGEMENT_MODELS: EngagementModel[] = [
  { id: 'advisory', label: 'Advisory', time: '2 to 4 hours a week', hoursPerWeek: 3, minUsd: 2000, maxUsd: 4000, months: '6 to 12 months' },
  { id: 'fractional', label: 'Fractional', time: 'About 1 day a week', hoursPerWeek: 8, minUsd: 4000, maxUsd: 8000, months: '6 to 12 months' },
  { id: 'embedded', label: 'Embedded', time: 'About 2 days a week', hoursPerWeek: 16, minUsd: 8000, maxUsd: 12000, months: '6 to 12 months' },
  { id: 'interim', label: 'Interim', time: '3 to 4 days a week', hoursPerWeek: 28, minUsd: 12000, maxUsd: 20000, months: '3 to 9 months' },
  { id: 'sprint', label: 'Sprint', time: 'Fixed scope, 4 to 8 weeks', hoursPerWeek: 20, minUsd: 5000, maxUsd: 15000, months: 'One-off' },
];
export const MODEL_IDS = ENGAGEMENT_MODELS.map((m) => m.id);
export const modelById = (id: string) => ENGAGEMENT_MODELS.find((m) => m.id === id) ?? null;

/** The plan's goal: 3 to 5 clients and $10k to $20k a month. A goal, never a promise. */
export const PRACTICE_GOAL = { minClients: 3, maxClients: 5, minMonthlyUsd: 10_000, maxMonthlyUsd: 20_000 } as const;
export const MAX_ACTIVE_CLIENTS = 5;
export const MAX_BADGES = 3;
export const DEFAULT_HEAD_OF_COACHING = 'Sunil Kattikar';

/** The six phases, named for the SIXXAB stages, with the certification each one ends on. */
export const PRACTICE_PHASES: { id: string; n: number; label: string; goal: string; gate: Certification | null }[] = [
  { id: 'startup', n: 1, label: 'Startup', goal: 'Understand fractional work', gate: null },
  { id: 'struggle', n: 2, label: 'Struggle', goal: 'Build the practice', gate: 'foundation' },
  { id: 'scale', n: 3, label: 'Scale', goal: 'Win clients', gate: null },
  { id: 'success', n: 4, label: 'Success', goal: 'Deliver value', gate: 'practitioner' },
  { id: 'significance', n: 5, label: 'Significance', goal: 'Run 3 to 5 clients', gate: null },
  { id: 'sixxab', n: 6, label: 'SIXXAB', goal: 'Lead and multiply', gate: 'lead' },
];

export const LEVEL_NAME: Record<Certification, string> = {
  none: 'Not certified yet', foundation: 'Fractional CxO Foundation', practitioner: 'Certified Fractional CxO', lead: 'Senior Fractional CxO',
};

export const NEED_STATUSES = ['open', 'offered', 'filled', 'closed'] as const;
export type NeedStatus = (typeof NEED_STATUSES)[number];

export const PRACTICE_EVENTS = [
  'network.practice_profile', 'network.practice_need', 'network.practice_need_status', 'network.practice_need_offer',
  'network.practice_badge', 'network.practice_settings', 'network.practice_client_note', 'network.practice_draft',
];

// ---------- Records ----------

export interface PracticeProfile {
  memberId: string; primaryRole: string; secondaryRoles: string[]; models: string[]; niche: string; idealClient: string;
  targetClients: number; targetMonthlyUsd: number; plannedFeeUsd: number; updatedAt: string;
}

export interface PracticeNeed {
  id: string; title: string; client: string; dealId: string | null; leadId: string | null; role: string; model: string;
  monthlyFeeUsd: number; months: number; industry: string; region: string; brief: string; startBy: string;
  source: Source; sourcedBy: string | null; preferredMemberId: string | null;
  status: NeedStatus; requestId: string | null; offeredTo: string | null; offeredAt: string | null; createdAt: string; by: string;
}

export interface PracticeDraft { id: string; memberId: string; clientKey: string; kind: string; title: string; text: string; at: string }

export interface PracticeState {
  settings: { headOfCoaching: string; aiDailyCap: number };
  profiles: Record<string, PracticeProfile>;
  needs: PracticeNeed[];
  badges: Record<string, string[]>;
  /** Client notes for the personal agent, by `${memberId}:${clientKey}`. */
  notes: Record<string, string>;
  drafts: PracticeDraft[];
}

// ---------- Input cleaning ----------

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const longText = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown, min: number, max: number, dflt: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const ord = (c: Certification) => CERTIFICATIONS.indexOf(c);

async function record(store: Store, orgId: string, by: string, action: string, detail: Record<string, unknown>) {
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action, taskId: null, detail });
}

export function cleanPracticeProfile(memberId: string, input: Record<string, unknown>): PracticeProfile {
  const primaryRole = ROLE_IDS.includes(String(input.primaryRole)) ? String(input.primaryRole) : '';
  if (!primaryRole) throw new NetworkError('Pick the seat you want to fill first (for example CTO or CFO)');
  const secondaryRoles = (Array.isArray(input.secondaryRoles) ? input.secondaryRoles : []).map(String)
    .filter((r, i, a) => ROLE_IDS.includes(r) && r !== primaryRole && a.indexOf(r) === i).slice(0, 2);
  const models = (Array.isArray(input.models) ? input.models : []).map(String).filter((m, i, a) => MODEL_IDS.includes(m) && a.indexOf(m) === i);
  return {
    memberId, primaryRole, secondaryRoles, models: models.length ? models : ['fractional'], niche: text(input.niche, 160), idealClient: longText(input.idealClient, 600),
    targetClients: Math.round(num(input.targetClients, 1, MAX_ACTIVE_CLIENTS, 4)),
    targetMonthlyUsd: Math.round(num(input.targetMonthlyUsd, 1000, 100_000, 15_000)),
    plannedFeeUsd: Math.round(num(input.plannedFeeUsd, 500, 50_000, 5_000)), updatedAt: nowIso(),
  };
}

// ---------- Reducer ----------

export function computePractice(events: AuditEvent[]): PracticeState {
  const s: PracticeState = { settings: { headOfCoaching: DEFAULT_HEAD_OF_COACHING, aiDailyCap: 30 }, profiles: {}, needs: [], badges: {}, notes: {}, drafts: [] };
  const needs = new Map<string, PracticeNeed>();
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    switch (e.action) {
      case 'network.practice_settings':
        if (typeof d.headOfCoaching === 'string' && d.headOfCoaching) s.settings.headOfCoaching = d.headOfCoaching;
        if (Number.isFinite(d.aiDailyCap)) s.settings.aiDailyCap = d.aiDailyCap;
        break;
      case 'network.practice_profile':
        if (d.profile?.memberId) s.profiles[d.profile.memberId] = d.profile as PracticeProfile;
        break;
      case 'network.practice_need':
        if (d.need?.id) needs.set(d.need.id, { ...(d.need as PracticeNeed) });
        break;
      case 'network.practice_need_status': {
        const n = needs.get(d.needId);
        if (n && (NEED_STATUSES as readonly string[]).includes(d.status)) n.status = d.status;
        break;
      }
      case 'network.practice_need_offer': {
        const n = needs.get(d.needId);
        if (n) { n.status = 'offered'; n.requestId = d.requestId ?? null; n.offeredTo = d.memberId ?? null; n.offeredAt = e.at; }
        break;
      }
      case 'network.practice_badge': {
        const cur = new Set(s.badges[d.memberId] ?? []);
        if (d.grant) cur.add(d.role); else cur.delete(d.role);
        s.badges[d.memberId] = [...cur];
        break;
      }
      case 'network.practice_client_note':
        s.notes[`${d.memberId}:${d.clientKey}`] = String(d.notes ?? '');
        break;
      case 'network.practice_draft':
        if (d.draft?.id) s.drafts.push(d.draft as PracticeDraft);
        break;
    }
  }
  s.needs = [...needs.values()];
  return s;
}

export async function loadPractice(store: Store, orgId: string): Promise<PracticeState> {
  return computePractice(await store.listAuditByActions(orgId, PRACTICE_EVENTS));
}

/** Folds the network's offers into each need: an accepted offer fills it; a declined or withdrawn one opens it again. */
export function liveNeeds(practice: PracticeState, net: Pick<NetworkState, 'offers'>): PracticeNeed[] {
  return practice.needs.map((n) => {
    if (n.status !== 'offered' || !n.requestId) return n;
    const o = net.offers.filter((x) => x.requestId === n.requestId && x.memberId === n.offeredTo).at(-1);
    if (o?.status === 'accepted') return { ...n, status: 'filled' as NeedStatus };
    if (o && (o.status === 'declined' || o.status === 'withdrawn')) return { ...n, status: 'open' as NeedStatus };
    return n;
  });
}

// ---------- Money: the goal math ----------

export const takeHome = (monthlyFeeUsd: number, source: Source) => Math.round(monthlyFeeUsd * (1 - (TAKE_RATES[source] ?? TAKE_RATES.sixxab)));

export interface GoalMath {
  clients: number; monthlyFeesUsd: number; takeHomeUsd: number; targetMonthlyUsd: number; targetClients: number;
  gapUsd: number; moreClientsNeeded: number; onTrack: boolean;
}

/** What a member's clients add up to against their goal, and how many more clients at their planned fee close the gap. */
export function goalMath(clients: { monthlyFeeUsd: number; source: Source }[], profile: Pick<PracticeProfile, 'targetMonthlyUsd' | 'targetClients' | 'plannedFeeUsd'> | null): GoalMath {
  const targetMonthlyUsd = profile?.targetMonthlyUsd ?? PRACTICE_GOAL.minMonthlyUsd;
  const targetClients = profile?.targetClients ?? PRACTICE_GOAL.minClients;
  const monthlyFeesUsd = clients.reduce((n, c) => n + c.monthlyFeeUsd, 0);
  const take = clients.reduce((n, c) => n + takeHome(c.monthlyFeeUsd, c.source), 0);
  const gapUsd = Math.max(0, targetMonthlyUsd - take);
  const perClient = takeHome(profile?.plannedFeeUsd ?? 5_000, 'sixxab');
  const room = Math.max(0, MAX_ACTIVE_CLIENTS - clients.length);
  const moreClientsNeeded = gapUsd <= 0 ? 0 : Math.min(room, Math.ceil(gapUsd / Math.max(1, perClient)));
  return { clients: clients.length, monthlyFeesUsd, takeHomeUsd: take, targetMonthlyUsd, targetClients, gapUsd, moreClientsNeeded, onTrack: gapUsd <= 0 };
}

// ---------- Clients ----------

export interface PracticeClient {
  needId: string; requestId: string; title: string; client: string; role: string; model: string; monthlyFeeUsd: number; months: number;
  source: Source; takeHomeUsd: number; since: string;
}

/** A member's practice clients: needs whose offer they accepted. */
export function practiceClients(practice: PracticeState, net: Pick<NetworkState, 'offers'>, memberId: string): PracticeClient[] {
  const out: PracticeClient[] = [];
  for (const n of liveNeeds(practice, net)) {
    if (n.status !== 'filled' || n.offeredTo !== memberId || !n.requestId) continue;
    const o = net.offers.find((x) => x.requestId === n.requestId && x.memberId === memberId && x.status === 'accepted');
    out.push({
      needId: n.id, requestId: n.requestId, title: n.title, client: n.client, role: n.role, model: n.model, monthlyFeeUsd: n.monthlyFeeUsd, months: n.months,
      source: n.source, takeHomeUsd: takeHome(n.monthlyFeeUsd, n.source), since: o?.repliedAt ?? n.offeredAt ?? n.createdAt,
    });
  }
  return out;
}

export function clientCount(practice: PracticeState, net: Pick<NetworkState, 'offers'>, memberId: string): number {
  return practiceClients(practice, net, memberId).length;
}

// ---------- Ranking ----------

export const RANK_WEIGHTS = { badge: 35, seat: 15, certification: 15, industry: 10, capacity: 10, region: 5, rating: 5, brought: 5 } as const;

export interface Ranked { memberId: string; name: string; score: number; eligible: boolean; blocked?: string; reasons: string[] }

/** Ranks active members for a need. Hard filters first, then a 0-100 score. A person picks; nothing is offered here. */
export function rankForNeed(need: PracticeNeed, net: Pick<NetworkState, 'members' | 'offers' | 'requests'>, practice: PracticeState): Ranked[] {
  const out: Ranked[] = [];
  for (const m of net.members) {
    if (m.status !== 'active') continue;
    const r = scoreForNeed(m, need, net, practice);
    out.push({ memberId: m.id, name: m.name, ...r });
  }
  return out.sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score).slice(0, 12);
}

function scoreForNeed(m: Member, need: PracticeNeed, net: Pick<NetworkState, 'offers' | 'requests'>, practice: PracticeState): Omit<Ranked, 'memberId' | 'name'> {
  const no = (blocked: string) => ({ score: 0, eligible: false, blocked, reasons: [] as string[] });
  const brought = need.preferredMemberId === m.id;
  if (!m.available) return no('not available');
  const client = need.client.trim().toLowerCase();
  if (client && m.conflicts.some((c) => c.trim() && sameClient(c, need.client))) return no('declared a conflict with this client');
  const n = clientCount(practice, net, m.id);
  if (n >= MAX_ACTIVE_CLIENTS) return no(`already has ${n} clients`);
  if (ord(m.certification) < ord('practitioner') && !(brought && ord(m.certification) >= ord('foundation'))) return no(`needs ${LEVEL_NAME.practitioner}`);
  const badges = practice.badges[m.id] ?? [];
  const prof = practice.profiles[m.id];
  const W = RANK_WEIGHTS;
  const reasons: string[] = [];
  const badge = badges.includes(need.role) ? 1 : 0;
  if (badge) reasons.push(`badge: ${roleById(need.role)?.title ?? need.role}`);
  const seat = prof?.primaryRole === need.role ? 1 : prof?.secondaryRoles.includes(need.role) ? 0.5 : 0;
  if (seat === 1) reasons.push('this is their main seat');
  else if (seat) reasons.push('a second seat they offer');
  const cert = m.certification === 'lead' ? 1 : m.certification === 'practitioner' ? 0.7 : 0.2;
  reasons.push(LEVEL_NAME[m.certification]);
  const industry = !need.industry ? 0.5 : m.industries.includes(need.industry) ? 1 : 0;
  if (industry === 1) reasons.push(`${need.industry} experience`);
  const capacity = 1 - n / MAX_ACTIVE_CLIENTS;
  reasons.push(`${n} of ${MAX_ACTIVE_CLIENTS} clients now`);
  const region = !need.region ? 0.5 : m.country === need.region ? 1 : 0;
  const rating = m.rating ? (m.rating - 1) / 4 : 0.6;
  if (brought) reasons.push('brought this client');
  const score = Math.round(W.badge * badge + W.seat * seat + W.certification * cert + W.industry * industry + W.capacity * capacity + W.region * region + W.rating * rating + W.brought * (brought ? 1 : 0));
  return { score: Math.max(1, Math.min(100, score)), eligible: true, reasons };
}

// ---------- Writes ----------

export async function savePracticeProfile(store: Store, orgId: string, memberId: string, input: Record<string, unknown>): Promise<PracticeProfile> {
  const net = await loadNetwork(store, orgId);
  if (!net.members.some((m) => m.id === memberId)) throw new NetworkError('Apply to the CxO Network first');
  const profile = cleanPracticeProfile(memberId, input);
  await record(store, orgId, memberId, 'network.practice_profile', { profile, summary: `Practice plan saved: ${roleById(profile.primaryRole)?.title}` });
  return profile;
}

export interface NeedInput {
  title?: unknown; client?: unknown; dealId?: unknown; leadId?: unknown; role?: unknown; model?: unknown; monthlyFeeUsd?: unknown; months?: unknown;
  industry?: unknown; region?: unknown; brief?: unknown; startBy?: unknown;
}

function cleanNeed(input: NeedInput) {
  const role = ROLE_IDS.includes(String(input.role)) ? String(input.role) : '';
  if (!role) throw new NetworkError('Pick the seat this client needs');
  const model = MODEL_IDS.includes(String(input.model)) ? String(input.model) : 'fractional';
  const client = text(input.client, 120);
  if (!client) throw new NetworkError('Add the client or company name');
  const monthlyFeeUsd = Math.round(num(input.monthlyFeeUsd, 0, 100_000, 0));
  if (monthlyFeeUsd <= 0) throw new NetworkError('Add the monthly fee in dollars');
  return {
    title: text(input.title, 120) || `${roleById(role)!.title} for ${client}`, client, role, model, monthlyFeeUsd,
    months: Math.round(num(input.months, 1, 24, model === 'sprint' ? 2 : 6)),
    industry: (NETWORK_INDUSTRIES as readonly string[]).includes(String(input.industry)) ? String(input.industry) : '',
    region: ['US', 'IN'].includes(String(input.region).toUpperCase()) ? String(input.region).toUpperCase() : '',
    brief: longText(input.brief, 2000), startBy: /^\d{4}-\d{2}-\d{2}$/.test(String(input.startBy ?? '')) ? String(input.startBy) : '',
    dealId: text(input.dealId, 80) || null, leadId: text(input.leadId, 80) || null,
  };
}

/** The Head of Coaching adds a seat a SIXXAB client needs (from a CRM deal, a consulting lead or by hand). */
export async function addNeed(store: Store, orgId: string, input: NeedInput, by: string): Promise<PracticeNeed> {
  const c = cleanNeed(input);
  const practice = await loadPractice(store, orgId);
  if (c.dealId && practice.needs.some((n) => n.dealId === c.dealId && n.role === c.role && n.status !== 'closed')) throw new NetworkError('This deal already has an open need for that seat');
  const need: PracticeNeed = { id: newId(), ...c, source: 'sixxab', sourcedBy: null, preferredMemberId: null, status: 'open', requestId: null, offeredTo: null, offeredAt: null, createdAt: nowIso(), by };
  await record(store, orgId, by, 'network.practice_need', { need, summary: `Fractional need: ${need.title} ($${need.monthlyFeeUsd.toLocaleString('en-US')}/mo)` });
  return need;
}

/**
 * A member logs a client they brought. A client SIXXAB already talks to, or one the member met through SIXXAB, stays
 * SIXXAB-sourced and is refused here. Otherwise it goes into the CRM as the member's referral and opens as their need.
 */
export async function bringClient(store: Store, orgId: string, memberId: string, input: NeedInput & { contact?: unknown; contactEmail?: unknown }): Promise<PracticeNeed> {
  const net = await loadNetwork(store, orgId);
  const me = net.members.find((m) => m.id === memberId);
  if (!me || me.status !== 'active') throw new NetworkError('Only active members can bring in a client');
  const c = cleanNeed(input);
  const crm = await loadCrm(store, orgId);
  const known = crm.contacts.find((x) => x.stage !== 'lost' && sameClient(x.company || x.name, c.client));
  if (known) throw new NetworkError(`SIXXAB is already talking to ${known.company || known.name}, so it stays SIXXAB-sourced. Ask the Head of Coaching if you'd like to lead it.`);
  const hit = clientConflict(protectedClients(net, memberId), c.client);
  if (hit) throw new NetworkError(`${hit.client} came to you through SIXXAB, so under the partner terms it stays SIXXAB-sourced until ${hit.until.slice(0, 10)}.`);
  const dealId = await addNewContact(store, orgId, {
    name: text(input.contact, 120) || c.client, company: c.client, email: text(input.contactEmail, 160), source: 'referral',
    sourceDetail: `Fractional CxO: ${me.name}`, value: c.monthlyFeeUsd * c.months, notes: c.brief, niche: c.industry,
  }, memberId, `${me.name} brought in ${c.client} for a fractional ${roleById(c.role)!.label} seat`);
  const need: PracticeNeed = {
    id: newId(), ...c, dealId, source: 'member', sourcedBy: memberId, preferredMemberId: memberId, status: 'open', requestId: null, offeredTo: null, offeredAt: null, createdAt: nowIso(), by: memberId,
  };
  await record(store, orgId, memberId, 'network.practice_need', { need, summary: `${me.name} brought a fractional client: ${need.title}` });
  return need;
}

export async function setNeedStatus(store: Store, orgId: string, needId: string, status: 'open' | 'closed', by: string): Promise<void> {
  const practice = await loadPractice(store, orgId);
  const n = practice.needs.find((x) => x.id === needId);
  if (!n) throw new NetworkError('Need not found');
  if (!['open', 'closed'].includes(status)) throw new NetworkError('A need can only be opened again or closed');
  await record(store, orgId, by, 'network.practice_need_status', { needId, status, summary: `${n.title}: ${status}` });
}

/**
 * A person's Offer press: opens a network staffing request for the seat, approves a one-person team and sends that
 * member the offer in the member app. Uses the existing network flow so splits, payouts and the non-solicit rule apply.
 */
export async function offerNeed(store: Store, orgId: string, needId: string, memberId: string, by: string): Promise<{ requestId: string }> {
  const practice = await loadPractice(store, orgId);
  let net = await loadNetwork(store, orgId);
  const need = liveNeeds(practice, net).find((x) => x.id === needId);
  if (!need) throw new NetworkError('Need not found');
  if (need.status !== 'open') throw new NetworkError(need.status === 'offered' ? 'This seat is already offered; wait for the answer' : `This need is ${need.status}`);
  const ranked = rankForNeed(need, net, practice).find((r) => r.memberId === memberId)
    ?? (() => { const m = net.members.find((x) => x.id === memberId); return m ? { memberId, name: m.name, ...scoreForNeed(m, need, net, practice) } : null; })();
  if (!ranked) throw new NetworkError('Pick an active member');
  if (!ranked.eligible) throw new NetworkError(`${ranked.name} can't take this seat: ${ranked.blocked}`);
  // A declined earlier offer leaves its request open; cancel it so the books stay clean.
  if (need.requestId) {
    const old = net.requests.find((r) => r.id === need.requestId);
    if (old && ['open', 'proposed', 'offered'].includes(old.status)) await setRequestStatus(store, orgId, old.id, 'cancelled', by);
  }
  const model = modelById(need.model)!;
  const req = await createRequest(store, orgId, {
    title: need.title, client: need.client, dealId: need.dealId, industry: need.industry,
    brief: `${roleById(need.role)!.title}, ${model.label.toLowerCase()} (${model.time}), $${need.monthlyFeeUsd.toLocaleString('en-US')} a month for ${need.months} month${need.months === 1 ? '' : 's'}.${need.brief ? `\n\n${need.brief}` : ''}`,
    roles: [{ role: 'lead', count: 1, hoursPerWeek: model.hoursPerWeek }], budgetUsd: need.monthlyFeeUsd * need.months, weeks: Math.min(104, need.months * 4),
    source: need.source, sourcedBy: need.sourcedBy, requiredCertification: 'none', regions: [], startBy: need.startBy,
  }, by);
  net = await loadNetwork(store, orgId);
  const match = net.matches.filter((m) => m.requestId === req.id).at(-1);
  if (!match) throw new NetworkError('The network could not open the request; try again');
  const seat = [{ memberId, role: 'lead' as const, hoursPerWeek: model.hoursPerWeek }];
  if (match.status === 'proposed') await decideMatch(store, orgId, match.id, { approve: true, team: seat }, by);
  else if (!(match.team.length === 1 && match.team[0].memberId === memberId)) {
    await setRequestStatus(store, orgId, req.id, 'cancelled', by);
    throw new NetworkError('The matcher approved a different team by itself; set the network_match gate back to L2 and offer again');
  }
  await sendOffers(store, orgId, match.id, by);
  await record(store, orgId, by, 'network.practice_need_offer', { needId, requestId: req.id, memberId, summary: `Offered ${need.title} to ${ranked.name}` });
  return { requestId: req.id };
}

export async function setBadge(store: Store, orgId: string, memberId: string, role: string, grant: boolean, by: string): Promise<void> {
  const [net, practice] = await Promise.all([loadNetwork(store, orgId), loadPractice(store, orgId)]);
  const m = net.members.find((x) => x.id === memberId);
  if (!m) throw new NetworkError('Member not found');
  if (!ROLE_IDS.includes(role)) throw new NetworkError('Pick a role');
  const have = practice.badges[memberId] ?? [];
  if (grant && !have.includes(role) && have.length >= MAX_BADGES) throw new NetworkError(`A CxO can hold up to ${MAX_BADGES} role badges`);
  if (grant && ord(m.certification) < ord('foundation')) throw new NetworkError(`${m.name} needs ${LEVEL_NAME.foundation} before a role badge`);
  await record(store, orgId, by, 'network.practice_badge', { memberId, role, grant, summary: `${grant ? 'Granted' : 'Removed'} ${roleById(role)!.title} badge for ${m.name}` });
}

export async function saveSettings(store: Store, orgId: string, input: { headOfCoaching?: unknown; aiDailyCap?: unknown }, by: string): Promise<void> {
  const headOfCoaching = text(input.headOfCoaching, 80);
  const detail: Record<string, unknown> = { summary: 'Practice settings saved' };
  if (headOfCoaching) detail.headOfCoaching = headOfCoaching;
  if (input.aiDailyCap !== undefined) detail.aiDailyCap = Math.round(num(input.aiDailyCap, 0, 200, 30));
  await record(store, orgId, by, 'network.practice_settings', detail);
}

/** The client keys a member may write notes and drafts for: their practice clients and "practice" for their own plan. */
export function memberClientKeys(practice: PracticeState, net: Pick<NetworkState, 'offers'>, memberId: string): string[] {
  return ['practice', ...practiceClients(practice, net, memberId).map((c) => c.needId)];
}

export async function saveClientNote(store: Store, orgId: string, memberId: string, clientKey: string, notes: unknown): Promise<void> {
  const [net, practice] = await Promise.all([loadNetwork(store, orgId), loadPractice(store, orgId)]);
  if (!memberClientKeys(practice, net, memberId).includes(clientKey)) throw new NetworkError('That client is not on your practice');
  await record(store, orgId, memberId, 'network.practice_client_note', { memberId, clientKey, notes: longText(notes, 6000), summary: 'Client notes saved' });
}

export async function saveDraft(store: Store, orgId: string, memberId: string, clientKey: string, kind: string, title: string, body: string): Promise<PracticeDraft> {
  const draft: PracticeDraft = { id: newId(), memberId, clientKey, kind: text(kind, 40), title: text(title, 160), text: longText(body, 12_000), at: nowIso() };
  await record(store, orgId, memberId, 'network.practice_draft', { draft, summary: `Draft saved: ${draft.title}` });
  return draft;
}

// ---------- Views ----------

export interface MemberPractice {
  profile: PracticeProfile | null; badges: string[]; level: string; clients: PracticeClient[]; goal: GoalMath;
  brought: PracticeNeed[]; notes: Record<string, string>; drafts: PracticeDraft[]; headOfCoaching: string;
}

export function memberPractice(practice: PracticeState, net: NetworkState, memberId: string): MemberPractice {
  const m = net.members.find((x) => x.id === memberId);
  const clients = practiceClients(practice, net, memberId);
  const profile = practice.profiles[memberId] ?? null;
  const notes: Record<string, string> = {};
  for (const [k, v] of Object.entries(practice.notes)) if (k.startsWith(`${memberId}:`)) notes[k.slice(memberId.length + 1)] = v;
  return {
    profile, badges: practice.badges[memberId] ?? [], level: LEVEL_NAME[m?.certification ?? 'none'], clients, goal: goalMath(clients, profile),
    brought: liveNeeds(practice, net).filter((n) => n.sourcedBy === memberId && n.status !== 'filled'),
    notes, drafts: practice.drafts.filter((d) => d.memberId === memberId).slice(-20).reverse(), headOfCoaching: practice.settings.headOfCoaching,
  };
}

export interface AdminPracticeRow { memberId: string; name: string; level: string; badges: string[]; primaryRole: string; clients: number; takeHomeUsd: number; targetMonthlyUsd: number }

export interface AdminPractice {
  settings: PracticeState['settings'];
  needs: (PracticeNeed & { ranked: Ranked[]; offeredName: string | null })[];
  practices: AdminPracticeRow[];
  metrics: { openNeeds: number; offered: number; filled: number; monthlyFeesUsd: number; cxosWithClients: number; atGoal: number };
}

export function adminPractice(practice: PracticeState, net: NetworkState): AdminPractice {
  const needs = liveNeeds(practice, net);
  const name = (id: string | null) => (id ? net.members.find((m) => m.id === id)?.name ?? null : null);
  const practices: AdminPracticeRow[] = net.members.filter((m) => m.status === 'active').map((m) => {
    const clients = practiceClients(practice, net, m.id);
    const g = goalMath(clients, practice.profiles[m.id] ?? null);
    return {
      memberId: m.id, name: m.name, level: LEVEL_NAME[m.certification], badges: practice.badges[m.id] ?? [], primaryRole: practice.profiles[m.id]?.primaryRole ?? '',
      clients: clients.length, takeHomeUsd: g.takeHomeUsd, targetMonthlyUsd: g.targetMonthlyUsd,
    };
  });
  return {
    settings: practice.settings,
    needs: needs.slice().reverse().map((n) => ({ ...n, ranked: n.status === 'open' ? rankForNeed(n, net, practice) : [], offeredName: name(n.offeredTo) })),
    practices,
    metrics: {
      openNeeds: needs.filter((n) => n.status === 'open').length, offered: needs.filter((n) => n.status === 'offered').length, filled: needs.filter((n) => n.status === 'filled').length,
      monthlyFeesUsd: needs.filter((n) => n.status === 'filled').reduce((s, n) => s + n.monthlyFeeUsd, 0),
      cxosWithClients: practices.filter((p) => p.clients > 0).length, atGoal: practices.filter((p) => p.clients > 0 && p.takeHomeUsd >= p.targetMonthlyUsd).length,
    },
  };
}

export const PRACTICE_VOCAB = {
  roles: FRACTIONAL_ROLES, models: ENGAGEMENT_MODELS, phases: PRACTICE_PHASES, levels: LEVEL_NAME, goal: PRACTICE_GOAL, takeRates: TAKE_RATES,
  maxClients: MAX_ACTIVE_CLIENTS, maxBadges: MAX_BADGES,
};
