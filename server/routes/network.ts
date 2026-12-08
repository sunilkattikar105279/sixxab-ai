// SIXXAB CxO Network (cxo.sixxab.com). Every record lives in one operator org, the "network home": the org that
// recorded network.home first (an admin's org, claimed the first time an admin opens the network), or NETWORK_ORG_ID.
//
// GET  /api/network                → the signed-in person's own member record, offers, Credits and earnings, plus the
//                                    vocabulary for the application form. Admins get { admin: true }.
// GET  /api/network?view=admin     → admins only: the whole network (members, pods, requests, matches, offers, ratings,
//                                    Credits, payouts, gates and metrics). &deal=<CRM contact id> adds a staffing-request
//                                    draft prefilled from that deal ("Staff this deal" in the CRM). The answer also
//                                    carries the consulting lead desk: CRM deals from every sixxab.ai channel not yet
//                                    opened, open leads with the router's lane and ranked picks, and the scoreboard.
//                                    &lead=<CRM contact id> puts that deal first ("Assign a consulting lead").
// POST /api/network { action: 'apply', profile }                  → apply, or edit your own profile (status stays as set)
// POST /api/network { action: 'reply_offer', offerId, accept, note } → accept or decline your own offer
// POST /api/network { action: 'venture_request', businessName, summary, acceptTerms } → a certified member who has delivered
//   a project asks to run their own business on sixxab.ai, accepting the partner terms (non-solicit included)
// POST /api/network { action: 'venture_open' } → an approved partner business is linked to the member's own workspace
//   (the org they already have on sixxab.ai) and the answer carries where to open it
// POST /api/network { action: 'lead_reply', leadId, accept, note } → accept or decline a consulting lead offered to you
// POST /api/network { action: 'lead_update', leadId, step: contacted | findings, findings } → the lead you run
// POST /api/network { action: 'lead_submit', lead } → an active member brings in a client (CRM referral + member-sourced lead)
// Admin only (a person; each click is that gate's approval):
//   member_status { memberId, status?, certification?, seniority?, podId? } · pod { pod } · request { request } (the
//   matcher proposes a team at once) · rematch { requestId } · match_decision { matchId, approve, team? } ·
//   send_offers { matchId } (offers show in the member app; nothing is emailed) · request_status { requestId, status } ·
//   rating { requestId, memberId, score, note } · credit { memberId, amount, kind, note } ·
//   payout_prepare { requestId } · payout_decision { batchId, approve } · payout_paid { batchId, reference } (after paying
//   outside SIXXAB) · gate { key, level } · venture_decision { ventureId, choice: approve | decline | pause, note } ·
//   lead_open { lead } · lead_assign { leadId, memberId?, lane? } · lead_convert { leadId, title?, budgetUsd?, weeks? } ·
//   lead_close { leadId, reason }.
//
// Growth engine (phases 2 to 6). Public, no sign-in (the 128-bit link is the key):
// GET  /api/network?proposal=<token> → the client's proposal page: options, terms, milestones and pay links
// GET  /api/network?feed=school      → school.sixxab.com feed: tracks, cohort price and anonymized cases
// POST { action: 'client_sign', token, optionId, retainer, outcome, name, title, email, agree } · client_decline { token, reason } ·
//   client_review { token, milestoneId, accept, score, note }
// Member: assessment_submit { assessment } (a lead you run) · milestone_delivered { milestoneId, note } (you lead it) ·
//   plan_request { note } · plan_agree { planId } · appeal { about, note } · school_enroll { track, credits } ·
//   set_tax_setaside { pct } · agent_list { name, summary }
// Admin: assessment_submit · assessment_fee { assessmentId, status, reference } · proposal_build { assessmentId } ·
//   proposal_save { proposalId, edit } · proposal_send { proposalId } (answers the client link) · proposal_countersign ·
//   proposal_withdraw { proposalId, reason } · milestone_invoice { milestoneId, provider } (test mode only) ·
//   milestone_check · milestone_paid { milestoneId, reference } · milestone_delivered · milestone_review { milestoneId, accept,
//   note, overrunPct } · milestone_outcome { milestoneId, met, note } · milestone_payout { milestoneId } · retainer_month
//   { proposalId } · coach_run · plan_status { planId, status, note } · appeal_decision { appealId, upheld, answer } ·
//   school_paid { enrollmentId, status, reference } · school_result { enrollmentId, pass, score, note } · school_cohort
//   { cohort } · case_publish { caseStudy } · teaching { memberId, title } · award_grant { podId, splits? } ·
//   agent_listing_decision { listingId, approve } · agent_use { listingId, usedBy, note }
import { isAdmin } from '../../core/automation.js';
import { loadCrm, type CrmState } from '../../core/crm.js';
import {
  LEAD_VOCAB, adminDesk, assignLead, closeLead, convertLead, loadNetworkAndDesk, memberLeads, openLead, replyToLead, submitMemberLead, updateLead,
  type LeadInput,
} from '../../core/consulting.js';
import {
  NetworkError, CERTIFICATIONS, CREDIT_KINDS, MATCH_WEIGHTS, MONTHLY_CREDIT_CAP, NETWORK_INDUSTRIES, NETWORK_SKILLS, POOL_SHARES, ROLES, ROLE_LABEL, SENIORITIES, SENIORITY_LABEL, TAKE_RATES,
  VENTURE_EVENTS, clientConflict, computeNetwork, createRequest, decideMatch, decidePayout, decideVenture, grantCredits, linkVenture, loadNetwork, markPayoutPaid,
  memberView, preparePayout, proposeMatch, protectedClients, rateMember, replyToOffer, requestVenture, saveMember, savePod, sendOffers, setGateLevel,
  setMemberStatus, setRequestStatus, type Member, type ProtectedClient,
  RESUME_BUCKET, RESUME_MAX_BYTES, RESUME_TYPES, checkResume, recordResume, resumePath,
  type Certification, type CreditKind, type MemberStatus, type RequestInput, type RequestStatus, type Role, type Seniority,
} from '../../core/network.js';
import {
  ENGINE_VOCAB, buildProposal, checkMilestonePayment, clientProposal, clientReview, countersignProposal, declineProposal, deliverMilestone, engineDesk,
  invoiceMilestone, memberWork, prepareEngagementPayout, prepareMilestonePayout, recordMilestonePayment, recordOutcome, reviewMilestone, saveProposal,
  sendProposal, setAssessmentFee, signProposal, startRetainerMonth, submitAssessment, withdrawProposal, type AssessmentInput, type BillingDeps, type ProposalEdit,
  type SignInput,
} from '../../core/engine.js';
import {
  LEAGUE_VOCAB, adminLeague, agreePlan, closePlan, decideAgentListing, decideAppeal, enrollSchool, fileAppeal, grantAward, listAgent, loadEverything,
  memberLeague, publishCase, recordAgentUse, recordCohort, recordExam, recordTeaching, requestPlan, runCoach, schoolFeed, setTaxSetAside, settleEnrollment,
} from '../../core/league.js';
import type { PayEnv } from '../../core/payments.js';
import { newId, nowIso } from '../../core/store.js';
import type { SupabaseStore } from '../../core/supabase-store.js';
import type { AutonomyLevel } from '../../core/types.js';
import { handle, HttpError, journeyOptions, json, objectStore, readJson, requireUser, store as openStore } from '../context.js';
import { mailEnabled, sendMail } from '../mail.js';
import { alertRecipients, applicationEmail } from '../../core/notify.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let cachedHome: string | null = null;

/** The network's home org, if it has one yet. */
export async function findHome(store: SupabaseStore): Promise<string | null> {
  const fixed = process.env.NETWORK_ORG_ID?.trim();
  if (fixed && UUID.test(fixed)) return fixed;
  if (cachedHome) return cachedHome;
  cachedHome = await store.firstOrgWithAction('network.home');
  return cachedHome;
}

/** An admin opening the network for the first time makes their own org its home. */
export async function claimHome(store: SupabaseStore, orgId: string, by: string): Promise<string> {
  const home = await findHome(store);
  if (home) return home;
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'network.home', taskId: null, detail: { summary: 'This workspace is the CxO Network home' } });
  cachedHome = null;
  return (await findHome(store)) ?? orgId;
}

/**
 * The non-solicit check for a partner's own workspace: when this org is a linked partner business, the clients its
 * owner met through SIXXAB can't be added to its CRM. Returns null for every other org (one small read).
 */
export async function ventureGuard(store: SupabaseStore, orgId: string): Promise<((company: string) => ProtectedClient | null) | null> {
  const home = await findHome(store);
  if (!home || home === orgId) return null;
  const links = computeNetwork(await store.listAuditByActions(home, VENTURE_EVENTS)).ventures.find((v) => v.orgId === orgId && (v.status === 'approved' || v.status === 'paused'));
  if (!links) return null;
  const list = protectedClients(await loadNetwork(store, home), links.memberId);
  return list.length ? (company: string) => clientConflict(list, company) : null;
}

const vocab = {
  skills: NETWORK_SKILLS, industries: NETWORK_INDUSTRIES, seniorities: SENIORITIES.map((id) => ({ id, label: SENIORITY_LABEL[id] })),
  roles: ROLES.map((id) => ({ id, label: ROLE_LABEL[id] })), certifications: CERTIFICATIONS, creditKinds: CREDIT_KINDS,
  takeRates: TAKE_RATES, poolShares: POOL_SHARES, weights: MATCH_WEIGHTS, monthlyCreditCap: MONTHLY_CREDIT_CAP, leads: LEAD_VOCAB,
  engine: ENGINE_VOCAB, league: LEAGUE_VOCAB,
};

const inr = () => journeyOptions().inrPerUsd ?? 85;
const billing = (request: Request): BillingDeps => ({ env: process.env as PayEnv, origin: new URL(request.url).origin });

async function memberPayload(store: SupabaseStore, home: string | null, userId: string, admin: boolean) {
  if (!home) return { open: false, admin, vocab, me: null, leads: null, work: null, league: null };
  const all = await loadEverything(store, home);
  const { net, desk, engine } = all;
  const me = memberView(net, userId);
  const active = me.member?.status === 'active';
  return {
    open: true, admin, vocab, me, leads: me.member ? memberLeads(net, desk, userId) : null,
    work: active ? memberWork(net, desk, engine, userId) : null, league: active ? memberLeague(all, userId) : null,
  };
}

/** A staffing-request draft from a CRM deal: client, title and a brief from what the deal already says. */
function dealDraft(crm: CrmState | null, dealId: string): RequestInput | null {
  const c = crm?.contacts.find((x) => x.id === dealId);
  if (!c) return null;
  const client = c.company || c.name;
  const brief = [c.offer, c.painPoints, c.nextStep].map((s) => String(s ?? '').trim()).filter(Boolean).join('\n\n').slice(0, 2000);
  const industry = NETWORK_INDUSTRIES.find((i) => String(c.niche ?? '').toLowerCase().includes(i.replace('-', ' '))) ?? '';
  return { title: `AI project for ${client}`.slice(0, 120), client, dealId: c.id, brief, industry, budgetUsd: Number(c.value) || 0, source: 'sixxab' };
}

async function adminPayload(store: SupabaseStore, home: string, deal: string | null, leadDeal: string | null = null, extra: Record<string, unknown> = {}) {
  const all = await loadEverything(store, home);
  const { net: network, desk, engine } = all;
  const crm = await loadCrm(store, home).catch(() => null);
  const draft = deal ? dealDraft(crm, deal) : null;
  return {
    open: true, admin: true, vocab, network, draft, desk: adminDesk(network, desk, crm, Date.now(), leadDeal), inrPerUsd: inr(),
    engine: engineDesk(network, desk, engine, process.env as PayEnv), league: adminLeague(all), alerts: alertSetup(), ...extra,
  };
}

/**
 * POST /api/network?upload=resume, the file itself as the body (its type in content-type, its name in x-file-name).
 * The signed-in person's own resume only; it can come just before the application is sent. PDF or Word, 4 MB at most.
 */
async function uploadResume(request: Request): Promise<Response> {
  const { userId, store } = await requireUser(request);
  const home = await findHome(store);
  if (!home) throw new HttpError(503, 'The CxO Network is not open for applications yet');
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > RESUME_MAX_BYTES) throw new HttpError(413, 'Your resume must be 4 MB or smaller');
  const bytes = new Uint8Array(await request.arrayBuffer());
  let fileName = 'resume';
  try { fileName = decodeURIComponent(request.headers.get('x-file-name') ?? 'resume'); } catch { /* keep the default name */ }
  const file = checkResume(bytes, (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), fileName);
  const path = resumePath(userId, file.ext);
  await objectStore().put(RESUME_BUCKET, path, bytes, file.type, { maxBytes: RESUME_MAX_BYTES, types: Object.keys(RESUME_TYPES) });
  await recordResume(store, home, userId, { path, name: file.name, size: bytes.length, type: file.type });
  return json({ ok: true, resume: { name: file.name, size: bytes.length, type: file.type } });
}

/** GET /api/network?resume=<memberId> → a five-minute link to that resume. Your own, or anyone's for an admin. */
async function resumeLink(store: SupabaseStore, memberId: string, userId: string, admin: boolean): Promise<{ url: string; name: string }> {
  if (memberId !== userId && !admin) throw new HttpError(403, 'Admins only');
  const home = await findHome(store);
  const m = home ? (await loadNetwork(store, home)).members.find((x) => x.id === memberId) : undefined;
  if (!m?.resume) throw new HttpError(404, 'No resume uploaded yet');
  return { url: await objectStore().signedUrl(RESUME_BUCKET, m.resume.path), name: m.resume.name };
}

/** Whether a new application emails the admins: the Resend key is set and at least one admin address is valid. Never the values. */
function alertSetup(): { applicationEmail: boolean } {
  return { applicationEmail: mailEnabled(process.env) && alertRecipients(process.env).length > 0 };
}

/** Emails the admins about a new application. Waits at most a few seconds and never fails the application itself. */
async function alertNewApplication(m: Member, origin: string): Promise<void> {
  const mail = applicationEmail(m, alertRecipients(process.env), `${origin}/cxo?tab=admin`);
  if (!mail || !mailEnabled(process.env)) return;
  const r = await sendMail(mail);
  if (r.sent) console.log(`CxO application alert sent for member ${m.id}: ${r.detail}`);
  else console.error(`CxO application alert not sent for member ${m.id}: ${r.detail}`);
}

const TOKEN = /^[0-9a-f]{32}$/;

/** The client's proposal page and the school feed need no sign-in. */
async function publicGet(url: URL): Promise<Response | null> {
  const tok = url.searchParams.get('proposal');
  const feed = url.searchParams.get('feed');
  if (tok === null && feed !== 'school') return null;
  const s = openStore();
  const home = await findHome(s);
  if (feed === 'school') return json(home ? schoolFeed((await loadEverything(s, home)).league) : { tracks: [], cohort: null, cases: [] });
  if (!home || !TOKEN.test(tok ?? '')) throw new HttpError(404, 'This proposal link is not valid');
  const view = clientProposal((await loadEverything(s, home)).engine, tok!);
  if (!view) throw new HttpError(404, 'This proposal link is not valid');
  return json({ proposal: view });
}

interface ClientBody extends SignInput { action?: string; token?: string; reason?: string; milestoneId?: string; accept?: boolean; score?: number; note?: string }

/** The client signs, declines or reviews a milestone from their link. */
async function publicPost(b: ClientBody): Promise<Response> {
  const tok = String(b.token ?? '');
  if (!TOKEN.test(tok)) throw new HttpError(404, 'This proposal link is not valid');
  const s = openStore();
  const home = await findHome(s);
  if (!home) throw new HttpError(404, 'This proposal link is not valid');
  if (b.action === 'client_sign') await signProposal(s, home, tok, b);
  else if (b.action === 'client_decline') await declineProposal(s, home, tok, String(b.reason ?? ''));
  else await clientReview(s, home, tok, String(b.milestoneId ?? ''), { accept: b.accept, score: b.score, note: b.note });
  return json({ proposal: clientProposal((await loadEverything(s, home)).engine, tok) });
}

export const GET = handle(async (request) => {
  const pub = await publicGet(new URL(request.url));
  if (pub) return pub;
  const { userId, orgId, label, store } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  const url = new URL(request.url);
  const resumeOf = url.searchParams.get('resume');
  if (resumeOf !== null) return json(await resumeLink(store, resumeOf || userId, userId, admin));
  if (url.searchParams.get('view') === 'admin') {
    if (!admin) throw new HttpError(403, 'Admins only');
    const home = await claimHome(store, orgId, label);
    return json(await adminPayload(store, home, url.searchParams.get('deal'), url.searchParams.get('lead')));
  }
  return json(await memberPayload(store, await findHome(store), userId, admin));
});

interface Body {
  action?: string; profile?: Record<string, unknown>; offerId?: string; accept?: boolean; note?: string;
  memberId?: string; status?: string; certification?: string; seniority?: string; podId?: string | null;
  pod?: { id?: string; name?: string; ownerId?: string; memberIds?: string[] }; request?: RequestInput; requestId?: string;
  matchId?: string; approve?: boolean; team?: { memberId: string; role: Role; hoursPerWeek?: number }[];
  score?: number; amount?: number; kind?: string; batchId?: string; reference?: string; key?: string; level?: number;
  ref?: unknown; businessName?: string; summary?: string; acceptTerms?: boolean; ventureId?: string; choice?: string;
  lead?: LeadInput; leadId?: string; lane?: string; step?: string; findings?: string; title?: string; budgetUsd?: number; weeks?: number; reason?: string;
  assessment?: AssessmentInput; asMember?: boolean; assessmentId?: string; proposalId?: string; edit?: ProposalEdit; milestoneId?: string; provider?: string;
  overrunPct?: number; met?: boolean; planId?: string; about?: string; appealId?: string; upheld?: boolean; answer?: string; track?: string; credits?: number;
  pct?: number; name?: string; enrollmentId?: string; pass?: boolean; cohort?: Record<string, unknown>; caseStudy?: Record<string, unknown>;
  splits?: { memberId: string; credits: number }[]; listingId?: string; usedBy?: string; token?: string;
}

const PUBLIC_ACTIONS = ['client_sign', 'client_decline', 'client_review'];
const MEMBER_ACTIONS = [
  'apply', 'reply_offer', 'venture_request', 'venture_open', 'lead_reply', 'lead_update', 'lead_submit',
  'assessment_submit', 'milestone_delivered', 'plan_request', 'plan_agree', 'appeal', 'school_enroll', 'set_tax_setaside', 'agent_list',
];
const ADMIN_TOO = ['assessment_submit', 'milestone_delivered'];

export const POST = handle(async (request) => {
  try {
    return await write(request);
  } catch (e) {
    if (e instanceof NetworkError) throw new HttpError(400, e.message);
    throw e;
  }
});

async function write(request: Request): Promise<Response> {
  if (new URL(request.url).searchParams.get('upload') === 'resume') return uploadResume(request);
  const b = await readJson<Body>(request);
  const action = String(b.action ?? '');
  if (PUBLIC_ACTIONS.includes(action)) return publicPost(b as ClientBody);
  const { userId, orgId, label, store } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);

  // ---- Member actions (an admin running a lead or delivery as SIXXAB uses the admin path) ----
  if (MEMBER_ACTIONS.includes(action) && !(admin && ADMIN_TOO.includes(action) && b.asMember !== true)) {
    const home = await findHome(store);
    if (!home) throw new HttpError(503, 'The CxO Network is not open for applications yet');
    if (action === 'apply') {
      const isNew = !(await loadNetwork(store, home)).members.some((m) => m.id === userId);
      const saved = await saveMember(store, home, userId, label.includes('@') ? label : '', b.profile ?? {}, b.ref);
      if (isNew) await alertNewApplication(saved, new URL(request.url).origin);
    } else if (action === 'reply_offer') await replyToOffer(store, home, userId, String(b.offerId ?? ''), Boolean(b.accept), String(b.note ?? ''));
    else if (action === 'venture_request') await requestVenture(store, home, userId, { businessName: b.businessName, summary: b.summary, acceptTerms: b.acceptTerms === true });
    else if (action === 'lead_reply') await replyToLead(store, home, userId, String(b.leadId ?? ''), Boolean(b.accept), String(b.note ?? ''));
    else if (action === 'lead_update') await updateLead(store, home, userId, String(b.leadId ?? ''), String(b.step ?? ''), String(b.findings ?? ''));
    else if (action === 'lead_submit') await submitMemberLead(store, home, userId, b.lead ?? {});
    else if (action === 'assessment_submit') await submitAssessment(store, home, b.assessment ?? {}, userId, userId);
    else if (action === 'milestone_delivered') await deliverMilestone(store, home, String(b.milestoneId ?? ''), String(b.note ?? ''), userId, userId);
    else if (action === 'plan_request') await requestPlan(store, home, userId, String(b.note ?? ''));
    else if (action === 'plan_agree') await agreePlan(store, home, String(b.planId ?? ''), userId);
    else if (action === 'appeal') await fileAppeal(store, home, userId, String(b.about ?? ''), String(b.note ?? ''));
    else if (action === 'school_enroll') await enrollSchool(store, home, userId, String(b.track ?? ''), Number(b.credits ?? 0));
    else if (action === 'set_tax_setaside') await setTaxSetAside(store, home, userId, Number(b.pct));
    else if (action === 'agent_list') await listAgent(store, home, userId, { name: b.name, summary: b.summary });
    else {
      await linkVenture(store, home, userId, orgId);
      return json({ ...(await memberPayload(store, home, userId, admin)), open_url: '/app?journey=start' });
    }
    return json(await memberPayload(store, home, userId, admin));
  }

  // ---- Admin actions: a person decides each one ----
  if (!admin) throw new HttpError(403, 'Admins only');
  const home = await claimHome(store, orgId, label);
  const s = (v: unknown) => String(v ?? '');
  switch (action) {
    case 'member_status':
      await setMemberStatus(store, home, s(b.memberId), {
        status: b.status === undefined ? undefined : (s(b.status) as MemberStatus),
        certification: b.certification === undefined ? undefined : (s(b.certification) as Certification),
        seniority: b.seniority === undefined ? undefined : (s(b.seniority) as Seniority),
        podId: b.podId === undefined ? undefined : b.podId,
      }, label);
      break;
    case 'pod':
      await savePod(store, home, b.pod ?? {}, label);
      break;
    case 'request':
      await createRequest(store, home, b.request ?? {}, label);
      break;
    case 'rematch':
      await proposeMatch(store, home, s(b.requestId));
      break;
    case 'match_decision':
      await decideMatch(store, home, s(b.matchId), { approve: Boolean(b.approve), team: Array.isArray(b.team) ? b.team : undefined }, label);
      break;
    case 'send_offers':
      await sendOffers(store, home, s(b.matchId), label);
      break;
    case 'request_status':
      await setRequestStatus(store, home, s(b.requestId), s(b.status) as RequestStatus, label);
      break;
    case 'rating':
      await rateMember(store, home, s(b.requestId), s(b.memberId), Number(b.score), s(b.note), label);
      break;
    case 'credit':
      await grantCredits(store, home, s(b.memberId), Number(b.amount), s(b.kind) as CreditKind, s(b.note), label);
      break;
    case 'payout_prepare':
      await prepareEngagementPayout(store, home, s(b.requestId), label, inr());
      break;
    case 'payout_decision':
      await decidePayout(store, home, s(b.batchId), Boolean(b.approve), label);
      break;
    case 'payout_paid':
      await markPayoutPaid(store, home, s(b.batchId), s(b.reference), label);
      break;
    case 'gate':
      await setGateLevel(store, home, s(b.key), Number(b.level) as AutonomyLevel, label);
      break;
    case 'venture_decision':
      await decideVenture(store, home, s(b.ventureId), s(b.choice) as 'approve' | 'decline' | 'pause', s(b.note), label);
      break;
    case 'lead_open':
      await openLead(store, home, b.lead ?? {}, label);
      break;
    case 'lead_assign':
      await assignLead(store, home, s(b.leadId), { memberId: b.memberId, lane: b.lane }, label);
      break;
    case 'lead_convert':
      await convertLead(store, home, s(b.leadId), { title: b.title, budgetUsd: b.budgetUsd, weeks: b.weeks }, label);
      break;
    case 'lead_close':
      await closeLead(store, home, s(b.leadId), s(b.reason), label);
      break;
    // ---- Growth engine: assessment, proposal, contract, milestones ----
    case 'assessment_submit':
      await submitAssessment(store, home, b.assessment ?? {}, label, null);
      break;
    case 'assessment_fee':
      await setAssessmentFee(store, home, s(b.assessmentId), s(b.status) as 'paid' | 'waived', s(b.reference), label);
      break;
    case 'proposal_build':
      await buildProposal(store, home, s(b.assessmentId), label, inr());
      break;
    case 'proposal_save':
      await saveProposal(store, home, s(b.proposalId), b.edit ?? {}, label);
      break;
    case 'proposal_send':
      return json(await adminPayload(store, home, null, null, { link: await sendProposal(store, home, s(b.proposalId), label) }));
    case 'proposal_countersign':
      await countersignProposal(store, home, s(b.proposalId), label);
      break;
    case 'proposal_withdraw':
      await withdrawProposal(store, home, s(b.proposalId), s(b.reason), label);
      break;
    case 'milestone_invoice':
      await invoiceMilestone(store, home, s(b.milestoneId), s(b.provider), label, billing(request));
      break;
    case 'milestone_check': {
      const paid = await checkMilestonePayment(store, home, s(b.milestoneId), label, billing(request));
      return json(await adminPayload(store, home, null, null, { checked: paid ? 'Paid in test mode' : 'Not paid yet' }));
    }
    case 'milestone_paid':
      await recordMilestonePayment(store, home, s(b.milestoneId), s(b.reference), label);
      break;
    case 'milestone_delivered':
      await deliverMilestone(store, home, s(b.milestoneId), s(b.note), label, null);
      break;
    case 'milestone_review':
      await reviewMilestone(store, home, s(b.milestoneId), { accept: b.accept, note: b.note, overrunPct: b.overrunPct }, label);
      break;
    case 'milestone_outcome':
      await recordOutcome(store, home, s(b.milestoneId), b.met === true, s(b.note), label);
      break;
    case 'milestone_payout':
      await prepareMilestonePayout(store, home, s(b.milestoneId), label, inr());
      break;
    case 'retainer_month':
      await startRetainerMonth(store, home, s(b.proposalId), label);
      break;
    // ---- Scores, plans, school and league ----
    case 'coach_run': {
      const r = await runCoach(store, home, label);
      return json(await adminPayload(store, home, null, null, { coached: `${r.drafted.length} plan${r.drafted.length === 1 ? '' : 's'} drafted` }));
    }
    case 'plan_status':
      await closePlan(store, home, s(b.planId), s(b.status) as 'done' | 'dropped', s(b.note), label);
      break;
    case 'appeal_decision':
      await decideAppeal(store, home, s(b.appealId), b.upheld === true, s(b.answer), label);
      break;
    case 'school_paid':
      await settleEnrollment(store, home, s(b.enrollmentId), s(b.status) === 'cancelled' ? 'cancelled' : 'paid', s(b.reference), label);
      break;
    case 'school_result':
      await recordExam(store, home, s(b.enrollmentId), b.pass === true, Number(b.score ?? 0), s(b.note), label);
      break;
    case 'school_cohort':
      await recordCohort(store, home, b.cohort ?? {}, label);
      break;
    case 'case_publish':
      await publishCase(store, home, b.caseStudy ?? {}, label);
      break;
    case 'teaching':
      await recordTeaching(store, home, s(b.memberId), s(b.title), label);
      break;
    case 'award_grant':
      await grantAward(store, home, s(b.podId), Array.isArray(b.splits) ? b.splits : undefined, label);
      break;
    case 'agent_listing_decision':
      await decideAgentListing(store, home, s(b.listingId), b.approve === true, label);
      break;
    case 'agent_use':
      await recordAgentUse(store, home, s(b.listingId), s(b.usedBy), s(b.note), label);
      break;
    default:
      throw new HttpError(400, 'Unknown action');
  }
  return json(await adminPayload(store, home, null));
}
