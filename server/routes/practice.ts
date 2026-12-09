// SIXXAB Fractional CxO Practice and Academy (cxo.sixxab.com), on top of the CxO Network. Records live in the network
// home org as audit events, like the rest of the network.
//
// GET  /api/practice             → the signed-in member's practice (plan, clients, goal math, notes, drafts) and Academy
//                                  (phases, modules, progress), plus the vocabulary. { aiReady } says whether the agent
//                                  and coach can answer (ANTHROPIC_API_KEY set).
// GET  /api/practice?view=admin  → admins only (the Head of Coaching): needs with ranked CxOs, practices, the coaching
//                                  queue, member progress, lesson videos, CRM deals and consulting leads to turn into needs.
// POST /api/practice { action, ... }
//   Member: profile_save { profile } · client_bring { need } (CRM referral, non-solicit checked) · client_note { clientKey, notes }
//     · draft_save { clientKey, kind, title, text } · lesson_done { lessonId } · quiz { moduleId, answers } · assignment
//     { moduleId, text } · agent_chat { clientKey, turns } · agent_draft { clientKey, kind } · coach_chat { moduleId, turns }
//   Admin (each press is a person's decision): need_add { need } · need_status { needId, status } · need_offer { needId,
//     memberId } (opens the network request and sends the offer in the member app; nothing is emailed) · badge { memberId,
//     role, grant } · review { memberId, moduleId, approve, note } · video { lessonId, url } · settings { headOfCoaching, aiDailyCap }
import { isAdmin } from '../../core/automation.js';
import { loadCrm } from '../../core/crm.js';
import { leadDraftFromDeal, loadNetworkAndDesk } from '../../core/consulting.js';
import { NetworkError, loadNetwork, type NetworkState } from '../../core/network.js';
import {
  PRACTICE_VOCAB, addNeed, adminPractice, bringClient, loadPractice, memberClientKeys, memberPractice, offerNeed, practiceClients, saveClientNote,
  saveDraft, savePracticeProfile, saveSettings, setBadge, setNeedStatus, type PracticeState,
} from '../../core/practice.js';
import {
  ACADEMY_VOCAB, adminAcademy, completeLesson, loadAcademy, memberAcademy, previewAcademy, reviewAssignment, setVideo, submitAssignment, takeQuiz,
} from '../../core/academy.js';
import { DRAFT_KINDS, agentChat, agentDraft, coachChat, usedToday } from '../../core/practice-ai.js';
import { AnthropicClient, modelsFromEnv } from '../../core/model.js';
import type { SupabaseStore } from '../../core/supabase-store.js';
import { handle, HttpError, json, readJson, requireUser } from '../context.js';
import { claimHome, findHome } from './network.js';

const vocab = { ...PRACTICE_VOCAB, academy: ACADEMY_VOCAB, draftKinds: Object.entries(DRAFT_KINDS).map(([id, k]) => ({ id, label: k.label })) };
const aiReady = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());
const model = () => {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) throw new HttpError(503, 'The AI agent and coach are not set up yet');
  return new AnthropicClient({ apiKey: key, models: modelsFromEnv(process.env) });
};

async function memberPayload(store: SupabaseStore, home: string | null, userId: string, admin: boolean) {
  if (!home) return { open: false, admin, vocab, aiReady: aiReady(), member: null, practice: null, academy: null };
  const [net, practice, academy] = await Promise.all([loadNetwork(store, home), loadPractice(store, home), loadAcademy(store, home)]);
  const m = net.members.find((x) => x.id === userId) ?? null;
  return {
    open: true, admin, vocab, aiReady: aiReady(),
    member: m ? { id: m.id, name: m.name, status: m.status, certification: m.certification } : null,
    practice: m ? memberPractice(practice, net, userId) : null,
    academy: m && m.status !== 'declined' ? memberAcademy(academy, userId) : admin ? previewAcademy(academy, userId) : null,
    aiUsedToday: m ? await usedToday(store, home, userId) : 0, aiDailyCap: practice.settings.aiDailyCap,
  };
}

async function adminPayload(store: SupabaseStore, home: string) {
  const [{ net, desk }, practice, academy, crm] = await Promise.all([loadNetworkAndDesk(store, home), loadPractice(store, home), loadAcademy(store, home), loadCrm(store, home).catch(() => null)]);
  const used = new Set(practice.needs.filter((n) => n.status !== 'closed' && n.dealId).map((n) => n.dealId as string));
  const crmQueue = (crm?.contacts ?? [])
    .filter((c) => ['lead', 'contacted', 'qualified', 'proposal'].includes(c.stage) && !used.has(c.id))
    .sort((a, b) => (b.value || 0) - (a.value || 0)).slice(0, 30)
    .map((c) => { const d = leadDraftFromDeal(c); return { dealId: c.id, client: d.client, stage: c.stage, valueUsd: c.value || 0, industry: d.industry, region: d.region, brief: d.summary }; });
  const leads = desk.leads.filter((l) => !['converted', 'closed'].includes(l.status) && !(l.dealId && used.has(l.dealId)))
    .slice(-30).reverse().map((l) => ({ leadId: l.id, dealId: l.dealId, client: l.client, budgetUsd: l.budgetUsd, industry: l.industry, region: l.region, brief: l.summary, status: l.status }));
  return {
    admin: true, vocab, aiReady: aiReady(),
    practice: adminPractice(practice, net), academy: adminAcademy(academy, net.members), crmQueue, leads,
    members: net.members.filter((m) => m.status === 'active').map((m) => ({ id: m.id, name: m.name, certification: m.certification, badges: practice.badges[m.id] ?? [] })),
  };
}

export const GET = handle(async (request) => {
  const { userId, orgId, label, store } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  if (new URL(request.url).searchParams.get('view') === 'admin') {
    if (!admin) throw new HttpError(403, 'Admins only');
    return json(await adminPayload(store, await claimHome(store, orgId, label)));
  }
  return json(await memberPayload(store, await findHome(store), userId, admin));
});

interface Body {
  action?: string; profile?: Record<string, unknown>; need?: Record<string, unknown>; clientKey?: string; notes?: string; kind?: string; title?: string;
  text?: string; lessonId?: string; moduleId?: string; answers?: unknown; turns?: unknown; needId?: string; status?: string; memberId?: string; role?: string;
  grant?: boolean; approve?: boolean; note?: string; url?: string; headOfCoaching?: string; aiDailyCap?: number;
}

const MEMBER = ['profile_save', 'client_bring', 'client_note', 'draft_save', 'lesson_done', 'quiz', 'assignment', 'agent_chat', 'agent_draft', 'coach_chat'];
const ADMIN = ['need_add', 'need_status', 'need_offer', 'badge', 'review', 'video', 'settings'];

function clientTitle(practice: PracticeState, net: NetworkState, memberId: string, clientKey: string): string {
  if (!memberClientKeys(practice, net, memberId).includes(clientKey)) throw new NetworkError('That client is not on your practice');
  return clientKey === 'practice' ? 'my practice' : practiceClients(practice, net, memberId).find((c) => c.needId === clientKey)?.title ?? 'client';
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
  const b = await readJson<Body>(request, 32_000);
  const action = String(b.action ?? '');
  const { userId, orgId, label, store } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);

  if (MEMBER.includes(action)) {
    const home = await findHome(store);
    if (!home) throw new HttpError(503, 'The CxO Network is not open yet');
    if (action === 'profile_save') await savePracticeProfile(store, home, userId, b.profile ?? {});
    else if (action === 'client_bring') await bringClient(store, home, userId, b.need ?? {});
    else if (action === 'client_note') await saveClientNote(store, home, userId, String(b.clientKey ?? ''), b.notes);
    else if (action === 'lesson_done') await completeLesson(store, home, userId, String(b.lessonId ?? ''));
    else if (action === 'quiz') {
      const r = await takeQuiz(store, home, userId, String(b.moduleId ?? ''), b.answers);
      return json({ ...(await memberPayload(store, home, userId, admin)), quiz: r });
    } else if (action === 'assignment') await submitAssignment(store, home, userId, String(b.moduleId ?? ''), b.text);
    else {
      const [net, practice] = await Promise.all([loadNetwork(store, home), loadPractice(store, home)]);
      const me = net.members.find((m) => m.id === userId);
      if (!me || me.status === 'declined') throw new NetworkError('Apply to the CxO Network first');
      if (action === 'draft_save') {
        const key = String(b.clientKey ?? '');
        clientTitle(practice, net, userId, key);
        const draft = await saveDraft(store, home, userId, key, String(b.kind ?? 'note'), String(b.title ?? 'Draft'), String(b.text ?? ''));
        return json({ draft });
      }
      if (action === 'coach_chat') return json({ answer: await coachChat(model(), store, home, userId, practice, String(b.moduleId ?? ''), b.turns) });
      const key = String(b.clientKey ?? 'practice');
      const title = clientTitle(practice, net, userId, key);
      if (action === 'agent_chat') return json({ answer: await agentChat(model(), store, home, userId, practice, key, title, b.turns) });
      const out = await agentDraft(model(), store, home, userId, practice, key, title, String(b.kind ?? ''));
      const draft = await saveDraft(store, home, userId, key, String(b.kind), out.title, out.text);
      return json({ draft });
    }
    return json(await memberPayload(store, home, userId, admin));
  }

  if (!ADMIN.includes(action)) throw new HttpError(400, 'Unknown action');
  if (!admin) throw new HttpError(403, 'Admins only');
  const home = await claimHome(store, orgId, label);
  if (action === 'need_add') await addNeed(store, home, b.need ?? {}, label);
  else if (action === 'need_status') await setNeedStatus(store, home, String(b.needId ?? ''), b.status === 'open' ? 'open' : 'closed', label);
  else if (action === 'need_offer') await offerNeed(store, home, String(b.needId ?? ''), String(b.memberId ?? ''), label);
  else if (action === 'badge') await setBadge(store, home, String(b.memberId ?? ''), String(b.role ?? ''), b.grant !== false, label);
  else if (action === 'review') await reviewAssignment(store, home, String(b.memberId ?? ''), String(b.moduleId ?? ''), b.approve === true, b.note, label);
  else if (action === 'video') await setVideo(store, home, String(b.lessonId ?? ''), b.url, label);
  else if (action === 'settings') await saveSettings(store, home, { headOfCoaching: b.headOfCoaching, aiDailyCap: b.aiDailyCap }, label);
  return json(await adminPayload(store, home));
}
