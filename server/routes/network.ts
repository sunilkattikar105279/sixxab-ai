// SIXXAB CxO Network (cxo.sixxab.com). Every record lives in one operator org, the "network home": the org that
// recorded network.home first (an admin's org, claimed the first time an admin opens the network), or NETWORK_ORG_ID.
//
// GET  /api/network                → the signed-in person's own member record, offers, Credits and earnings, plus the
//                                    vocabulary for the application form. Admins get { admin: true }.
// GET  /api/network?view=admin     → admins only: the whole network (members, pods, requests, matches, offers, ratings,
//                                    Credits, payouts, gates and metrics). &deal=<CRM contact id> adds a staffing-request
//                                    draft prefilled from that deal ("Staff this deal" in the CRM).
// POST /api/network { action: 'apply', profile }                  → apply, or edit your own profile (status stays as set)
// POST /api/network { action: 'reply_offer', offerId, accept, note } → accept or decline your own offer
// Admin only (a person; each click is that gate's approval):
//   member_status { memberId, status?, certification?, seniority?, podId? } · pod { pod } · request { request } (the
//   matcher proposes a team at once) · rematch { requestId } · match_decision { matchId, approve, team? } ·
//   send_offers { matchId } (offers show in the member app; nothing is emailed) · request_status { requestId, status } ·
//   rating { requestId, memberId, score, note } · credit { memberId, amount, kind, note } ·
//   payout_prepare { requestId } · payout_decision { batchId, approve } · payout_paid { batchId, reference } (after paying
//   outside SIXXAB) · gate { key, level }.
import { isAdmin } from '../../core/automation.js';
import { loadCrm } from '../../core/crm.js';
import {
  NetworkError, CERTIFICATIONS, CREDIT_KINDS, MATCH_WEIGHTS, MONTHLY_CREDIT_CAP, NETWORK_INDUSTRIES, NETWORK_SKILLS, POOL_SHARES, ROLES, ROLE_LABEL, SENIORITIES, SENIORITY_LABEL, TAKE_RATES,
  createRequest, decideMatch, decidePayout, grantCredits, loadNetwork, markPayoutPaid, memberView, preparePayout, proposeMatch, rateMember, replyToOffer,
  saveMember, savePod, sendOffers, setGateLevel, setMemberStatus, setRequestStatus,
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

const vocab = {
  skills: NETWORK_SKILLS, industries: NETWORK_INDUSTRIES, seniorities: SENIORITIES.map((id) => ({ id, label: SENIORITY_LABEL[id] })),
  roles: ROLES.map((id) => ({ id, label: ROLE_LABEL[id] })), certifications: CERTIFICATIONS, creditKinds: CREDIT_KINDS,
  takeRates: TAKE_RATES, poolShares: POOL_SHARES, weights: MATCH_WEIGHTS, monthlyCreditCap: MONTHLY_CREDIT_CAP,
};

async function memberPayload(store: SupabaseStore, home: string | null, userId: string, admin: boolean) {
  if (!home) return { open: false, admin, vocab, me: null };
  return { open: true, admin, vocab, me: memberView(await loadNetwork(store, home), userId) };
}

/** A staffing-request draft from a CRM deal: client, title and a brief from what the deal already says. */
async function dealDraft(store: SupabaseStore, home: string, dealId: string): Promise<RequestInput | null> {
  const crm = await loadCrm(store, home);
  const c = crm.contacts.find((x) => x.id === dealId);
  if (!c) return null;
  const client = c.company || c.name;
  const brief = [c.offer, c.painPoints, c.nextStep].map((s) => String(s ?? '').trim()).filter(Boolean).join('\n\n').slice(0, 2000);
  const industry = NETWORK_INDUSTRIES.find((i) => String(c.niche ?? '').toLowerCase().includes(i.replace('-', ' '))) ?? '';
  return { title: `AI project for ${client}`.slice(0, 120), client, dealId: c.id, brief, industry, budgetUsd: Number(c.value) || 0, source: 'sixxab' };
}

async function adminPayload(store: SupabaseStore, home: string, deal: string | null) {
  const network = await loadNetwork(store, home);
  const draft = deal ? await dealDraft(store, home, deal).catch(() => null) : null;
  return { open: true, admin: true, vocab, network, draft, inrPerUsd: journeyOptions().inrPerUsd ?? 85 };
}

export const GET = handle(async (request) => {
  const { userId, orgId, label, store } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  const url = new URL(request.url);
  if (url.searchParams.get('view') === 'admin') {
    if (!admin) throw new HttpError(403, 'Admins only');
    const home = await claimHome(store, orgId, label);
    return json(await adminPayload(store, home, url.searchParams.get('deal')));
  }
  return json(await memberPayload(store, await findHome(store), userId, admin));
});

interface Body {
  action?: string; profile?: Record<string, unknown>; offerId?: string; accept?: boolean; note?: string;
  memberId?: string; status?: string; certification?: string; seniority?: string; podId?: string | null;
  pod?: { id?: string; name?: string; ownerId?: string; memberIds?: string[] }; request?: RequestInput; requestId?: string;
  matchId?: string; approve?: boolean; team?: { memberId: string; role: Role; hoursPerWeek?: number }[];
  score?: number; amount?: number; kind?: string; batchId?: string; reference?: string; key?: string; level?: number;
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
  if (action === 'apply' || action === 'reply_offer') {
    const home = await findHome(store);
    if (!home) throw new HttpError(503, 'The CxO Network is not open for applications yet');
    if (action === 'apply') await saveMember(store, home, userId, label.includes('@') ? label : '', b.profile ?? {});
    else await replyToOffer(store, home, userId, String(b.offerId ?? ''), Boolean(b.accept), String(b.note ?? ''));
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
    default:
      throw new HttpError(400, 'Unknown action');
  }
  return json(await adminPayload(store, home, null));
}
