// Growth engine phases 2 and 3: the paid assessment, the options builder, the client's pick-and-sign page, milestone
// billing in test mode, and payout batches tied to accepted milestones. It sits between consulting lead assignment
// (phase 1, consulting.ts) and the network's staffing and payouts (network.ts).
//
// The flow:
// 1. Whoever runs the lead (the member who accepted it, or a person at SIXXAB) writes the assessment: the current state
//    of the client's business, technology, spending, process and people, plus a few numbers (manual hours, hourly cost,
//    tool spend). The fixed-price assessment fee ($1,500 or ₹25,000) is quoted, waived or recorded as paid, and a paid
//    fee is credited against the project's first milestone.
// 2. The Solution Architect and Pricing agents draft three options (Lean, Balanced, Transform) with price, monthly
//    saving, payback and an optional Run retainer. A person edits them and shares the proposal (gate network_proposal,
//    never above L2). Nothing is emailed: the person copies the client link and sends it themselves.
// 3. The client opens the link, picks an option (with a Run retainer and outcome-based pricing if offered), types their
//    name and signs. A person countersigns (gate network_contract, always L1): that opens the staffing request (the
//    matcher proposes a pod as usual) and the milestone plan: 40/40/20, or 50/50 under $5,000, plus a 20% outcome share
//    when the client chose outcome-based pricing.
// 4. A person sends each milestone invoice (gate network_invoice, money, never above L2). Billing runs in TEST MODE
//    ONLY: a Stripe Checkout or Razorpay payment link in test mode, or a payment a person records with its reference
//    after it was paid outside SIXXAB. Live keys are refused here, so no real money moves through this code.
// 5. The engagement lead marks a milestone delivered; the client reviews it on their page; a person signs it off (gate
//    network_qa, always a person) or sends it back for rework.
// 6. A paid and accepted milestone gets its own payout batch from the live split. A person approves every batch and pays
//    outside SIXXAB, exactly as before. Run retainer months pay the pod 30% of the fee.
//
// Every record is an append-only audit event in the network home. No schema change.
import { newId, nowIso, type Store } from './store.js';
import { computeLeadDesk, LEAD_EVENTS, OBJECTIVE_LABEL, type ConsultingLead, type LeadDesk, type LeadObjective } from './consulting.js';
import {
  NETWORK_EVENTS, NETWORK_INDUSTRIES, NetworkError, computeNetwork, computeSplit, createRequest, preparePayout,
  type NetworkState, type PayoutBatch, type PayoutLine, type Role, type RoleNeed, type Source,
} from './network.js';
import { paymentSetup, type PayEnv } from './payments.js';
import type { AuditEvent } from './types.js';

// ---------- Vocabulary ----------

export const ASSESSMENT_FEE = { USD: 1_500, INR: 25_000 } as const;
export const AREAS = ['business', 'technology', 'spending', 'process', 'people'] as const;
export type Area = (typeof AREAS)[number];
export const AREA_LABEL: Record<Area, string> = {
  business: 'Business: goals, customers, what is changing',
  technology: 'Technology: the tools and systems in use today',
  spending: 'Spending: what they pay for tools, people and outside help',
  process: 'Process: the workflows that are slow, manual or error-prone',
  people: 'People: who does the work, skills and appetite for change',
};
export type Currency = 'USD' | 'INR';

/** Hourly rates the options are priced from, in US dollars. India pricing uses IN_PRICE_FACTOR of the dollar price. */
export const ROLE_RATE_USD: Record<Role, number> = { lead: 150, specialist: 110, associate: 45 };
export const IN_PRICE_FACTOR = 0.35;
export const OPTION_KEYS = ['lean', 'balanced', 'transform'] as const;
export type OptionKey = (typeof OPTION_KEYS)[number];

interface Shape { label: string; scope: string; weeks: number; roles: RoleNeed[]; automate: number; toolCut: number }
export const OPTION_SHAPES: Record<OptionKey, Shape> = {
  lean: {
    label: 'Lean', weeks: 3, automate: 0.3, toolCut: 0.1,
    scope: 'Fix the single biggest gap with one AI agent, set up and handed over in three weeks.',
    roles: [{ role: 'lead', count: 1, hoursPerWeek: 6 }, { role: 'associate', count: 1, hoursPerWeek: 15 }],
  },
  balanced: {
    label: 'Balanced', weeks: 5, automate: 0.55, toolCut: 0.2,
    scope: 'Automate the top three workflows with AI agents connected to your CRM, with training for the team.',
    roles: [{ role: 'lead', count: 1, hoursPerWeek: 5 }, { role: 'specialist', count: 1, hoursPerWeek: 10 }, { role: 'associate', count: 1, hoursPerWeek: 15 }],
  },
  transform: {
    label: 'Transform', weeks: 8, automate: 0.8, toolCut: 0.3,
    scope: 'Redesign the process end to end: agents in each department, tools consolidated, dashboards and a change plan for your people.',
    roles: [{ role: 'lead', count: 1, hoursPerWeek: 6 }, { role: 'specialist', count: 2, hoursPerWeek: 10 }, { role: 'associate', count: 2, hoursPerWeek: 12 }],
  },
};

/** Milestone shares: 40/40/20, or 50/50 for projects under $5,000. */
export const MILESTONE_PLAN = { standard: [40, 40, 20], small: [50, 50], smallUnderUsd: 5_000 } as const;
/** With outcome-based pricing, this share of the fee is due only if the agreed saving is measured. */
export const OUTCOME_AT_RISK = 0.2;
/** Run retainer: about 6% of the project price a month, with a floor; the pod keeps 30% of each month's fee. */
export const RETAINER = { share: 0.06, minUsd: 300, minInr: 10_000, podShare: 0.3 } as const;

export const SOW_TERMS_VERSION = '2026-11-30-pilot';
/** The statement of work in plain words, shown on the client's page. Pilot wording: a lawyer reviews it before real clients sign. */
export const SOW_TERMS: string[] = [
  'SIXXAB delivers the option you pick, with the scope, timeline and price shown here. Any change to scope is agreed in writing first.',
  'You pay by milestone, as listed after you sign. Each invoice is due within 7 days.',
  'You review each delivered milestone. If something is not right, tell us what to change and we fix it before you accept it.',
  'If you choose outcome-based pricing, 20% of the fee is due only if the saving we agree with you up front is measured.',
  'A Run retainer, if you choose one, starts after the final milestone and can be cancelled with 30 days\' notice.',
  'Your data stays yours. SIXXAB and the people on your project keep it confidential and use it only for this work.',
  'Typing your name below is your signature. SIXXAB countersigns, and the countersigned agreement governs.',
];

// ---------- Records ----------

export interface AssessmentNumbers { manualHoursPerWeek: number; hourlyCost: number; monthlyToolSpend: number; teamSize: number; sites: number }
export type FeeStatus = 'quoted' | 'waived' | 'paid';

export interface Assessment {
  id: string;
  leadId: string | null;
  dealId: string | null;
  client: string;
  contact: string;
  region: 'US' | 'IN';
  currency: Currency;
  industry: string;
  objective: LeadObjective;
  goal: string;
  areas: Record<Area, string>;
  numbers: AssessmentNumbers;
  fee: { amount: number; status: FeeStatus; reference: string };
  source: Source;
  sourcedBy: string | null;
  /** The member who ran it, or null when a person at SIXXAB (or the client, self-serve) did. */
  runBy: string | null;
  submittedBy: string;
  submittedAt: string;
  updatedAt: string;
}

export interface ProposalOption {
  id: OptionKey; label: string; scope: string; weeks: number; roles: RoleNeed[];
  /** In the proposal's currency. */
  price: number; monthlySaving: number; paybackMonths: number | null; retainerMonthly: number;
}

export interface Signature { optionId: OptionKey; retainer: boolean; outcome: boolean; name: string; title: string; email: string; at: string; termsVersion: string }

export type ProposalStatus = 'draft' | 'sent' | 'signed' | 'countersigned' | 'declined' | 'withdrawn';

export interface Proposal {
  id: string;
  /** The client's link is /cxo/p/<token>: 128 random bits, never shown to members. */
  token: string;
  assessmentId: string;
  leadId: string | null;
  dealId: string | null;
  client: string;
  contact: string;
  region: 'US' | 'IN';
  currency: Currency;
  inrPerUsd: number;
  industry: string;
  objective: LeadObjective;
  summary: string;
  options: ProposalOption[];
  recommended: OptionKey;
  outcomeAllowed: boolean;
  /** The paid assessment fee, credited against the first milestone. */
  feeCredit: number;
  source: Source;
  sourcedBy: string | null;
  status: ProposalStatus;
  edited: boolean;
  createdAt: string;
  sentAt: string | null;
  sentBy: string | null;
  signature: Signature | null;
  requestId: string | null;
  countersignedAt: string | null;
  countersignedBy: string | null;
  closedReason: string;
}

export type MilestoneKind = 'project' | 'outcome' | 'retainer';
export type PaymentStatus = 'planned' | 'invoiced' | 'paid' | 'waived';
export type WorkStatus = 'pending' | 'delivered' | 'accepted' | 'rework';
export type PayProvider = 'stripe' | 'razorpay' | 'manual';

export interface Milestone {
  id: string;
  proposalId: string;
  requestId: string;
  seq: number;
  kind: MilestoneKind;
  label: string;
  /** In the proposal's currency, and in US dollars for payouts. */
  amount: number;
  currency: Currency;
  usd: number;
  dueBy: string;
  note: string;
  payment: PaymentStatus;
  invoice: { provider: PayProvider; url: string; ref: string; mode: 'test' | 'manual'; at: string } | null;
  paidAt: string | null;
  paidRef: string;
  /** test: confirmed by Stripe or Razorpay in test mode. recorded: a person recorded a payment made outside SIXXAB. */
  paidMode: '' | 'test' | 'recorded';
  work: WorkStatus;
  deliveredAt: string | null;
  deliveredBy: string | null;
  reworks: number;
  qa: { accept: boolean; by: string; at: string; note: string; overrunPct: number } | null;
  client: { accept: boolean; score: number; note: string; at: string } | null;
  outcomeMet: boolean | null;
  acceptedAt: string | null;
}

export interface EngineState { assessments: Assessment[]; proposals: Proposal[]; milestones: Milestone[] }

export const ENGINE_EVENTS = [
  'network.assessment', 'network.assessment_fee', 'network.proposal', 'network.proposal_send', 'network.proposal_sign', 'network.proposal_status',
  'network.proposal_countersign', 'network.milestone_add', 'network.milestone_invoice', 'network.milestone_paid', 'network.milestone_delivered',
  'network.milestone_review', 'network.milestone_client', 'network.milestone_outcome',
];

// ---------- Small helpers ----------

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const longText = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown, min: number, max: number, dflt: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const roundTo = (n: number, step: number) => Math.max(step, Math.round(n / step) * step);
const DAY_MS = 24 * 3600 * 1000;
const dateIn = (fromMs: number, days: number) => new Date(fromMs + days * DAY_MS).toISOString().slice(0, 10);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const record = (store: Store, orgId: string, by: string, action: string, detail: Record<string, unknown>, now = Date.now()) =>
  store.audit({ id: newId(), orgId, at: new Date(now).toISOString(), actor: by, action, taskId: null, detail });

const decision = (store: Store, orgId: string, by: string, gate: string, outcome: 'approved' | 'approved_with_edits' | 'rejected', agentId: string, summary: string, now = Date.now()) =>
  record(store, orgId, by, 'network.decision', { gate, outcome, agentId, summary }, now);

function token(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const toUsd = (amount: number, currency: Currency, inrPerUsd: number) => (currency === 'INR' ? Math.round((amount / Math.max(1, inrPerUsd)) * 100) / 100 : amount);

// ---------- Reducer ----------

export function computeEngine(events: AuditEvent[]): EngineState {
  const assessments = new Map<string, Assessment>();
  const proposals = new Map<string, Proposal>();
  const milestones = new Map<string, Milestone>();
  const patch = (id: string, f: (m: Milestone) => Partial<Milestone>) => {
    const m = milestones.get(id);
    if (m) milestones.set(id, { ...m, ...f(m) });
  };
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    switch (e.action) {
      case 'network.assessment':
        assessments.set(d.assessment.id, { ...d.assessment });
        break;
      case 'network.assessment_fee': {
        const a = assessments.get(d.assessmentId);
        if (a) assessments.set(a.id, { ...a, fee: { ...a.fee, status: d.status, reference: d.reference ?? '' }, updatedAt: e.at });
        break;
      }
      case 'network.proposal':
        proposals.set(d.proposal.id, { ...d.proposal });
        break;
      case 'network.proposal_send': {
        const p = proposals.get(d.proposalId);
        if (p && p.status === 'draft') proposals.set(p.id, { ...p, status: 'sent', sentAt: e.at, sentBy: e.actor });
        break;
      }
      case 'network.proposal_sign': {
        const p = proposals.get(d.proposalId);
        if (p && p.status === 'sent') proposals.set(p.id, { ...p, status: 'signed', signature: { ...d.signature, at: e.at } });
        break;
      }
      case 'network.proposal_status': {
        const p = proposals.get(d.proposalId);
        if (p && ['draft', 'sent', 'signed'].includes(p.status)) proposals.set(p.id, { ...p, status: d.status, closedReason: d.reason ?? '' });
        break;
      }
      case 'network.proposal_countersign': {
        const p = proposals.get(d.proposalId);
        if (p && p.status === 'signed') proposals.set(p.id, { ...p, status: 'countersigned', requestId: d.requestId, countersignedAt: e.at, countersignedBy: e.actor });
        for (const m of (d.milestones ?? []) as Milestone[]) milestones.set(m.id, { ...m });
        break;
      }
      case 'network.milestone_add':
        milestones.set(d.milestone.id, { ...d.milestone });
        break;
      case 'network.milestone_invoice':
        patch(d.milestoneId, (m) => (m.payment === 'planned' ? { payment: 'invoiced', invoice: { ...d.invoice, at: e.at } } : {}));
        break;
      case 'network.milestone_paid':
        patch(d.milestoneId, (m) => (m.payment === 'planned' || m.payment === 'invoiced' ? { payment: 'paid', paidAt: e.at, paidRef: d.reference ?? '', paidMode: d.mode } : {}));
        break;
      case 'network.milestone_delivered':
        patch(d.milestoneId, (m) => (m.work === 'pending' || m.work === 'rework' ? { work: 'delivered', deliveredAt: e.at, deliveredBy: e.actor, note: d.note ?? m.note } : {}));
        break;
      case 'network.milestone_client':
        patch(d.milestoneId, (m) => (m.work === 'delivered'
          ? { client: { accept: !!d.accept, score: d.score ?? 0, note: d.note ?? '', at: e.at }, ...(d.accept ? {} : { work: 'rework' as WorkStatus, reworks: m.reworks + 1 }) }
          : m.work === 'accepted' && !m.client && d.accept
            ? { client: { accept: true, score: d.score ?? 0, note: d.note ?? '', at: e.at } }
            : {}));
        break;
      case 'network.milestone_review':
        patch(d.milestoneId, (m) => (m.work === 'delivered'
          ? {
            qa: { accept: !!d.accept, by: e.actor, at: e.at, note: d.note ?? '', overrunPct: d.overrunPct ?? 0 },
            ...(d.accept ? { work: 'accepted' as WorkStatus, acceptedAt: e.at } : { work: 'rework' as WorkStatus, reworks: m.reworks + 1 }),
          }
          : {}));
        break;
      case 'network.milestone_outcome':
        patch(d.milestoneId, (m) => (m.kind === 'outcome' && m.outcomeMet === null
          ? { outcomeMet: !!d.met, work: 'accepted', acceptedAt: e.at, note: d.note ?? m.note, ...(d.met ? {} : { payment: 'waived' as PaymentStatus }) }
          : {}));
        break;
    }
  }
  return { assessments: [...assessments.values()], proposals: [...proposals.values()], milestones: [...milestones.values()] };
}

/** The network, the lead desk and the engine from one read of the network home. */
export async function loadEngine(store: Store, orgId: string, now = Date.now()): Promise<{ events: AuditEvent[]; net: NetworkState; desk: LeadDesk; engine: EngineState }> {
  const events = await store.listAuditByActions(orgId, [...NETWORK_EVENTS, ...LEAD_EVENTS, ...ENGINE_EVENTS]);
  const net = computeNetwork(events);
  return { events, net, desk: computeLeadDesk(events, net, now), engine: computeEngine(events) };
}

// ---------- Step 2: the assessment ----------

export interface AssessmentInput {
  leadId?: string | null; client?: string; contact?: string; region?: string; industry?: string; objective?: string; goal?: string;
  /** A person at SIXXAB updating a walk-in assessment (one with no lead) names it here. */
  assessmentId?: string;
  areas?: Partial<Record<Area, unknown>>; numbers?: Partial<Record<keyof AssessmentNumbers, unknown>>; chargeFee?: boolean;
}

const LEAD_RUNNING = ['accepted', 'contacted', 'findings', 'selfserve'];

/**
 * The person running the lead writes (or updates) the assessment. A member can only write it for a lead they accepted;
 * a person at SIXXAB can write it for any open lead, or for a client with no lead (a walk-in). One assessment per lead,
 * editable until its proposal is shared.
 */
export async function submitAssessment(store: Store, orgId: string, input: AssessmentInput, by: string, asMember: string | null, now = Date.now()): Promise<Assessment> {
  const { desk, engine } = await loadEngine(store, orgId, now);
  const leadId = text(input.leadId ?? '', 80) || null;
  const lead: ConsultingLead | undefined = leadId ? desk.leads.find((l) => l.id === leadId) : undefined;
  if (leadId && !lead) throw new NetworkError('Lead not found');
  if (asMember) {
    if (!lead || lead.assignment?.memberId !== asMember || !['accepted', 'contacted', 'findings'].includes(lead.status)) throw new NetworkError('You can write the assessment for a lead you accepted and are running');
  } else if (lead && !LEAD_RUNNING.includes(lead.status) && lead.status !== 'converted') {
    throw new NetworkError('Someone has to accept the lead (or it goes self-serve) before the assessment');
  }
  const walkIn = !leadId && !asMember && input.assessmentId ? engine.assessments.find((a) => a.id === input.assessmentId && !a.leadId) : undefined;
  if (!leadId && !asMember && input.assessmentId && !walkIn) throw new NetworkError('Assessment not found');
  const prev = leadId ? engine.assessments.find((a) => a.leadId === leadId) : walkIn;
  if (prev && engine.proposals.some((p) => p.assessmentId === prev.id && p.status !== 'draft' && p.status !== 'withdrawn')) throw new NetworkError('The proposal from this assessment is already with the client');
  const client = lead?.client ?? text(input.client, 120);
  if (!client) throw new NetworkError('Add the client or company name');
  const areas = Object.fromEntries(AREAS.map((k) => [k, longText(input.areas?.[k], 1500)])) as Record<Area, string>;
  if (AREAS.filter((k) => areas[k].length >= 15).length < 3) throw new NetworkError('Describe at least three of the five areas in a sentence or two each');
  const regionIn = text(input.region ?? lead?.region ?? '', 2).toUpperCase();
  const region: 'US' | 'IN' = regionIn === 'IN' ? 'IN' : 'US';
  const currency: Currency = region === 'IN' ? 'INR' : 'USD';
  const n = input.numbers ?? {};
  const numbers: AssessmentNumbers = {
    manualHoursPerWeek: Math.round(num(n.manualHoursPerWeek, 0, 2000, 0)),
    hourlyCost: Math.round(num(n.hourlyCost, 0, currency === 'INR' ? 50_000 : 1_000, currency === 'INR' ? 600 : 35)),
    monthlyToolSpend: Math.round(num(n.monthlyToolSpend, 0, 100_000_000, 0)),
    teamSize: Math.round(num(n.teamSize, 1, 100_000, 10)),
    sites: Math.round(num(n.sites, 1, 500, lead?.multiSite ? 2 : 1)),
  };
  if (!numbers.manualHoursPerWeek && !numbers.monthlyToolSpend) throw new NetworkError('Add the manual hours a week or the monthly tool spend, so the options can show a saving');
  const at = new Date(now).toISOString();
  const industry = (NETWORK_INDUSTRIES as readonly string[]).includes(String(input.industry ?? lead?.industry)) ? String(input.industry ?? lead?.industry) : lead?.industry ?? '';
  const objective = (['problem', 'opportunity', 'cost', 'automation'] as const).find((o) => o === input.objective) ?? lead?.objective ?? 'problem';
  const feeStatus: FeeStatus = prev?.fee.status === 'paid' ? 'paid' : input.chargeFee === false && !asMember ? 'waived' : prev?.fee.status ?? 'quoted';
  const a: Assessment = {
    id: prev?.id ?? newId(), leadId, dealId: lead?.dealId ?? null, client, contact: lead?.contact ?? text(input.contact, 120), region, currency, industry, objective,
    goal: longText(input.goal, 600), areas, numbers, fee: { amount: ASSESSMENT_FEE[currency], status: feeStatus, reference: prev?.fee.reference ?? '' },
    source: lead?.source ?? 'sixxab', sourcedBy: lead?.sourcedBy ?? null, runBy: asMember ?? lead?.assignment?.memberId ?? null,
    submittedBy: by, submittedAt: prev?.submittedAt ?? at, updatedAt: at,
  };
  await record(store, orgId, by, 'network.assessment', { assessment: a, summary: `${prev ? 'Updated the' : 'Wrote the'} assessment for ${client}` }, now);
  return a;
}

/** A person waives the assessment fee or records it as paid (a test payment, or one made outside SIXXAB, with its reference). */
export async function setAssessmentFee(store: Store, orgId: string, assessmentId: string, status: 'paid' | 'waived', reference: string, by: string, now = Date.now()): Promise<void> {
  const { engine } = await loadEngine(store, orgId, now);
  const a = engine.assessments.find((x) => x.id === assessmentId);
  if (!a) throw new NetworkError('Assessment not found');
  if (a.fee.status === 'paid') throw new NetworkError('The fee is already recorded as paid');
  if (status !== 'paid' && status !== 'waived') throw new NetworkError('Mark the fee paid or waived');
  if (engine.proposals.some((p) => p.assessmentId === a.id && p.status === 'countersigned')) throw new NetworkError('The project is already countersigned');
  await record(store, orgId, by, 'network.assessment_fee', { assessmentId, status, reference: text(reference, 120), summary: `Assessment fee for ${a.client}: ${status}` }, now);
}

// ---------- Step 3: the options builder ----------

/** Lean, Balanced and Transform, priced from the role hours and the client's size, with saving and payback. */
export function buildOptions(a: Pick<Assessment, 'currency' | 'numbers'>, inrPerUsd: number): ProposalOption[] {
  const factor = a.currency === 'INR' ? Math.max(1, inrPerUsd) * IN_PRICE_FACTOR : 1;
  const step = a.currency === 'INR' ? 5_000 : 250;
  const size = Math.min(2, 1 + 0.15 * Math.max(0, a.numbers.sites - 1) + (a.numbers.teamSize > 50 ? 0.25 : 0));
  const labour = a.numbers.manualHoursPerWeek * a.numbers.hourlyCost * 4.33;
  return OPTION_KEYS.map((id) => {
    const s = OPTION_SHAPES[id];
    const weekly = s.roles.reduce((n, r) => n + r.count * r.hoursPerWeek * ROLE_RATE_USD[r.role], 0);
    const price = roundTo(weekly * s.weeks * size * factor, step);
    const monthlySaving = Math.round(s.automate * labour + s.toolCut * a.numbers.monthlyToolSpend);
    const retainerMonthly = Math.max(a.currency === 'INR' ? RETAINER.minInr : RETAINER.minUsd, roundTo(price * RETAINER.share, a.currency === 'INR' ? 500 : 50));
    return {
      id, label: s.label, scope: s.scope, weeks: s.weeks, roles: s.roles.map((r) => ({ ...r })), price, monthlySaving,
      paybackMonths: monthlySaving > 0 ? Math.round((price / monthlySaving) * 10) / 10 : null, retainerMonthly,
    };
  });
}

/** The option to recommend: the quickest payback within a year that fits the client's budget, else Balanced. */
export function recommendOption(options: ProposalOption[], budget: number): OptionKey {
  const fits = options.filter((o) => o.paybackMonths !== null && o.paybackMonths <= 12 && (!budget || o.price <= budget * 1.5));
  if (!fits.length) return 'balanced';
  return [...fits].sort((x, y) => (x.paybackMonths ?? 99) - (y.paybackMonths ?? 99) || y.price - x.price)[0].id;
}

/** The agents draft the proposal from an assessment. A person edits it and shares it. */
export async function buildProposal(store: Store, orgId: string, assessmentId: string, by: string, inrPerUsd: number, now = Date.now()): Promise<Proposal> {
  const { desk, engine } = await loadEngine(store, orgId, now);
  const a = engine.assessments.find((x) => x.id === assessmentId);
  if (!a) throw new NetworkError('Assessment not found');
  if (engine.proposals.some((p) => p.assessmentId === a.id && ['draft', 'sent', 'signed', 'countersigned'].includes(p.status))) throw new NetworkError('This assessment already has a proposal');
  const rate = num(inrPerUsd, 1, 1000, 85);
  const options = buildOptions(a, rate);
  const lead = a.leadId ? desk.leads.find((l) => l.id === a.leadId) : undefined;
  const budget = lead?.budgetUsd ? (a.currency === 'INR' ? lead.budgetUsd * rate : lead.budgetUsd) : 0;
  const findings = lead?.findings ? `\n\n${lead.findings}` : '';
  const summary = `${OBJECTIVE_LABEL[a.objective]}${a.goal ? `: ${a.goal}` : ''}${findings}`.slice(0, 3000);
  const p: Proposal = {
    id: newId(), token: token(), assessmentId: a.id, leadId: a.leadId, dealId: a.dealId, client: a.client, contact: a.contact, region: a.region,
    currency: a.currency, inrPerUsd: rate, industry: a.industry, objective: a.objective, summary, options, recommended: recommendOption(options, budget),
    outcomeAllowed: options.some((o) => o.monthlySaving > 0), feeCredit: a.fee.status === 'paid' ? a.fee.amount : 0, source: a.source, sourcedBy: a.sourcedBy,
    status: 'draft', edited: false, createdAt: new Date(now).toISOString(), sentAt: null, sentBy: null, signature: null, requestId: null,
    countersignedAt: null, countersignedBy: null, closedReason: '',
  };
  await record(store, orgId, 'network-solution-architect', 'network.proposal', { proposal: p, requestedBy: by, summary: `Drafted three options for ${a.client}` }, now);
  return p;
}

export interface ProposalEdit { options?: { id?: string; price?: number; weeks?: number; scope?: string; monthlySaving?: number; retainerMonthly?: number }[]; recommended?: string; outcomeAllowed?: boolean; summary?: string }

/** A person edits a draft proposal: prices, scope, weeks, saving, retainer, the recommendation and outcome pricing. */
export async function saveProposal(store: Store, orgId: string, proposalId: string, edit: ProposalEdit, by: string, now = Date.now()): Promise<Proposal> {
  const { engine } = await loadEngine(store, orgId, now);
  const p = engine.proposals.find((x) => x.id === proposalId);
  if (!p) throw new NetworkError('Proposal not found');
  if (p.status !== 'draft') throw new NetworkError('Only a draft proposal can be edited. Withdraw it and draft a new one to change what the client sees.');
  const options = p.options.map((o) => {
    const e = edit.options?.find((x) => x.id === o.id);
    if (!e) return o;
    const price = Math.round(num(e.price, 1, 50_000_000, o.price));
    const monthlySaving = Math.round(num(e.monthlySaving, 0, 50_000_000, o.monthlySaving));
    return {
      ...o, price, weeks: Math.round(num(e.weeks, 1, 104, o.weeks)), scope: longText(e.scope, 600) || o.scope, monthlySaving,
      retainerMonthly: Math.round(num(e.retainerMonthly, 0, 10_000_000, o.retainerMonthly)), paybackMonths: monthlySaving > 0 ? Math.round((price / monthlySaving) * 10) / 10 : null,
    };
  });
  const recommended = (OPTION_KEYS as readonly string[]).includes(String(edit.recommended)) ? (edit.recommended as OptionKey) : p.recommended;
  const changed = JSON.stringify(options) !== JSON.stringify(p.options) || recommended !== p.recommended;
  const next: Proposal = {
    ...p, options, recommended, outcomeAllowed: edit.outcomeAllowed === undefined ? p.outcomeAllowed : edit.outcomeAllowed === true,
    summary: edit.summary === undefined ? p.summary : longText(edit.summary, 3000), edited: p.edited || changed,
  };
  await record(store, orgId, by, 'network.proposal', { proposal: next, summary: `Edited the proposal for ${p.client}` }, now);
  return next;
}

/** A person approves the proposal and shares it: the answer is the client's link, which the person sends themselves. */
export async function sendProposal(store: Store, orgId: string, proposalId: string, by: string, now = Date.now()): Promise<string> {
  const { engine } = await loadEngine(store, orgId, now);
  const p = engine.proposals.find((x) => x.id === proposalId);
  if (!p) throw new NetworkError('Proposal not found');
  if (p.status !== 'draft') throw new NetworkError('This proposal was already shared');
  await record(store, orgId, by, 'network.proposal_send', { proposalId, summary: `Proposal for ${p.client} shared with the client` }, now);
  await decision(store, orgId, by, 'network_proposal', p.edited ? 'approved_with_edits' : 'approved', 'network-solution-architect', `Proposal for ${p.client}`, now);
  return `/cxo/p/${p.token}`;
}

/** A person withdraws a proposal that hasn't been countersigned. */
export async function withdrawProposal(store: Store, orgId: string, proposalId: string, reason: string, by: string, now = Date.now()): Promise<void> {
  const { engine } = await loadEngine(store, orgId, now);
  const p = engine.proposals.find((x) => x.id === proposalId);
  if (!p) throw new NetworkError('Proposal not found');
  if (!['draft', 'sent', 'signed'].includes(p.status)) throw new NetworkError('This proposal is already closed or countersigned');
  await record(store, orgId, by, 'network.proposal_status', { proposalId, status: 'withdrawn', reason: text(reason, 300), summary: `Proposal for ${p.client} withdrawn` }, now);
  if (p.status === 'draft') await decision(store, orgId, by, 'network_proposal', 'rejected', 'network-solution-architect', `Proposal for ${p.client} withdrawn`, now);
}

// ---------- Step 4: the client picks and signs; a person countersigns ----------

export interface SignInput { optionId?: string; retainer?: boolean; outcome?: boolean; name?: string; title?: string; email?: string; agree?: boolean }

/** The client signs on their page. Nothing else happens until a person countersigns. */
export async function signProposal(store: Store, orgId: string, tok: string, input: SignInput, now = Date.now()): Promise<void> {
  const { engine } = await loadEngine(store, orgId, now);
  const p = engine.proposals.find((x) => x.token === tok);
  if (!p) throw new NetworkError('This proposal link is not valid');
  if (p.status !== 'sent') throw new NetworkError(p.status === 'signed' || p.status === 'countersigned' ? 'This proposal is already signed' : 'This proposal is no longer open');
  const option = p.options.find((o) => o.id === input.optionId);
  if (!option) throw new NetworkError('Pick one of the options');
  const name = text(input.name, 120);
  if (name.length < 3) throw new NetworkError('Type your full name to sign');
  const email = text(input.email, 160);
  if (!EMAIL.test(email)) throw new NetworkError('Add your email address');
  if (input.agree !== true) throw new NetworkError('Tick the box to agree to the statement of work');
  if (input.outcome === true && !p.outcomeAllowed) throw new NetworkError('Outcome-based pricing is not offered on this proposal');
  const signature: Omit<Signature, 'at'> = { optionId: option.id, retainer: input.retainer === true, outcome: input.outcome === true, name, title: text(input.title, 120), email, termsVersion: SOW_TERMS_VERSION };
  await record(store, orgId, `client:${email}`, 'network.proposal_sign', { proposalId: p.id, signature, summary: `${p.client} picked ${option.label} and signed (${name})` }, now);
}

/** The client says no on their page. */
export async function declineProposal(store: Store, orgId: string, tok: string, reason: string, now = Date.now()): Promise<void> {
  const { engine } = await loadEngine(store, orgId, now);
  const p = engine.proposals.find((x) => x.token === tok);
  if (!p) throw new NetworkError('This proposal link is not valid');
  if (p.status !== 'sent') throw new NetworkError('This proposal is no longer open');
  await record(store, orgId, 'client', 'network.proposal_status', { proposalId: p.id, status: 'declined', reason: text(reason, 300), summary: `${p.client} declined the proposal` }, now);
}

/** The milestone plan for the chosen option: 40/40/20 (50/50 under $5,000), the fee credit on the first, and the outcome share. */
export function planMilestones(p: Proposal, option: ProposalOption, sig: Pick<Signature, 'outcome'>, requestId: string, now = Date.now()): Milestone[] {
  const priceUsd = toUsd(option.price, p.currency, p.inrPerUsd);
  const outcomePart = sig.outcome ? Math.round(option.price * OUTCOME_AT_RISK) : 0;
  const base = option.price - outcomePart;
  const small = priceUsd < MILESTONE_PLAN.smallUnderUsd;
  const shares: readonly number[] = small ? MILESTONE_PLAN.small : MILESTONE_PLAN.standard;
  const labels = small ? ['Start', 'Final acceptance'] : ['Kickoff', 'Midpoint delivery', 'Final acceptance'];
  const dueDays = small ? [7, 7 * option.weeks] : [7, Math.round(3.5 * option.weeks) + 7, 7 * option.weeks + 7];
  const amounts = shares.map((s) => Math.round((base * s) / 100));
  amounts[amounts.length - 1] += base - amounts.reduce((n, x) => n + x, 0);
  const credit = Math.min(p.feeCredit, amounts[0]);
  const blank = (seq: number, kind: MilestoneKind, label: string, amount: number, due: string, note: string): Milestone => ({
    id: newId(), proposalId: p.id, requestId, seq, kind, label, amount, currency: p.currency, usd: toUsd(amount, p.currency, p.inrPerUsd), dueBy: due, note,
    payment: amount > 0 ? 'planned' : 'waived', invoice: null, paidAt: null, paidRef: '', paidMode: '', work: 'pending', deliveredAt: null, deliveredBy: null, reworks: 0,
    qa: null, client: null, outcomeMet: null, acceptedAt: null,
  });
  const out = amounts.map((amt, i) => blank(i + 1, 'project', `${labels[i]} (${shares[i]}%)`, i === 0 ? amt - credit : amt, dateIn(now, dueDays[i]),
    i === 0 && credit ? `Less the assessment fee already paid (${credit.toLocaleString('en-US')} ${p.currency})` : ''));
  if (outcomePart) out.push(blank(out.length + 1, 'outcome', `Outcome share (${Math.round(OUTCOME_AT_RISK * 100)}%)`, outcomePart, dateIn(now, dueDays[dueDays.length - 1] + 30), 'Due only if the saving agreed with you is measured'));
  return out;
}

/** A person countersigns: the staffing request opens (the matcher proposes a pod) and the milestone plan starts. */
export async function countersignProposal(store: Store, orgId: string, proposalId: string, by: string, now = Date.now()): Promise<{ requestId: string; milestones: Milestone[] }> {
  const { desk, engine } = await loadEngine(store, orgId, now);
  const p = engine.proposals.find((x) => x.id === proposalId);
  if (!p) throw new NetworkError('Proposal not found');
  if (p.status !== 'signed' || !p.signature) throw new NetworkError(p.status === 'countersigned' ? 'Already countersigned' : 'The client has to sign first');
  const option = p.options.find((o) => o.id === p.signature!.optionId)!;
  const req = await createRequest(store, orgId, {
    title: `${option.label}: ${OBJECTIVE_LABEL[p.objective]} for ${p.client}`.slice(0, 120),
    brief: `${option.scope}\n\n${p.summary}`.slice(0, 2000), client: p.client, dealId: p.dealId, industry: p.industry,
    budgetUsd: toUsd(option.price, p.currency, p.inrPerUsd), weeks: option.weeks, roles: option.roles, source: p.source,
    sourcedBy: p.source === 'member' ? p.sourcedBy : null, regions: [p.region.toLowerCase()],
  }, by);
  const milestones = planMilestones(p, option, p.signature, req.id, now);
  await record(store, orgId, by, 'network.proposal_countersign', { proposalId, requestId: req.id, milestones, summary: `Countersigned ${p.client}: ${option.label}, ${option.price.toLocaleString('en-US')} ${p.currency}` }, now);
  await decision(store, orgId, by, 'network_contract', 'approved', 'network-contract-drafter', `${p.client} countersigned`, now);
  const lead = p.leadId ? desk.leads.find((l) => l.id === p.leadId) : undefined;
  if (lead && LEAD_RUNNING.includes(lead.status)) await record(store, orgId, by, 'network.lead_status', { leadId: lead.id, status: 'converted', requestId: req.id, summary: `${lead.client} signed and became a project` }, now);
  return { requestId: req.id, milestones };
}

// ---------- Milestone billing (test mode only) ----------

export interface BillingDeps { env: PayEnv; fetchImpl?: typeof fetch; origin: string }

/** What can bill now. Live keys never bill from here: milestone billing is test mode only for the pilot. */
export function billingSetup(env: PayEnv): { stripe: boolean; razorpay: boolean; note: string } {
  const s = paymentSetup(env);
  const stripe = s.stripe.connected && s.stripe.mode === 'test';
  const razorpay = s.razorpay.connected && s.razorpay.mode === 'test';
  const live = s.stripe.mode === 'live' || s.razorpay.mode === 'live';
  return {
    stripe, razorpay,
    note: stripe || razorpay ? 'Test mode: invoices open Stripe or Razorpay test checkouts, and no real money moves.'
      : live ? 'Only live payment keys are set. Milestone billing runs in test mode only, so add test keys or record payments made outside SIXXAB.'
        : 'No test payment keys yet. You can still record a payment made outside SIXXAB with its reference.',
  };
}

async function stripeCheckout(env: PayEnv, m: Milestone, client: string, origin: string, tok: string, fetchImpl: typeof fetch): Promise<{ url: string; ref: string }> {
  const form = new URLSearchParams({
    mode: 'payment', client_reference_id: m.id, 'metadata[kind]': 'milestone', 'metadata[milestoneId]': m.id,
    'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': m.currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(Math.round(m.amount * 100)),
    'line_items[0][price_data][product_data][name]': `${client}: ${m.label}`.slice(0, 120),
    success_url: `${origin}/cxo/p/${tok}?paid=1`, cancel_url: `${origin}/cxo/p/${tok}`,
  });
  const res = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY!.trim()}`, 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString() });
  const body = (await res.json().catch(() => ({}))) as { id?: string; url?: string; error?: { message?: string } };
  if (!res.ok || !body.id || !body.url) throw new NetworkError(`Stripe test checkout failed: ${body.error?.message ?? res.status}`);
  return { url: body.url, ref: body.id };
}

const rzpAuth = (env: PayEnv) => `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID!.trim()}:${env.RAZORPAY_KEY_SECRET!.trim()}`).toString('base64')}`;

async function razorpayLink(env: PayEnv, m: Milestone, client: string, origin: string, tok: string, fetchImpl: typeof fetch): Promise<{ url: string; ref: string }> {
  const res = await fetchImpl('https://api.razorpay.com/v1/payment_links', {
    method: 'POST', headers: { authorization: rzpAuth(env), 'content-type': 'application/json' },
    body: JSON.stringify({ amount: Math.round(m.amount * 100), currency: m.currency, description: `${client}: ${m.label}`.slice(0, 120), reference_id: m.id.slice(0, 40), notes: { kind: 'milestone', milestoneId: m.id }, callback_url: `${origin}/cxo/p/${tok}?paid=1`, callback_method: 'get' }),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; short_url?: string; error?: { description?: string } };
  if (!res.ok || !body.id || !body.short_url) throw new NetworkError(`Razorpay test payment link failed: ${body.error?.description ?? res.status}`);
  return { url: body.short_url, ref: body.id };
}

/**
 * A person sends a milestone invoice. With test keys it opens a Stripe (USD) or Razorpay (INR) test checkout the client
 * pays from their page; "manual" means SIXXAB sends payment details itself and records the payment later.
 */
export async function invoiceMilestone(store: Store, orgId: string, milestoneId: string, provider: string, by: string, deps: BillingDeps, now = Date.now()): Promise<Milestone> {
  const { engine } = await loadEngine(store, orgId, now);
  const m = engine.milestones.find((x) => x.id === milestoneId);
  if (!m) throw new NetworkError('Milestone not found');
  if (m.payment !== 'planned') throw new NetworkError(m.payment === 'waived' ? 'Nothing is due on this milestone' : 'This milestone was already invoiced');
  if (m.kind === 'outcome' && m.outcomeMet !== true) throw new NetworkError('Invoice the outcome share only once the agreed saving is measured');
  const p = engine.proposals.find((x) => x.id === m.proposalId)!;
  const setup = billingSetup(deps.env);
  const fetchImpl = deps.fetchImpl ?? fetch;
  let invoice: { provider: PayProvider; url: string; ref: string; mode: 'test' | 'manual' };
  if (provider === 'stripe') {
    if (!setup.stripe) throw new NetworkError(setup.note);
    invoice = { provider: 'stripe', mode: 'test', ...(await stripeCheckout(deps.env, m, p.client, deps.origin, p.token, fetchImpl)) };
  } else if (provider === 'razorpay') {
    if (!setup.razorpay) throw new NetworkError(setup.note);
    if (m.currency !== 'INR') throw new NetworkError('Razorpay links are for rupee invoices; use Stripe for dollars');
    invoice = { provider: 'razorpay', mode: 'test', ...(await razorpayLink(deps.env, m, p.client, deps.origin, p.token, fetchImpl)) };
  } else {
    invoice = { provider: 'manual', url: '', ref: '', mode: 'manual' };
  }
  await record(store, orgId, by, 'network.milestone_invoice', { milestoneId, invoice, summary: `Invoiced ${p.client}: ${m.label} (${m.amount.toLocaleString('en-US')} ${m.currency}, ${invoice.mode === 'test' ? `${invoice.provider} test mode` : 'details sent by SIXXAB'})` }, now);
  await decision(store, orgId, by, 'network_invoice', 'approved', 'network-billing', `${p.client}: ${m.label}`, now);
  return { ...m, payment: 'invoiced', invoice: { ...invoice, at: new Date(now).toISOString() } };
}

/** Asks Stripe or Razorpay (test mode) whether the client paid, and records it if so. */
export async function checkMilestonePayment(store: Store, orgId: string, milestoneId: string, by: string, deps: BillingDeps, now = Date.now()): Promise<boolean> {
  const { engine } = await loadEngine(store, orgId, now);
  const m = engine.milestones.find((x) => x.id === milestoneId);
  if (!m) throw new NetworkError('Milestone not found');
  if (m.payment === 'paid') return true;
  if (m.payment !== 'invoiced' || !m.invoice || m.invoice.provider === 'manual') throw new NetworkError('There is no test checkout to check on this milestone');
  const setup = billingSetup(deps.env);
  const fetchImpl = deps.fetchImpl ?? fetch;
  let paid = false;
  if (m.invoice.provider === 'stripe') {
    if (!setup.stripe) throw new NetworkError(setup.note);
    const res = await fetchImpl(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(m.invoice.ref)}`, { headers: { authorization: `Bearer ${deps.env.STRIPE_SECRET_KEY!.trim()}` } });
    const body = (await res.json().catch(() => ({}))) as { payment_status?: string; livemode?: boolean };
    paid = res.ok && body.payment_status === 'paid' && body.livemode !== true;
  } else {
    if (!setup.razorpay) throw new NetworkError(setup.note);
    const res = await fetchImpl(`https://api.razorpay.com/v1/payment_links/${encodeURIComponent(m.invoice.ref)}`, { headers: { authorization: rzpAuth(deps.env) } });
    const body = (await res.json().catch(() => ({}))) as { status?: string };
    paid = res.ok && body.status === 'paid';
  }
  if (paid) await record(store, orgId, by, 'network.milestone_paid', { milestoneId, mode: 'test', reference: m.invoice.ref, summary: `${m.label}: paid in ${m.invoice.provider} test mode` }, now);
  return paid;
}

/** A person records a payment the client made outside SIXXAB (bank transfer, UPI, cheque), with its reference. */
export async function recordMilestonePayment(store: Store, orgId: string, milestoneId: string, reference: string, by: string, now = Date.now()): Promise<void> {
  const { engine } = await loadEngine(store, orgId, now);
  const m = engine.milestones.find((x) => x.id === milestoneId);
  if (!m) throw new NetworkError('Milestone not found');
  if (m.payment !== 'invoiced') throw new NetworkError(m.payment === 'paid' ? 'Already paid' : 'Send the invoice first');
  const ref = text(reference, 120);
  if (ref.length < 3) throw new NetworkError('Add the payment reference from your bank or payment app');
  await record(store, orgId, by, 'network.milestone_paid', { milestoneId, mode: 'recorded', reference: ref, summary: `${m.label}: payment recorded (${ref})` }, now);
}

// ---------- Delivery, review and acceptance ----------

/** The member leading the engagement (the accepted lead seat), if any. */
export function engagementLead(net: NetworkState, requestId: string): string | null {
  return net.offers.find((o) => o.requestId === requestId && o.role === 'lead' && o.status === 'accepted')?.memberId ?? null;
}

/** The engagement lead (or a person at SIXXAB) marks a milestone delivered. */
export async function deliverMilestone(store: Store, orgId: string, milestoneId: string, note: string, by: string, asMember: string | null, now = Date.now()): Promise<void> {
  const { net, engine } = await loadEngine(store, orgId, now);
  const m = engine.milestones.find((x) => x.id === milestoneId);
  if (!m) throw new NetworkError('Milestone not found');
  if (m.kind === 'outcome') throw new NetworkError('The outcome share is settled when the saving is measured, not delivered');
  if (asMember && engagementLead(net, m.requestId) !== asMember) throw new NetworkError('Only the engagement lead marks milestones delivered');
  if (m.work !== 'pending' && m.work !== 'rework') throw new NetworkError('This milestone is already delivered');
  await record(store, orgId, by, 'network.milestone_delivered', { milestoneId, note: text(note, 500), summary: `${m.label} delivered` }, now);
}

/** The client reviews a delivered milestone on their page: accept with a 1 to 5 score, or ask for changes. */
export async function clientReview(store: Store, orgId: string, tok: string, milestoneId: string, input: { accept?: boolean; score?: number; note?: string }, now = Date.now()): Promise<void> {
  const { engine } = await loadEngine(store, orgId, now);
  const p = engine.proposals.find((x) => x.token === tok);
  const m = p ? engine.milestones.find((x) => x.id === milestoneId && x.proposalId === p.id) : undefined;
  if (!p || !m) throw new NetworkError('This milestone is not on your proposal');
  const late = m.work === 'accepted' && !m.client;
  if (m.work !== 'delivered' && !late) throw new NetworkError('This milestone is not waiting for your review');
  const accept = input.accept === true;
  if (late && !accept) throw new NetworkError('This milestone is already signed off. Reply to your SIXXAB contact about any changes');
  const score = Math.round(num(input.score, 0, 5, 0));
  if (accept && score < 1) throw new NetworkError('Score the work from 1 to 5');
  const note = text(input.note, 600);
  if (!accept && note.length < 5) throw new NetworkError('Tell us what to change');
  await record(store, orgId, 'client', 'network.milestone_client', { milestoneId, accept, score: accept ? score : 0, note, summary: `${p.client} ${accept ? `accepted ${m.label} (${score}/5)` : `asked for changes on ${m.label}`}` }, now);
}

/** A person signs off a delivered milestone (QA) or sends it back. Overrun is the cost against budget, in percent. */
export async function reviewMilestone(store: Store, orgId: string, milestoneId: string, input: { accept?: boolean; note?: string; overrunPct?: number }, by: string, now = Date.now()): Promise<void> {
  const { engine } = await loadEngine(store, orgId, now);
  const m = engine.milestones.find((x) => x.id === milestoneId);
  if (!m) throw new NetworkError('Milestone not found');
  if (m.work !== 'delivered') throw new NetworkError('Review a milestone once it is delivered');
  const accept = input.accept === true;
  const note = text(input.note, 500);
  if (!accept && note.length < 5) throw new NetworkError('Say what needs rework');
  await record(store, orgId, by, 'network.milestone_review', { milestoneId, accept, note, overrunPct: Math.round(num(input.overrunPct, 0, 500, 0)), summary: `${m.label}: ${accept ? 'signed off' : 'sent back for rework'}` }, now);
  await decision(store, orgId, by, 'network_qa', accept ? 'approved' : 'rejected', 'network-delivery-qa', m.label, now);
}

/** A person records whether the agreed saving was measured. Met: the outcome share can be invoiced. Not met: it is waived. */
export async function recordOutcome(store: Store, orgId: string, milestoneId: string, met: boolean, note: string, by: string, now = Date.now()): Promise<void> {
  const { engine } = await loadEngine(store, orgId, now);
  const m = engine.milestones.find((x) => x.id === milestoneId);
  if (!m || m.kind !== 'outcome') throw new NetworkError('Outcome milestone not found');
  if (m.outcomeMet !== null) throw new NetworkError('The outcome is already recorded');
  const projectDone = engine.milestones.filter((x) => x.proposalId === m.proposalId && x.kind === 'project').every((x) => x.work === 'accepted');
  if (!projectDone) throw new NetworkError('Record the outcome once every project milestone is accepted');
  const why = text(note, 500);
  if (why.length < 5) throw new NetworkError('Note how the saving was measured');
  await record(store, orgId, by, 'network.milestone_outcome', { milestoneId, met: Boolean(met), note: why, summary: `Outcome ${met ? 'met' : 'not met'}: ${why}` }, now);
}

/** Starts the next month of a Run retainer, once every project milestone is accepted. */
export async function startRetainerMonth(store: Store, orgId: string, proposalId: string, by: string, now = Date.now()): Promise<Milestone> {
  const { engine } = await loadEngine(store, orgId, now);
  const p = engine.proposals.find((x) => x.id === proposalId);
  if (!p || p.status !== 'countersigned' || !p.signature || !p.requestId) throw new NetworkError('Countersigned proposal not found');
  if (!p.signature.retainer) throw new NetworkError('The client did not choose a Run retainer');
  const mine = engine.milestones.filter((x) => x.proposalId === p.id);
  if (!mine.filter((x) => x.kind === 'project').every((x) => x.work === 'accepted')) throw new NetworkError('The Run retainer starts after the final milestone is accepted');
  const months = mine.filter((x) => x.kind === 'retainer');
  const open = months.find((x) => x.work !== 'accepted');
  if (open) throw new NetworkError(`${open.label} isn't signed off yet`);
  const option = p.options.find((o) => o.id === p.signature!.optionId)!;
  const amount = option.retainerMonthly;
  const m: Milestone = {
    id: newId(), proposalId: p.id, requestId: p.requestId, seq: mine.length + 1, kind: 'retainer', label: `Run retainer, month ${months.length + 1}`, amount, currency: p.currency,
    usd: toUsd(amount, p.currency, p.inrPerUsd), dueBy: dateIn(now, 30), note: 'The pod\'s agents keep the new systems running', payment: 'planned', invoice: null, paidAt: null,
    paidRef: '', paidMode: '', work: 'pending', deliveredAt: null, deliveredBy: null, reworks: 0, qa: null, client: null, outcomeMet: null, acceptedAt: null,
  };
  await record(store, orgId, by, 'network.milestone_add', { milestone: m, summary: `${p.client}: ${m.label} started` }, now);
  return m;
}

// ---------- Payouts tied to accepted milestones ----------

/** Builds the payout batch for one paid and accepted milestone from the live split. A person approves it as usual. */
export async function prepareMilestonePayout(store: Store, orgId: string, milestoneId: string, by: string, inrPerUsd: number, now = Date.now()): Promise<PayoutBatch> {
  const { net, engine } = await loadEngine(store, orgId, now);
  const m = engine.milestones.find((x) => x.id === milestoneId);
  if (!m) throw new NetworkError('Milestone not found');
  if (m.payment !== 'paid' || m.work !== 'accepted') throw new NetworkError('Prepare a payout once the milestone is paid and signed off');
  const req = net.requests.find((r) => r.id === m.requestId);
  if (!req) throw new NetworkError('Request not found');
  const batches = net.payouts.filter((b) => b.requestId === req.id && b.status !== 'rejected');
  if (batches.some((b) => b.milestoneId === m.id)) throw new NetworkError('This milestone already has a payout batch');
  if (batches.some((b) => !b.milestoneId)) throw new NetworkError('This engagement was already paid out as a whole');
  const team = net.offers.filter((o) => o.requestId === req.id && o.status === 'accepted').map((o) => ({ memberId: o.memberId, role: o.role }));
  if (!team.length) throw new NetworkError('Nobody accepted an offer on this engagement yet');
  const podOwner = req.podId ? net.pods.find((p) => p.id === req.podId)?.ownerId ?? null : null;
  const split = computeSplit(m.usd, req.source, team, podOwner, m.kind === 'retainer' ? 1 - RETAINER.podShare : undefined);
  const rate = num(inrPerUsd, 1, 1000, 85);
  const currency = (id: string | null) => net.members.find((x) => x.id === id)?.payoutCurrency ?? 'USD';
  const lines: PayoutLine[] = split.lines.map((l) => {
    const c = currency(l.memberId);
    return { ...l, currency: c, localAmount: c === 'INR' ? Math.round((l.cents / 100) * rate) : l.cents / 100 };
  });
  const batch: PayoutBatch = {
    id: newId(), requestId: req.id, milestoneId: m.id, label: m.label, lines, takeCents: split.takeCents, inrPerUsd: rate, status: 'prepared',
    preparedAt: new Date(now).toISOString(), decidedBy: null, paidRef: '',
  };
  await record(store, orgId, by, 'network.payout', { batch, summary: `Payout batch prepared for ${req.title}, ${m.label}: $${(split.poolCents / 100).toLocaleString('en-US')} to ${lines.length} payee${lines.length === 1 ? '' : 's'}` }, now);
  return batch;
}

/** The old whole-engagement payout, refused for engagements that bill by milestone (so nothing is paid twice). */
export async function prepareEngagementPayout(store: Store, orgId: string, requestId: string, by: string, inrPerUsd: number): Promise<string> {
  const { engine } = await loadEngine(store, orgId);
  if (engine.milestones.some((m) => m.requestId === requestId)) throw new NetworkError('This engagement bills by milestone. Prepare each milestone\'s payout from Delivery.');
  return preparePayout(store, orgId, requestId, by, inrPerUsd);
}

// ---------- Views ----------

export interface ClientMilestone { id: string; seq: number; kind: MilestoneKind; label: string; amount: number; dueBy: string; note: string; payment: PaymentStatus; payUrl: string; work: WorkStatus; review: Milestone['client']; canReview: 'full' | 'score' | null }
export interface ClientProposal {
  client: string; contact: string; currency: Currency; summary: string; options: ProposalOption[]; recommended: OptionKey; outcomeAllowed: boolean;
  outcomeShare: number; feeCredit: number; status: ProposalStatus; signature: Signature | null; terms: string[]; termsVersion: string;
  milestones: ClientMilestone[]; testMode: boolean;
}

/** What the client sees on their link. Nothing about members, sources or SIXXAB's split. */
export function clientProposal(engine: EngineState, tok: string): ClientProposal | null {
  const p = engine.proposals.find((x) => x.token === tok);
  if (!p || p.status === 'draft') return null;
  const milestones = engine.milestones.filter((m) => m.proposalId === p.id).sort((a, b) => a.seq - b.seq).map((m) => ({
    id: m.id, seq: m.seq, kind: m.kind, label: m.label, amount: m.amount, dueBy: m.dueBy, note: m.note, payment: m.payment,
    payUrl: m.payment === 'invoiced' && m.invoice?.url ? m.invoice.url : '', work: m.work, review: m.client,
    canReview: m.work === 'delivered' ? 'full' as const : m.work === 'accepted' && !m.client && m.kind !== 'outcome' ? 'score' as const : null,
  }));
  return {
    client: p.client, contact: p.contact, currency: p.currency, summary: p.summary, options: p.options, recommended: p.recommended, outcomeAllowed: p.outcomeAllowed,
    outcomeShare: OUTCOME_AT_RISK, feeCredit: p.feeCredit, status: p.status, signature: p.signature, terms: SOW_TERMS, termsVersion: SOW_TERMS_VERSION, milestones,
    testMode: engine.milestones.some((m) => m.proposalId === p.id && m.invoice?.mode === 'test'),
  };
}

export interface AdminAssessment extends Assessment { leadStatus: string | null; proposalId: string | null; runByName: string }
export interface AdminProposal extends Proposal { link: string; milestones: Milestone[]; option: ProposalOption | null }
export interface EngineDesk {
  assessments: AdminAssessment[];
  proposals: AdminProposal[];
  /** Leads being run that have no assessment yet. */
  needAssessment: { leadId: string; client: string; runBy: string | null; status: string }[];
  billing: { stripe: boolean; razorpay: boolean; note: string };
  waiting: { toDraft: number; toSend: number; toCountersign: number; toInvoice: number; toReview: number; toPay: number };
  terms: string[];
  termsVersion: string;
  fee: typeof ASSESSMENT_FEE;
}

export function engineDesk(net: NetworkState, desk: LeadDesk, engine: EngineState, env: PayEnv): EngineDesk {
  const name = (id: string | null) => net.members.find((m) => m.id === id)?.name ?? (id ? 'Unknown member' : 'SIXXAB');
  const leadOf = (id: string | null) => (id ? desk.leads.find((l) => l.id === id) : undefined);
  const live = (p: Proposal) => !['declined', 'withdrawn'].includes(p.status);
  const assessments = [...engine.assessments].reverse().map((a) => ({
    ...a, leadStatus: leadOf(a.leadId)?.status ?? null, runByName: name(a.runBy),
    proposalId: [...engine.proposals].reverse().find((p) => p.assessmentId === a.id && live(p))?.id ?? null,
  }));
  const proposals = [...engine.proposals].reverse().map((p) => ({
    ...p, link: `/cxo/p/${p.token}`, option: p.signature ? p.options.find((o) => o.id === p.signature!.optionId) ?? null : null,
    milestones: engine.milestones.filter((m) => m.proposalId === p.id).sort((a, b) => a.seq - b.seq),
  }));
  const paidOut = new Set(net.payouts.filter((b) => b.milestoneId && b.status !== 'rejected').map((b) => b.milestoneId));
  const assessed = new Set(engine.assessments.map((a) => a.leadId).filter(Boolean));
  return {
    assessments, proposals,
    needAssessment: desk.leads.filter((l) => ['accepted', 'contacted', 'findings', 'selfserve'].includes(l.status) && !assessed.has(l.id))
      .map((l) => ({ leadId: l.id, client: l.client, runBy: l.assignment?.memberId ?? null, status: l.status })),
    billing: billingSetup(env),
    waiting: {
      toDraft: assessments.filter((a) => !a.proposalId).length,
      toSend: engine.proposals.filter((p) => p.status === 'draft').length,
      toCountersign: engine.proposals.filter((p) => p.status === 'signed').length,
      toInvoice: engine.milestones.filter((m) => m.payment === 'planned' && (m.kind !== 'outcome' || m.outcomeMet === true)).length,
      toReview: engine.milestones.filter((m) => m.work === 'delivered').length,
      toPay: engine.milestones.filter((m) => m.payment === 'paid' && m.work === 'accepted' && !paidOut.has(m.id)).length,
    },
    terms: SOW_TERMS, termsVersion: SOW_TERMS_VERSION, fee: ASSESSMENT_FEE,
  };
}

export interface MemberWork {
  /** Leads this member runs: write or update the assessment until its proposal is shared. */
  assessments: { leadId: string; client: string; objective: LeadObjective; region: string; assessment: Assessment | null; locked: boolean }[];
  /** Milestones on engagements this member leads. */
  milestones: (Milestone & { title: string })[];
}

export function memberWork(net: NetworkState, desk: LeadDesk, engine: EngineState, memberId: string): MemberWork {
  const assessments = desk.leads.filter((l) => l.assignment?.memberId === memberId && ['accepted', 'contacted', 'findings'].includes(l.status)).map((l) => {
    const a = engine.assessments.find((x) => x.leadId === l.id) ?? null;
    const locked = !!a && engine.proposals.some((p) => p.assessmentId === a.id && !['draft', 'withdrawn'].includes(p.status));
    return { leadId: l.id, client: l.client, objective: l.objective, region: l.region, assessment: a, locked };
  });
  const leading = new Set(net.offers.filter((o) => o.memberId === memberId && o.role === 'lead' && o.status === 'accepted').map((o) => o.requestId));
  const titles = new Map(net.requests.map((r) => [r.id, r.title]));
  const milestones = engine.milestones.filter((m) => leading.has(m.requestId) && m.kind !== 'outcome').sort((a, b) => a.dueBy.localeCompare(b.dueBy))
    .map((m) => ({ ...m, invoice: null, paidRef: '', title: titles.get(m.requestId) ?? 'Engagement' }));
  return { assessments, milestones };
}

export const ENGINE_VOCAB = {
  areas: AREAS.map((id) => ({ id, label: AREA_LABEL[id] })), fee: ASSESSMENT_FEE, options: OPTION_KEYS.map((id) => ({ id, label: OPTION_SHAPES[id].label, scope: OPTION_SHAPES[id].scope })),
  milestones: MILESTONE_PLAN, outcomeAtRisk: OUTCOME_AT_RISK, retainer: RETAINER, rates: ROLE_RATE_USD, inPriceFactor: IN_PRICE_FACTOR,
};
