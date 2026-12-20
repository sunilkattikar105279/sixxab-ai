// CRM for the signed-in business. GET /api/crm?line=&show=&page=&cards=&q= → one page of it (crmPage in core/crm-view.ts):
//   totals and counts over every contact, the board's first cards per stage, one page of the Contacts list, and the
//   contacts the next actions point at. Never every contact: thousands of leads would pass the hosted answer limit.
// GET /api/crm?contact=<id> → that one contact in full, with its history and its next actions (the customer page).
// POST answers with what the action did, not the CRM; the tab loads its page again after each one.
// POST /api/crm { action: 'research_match', json } → each report's match and the customers it can go on (import preview).
// POST /api/crm { action: contact | stage | touch | note | qualify | remove | import | import_research | icp_* | prospects_decide | sequence_sent | sync_*, ... }
// POST /api/crm { action: 'oneclick_outbound', line, count } | { action: 'oneclick_inbound', count } (admins) → drafts saved, nothing sent.
// GET /api/crm?oneclick=1 (admins) → new leads per line and the enquiries waiting for a first reply.
// POST /api/crm { action: 'inbound', enquiry: { channel, name, email, phone, message, when } } → the owner logs a call, WhatsApp,
//   email or walk-in enquiry; it lands as a lead the same way the attendant's webhook (/api/inbound) and the lead form do.
import { compareContacts, importApolloPeople, importContacts, loadCrm, recordEmail, recordNote, recordQualify, recordRemoved, recordStage, recordTouch, saveContact, type ContactInput, type DealStage, type FindContact } from '../../core/crm.js';
import { apolloEnrich, apolloSearch, type ApolloFilters, type ApolloPerson } from '../../core/apollo.js';
import { isAdmin } from '../../core/automation.js';
import { syncAgencySales } from '../../core/marketing.js';
import { isHealthcare, loadBusinessProfile } from '../../core/profile.js';
import { captureInbound, checkInbound, loadLeads, type InboundInput } from '../../core/leads.js';
import { decideProspects, dismissSync, markStepSent, removeIcp, saveIcp, saveIcpNotes } from '../../core/leadgen.js';
import { markCustomerSent, markOnboardingStep, setAutofind, setAutopilot, skipAction } from '../../core/salesflow.js';
import { editProposal, markProposalSent, useResearchField } from '../../core/research.js';
import { advanceResearched, importResearch } from '../../core/research-import.js';
import type { NextAction } from '../../core/salesflow-state.js';
import { newId, nowIso, type Store } from '../../core/store.js';
import { contactPage, crmPageWithin, parseCrmQuery, researchMatches, toCard } from '../../core/crm-view.js';
import { ensureSummary, findInTable, keysFromTable, rowContact, tableContact, tablePage, unpackLite, upToDate } from '../../core/crm-table.js';
import { handle, HttpError, json, readJson, requireUser } from '../context.js';
import { outreachCounts, runOutreach } from '../../core/oneclick-outreach-run.js';
import { ventureGuard } from './network.js';
import { feedMeta } from '../appointments-send.js';
import type { SupabaseStore } from '../../core/supabase-store.js';

/** A partner's own workspace can't add a client its owner met through SIXXAB (the CxO Network non-solicit rule). */
async function checkNonSolicit(store: SupabaseStore, orgId: string, contact: ContactInput | undefined): Promise<void> {
  const guard = await ventureGuard(store, orgId).catch(() => null);
  if (!guard || !contact) return;
  const names = [contact.company, contact.name].map((x) => String(x ?? '').trim()).filter(Boolean);
  if (contact.id) {
    const prev = await finder(store, orgId)(contact.id);
    if (prev && String(prev.company ?? '') === String(contact.company ?? prev.company ?? '') && prev.name === (contact.name ?? prev.name)) return;
  }
  for (const n of names) {
    const hit = guard(n);
    if (hit) throw new HttpError(409, `${hit.client} came to you through SIXXAB, so under your partner terms it stays SIXXAB's client until ${hit.until.slice(0, 10)}. If they want more work, it comes through SIXXAB and you still earn your share.`);
  }
}

/** Apollo uses SIXXAB's own key and credits, so only admins can search or reveal emails. */
const apolloFor = (label: string) => (isAdmin(label, process.env.ADMIN_EMAILS) && process.env.APOLLO_API_KEY?.trim()) || '';

/** The action that leads the queue while agents' messages wait in Approvals (none when the owner skipped it). */
function approvalsAction(n: number, skipped: Record<string, string>): NextAction | null {
  if (!n || skipped.approvals) return null;
  return { key: 'approvals', rule: 'approvals', stage: 'outreach', kind: 'open', title: `${n} message${n === 1 ? ' waits' : 's wait'} for your approval`, why: 'Agents drafted these; nothing goes out until you approve each one in Approvals.', priority: 0, due: nowIso(), count: n };
}

/**
 * The CRM page from the contacts table (core/crm-table.ts): only the contacts the page shows, and the summary kept
 * beside them. Null when the table is not there yet or is being built: the page is then made the old way.
 */
async function pageFromTable(store: Store, orgId: string, params: URLSearchParams) {
  const up = await upToDate(store, orgId);
  if (!up) return null;
  const [summary, pending] = await Promise.all([ensureSummary(up.t, orgId, up.state), store.listApprovals(orgId, 'pending').catch(() => [])]);
  return tablePage(up.t, orgId, summary, parseCrmQuery(params), approvalsAction(pending.length, summary.rest.flowOrg.skipped));
}

/** The page the old way: every contact, from every CRM event. */
async function pageFromEvents(store: Store, orgId: string, params: URLSearchParams) {
  const [crm, pending] = await Promise.all([loadCrm(store, orgId), store.listApprovals(orgId, 'pending').catch(() => [])]);
  return crmPageWithin(crm, parseCrmQuery(params), undefined, approvalsAction(pending.length, crm.flowOrg.skipped));
}

/** Finds a contact in the table when it is there, and the old way otherwise. */
const finder = (store: Store, orgId: string): FindContact => async (id) => (await findInTable(store, orgId, id)) ?? (await loadCrm(store, orgId)).contacts.find((c) => c.id === id);
const orOld = async <T>(what: string, fromTable: () => Promise<T | null>, old: () => Promise<T>): Promise<T> => {
  try {
    const v = await fromTable();
    if (v !== null) return v;
  } catch (e) {
    console.error(`crm table ${what}`, e);
  }
  return old();
};

export const GET = handle(async (request) => {
  const { orgId, label, store } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  // Businesses that paid for a marketing plan join the admin's pipeline as won deals, which starts their onboarding.
  if (admin) await syncAgencySales(store, orgId, await store.listOrgIds(), async (id) => (await loadBusinessProfile(store, id))?.name ?? null, label).catch((e) => console.error('agency sync', e));
  const params = new URL(request.url).searchParams;
  // One-click outbound and inbound (SIXXAB admins): new leads per line and the enquiries waiting for a first reply.
  if (params.get('oneclick')) {
    if (!admin) throw new HttpError(403, 'One-click outreach is for SIXXAB admins');
    return json(await outreachCounts(store, orgId));
  }
  const contactId = params.get('contact');
  if (contactId) {
    const one = await orOld('contact', async () => {
      const up = await upToDate(store, orgId);
      // Not in the table: the old way decides, so a contact is never reported gone by mistake.
      return up ? (await tableContact(up.t, orgId, contactId)) ?? null : null;
    }, async () => contactPage(await loadCrm(store, orgId), contactId));
    if (!one) throw new HttpError(404, 'That customer is no longer in the CRM');
    return json({ ...one, admin });
  }
  const crm = await orOld('page', () => pageFromTable(store, orgId, params), () => pageFromEvents(store, orgId, params));
  return json({ crm, apollo: Boolean(apolloFor(label)), admin });
});

interface Body {
  action?: string; contact?: ContactInput; contactId?: string; stage?: DealStage; note?: string; kind?: string; csv?: string; meddic?: unknown; callNotes?: string; filters?: ApolloFilters; people?: ApolloPerson[];
  icp?: Record<string, unknown>; icpId?: string; notes?: string; batchId?: string; add?: string[]; dismiss?: string[]; index?: number;
  key?: string; on?: boolean; edit?: Record<string, unknown>; json?: string; deals?: unknown; fill?: unknown; enquiry?: InboundInput; spoke?: boolean;
  line?: string; count?: number;
}

/** The import preview's choices, kept only when they have the right shape: report number to customer id, and to row keys. */
function importChoices(b: Body): { deals: Record<string, string>; fill: Record<string, string[]> } {
  const deals: Record<string, string> = {};
  const fill: Record<string, string[]> = {};
  if (b.deals && typeof b.deals === 'object' && !Array.isArray(b.deals)) {
    for (const [k, v] of Object.entries(b.deals as Record<string, unknown>).slice(0, 500)) if (/^\d{1,4}$/.test(k) && typeof v === 'string') deals[k] = v;
  }
  if (b.fill && typeof b.fill === 'object' && !Array.isArray(b.fill)) {
    for (const [k, v] of Object.entries(b.fill as Record<string, unknown>).slice(0, 500)) if (/^\d{1,4}$/.test(k) && Array.isArray(v)) fill[k] = v.filter((x): x is string => typeof x === 'string').slice(0, 20);
  }
  return { deals, fill };
}

export const POST = handle(async (request) => {
  const { orgId, label, store } = await requireUser(request);
  // A research file with a proposal per deal runs larger than a contact list, so the limit is higher than other routes.
  const b = await readJson<Body>(request, 1_000_000);
  const id = String(b.contactId ?? '');
  const find = finder(store, orgId);
  try {
    switch (b.action) {
      case 'contact': await checkNonSolicit(store, orgId, b.contact); await saveContact(store, orgId, b.contact ?? ({} as ContactInput), label, undefined, find); return json({ ok: true });
      case 'stage': {
        await recordStage(store, orgId, id, b.stage as DealStage, label, find);
        // A qualified deal won: the Meta feedback loop tells Meta about the revenue (SIXXAB's own workspace only, once set up).
        if (b.stage === 'won') await feedMeta(store, orgId);
        return json({ ok: true });
      }
      case 'touch': await recordTouch(store, orgId, id, String(b.note ?? ''), label, b.kind, find); return json({ ok: true });
      case 'inbound': {
        const checked = checkInbound({ ...(b.enquiry ?? {}), ref: undefined }, isHealthcare(await loadBusinessProfile(store, orgId)));
        if (!checked.ok) throw new HttpError(400, checked.error);
        const r = await captureInbound(store, orgId, await loadLeads(store, orgId), checked.lead, { by: label });
        // The owner took the call or answered the message already: log it, so the flow offers the hand-off to sales next.
        if (b.spoke && checked.lead.channel !== 'walk-in') await recordTouch(store, orgId, r.contactId, `Spoke with them about their ${checked.lead.channel === 'call' ? 'call' : 'enquiry'}`, label, checked.lead.channel === 'call' ? 'call' : undefined);
        return json({ ...r });
      }
      case 'note': await recordNote(store, orgId, id, String(b.kind ?? 'note'), String(b.note ?? ''), label, find); return json({ ok: true });
      case 'qualify': await recordQualify(store, orgId, id, b.meddic, String(b.callNotes ?? ''), label, find); return json({ ok: true });
      case 'remove': await recordRemoved(store, orgId, id, label); return json({ ok: true });
      case 'apollo_search': {
        const key = apolloFor(label);
        if (!key) throw new HttpError(403, 'Apollo is available to SIXXAB admins once APOLLO_API_KEY is set');
        return json(await apolloSearch(key, b.filters ?? {}));
      }
      case 'apollo_import': {
        if (!apolloFor(label)) throw new HttpError(403, 'Apollo is available to SIXXAB admins once APOLLO_API_KEY is set');
        return json({ ...(await importApolloPeople(store, orgId, b.people ?? [], label)) });
      }
      case 'apollo_enrich': {
        const key = apolloFor(label);
        if (!key) throw new HttpError(403, 'Apollo is available to SIXXAB admins once APOLLO_API_KEY is set');
        const c = await find(id);
        if (!c) throw new HttpError(404, 'Contact not found');
        const r = await apolloEnrich(key, c.apolloId ?? '');
        await store.audit({ id: newId(), orgId, at: nowIso(), actor: label, action: 'apollo.enriched', taskId: null, detail: { contactId: id, found: Boolean(r.email), status: r.status, summary: `Apollo email ${r.email ? 'found' : 'not found'} for ${c.name} (1 credit)` } });
        if (!r.email) return json({ ok: true, found: false, status: r.status });
        await recordEmail(store, orgId, id, r.email, label, async (x) => (x === c.id ? c : undefined));
        return json({ ok: true, found: true, status: r.status });
      }
      case 'import': {
        const guard = await ventureGuard(store, orgId).catch(() => null);
        const held = guard ? (company: string, name: string) => Boolean(guard(company) || guard(name)) : undefined;
        return json({ ...(await importContacts(store, orgId, String(b.csv ?? ''), label, held, await keysFromTable(store, orgId))) });
      }
      // Lead generation: the owner's side of the agents' work. Nothing here contacts anyone.
      case 'icp_notes': await saveIcpNotes(store, orgId, String(b.notes ?? ''), label); return json({ ok: true });
      case 'icp_save': await saveIcp(store, orgId, b.icp ?? {}, label); return json({ ok: true });
      case 'icp_remove': await removeIcp(store, orgId, String(b.icpId ?? ''), label); return json({ ok: true });
      case 'prospects_decide': return json({ ...(await decideProspects(store, orgId, String(b.batchId ?? ''), b.add ?? [], b.dismiss ?? [], label)) });
      case 'sequence_sent': await markStepSent(store, orgId, id, Number(b.index), label); return json({ ok: true });
      // One press drafts sequences for a line's next leads, or first replies to waiting enquiries. Nothing is sent.
      case 'oneclick_outbound':
      case 'oneclick_inbound': {
        if (!isAdmin(label, process.env.ADMIN_EMAILS)) throw new HttpError(403, 'One-click outreach is for SIXXAB admins');
        return json(await runOutreach(store, orgId, b.action === 'oneclick_outbound' ? 'outbound' : 'inbound', b.line, b.count, label));
      }
      case 'sync_dismiss': await dismissSync(store, orgId, id, label); return json({ ok: true });
      case 'sync_apply': {
        const c = await find(id);
        if (!c?.syncSuggestion) throw new HttpError(404, 'That suggestion is no longer there');
        await recordStage(store, orgId, id, c.syncSuggestion.stage as DealStage, label, async (x) => (x === c.id ? c : undefined)); return json({ ok: true });
      }
      // Sales flow: the owner's side of the next-action queue. Nothing here contacts anyone.
      case 'customer_sent': await markCustomerSent(store, orgId, id, String(b.kind ?? ''), label); return json({ ok: true });
      case 'onboarding_step': await markOnboardingStep(store, orgId, id, Number(b.index), label); return json({ ok: true });
      case 'action_skip': await skipAction(store, orgId, String(b.key ?? ''), label); return json({ ok: true });
      case 'autopilot': await setAutopilot(store, orgId, Boolean(b.on), label); return json({ ok: true });
      case 'autofind': await setAutofind(store, orgId, Boolean(b.on), label); return json({ ok: true });
      // Research and proposals: the owner adds a checked detail, edits the proposal, or marks it sent.
      case 'import_research': return json({ ...(await importResearch(store, orgId, String(b.json ?? ''), label, importChoices(b))) });
      case 'research_match': {
        let reports: unknown;
        try { const d = JSON.parse(String(b.json ?? '')) as { reports?: unknown } | unknown[]; reports = Array.isArray(d) ? d : d?.reports; } catch { throw new HttpError(400, 'That file is not valid JSON.'); }
        if (!Array.isArray(reports) || !reports.length) throw new HttpError(400, 'No reports in that file. A research file has a "reports" list.');
        const list = reports.slice(0, 500).filter((r): r is Record<string, unknown> => !!r && typeof r === 'object');
        // From the table: every contact's name, company, website and phone (the lite rows), then whole cards for the matches.
        return json(await orOld('research match', async () => {
          const up = await upToDate(store, orgId);
          if (!up?.ready) return null;
          const m = researchMatches((await up.t.crmLiteRows(orgId)).map(unpackLite).sort(compareContacts), list);
          const full = new Map((await up.t.crmRows(orgId, m.contacts.map((c) => c.id))).map((r) => [r.id, toCard(rowContact(r))]));
          return { items: m.items, contacts: m.contacts.map((c) => full.get(c.id) ?? c) };
        }, async () => researchMatches((await loadCrm(store, orgId)).contacts, list)));
      }
      case 'research_advance': return json({ ...(await advanceResearched(store, orgId)) });
      case 'research_use': await useResearchField(store, orgId, id, Number(b.index), label); return json({ ok: true });
      case 'proposal_edit': await editProposal(store, orgId, id, b.edit ?? {}, label); return json({ ok: true });
      case 'proposal_sent': await markProposalSent(store, orgId, id, label); return json({ ok: true });
      default: throw new HttpError(400, 'Unknown action');
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, e instanceof Error ? e.message : 'Could not update the CRM');
  }
});
