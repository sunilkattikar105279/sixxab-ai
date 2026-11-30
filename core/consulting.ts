// Consulting lead assignment: phase 1 of the SIXXAB growth engine. It connects every sixxab.ai lead channel to the
// CxO Network, so a consulting lead reaches the right person for its first assessment and then becomes a staffing
// request for a pod.
//
// Where leads come from: the sixxab.ai CRM in the network home (the website form, calls, WhatsApp, email, chat,
// walk-ins, referrals, ads, LinkedIn, Apollo and the rest of crm.SOURCES), plus clients a network member brings in
// themselves (added to the same CRM as a referral, so sales and delivery see one pipeline).
//
// What runs by itself and what waits for a person:
// - The router picks a lane (self-serve, agent-led with a Practitioner reviewing, or pod partner-led) and ranks who
//   should run the assessment, with reasons. It rotates among the top three so work spreads out.
// - A person assigns each lead (gate network_lead_assign, L2). After 25 clean approvals the gate can earn L3, which
//   only a person applies; even then it only auto-offers leads under $10,000 outside legal, healthcare and finance.
// - The member accepts or declines in the member app. Nothing is emailed or texted to anyone.
// - Service levels: accept within 4 business hours (9:00 to 18:00, Monday to Friday, in the member's time zone) or
//   the lead moves on; contact the client within 24 hours; share findings within 5 business days. 3 misses in 30 days
//   take a member off the rotation for 14 days.
// - A person converts the lead into a staffing request (the matcher then proposes a pod as usual) or closes it.
// - Attribution keeps the network's take rates (25% SIXXAB-sourced, 20% partner, 15% member) and the non-solicit rule.
//
// Every record is an append-only audit event in the network home, like the rest of the network. No schema change.
import { newId, type Store } from './store.js';
import { effectiveGate } from './policy.js';
import { addNewContact, loadCrm, SOURCES as CRM_SOURCES, type Contact, type CrmState } from './crm.js';
import {
  CERTIFICATIONS, LEAD_AUTO_ASSIGN_UNDER_USD, NETWORK_EVENTS, NETWORK_INDUSTRIES, NetworkError, SOURCES, clientConflict, computeNetwork,
  createRequest, effectiveCertification, networkGate, protectedClients, sameClient, workload,
  type Certification, type Member, type NetworkState, type Source, type StaffingRequest,
} from './network.js';
import type { AuditEvent, Feedback } from './types.js';

// ---------- Vocabulary ----------

export const LEAD_LANES = ['self', 'agent', 'pod'] as const;
export type LeadLane = (typeof LEAD_LANES)[number];
export const LANE_LABEL: Record<LeadLane, string> = { self: 'Self-serve assessment', agent: 'Agent-led, reviewed by a Practitioner', pod: 'Pod partner-led' };
/** The certification the person who runs the assessment needs, by lane. Self-serve needs nobody. */
export const LANE_CERTIFICATION: Record<LeadLane, Certification> = { self: 'none', agent: 'practitioner', pod: 'lead' };

export const LEAD_OBJECTIVES = ['problem', 'opportunity', 'cost', 'automation'] as const;
export type LeadObjective = (typeof LEAD_OBJECTIVES)[number];
export const OBJECTIVE_LABEL: Record<LeadObjective, string> = { problem: 'Fix a problem', opportunity: 'Grow an opportunity', cost: 'Cut costs', automation: 'Automate work' };

export const LEAD_STATUSES = ['new', 'offered', 'accepted', 'contacted', 'findings', 'selfserve', 'converted', 'closed'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

/** Every channel a consulting lead can arrive on: the CRM's sources plus a member or partner bringing a client. */
export const LEAD_CHANNELS = [...CRM_SOURCES, 'member', 'partner'] as const;

export const LANE_LIMITS = { selfUnderUsd: 2_500, podOverUsd: 15_000 } as const;
export const REGULATED_INDUSTRIES = ['legal', 'healthcare', 'finance'] as const;
export const LEAD_WEIGHTS = { industry: 30, response: 15, conversion: 15, certification: 15, region: 15, load: 10 } as const;
export const LEAD_SLA = { acceptBusinessHours: 4, contactHours: 24, findingsBusinessDays: 5, missesToBench: 3, missWindowDays: 30, benchDays: 14 } as const;
export const LEAD_REGIONS = ['US', 'IN'] as const;
const BUSINESS_DAY = { start: 9, end: 18 } as const;
const ROTATION = 3;
const ROUTER = 'network-lead-router';

export const LEAD_EVENTS = ['network.lead', 'network.lead_assign', 'network.lead_reply', 'network.lead_update', 'network.lead_status'];

// ---------- Records ----------

export interface LeadAssignment { memberId: string; offeredAt: string; acceptBy: string; by: string; auto: boolean; recommended: boolean }

export interface ConsultingLead {
  id: string;
  dealId: string | null;
  client: string;
  contact: string;
  /** Shown to the member who runs the assessment only after they accept. */
  contactEmail: string;
  contactPhone: string;
  channel: string;
  objective: LeadObjective;
  summary: string;
  budgetUsd: number;
  industry: string;
  region: string;
  multiSite: boolean;
  wantsPerson: boolean;
  source: Source;
  sourcedBy: string | null;
  lane: LeadLane;
  laneReasons: string[];
  status: LeadStatus;
  assignment: LeadAssignment | null;
  acceptedAt: string | null;
  contactBy: string | null;
  contactedAt: string | null;
  findingsBy: string | null;
  findingsAt: string | null;
  findings: string;
  /** Members who declined this lead or let the offer lapse; they aren't offered it again. */
  passed: string[];
  requestId: string | null;
  closedReason: string;
  createdAt: string;
  updatedAt: string;
}

export type MissKind = 'accept' | 'contact' | 'findings';
export interface LeadMiss { memberId: string; leadId: string; kind: MissKind; at: string }
export interface LeadStats { offered: number; accepted: number; declined: number; lapsed: number; converted: number; recentOffers: number }

export interface LeadDesk {
  leads: ConsultingLead[];
  misses: LeadMiss[];
  stats: Record<string, LeadStats>;
  /** Members off the rotation after too many misses, and until when. */
  benched: Record<string, string>;
}

// ---------- Business hours and service levels ----------

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
  const key = tz || 'UTC';
  let f = fmtCache.get(key);
  if (!f) {
    const opts: Intl.DateTimeFormatOptions = { weekday: 'short', hour: 'numeric', hourCycle: 'h23' };
    try { f = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: key }); } catch { f = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' }); }
    fmtCache.set(key, f);
  }
  return f;
}

function isBusinessTime(ms: number, tz: string): boolean {
  const parts = formatter(tz).formatToParts(new Date(ms));
  const day = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  return day !== 'Sat' && day !== 'Sun' && hour >= BUSINESS_DAY.start && hour < BUSINESS_DAY.end;
}

/** Adds business hours (9:00 to 18:00, Monday to Friday, in that time zone) in 15-minute steps. Holidays aren't skipped. */
export function addBusinessHours(startIso: string, hours: number, tz: string): string {
  const STEP = 15 * 60 * 1000;
  let t = Date.parse(startIso);
  let left = Math.max(0, Math.round(hours * 4));
  for (let guard = 0; left > 0 && guard < 4 * 24 * 60; guard++) {
    if (isBusinessTime(t, tz)) left--;
    t += STEP;
  }
  return new Date(t).toISOString();
}

const plusHours = (iso: string, h: number) => new Date(Date.parse(iso) + h * 3600_000).toISOString();
const DAY_MS = 24 * 3600_000;

// ---------- Routing ----------

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const longText = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const pick = <T extends string>(v: unknown, list: readonly T[], dflt: T): T => ((list as readonly string[]).includes(String(v)) ? (v as T) : dflt);
const money = (usd: number) => `$${usd.toLocaleString('en-US')}`;
const ord = (c: Certification) => CERTIFICATIONS.indexOf(c);

export const isRegulated = (industry: string) => (REGULATED_INDUSTRIES as readonly string[]).includes(industry);

/** Which lane a lead takes, with the reasons in plain words. A pod partner leads anything big, regulated or complex. */
export function routeLane(lead: Pick<ConsultingLead, 'budgetUsd' | 'industry' | 'multiSite' | 'wantsPerson'>): { lane: LeadLane; reasons: string[] } {
  const pod: string[] = [];
  if (lead.budgetUsd > LANE_LIMITS.podOverUsd) pod.push(`budget over ${money(LANE_LIMITS.podOverUsd)}`);
  if (isRegulated(lead.industry)) pod.push(`${lead.industry} is a regulated industry`);
  if (lead.multiSite) pod.push('more than one site');
  if (lead.wantsPerson) pod.push('the client asked for a person');
  if (pod.length) return { lane: 'pod', reasons: pod };
  if (lead.budgetUsd <= 0) return { lane: 'agent', reasons: ['no budget yet, so a Practitioner sizes it with the assessment agent'] };
  if (lead.budgetUsd < LANE_LIMITS.selfUnderUsd) return { lane: 'self', reasons: [`budget under ${money(LANE_LIMITS.selfUnderUsd)}, so the self-serve assessment fits`] };
  return { lane: 'agent', reasons: [`budget ${money(LANE_LIMITS.selfUnderUsd)} to ${money(LANE_LIMITS.podOverUsd)}, so the assessment agent drafts and a Practitioner reviews`] };
}

export interface LeadCandidate { memberId: string; score: number; reasons: string[]; pinned: boolean }
export interface LeadRecommendation {
  lane: LeadLane;
  laneReasons: string[];
  certification: Certification;
  ranked: LeadCandidate[];
  /** Who the rotation offers it to next (one of the top three), or null when nobody fits. */
  pick: string | null;
  /** Why members were left out, counted by reason. */
  left: Record<string, number>;
}

const smooth = (k: number, n: number, prior: number) => (k + 2 * prior) / (n + 2);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const OPEN_WORK: LeadStatus[] = ['offered', 'accepted', 'contacted'];

/** Why a member can't take this lead, or null when they can. */
function leadBlock(m: Member, lead: ConsultingLead, cert: Certification, desk: LeadDesk, now: number): string | null {
  if (m.status !== 'active') return 'not an active member';
  if (!m.available || m.hoursPerWeek <= 0) return 'not available';
  if (desk.benched[m.id] && Date.parse(desk.benched[m.id]) > now) return 'off the rotation after missed service levels';
  if (lead.passed.includes(m.id)) return 'already passed on this lead';
  if (ord(effectiveCertification(m, now)) < ord(cert)) return m.certification !== 'none' && effectiveCertification(m, now) === 'none' ? 'recertification overdue' : `needs ${cert} certification`;
  const client = lead.client.trim().toLowerCase();
  if (client && m.conflicts.some((c) => { const x = c.trim().toLowerCase(); return x && (client.includes(x) || x.includes(client)); })) return 'declared a conflict with this client';
  return null;
}

/** Ranks who should run this lead's assessment: industry 30, response 15, conversion 15, certification 15, region 15, load 10. */
export function recommendLead(lead: ConsultingLead, net: Pick<NetworkState, 'members' | 'offers' | 'requests'>, desk: LeadDesk, now = Date.now(), lane: LeadLane = lead.lane): LeadRecommendation {
  const laneReasons = lane === lead.lane ? lead.laneReasons : ['picked by a person'];
  const certification = LANE_CERTIFICATION[lane];
  if (lane === 'self') return { lane, laneReasons, certification, ranked: [], pick: null, left: {} };
  const engaged = workload(net);
  const W = LEAD_WEIGHTS;
  const ranked: LeadCandidate[] = [];
  const left: Record<string, number> = {};
  for (const m of net.members) {
    const why = leadBlock(m, lead, certification, desk, now);
    if (why) { left[why] = (left[why] ?? 0) + 1; continue; }
    const st = desk.stats[m.id] ?? { offered: 0, accepted: 0, declined: 0, lapsed: 0, converted: 0, recentOffers: 0 };
    const industry = !lead.industry ? 0.5 : m.industries.includes(lead.industry) ? 1 : 0;
    const response = smooth(st.accepted, st.offered, 0.6);
    const conversion = smooth(st.converted, st.accepted, 0.5);
    const cert = effectiveCertification(m, now);
    const certScore = ord(cert) / (CERTIFICATIONS.length - 1);
    const region = !lead.region ? 0.5 : m.country === lead.region ? 1 : 0;
    const busy = desk.leads.filter((l) => l.id !== lead.id && OPEN_WORK.includes(l.status) && l.assignment?.memberId === m.id).length + (engaged[m.id] ?? 0);
    const load = busy === 0 ? 1 : busy === 1 ? 0.6 : busy === 2 ? 0.3 : 0;
    const score = Math.max(1, Math.min(100, Math.round(W.industry * industry + W.response * response + W.conversion * conversion + W.certification * certScore + W.region * region + W.load * load)));
    const pinned = (lead.source === 'member' || lead.source === 'partner') && lead.sourcedBy === m.id;
    const reasons: string[] = [];
    if (pinned) reasons.push('brought this client in');
    if (industry === 1) reasons.push(`${lead.industry} experience`);
    reasons.push(cert === 'none' ? 'not certified yet' : `${cert} certified`);
    if (region === 1) reasons.push(`based in ${lead.region}`);
    reasons.push(st.offered ? `accepted ${st.accepted} of ${st.offered} leads` : 'new to consulting leads');
    if (st.accepted) reasons.push(`${pct(st.converted / st.accepted)} became projects`);
    reasons.push(busy ? `already on ${busy} lead${busy === 1 ? '' : 's'} or engagement${busy === 1 ? '' : 's'}` : 'free now');
    ranked.push({ memberId: m.id, score, reasons, pinned });
  }
  ranked.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.score - a.score || a.memberId.localeCompare(b.memberId));
  // The member who brought the client in gets first offer. Otherwise rotate among the top three: whoever was offered
  // fewest leads in the last 30 days goes next, so the best-ranked member doesn't take every lead.
  let pickId: string | null = null;
  if (ranked[0]?.pinned) pickId = ranked[0].memberId;
  else if (ranked.length) {
    const top = ranked.slice(0, ROTATION);
    const recent = (id: string) => desk.stats[id]?.recentOffers ?? 0;
    pickId = [...top].sort((a, b) => recent(a.memberId) - recent(b.memberId) || b.score - a.score)[0].memberId;
  }
  return { lane, laneReasons, certification, ranked, pick: pickId, left };
}

// ---------- State ----------

const EMPTY_STATS = (): LeadStats => ({ offered: 0, accepted: 0, declined: 0, lapsed: 0, converted: 0, recentOffers: 0 });

/** Folds the lead events into the desk. Service-level misses are worked out from the clock, so `now` matters. */
export function computeLeadDesk(events: AuditEvent[], net: Pick<NetworkState, 'members'>, now = Date.now()): LeadDesk {
  const leads = new Map<string, ConsultingLead>();
  const misses: LeadMiss[] = [];
  const stats: Record<string, LeadStats> = {};
  const st = (id: string) => (stats[id] ??= EMPTY_STATS());
  const tz = (id: string) => net.members.find((m) => m.id === id)?.timeZone || 'UTC';
  const lapsed = new Set<string>();

  /** Applies whatever the clock decided between the last event and `at`: a lapsed offer, or a missed contact or findings date. */
  const settle = (l: ConsultingLead, at: number) => {
    const a = l.assignment;
    if (!a) return;
    if (l.status === 'offered' && Date.parse(a.acceptBy) < at) {
      misses.push({ memberId: a.memberId, leadId: l.id, kind: 'accept', at: a.acceptBy });
      st(a.memberId).lapsed++;
      lapsed.add(`${l.id}:${a.memberId}`);
      leads.set(l.id, { ...l, status: 'new', assignment: null, passed: [...new Set([...l.passed, a.memberId])], updatedAt: a.acceptBy });
      return;
    }
    const key = (k: MissKind) => `${l.id}:${a.memberId}:${k}`;
    if ((l.status === 'accepted') && l.contactBy && Date.parse(l.contactBy) < at && !lapsed.has(key('contact'))) {
      lapsed.add(key('contact'));
      misses.push({ memberId: a.memberId, leadId: l.id, kind: 'contact', at: l.contactBy });
    }
    if ((l.status === 'accepted' || l.status === 'contacted') && l.findingsBy && Date.parse(l.findingsBy) < at && !lapsed.has(key('findings'))) {
      lapsed.add(key('findings'));
      misses.push({ memberId: a.memberId, leadId: l.id, kind: 'findings', at: l.findingsBy });
    }
  };

  for (const e of events) {
    const d = e.detail as Record<string, any>;
    const at = Date.parse(e.at);
    if (e.action === 'network.lead') {
      leads.set(d.lead.id, { ...d.lead });
      continue;
    }
    if (!LEAD_EVENTS.includes(e.action)) continue;
    const cur = leads.get(d.leadId);
    if (!cur) continue;
    settle(cur, at);
    const l = leads.get(d.leadId)!;
    switch (e.action) {
      case 'network.lead_assign': {
        if (d.lane === 'self') {
          leads.set(l.id, { ...l, lane: 'self', status: 'selfserve', assignment: null, updatedAt: e.at });
          break;
        }
        const a = d.assignment as LeadAssignment;
        st(a.memberId).offered++;
        if (now - Date.parse(a.offeredAt) <= LEAD_SLA.missWindowDays * DAY_MS) st(a.memberId).recentOffers++;
        leads.set(l.id, {
          ...l, lane: pick(d.lane, LEAD_LANES, l.lane), status: 'offered', assignment: a,
          acceptedAt: null, contactBy: null, contactedAt: null, findingsBy: null, findingsAt: null, updatedAt: e.at,
        });
        break;
      }
      case 'network.lead_reply': {
        const a = l.assignment;
        if (l.status !== 'offered' || !a || a.memberId !== d.memberId) break;
        if (d.accept) {
          st(a.memberId).accepted++;
          leads.set(l.id, { ...l, status: 'accepted', acceptedAt: e.at, contactBy: plusHours(e.at, LEAD_SLA.contactHours), findingsBy: addBusinessHours(e.at, LEAD_SLA.findingsBusinessDays * (BUSINESS_DAY.end - BUSINESS_DAY.start), tz(a.memberId)), updatedAt: e.at });
        } else {
          st(a.memberId).declined++;
          leads.set(l.id, { ...l, status: 'new', assignment: null, passed: [...new Set([...l.passed, a.memberId])], updatedAt: e.at });
        }
        break;
      }
      case 'network.lead_update': {
        if (d.step === 'contacted' && l.status === 'accepted') leads.set(l.id, { ...l, status: 'contacted', contactedAt: e.at, updatedAt: e.at });
        if (d.step === 'findings' && (l.status === 'accepted' || l.status === 'contacted')) leads.set(l.id, { ...l, status: 'findings', contactedAt: l.contactedAt ?? e.at, findingsAt: e.at, findings: String(d.findings ?? ''), updatedAt: e.at });
        break;
      }
      case 'network.lead_status': {
        if (d.status === 'converted') {
          if (l.assignment) st(l.assignment.memberId).converted++;
          leads.set(l.id, { ...l, status: 'converted', requestId: d.requestId ?? null, updatedAt: e.at });
        } else if (d.status === 'closed') {
          leads.set(l.id, { ...l, status: 'closed', closedReason: String(d.reason ?? ''), updatedAt: e.at });
        }
        break;
      }
    }
  }
  for (const l of [...leads.values()]) settle(l, now);

  // 3 misses inside 30 days take a member off the rotation for 14 days from the latest miss.
  const benched: Record<string, string> = {};
  const recent = misses.filter((m) => now - Date.parse(m.at) <= LEAD_SLA.missWindowDays * DAY_MS && Date.parse(m.at) <= now);
  const byMember = new Map<string, LeadMiss[]>();
  for (const m of recent) byMember.set(m.memberId, [...(byMember.get(m.memberId) ?? []), m]);
  for (const [id, list] of byMember) {
    if (list.length < LEAD_SLA.missesToBench) continue;
    const until = Math.max(...list.map((m) => Date.parse(m.at))) + LEAD_SLA.benchDays * DAY_MS;
    if (until > now) benched[id] = new Date(until).toISOString();
  }
  return { leads: [...leads.values()], misses, stats, benched };
}

/** The network and the lead desk from one read of the network home. */
export async function loadNetworkAndDesk(store: Store, orgId: string, now = Date.now()): Promise<{ net: NetworkState; desk: LeadDesk }> {
  const events = await store.listAuditByActions(orgId, [...NETWORK_EVENTS, ...LEAD_EVENTS]);
  const net = computeNetwork(events);
  return { net, desk: computeLeadDesk(events, net, now) };
}

// ---------- Writes ----------

const record = (store: Store, orgId: string, by: string, action: string, detail: Record<string, unknown>, now = Date.now()) =>
  store.audit({ id: newId(), orgId, at: new Date(now).toISOString(), actor: by, action, taskId: null, detail });

const decide = (store: Store, orgId: string, by: string, outcome: Feedback['outcome'], summary: string, now: number) =>
  record(store, orgId, by, 'network.decision', { gate: 'network_lead_assign', outcome, agentId: ROUTER, summary }, now);

export interface LeadInput {
  dealId?: string | null; client?: string; contact?: string; contactEmail?: string; contactPhone?: string; channel?: string;
  objective?: string; summary?: string; budgetUsd?: number; industry?: string; region?: string; multiSite?: boolean; wantsPerson?: boolean;
  source?: string; sourcedBy?: string | null;
}

const OPEN_STATUSES: LeadStatus[] = ['new', 'offered', 'accepted', 'contacted', 'findings', 'selfserve'];

function cleanLead(input: LeadInput, at: string): ConsultingLead {
  const client = text(input.client, 120);
  if (!client) throw new NetworkError('Add the client or company name');
  const budgetUsd = Math.round(Math.max(0, Math.min(5_000_000, Number(input.budgetUsd) || 0)));
  const industry = (NETWORK_INDUSTRIES as readonly string[]).includes(String(input.industry)) ? String(input.industry) : '';
  const source = pick(input.source, SOURCES, 'sixxab');
  const base = { budgetUsd, industry, multiSite: input.multiSite === true, wantsPerson: input.wantsPerson === true };
  const { lane, reasons } = routeLane(base);
  const email = text(input.contactEmail, 160);
  const region = text(input.region, 2).toUpperCase();
  return {
    id: newId(), dealId: text(input.dealId ?? '', 80) || null, client, contact: text(input.contact, 120),
    contactEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '', contactPhone: text(input.contactPhone, 40),
    channel: pick(input.channel, LEAD_CHANNELS, source === 'member' ? 'member' : source === 'partner' ? 'partner' : 'other'),
    objective: pick(input.objective, LEAD_OBJECTIVES, 'problem'), summary: longText(input.summary, 2000),
    ...base, region: (LEAD_REGIONS as readonly string[]).includes(region) ? region : '',
    source, sourcedBy: source === 'sixxab' ? null : text(input.sourcedBy ?? '', 80) || null,
    lane, laneReasons: reasons, status: 'new', assignment: null, acceptedAt: null, contactBy: null, contactedAt: null,
    findingsBy: null, findingsAt: null, findings: '', passed: [], requestId: null, closedReason: '', createdAt: at, updatedAt: at,
  };
}

/** Records an offer to a member, with the accept-by time in the member's own business hours. */
async function offer(store: Store, orgId: string, lead: ConsultingLead, member: Member, lane: LeadLane, rec: LeadRecommendation, by: string, auto: boolean, now: number) {
  const offeredAt = new Date(now).toISOString();
  const assignment: LeadAssignment = { memberId: member.id, offeredAt, acceptBy: addBusinessHours(offeredAt, LEAD_SLA.acceptBusinessHours, member.timeZone), by, auto, recommended: rec.pick === member.id && lane === lead.lane };
  await record(store, orgId, by, 'network.lead_assign', { leadId: lead.id, lane, assignment, summary: `${auto ? 'Offered at L3' : 'Offered'} the ${lead.client} consulting lead to ${member.name} (${LANE_LABEL[lane]})` }, now);
  return assignment;
}

/**
 * A person opens a consulting lead from a CRM deal (or a member brings one in). The router picks the lane at once. At L3,
 * and only under $10,000 outside regulated industries, it also offers the lead to the rotation's pick.
 */
export async function openLead(store: Store, orgId: string, input: LeadInput, by: string, now = Date.now()): Promise<ConsultingLead> {
  const { net, desk } = await loadNetworkAndDesk(store, orgId, now);
  const lead = cleanLead(input, new Date(now).toISOString());
  if (lead.dealId && desk.leads.some((l) => l.dealId === lead.dealId && OPEN_STATUSES.includes(l.status))) throw new NetworkError('This deal is already an open consulting lead');
  if (lead.source !== 'sixxab') {
    const who = net.members.find((m) => m.id === lead.sourcedBy);
    if (!who) throw new NetworkError('Pick the member or partner who brought this client in');
    const hit = clientConflict(protectedClients(net, who.id), lead.client);
    if (hit) throw new NetworkError(`${hit.client} came to ${who.name} through SIXXAB, so under the partner terms it stays SIXXAB-sourced until ${hit.until.slice(0, 10)}.`);
  }
  await record(store, orgId, by, 'network.lead', { lead, summary: `Consulting lead: ${lead.client} via ${lead.channel} (${LANE_LABEL[lead.lane]})` }, now);

  const gate = networkGate(net, 'network_lead_assign');
  const small = lead.budgetUsd > 0 && lead.budgetUsd < LEAD_AUTO_ASSIGN_UNDER_USD && !isRegulated(lead.industry);
  if (small && lead.lane !== 'self' && effectiveGate(gate, lead.budgetUsd * 100) === 'auto_execute') {
    const fresh = { ...desk, leads: [...desk.leads, lead] };
    const rec = recommendLead(lead, net, fresh, now);
    const m = net.members.find((x) => x.id === rec.pick);
    if (m) return { ...lead, status: 'offered', assignment: await offer(store, orgId, lead, m, lead.lane, rec, ROUTER, true, now) };
  }
  return lead;
}

/**
 * A person assigns a lead: to a member (an offer they accept or decline in the member app) or to the self-serve lane.
 * Taking the router's pick and lane counts as a clean approval for the gate; anything else counts as an edit.
 */
export async function assignLead(store: Store, orgId: string, leadId: string, choice: { memberId?: string; lane?: string }, by: string, now = Date.now()): Promise<ConsultingLead> {
  const { net, desk } = await loadNetworkAndDesk(store, orgId, now);
  const lead = desk.leads.find((l) => l.id === leadId);
  if (!lead) throw new NetworkError('Lead not found');
  if (!['new', 'offered', 'accepted', 'contacted', 'selfserve'].includes(lead.status)) throw new NetworkError(`A ${lead.status} lead can't be assigned again`);
  const lane = pick(choice.lane, LEAD_LANES, lead.lane);
  const rec = recommendLead(lead, net, desk, now, lane);
  if (lane === 'self') {
    await record(store, orgId, by, 'network.lead_assign', { leadId, lane: 'self', summary: `${lead.client} sent to the self-serve assessment` }, now);
    await decide(store, orgId, by, lead.lane === 'self' ? 'approved' : 'approved_with_edits', `${lead.client}: self-serve`, now);
    return { ...lead, lane: 'self', status: 'selfserve', assignment: null };
  }
  const memberId = text(choice.memberId ?? '', 80) || rec.pick || '';
  const member = net.members.find((m) => m.id === memberId);
  if (!member) throw new NetworkError(rec.ranked.length ? 'Pick a member for this lead' : 'Nobody fits this lead yet: check certifications and availability, or send it to self-serve');
  if (lead.assignment?.memberId === member.id && lead.status !== 'new') throw new NetworkError(`${member.name} already has this lead`);
  const why = leadBlock(member, lead, rec.certification, desk, now);
  if (why) throw new NetworkError(`${member.name} can't take this lead: ${why}`);
  const assignment = await offer(store, orgId, lead, member, lane, rec, by, false, now);
  await decide(store, orgId, by, assignment.recommended ? 'approved' : 'approved_with_edits', `${lead.client} offered to ${member.name}`, now);
  return { ...lead, lane, status: 'offered', assignment };
}

/** A member accepts or declines a lead offered to them. After 4 business hours the offer has lapsed and moved on. */
export async function replyToLead(store: Store, orgId: string, memberId: string, leadId: string, accept: boolean, note = '', now = Date.now()): Promise<void> {
  const { desk } = await loadNetworkAndDesk(store, orgId, now);
  const lead = desk.leads.find((l) => l.id === leadId);
  if (!lead) throw new NetworkError('Lead not found');
  if (lead.status !== 'offered' || lead.assignment?.memberId !== memberId) {
    if (desk.misses.some((m) => m.leadId === leadId && m.memberId === memberId && m.kind === 'accept')) throw new NetworkError(`This lead moved on after ${LEAD_SLA.acceptBusinessHours} business hours without a reply`);
    throw new NetworkError('This lead isn\'t waiting on you');
  }
  await record(store, orgId, memberId, 'network.lead_reply', { leadId, memberId, accept: Boolean(accept), note: text(note, 300), summary: `${lead.client} consulting lead ${accept ? 'accepted' : 'declined'}` }, now);
}

/** The member running the assessment records that they reached the client, then shares their findings. */
export async function updateLead(store: Store, orgId: string, memberId: string, leadId: string, step: string, findings = '', now = Date.now()): Promise<void> {
  const { desk } = await loadNetworkAndDesk(store, orgId, now);
  const lead = desk.leads.find((l) => l.id === leadId);
  if (!lead || lead.assignment?.memberId !== memberId) throw new NetworkError('That lead is not yours');
  if (step === 'contacted') {
    if (lead.status !== 'accepted') throw new NetworkError('Accept the lead first');
    await record(store, orgId, memberId, 'network.lead_update', { leadId, step, summary: `Reached ${lead.client}` }, now);
    return;
  }
  if (step !== 'findings') throw new NetworkError('Unknown step');
  if (lead.status !== 'accepted' && lead.status !== 'contacted') throw new NetworkError('Findings go in once you have the lead and before it closes');
  const body = longText(findings, 4000);
  if (body.length < 40) throw new NetworkError('Write the findings in a few sentences: the problem, what it costs today, and the options you see');
  await record(store, orgId, memberId, 'network.lead_update', { leadId, step, findings: body, summary: `Findings shared for ${lead.client}` }, now);
}

/** A person turns the lead into a staffing request; the matcher proposes a pod as usual. Source and deal carry over. */
export async function convertLead(store: Store, orgId: string, leadId: string, input: { title?: string; budgetUsd?: number; weeks?: number }, by: string, now = Date.now()): Promise<StaffingRequest> {
  const { net, desk } = await loadNetworkAndDesk(store, orgId, now);
  const lead = desk.leads.find((l) => l.id === leadId);
  if (!lead) throw new NetworkError('Lead not found');
  if (!['accepted', 'contacted', 'findings', 'selfserve'].includes(lead.status)) throw new NetworkError(lead.status === 'converted' ? 'This lead is already a staffing request' : 'Someone has to accept the lead (or it goes self-serve) before it becomes a project');
  const budgetUsd = Number(input.budgetUsd) || lead.budgetUsd;
  const owner = lead.assignment ? net.members.find((m) => m.id === lead.assignment!.memberId) : null;
  const brief = [lead.summary, lead.findings ? `Findings${owner ? ` from ${owner.name}` : ''}:\n${lead.findings}` : ''].filter(Boolean).join('\n\n');
  const req = await createRequest(store, orgId, {
    title: text(input.title, 120) || `${OBJECTIVE_LABEL[lead.objective]} for ${lead.client}`.slice(0, 120), brief, client: lead.client, dealId: lead.dealId,
    industry: lead.industry, budgetUsd, weeks: input.weeks, source: lead.source, sourcedBy: lead.source === 'member' ? lead.sourcedBy : null,
    regions: lead.region ? [lead.region.toLowerCase()] : [],
  }, by);
  await record(store, orgId, by, 'network.lead_status', { leadId, status: 'converted', requestId: req.id, summary: `${lead.client} became a staffing request` }, now);
  return req;
}

/** A person closes a lead that won't go ahead (no fit, no budget, gone quiet). */
export async function closeLead(store: Store, orgId: string, leadId: string, reason: string, by: string, now = Date.now()): Promise<void> {
  const { desk } = await loadNetworkAndDesk(store, orgId, now);
  const lead = desk.leads.find((l) => l.id === leadId);
  if (!lead) throw new NetworkError('Lead not found');
  if (!OPEN_STATUSES.includes(lead.status)) throw new NetworkError('This lead is already closed');
  await record(store, orgId, by, 'network.lead_status', { leadId, status: 'closed', reason: text(reason, 300), summary: `${lead.client} consulting lead closed` }, now);
}

/**
 * An active member brings in a client of their own. It goes into the sixxab.ai CRM as a referral, so sales and delivery
 * share one pipeline, and opens as a member-sourced consulting lead with the member first in line to run it.
 * A client SIXXAB already has, or one the member met through SIXXAB, stays SIXXAB-sourced.
 */
export async function submitMemberLead(store: Store, orgId: string, memberId: string, input: LeadInput, now = Date.now()): Promise<ConsultingLead> {
  const { net } = await loadNetworkAndDesk(store, orgId, now);
  const me = net.members.find((m) => m.id === memberId);
  if (!me || me.status !== 'active') throw new NetworkError('Only active members can bring in a client');
  const client = text(input.client, 120);
  if (!client) throw new NetworkError('Add the client or company name');
  const crm = await loadCrm(store, orgId, now);
  const known = crm.contacts.find((c) => c.stage !== 'lost' && sameClient(c.company || c.name, client));
  if (known) throw new NetworkError(`SIXXAB is already talking to ${known.company || known.name}, so it stays SIXXAB-sourced. Ask the network team if you'd like to help on it.`);
  const hit = clientConflict(protectedClients(net, memberId), client);
  if (hit) throw new NetworkError(`${hit.client} came to you through SIXXAB, so under the partner terms it stays SIXXAB-sourced until ${hit.until.slice(0, 10)}.`);
  const dealId = await addNewContact(store, orgId, {
    name: text(input.contact, 120) || client, company: client, email: text(input.contactEmail, 160), phone: text(input.contactPhone, 40),
    source: 'referral', sourceDetail: `CxO Network member: ${me.name}`, value: Math.max(0, Number(input.budgetUsd) || 0),
    notes: longText(input.summary, 2000), niche: String(input.industry ?? ''),
  }, memberId, `${me.name} brought in ${client} through the CxO Network`);
  return openLead(store, orgId, { ...input, client, dealId, source: 'member', sourcedBy: memberId, channel: 'member' }, memberId, now);
}

// ---------- Views ----------

/** A consulting-lead draft from a CRM deal: what the deal already says, with industry and region guessed from it. */
export function leadDraftFromDeal(c: Contact): LeadInput {
  const blob = [c.niche, c.company, c.notes].join(' ').toLowerCase();
  const industry = NETWORK_INDUSTRIES.find((i) => String(c.niche ?? '').toLowerCase().includes(i.replace('-', ' '))) ?? '';
  const where = [c.address, c.city, c.phone].join(' ').toLowerCase();
  const region = /\+91|india|pune|mumbai|bengaluru|bangalore|delhi|hyderabad|chennai|kolkata/.test(where) ? 'IN' : /\+1\b|\busa?\b|united states|, ?[a-z]{2}\b/.test(where) ? 'US' : '';
  const objective: LeadObjective = /automat|ai receptionist|front desk|chatbot/.test(blob) ? 'automation' : /cost|save|cheaper/.test(blob) ? 'cost' : /grow|more (clients|customers|leads)/.test(blob) ? 'opportunity' : 'problem';
  const summary = [c.painPoints, c.offer, c.nextStep, c.notes].map((s) => String(s ?? '').trim()).filter(Boolean).join('\n\n').slice(0, 2000);
  return {
    dealId: c.id, client: c.company || c.name, contact: c.name, contactEmail: c.email, contactPhone: c.phone,
    channel: (LEAD_CHANNELS as readonly string[]).includes(c.source) ? c.source : 'other', objective, summary, budgetUsd: Number(c.value) || 0, industry, region,
    source: 'sixxab', sourcedBy: null,
  };
}

export interface QueueItem { dealId: string; name: string; company: string; channel: string; stage: string; valueUsd: number; createdAt: string; draft: LeadInput }
export interface DeskLead extends ConsultingLead { recommendation: LeadRecommendation | null; overdue: MissKind | null }
export interface ChannelRow { channel: string; leads: number; converted: number }
export interface AdminDesk {
  queue: QueueItem[];
  leads: DeskLead[];
  benched: { memberId: string; until: string; misses: number }[];
  metrics: { open: number; toAssign: number; offered: number; working: number; overdue: number; converted: number; conversionRate: number; byChannel: ChannelRow[] };
}

const QUEUE_STAGES = ['lead', 'contacted', 'qualified', 'proposal'];

/** What the admin console shows: CRM deals not yet opened, every lead with its recommendation, and the scoreboard. */
export function adminDesk(net: NetworkState, desk: LeadDesk, crm: CrmState | null, now = Date.now(), focusDealId: string | null = null): AdminDesk {
  const opened = new Set(desk.leads.filter((l) => l.dealId).map((l) => l.dealId as string));
  const queue = (crm?.contacts ?? [])
    .filter((c) => !opened.has(c.id) && (QUEUE_STAGES.includes(c.stage) || c.id === focusDealId))
    .sort((a, b) => Number(b.id === focusDealId) - Number(a.id === focusDealId) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100)
    .map((c) => ({ dealId: c.id, name: c.name, company: c.company, channel: c.source, stage: c.stage, valueUsd: Number(c.value) || 0, createdAt: c.createdAt, draft: leadDraftFromDeal(c) }));
  const order: Record<LeadStatus, number> = { new: 0, offered: 1, accepted: 2, contacted: 3, findings: 4, selfserve: 5, converted: 6, closed: 7 };
  const overdue = (l: ConsultingLead): MissKind | null => {
    if (l.status === 'accepted' && l.contactBy && Date.parse(l.contactBy) < now) return 'contact';
    if ((l.status === 'accepted' || l.status === 'contacted') && l.findingsBy && Date.parse(l.findingsBy) < now) return 'findings';
    return null;
  };
  const leads: DeskLead[] = [...desk.leads]
    .sort((a, b) => order[a.status] - order[b.status] || b.createdAt.localeCompare(a.createdAt))
    .map((l) => ({ ...l, recommendation: ['new', 'offered'].includes(l.status) ? recommendLead(l, net, desk, now) : null, overdue: overdue(l) }));
  const channels = new Map<string, ChannelRow>();
  for (const l of desk.leads) {
    const row = channels.get(l.channel) ?? { channel: l.channel, leads: 0, converted: 0 };
    row.leads++;
    if (l.status === 'converted') row.converted++;
    channels.set(l.channel, row);
  }
  const decided = desk.leads.filter((l) => l.status === 'converted' || l.status === 'closed');
  const converted = desk.leads.filter((l) => l.status === 'converted').length;
  const recentMisses = (id: string) => desk.misses.filter((m) => m.memberId === id && now - Date.parse(m.at) <= LEAD_SLA.missWindowDays * DAY_MS).length;
  return {
    queue,
    leads,
    benched: Object.entries(desk.benched).map(([memberId, until]) => ({ memberId, until, misses: recentMisses(memberId) })),
    metrics: {
      open: desk.leads.filter((l) => OPEN_STATUSES.includes(l.status)).length,
      toAssign: desk.leads.filter((l) => l.status === 'new').length,
      offered: desk.leads.filter((l) => l.status === 'offered').length,
      working: desk.leads.filter((l) => ['accepted', 'contacted', 'findings'].includes(l.status)).length,
      overdue: leads.filter((l) => l.overdue).length,
      converted,
      conversionRate: decided.length ? Math.round((converted / decided.length) * 100) / 100 : 0,
      byChannel: [...channels.values()].sort((a, b) => b.leads - a.leads),
    },
  };
}

export interface MemberLead {
  id: string; client: string; channel: string; objective: LeadObjective; summary: string; budgetUsd: number; industry: string; region: string;
  lane: LeadLane; status: LeadStatus; acceptBy: string | null; contactBy: string | null; findingsBy: string | null; findings: string;
  /** Only once the member has accepted. */
  contact: string; contactEmail: string; contactPhone: string;
  broughtIn: boolean;
}
export interface MemberLeads { offered: MemberLead[]; mine: MemberLead[]; brought: MemberLead[]; benchedUntil: string | null; canSubmit: boolean }

/** What one member sees: leads offered to them, leads they are running, and clients they brought in. */
export function memberLeads(net: NetworkState, desk: LeadDesk, memberId: string): MemberLeads {
  const view = (l: ConsultingLead): MemberLead => {
    const owner = l.assignment?.memberId === memberId && ['accepted', 'contacted', 'findings', 'converted'].includes(l.status);
    const brought = l.sourcedBy === memberId;
    return {
      id: l.id, client: l.client, channel: l.channel, objective: l.objective, summary: l.summary, budgetUsd: l.budgetUsd, industry: l.industry, region: l.region,
      lane: l.lane, status: l.status, acceptBy: l.status === 'offered' ? l.assignment?.acceptBy ?? null : null,
      contactBy: owner ? l.contactBy : null, findingsBy: owner ? l.findingsBy : null, findings: owner ? l.findings : '',
      contact: owner || brought ? l.contact : '', contactEmail: owner || brought ? l.contactEmail : '', contactPhone: owner || brought ? l.contactPhone : '',
      broughtIn: brought,
    };
  };
  const me = net.members.find((m) => m.id === memberId);
  return {
    offered: desk.leads.filter((l) => l.status === 'offered' && l.assignment?.memberId === memberId).map(view),
    mine: desk.leads.filter((l) => l.assignment?.memberId === memberId && ['accepted', 'contacted', 'findings'].includes(l.status)).map(view),
    brought: desk.leads.filter((l) => l.sourcedBy === memberId).map(view),
    benchedUntil: desk.benched[memberId] ?? null,
    canSubmit: me?.status === 'active',
  };
}

/** The lead vocabulary for the apps. */
export const LEAD_VOCAB = {
  lanes: LEAD_LANES.map((id) => ({ id, label: LANE_LABEL[id] })), objectives: LEAD_OBJECTIVES.map((id) => ({ id, label: OBJECTIVE_LABEL[id] })),
  channels: LEAD_CHANNELS, regions: LEAD_REGIONS, regulated: REGULATED_INDUSTRIES, weights: LEAD_WEIGHTS, sla: LEAD_SLA, limits: LANE_LIMITS,
  autoAssignUnderUsd: LEAD_AUTO_ASSIGN_UNDER_USD,
};
