// Qualified appointments for the signed-in business (the CRM tab's Appointments section).
// GET /api/appointments → the funnel and its link, the board (new from Meta ads → qualified → booked → showed up → closed
//   revenue), this month's, last month's and all-time numbers, what needs the owner, and the Meta feedback loop's state.
// POST /api/appointments { action, ... }:
//   save { funnel } | change { change: off|on|new } | spend { month, amount } | home { on } (admins: SIXXAB's own funnel)
//   qualify { contactId, metaLeadId? } | log_booking { contactId, local, minutes? } | slots { apptId? } | move { apptId, slot }
//   cancel { apptId } | outcome { apptId, showed } | remind { apptId, kind } | won { contactId, value? } | meta_send
//   terms { contactId, kind: pif|plan, total, installments? } | paid { contactId, amount, paidOn?, note? }
//   client { contactId, model, manager?, monthly? } | churn { contactId, reason?, back? }
//   Ads: brief_save { brief } | brief_approve (the owner's yes to the ads brief; the Ads Agent works only from it)
//   decide_ad { id, decision: approved|rejected } (the owner's yes or no to one ad the studio made; nothing is posted)
//   oneclick { line, dailyBudget, goal? } (one press: saves the line's ready-made brief and approves it; nothing is spent)
// Nothing reaches a prospect unless the owner switched reminders or follow-up on, or presses Send on one email here.
// Payments are records of money the owner received elsewhere; nothing here moves money.
import {
  balanceFor, board, cancelAppt, churnClient, computeMetrics, dueNurture, ensureFunnel, funnelUrl, loadAppt, logBooking, logPayment, moveAppt, openSlots, prevMonth,
  qualifyByOwner, saveFunnel, saveSpend, setClient, setHome, setOutcome, setTerms, thisMonth, apptActions, REMINDER_LABEL, TRACK_LABEL, type ApptState, type ReminderKind,
} from '../../core/appointments.js';
import { adResults, adsAgentGoal, approveBrief, briefGaps, loadBrief, saveBrief, AD_GOALS, type AdGoal } from '../../core/adbrief.js';
import { oneClickBrief, oneClickSummary } from '../../core/oneclick.js';
import { newId, nowIso } from '../../core/store.js';
import { isAdmin } from '../../core/automation.js';
import { adLink, decideCreative, loadCreatives, markAdminStudio } from '../../core/creatives.js';
import { loadMarketing } from '../../core/marketing.js';
import { linkedNetworks, loadPublishLink, publishSetup, type PublishEnv } from '../../core/publishing.js';
import { loadCrm, setDealStage, updateContactFields, type CrmState } from '../../core/crm.js';
import { loadLeads } from '../../core/leads.js';
import { metaStatus } from '../../core/meta-capi.js';
import { isHealthcare, loadBusinessProfile } from '../../core/profile.js';
import type { Store } from '../../core/store.js';
import { mailEnabled } from '../mail.js';
import { handle, HttpError, json, readJson, requireUser } from '../context.js';
import { feedMeta, sendApptMail } from '../appointments-send.js';

const KINDS: ReminderKind[] = ['confirm', 'day-before', 'final', 'rebook'];

/** The ads flow on the CRM tab: the customer's brief, the Ads Agent's task, the ads the studio made, where they post and what each brought in. */
async function adsView(store: Store, orgId: string, label: string, currency: 'USD' | 'INR', state: ApptState, crm: CrmState, profile: Awaited<ReturnType<typeof loadBusinessProfile>>) {
  const profileName = profile?.name?.trim() || '';
  const marketing = await loadMarketing(store, orgId, profile);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  const planId = marketing.subscription?.status === 'active' ? marketing.subscription.planId : null;
  let creatives = await loadCreatives(store, orgId, planId, admin);
  if (admin && !creatives.adminWorkspace) {
    await markAdminStudio(store, orgId, creatives, label);
    creatives = await loadCreatives(store, orgId, planId, admin);
  }
  const brief = await loadBrief(store, orgId, marketing.answers, currency);
  const setup = publishSetup(process.env as PublishEnv);
  const linked = linkedNetworks(await loadPublishLink(store, orgId), setup);
  const funnelOn = Boolean(state.funnel?.on);
  const link = state.funnel ? funnelUrl(state.funnel) : '';
  return {
    brief, gaps: briefGaps(brief),
    goal: brief.status === 'approved' ? adsAgentGoal({ business: profileName, brief, allowance: creatives.allowance, funnelOn }) : '',
    allowance: creatives.allowance,
    creatives: creatives.creatives.slice(0, 24),
    // Whether a studio run can reach this app (true or false only, never the key).
    studioConnected: (process.env.STUDIO_KEY?.trim().length ?? 0) >= 32,
    publish: { connected: setup.connected, provider: setup.provider, instagram: linked.includes('instagram'), facebook: linked.includes('facebook') },
    funnelOn,
    // Instagram captions can't hold a link, so the bio carries one; paid ads use each ad's own tracked link.
    bioLink: link ? `${link}?s=instagram&c=bio` : '',
    links: link ? Object.fromEntries(creatives.creatives.filter((c) => c.status === 'approved').map((c) => [c.id, adLink(link, c.id, 'instagram')])) : {},
    results: adResults(state, crm.contacts, creatives.creatives),
  };
}

async function view(store: Store, orgId: string, label: string, origin: string, now = new Date()) {
  const profile = await loadBusinessProfile(store, orgId);
  const currency = profile?.currency === 'INR' ? 'INR' : 'USD';
  let [state, crm, leads] = await Promise.all([loadAppt(store, orgId), loadCrm(store, orgId), loadLeads(store, orgId)]);
  if (!state.funnel) {
    await ensureFunnel(store, orgId, origin, label, currency, state);
    state = await loadAppt(store, orgId);
  }
  const metaIds = new Set(leads.leads.filter((l) => l.source === 'meta' || l.paid).map((l) => l.contactId));
  const cards = board(state, crm, metaIds);
  const month = thisMonth(now);
  const env = process.env;
  const healthcare = isHealthcare(profile);
  return {
    funnel: state.funnel, url: state.funnel ? funnelUrl(state.funnel) : '', business: profile?.name?.trim() || '',
    board: cards, actions: apptActions(state, cards, now),
    metrics: { month: computeMetrics(state, crm, month, now), prev: computeMetrics(state, crm, prevMonth(month), now), all: computeMetrics(state, crm, 'all', now) },
    spend: state.spend, home: state.home, admin: isAdmin(label, env.ADMIN_EMAILS), healthcare,
    meta: { ...metaStatus(env), sends: state.home && !healthcare, recent: state.signals.slice(-12).reverse() },
    mail: { enabled: mailEnabled(env), sender: Boolean(env.MAIL_FROM?.trim()) },
    // Follow-up: who gets the next emails, and the latest sent.
    followUp: {
      due: dueNurture(state, crm, now).slice(0, 50).map((d) => ({ contactId: d.contact.id, name: d.contact.name, track: d.track, label: TRACK_LABEL[d.track], step: d.step + 1 })),
      recent: state.nurture.slice(-15).reverse().map((n) => ({ ...n, name: crm.contacts.find((c) => c.id === n.contactId)?.name ?? '', label: TRACK_LABEL[n.track] })),
      optedOut: state.optedOut.length,
    },
    // Money and delivery for each won deal from the funnel.
    ads: await adsView(store, orgId, label, currency, state, crm, profile),
    clients: cards.filter((c) => c.stage === 'won').map((c) => ({ contactId: c.contactId, name: c.name, company: c.company, value: c.value, balance: balanceFor(state, c.contactId), client: state.clients[c.contactId] ?? null })),
  };
}

interface Body {
  action?: string; funnel?: Record<string, unknown>; change?: string; month?: string; amount?: unknown; on?: boolean;
  contactId?: string; metaLeadId?: string; local?: string; minutes?: unknown; apptId?: string; slot?: string; showed?: boolean; kind?: string; value?: unknown;
  total?: unknown; installments?: unknown; paidOn?: string; note?: string; model?: string; manager?: string; monthly?: unknown; reason?: string; back?: boolean;
  brief?: Record<string, unknown>; id?: string; decision?: string; line?: string; dailyBudget?: unknown; goal?: string;
}

const findAppt = (state: ApptState, id: unknown) => {
  const a = state.appts.find((x) => x.id === String(id ?? ''));
  if (!a) throw new HttpError(404, 'That call was not found');
  return a;
};
const findContact = (crm: CrmState, id: unknown) => {
  const c = crm.contacts.find((x) => x.id === String(id ?? ''));
  if (!c) throw new HttpError(404, 'Contact not found');
  return c;
};

export const GET = handle(async (request) => {
  const { orgId, label, store } = await requireUser(request);
  return json(await view(store, orgId, label, new URL(request.url).origin));
});

export const POST = handle(async (request) => {
  const { orgId, label, store } = await requireUser(request);
  const origin = new URL(request.url).origin;
  const b = await readJson<Body>(request);
  const now = new Date();
  const done = async (extra: Record<string, unknown> = {}) => json({ ...(await view(store, orgId, label, origin, now)), ...extra });
  try {
    switch (b.action) {
      case 'save': await saveFunnel(store, orgId, b.funnel ?? {}, origin, label); return done();
      case 'brief_save':
      case 'brief_approve': {
        const profile = await loadBusinessProfile(store, orgId);
        const marketing = await loadMarketing(store, orgId, profile);
        const currency = profile?.currency === 'INR' ? 'INR' : 'USD';
        let brief = await loadBrief(store, orgId, marketing.answers, currency);
        if (b.action === 'brief_save' || b.brief) brief = await saveBrief(store, orgId, b.brief ?? {}, brief, label);
        if (b.action === 'brief_approve') await approveBrief(store, orgId, brief, label);
        return done();
      }
      case 'oneclick': {
        // One press on One-click ads: the line's ready-made brief with the owner's budget and goal, saved and approved.
        // The button says it approves the brief. The Ads Agent then writes into the studio queue; nothing is spent.
        const profile = await loadBusinessProfile(store, orgId);
        const marketing = await loadMarketing(store, orgId, profile);
        const currency = profile?.currency === 'INR' ? 'INR' : 'USD';
        const goal = AD_GOALS.some(([g]) => g === b.goal) ? b.goal as AdGoal : undefined;
        let input: Record<string, unknown>;
        try { input = oneClickBrief(String(b.line ?? ''), Number(b.dailyBudget), goal, currency); } catch (e) { throw new HttpError(400, e instanceof Error ? e.message : 'Pick a business line'); }
        const current = await loadBrief(store, orgId, marketing.answers, currency);
        const saved = await saveBrief(store, orgId, input, current, label);
        await approveBrief(store, orgId, saved, label);
        await store.audit({ id: newId(), orgId, at: nowIso(), actor: label, action: 'oneclick.planned', taskId: null, detail: { line: b.line, dailyBudget: saved.dailyBudget, currency, summary: oneClickSummary(String(b.line), saved.dailyBudget, currency) } });
        return done();
      }
      case 'decide_ad':
        // The signed-in owner pressed Approve or Reject on this one ad. Approving only marks it ready to post.
        await decideCreative(store, orgId, String(b.id ?? ''), b.decision, b.note, label);
        return done();
      case 'change': {
        if (!['off', 'on', 'new'].includes(String(b.change))) throw new HttpError(400, 'change must be off, on or new');
        await saveFunnel(store, orgId, { change: b.change }, origin, label);
        return done();
      }
      case 'spend': await saveSpend(store, orgId, String(b.month ?? ''), b.amount, label); return done();
      case 'home': {
        if (!isAdmin(label, process.env.ADMIN_EMAILS)) throw new HttpError(403, 'Only SIXXAB admins can choose which funnel answers sixxab.ai\'s Book a call');
        const s = store as Store & { firstOrgWithAction?: (a: string) => Promise<string | null> };
        const first = b.on && s.firstOrgWithAction ? await s.firstOrgWithAction('appt.home') : null;
        if (first && first !== orgId && (await loadAppt(store, first)).home) throw new HttpError(409, 'Another workspace already answers sixxab.ai\'s Book a call');
        await setHome(store, orgId, b.on === true, label);
        return done();
      }
      case 'qualify': {
        const crm = await loadCrm(store, orgId);
        await qualifyByOwner(store, orgId, findContact(crm, b.contactId), String(b.metaLeadId ?? ''), label);
        await feedMeta(store, orgId);
        return done();
      }
      case 'log_booking': {
        const [state, crm] = await Promise.all([loadAppt(store, orgId), loadCrm(store, orgId)]);
        findContact(crm, b.contactId);
        await logBooking(store, orgId, state, String(b.contactId), String(b.local ?? ''), b.minutes, label);
        await feedMeta(store, orgId);
        return done();
      }
      case 'slots': {
        const state = await loadAppt(store, orgId);
        if (!state.funnel) throw new HttpError(400, 'The funnel is not set up yet');
        return json({ slots: openSlots(state.funnel.booking, state.appts, now, 60, b.apptId ? String(b.apptId) : undefined), tz: state.funnel.booking.tz });
      }
      case 'move': {
        const state = await loadAppt(store, orgId);
        await moveAppt(store, orgId, state, findAppt(state, b.apptId), String(b.slot ?? ''), now, label);
        return done();
      }
      case 'cancel': {
        const state = await loadAppt(store, orgId);
        await cancelAppt(store, orgId, findAppt(state, b.apptId), 'cancelled by the owner', label);
        return done();
      }
      case 'outcome': {
        const state = await loadAppt(store, orgId);
        await setOutcome(store, orgId, findAppt(state, b.apptId), b.showed === true, label, now.getTime());
        return done();
      }
      case 'remind': {
        const kind = KINDS.find((k) => k === b.kind);
        if (!kind) throw new HttpError(400, `kind must be one of: ${KINDS.join(', ')}`);
        const [state, crm, profile] = await Promise.all([loadAppt(store, orgId), loadCrm(store, orgId), loadBusinessProfile(store, orgId)]);
        const a = findAppt(state, b.apptId);
        if (!state.funnel?.replyTo) throw new HttpError(400, 'Add the email address where prospects\' replies should go first (Funnel settings)');
        const r = await sendApptMail(store, orgId, state, findContact(crm, a.contactId), a, kind, { business: profile?.name?.trim() || 'our team', by: label });
        return done({ sent: r.sent, detail: r.sent ? `${REMINDER_LABEL[kind]} sent` : r.detail });
      }
      case 'won': {
        const crm = await loadCrm(store, orgId);
        const c = findContact(crm, b.contactId);
        if (b.value !== undefined && b.value !== '') {
          const v = Number(String(b.value).replace(/[,$₹\s]/g, ''));
          if (!Number.isFinite(v) || v < 0 || v > 100_000_000) throw new HttpError(400, 'The deal value must be zero or more');
          await updateContactFields(store, orgId, c, { value: Math.round(v) }, label, `Deal value for ${c.name} set to ${Math.round(v)}`);
        }
        if (c.stage !== 'won') await setDealStage(store, orgId, c.id, 'won', label);
        await feedMeta(store, orgId);
        return done();
      }
      case 'terms': {
        const crm = await loadCrm(store, orgId);
        await setTerms(store, orgId, findContact(crm, b.contactId), { kind: b.kind, total: b.total, installments: b.installments }, label);
        return done();
      }
      case 'paid': {
        const crm = await loadCrm(store, orgId);
        await logPayment(store, orgId, findContact(crm, b.contactId), { amount: b.amount, paidOn: b.paidOn, note: b.note }, label, now.getTime());
        return done();
      }
      case 'client': {
        const crm = await loadCrm(store, orgId);
        await setClient(store, orgId, findContact(crm, b.contactId), { model: b.model, manager: b.manager, monthly: b.monthly }, label);
        return done();
      }
      case 'churn': {
        const [state, crm] = await Promise.all([loadAppt(store, orgId), loadCrm(store, orgId)]);
        await churnClient(store, orgId, state, findContact(crm, b.contactId), b.reason, b.back === true, label);
        return done();
      }
      case 'meta_send': {
        const r = await feedMeta(store, orgId, { limit: 200 });
        return done({ sent: Boolean(r && r.sent), detail: r?.detail ?? 'The Meta feedback loop is not switched on for this workspace' });
      }
      default: throw new HttpError(400, 'Unknown action');
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, e instanceof Error ? e.message : 'Could not update appointments');
  }
});
