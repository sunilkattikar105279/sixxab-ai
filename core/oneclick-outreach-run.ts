// The server side of one-click outbound and inbound: reads the leads from the CRM table (or the whole CRM on a store
// without it), picks the batch, and saves each draft sequence as a crm.sequence event, exactly as the Outreach
// Sequencer agent does, plus one oneclick.outreach event for the history. Nothing is sent to anyone.
import { newId, nowIso, type Store } from './store.js';
import { loadCrm, type Contact } from './crm.js';
import { hasCrmTable, upToDate } from './crm-table.js';
import { cleanSteps } from './leadgen-state.js';
import { BUSINESS_LINES, businessLineOf } from './business-line.js';
import { inboundLine, inboundSequence, outboundSequence, outreachPreset, outreachSummary, pickInbound, pickOutbound, waitingEnquiries, BATCH_DEFAULT } from './oneclick-outreach.js';

/** How many cards to read per press: enough to find a batch after skipping leads that already have a sequence. */
const READ = 600;
/** Sequences saved in the last hour, so a second press before the CRM catches up never drafts the same lead twice. */
const RECENT_MS = 60 * 60_000;

type Card = Omit<Contact, 'history'>;

async function recentlyDrafted(store: Store, orgId: string, now: number): Promise<Set<string>> {
  if (!hasCrmTable(store)) return new Set();
  try {
    const heads = await store.crmEventHeads(orgId, ['crm.sequence'], new Date(now - RECENT_MS).toISOString());
    if (!heads.length) return new Set();
    const events = await store.crmEventsByIds(orgId, heads.slice(-500).map((h) => h.id));
    return new Set(events.map((e) => String((e.detail as { contactId?: unknown }).contactId ?? '')).filter(Boolean));
  } catch {
    return new Set();
  }
}

async function cards(store: Store, orgId: string, line: string | null): Promise<Card[]> {
  const up = await upToDate(store, orgId).catch(() => null);
  if (up) return up.t.crmQueryRows(orgId, { ...(line ? { line } : {}), stages: ['lead'] }, 0, READ);
  return (await loadCrm(store, orgId)).contacts.filter((c) => c.stage === 'lead');
}

export interface OutreachResult { drafted: number; names: string[]; line?: string; left: boolean }

export async function runOutreach(store: Store, orgId: string, kind: 'outbound' | 'inbound', lineIn: unknown, count: unknown, by: string, now = Date.now()): Promise<OutreachResult> {
  const n = Number(count) || BATCH_DEFAULT;
  const line = kind === 'outbound' ? String(lineIn ?? '') : null;
  if (line !== null) {
    if (!(BUSINESS_LINES as readonly string[]).includes(line)) throw new Error('Pick a business line');
    outreachPreset(line);
  }
  const skip = await recentlyDrafted(store, orgId, now);
  const list = await cards(store, orgId, line);
  const picked = kind === 'outbound' ? pickOutbound(list, line!, n, skip) : pickInbound(list, n, skip);
  for (const c of picked) {
    const l = kind === 'outbound' ? line! : inboundLine(c);
    const steps = cleanSteps(kind === 'outbound' ? outboundSequence(l, c) : inboundSequence(l, c));
    const label = c.company || c.name;
    await store.audit({
      id: newId(), orgId, at: nowIso(), actor: by, action: 'crm.sequence', taskId: null,
      detail: { contactId: c.id, sequence: { id: newId(), steps, notes: kind === 'outbound' ? `One-click outbound, ${outreachPreset(l).short}. Check the pain point against their site before sending.` : `One-click inbound reply, ${outreachPreset(l).short}.` }, summary: `${label}: outreach sequence drafted (${steps.length} steps, not sent)` },
    });
  }
  await store.audit({
    id: newId(), orgId, at: nowIso(), actor: by, action: 'oneclick.outreach', taskId: null,
    detail: { kind, line, drafted: picked.length, summary: outreachSummary(kind, picked.length, line ?? undefined) },
  });
  return { drafted: picked.length, names: picked.slice(0, 5).map((c) => c.company || c.name), ...(line ? { line } : {}), left: list.length >= READ || picked.length >= Math.min(n, 50) };
}

export interface OutreachCounts { lines: { line: string; newLeads: number }[]; inboundWaiting: number; oldestWaiting: string | null }

/** For the panel: new leads per line, and how many enquiries are still waiting for a first reply. */
export async function outreachCounts(store: Store, orgId: string): Promise<OutreachCounts> {
  const up = await upToDate(store, orgId).catch(() => null);
  let lines: { line: string; newLeads: number }[];
  let list: Card[];
  if (up) {
    lines = await Promise.all(BUSINESS_LINES.map(async (line) => ({ line, newLeads: await up.t.crmCountRows(orgId, { line, stages: ['lead'] }) })));
    list = await up.t.crmQueryRows(orgId, { stages: ['lead'] }, 0, READ);
  } else {
    const all = (await loadCrm(store, orgId)).contacts.filter((c) => c.stage === 'lead');
    lines = BUSINESS_LINES.map((line) => ({ line, newLeads: all.filter((c) => businessLineOf(c.niche) === line).length }));
    list = all;
  }
  const every = waitingEnquiries(list);
  return { lines, inboundWaiting: every.length, oldestWaiting: every[0]?.createdAt ?? null };
}
