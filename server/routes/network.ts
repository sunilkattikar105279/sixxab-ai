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
  setMemberStatus, setRequestStatus, type ProtectedClient,
  type Certification, type CreditKind, type MemberStatus, type RequestInput, type RequestStatus, type Role, type Seniority,
} from '../../core/network.js';
import { newId, nowIso } from '../../core/store.js';
import type { SupabaseStore } from '../../core/supabase-store.js';
import type { AutonomyLevel } from '../../core/types.js';
import { handle, HttpError, journeyOptions, json, readJson, requireUser } from '../context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let cachedHome: string | null = null;

/** The network's home org, if it has one yet. */
async function findHome(store: SupabaseStore): Promise<string | null> {
  const fixed = process.env.NETWORK_ORG_ID?.trim();
  if (fixed && UUID.test(fixed)) return fixed;
  if (cachedHome) return cachedHome;
  cachedHome = await store.firstOrgWithAction('network.home');
  return cachedHome;
}

/** An admin opening the network for the first time makes their own org its home. */
async function claimHome(store: SupabaseStore, orgId: string, by: string): Promise<string> {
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
};

async function memberPayload(store: SupabaseStore, home: string | null, userId: string, admin: boolean) {
  if (!home) return { open: false, admin, vocab, me: null, leads: null };
  const { net, desk } = await loadNetworkAndDesk(store, home);
  const me = memberView(net, userId);
  return { open: true, admin, vocab, me, leads: me.member ? memberLeads(net, desk, userId) : null };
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

async function adminPayload(store: SupabaseStore, home: string, deal: string | null, leadDeal: string | null = null) {
  const { net: network, desk } = await loadNetworkAndDesk(store, home);
  const crm = await loadCrm(store, home).catch(() => null);
  const draft = deal ? dealDraft(crm, deal) : null;
  return { open: true, admin: true, vocab, network, draft, desk: adminDesk(network, desk, crm, Date.now(), leadDeal), inrPerUsd: journeyOptions().inrPerUsd ?? 85 };
}

export const GET = handle(async (request) => {
  const { userId, orgId, label, store } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  const url = new URL(request.url);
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
}

export const POST = handle(async (request) => {
  try {
    return await write(request);
  } catch (e) {
    if (e instanceof NetworkError) throw new HttpError(400, e.message);
    throw e;
  }
});

async function write(request: Request): Promise<Response> {
  const { userId, orgId, label, store } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  const b = await readJson<Body>(request);
  const action = String(b.action ?? '');

  // ---- Member actions ----
  if (['apply', 'reply_offer', 'venture_request', 'venture_open', 'lead_reply', 'lead_update', 'lead_submit'].includes(action)) {
    const home = await findHome(store);
    if (!home) throw new HttpError(503, 'The CxO Network is not open for applications yet');
    if (action === 'apply') await saveMember(store, home, userId, label.includes('@') ? label : '', b.profile ?? {}, b.ref);
    else if (action === 'reply_offer') await replyToOffer(store, home, userId, String(b.offerId ?? ''), Boolean(b.accept), String(b.note ?? ''));
    else if (action === 'venture_request') await requestVenture(store, home, userId, { businessName: b.businessName, summary: b.summary, acceptTerms: b.acceptTerms === true });
    else if (action === 'lead_reply') await replyToLead(store, home, userId, String(b.leadId ?? ''), Boolean(b.accept), String(b.note ?? ''));
    else if (action === 'lead_update') await updateLead(store, home, userId, String(b.leadId ?? ''), String(b.step ?? ''), String(b.findings ?? ''));
    else if (action === 'lead_submit') await submitMemberLead(store, home, userId, b.lead ?? {});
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
      await preparePayout(store, home, s(b.requestId), label, journeyOptions().inrPerUsd ?? 85);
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
    default:
      throw new HttpError(400, 'Unknown action');
  }
  return json(await adminPayload(store, home, null));
}
