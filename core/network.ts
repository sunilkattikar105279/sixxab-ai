// SIXXAB CxO Network (cxo.sixxab.com): experienced leaders and emerging talent who deliver AI projects for
// sixxab.ai's small-business customers. The pilot keeps every record as an append-only audit event in one
// operator org (the "network home"), so it needs no schema change.
//
// What runs by itself and what waits for a person:
// - Members apply; a person activates them (gate network_activate, L2 until a person promotes it).
// - The matcher proposes a hybrid team for each staffing request; a person approves it (network_match, L2;
//   matches over $10,000 always wait, at any level).
// - Offers go to members only after a person sends them (network_offer, L2).
// - Payouts are prepared from the agreed split; a person approves each batch and pays outside the platform
//   (network_payout is money: never above L2). Nothing here moves money.
// - SIXXAB Credits are a closed-loop ledger: whole Credits, a monthly cap on what a member can earn, no negative
//   balances, no member-to-member transfers and no cash-out. 1 Credit has a reference value of $1 inside SIXXAB.
// - Partner businesses: a certified member who has delivered a project can ask to run their own business on sixxab.ai.
//   A person approves each one (network_venture, never above L2). Clients a member met through SIXXAB stay SIXXAB's
//   for NON_SOLICIT_MONTHS (the non-solicit rule): they can't be booked as the member's own work here or added to the
//   member's own workspace CRM.
import { isMemberDoor, type MemberDoor } from './doors.js';
import { monthlyTotals, type MonthTotal } from './earnings.js';
import { newId, nowIso, type Store } from './store.js';
import { cleanStreak, effectiveGate } from './policy.js';
import type { AuditEvent, AutonomyLevel, Feedback, PromotionProposal, TaskType } from './types.js';

/** A request a person can fix (bad input, wrong order of steps); the API answers it with a 400 and this message. */
export class NetworkError extends Error {}

// ---------- Vocabulary ----------

export const NETWORK_SKILLS = [
  'ai-strategy', 'llm-apps', 'automation', 'data-engineering', 'analytics', 'crm', 'sales-ops', 'marketing-ai', 'voice-agents',
  'cloud-devops', 'security', 'product', 'project-management', 'change-management', 'finance', 'legal-ops', 'hr-ops', 'customer-support',
  // Skill Guild and Wisdom Bench skills (Dec 2026): any skill can join, not only senior technology roles.
  'design', 'content', 'accounting', 'telecalling', 'indian-languages', 'operations', 'mentoring', 'trades',
] as const;
export const NETWORK_INDUSTRIES = ['legal', 'healthcare', 'real-estate', 'home-services', 'retail', 'manufacturing', 'finance', 'hospitality', 'education', 'professional-services', 'other'] as const;
export const SENIORITIES = ['cxo', 'senior', 'specialist', 'associate'] as const;
export const ROLES = ['lead', 'specialist', 'associate'] as const;
export const CERTIFICATIONS = ['none', 'foundation', 'practitioner', 'lead'] as const;
export const MEMBER_STATUSES = ['applied', 'active', 'paused', 'declined'] as const;
export const SOURCES = ['sixxab', 'partner', 'member'] as const;
export const REQUEST_STATUSES = ['open', 'proposed', 'offered', 'staffed', 'active', 'delivered', 'closed', 'cancelled'] as const;
export const CREDIT_KINDS = ['bonus', 'certification', 'referral', 'redeem', 'adjust'] as const;

export type Seniority = (typeof SENIORITIES)[number];
export type Role = (typeof ROLES)[number];
export type Certification = (typeof CERTIFICATIONS)[number];
export type MemberStatus = (typeof MEMBER_STATUSES)[number];
export type Source = (typeof SOURCES)[number];
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export type CreditKind = (typeof CREDIT_KINDS)[number];

export const SENIORITY_LABEL: Record<Seniority, string> = { cxo: 'CxO / executive', senior: 'Senior leader', specialist: 'Specialist', associate: 'Emerging talent' };
export const ROLE_LABEL: Record<Role, string> = { lead: 'Engagement lead', specialist: 'Specialist', associate: 'Associate' };

/** SIXXAB's share by who brought the work in. */
export const TAKE_RATES: Record<Source, number> = { sixxab: 0.25, partner: 0.2, member: 0.15 };
/** The member pool split by role, in percent of the pool. With no pod owner, or a missing role, the shares spread by weight. */
export const POOL_SHARES = { lead: 40, specialist: 25, associate: 25, pod: 10 } as const;
/** The most Credits a member can earn in one calendar month (bonuses, certifications and referrals together). */
export const MONTHLY_CREDIT_CAP = 500;
/** Certification lasts 12 months from when a person (or a passed exam) last set it; after that it counts as none for routing. */
export const RECERT_DAYS = 365;
export function certDueAt(m: Pick<Member, 'certification' | 'certifiedAt' | 'appliedAt'>): string | null {
  if (m.certification === 'none') return null;
  const from = Date.parse(m.certifiedAt || m.appliedAt || '');
  return Number.isFinite(from) ? new Date(from + RECERT_DAYS * 24 * 3600 * 1000).toISOString() : null;
}
/** The certification that counts today: none once recertification is overdue. */
export function effectiveCertification(m: Pick<Member, 'certification' | 'certifiedAt' | 'appliedAt'>, now = Date.now()): Certification {
  const due = certDueAt(m);
  return due && Date.parse(due) < now ? 'none' : m.certification;
}
/** Matches above this contract value always wait for a person. */
export const MATCH_APPROVAL_FLOOR_USD = 10_000;
/** Consulting leads at or above this budget (and every regulated one) always wait for a person to assign them. */
export const LEAD_AUTO_ASSIGN_UNDER_USD = 10_000;

export const NETWORK_GATES: TaskType[] = [
  { key: 'network_activate', label: 'Activate a network member', level: 2, risk: 'external', approvalsToPromote: 30, maxLevel: 3 },
  { key: 'network_match', label: 'Approve a proposed team', level: 2, risk: 'external', approvalsToPromote: 25, maxLevel: 3, spendCapMinor: MATCH_APPROVAL_FLOOR_USD * 100 },
  { key: 'network_offer', label: 'Send offers to a matched team', level: 2, risk: 'external', approvalsToPromote: 20, maxLevel: 3 },
  { key: 'network_client_message', label: 'Send a client update', level: 2, risk: 'external', approvalsToPromote: 20, maxLevel: 3 },
  { key: 'network_qa', label: 'Sign off a deliverable', level: 2, risk: 'external', approvalsToPromote: 0, maxLevel: 2 },
  { key: 'network_credit_bonus', label: 'Grant SIXXAB Credits', level: 2, risk: 'internal', approvalsToPromote: 20, maxLevel: 3, spendCapMinor: MONTHLY_CREDIT_CAP },
  { key: 'network_payout', label: 'Approve a payout batch', level: 2, risk: 'money', approvalsToPromote: 0, maxLevel: 2 },
  { key: 'network_contract', label: 'Contract terms with a client or member', level: 1, risk: 'external', approvalsToPromote: 0, maxLevel: 1 },
  { key: 'network_venture', label: 'Approve a partner business on sixxab.ai', level: 2, risk: 'external', approvalsToPromote: 0, maxLevel: 2 },
  { key: 'network_lead_assign', label: 'Assign a consulting lead', level: 2, risk: 'external', approvalsToPromote: 25, maxLevel: 3, spendCapMinor: LEAD_AUTO_ASSIGN_UNDER_USD * 100 },
  { key: 'network_proposal', label: 'Share a proposal with a client', level: 2, risk: 'external', approvalsToPromote: 0, maxLevel: 2 },
  { key: 'network_invoice', label: 'Send a milestone invoice', level: 2, risk: 'money', approvalsToPromote: 0, maxLevel: 2 },
];

/** How long a client a member met through SIXXAB stays SIXXAB's after the member's last engagement with them. */
export const NON_SOLICIT_MONTHS = 12;
export const PARTNER_TERMS_VERSION = '2026-11-30';
/** The partner terms in plain words, shown on the public pages and in the member app. The signed partner agreement governs. */
export const PARTNER_TERMS: string[] = [
  'You can start and run your own business on sixxab.ai once you hold a SIXXAB certification and have delivered your first project with the network. A person at SIXXAB approves each partner business.',
  `Clients you meet through SIXXAB stay SIXXAB's clients for ${NON_SOLICIT_MONTHS} months after your last engagement with them. You don't sell to them directly or through your own business; if they want more work, it comes through SIXXAB and you still earn your share.`,
  'Clients you already had, or win yourself, are yours. When you deliver them with the network, SIXXAB keeps the member-sourced share.',
  'Your business on sixxab.ai follows the same rules as every workspace: a person approves anything that spends money or speaks for you.',
  'SIXXAB can pause the link to your business if these terms are broken.',
];

// ---------- Records ----------

export interface Member {
  id: string;
  name: string;
  email: string;
  headline: string;
  bio: string;
  linkedin: string;
  seniority: Seniority;
  skills: string[];
  industries: string[];
  yearsExperience: number;
  hourlyRateUsd: number;
  country: string;
  timeZone: string;
  hoursPerWeek: number;
  available: boolean;
  conflicts: string[];
  payoutCurrency: 'USD' | 'INR';
  status: MemberStatus;
  certification: Certification;
  appliedAt: string;
  podId: string | null;
  /** Wants to be a partner: bring clients, lead a pod, and later run their own business on sixxab.ai. */
  partnerInterest: boolean;
  /** Where the application came from (the share link's channel), kept from the first application. */
  ref: Referral | null;
  /** When a person (or a passed school exam) last set a certification above none; recertification is due 12 months later. */
  certifiedAt?: string | null;
  rating?: number | null;
  ratings?: number;
  /** The resume the member uploaded with their application (PDF or Word), kept in private storage. */
  resume?: ResumeFile | null;
  /** The door they joined through (core/doors.ts), or '' for none. */
  door?: MemberDoor | '';
  /** They are coming back after a career break. Never used to filter or rank anyone. */
  careerPause?: boolean;
  /** Their AI Skill Check score (0 to 100), if they chose to add it. */
  skillScore?: number | null;
}

/** A resume in the private cxo-resumes storage bucket. Only the member and admins can open it, through a short-lived link. */
export interface ResumeFile { path: string; name: string; size: number; type: string; uploadedAt: string }

export interface Referral { source: string; medium: string; campaign: string; page: string }

export type VentureStatus = 'requested' | 'approved' | 'declined' | 'paused';

/** A member's own business on sixxab.ai, linked to their network membership. */
export interface Venture {
  id: string;
  memberId: string;
  businessName: string;
  summary: string;
  termsVersion: string;
  status: VentureStatus;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string;
  /** The member's own sixxab.ai workspace, once they open it from the network. */
  orgId: string | null;
  linkedAt: string | null;
}

export interface ProtectedClient { client: string; until: string; requestId: string }

export interface Pod { id: string; name: string; ownerId: string; memberIds: string[]; createdAt: string }

export interface RoleNeed { role: Role; count: number; hoursPerWeek: number }

export interface StaffingRequest {
  id: string;
  title: string;
  /** What members see in an offer. */
  brief: string;
  /** The client's name: SIXXAB only, never shown to members before the work starts. */
  client: string;
  dealId: string | null;
  skills: string[];
  industry: string;
  roles: RoleNeed[];
  budgetUsd: number;
  weeks: number;
  source: Source;
  sourcedBy: string | null;
  podId: string | null;
  requiredCertification: Certification;
  regions: string[];
  startBy: string;
  status: RequestStatus;
  createdAt: string;
  /** When the status last changed (from the audit log). */
  updatedAt?: string;
}

export interface Seat { memberId: string; role: Role; hoursPerWeek: number; score: number; reasons: string[] }

export interface Match {
  id: string; requestId: string; team: Seat[]; gaps: string[]; status: 'proposed' | 'approved' | 'rejected';
  proposedAt: string; decidedBy: string | null; decidedAt: string | null; offersSent: boolean;
}

export interface Offer {
  id: string; requestId: string; matchId: string; memberId: string; role: Role; hoursPerWeek: number; payUsd: number;
  status: 'sent' | 'accepted' | 'declined' | 'withdrawn'; sentAt: string; repliedAt: string | null; note: string;
}

export interface Rating { requestId: string; memberId: string; score: number; note: string; at: string }

export interface LedgerEntry { id: string; at: string; kind: CreditKind; debit: string; credit: string; amount: number; memberId: string; note: string; by: string }

export interface PayoutLine { memberId: string | null; role: Role | 'pod'; cents: number; currency: 'USD' | 'INR'; localAmount: number }

export interface PayoutBatch {
  id: string; requestId: string; lines: PayoutLine[]; takeCents: number; inrPerUsd: number;
  /** Set when the batch pays one accepted milestone (growth engine phase 3) rather than the whole engagement. */
  milestoneId?: string; label?: string;
  status: 'prepared' | 'approved' | 'rejected' | 'paid'; preparedAt: string; decidedBy: string | null; paidRef: string;
}

export interface GateState extends TaskType { streak: number; proposal: PromotionProposal | null }

export interface NetworkMetrics { members: number; active: number; requests: number; staffed: number; fillRate: number; gmvUsd: number; takeUsd: number; paidUsd: number }

export interface NetworkState {
  members: Member[];
  pods: Pod[];
  requests: StaffingRequest[];
  matches: Match[];
  offers: Offer[];
  ratings: Rating[];
  ledger: LedgerEntry[];
  payouts: PayoutBatch[];
  ventures: Venture[];
  gates: GateState[];
  metrics: NetworkMetrics;
  /** Decisions per gate, oldest first, for promotion proposals. */
  decisions: Record<string, Feedback[]>;
}

export const NETWORK_EVENTS = [
  'network.home', 'network.member', 'network.member_status', 'network.pod', 'network.request', 'network.request_status',
  'network.match', 'network.match_decision', 'network.offer', 'network.offer_reply', 'network.rating', 'network.credit',
  'network.payout', 'network.payout_decision', 'network.payout_paid', 'network.gate', 'network.decision',
  'network.venture', 'network.venture_decision', 'network.venture_link', 'network.resume',
];
export const VENTURE_EVENTS = ['network.venture', 'network.venture_decision', 'network.venture_link'];

// ---------- Input cleaning ----------

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const longText = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown, min: number, max: number, dflt: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const pick = <T extends string>(v: unknown, list: readonly T[], dflt: T): T => (list as readonly string[]).includes(String(v)) ? (v as T) : dflt;
const list = (v: unknown, allowed?: readonly string[], max = 20): string[] => {
  const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  const out: string[] = [];
  for (const x of raw) {
    const s = text(x, 60).toLowerCase();
    if (s && (!allowed || allowed.includes(s)) && !out.includes(s)) out.push(s);
    if (out.length >= max) break;
  }
  return out;
};
const ord = (c: Certification) => CERTIFICATIONS.indexOf(c);
const cents = (usd: number) => Math.round(usd * 100);

/** The profile fields a member may set for themselves. Status, certification and pod are a person's to set. */
export function cleanProfile(input: Record<string, unknown>) {
  return {
    name: text(input.name, 80),
    headline: text(input.headline, 120),
    bio: longText(input.bio, 1500),
    linkedin: /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/[^\s]{1,150}$/i.test(String(input.linkedin ?? '').trim()) ? String(input.linkedin).trim() : '',
    seniority: pick(input.seniority, SENIORITIES, 'specialist'),
    skills: list(input.skills, NETWORK_SKILLS),
    industries: list(input.industries, NETWORK_INDUSTRIES),
    yearsExperience: Math.round(num(input.yearsExperience, 0, 60, 0)),
    hourlyRateUsd: Math.round(num(input.hourlyRateUsd, 0, 2000, 0)),
    country: text(input.country, 2).toUpperCase() || 'US',
    timeZone: text(input.timeZone, 60),
    hoursPerWeek: Math.round(num(input.hoursPerWeek, 0, 60, 10)),
    available: input.available !== false,
    conflicts: list(input.conflicts, undefined, 30),
    payoutCurrency: input.payoutCurrency === 'INR' ? 'INR' as const : 'USD' as const,
    partnerInterest: input.partnerInterest === true,
    door: isMemberDoor(input.door) ? input.door : ('' as const),
    careerPause: input.careerPause === true,
    skillScore: input.skillScore === null || input.skillScore === undefined || input.skillScore === '' ? null : Math.round(num(input.skillScore, 0, 100, 0)),
  };
}

const slug = (v: unknown, max = 40) => (typeof v === 'string' ? v.trim().toLowerCase().replace(/[^a-z0-9_.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, max) : '');

/** The share link's channel (utm_source and friends), cleaned to short slugs. Nothing else from the browser is kept. */
export function cleanReferral(v: unknown): Referral | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const ref: Referral = { source: slug(o.source), medium: slug(o.medium), campaign: slug(o.campaign), page: slug(o.page, 20) };
  return ref.source ? ref : null;
}

function cleanRoles(v: unknown): RoleNeed[] {
  const out: RoleNeed[] = [];
  for (const r of Array.isArray(v) ? v.slice(0, 6) : []) {
    const o = (r ?? {}) as Record<string, unknown>;
    const role = pick(o.role, ROLES, 'specialist');
    const count = Math.round(num(o.count, 0, 10, 1));
    if (count > 0) out.push({ role, count, hoursPerWeek: Math.round(num(o.hoursPerWeek, 1, 60, 10)) });
  }
  return out.length ? out : [{ role: 'lead', count: 1, hoursPerWeek: 10 }, { role: 'associate', count: 1, hoursPerWeek: 20 }];
}

// ---------- Reducer ----------

const EMPTY_MEMBER = (id: string, email: string, at: string): Member => ({
  id, name: '', email, headline: '', bio: '', linkedin: '', seniority: 'specialist', skills: [], industries: [], yearsExperience: 0, hourlyRateUsd: 0,
  country: 'US', timeZone: '', hoursPerWeek: 10, available: true, conflicts: [], payoutCurrency: 'USD', status: 'applied', certification: 'none', appliedAt: at, podId: null,
  partnerInterest: false, ref: null, certifiedAt: null, door: '', careerPause: false, skillScore: null,
});

export function computeNetwork(events: AuditEvent[]): NetworkState {
  const members = new Map<string, Member>();
  const pods = new Map<string, Pod>();
  const requests = new Map<string, StaffingRequest>();
  const matches = new Map<string, Match>();
  const offers = new Map<string, Offer>();
  const ratings: Rating[] = [];
  const ledger: LedgerEntry[] = [];
  const payouts = new Map<string, PayoutBatch>();
  const ventures = new Map<string, Venture>();
  const levels: Record<string, AutonomyLevel> = {};
  const decisions: Record<string, Feedback[]> = {};
  const resumes = new Map<string, ResumeFile>();

  for (const e of events) {
    const d = e.detail as Record<string, any>;
    switch (e.action) {
      case 'network.member': {
        const cur = members.get(d.memberId) ?? EMPTY_MEMBER(d.memberId, d.email ?? '', e.at);
        members.set(d.memberId, { ...cur, ...d.profile, email: d.email || cur.email, ref: cur.ref ?? d.ref ?? null });
        break;
      }
      case 'network.resume': {
        // A resume can be uploaded just before the application itself is sent, so it is attached once all events are read.
        if (d.memberId && d.path) resumes.set(d.memberId, { path: d.path, name: d.name ?? 'resume', size: Number(d.size) || 0, type: d.type ?? '', uploadedAt: e.at });
        break;
      }
      case 'network.member_status': {
        const cur = members.get(d.memberId);
        if (!cur) break;
        members.set(d.memberId, {
          ...cur,
          status: d.status ?? cur.status,
          certification: d.certification ?? cur.certification,
          certifiedAt: d.certification === undefined ? cur.certifiedAt ?? null : d.certification === 'none' ? null : e.at,
          seniority: d.seniority ?? cur.seniority,
          podId: d.podId === undefined ? cur.podId : d.podId,
        });
        break;
      }
      case 'network.pod':
        pods.set(d.pod.id, { ...d.pod });
        break;
      case 'network.request':
        requests.set(d.request.id, { ...d.request });
        break;
      case 'network.request_status': {
        const r = requests.get(d.requestId);
        if (r) requests.set(r.id, { ...r, status: d.status, updatedAt: e.at });
        break;
      }
      case 'network.match': {
        matches.set(d.match.id, { ...d.match });
        const r = requests.get(d.match.requestId);
        if (r && r.status === 'open') requests.set(r.id, { ...r, status: 'proposed' });
        break;
      }
      case 'network.match_decision': {
        const m = matches.get(d.matchId);
        if (!m) break;
        matches.set(m.id, { ...m, team: d.team ?? m.team, status: d.approve ? 'approved' : 'rejected', decidedBy: e.actor, decidedAt: e.at });
        const r = requests.get(m.requestId);
        if (r && !d.approve && r.status === 'proposed') requests.set(r.id, { ...r, status: 'open' });
        break;
      }
      case 'network.offer': {
        for (const o of d.offers as Offer[]) offers.set(o.id, { ...o });
        const m = matches.get(d.matchId);
        if (m) matches.set(m.id, { ...m, offersSent: true });
        const r = requests.get(d.requestId);
        if (r && ['open', 'proposed'].includes(r.status)) requests.set(r.id, { ...r, status: 'offered' });
        break;
      }
      case 'network.offer_reply': {
        const o = offers.get(d.offerId);
        if (!o || o.status !== 'sent') break;
        offers.set(o.id, { ...o, status: d.accept ? 'accepted' : 'declined', repliedAt: e.at, note: d.note ?? '' });
        const r = requests.get(o.requestId);
        const mine = [...offers.values()].filter((x) => x.matchId === o.matchId && x.status !== 'withdrawn');
        if (r && r.status === 'offered' && mine.length && mine.every((x) => x.status === 'accepted')) requests.set(r.id, { ...r, status: 'staffed' });
        break;
      }
      case 'network.rating':
        ratings.push({ requestId: d.requestId, memberId: d.memberId, score: d.score, note: d.note ?? '', at: e.at });
        break;
      case 'network.credit':
        ledger.push({ ...(d.entry as LedgerEntry) });
        break;
      case 'network.payout':
        payouts.set(d.batch.id, { ...d.batch });
        break;
      case 'network.payout_decision': {
        const b = payouts.get(d.batchId);
        if (b && b.status === 'prepared') payouts.set(b.id, { ...b, status: d.approve ? 'approved' : 'rejected', decidedBy: e.actor });
        break;
      }
      case 'network.payout_paid': {
        const b = payouts.get(d.batchId);
        if (b && b.status === 'approved') payouts.set(b.id, { ...b, status: 'paid', paidRef: d.reference ?? '' });
        break;
      }
      case 'network.venture':
        ventures.set(d.venture.id, { ...d.venture });
        break;
      case 'network.venture_decision': {
        const v = ventures.get(d.ventureId);
        if (!v) break;
        const status: VentureStatus = d.choice === 'approve' ? 'approved' : d.choice === 'pause' ? 'paused' : 'declined';
        ventures.set(v.id, { ...v, status, decidedBy: e.actor, decidedAt: e.at, note: d.note ?? v.note });
        break;
      }
      case 'network.venture_link': {
        const v = ventures.get(d.ventureId);
        if (v && !v.orgId) ventures.set(v.id, { ...v, orgId: d.orgId, linkedAt: e.at });
        break;
      }
      case 'network.gate':
        levels[d.key] = d.level;
        break;
      case 'network.decision':
        (decisions[d.gate] ??= []).push({ id: e.id, orgId: e.orgId, taskType: d.gate, agentId: d.agentId ?? 'network', outcome: d.outcome, reason: null, proposed: {}, final: null, at: e.at });
        break;
    }
  }

  // Ratings roll up onto members.
  for (const m of members.values()) {
    const mine = ratings.filter((r) => r.memberId === m.id);
    m.ratings = mine.length;
    m.rating = mine.length ? Math.round((mine.reduce((n, r) => n + r.score, 0) / mine.length) * 10) / 10 : null;
  }

  const gates: GateState[] = NETWORK_GATES.map((g) => {
    const level = Math.min(levels[g.key] ?? g.level, g.maxLevel) as AutonomyLevel;
    const gate = { ...g, level };
    const history = decisions[g.key] ?? [];
    const streak = cleanStreak(history);
    const proposal = level < g.maxLevel && g.approvalsToPromote > 0 && streak >= g.approvalsToPromote
      ? { taskType: g.key, from: level, to: (level + 1) as AutonomyLevel, because: `${streak} approvals in a row with no edits` }
      : null;
    return { ...gate, streak, proposal };
  });

  const reqs = [...requests.values()];
  const counted = reqs.filter((r) => ['staffed', 'active', 'delivered', 'closed'].includes(r.status));
  const pays = [...payouts.values()];
  const decided = reqs.filter((r) => r.status !== 'open' && r.status !== 'cancelled');
  const metrics: NetworkMetrics = {
    members: members.size,
    active: [...members.values()].filter((m) => m.status === 'active').length,
    requests: reqs.length,
    staffed: counted.length,
    fillRate: decided.length ? Math.round((counted.length / decided.length) * 100) / 100 : 0,
    gmvUsd: counted.reduce((n, r) => n + r.budgetUsd, 0),
    takeUsd: counted.reduce((n, r) => n + computeSplit(r.budgetUsd, r.source, []).takeCents, 0) / 100,
    paidUsd: pays.filter((p) => p.status === 'paid').reduce((n, p) => n + p.lines.reduce((s, l) => s + l.cents, 0), 0) / 100,
  };

  return {
    members: [...members.values()].map((m) => (resumes.has(m.id) ? { ...m, resume: resumes.get(m.id)! } : m)), pods: [...pods.values()], requests: reqs, matches: [...matches.values()], offers: [...offers.values()],
    ratings, ledger, payouts: pays, ventures: [...ventures.values()], gates, metrics, decisions,
  };
}

export async function loadNetwork(store: Store, orgId: string): Promise<NetworkState> {
  return computeNetwork(await store.listAuditByActions(orgId, NETWORK_EVENTS));
}

export function networkGate(net: NetworkState, key: string): GateState {
  const g = net.gates.find((x) => x.key === key);
  if (!g) throw new NetworkError(`Unknown gate ${key}`);
  return g;
}

/** A gate whose clean streak has earned the next level. Only a person applies it (setGateLevel). */
export function prepareGatePromotion(net: NetworkState, key: string): PromotionProposal | null {
  return networkGate(net, key).proposal;
}

// ---------- Splits ----------

export interface SplitLine { memberId: string | null; role: Role | 'pod'; cents: number }
export interface Split { takeRate: number; takeCents: number; poolCents: number; lines: SplitLine[] }

/**
 * SIXXAB's take by source, then the member pool by role weight: lead 40, specialists 25, associates 25, pod owner 10.
 * Roles with nobody in them (and the pod share with no pod owner) spread across the roles that are there, by weight.
 * Every cent is accounted for: rounding remainders go to the engagement lead (or the first seat).
 */
export function computeSplit(budgetUsd: number, source: Source, team: { memberId: string; role: Role }[], podOwnerId?: string | null, takeRateOverride?: number): Split {
  const total = Math.max(0, cents(budgetUsd));
  const takeRate = takeRateOverride ?? TAKE_RATES[source] ?? TAKE_RATES.sixxab;
  const takeCents = Math.round(total * takeRate);
  const poolCents = total - takeCents;
  const groups: { key: Role | 'pod'; share: number; seats: (string | null)[] }[] = [];
  for (const role of ROLES) {
    const seats = team.filter((t) => t.role === role).map((t) => t.memberId);
    if (seats.length) groups.push({ key: role, share: POOL_SHARES[role], seats });
  }
  if (podOwnerId) groups.push({ key: 'pod', share: POOL_SHARES.pod, seats: [podOwnerId] });
  if (!groups.length) return { takeRate, takeCents, poolCents, lines: [] };
  const weight = groups.reduce((n, g) => n + g.share, 0);
  const lines: SplitLine[] = [];
  for (const g of groups) {
    const groupCents = Math.floor((poolCents * g.share) / weight);
    const each = Math.floor(groupCents / g.seats.length);
    for (const id of g.seats) lines.push({ memberId: id, role: g.key, cents: each });
  }
  const remainder = poolCents - lines.reduce((n, l) => n + l.cents, 0);
  (lines.find((l) => l.role === 'lead') ?? lines[0]).cents += remainder;
  return { takeRate, takeCents, poolCents, lines };
}

// ---------- Matching ----------

export const MATCH_WEIGHTS = { skill: 35, outcomes: 20, seniority: 15, availability: 10, cost: 10, industry: 5, fairness: 5 } as const;

const FIT: Record<Role, Record<Seniority, number>> = {
  lead: { cxo: 1, senior: 0.85, specialist: 0, associate: 0 },
  specialist: { cxo: 0.6, senior: 0.9, specialist: 1, associate: 0.3 },
  associate: { cxo: 0, senior: 0.2, specialist: 0.6, associate: 1 },
};

export interface MemberScore { eligible: boolean; blocked?: string; score: number; reasons: string[] }

/** How many engagements each member is in now (offered, staffed or running): busy members rank a little lower. */
export function workload(net: Pick<NetworkState, 'offers' | 'requests'>): Record<string, number> {
  const live = new Set(net.requests.filter((r) => ['offered', 'staffed', 'active'].includes(r.status)).map((r) => r.id));
  const out: Record<string, number> = {};
  for (const o of net.offers) if (live.has(o.requestId) && (o.status === 'accepted' || o.status === 'sent')) out[o.memberId] = (out[o.memberId] ?? 0) + 1;
  return out;
}

/** Hard filters first (status, availability, conflicts, certification, region, seniority for the seat, skills); then a 0-100 score. */
export function scoreMember(m: Member, req: StaffingRequest, role: Role, load: Record<string, number>, hoursPerWeek = 10): MemberScore {
  const no = (blocked: string): MemberScore => ({ eligible: false, blocked, score: 0, reasons: [] });
  if (m.status !== 'active') return no('not an active member');
  if (!m.available || m.hoursPerWeek <= 0) return no('not available');
  const client = req.client.trim().toLowerCase();
  if (client && m.conflicts.map((c) => c.trim().toLowerCase()).some((c) => c && (client.includes(c) || c.includes(client)))) return no('declared a conflict with this client');
  if (ord(m.certification) < ord(req.requiredCertification)) return no(`needs ${req.requiredCertification} certification`);
  if (req.regions.length && !req.regions.includes(m.country)) return no('outside the regions this work needs');
  const fit = FIT[role][m.seniority];
  if (fit <= 0) return no(`a ${ROLE_LABEL[role].toLowerCase()} seat needs different seniority`);
  const need = req.skills.length ? req.skills : [];
  const have = need.filter((s) => m.skills.includes(s));
  if (need.length && !have.length) return no('none of the skills this work needs');

  const skill = need.length ? have.length / need.length : 0.5;
  const outcomes = m.rating ? (m.rating - 1) / 4 : 0.6;
  const availability = Math.min(1, m.hoursPerWeek / Math.max(1, hoursPerWeek));
  const split = computeSplit(req.budgetUsd, req.source, req.roles.flatMap((r) => Array.from({ length: r.count }, (_, i) => ({ memberId: `${r.role}${i}`, role: r.role }))));
  const seatCents = split.lines.find((l) => l.role === role)?.cents ?? 0;
  const seatHours = Math.max(1, hoursPerWeek * Math.max(1, req.weeks));
  const targetRate = seatCents / 100 / seatHours;
  const cost = !m.hourlyRateUsd || !targetRate ? 0.7 : Math.min(1, targetRate / m.hourlyRateUsd);
  const industry = !req.industry ? 0.5 : m.industries.includes(req.industry) ? 1 : 0;
  const busy = load[m.id] ?? 0;
  const fairness = busy === 0 ? 1 : busy === 1 ? 0.6 : 0.2;

  const W = MATCH_WEIGHTS;
  const score = Math.round(W.skill * skill + W.outcomes * outcomes + W.seniority * fit + W.availability * availability + W.cost * cost + W.industry * industry + W.fairness * fairness);
  const reasons: string[] = [];
  reasons.push(need.length ? `${have.length} of ${need.length} skills` : 'no specific skills asked');
  reasons.push(SENIORITY_LABEL[m.seniority]);
  if (m.rating) reasons.push(`rated ${m.rating} from ${m.ratings} engagement${m.ratings === 1 ? '' : 's'}`);
  else reasons.push('new to the network');
  if (industry === 1) reasons.push(`${req.industry} experience`);
  if (availability < 1) reasons.push(`${m.hoursPerWeek} of ${hoursPerWeek} hours a week free`);
  if (cost < 1 && m.hourlyRateUsd) reasons.push(`asks $${m.hourlyRateUsd}/h against about $${Math.round(targetRate)}/h for this seat`);
  if (busy) reasons.push(`already on ${busy} engagement${busy === 1 ? '' : 's'}`);
  return { eligible: true, score: Math.max(1, Math.min(100, score)), reasons };
}

/** Fills the seats in order (lead, specialists, associates) with the best eligible member not already seated. */
export function matchTeam(members: Member[], req: StaffingRequest, load: Record<string, number>): { team: Seat[]; gaps: string[] } {
  const team: Seat[] = [];
  const gaps: string[] = [];
  const seated = new Set<string>();
  const order = [...req.roles].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
  for (const need of order) {
    for (let i = 0; i < need.count; i++) {
      let best: { m: Member; s: MemberScore } | null = null;
      for (const m of members) {
        if (seated.has(m.id)) continue;
        const s = scoreMember(m, req, need.role, load, need.hoursPerWeek);
        if (s.eligible && (!best || s.score > best.s.score)) best = { m, s };
      }
      if (!best) {
        gaps.push(`No eligible member for a ${ROLE_LABEL[need.role].toLowerCase()} seat (${need.role})`);
        continue;
      }
      seated.add(best.m.id);
      team.push({ memberId: best.m.id, role: need.role, hoursPerWeek: need.hoursPerWeek, score: best.s.score, reasons: best.s.reasons });
    }
  }
  return { team, gaps };
}

// ---------- Writes ----------

const record = (store: Store, orgId: string, by: string, action: string, detail: Record<string, unknown>, at = nowIso()) =>
  store.audit({ id: newId(), orgId, at, actor: by, action, taskId: null, detail });

const decision = (store: Store, orgId: string, by: string, gate: string, outcome: Feedback['outcome'], agentId: string, summary: string) =>
  record(store, orgId, by, 'network.decision', { gate, outcome, agentId, summary });

/** A member applies or edits their own profile. Status, certification and pod stay as a person set them. */
// ---------- Resumes ----------

/** Accepted resume formats, by the type the browser sends, with the first bytes each real file starts with. */
export const RESUME_TYPES: Record<string, { ext: string; magic: number[] }> = {
  'application/pdf': { ext: 'pdf', magic: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: 'docx', magic: [0x50, 0x4b, 0x03, 0x04] }, // zip
  'application/msword': { ext: 'doc', magic: [0xd0, 0xcf, 0x11, 0xe0] }, // OLE
};
/** Under the 4.5 MB request limit of the API functions. */
export const RESUME_MAX_BYTES = 4 * 1024 * 1024;
export const RESUME_BUCKET = 'cxo-resumes';

const EXT_TYPE: Record<string, string> = Object.fromEntries(Object.entries(RESUME_TYPES).map(([t, v]) => [v.ext, t]));

/** Checks an uploaded resume: PDF or Word, not empty, within the size limit, and its bytes really are that format. */
export function checkResume(bytes: Uint8Array, declaredType: string, fileName: string): { type: string; ext: string; name: string } {
  const name = text(fileName.split(/[\\/]/).pop() ?? '', 120) || 'resume';
  const byExt = EXT_TYPE[(name.split('.').pop() ?? '').toLowerCase()];
  const type = RESUME_TYPES[declaredType] ? declaredType : byExt;
  if (!type) throw new NetworkError('Upload your resume as a PDF or Word file');
  if (!bytes.length) throw new NetworkError('That file is empty');
  if (bytes.length > RESUME_MAX_BYTES) throw new NetworkError('Your resume must be 4 MB or smaller');
  const { ext, magic } = RESUME_TYPES[type];
  if (!magic.every((b, i) => bytes[i] === b)) throw new NetworkError('That file does not look like a PDF or Word document');
  return { type, ext, name };
}

/** The storage path for a member's resume; a new upload replaces the old one of the same format. */
export const resumePath = (memberId: string, ext: string) => `${memberId.replace(/[^a-zA-Z0-9-]/g, '')}/resume.${ext}`;

export async function recordResume(store: Store, orgId: string, memberId: string, file: { path: string; name: string; size: number; type: string }): Promise<void> {
  await record(store, orgId, memberId, 'network.resume', { memberId, path: file.path, name: text(file.name, 120), size: file.size, type: file.type, summary: `Resume uploaded (${text(file.name, 120)})` });
}

export async function saveMember(store: Store, orgId: string, memberId: string, email: string, input: Record<string, unknown>, referral?: unknown): Promise<Member> {
  const profile = cleanProfile(input);
  if (!profile.name) throw new NetworkError('Add your name');
  if (!profile.skills.length) throw new NetworkError('Pick at least one skill');
  const net = await loadNetwork(store, orgId);
  const isNew = !net.members.some((m) => m.id === memberId);
  const ref = isNew ? cleanReferral(referral) : null;
  await record(store, orgId, memberId, 'network.member', { memberId, email: text(email, 120), profile, ...(ref ? { ref } : {}), summary: isNew ? `${profile.name} applied to the CxO Network${ref ? ` (via ${ref.source})` : ''}` : `${profile.name} updated their network profile` });
  return memberView(await loadNetwork(store, orgId), memberId).member!;
}

/** A person activates, pauses or declines a member, and may set certification, seniority and pod. */
export async function setMemberStatus(store: Store, orgId: string, memberId: string, change: { status?: MemberStatus; certification?: Certification; seniority?: Seniority; podId?: string | null }, by: string): Promise<void> {
  const net = await loadNetwork(store, orgId);
  const m = net.members.find((x) => x.id === memberId);
  if (!m) throw new NetworkError('Member not found');
  const detail: Record<string, unknown> = { memberId };
  if (change.status !== undefined) detail.status = pick(change.status, MEMBER_STATUSES, m.status);
  if (change.certification !== undefined) detail.certification = pick(change.certification, CERTIFICATIONS, m.certification);
  if (change.seniority !== undefined) detail.seniority = pick(change.seniority, SENIORITIES, m.seniority);
  if (change.podId !== undefined) {
    if (change.podId && !net.pods.some((p) => p.id === change.podId)) throw new NetworkError('Pod not found');
    detail.podId = change.podId || null;
  }
  const activating = m.status === 'applied' && (detail.status === 'active' || detail.status === 'declined');
  detail.summary = `${m.name || 'A member'}: ${detail.status ?? m.status}${detail.certification ? `, ${detail.certification} certification` : ''}`;
  await record(store, orgId, by, 'network.member_status', detail);
  if (activating) {
    const edited = detail.seniority !== undefined && detail.seniority !== m.seniority;
    const outcome = detail.status === 'declined' ? 'rejected' : edited ? 'approved_with_edits' : 'approved';
    await decision(store, orgId, by, 'network_activate', outcome, 'network-recruiter', `${m.name}: ${outcome}`);
  }
}

export async function savePod(store: Store, orgId: string, input: { id?: string; name?: string; ownerId?: string; memberIds?: string[] }, by: string): Promise<Pod> {
  const net = await loadNetwork(store, orgId);
  const prev = input.id ? net.pods.find((p) => p.id === input.id) : undefined;
  const name = text(input.name, 80) || prev?.name || '';
  if (!name) throw new NetworkError('Name the pod');
  const known = new Set(net.members.map((m) => m.id));
  const ownerId = text(input.ownerId, 80) || prev?.ownerId || '';
  if (!known.has(ownerId)) throw new NetworkError('The pod owner must be a member');
  const memberIds = (input.memberIds ?? prev?.memberIds ?? []).filter((id) => known.has(id)).slice(0, 20);
  const pod: Pod = { id: prev?.id ?? newId(), name, ownerId, memberIds: memberIds.includes(ownerId) ? memberIds : [ownerId, ...memberIds], createdAt: prev?.createdAt ?? nowIso() };
  await record(store, orgId, by, 'network.pod', { pod, summary: `Pod ${name} saved` });
  return pod;
}

export interface RequestInput {
  title?: string; brief?: string; client?: string; dealId?: string | null; skills?: unknown; industry?: string; roles?: unknown;
  budgetUsd?: number; weeks?: number; source?: Source; sourcedBy?: string | null; podId?: string | null; requiredCertification?: Certification; regions?: unknown; startBy?: string;
}

/** A person (or the CRM's "Staff this deal") opens a staffing request; the matcher proposes a team straight away. */
export async function createRequest(store: Store, orgId: string, input: RequestInput, by: string): Promise<StaffingRequest> {
  const title = text(input.title, 120);
  if (!title) throw new NetworkError('Give the request a title');
  const budgetUsd = Math.round(num(input.budgetUsd, 0, 5_000_000, 0) * 100) / 100;
  if (budgetUsd <= 0) throw new NetworkError('Add the contract value in dollars');
  const net = await loadNetwork(store, orgId);
  const source = pick(input.source, SOURCES, 'sixxab');
  const sourcedBy = source === 'member' ? text(input.sourcedBy, 80) || null : null;
  if (source === 'member' && (!sourcedBy || !net.members.some((m) => m.id === sourcedBy))) throw new NetworkError('Pick the member who brought this work in');
  if (source === 'member' && sourcedBy) {
    const hit = clientConflict(protectedClients(net, sourcedBy), text(input.client, 120));
    if (hit) {
      const who = net.members.find((m) => m.id === sourcedBy)?.name || 'This member';
      throw new NetworkError(`${hit.client} came to ${who} through SIXXAB, so under the partner terms it stays SIXXAB-sourced until ${hit.until.slice(0, 10)}. Set who brought it in to SIXXAB.`);
    }
  }
  const podId = input.podId && net.pods.some((p) => p.id === input.podId) ? input.podId : null;
  const req: StaffingRequest = {
    id: newId(), title, brief: longText(input.brief, 2000), client: text(input.client, 120), dealId: text(input.dealId, 80) || null,
    skills: list(input.skills, NETWORK_SKILLS), industry: (NETWORK_INDUSTRIES as readonly string[]).includes(String(input.industry)) ? String(input.industry) : '', roles: cleanRoles(input.roles),
    budgetUsd, weeks: Math.round(num(input.weeks, 1, 104, 4)), source, sourcedBy, podId,
    requiredCertification: pick(input.requiredCertification, CERTIFICATIONS, 'none'), regions: list(input.regions, ['us', 'in']).map((r) => r.toUpperCase()),
    startBy: /^\d{4}-\d{2}-\d{2}$/.test(String(input.startBy ?? '')) ? String(input.startBy) : '', status: 'open', createdAt: nowIso(),
  };
  await record(store, orgId, by, 'network.request', { request: req, summary: `Staffing request: ${title} ($${budgetUsd.toLocaleString('en-US')})` });
  await proposeMatch(store, orgId, req.id);
  return req;
}

/** The matcher proposes a team. At L3 (and under the $10,000 floor) it approves itself; otherwise it waits for a person. */
export async function proposeMatch(store: Store, orgId: string, requestId: string): Promise<Match> {
  const net = await loadNetwork(store, orgId);
  const req = net.requests.find((r) => r.id === requestId);
  if (!req) throw new NetworkError('Request not found');
  if (!['open', 'proposed'].includes(req.status)) throw new NetworkError('This request is already being staffed');
  const pool = req.podId ? net.members.filter((m) => net.pods.find((p) => p.id === req.podId)?.memberIds.includes(m.id)) : net.members;
  const { team, gaps } = matchTeam(pool, req, workload(net));
  const match: Match = { id: newId(), requestId, team, gaps, status: 'proposed', proposedAt: nowIso(), decidedBy: null, decidedAt: null, offersSent: false };
  await record(store, orgId, 'network-matcher', 'network.match', { match, summary: `Proposed a team of ${team.length} for ${req.title}${gaps.length ? ` (${gaps.length} seat${gaps.length === 1 ? '' : 's'} unfilled)` : ''}` });
  const gate = networkGate(net, 'network_match');
  if (team.length && !gaps.length && effectiveGate(gate, cents(req.budgetUsd)) === 'auto_execute') {
    await record(store, orgId, 'network-matcher', 'network.match_decision', { matchId: match.id, approve: true, auto: true, summary: `Team for ${req.title} approved at L3` });
    return { ...match, status: 'approved' };
  }
  return match;
}

/** A person approves (optionally with an edited team) or rejects a proposed team. */
export async function decideMatch(store: Store, orgId: string, matchId: string, choice: { approve: boolean; team?: { memberId: string; role: Role; hoursPerWeek?: number }[] }, by: string): Promise<void> {
  const net = await loadNetwork(store, orgId);
  const m = net.matches.find((x) => x.id === matchId);
  if (!m) throw new NetworkError('Match not found');
  if (m.status !== 'proposed') throw new NetworkError('This team was already decided');
  let team: Seat[] | undefined;
  if (choice.approve && choice.team) {
    const known = new Map(net.members.map((x) => [x.id, x]));
    const seen = new Set<string>();
    team = [];
    for (const s of choice.team.slice(0, 20)) {
      const mem = known.get(s.memberId);
      if (!mem || mem.status !== 'active' || seen.has(s.memberId)) continue;
      seen.add(s.memberId);
      const was = m.team.find((t) => t.memberId === s.memberId);
      const role = pick(s.role, ROLES, 'specialist');
      team.push({ memberId: s.memberId, role, hoursPerWeek: Math.round(num(s.hoursPerWeek, 1, 60, was?.hoursPerWeek ?? 10)), score: was?.score ?? 0, reasons: was?.reasons ?? ['picked by a person'] });
    }
    if (!team.length) throw new NetworkError('Keep at least one active member on the team');
  }
  if (choice.approve && !(team ?? m.team).length) throw new NetworkError('This proposal has nobody on it; open the request again to rematch');
  const edited = Boolean(team) && JSON.stringify(team!.map((t) => [t.memberId, t.role])) !== JSON.stringify(m.team.map((t) => [t.memberId, t.role]));
  await record(store, orgId, by, 'network.match_decision', { matchId, approve: choice.approve, team, summary: choice.approve ? 'Team approved' : 'Team rejected' });
  await decision(store, orgId, by, 'network_match', !choice.approve ? 'rejected' : edited ? 'approved_with_edits' : 'approved', 'network-matcher', choice.approve ? 'Team approved' : 'Team rejected');
}

/** Makes the offers visible to the team in the member app. Nothing is emailed or texted. */
export async function sendOffers(store: Store, orgId: string, matchId: string, by: string): Promise<number> {
  const net = await loadNetwork(store, orgId);
  const m = net.matches.find((x) => x.id === matchId);
  if (!m) throw new NetworkError('Match not found');
  if (m.status !== 'approved') throw new NetworkError('Approve the team before sending offers');
  if (m.offersSent) throw new NetworkError('Offers for this team were already sent');
  const req = net.requests.find((r) => r.id === m.requestId)!;
  const podOwner = req.podId ? net.pods.find((p) => p.id === req.podId)?.ownerId ?? null : null;
  const split = computeSplit(req.budgetUsd, req.source, m.team, podOwner);
  const offers: Offer[] = m.team.map((s) => ({
    id: newId(), requestId: req.id, matchId, memberId: s.memberId, role: s.role, hoursPerWeek: s.hoursPerWeek,
    payUsd: split.lines.filter((l) => l.memberId === s.memberId).reduce((n, l) => n + l.cents, 0) / 100,
    status: 'sent', sentAt: nowIso(), repliedAt: null, note: '',
  }));
  await record(store, orgId, by, 'network.offer', { matchId, requestId: req.id, offers, summary: `Sent ${offers.length} offer${offers.length === 1 ? '' : 's'} for ${req.title}` });
  await decision(store, orgId, by, 'network_offer', 'approved', 'network-matcher', `Offers sent for ${req.title}`);
  return offers.length;
}

/** A member accepts or declines their own offer. */
export async function replyToOffer(store: Store, orgId: string, memberId: string, offerId: string, accept: boolean, note = ''): Promise<void> {
  const net = await loadNetwork(store, orgId);
  const o = net.offers.find((x) => x.id === offerId);
  if (!o || o.memberId !== memberId) throw new NetworkError('That offer is not yours');
  if (o.status !== 'sent') throw new NetworkError('You already answered this offer');
  await record(store, orgId, memberId, 'network.offer_reply', { offerId, accept: Boolean(accept), note: text(note, 300), summary: accept ? 'Offer accepted' : 'Offer declined' });
}

const NEXT: Partial<Record<RequestStatus, RequestStatus[]>> = {
  open: ['cancelled'], proposed: ['cancelled'], offered: ['cancelled'], staffed: ['active', 'cancelled'], active: ['delivered', 'cancelled'], delivered: ['closed'],
};

/** A person moves an engagement on: staffed → active → delivered → closed (or cancels it). */
export async function setRequestStatus(store: Store, orgId: string, requestId: string, status: RequestStatus, by: string): Promise<void> {
  const net = await loadNetwork(store, orgId);
  const r = net.requests.find((x) => x.id === requestId);
  if (!r) throw new NetworkError('Request not found');
  if (!(NEXT[r.status] ?? []).includes(status)) throw new NetworkError(`A ${r.status} request can't move to ${status}`);
  await record(store, orgId, by, 'network.request_status', { requestId, status, summary: `${r.title}: ${status}` });
  if (status === 'delivered') await decision(store, orgId, by, 'network_qa', 'approved', 'network-delivery-qa', `${r.title} signed off`);
}

export async function rateMember(store: Store, orgId: string, requestId: string, memberId: string, score: number, note: string, by: string): Promise<void> {
  const net = await loadNetwork(store, orgId);
  const r = net.requests.find((x) => x.id === requestId);
  if (!r || !['delivered', 'closed'].includes(r.status)) throw new NetworkError('Rate members once the work is delivered');
  if (!net.offers.some((o) => o.requestId === requestId && o.memberId === memberId && o.status === 'accepted')) throw new NetworkError('That member was not on this team');
  const s = Math.round(num(score, 1, 5, 0));
  if (s < 1) throw new NetworkError('Rate from 1 to 5');
  await record(store, orgId, by, 'network.rating', { requestId, memberId, score: s, note: text(note, 300), summary: `Rated ${s}/5 on ${r.title}` });
}

// ---------- Credits ----------

const ACCOUNT = { rewards: 'sixxab:rewards', redemptions: 'sixxab:redemptions', member: (id: string) => `member:${id}` };

export function creditBalance(ledger: LedgerEntry[], memberId: string): number {
  const acct = ACCOUNT.member(memberId);
  return ledger.reduce((n, e) => n + (e.credit === acct ? e.amount : 0) - (e.debit === acct ? e.amount : 0), 0);
}

const EARN: CreditKind[] = ['bonus', 'certification', 'referral'];

/** Earned this calendar month (UTC), for the monthly cap. */
export function earnedThisMonth(ledger: LedgerEntry[], memberId: string, atIso: string): number {
  const month = atIso.slice(0, 7);
  return ledger.filter((e) => e.memberId === memberId && EARN.includes(e.kind) && e.at.slice(0, 7) === month).reduce((n, e) => n + e.amount, 0);
}

/**
 * Records Credits for one member. Earning kinds move from SIXXAB's rewards account to the member, within the monthly cap.
 * A redemption moves from the member to SIXXAB and can't exceed the balance. "adjust" corrects in either direction
 * (a negative amount takes Credits back, never below zero). There is no transfer between members and no cash-out.
 */
export async function grantCredits(store: Store, orgId: string, memberId: string, amount: number, kind: CreditKind, note: string, by: string, at = nowIso()): Promise<LedgerEntry> {
  if (!(CREDIT_KINDS as readonly string[]).includes(kind)) throw new NetworkError('Unknown Credits kind');
  if (!Number.isInteger(amount) || amount === 0) throw new NetworkError('Use a whole number of Credits');
  if (Math.abs(amount) > 10_000) throw new NetworkError('That is more Credits than one entry allows');
  if (amount < 0 && kind !== 'adjust') throw new NetworkError('Use a positive amount');
  const net = await loadNetwork(store, orgId);
  if (!net.members.some((m) => m.id === memberId)) throw new NetworkError('Member not found');
  const balance = creditBalance(net.ledger, memberId);
  if (EARN.includes(kind) && earnedThisMonth(net.ledger, memberId, at) + amount > MONTHLY_CREDIT_CAP) throw new NetworkError(`That passes the monthly cap of ${MONTHLY_CREDIT_CAP} Credits for this member`);
  const out = kind === 'redeem' || (kind === 'adjust' && amount < 0);
  const qty = Math.abs(amount);
  if (out && qty > balance) throw new NetworkError(`That is more than the member's balance of ${balance} Credits`);
  const entry: LedgerEntry = {
    id: newId(), at, kind, amount: qty, memberId, note: text(note, 200), by,
    debit: out ? ACCOUNT.member(memberId) : ACCOUNT.rewards,
    credit: out ? ACCOUNT.redemptions : ACCOUNT.member(memberId),
  };
  await record(store, orgId, by, 'network.credit', { entry, summary: `${out ? '-' : '+'}${qty} Credits (${kind})` }, at);
  if (kind !== 'redeem') await decision(store, orgId, by, 'network_credit_bonus', 'approved', 'network-payouts', `${qty} Credits`);
  return entry;
}

// ---------- Payouts ----------

/** Builds the payout batch for a delivered engagement from the agreed split. A person approves it and pays outside SIXXAB. */
export async function preparePayout(store: Store, orgId: string, requestId: string, by: string, inrPerUsd: number): Promise<string> {
  const net = await loadNetwork(store, orgId);
  const req = net.requests.find((r) => r.id === requestId);
  if (!req) throw new NetworkError('Request not found');
  if (!['delivered', 'closed'].includes(req.status)) throw new NetworkError('Prepare payouts once the work is delivered');
  if (net.payouts.some((p) => p.requestId === requestId && p.status !== 'rejected')) throw new NetworkError('A payout batch for this engagement already exists');
  const team = net.offers.filter((o) => o.requestId === requestId && o.status === 'accepted').map((o) => ({ memberId: o.memberId, role: o.role }));
  if (!team.length) throw new NetworkError('Nobody accepted an offer on this engagement');
  const podOwner = req.podId ? net.pods.find((p) => p.id === req.podId)?.ownerId ?? null : null;
  const split = computeSplit(req.budgetUsd, req.source, team, podOwner);
  const rate = num(inrPerUsd, 1, 1000, 85);
  const currency = (id: string | null) => net.members.find((m) => m.id === id)?.payoutCurrency ?? 'USD';
  const lines: PayoutLine[] = split.lines.map((l) => {
    const c = currency(l.memberId);
    return { ...l, currency: c, localAmount: c === 'INR' ? Math.round((l.cents / 100) * rate) : l.cents / 100 };
  });
  const batch: PayoutBatch = { id: newId(), requestId, lines, takeCents: split.takeCents, inrPerUsd: rate, status: 'prepared', preparedAt: nowIso(), decidedBy: null, paidRef: '' };
  await record(store, orgId, by, 'network.payout', { batch, summary: `Payout batch prepared for ${req.title}: $${(split.poolCents / 100).toLocaleString('en-US')} to ${lines.length} payee${lines.length === 1 ? '' : 's'}` });
  return batch.id;
}

export async function decidePayout(store: Store, orgId: string, batchId: string, approve: boolean, by: string): Promise<void> {
  const net = await loadNetwork(store, orgId);
  const b = net.payouts.find((p) => p.id === batchId);
  if (!b) throw new NetworkError('Payout batch not found');
  if (b.status !== 'prepared') throw new NetworkError('This batch was already decided');
  await record(store, orgId, by, 'network.payout_decision', { batchId, approve: Boolean(approve), summary: approve ? 'Payout batch approved' : 'Payout batch rejected' });
  await decision(store, orgId, by, 'network_payout', approve ? 'approved' : 'rejected', 'network-payouts', approve ? 'Payout approved' : 'Payout rejected');
}

/** A person records that they paid the approved batch outside SIXXAB (bank, Wise, payroll), with their reference. */
export async function markPayoutPaid(store: Store, orgId: string, batchId: string, reference: string, by: string): Promise<void> {
  const net = await loadNetwork(store, orgId);
  const b = net.payouts.find((p) => p.id === batchId);
  if (!b) throw new NetworkError('Payout batch not found');
  if (b.status !== 'approved') throw new NetworkError('Only an approved batch can be marked paid');
  await record(store, orgId, by, 'network.payout_paid', { batchId, reference: text(reference, 120), summary: 'Payout batch marked paid' });
}

// ---------- Partner businesses and the non-solicit rule ----------

const MONTH_MS = 30.44 * 24 * 3600 * 1000;
const CLIENT_NOISE = new Set(['the', 'inc', 'llc', 'llp', 'ltd', 'pllc', 'pc', 'pa', 'co', 'corp', 'corporation', 'company', 'limited', 'pvt', 'private']);

/** "The Barber Law Firm, PLLC" and "barber law firm" are the same client. */
export function normalizeClient(name: string): string {
  return String(name ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w && !CLIENT_NOISE.has(w)).join(' ');
}

export function sameClient(a: string, b: string): boolean {
  const x = normalizeClient(a);
  const y = normalizeClient(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 5 && ` ${long} `.includes(` ${short} `);
}

/**
 * The clients a member met through SIXXAB: engagements they accepted that got staffed, which SIXXAB or a partner
 * brought in (not the member themselves). Each stays protected while the work runs and for NON_SOLICIT_MONTHS after
 * the engagement's last change.
 */
export function protectedClients(net: Pick<NetworkState, 'requests' | 'offers'>, memberId: string, now = Date.now()): ProtectedClient[] {
  const out = new Map<string, ProtectedClient>();
  const reqs = new Map(net.requests.map((r) => [r.id, r]));
  for (const o of net.offers) {
    if (o.memberId !== memberId || o.status !== 'accepted') continue;
    const r = reqs.get(o.requestId);
    if (!r || !r.client.trim() || !['staffed', 'active', 'delivered', 'closed'].includes(r.status)) continue;
    if (r.source === 'member' && r.sourcedBy === memberId) continue;
    const from = ['delivered', 'closed'].includes(r.status) ? Date.parse(r.updatedAt ?? r.createdAt) : now;
    const until = new Date((Number.isFinite(from) ? from : now) + NON_SOLICIT_MONTHS * MONTH_MS).toISOString();
    if (Date.parse(until) <= now) continue;
    const key = normalizeClient(r.client);
    const prev = out.get(key);
    if (!prev || prev.until < until) out.set(key, { client: r.client.trim(), until, requestId: r.id });
  }
  return [...out.values()];
}

/** The protected client a company name matches, if any. */
export function clientConflict(list: ProtectedClient[], company: string): ProtectedClient | null {
  return company ? list.find((p) => sameClient(p.client, company)) ?? null : null;
}

export interface VentureEligibility { eligible: boolean; steps: { key: 'active' | 'certified' | 'delivered'; label: string; done: boolean }[] }

/** What a member needs before they can ask to run their own business on sixxab.ai. */
export function ventureEligibility(net: Pick<NetworkState, 'members' | 'requests' | 'offers'>, memberId: string): VentureEligibility {
  const m = net.members.find((x) => x.id === memberId);
  const reqs = new Map(net.requests.map((r) => [r.id, r]));
  const delivered = net.offers.some((o) => o.memberId === memberId && o.status === 'accepted' && ['delivered', 'closed'].includes(reqs.get(o.requestId)?.status ?? ''));
  const steps: VentureEligibility['steps'] = [
    { key: 'active', label: 'Be an active member of the network', done: m?.status === 'active' },
    { key: 'certified', label: 'Hold a SIXXAB certification (Foundation or higher)', done: !!m && ord(m.certification) >= ord('foundation') },
    { key: 'delivered', label: 'Deliver your first project with the network', done: delivered },
  ];
  return { eligible: steps.every((x) => x.done), steps };
}

/** The member's newest partner business, if they have asked for one. */
export function currentVenture(net: Pick<NetworkState, 'ventures'>, memberId: string): Venture | null {
  const mine = net.ventures.filter((v) => v.memberId === memberId);
  return mine.length ? mine[mine.length - 1] : null;
}

/** A member asks to run their own business on sixxab.ai and accepts the partner terms. A person decides. */
export async function requestVenture(store: Store, orgId: string, memberId: string, input: { businessName?: unknown; summary?: unknown; acceptTerms?: unknown }): Promise<Venture> {
  const net = await loadNetwork(store, orgId);
  const el = ventureEligibility(net, memberId);
  if (!el.eligible) throw new NetworkError(`Before you can start your own business on sixxab.ai: ${el.steps.filter((x) => !x.done).map((x) => x.label.toLowerCase()).join('; ')}.`);
  const cur = currentVenture(net, memberId);
  if (cur && cur.status !== 'declined') throw new NetworkError(cur.status === 'requested' ? 'Your request is already with SIXXAB' : 'You already have a partner business linked');
  const businessName = text(input.businessName, 80);
  if (!businessName) throw new NetworkError('Name your business');
  if (input.acceptTerms !== true) throw new NetworkError('Accept the partner terms to send your request');
  const venture: Venture = {
    id: newId(), memberId, businessName, summary: longText(input.summary, 600), termsVersion: PARTNER_TERMS_VERSION, status: 'requested',
    requestedAt: nowIso(), decidedBy: null, decidedAt: null, note: '', orgId: null, linkedAt: null,
  };
  const name = net.members.find((m) => m.id === memberId)?.name || 'A member';
  await record(store, orgId, memberId, 'network.venture', { venture, summary: `${name} asked to run ${businessName} on sixxab.ai and accepted the partner terms (${PARTNER_TERMS_VERSION})` });
  return venture;
}

/** A person approves, declines or pauses a partner business. Approving checks the member still qualifies. */
export async function decideVenture(store: Store, orgId: string, ventureId: string, choice: 'approve' | 'decline' | 'pause', note: string, by: string): Promise<void> {
  const net = await loadNetwork(store, orgId);
  const v = net.ventures.find((x) => x.id === ventureId);
  if (!v) throw new NetworkError('Partner business not found');
  if (!['approve', 'decline', 'pause'].includes(choice)) throw new NetworkError('Approve, decline or pause');
  if (choice === 'pause' && v.status !== 'approved') throw new NetworkError('Only an approved partner business can be paused');
  if (choice === 'decline' && v.status !== 'requested') throw new NetworkError('This request was already decided');
  if (choice === 'approve') {
    if (!['requested', 'paused'].includes(v.status)) throw new NetworkError('This request was already decided');
    if (!ventureEligibility(net, v.memberId).eligible) throw new NetworkError('This member no longer meets the conditions (active, certified, a delivered project)');
  }
  const verb = choice === 'approve' ? (v.status === 'paused' ? 'resumed' : 'approved') : choice === 'pause' ? 'paused' : 'declined';
  await record(store, orgId, by, 'network.venture_decision', { ventureId, choice, note: text(note, 300), summary: `Partner business ${v.businessName}: ${verb}` });
  if (v.status === 'requested') await decision(store, orgId, by, 'network_venture', choice === 'approve' ? 'approved' : 'rejected', 'network-recruiter', `${v.businessName}: ${verb}`);
}

/** Links an approved partner business to the member's own sixxab.ai workspace the first time they open it. */
export async function linkVenture(store: Store, homeOrgId: string, memberId: string, workspaceOrgId: string): Promise<Venture> {
  const net = await loadNetwork(store, homeOrgId);
  const v = currentVenture(net, memberId);
  if (!v || v.status !== 'approved') throw new NetworkError(v?.status === 'paused' ? 'Your partner business is paused. Contact SIXXAB.' : 'Your partner business is not approved yet');
  if (workspaceOrgId === homeOrgId) throw new NetworkError('This account runs the network. Sign in with your own account to start your business.');
  if (v.orgId && v.orgId !== workspaceOrgId) throw new NetworkError('Your partner business is already linked to another workspace');
  if (!v.orgId) await record(store, homeOrgId, memberId, 'network.venture_link', { ventureId: v.id, orgId: workspaceOrgId, summary: `${v.businessName} opened on sixxab.ai` });
  return { ...v, orgId: workspaceOrgId };
}

// ---------- Gates ----------

/** Only a person changes a gate's level; money and contract gates have hard ceilings. */
export async function setGateLevel(store: Store, orgId: string, key: string, level: AutonomyLevel, by: string): Promise<void> {
  const g = NETWORK_GATES.find((x) => x.key === key);
  if (!g) throw new NetworkError('Unknown gate');
  if (![1, 2, 3].includes(level)) throw new NetworkError('Pick L1, L2 or L3');
  if (level > g.maxLevel) throw new NetworkError(`${g.label} can go no higher than L${g.maxLevel}`);
  await record(store, orgId, by, 'network.gate', { key, level, summary: `${g.label}: L${level}` });
}

// ---------- Views ----------

export interface MemberOffer { id: string; requestId: string; title: string; brief: string; role: Role; hoursPerWeek: number; weeks: number; payUsd: number; startBy: string; status: Offer['status']; client?: string; engagement: RequestStatus }

export interface MemberVenture { eligibility: VentureEligibility; current: Venture | null; protectedClients: ProtectedClient[]; terms: string[]; termsVersion: string; nonSolicitMonths: number }

export interface MemberView {
  member: Member | null;
  offers: MemberOffer[];
  venture: MemberVenture;
  credits: { balance: number; entries: LedgerEntry[]; monthlyCap: number };
  earnings: { pendingUsd: number; approvedUsd: number; paidUsd: number; lines: { title: string; usd: number; currency: string; localAmount: number; status: PayoutBatch['status']; role: PayoutLine['role']; at: string }[]; months: MonthTotal[] };
}

/** Everything one member may see, and nothing about anyone else. The client's name shows once the engagement is running. */
export function memberView(net: NetworkState, memberId: string, now = Date.now()): MemberView {
  const member = net.members.find((m) => m.id === memberId) ?? null;
  const reqs = new Map(net.requests.map((r) => [r.id, r]));
  const offers: MemberOffer[] = net.offers.filter((o) => o.memberId === memberId).map((o) => {
    const r = reqs.get(o.requestId)!;
    const running = o.status === 'accepted' && ['active', 'delivered', 'closed'].includes(r.status);
    const view: MemberOffer = { id: o.id, requestId: o.requestId, title: r.title, brief: r.brief, role: o.role, hoursPerWeek: o.hoursPerWeek, weeks: r.weeks, payUsd: o.payUsd, startBy: r.startBy, status: o.status, engagement: r.status };
    if (running) view.client = r.client;
    return view;
  }).reverse();
  const entries = net.ledger.filter((e) => e.memberId === memberId).reverse();
  const lines: MemberView['earnings']['lines'] = [];
  const sum = { pendingUsd: 0, approvedUsd: 0, paidUsd: 0 };
  for (const b of net.payouts) {
    if (b.status === 'rejected') continue;
    for (const l of b.lines.filter((x) => x.memberId === memberId)) {
      const usd = l.cents / 100;
      const title = reqs.get(b.requestId)?.title ?? 'Engagement';
      lines.push({ title: b.label ? `${title}: ${b.label}` : title, usd, currency: l.currency, localAmount: l.localAmount, status: b.status, role: l.role, at: b.preparedAt });
      if (b.status === 'paid') sum.paidUsd += usd;
      else if (b.status === 'approved') sum.approvedUsd += usd;
      else sum.pendingUsd += usd;
    }
  }
  return {
    member,
    offers,
    venture: {
      eligibility: ventureEligibility(net, memberId), current: currentVenture(net, memberId), protectedClients: protectedClients(net, memberId),
      terms: PARTNER_TERMS, termsVersion: PARTNER_TERMS_VERSION, nonSolicitMonths: NON_SOLICIT_MONTHS,
    },
    credits: { balance: creditBalance(net.ledger, memberId), entries, monthlyCap: MONTHLY_CREDIT_CAP },
    earnings: { ...sum, months: monthlyTotals(lines, now), lines: lines.reverse() },
  };
}
