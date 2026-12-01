// Growth engine phases 4 to 6: scores, tiers and improvement plans; the school connection (certification,
// recertification, cases and teaching) and members' money; the quarterly league and agent royalties.
//
// Scores are worked out from events the rest of the engine already writes (ratings, milestone reviews, client reviews,
// deliveries, decisions at every gate), over a rolling six months, so nothing here can be typed in by hand. A factor with
// no data yet drops out and the others are reweighted. Every score is shown to the person it is about, with the facts
// behind it, and can be appealed to a person.
//
// People stay in charge of everything that matters: the Coach drafts improvement plans and the member (or pod partner)
// agrees them; a person records exam results, publishes cases, grants league awards, approves agent listings and decides
// appeals. Credits stay a closed-loop reward with no cash value, inside the 500-a-month cap; anything over the cap is
// simply not granted, and the answer says so.
//
// Every record is an append-only audit event in the network home. No schema change.
import { newId, type Store } from './store.js';
import { LEAD_EVENTS, computeLeadDesk, type LeadDesk } from './consulting.js';
import { ENGINE_EVENTS, computeEngine, type EngineState, type Milestone } from './engine.js';
import {
  CERTIFICATIONS, MONTHLY_CREDIT_CAP, NETWORK_EVENTS, NetworkError, certDueAt, computeNetwork, creditBalance, earnedThisMonth, effectiveCertification,
  grantCredits, setMemberStatus, type Certification, type LedgerEntry, type Member, type NetworkState, type Pod,
} from './network.js';
import { FOUNDATION_CREDITS, FOUNDATION_PRICE, FOUNDING_OFFER } from './offer.js';
import type { AuditEvent, Feedback } from './types.js';

// ---------- Vocabulary ----------

export const WINDOW_DAYS = 182;
export const PERSON_WEIGHTS = { ratings: 35, qa: 25, onTime: 15, certification: 15, helping: 10 } as const;
export const POD_WEIGHTS = { outcome: 35, qa: 25, onTime: 15, cost: 15, renewals: 10 } as const;
export const AGENT_WEIGHTS = { noRework: 30, approval: 25, volume: 20, cost: 15, qa: 10 } as const;
/** A score needs facts behind at least this much of its weight before it is shown as a number. */
export const MIN_KNOWN_WEIGHT = 40;

export const TIERS = [
  { id: 'platinum', label: 'Platinum', min: 90, unlocks: 'First pick on large deals, mentoring other pods, partner business eligibility' },
  { id: 'gold', label: 'Gold', min: 75, unlocks: 'All leads, teaching at school, a 500-Credit quarterly award' },
  { id: 'silver', label: 'Silver', min: 60, unlocks: 'Pod partner-led leads up to $15,000' },
  { id: 'bronze', label: 'Bronze', min: 0, unlocks: 'Agent-led leads, a coach and a full improvement plan' },
] as const;
export type TierId = (typeof TIERS)[number]['id'];
export const tierFor = (score: number | null): TierId | null => (score === null ? null : TIERS.find((t) => score >= t.min)!.id);

export const LEAGUE = {
  qualityFloor: 0.7, collabPointsPerMember: 2, collabMaxPoints: 5, awardCredits: 500, awardMinScore: 75,
} as const;
/** Agents below this approval rate (with at least 5 decisions) are suggested for demotion; a person applies it. */
export const AGENT_DEMOTE_BELOW = 0.7;
export const ROYALTY_CREDITS = 25;
export const TEACHING_CREDITS = 100;

export const SCHOOL_TRACKS = [
  { id: 'foundation', label: 'Foundation', usd: FOUNDATION_PRICE.usd, inr: FOUNDATION_PRICE.inr, credits: FOUNDATION_CREDITS, needs: 'none', who: 'Every new member, emerging talent first', taughtBy: 'Recorded course plus a Tutor agent' },
  { id: 'practitioner', label: 'Practitioner', usd: 799, inr: 24_999, credits: 250, needs: 'foundation', who: 'Members who review agent work and run agent-led leads', taughtBy: 'Gold pods, live cohort' },
  { id: 'lead', label: 'Lead', usd: 1_999, inr: 59_999, credits: 500, needs: 'practitioner', who: 'Engagement leads and pod partners', taughtBy: 'Platinum pods and SIXXAB' },
  { id: 'recert', label: 'Recertification', usd: 199, inr: 6_999, credits: 50, needs: 'any', who: 'Every certified member, every 12 months', taughtBy: 'Exam plus a review of the last year\'s scores' },
] as const;
export type TrackId = (typeof SCHOOL_TRACKS)[number]['id'];
export const COHORT_SEAT = { usd: 399, inr: 14_999 } as const;
/** Members can pay up to half a course in Credits; one Credit is worth $1 (₹85) inside SIXXAB. */
export const CREDIT_SHARE_MAX = 0.5;
export const CREDIT_INR = 85;
/** Recertify within this many days of the due date. A last-year score of 75 or more means the short exam. */
export const RECERT_OPENS_DAYS = 60;
export const RECERT_FAST_TRACK_SCORE = 75;

export const LEAGUE_EVENTS = [
  'network.plan', 'network.plan_status', 'network.appeal', 'network.appeal_decision', 'network.school_enroll', 'network.school_paid',
  'network.school_result', 'network.school_cohort', 'network.case', 'network.teaching', 'network.award', 'network.agent_listing',
  'network.agent_listing_decision', 'network.agent_use', 'network.tax_setaside',
];

// ---------- Records ----------

export interface Factor { key: string; label: string; weight: number; value: number | null; detail: string }
export interface Scorecard { score: number | null; tier: TierId | null; factors: Factor[] }

export type PlanStatus = 'draft' | 'agreed' | 'done' | 'dropped';
export interface PlanStep { days: 30 | 60 | 90; text: string }
export interface Plan {
  id: string; subject: 'member' | 'pod'; subjectId: string; reason: string; trigger: 'drop' | 'qa' | 'asked'; scoreAtStart: number | null; target: number;
  steps: PlanStep[]; status: PlanStatus; createdAt: string; agreedAt: string | null; agreedBy: string | null; closedAt: string | null; note: string;
}

export interface Appeal { id: string; memberId: string; about: string; note: string; status: 'open' | 'upheld' | 'denied'; createdAt: string; decidedAt: string | null; decidedBy: string | null; answer: string }

export type EnrollStatus = 'enrolled' | 'paid' | 'passed' | 'failed' | 'cancelled';
export interface Enrollment {
  id: string; memberId: string; track: TrackId; certification: Certification; currency: 'USD' | 'INR'; price: number; creditsUsed: number; cashDue: number;
  fastTrack: boolean; status: EnrollStatus; enrolledAt: string; paidAt: string | null; paidRef: string; resultAt: string | null; examScore: number | null; resultNote: string; creditsEarned: number;
  /** Taken free under the pilot's founding offer (core/offer.ts). */
  founding?: boolean;
}
export interface CohortSale { id: string; organization: string; seats: number; currency: 'USD' | 'INR'; total: number; podId: string | null; at: string; by: string; reference: string }

export interface CaseStudy { id: string; requestId: string; title: string; industry: string; problem: string; approach: string; result: string; authorId: string | null; at: string; by: string }
export interface Teaching { id: string; memberId: string; title: string; credits: number; at: string; by: string }
export interface Award { id: string; quarter: string; podId: string; credits: number; splits: { memberId: string; credits: number }[]; at: string; by: string }

export interface AgentListing {
  id: string; memberId: string; name: string; summary: string; status: 'requested' | 'approved' | 'declined'; createdAt: string; decidedAt: string | null; decidedBy: string | null; uses: number; royalties: number;
}
export interface AgentUse { id: string; listingId: string; usedBy: string; note: string; credits: number; at: string }

export interface LeagueState {
  plans: Plan[]; appeals: Appeal[]; enrollments: Enrollment[]; cohorts: CohortSale[]; cases: CaseStudy[]; teaching: Teaching[]; awards: Award[];
  listings: AgentListing[]; uses: AgentUse[]; taxSetAside: Record<string, number>;
}

// ---------- Small helpers ----------

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const longText = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown, min: number, max: number, dflt: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const DAY_MS = 24 * 3600 * 1000;
const mean = (xs: number[]) => (xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : null);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const within = (at: string | null | undefined, from: number, to: number) => { const t = at ? Date.parse(at) : NaN; return Number.isFinite(t) && t >= from && t <= to; };

const record = (store: Store, orgId: string, by: string, action: string, detail: Record<string, unknown>, now = Date.now()) =>
  store.audit({ id: newId(), orgId, at: new Date(now).toISOString(), actor: by, action, taskId: null, detail });

/** The calendar quarter (UTC) a moment falls in, as "2026-Q4", and when it started. */
export function quarterOf(now = Date.now()): { id: string; start: number; end: number } {
  const d = new Date(now);
  const q = Math.floor(d.getUTCMonth() / 3);
  const start = Date.UTC(d.getUTCFullYear(), q * 3, 1);
  return { id: `${d.getUTCFullYear()}-Q${q + 1}`, start, end: Date.UTC(d.getUTCFullYear(), q * 3 + 3, 1) - 1 };
}

/** Grants up to `amount` Credits within the monthly cap. Returns what was granted (0 when the member is at the cap). */
async function grantCapped(store: Store, orgId: string, net: NetworkState, memberId: string, amount: number, kind: 'bonus' | 'certification', note: string, by: string, now: number): Promise<number> {
  const at = new Date(now).toISOString();
  const room = Math.max(0, MONTHLY_CREDIT_CAP - earnedThisMonth(net.ledger, memberId, at));
  const qty = Math.min(room, Math.round(amount));
  if (qty <= 0) return 0;
  await grantCredits(store, orgId, memberId, qty, kind, note, by, at);
  net.ledger.push({ id: 'pending', at, kind, amount: qty, memberId, note, by, debit: '', credit: `member:${memberId}` });
  return qty;
}

// ---------- Reducer ----------

export function computeLeague(events: AuditEvent[]): LeagueState {
  const plans = new Map<string, Plan>();
  const appeals = new Map<string, Appeal>();
  const enrollments = new Map<string, Enrollment>();
  const cohorts: CohortSale[] = [];
  const cases = new Map<string, CaseStudy>();
  const teaching: Teaching[] = [];
  const awards: Award[] = [];
  const listings = new Map<string, AgentListing>();
  const uses: AgentUse[] = [];
  const taxSetAside: Record<string, number> = {};
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    switch (e.action) {
      case 'network.plan': plans.set(d.plan.id, { ...d.plan }); break;
      case 'network.plan_status': {
        const p = plans.get(d.planId);
        if (!p) break;
        if (d.status === 'agreed' && p.status === 'draft') plans.set(p.id, { ...p, status: 'agreed', agreedAt: e.at, agreedBy: e.actor });
        else if ((d.status === 'done' || d.status === 'dropped') && (p.status === 'draft' || p.status === 'agreed')) plans.set(p.id, { ...p, status: d.status, closedAt: e.at, note: d.note ?? '' });
        break;
      }
      case 'network.appeal': appeals.set(d.appeal.id, { ...d.appeal }); break;
      case 'network.appeal_decision': {
        const a = appeals.get(d.appealId);
        if (a && a.status === 'open') appeals.set(a.id, { ...a, status: d.upheld ? 'upheld' : 'denied', decidedAt: e.at, decidedBy: e.actor, answer: d.answer ?? '' });
        break;
      }
      case 'network.school_enroll': enrollments.set(d.enrollment.id, { ...d.enrollment }); break;
      case 'network.school_paid': {
        const x = enrollments.get(d.enrollmentId);
        if (x && x.status === 'enrolled') enrollments.set(x.id, d.status === 'cancelled' ? { ...x, status: 'cancelled', resultAt: e.at, resultNote: d.reference ?? '' } : { ...x, status: 'paid', paidAt: e.at, paidRef: d.reference ?? '' });
        break;
      }
      case 'network.school_result': {
        const x = enrollments.get(d.enrollmentId);
        if (x && x.status === 'paid') enrollments.set(x.id, { ...x, status: d.pass ? 'passed' : 'failed', resultAt: e.at, examScore: d.score ?? null, resultNote: d.note ?? '', creditsEarned: d.credits ?? 0 });
        break;
      }
      case 'network.school_cohort': cohorts.push({ ...d.cohort }); break;
      case 'network.case': cases.set(d.caseStudy.id, { ...d.caseStudy }); break;
      case 'network.teaching': teaching.push({ ...d.teaching }); break;
      case 'network.award': awards.push({ ...d.award }); break;
      case 'network.agent_listing': listings.set(d.listing.id, { ...d.listing }); break;
      case 'network.agent_listing_decision': {
        const l = listings.get(d.listingId);
        if (l && l.status === 'requested') listings.set(l.id, { ...l, status: d.approve ? 'approved' : 'declined', decidedAt: e.at, decidedBy: e.actor });
        break;
      }
      case 'network.agent_use': {
        uses.push({ ...d.use });
        const l = listings.get(d.use.listingId);
        if (l) listings.set(l.id, { ...l, uses: l.uses + 1, royalties: l.royalties + (d.use.credits ?? 0) });
        break;
      }
      case 'network.tax_setaside': taxSetAside[d.memberId] = d.pct; break;
    }
  }
  return {
    plans: [...plans.values()], appeals: [...appeals.values()], enrollments: [...enrollments.values()], cohorts, cases: [...cases.values()],
    teaching, awards, listings: [...listings.values()], uses, taxSetAside,
  };
}

export interface Everything { events: AuditEvent[]; net: NetworkState; desk: LeadDesk; engine: EngineState; league: LeagueState }

/** The whole network home in one read: network, lead desk, engine and league. */
export async function loadEverything(store: Store, orgId: string, now = Date.now()): Promise<Everything> {
  const events = await store.listAuditByActions(orgId, [...NETWORK_EVENTS, ...LEAD_EVENTS, ...ENGINE_EVENTS, ...LEAGUE_EVENTS]);
  const net = computeNetwork(events);
  return { events, net, desk: computeLeadDesk(events, net, now), engine: computeEngine(events), league: computeLeague(events) };
}

// ---------- Scores ----------

function combine(factors: Factor[]): Scorecard {
  const known = factors.filter((f) => f.value !== null);
  const weight = known.reduce((n, f) => n + f.weight, 0);
  if (weight < MIN_KNOWN_WEIGHT) return { score: null, tier: null, factors };
  const score = Math.round((known.reduce((n, f) => n + f.weight * (f.value as number), 0) / weight) * 100);
  return { score, tier: tierFor(score), factors };
}

/** Accepted team per engagement, and the pod each engagement belongs to. */
function teams(net: NetworkState): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const o of net.offers) if (o.status === 'accepted') out.set(o.requestId, [...(out.get(o.requestId) ?? []), o.memberId]);
  return out;
}

function podRequests(net: NetworkState, pod: Pod): Set<string> {
  const ids = new Set<string>();
  for (const r of net.requests) {
    const lead = net.offers.find((o) => o.requestId === r.id && o.role === 'lead' && o.status === 'accepted')?.memberId;
    if (r.podId === pod.id || (lead && pod.memberIds.includes(lead))) ids.add(r.id);
  }
  return ids;
}

function qaFactor(ms: Milestone[], from: number, to: number): Factor {
  const reviewed = ms.filter((m) => m.qa && within(m.qa.at, from, to));
  const first = reviewed.filter((m) => m.work === 'accepted' && m.reworks === 0).length;
  return { key: 'qa', label: 'Accepted at QA first time', weight: 0, value: reviewed.length ? first / reviewed.length : null, detail: reviewed.length ? `${first} of ${reviewed.length} milestones` : 'No milestone reviewed yet' };
}

function onTimeFactor(ms: Milestone[], from: number, to: number): Factor {
  const done = ms.filter((m) => m.kind !== 'outcome' && m.deliveredAt && within(m.deliveredAt, from, to));
  const onTime = done.filter((m) => m.deliveredAt!.slice(0, 10) <= m.dueBy).length;
  return { key: 'onTime', label: 'Milestones on time', weight: 0, value: done.length ? onTime / done.length : null, detail: done.length ? `${onTime} of ${done.length} on or before the due date` : 'Nothing delivered yet' };
}

const CERT_VALUE: Record<Certification, number> = { none: 0, foundation: 0.6, practitioner: 0.8, lead: 1 };

export function personScore(e: Pick<Everything, 'net' | 'engine' | 'league'>, memberId: string, now = Date.now(), days = WINDOW_DAYS): Scorecard {
  const { net, engine, league } = e;
  const m = net.members.find((x) => x.id === memberId);
  const from = now - days * DAY_MS;
  const t = teams(net);
  const mine = engine.milestones.filter((x) => t.get(x.requestId)?.includes(memberId));
  const ratings = net.ratings.filter((r) => r.memberId === memberId && within(r.at, from, now)).map((r) => r.score);
  const avg = mean(ratings);
  const cert = m ? effectiveCertification(m, now) : 'none';
  const myPod = m?.podId ?? null;
  const lent = myPod ? net.offers.filter((o) => o.memberId === memberId && o.status === 'accepted' && within(o.repliedAt ?? o.sentAt, from, now) && (net.requests.find((r) => r.id === o.requestId)?.podId ?? myPod) !== myPod).length : 0;
  const taught = league.teaching.filter((x) => x.memberId === memberId && within(x.at, from, now)).length;
  const wrote = league.cases.filter((x) => x.authorId === memberId && within(x.at, from, now)).length;
  const helps = taught + wrote + lent;
  const qa = qaFactor(mine, from, now);
  const onTime = onTimeFactor(mine, from, now);
  const W = PERSON_WEIGHTS;
  return combine([
    { key: 'ratings', label: 'Client and peer ratings', weight: W.ratings, value: avg === null ? null : avg / 5, detail: avg === null ? 'No ratings yet' : `${avg.toFixed(1)} out of 5 from ${ratings.length} rating${ratings.length === 1 ? '' : 's'}` },
    { ...qa, weight: W.qa, label: 'QA pass rate' },
    { ...onTime, weight: W.onTime },
    { key: 'certification', label: 'Certification', weight: W.certification, value: CERT_VALUE[cert], detail: cert === 'none' && m?.certification !== 'none' ? 'Recertification overdue' : cert === 'none' ? 'Not certified yet' : `${cert[0].toUpperCase()}${cert.slice(1)}` },
    { key: 'helping', label: 'Helping others', weight: W.helping, value: Math.min(1, helps / 3), detail: helps ? `${taught} session${taught === 1 ? '' : 's'} taught, ${wrote} case${wrote === 1 ? '' : 's'} written, ${lent} engagement${lent === 1 ? '' : 's'} helping another pod` : 'Teach a session, write a case or help another pod' },
  ]);
}

export function podScore(e: Pick<Everything, 'net' | 'engine'>, podId: string, now = Date.now(), from = now - WINDOW_DAYS * DAY_MS): Scorecard & { qaRate: number | null } {
  const { net, engine } = e;
  const pod = net.pods.find((p) => p.id === podId);
  if (!pod) return { score: null, tier: null, factors: [], qaRate: null };
  const reqs = podRequests(net, pod);
  const ms = engine.milestones.filter((m) => reqs.has(m.requestId));
  const reviews = ms.filter((m) => m.client?.accept && within(m.client.at, from, now)).map((m) => m.client!.score / 5);
  const outcomes = ms.filter((m) => m.kind === 'outcome' && m.outcomeMet !== null && within(m.acceptedAt, from, now)).map((m) => (m.outcomeMet ? 1 : 0));
  const parts = [mean(reviews), mean(outcomes)].filter((x): x is number => x !== null);
  const outcome = mean(parts);
  const signedOff = ms.filter((m) => m.qa?.accept && within(m.qa.at, from, now));
  const cost = mean(signedOff.map((m) => Math.max(0, 1 - (m.qa!.overrunPct ?? 0) / 50)));
  const won = engine.proposals.filter((p) => p.status === 'countersigned' && p.requestId && reqs.has(p.requestId) && within(p.countersignedAt, from, now));
  const retainers = won.filter((p) => p.signature?.retainer).length;
  const referred = net.requests.filter((r) => r.source === 'member' && r.sourcedBy && pod.memberIds.includes(r.sourcedBy) && within(r.createdAt, from, now)).length;
  const qa = qaFactor(ms, from, now);
  const W = POD_WEIGHTS;
  const card = combine([
    { key: 'outcome', label: 'Client outcome', weight: W.outcome, value: outcome, detail: outcome === null ? 'No client review or measured outcome yet' : `${reviews.length} client review${reviews.length === 1 ? '' : 's'}${outcomes.length ? `, ${outcomes.filter(Boolean).length} of ${outcomes.length} outcomes met` : ''}` },
    { ...qa, weight: W.qa, label: 'Quality at QA' },
    { ...onTimeFactor(ms, from, now), weight: W.onTime },
    { key: 'cost', label: 'Cost against budget', weight: W.cost, value: cost, detail: cost === null ? 'Nothing signed off yet' : `Average overrun ${Math.round(mean(signedOff.map((m) => m.qa!.overrunPct ?? 0)) ?? 0)}%` },
    { key: 'renewals', label: 'Renewals and referrals', weight: W.renewals, value: won.length || referred ? Math.min(1, (retainers + referred) / Math.max(1, won.length)) : null, detail: won.length || referred ? `${retainers} Run retainer${retainers === 1 ? '' : 's'} on ${won.length} project${won.length === 1 ? '' : 's'}, ${referred} client${referred === 1 ? '' : 's'} brought in` : 'No project won yet' },
  ]);
  return { ...card, qaRate: qa.value };
}

export interface AgentCard extends Scorecard { agentId: string; decisions: number; approval: number | null; demote: boolean }

/** Agents scored from every decision a person made on their work. */
export function agentScores(net: NetworkState, now = Date.now(), days = WINDOW_DAYS): AgentCard[] {
  const from = now - days * DAY_MS;
  const by = new Map<string, Feedback[]>();
  for (const list of Object.values(net.decisions)) for (const f of list) if (f.agentId && within(f.at, from, now)) by.set(f.agentId, [...(by.get(f.agentId) ?? []), f]);
  const W = AGENT_WEIGHTS;
  return [...by.entries()].map(([agentId, fs]) => {
    const approved = fs.filter((f) => f.outcome !== 'rejected');
    const clean = fs.filter((f) => f.outcome === 'approved').length;
    const approval = approved.length / fs.length;
    const card = combine([
      { key: 'noRework', label: 'Finished without edits', weight: W.noRework, value: approved.length ? clean / approved.length : null, detail: `${clean} of ${approved.length} approved as drafted` },
      { key: 'approval', label: 'Approval rate at its gate', weight: W.approval, value: approval, detail: `${approved.length} of ${fs.length} approved` },
      { key: 'volume', label: 'Work handled', weight: W.volume, value: Math.min(1, fs.length / 20), detail: `${fs.length} decision${fs.length === 1 ? '' : 's'} in six months` },
      { key: 'cost', label: 'Cost per task', weight: W.cost, value: null, detail: 'Not measured until run costs are recorded' },
      { key: 'qa', label: 'Errors caught at QA', weight: W.qa, value: null, detail: 'Not measured yet' },
    ]);
    return { ...card, agentId, decisions: fs.length, approval, demote: fs.length >= 5 && approval < AGENT_DEMOTE_BELOW };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

// ---------- Improvement plans and appeals ----------

const STEP_TEXT: Record<string, [string, string, string]> = {
  ratings: ['Ask each client on your current engagement what one thing would make the work better, and act on it.', 'Shadow a Gold-pod lead on two client check-ins.', 'Reach an average client rating of 4.5 on your next engagement.'],
  qa: ['Run the Delivery QA checklist on every deliverable before you hand it over.', 'Pair with a Gold-pod reviewer on one milestone.', 'Get your next three milestones accepted at QA first time.'],
  onTime: ['Break each milestone into weekly checkpoints and share them with your lead.', 'Flag any slip on the day you see it, with a new date.', 'Deliver your next three milestones on or before the due date.'],
  certification: ['Enrol in the next school track for your seat.', 'Complete the course modules your lead picks with you.', 'Pass the exam and hold the certification for 12 months.'],
  helping: ['Write one anonymized case from work you delivered.', 'Help another pod on one engagement.', 'Teach one school session.'],
  outcome: ['Agree the measurable goal with each client in writing before work starts.', 'Review progress against that goal with the client at the midpoint.', 'Meet the agreed outcome on your next project.'],
  cost: ['Track hours against the budget every week.', 'Raise scope changes in writing before doing the work.', 'Finish your next project within budget.'],
  renewals: ['Offer the Run retainer at every final milestone.', 'Ask each happy client for one introduction.', 'Win one renewal or referral this quarter.'],
};

function draftSteps(card: Scorecard): { steps: PlanStep[]; weakest: string[] } {
  const weak = card.factors.filter((f) => f.value !== null && f.value < 0.8).sort((a, b) => (a.value as number) - (b.value as number)).slice(0, 2);
  const keys = weak.length ? weak.map((f) => f.key) : ['qa'];
  const steps: PlanStep[] = [];
  ([30, 60, 90] as const).forEach((days, i) => keys.forEach((k) => { if (STEP_TEXT[k]) steps.push({ days, text: STEP_TEXT[k][i] }); }));
  return { steps, weakest: weak.map((f) => f.label) };
}

export interface CoachResult { drafted: Plan[]; skipped: number }

/**
 * The Coach looks at every active member and pod and drafts a 30/60/90-day plan where a score dropped 10 points since
 * the quarter began, a QA review sent work back in the last 30 days, or someone asked. Nothing changes for anyone until
 * the member (or the pod partner) agrees the plan.
 */
export async function runCoach(store: Store, orgId: string, by: string, now = Date.now()): Promise<CoachResult> {
  const all = await loadEverything(store, orgId, now);
  const { net, engine, league } = all;
  const q = quarterOf(now);
  const open = new Set(league.plans.filter((p) => p.status === 'draft' || p.status === 'agreed').map((p) => `${p.subject}:${p.subjectId}`));
  const t = teams(net);
  const drafted: Plan[] = [];
  let skipped = 0;
  const reworkFor = (ids: Set<string>) => engine.milestones.some((m) => ids.has(m.requestId) && m.qa && !m.qa.accept && within(m.qa.at, now - 30 * DAY_MS, now));
  const draft = async (subject: 'member' | 'pod', subjectId: string, name: string, card: Scorecard, then: number | null, rework: boolean) => {
    if (open.has(`${subject}:${subjectId}`)) { skipped++; return; }
    const dropped = card.score !== null && then !== null && then - card.score >= 10;
    if (!dropped && !rework) return;
    const { steps, weakest } = draftSteps(card);
    const reason = dropped ? `Score fell from ${then} to ${card.score} this quarter${weakest.length ? `, mostly ${weakest.join(' and ').toLowerCase()}` : ''}` : 'A QA review sent work back for changes in the last 30 days';
    const plan: Plan = {
      id: newId(), subject, subjectId, reason, trigger: dropped ? 'drop' : 'qa', scoreAtStart: card.score, target: Math.max(75, (card.score ?? 0) + 10), steps, status: 'draft',
      createdAt: new Date(now).toISOString(), agreedAt: null, agreedBy: null, closedAt: null, note: '',
    };
    await record(store, orgId, 'network-coach', 'network.plan', { plan, requestedBy: by, summary: `Drafted an improvement plan for ${name}` }, now);
    drafted.push(plan);
  };
  for (const m of net.members.filter((x) => x.status === 'active')) {
    const ids = new Set([...t.entries()].filter(([, team]) => team.includes(m.id)).map(([id]) => id));
    await draft('member', m.id, m.name || 'a member', personScore(all, m.id, now), personScore(all, m.id, q.start).score, reworkFor(ids));
  }
  for (const p of net.pods) {
    const card = podScore(all, p.id, now);
    await draft('pod', p.id, p.name, card, podScore(all, p.id, q.start).score, reworkFor(podRequests(net, p)));
  }
  return { drafted, skipped };
}

/** A member asks the Coach for a plan for themselves. */
export async function requestPlan(store: Store, orgId: string, memberId: string, note: string, now = Date.now()): Promise<Plan> {
  const all = await loadEverything(store, orgId, now);
  if (!all.net.members.some((m) => m.id === memberId && m.status === 'active')) throw new NetworkError('Only active members can ask for a plan');
  if (all.league.plans.some((p) => p.subject === 'member' && p.subjectId === memberId && (p.status === 'draft' || p.status === 'agreed'))) throw new NetworkError('You already have an open plan');
  const card = personScore(all, memberId, now);
  const { steps } = draftSteps(card);
  const plan: Plan = {
    id: newId(), subject: 'member', subjectId: memberId, reason: text(note, 300) || 'You asked for a plan', trigger: 'asked', scoreAtStart: card.score,
    target: Math.max(75, (card.score ?? 0) + 10), steps, status: 'draft', createdAt: new Date(now).toISOString(), agreedAt: null, agreedBy: null, closedAt: null, note: '',
  };
  await record(store, orgId, 'network-coach', 'network.plan', { plan, requestedBy: memberId, summary: 'Drafted an improvement plan on request' }, now);
  return plan;
}

/** The member (for their own plan) or the pod partner (for their pod's) agrees a drafted plan. */
export async function agreePlan(store: Store, orgId: string, planId: string, memberId: string, now = Date.now()): Promise<void> {
  const { net, league } = await loadEverything(store, orgId, now);
  const p = league.plans.find((x) => x.id === planId);
  if (!p) throw new NetworkError('Plan not found');
  const mine = p.subject === 'member' ? p.subjectId === memberId : net.pods.find((x) => x.id === p.subjectId)?.ownerId === memberId;
  if (!mine) throw new NetworkError(p.subject === 'pod' ? 'The pod partner agrees the pod\'s plan' : 'This plan is someone else\'s');
  if (p.status !== 'draft') throw new NetworkError('This plan was already agreed or closed');
  await record(store, orgId, memberId, 'network.plan_status', { planId, status: 'agreed', summary: 'Improvement plan agreed' }, now);
}

/** A person marks a plan done or drops it. */
export async function closePlan(store: Store, orgId: string, planId: string, status: 'done' | 'dropped', note: string, by: string, now = Date.now()): Promise<void> {
  const { league } = await loadEverything(store, orgId, now);
  const p = league.plans.find((x) => x.id === planId);
  if (!p) throw new NetworkError('Plan not found');
  if (p.status !== 'draft' && p.status !== 'agreed') throw new NetworkError('This plan is already closed');
  if (status !== 'done' && status !== 'dropped') throw new NetworkError('Mark the plan done or dropped');
  await record(store, orgId, by, 'network.plan_status', { planId, status, note: text(note, 300), summary: `Improvement plan ${status}` }, now);
}

/** A member appeals a score, a plan or a QA decision. A person answers every appeal. */
export async function fileAppeal(store: Store, orgId: string, memberId: string, about: string, note: string, now = Date.now()): Promise<Appeal> {
  const { net, league } = await loadEverything(store, orgId, now);
  if (!net.members.some((m) => m.id === memberId)) throw new NetworkError('Member not found');
  const why = longText(note, 1000);
  if (why.length < 10) throw new NetworkError('Say what you think is wrong and why');
  if (league.appeals.filter((a) => a.memberId === memberId && a.status === 'open').length >= 3) throw new NetworkError('You have three open appeals; wait for an answer first');
  const appeal: Appeal = { id: newId(), memberId, about: text(about, 120) || 'My score', note: why, status: 'open', createdAt: new Date(now).toISOString(), decidedAt: null, decidedBy: null, answer: '' };
  await record(store, orgId, memberId, 'network.appeal', { appeal, summary: `Appeal filed: ${appeal.about}` }, now);
  return appeal;
}

export async function decideAppeal(store: Store, orgId: string, appealId: string, upheld: boolean, answer: string, by: string, now = Date.now()): Promise<void> {
  const { league } = await loadEverything(store, orgId, now);
  const a = league.appeals.find((x) => x.id === appealId);
  if (!a) throw new NetworkError('Appeal not found');
  if (a.status !== 'open') throw new NetworkError('This appeal was already answered');
  const reply = longText(answer, 1000);
  if (reply.length < 5) throw new NetworkError('Write the answer the member will see');
  await record(store, orgId, by, 'network.appeal_decision', { appealId, upheld: Boolean(upheld), answer: reply, summary: `Appeal ${upheld ? 'upheld' : 'not upheld'}` }, now);
}

// ---------- School ----------

const order = (c: Certification) => CERTIFICATIONS.indexOf(c);

/** Free Foundation seats left under the founding offer: one per member, the first ten members who take it. */
export function foundingSeatsLeft(league: Pick<LeagueState, 'enrollments'>): number {
  return Math.max(0, FOUNDING_OFFER.seats - league.enrollments.filter((x) => x.founding).length);
}

/** What a member may enrol in today, and why not where they can't. */
export function schoolOptions(e: Pick<Everything, 'net' | 'engine' | 'league'>, memberId: string, now = Date.now()) {
  const m = e.net.members.find((x) => x.id === memberId);
  if (!m) return [];
  const cert = effectiveCertification(m, now);
  const due = certDueAt(m);
  const busy = e.league.enrollments.some((x) => x.memberId === memberId && (x.status === 'enrolled' || x.status === 'paid'));
  const score = personScore(e, memberId, now, 365).score;
  const freeSeats = foundingSeatsLeft(e.league);
  const usedFree = e.league.enrollments.some((x) => x.memberId === memberId && x.founding);
  return SCHOOL_TRACKS.map((t) => {
    let why = '';
    if (busy) why = 'Finish your current course first';
    else if (t.id === 'recert') {
      if (m.certification === 'none') why = 'Get certified first';
      else if (due && Date.parse(due) - now > RECERT_OPENS_DAYS * DAY_MS) why = `Opens ${new Date(Date.parse(due) - RECERT_OPENS_DAYS * DAY_MS).toISOString().slice(0, 10)}`;
    } else if (order(cert) >= order(t.id as Certification)) why = 'You already hold this or higher';
    else if (t.needs !== 'none' && order(cert) < order(t.needs as Certification)) why = `Needs ${t.needs} first`;
    const fastTrack = t.id === 'recert' && score !== null && score >= RECERT_FAST_TRACK_SCORE;
    const founding = !why && t.id === FOUNDING_OFFER.track && freeSeats > 0 && !usedFree;
    return { ...t, open: !why, why, fastTrack, dueAt: t.id === 'recert' ? due : null, founding, freeSeats: founding ? freeSeats : 0 };
  });
}

/** A member enrols in a track, paying up to half in Credits. The rest is paid outside SIXXAB and recorded by a person. */
export async function enrollSchool(store: Store, orgId: string, memberId: string, track: string, credits: number, now = Date.now()): Promise<Enrollment> {
  const all = await loadEverything(store, orgId, now);
  const m = all.net.members.find((x) => x.id === memberId);
  if (!m || m.status !== 'active') throw new NetworkError('Only active members can enrol');
  const opt = schoolOptions(all, memberId, now).find((t) => t.id === track);
  if (!opt) throw new NetworkError('Pick a track');
  if (!opt.open) throw new NetworkError(opt.why);
  const currency = m.payoutCurrency;
  if (opt.founding) {
    // The founding offer: nothing to pay and no Credits used, so the course counts as paid straight away.
    const at = new Date(now).toISOString();
    const free: Enrollment = {
      id: newId(), memberId, track: opt.id, certification: opt.id as Certification, currency, price: 0, creditsUsed: 0, cashDue: 0, fastTrack: false,
      status: 'paid', enrolledAt: at, paidAt: at, paidRef: 'Founding member offer', resultAt: null, examScore: null, resultNote: '', creditsEarned: 0, founding: true,
    };
    await record(store, orgId, memberId, 'network.school_enroll', { enrollment: free, summary: `${m.name || 'A member'} enrolled in ${opt.label} free (founding member offer)` }, now);
    return free;
  }
  const price = currency === 'INR' ? opt.inr : opt.usd;
  const perCredit = currency === 'INR' ? CREDIT_INR : 1;
  const maxCredits = Math.floor((price * CREDIT_SHARE_MAX) / perCredit);
  const want = Math.round(num(credits, 0, 100_000, 0));
  if (want > maxCredits) throw new NetworkError(`You can use up to ${maxCredits} Credits on this course (half the price)`);
  const balance = creditBalance(all.net.ledger, memberId);
  if (want > balance) throw new NetworkError(`You have ${balance} Credits`);
  const enrollment: Enrollment = {
    id: newId(), memberId, track: opt.id, certification: opt.id === 'recert' ? m.certification : (opt.id as Certification), currency, price, creditsUsed: want,
    cashDue: Math.max(0, price - want * perCredit), fastTrack: opt.fastTrack, status: 'enrolled', enrolledAt: new Date(now).toISOString(), paidAt: null, paidRef: '',
    resultAt: null, examScore: null, resultNote: '', creditsEarned: 0,
  };
  await record(store, orgId, memberId, 'network.school_enroll', { enrollment, summary: `${m.name || 'A member'} enrolled in ${opt.label}${want ? ` using ${want} Credits` : ''}` }, now);
  if (want) await grantCredits(store, orgId, memberId, want, 'redeem', `${opt.label} course`, memberId, new Date(now).toISOString());
  return enrollment;
}

/** A person records the course fee as paid (with the reference) or cancels the enrolment, returning any Credits used. */
export async function settleEnrollment(store: Store, orgId: string, enrollmentId: string, status: 'paid' | 'cancelled', reference: string, by: string, now = Date.now()): Promise<void> {
  const { league } = await loadEverything(store, orgId, now);
  const x = league.enrollments.find((y) => y.id === enrollmentId);
  if (!x) throw new NetworkError('Enrolment not found');
  if (x.status !== 'enrolled') throw new NetworkError('This enrolment is already settled');
  const ref = text(reference, 120);
  if (status === 'paid' && x.cashDue > 0 && ref.length < 3) throw new NetworkError('Add the payment reference');
  await record(store, orgId, by, 'network.school_paid', { enrollmentId, status: status === 'cancelled' ? 'cancelled' : 'paid', reference: ref, summary: `Course fee ${status === 'cancelled' ? 'cancelled' : 'recorded'}` }, now);
  if (status === 'cancelled' && x.creditsUsed) await grantCredits(store, orgId, x.memberId, x.creditsUsed, 'adjust', 'Course cancelled: Credits returned', by, new Date(now).toISOString());
}

/** A person records the exam result. A pass sets (or renews) the certification and grants the track's Credits within the cap. */
export async function recordExam(store: Store, orgId: string, enrollmentId: string, pass: boolean, score: number, note: string, by: string, now = Date.now()): Promise<{ credits: number }> {
  const { net, league } = await loadEverything(store, orgId, now);
  const x = league.enrollments.find((y) => y.id === enrollmentId);
  if (!x) throw new NetworkError('Enrolment not found');
  if (x.status !== 'paid') throw new NetworkError(x.status === 'enrolled' ? 'Record the course fee first' : 'The result is already recorded');
  const track = SCHOOL_TRACKS.find((t) => t.id === x.track)!;
  let credits = 0;
  if (pass) {
    await setMemberStatus(store, orgId, x.memberId, { certification: x.certification }, by);
    credits = await grantCapped(store, orgId, net, x.memberId, track.credits, 'certification', `${track.label} passed`, by, now);
  }
  await record(store, orgId, by, 'network.school_result', { enrollmentId, pass: Boolean(pass), score: Math.round(num(score, 0, 100, 0)), note: text(note, 300), credits, summary: `${track.label}: ${pass ? 'passed' : 'not passed'}` }, now);
  return { credits };
}

/** A person records a company or college cohort sale ($399 a seat), taught by a Gold pod. */
export async function recordCohort(store: Store, orgId: string, input: { organization?: string; seats?: number; currency?: string; podId?: string | null; reference?: string }, by: string, now = Date.now()): Promise<CohortSale> {
  const { net } = await loadEverything(store, orgId, now);
  const organization = text(input.organization, 120);
  if (!organization) throw new NetworkError('Name the company or college');
  const seats = Math.round(num(input.seats, 1, 1000, 0));
  if (seats < 1) throw new NetworkError('Add the number of seats');
  const currency = input.currency === 'INR' ? 'INR' : 'USD';
  const podId = input.podId && net.pods.some((p) => p.id === input.podId) ? input.podId : null;
  const cohort: CohortSale = { id: newId(), organization, seats, currency, total: seats * COHORT_SEAT[currency === 'INR' ? 'inr' : 'usd'], podId, at: new Date(now).toISOString(), by, reference: text(input.reference, 120) };
  await record(store, orgId, by, 'network.school_cohort', { cohort, summary: `Cohort for ${organization}: ${seats} seats` }, now);
  return cohort;
}

/** A person publishes an anonymized case from a delivered engagement. The client must have agreed, and the client's name can't appear. */
export async function publishCase(store: Store, orgId: string, input: { requestId?: string; title?: string; problem?: string; approach?: string; result?: string; authorId?: string | null; clientAgreed?: boolean }, by: string, now = Date.now()): Promise<CaseStudy> {
  const { net } = await loadEverything(store, orgId, now);
  const req = net.requests.find((r) => r.id === input.requestId);
  if (!req) throw new NetworkError('Pick the engagement the case comes from');
  if (!['delivered', 'closed'].includes(req.status)) throw new NetworkError('Write a case once the work is delivered');
  if (input.clientAgreed !== true) throw new NetworkError('Tick that the client agreed to an anonymized case');
  const parts = { title: text(input.title, 120), problem: longText(input.problem, 1500), approach: longText(input.approach, 1500), result: longText(input.result, 1500) };
  if (!parts.title || parts.problem.length < 20 || parts.result.length < 10) throw new NetworkError('Add a title, the problem and the result');
  const client = req.client.trim().toLowerCase();
  const all = Object.values(parts).join(' ').toLowerCase();
  if (client.length >= 3 && all.includes(client)) throw new NetworkError('Take the client\'s name out of the case');
  const authorId = input.authorId && net.members.some((m) => m.id === input.authorId) ? input.authorId : null;
  const caseStudy: CaseStudy = { id: newId(), requestId: req.id, industry: req.industry, ...parts, authorId, at: new Date(now).toISOString(), by };
  await record(store, orgId, by, 'network.case', { caseStudy, summary: `Case published: ${parts.title}` }, now);
  return caseStudy;
}

/** A person records a school session a member taught: 100 Credits within the monthly cap. */
export async function recordTeaching(store: Store, orgId: string, memberId: string, title: string, by: string, now = Date.now()): Promise<Teaching> {
  const { net } = await loadEverything(store, orgId, now);
  const m = net.members.find((x) => x.id === memberId);
  if (!m) throw new NetworkError('Member not found');
  const name = text(title, 120);
  if (!name) throw new NetworkError('Name the session');
  const credits = await grantCapped(store, orgId, net, memberId, TEACHING_CREDITS, 'bonus', `Taught: ${name}`, by, now);
  const teaching: Teaching = { id: newId(), memberId, title: name, credits, at: new Date(now).toISOString(), by };
  await record(store, orgId, by, 'network.teaching', { teaching, summary: `${m.name || 'A member'} taught ${name}${credits < TEACHING_CREDITS ? ` (${credits} Credits within the monthly cap)` : ''}` }, now);
  return teaching;
}

/** The public school feed: tracks, cohort pricing and published cases (no client or member names). */
export function schoolFeed(league: LeagueState) {
  return {
    tracks: SCHOOL_TRACKS.map(({ id, label, usd, inr, credits, who, taughtBy }) => ({ id, label, usd, inr, credits, who, taughtBy })),
    cohort: COHORT_SEAT,
    cases: [...league.cases].reverse().slice(0, 50).map(({ id, title, industry, problem, approach, result, at }) => ({ id, title, industry, problem, approach, result, at })),
  };
}

// ---------- Money (money.sixxab.com view) ----------

export async function setTaxSetAside(store: Store, orgId: string, memberId: string, pctIn: number, now = Date.now()): Promise<void> {
  const n = Number(pctIn);
  if (!Number.isFinite(n) || n < 0 || n > 40) throw new NetworkError('Pick a set-aside between 0% and 40%');
  const p = Math.round(n);
  await record(store, orgId, memberId, 'network.tax_setaside', { memberId, pct: p, summary: `Tax set-aside set to ${p}%` }, now);
}

export interface MemberMoney {
  paidUsd: number; approvedUsd: number; preparedUsd: number; quarterUsd: number; setAsidePct: number; setAsideUsd: number;
  credits: number; creditsThisMonth: number; creditCap: number; ledger: LedgerEntry[];
}

export function memberMoney(net: NetworkState, league: LeagueState, memberId: string, now = Date.now()): MemberMoney {
  const q = quarterOf(now);
  let paid = 0, approved = 0, prepared = 0, quarter = 0;
  for (const b of net.payouts) {
    const usd = b.lines.filter((l) => l.memberId === memberId).reduce((n, l) => n + l.cents / 100, 0);
    if (!usd) continue;
    if (b.status === 'paid') paid += usd; else if (b.status === 'approved') approved += usd; else if (b.status === 'prepared') prepared += usd;
    if (b.status !== 'rejected' && within(b.preparedAt, q.start, q.end)) quarter += usd;
  }
  const setAsidePct = league.taxSetAside[memberId] ?? 0;
  return {
    paidUsd: paid, approvedUsd: approved, preparedUsd: prepared, quarterUsd: quarter, setAsidePct, setAsideUsd: Math.round(paid * setAsidePct) / 100,
    credits: creditBalance(net.ledger, memberId), creditsThisMonth: earnedThisMonth(net.ledger, memberId, new Date(now).toISOString()), creditCap: MONTHLY_CREDIT_CAP,
    ledger: net.ledger.filter((e) => e.memberId === memberId).slice(-30).reverse(),
  };
}

// ---------- League ----------

export interface PodStanding { podId: string; name: string; score: number | null; bonus: number; total: number | null; tier: TierId | null; heldBack: boolean; lent: number; awarded: boolean; members: number }

/** This quarter's standings. A pod under the quality floor at QA can't climb; lending people to other pods earns a bonus. */
export function standings(e: Pick<Everything, 'net' | 'engine' | 'league'>, now = Date.now()): { quarter: string; pods: PodStanding[]; people: { memberId: string; name: string; score: number | null; tier: TierId | null }[]; agents: AgentCard[] } {
  const q = quarterOf(now);
  const { net, league } = e;
  const pods = net.pods.map((p) => {
    const card = podScore(e, p.id, now, Math.min(q.start, now - WINDOW_DAYS * DAY_MS));
    const lentIds = new Set(net.offers.filter((o) => o.status === 'accepted' && p.memberIds.includes(o.memberId) && within(o.repliedAt ?? o.sentAt, q.start, now))
      .filter((o) => { const r = net.requests.find((x) => x.id === o.requestId); return r?.podId && r.podId !== p.id; }).map((o) => o.memberId));
    const bonus = Math.min(LEAGUE.collabMaxPoints, lentIds.size * LEAGUE.collabPointsPerMember);
    const heldBack = card.qaRate !== null && card.qaRate < LEAGUE.qualityFloor;
    const total = card.score === null ? null : Math.min(100, card.score + (heldBack ? 0 : bonus));
    return { podId: p.id, name: p.name, score: card.score, bonus, total, tier: tierFor(total), heldBack, lent: lentIds.size, awarded: league.awards.some((a) => a.podId === p.id && a.quarter === q.id), members: p.memberIds.length };
  }).sort((a, b) => Number(a.heldBack) - Number(b.heldBack) || (b.total ?? -1) - (a.total ?? -1));
  const people = net.members.filter((m) => m.status === 'active').map((m) => { const c = personScore(e, m.id, now); return { memberId: m.id, name: m.name, score: c.score, tier: c.tier }; })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  return { quarter: q.id, pods, people, agents: agentScores(net, now) };
}

/** A person grants the quarterly award to a Gold or Platinum pod: 500 Credits, split equally (or as the pod partner asks), within each member's cap. */
export async function grantAward(store: Store, orgId: string, podId: string, splits: { memberId: string; credits: number }[] | undefined, by: string, now = Date.now()): Promise<Award> {
  const all = await loadEverything(store, orgId, now);
  const q = quarterOf(now);
  const s = standings(all, now).pods.find((p) => p.podId === podId);
  const pod = all.net.pods.find((p) => p.id === podId);
  if (!s || !pod) throw new NetworkError('Pod not found');
  if (s.awarded) throw new NetworkError(`${pod.name} already has this quarter's award`);
  if (s.heldBack) throw new NetworkError(`${pod.name} is under the quality floor at QA this quarter`);
  if (s.total === null || s.total < LEAGUE.awardMinScore) throw new NetworkError('The award is for Gold and Platinum pods (75 and up)');
  const members = pod.memberIds.filter((id) => all.net.members.some((m) => m.id === id && m.status === 'active'));
  if (!members.length) throw new NetworkError('The pod has no active members');
  let plan = (splits ?? []).filter((x) => members.includes(x.memberId)).map((x) => ({ memberId: x.memberId, credits: Math.max(0, Math.round(Number(x.credits) || 0)) }));
  if (!plan.length) {
    const each = Math.floor(LEAGUE.awardCredits / members.length);
    plan = members.map((id, i) => ({ memberId: id, credits: each + (i < LEAGUE.awardCredits - each * members.length ? 1 : 0) }));
  }
  if (plan.reduce((n, x) => n + x.credits, 0) > LEAGUE.awardCredits) throw new NetworkError(`The split can't pass ${LEAGUE.awardCredits} Credits`);
  const given: { memberId: string; credits: number }[] = [];
  for (const x of plan) given.push({ memberId: x.memberId, credits: x.credits ? await grantCapped(store, orgId, all.net, x.memberId, x.credits, 'bonus', `${q.id} league award (${pod.name})`, by, now) : 0 });
  const award: Award = { id: newId(), quarter: q.id, podId, credits: given.reduce((n, x) => n + x.credits, 0), splits: given, at: new Date(now).toISOString(), by };
  await record(store, orgId, by, 'network.award', { award, summary: `${q.id} award to ${pod.name}: ${award.credits} Credits` }, now);
  return award;
}

// ---------- Agent listings and royalties ----------

/** A member lists an agent they built for other pods to use. A person approves the listing. */
export async function listAgent(store: Store, orgId: string, memberId: string, input: { name?: string; summary?: string }, now = Date.now()): Promise<AgentListing> {
  const { net, league } = await loadEverything(store, orgId, now);
  if (!net.members.some((m) => m.id === memberId && m.status === 'active')) throw new NetworkError('Only active members can list an agent');
  const name = text(input.name, 80);
  const summary = longText(input.summary, 800);
  if (!name || summary.length < 20) throw new NetworkError('Name the agent and say what it does in a sentence or two');
  if (league.listings.filter((l) => l.memberId === memberId && l.status !== 'declined').length >= 10) throw new NetworkError('You can list up to 10 agents');
  const listing: AgentListing = { id: newId(), memberId, name, summary, status: 'requested', createdAt: new Date(now).toISOString(), decidedAt: null, decidedBy: null, uses: 0, royalties: 0 };
  await record(store, orgId, memberId, 'network.agent_listing', { listing, summary: `Agent listed for review: ${name}` }, now);
  return listing;
}

export async function decideAgentListing(store: Store, orgId: string, listingId: string, approve: boolean, by: string, now = Date.now()): Promise<void> {
  const { league } = await loadEverything(store, orgId, now);
  const l = league.listings.find((x) => x.id === listingId);
  if (!l) throw new NetworkError('Listing not found');
  if (l.status !== 'requested') throw new NetworkError('This listing was already decided');
  await record(store, orgId, by, 'network.agent_listing_decision', { listingId, approve: Boolean(approve), summary: `Agent listing ${approve ? 'approved' : 'declined'}: ${l.name}` }, now);
}

/** A person records that another team used a listed agent: 25 royalty Credits to its builder, within the monthly cap. */
export async function recordAgentUse(store: Store, orgId: string, listingId: string, usedBy: string, note: string, by: string, now = Date.now()): Promise<AgentUse> {
  const { net, league } = await loadEverything(store, orgId, now);
  const l = league.listings.find((x) => x.id === listingId);
  if (!l || l.status !== 'approved') throw new NetworkError('Approved listing not found');
  const user = net.members.find((m) => m.id === usedBy);
  if (!user) throw new NetworkError('Pick the member whose team used it');
  const owner = net.members.find((m) => m.id === l.memberId);
  if (usedBy === l.memberId || (owner?.podId && owner.podId === user.podId)) throw new NetworkError('Royalties are for use by another team');
  const credits = await grantCapped(store, orgId, net, l.memberId, ROYALTY_CREDITS, 'bonus', `Royalty: ${l.name}`, by, now);
  const use: AgentUse = { id: newId(), listingId, usedBy, note: text(note, 200), credits, at: new Date(now).toISOString() };
  await record(store, orgId, by, 'network.agent_use', { use, summary: `${l.name} used by another team (${credits} Credits)` }, now);
  return use;
}

// ---------- The engine's eight numbers ----------

export interface EngineNumber { key: string; label: string; value: number | null; unit: 'hours' | 'pct' | 'usd' | 'score'; detail: string }

export function engineNumbers(e: Pick<Everything, 'net' | 'desk' | 'engine' | 'league'>, now = Date.now(), days = 90): EngineNumber[] {
  const { net, desk, engine, league } = e;
  const from = now - days * DAY_MS;
  const leads = desk.leads.filter((l) => within(l.createdAt, from, now));
  const responses = leads.filter((l) => l.acceptedAt).map((l) => (Date.parse(l.acceptedAt!) - Date.parse(l.createdAt)) / 3_600_000).sort((a, b) => a - b);
  const median = responses.length ? responses[Math.floor(responses.length / 2)] : null;
  const assessed = engine.assessments.filter((a) => within(a.submittedAt, from, now));
  const leadAssessed = assessed.filter((a) => a.leadId && leads.some((l) => l.id === a.leadId)).length;
  const won = engine.proposals.filter((p) => p.status === 'countersigned' && within(p.countersignedAt, from, now));
  const batches = net.payouts.filter((b) => b.status !== 'rejected' && within(b.preparedAt, from, now));
  const projects = new Set(batches.map((b) => b.requestId)).size;
  const take = batches.reduce((n, b) => n + b.takeCents, 0) / 100;
  const active = net.members.filter((m) => m.status === 'active');
  const busy = new Set(net.offers.filter((o) => o.status === 'accepted' && ['offered', 'staffed', 'active'].includes(net.requests.find((r) => r.id === o.requestId)?.status ?? '')).map((o) => o.memberId));
  const reviews = engine.milestones.filter((m) => m.client?.accept && within(m.client.at, from, now)).map((m) => m.client!.score);
  const results = league.enrollments.filter((x) => (x.status === 'passed' || x.status === 'failed') && within(x.resultAt, from, now));
  const ratio = (a: number, b: number) => (b ? a / b : null);
  return [
    { key: 'response', label: 'Lead response time', value: median === null ? null : Math.round(median * 10) / 10, unit: 'hours', detail: `Median from a lead arriving to someone accepting it, ${responses.length} lead${responses.length === 1 ? '' : 's'}` },
    { key: 'leadToAssessment', label: 'Lead to assessment', value: ratio(leadAssessed, leads.length), unit: 'pct', detail: `${leadAssessed} of ${leads.length} leads assessed` },
    { key: 'assessmentToWin', label: 'Assessment to win', value: ratio(won.length, assessed.length), unit: 'pct', detail: `${won.length} countersigned from ${assessed.length} assessment${assessed.length === 1 ? '' : 's'}` },
    { key: 'take', label: 'SIXXAB take per project', value: projects ? Math.round(take / projects) : null, unit: 'usd', detail: `From ${batches.length} payout batch${batches.length === 1 ? '' : 'es'} on ${projects} project${projects === 1 ? '' : 's'}` },
    { key: 'retainer', label: 'Run retainer attach rate', value: ratio(won.filter((p) => p.signature?.retainer).length, won.length), unit: 'pct', detail: `${won.filter((p) => p.signature?.retainer).length} of ${won.length} won projects` },
    { key: 'utilisation', label: 'Member utilisation', value: ratio(active.filter((m) => busy.has(m.id)).length, active.length), unit: 'pct', detail: `${active.filter((m) => busy.has(m.id)).length} of ${active.length} active members on an engagement` },
    { key: 'satisfaction', label: 'Client satisfaction', value: mean(reviews), unit: 'score', detail: `${reviews.length} milestone review${reviews.length === 1 ? '' : 's'}, out of 5` },
    { key: 'passRate', label: 'Certification pass rate', value: ratio(results.filter((x) => x.status === 'passed').length, results.length), unit: 'pct', detail: `${results.filter((x) => x.status === 'passed').length} of ${results.length} exams` },
  ];
}

// ---------- Views ----------

export function memberLeague(all: Everything, memberId: string, now = Date.now()) {
  const { net, league } = all;
  const m = net.members.find((x) => x.id === memberId) as Member | undefined;
  const pod = m?.podId ? net.pods.find((p) => p.id === m.podId) : undefined;
  const st = standings(all, now);
  return {
    score: personScore(all, memberId, now),
    pod: pod ? { id: pod.id, name: pod.name, owner: pod.ownerId === memberId, standing: st.pods.find((p) => p.podId === pod.id) ?? null, rank: st.pods.findIndex((p) => p.podId === pod.id) + 1, of: st.pods.length } : null,
    rank: st.people.findIndex((p) => p.memberId === memberId) + 1,
    of: st.people.length,
    quarter: st.quarter,
    plans: league.plans.filter((p) => (p.subject === 'member' && p.subjectId === memberId) || (p.subject === 'pod' && pod && p.subjectId === pod.id)).reverse(),
    appeals: league.appeals.filter((a) => a.memberId === memberId).reverse(),
    school: {
      options: schoolOptions(all, memberId, now),
      enrollments: league.enrollments.filter((x) => x.memberId === memberId).reverse(),
      certification: m ? effectiveCertification(m, now) : 'none',
      dueAt: m ? certDueAt(m) : null,
    },
    money: memberMoney(net, league, memberId, now),
    listings: league.listings.filter((l) => l.memberId === memberId).reverse(),
    tiers: TIERS,
  };
}

export function adminLeague(all: Everything, now = Date.now()) {
  const { net, league } = all;
  const name = (id: string | null) => net.members.find((m) => m.id === id)?.name ?? 'Unknown member';
  const st = standings(all, now);
  return {
    standings: st,
    numbers: engineNumbers(all, now),
    plans: league.plans.slice().reverse().map((p) => ({ ...p, name: p.subject === 'pod' ? net.pods.find((x) => x.id === p.subjectId)?.name ?? 'Pod' : name(p.subjectId) })),
    appeals: league.appeals.slice().reverse().map((a) => ({ ...a, name: name(a.memberId) })),
    enrollments: league.enrollments.slice().reverse().map((x) => ({ ...x, name: name(x.memberId) })),
    cohorts: league.cohorts.slice().reverse(),
    cases: league.cases.slice().reverse(),
    teaching: league.teaching.slice().reverse().map((x) => ({ ...x, name: name(x.memberId) })),
    awards: league.awards.slice().reverse(),
    listings: league.listings.slice().reverse().map((l) => ({ ...l, name: l.name, owner: name(l.memberId) })),
    delivered: net.requests.filter((r) => ['delivered', 'closed'].includes(r.status)).map((r) => ({ id: r.id, title: r.title })),
    waiting: {
      plans: league.plans.filter((p) => p.status === 'draft').length,
      appeals: league.appeals.filter((a) => a.status === 'open').length,
      fees: league.enrollments.filter((x) => x.status === 'enrolled').length,
      exams: league.enrollments.filter((x) => x.status === 'paid').length,
      listings: league.listings.filter((l) => l.status === 'requested').length,
      awards: st.pods.filter((p) => !p.awarded && !p.heldBack && (p.total ?? 0) >= LEAGUE.awardMinScore).length,
      demotions: st.agents.filter((a) => a.demote).length,
    },
  };
}

export const LEAGUE_VOCAB = {
  tiers: TIERS, tracks: SCHOOL_TRACKS, cohort: COHORT_SEAT, league: LEAGUE, weights: { person: PERSON_WEIGHTS, pod: POD_WEIGHTS, agent: AGENT_WEIGHTS },
  royalty: ROYALTY_CREDITS, teaching: TEACHING_CREDITS, creditShareMax: CREDIT_SHARE_MAX, creditInr: CREDIT_INR,
};
