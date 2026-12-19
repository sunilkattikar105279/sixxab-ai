// CRM contacts in their own table, so a CRM page reads only the contacts it shows.
//
// audit_log stays the record: every change to a contact is still a crm.* event, written by the same code as before. The
// sixxab_crm_contacts table (supabase/migrations/0002_sixxab_crm_contacts.sql) holds each contact as those events leave it, and
// sixxab_crm_state holds how far the table has read the events and a summary of the whole CRM (totals, counts per line
// and stage, the next actions). On each CRM request the server applies only the events written since its last read,
// then reads one row per card it shows. Before the migration runs, or if the table cannot be read, the CRM works the
// old way (every event, every time), so nothing breaks while the table is missing.
//
// How the table stays exact:
// - Events are applied oldest first with applyContactEvent, the same fold computeCrm uses.
// - An event's time is set when it is written, and a slow write can land a few minutes after a newer one. So each read
//   looks back LAG_MS behind the last event it saw, and skips events it already applied: the state keeps the ids of
//   recent events, and each contact row keeps the ids it applied recently, so an event is never applied twice.
// - One request catches up at a time (busy_until). Another request meanwhile reads the table as it stands.
// - The first read after the migration (or after CRM_TABLE_VERSION changes) builds the table from every event.
import { applyContactEvent, compareContacts, contactIdOf, CRM_EVENTS, crmFromContacts, DEAL_STAGES, dupKey, EMPTY_PROFILE, type Contact, type DealStage, type FindByKeys, type HistoryItem } from './crm.js';
import { businessLineOf, ALL_LINES } from './business-line.js';
import { assemblePage, LIST_PAGE, MAX_VIEW_BYTES, DEFAULT_QUERY, pageActions, relatedIds, slimView, summarize, toCard, type Card, type CrmQuery, type CrmSummary, type CrmView } from './crm-view.js';
import { EMPTY_DEAL_LEADGEN, LEADGEN_ORG_EVENTS } from './leadgen-state.js';
import { EMPTY_DEAL_RESEARCH } from './research-state.js';
import { EMPTY_CUSTOMER, FLOW_ORG_EVENTS, computeFlowOrg, nextActions, type NextAction } from './salesflow-state.js';
import type { Store } from './store.js';
import type { AuditEvent } from './types.js';
import { isInbound } from './channels.js';

/** Bump when the way events become contacts changes: the next read rebuilds the table from every event. */
export const CRM_TABLE_VERSION = 1;
/** How far behind the last event each read looks again (longer than the slowest request, 300 seconds). */
export const LAG_MS = 6 * 60_000;
/** A summary is worked out again after any change, and at least this often (next actions depend on the date). */
export const SUMMARY_TTL_MS = 60 * 60_000;
/** While an enquiry waits for its first answer, its "5 minutes ago" is kept fresh. */
export const SUMMARY_FRESH_TTL_MS = 5 * 60_000;
const CATCH_UP_MS = 120_000;
const REBUILD_MS = 280_000;
const ORG_EVENTS = [...LEADGEN_ORG_EVENTS, ...FLOW_ORG_EVENTS];
const STAGE_ORDER: Record<string, number> = Object.fromEntries(DEAL_STAGES.map((s, i) => [s, i]));

/** [event id, event time] */
export type Seen = [string, string];

/** One contact as the table holds it. `card` is the contact without its history; `lite` is what the summary needs. */
export interface TableRow {
  id: string; line: string; stage: DealStage; stageOrder: number; rank: number | null; updatedAt: string; createdAt: string;
  researched: boolean; search: string; dupKey: string;
  /** The newest event applied to this contact, and the events applied within LAG_MS of it. */
  lastAt: string; recent: Seen[];
  card: Omit<Contact, 'history'>; history: HistoryItem[]; lite: Record<string, unknown>;
}
export interface TableState {
  version: number;
  /**
   * The newest event read so far, and the events read within LAG_MS of it, and how many those are. audit_log is
   * append-only, so while the count of events since upto - LAG_MS still equals `seen`, nothing new was written.
   */
  upto: string | null; recent: Seen[]; seen: number;
  /** When the contacts last changed, and the summary with the time it was worked out and the time it goes stale. */
  changedAt: string | null; summary: CrmSummary | null; summaryAt: string | null; summaryUntil: string | null;
  busyUntil: string | null;
}
export type StatePart = 'cursor' | 'page' | 'full';
export interface TableFilter { line?: string; stages?: DealStage[]; researched?: boolean; search?: string }

/** What a store needs to keep the table. SupabaseStore and MemoryStore have it; other stores use the old way. */
export interface CrmTableStore {
  /**
   * The table's state, or null before its first read. Throws CrmTableMissing before the migration runs. 'cursor' leaves
   * out the recent ids and the summary, 'page' leaves out the recent ids (they are read with the claim when needed).
   */
  crmTableState(orgId: string, part?: StatePart): Promise<TableState | null>;
  /** Marks the table busy until `untilIso` unless another request has it; returns the state, or null when busy. */
  crmTableClaim(orgId: string, nowIso: string, untilIso: string): Promise<TableState | null>;
  crmTableSave(orgId: string, patch: Partial<TableState>): Promise<void>;
  /** How many events of these kinds there are at or after `sinceIso`. */
  crmCountEvents(orgId: string, actions: string[], sinceIso: string): Promise<number>;
  /** Ids and times of events of these kinds at or after `sinceIso`, oldest first. */
  crmEventHeads(orgId: string, actions: string[], sinceIso: string): Promise<{ id: string; at: string }[]>;
  crmEventsByIds(orgId: string, ids: string[]): Promise<AuditEvent[]>;
  crmRows(orgId: string, ids: string[]): Promise<TableRow[]>;
  /** Contacts with these duplicate keys (name|company), as cards. */
  crmRowsByKeys(orgId: string, keys: string[]): Promise<{ id: string; dupKey: string; card: Omit<Contact, 'history'> }[]>;
  crmUpsertRows(orgId: string, rows: TableRow[]): Promise<void>;
  crmDeleteRows(orgId: string, ids: string[]): Promise<void>;
  crmClearRows(orgId: string): Promise<void>;
  crmLiteRows(orgId: string): Promise<Record<string, unknown>[]>;
  /** One page of cards in board order, and how many match (count only when asked). */
  crmQueryRows(orgId: string, filter: TableFilter, offset: number, limit: number): Promise<Omit<Contact, 'history'>[]>;
  crmCountRows(orgId: string, filter: TableFilter): Promise<number>;
}

export class CrmTableMissing extends Error {
  constructor() { super('The sixxab_crm_contacts table is not there yet (run supabase/migrations/0002_sixxab_crm_contacts.sql)'); }
}

export const hasCrmTable = (s: Store): s is Store & CrmTableStore => typeof (s as Partial<CrmTableStore>).crmTableState === 'function';

const iso = (t: number) => new Date(t).toISOString();
/** The later of two times (event times come back from the database as +00:00, not Z, so compare them as times). */
const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b);
/** What the Contacts search looks in (see search() in crm-view.ts), one field a line so a search never spans two. */
export const searchText = (c: Pick<Contact, 'name' | 'company' | 'city' | 'niche' | 'email' | 'phone' | 'website'>) => [c.name, c.company, c.city, c.niche, c.email, c.phone, c.website].map((v) => (v ?? '').toLowerCase()).join('\n');

// ---- The summary's copy of a contact ----

/** A contact with nothing set, so a lite row keeps only what differs from it. */
const BLANK: Record<string, unknown> = {
  ...EMPTY_PROFILE, ...EMPTY_DEAL_LEADGEN, ...EMPTY_DEAL_RESEARCH, company: '', email: '', phone: '', value: 0, nextStep: '', notes: '',
  lastTouch: null, meddic: null, callNotes: '', score: null, customer: EMPTY_CUSTOMER, history: [],
};
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * What the summary needs of a contact (summarize and crmFromContacts in crm.ts): no long research text, notes cut to
 * what the email goals quote (only contacts with an email are in them), and of the history only who last did something (the next actions ask whether an agent ran).
 * tests/crm-table.test.ts checks a summary built from these equals one built from whole contacts.
 */
export function packLite(c: Contact): Record<string, unknown> {
  const byWho = new Map<string, HistoryItem>();
  for (const h of c.history) if (!byWho.has(h.by)) byWho.set(h.by, { at: h.at, by: h.by, kind: '', text: '' });
  // ranBy asks whether an agent ran at or after a time, so each name's newest time is enough.
  for (const h of c.history) { const k = byWho.get(h.by)!; if (h.at > k.at) k.at = h.at; }
  const r = c.researchReport;
  const lite: Record<string, unknown> = {
    ...c,
    whyFit: '', pitch: '', painPoints: '', offer: '', angle: '', research: '', checkFirst: '', address: '', title: '', size: '', city: '', dealTier: '', ease: '',
    // The next actions quote where an enquiry came from; a lead from a list never needs it.
    sourceDetail: isInbound(c) ? c.sourceDetail : '',
    notes: c.email ? c.notes.slice(0, 300) : '', callNotes: c.callNotes.slice(0, 40),
    leadScore: c.leadScore ? { ...c.leadScore, reasons: '' } : null,
    objections: [],
    researchReport: r ? { ...r, summary: '', owner: '', presence: '', pains: [], opportunities: [], unknowns: '', sources: [], found: r.found.map((f) => ({ field: f.field, value: '', source: '', note: '', usedAt: f.usedAt })) } : null,
    history: [...byWho.values()].map((h) => [h.by, h.at]),
  };
  for (const k of Object.keys(lite)) if (k in BLANK && same(lite[k], BLANK[k])) delete lite[k];
  return lite;
}
export function unpackLite(lite: Record<string, unknown>): Contact {
  const history = ((lite.history as [string, string][] | undefined) ?? []).map(([by, at]) => ({ at, by, kind: '', text: '' }));
  return { ...BLANK, ...lite, history } as unknown as Contact;
}

export function rowFor(c: Contact, lastAt: string, recent: Seen[]): TableRow {
  const { history, ...card } = c;
  return {
    id: c.id, line: businessLineOf(c.niche), stage: c.stage, stageOrder: STAGE_ORDER[c.stage] ?? 9, rank: c.rank ?? null, updatedAt: c.updatedAt, createdAt: c.createdAt,
    researched: !!c.researchReport, search: searchText(c), dupKey: dupKey(c.name, c.company), lastAt, recent, card, history, lite: packLite(c),
  };
}
export const rowContact = (r: Pick<TableRow, 'card' | 'history'>): Contact => ({ ...r.card, history: r.history ?? [] } as Contact);

/** The board order of compareContacts, on table rows (the order the SQL index keeps). */
export function compareRows(a: Pick<TableRow, 'stageOrder' | 'rank' | 'updatedAt' | 'createdAt' | 'id'>, b: typeof a): number {
  return compareContacts({ stage: DEAL_STAGES[a.stageOrder], rank: a.rank, updatedAt: a.updatedAt, createdAt: a.createdAt, id: a.id } as Contact, { stage: DEAL_STAGES[b.stageOrder], rank: b.rank, updatedAt: b.updatedAt, createdAt: b.createdAt, id: b.id } as Contact);
}

// ---- Keeping the table up to date ----

const windowFrom = (upto: string | null) => (upto ? iso(Date.parse(upto) - LAG_MS) : iso(0));

/**
 * Applies events, in the order given (the store's order: oldest first), to the rows they name (`rows` holds the rows read for them; a missing id is a new contact).
 * An event the row already applied (its id is in the row's recent list, or it is older than the row's window) is skipped,
 * so reading the same events twice changes nothing. Returns the changed rows and the removed ids.
 */
export function applyToRows(rows: Map<string, TableRow>, events: AuditEvent[]): { changed: Map<string, TableRow>; removed: Set<string> } {
  const work = new Map<string, { c: Contact; lastAt: string; recent: Seen[] } | null>();
  const get = (id: string) => {
    if (work.has(id)) return work.get(id) ?? null;
    const r = rows.get(id);
    return r ? { c: rowContact(r), lastAt: r.lastAt, recent: r.recent } : null;
  };
  const touched = new Set<string>();
  for (const e of events) {
    const id = contactIdOf(e);
    if (id === null) continue;
    const cur = get(id);
    if (cur && (cur.recent.some(([rid]) => rid === e.id) || Date.parse(e.at) < Date.parse(cur.lastAt) - LAG_MS)) continue;
    const next = applyContactEvent(cur?.c, e);
    if (next === undefined) continue;
    touched.add(id);
    if (next === null) { work.set(id, null); continue; }
    const lastAt = later(cur?.lastAt ?? null, e.at)!;
    const recent: Seen[] = [...(cur?.recent ?? []), [e.id, e.at] as Seen].filter(([, at]) => Date.parse(at) >= Date.parse(lastAt) - LAG_MS);
    work.set(id, { c: next, lastAt, recent });
  }
  const changed = new Map<string, TableRow>();
  const removed = new Set<string>();
  for (const id of touched) {
    const w = work.get(id);
    if (w) changed.set(id, rowFor(w.c, w.lastAt, w.recent));
    else if (rows.has(id)) removed.add(id);
  }
  return { changed, removed };
}

async function writeRows(store: CrmTableStore, orgId: string, changed: Map<string, TableRow>, removed: Set<string>) {
  if (removed.size) await store.crmDeleteRows(orgId, [...removed]);
  if (changed.size) await store.crmUpsertRows(orgId, [...changed.values()]);
}

function summaryUntil(s: CrmSummary, now: number): string {
  const waiting = s.actions.some((a) => a.rule === 'call_back' || a.rule === 'reply');
  return iso(now + (waiting ? SUMMARY_FRESH_TTL_MS : SUMMARY_TTL_MS));
}

/** Builds the table from every event: the first read after the migration, or after CRM_TABLE_VERSION changes. */
async function rebuild(store: Store & CrmTableStore, orgId: string, now: number): Promise<TableState | null> {
  const claimed = await store.crmTableClaim(orgId, iso(now), iso(now + REBUILD_MS));
  if (!claimed) return null;
  const events = await store.listAuditByActions(orgId, CRM_EVENTS);
  const live = [...applyToRows(new Map(), events).changed.values()];
  await store.crmClearRows(orgId);
  await store.crmUpsertRows(orgId, live);
  const last = events.reduce<string>((m, e) => later(m, e.at)!, iso(0));
  const recent: Seen[] = events.filter((e) => Date.parse(e.at) >= Date.parse(last) - LAG_MS).map((e) => [e.id, e.at]);
  const summary = summarize(crmFromContacts(live.map(rowContact), events.filter((e) => ORG_EVENTS.includes(e.action)), now), now);
  const state: TableState = { version: CRM_TABLE_VERSION, upto: last, recent, seen: recent.length, changedAt: iso(now), summary, summaryAt: iso(now), summaryUntil: summaryUntil(summary, now), busyUntil: null };
  await store.crmTableSave(orgId, state);
  return state;
}

/**
 * Brings the table up to date with the events. Returns the state, or null when the table is not ready to read (it is
 * being built by another request): the caller then uses the old way. `ready` is false when another request is applying
 * new events right now; the table is then read as it stands, a few seconds behind.
 */
export async function catchUp(store: Store & CrmTableStore, orgId: string, now = Date.now(), part: StatePart = 'page'): Promise<{ state: TableState; ready: boolean } | null> {
  const st = await store.crmTableState(orgId, part);
  if (!st || st.version !== CRM_TABLE_VERSION || !st.upto) {
    const built = await rebuild(store, orgId, now);
    return built ? { state: built, ready: true } : null;
  }
  // Nothing new since the last read: one count, no event read.
  if ((await store.crmCountEvents(orgId, CRM_EVENTS, windowFrom(st.upto))) === st.seen) return { state: st, ready: true };
  const claimed = await store.crmTableClaim(orgId, iso(now), iso(now + CATCH_UP_MS));
  if (!claimed) return { state: st, ready: false };
  // The claim reads the state again in full: the window, and the events another request may have applied meanwhile.
  const from = claimed.upto ?? st.upto;
  const heads = await store.crmEventHeads(orgId, CRM_EVENTS, windowFrom(from));
  const seen = new Set((claimed.recent ?? []).map(([id]) => id));
  const fresh = heads.filter((h) => !seen.has(h.id));
  // In the order the heads came in (oldest first, as computeCrm reads them), whatever order the ids are answered in.
  const order = new Map(heads.map((h, i) => [h.id, i]));
  const events = (fresh.length ? await store.crmEventsByIds(orgId, fresh.map((h) => h.id)) : []).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const ids = [...new Set(events.map(contactIdOf).filter((id): id is string => id !== null))];
  const rows = new Map<string, TableRow>((ids.length ? await store.crmRows(orgId, ids) : []).map((r) => [r.id, r]));
  const { changed, removed } = applyToRows(rows, events);
  await writeRows(store, orgId, changed, removed);
  const upto = heads.reduce<string>((m, h) => later(m, h.at)!, from);
  // Every event in the new window was among the heads (the new window starts no earlier than the one read).
  const recent: Seen[] = heads.filter((h) => Date.parse(h.at) >= Date.parse(upto) - LAG_MS).map((h) => [h.id, h.at]);
  // Any new event can change the summary: org events (ICPs, the autopilot switch) as well as contact events.
  const changedAt = fresh.length ? iso(now) : later(st.changedAt, claimed.changedAt);
  const patch: Partial<TableState> = { upto, recent, seen: recent.length, changedAt, busyUntil: null };
  await store.crmTableSave(orgId, patch);
  return { state: { ...claimed, ...patch, summary: claimed.summary ?? st.summary, summaryAt: claimed.summaryAt ?? st.summaryAt, summaryUntil: claimed.summaryUntil ?? st.summaryUntil, version: CRM_TABLE_VERSION }, ready: true };
}

/** The summary, worked out again from the lite rows when the contacts changed since, or it went stale. */
export async function ensureSummary(store: Store & CrmTableStore, orgId: string, state: TableState, now = Date.now()): Promise<CrmSummary> {
  const fresh = state.summary && state.summaryAt && (!state.changedAt || Date.parse(state.summaryAt) >= Date.parse(state.changedAt)) && state.summaryUntil && Date.parse(state.summaryUntil) > now;
  if (fresh) return state.summary!;
  const [lite, orgEvents] = await Promise.all([store.crmLiteRows(orgId), store.listAuditByActions(orgId, ORG_EVENTS)]);
  const summary = summarize(crmFromContacts(lite.map(unpackLite), orgEvents, now), now);
  await store.crmTableSave(orgId, { summary, summaryAt: iso(now), summaryUntil: summaryUntil(summary, now) });
  return summary;
}

// ---- Reading pages ----

const SHOW_STAGES: Record<string, DealStage[] | undefined> = { open: ['lead', 'contacted', 'qualified', 'proposal'], all: undefined, researched: undefined };
/** The table filter for a page's business line, Contacts filter and search. */
export function filterFor(q: CrmQuery): TableFilter {
  const f: TableFilter = {};
  if (q.line !== ALL_LINES) f.line = q.line;
  if (q.show === 'researched') f.researched = true;
  else if (q.show in SHOW_STAGES) { if (SHOW_STAGES[q.show]) f.stages = SHOW_STAGES[q.show]; }
  else f.stages = [q.show as DealStage];
  const needle = q.q.toLowerCase().replace(/[\r\n]+/g, '');
  if (needle) f.search = needle;
  return f;
}

/** One page of the CRM from the table: the summary, the first cards of each board column, one list page and the related contacts. */
export async function tablePage(store: Store & CrmTableStore, orgId: string, summary: CrmSummary, query: Partial<CrmQuery> = {}, approvals?: NextAction | null, maxBytes = MAX_VIEW_BYTES): Promise<CrmView> {
  let q: CrmQuery = { ...DEFAULT_QUERY, ...query };
  const counts = summary.counts[q.line] ?? summary.counts[ALL_LINES];
  const filter = filterFor(q);
  const listTotal = filter.search || filter.researched ? (filter.search ? await store.crmCountRows(orgId, filter) : counts.researched)
    : filter.stages ? filter.stages.reduce((n, s) => n + (counts.stages[s] ?? 0), 0) : counts.all;
  const pages = Math.max(1, Math.ceil(listTotal / LIST_PAGE));
  const page = Math.min(q.page, pages);
  const lineOnly: TableFilter = q.line !== ALL_LINES ? { line: q.line } : {};
  const board = async (cards: number) => Promise.all(DEAL_STAGES.map(async (stage) => {
    const count = counts.stages[stage] ?? 0;
    const rows = count ? await store.crmQueryRows(orgId, { ...lineOnly, stages: [stage] }, 0, Math.min(cards, count)) : [];
    return { stage, count, cards: rows.map((c) => toCard({ ...c, history: [] } as Contact)) };
  }));
  const [cols, listRows] = await Promise.all([board(q.cards), listTotal ? store.crmQueryRows(orgId, filter, (page - 1) * LIST_PAGE, LIST_PAGE) : Promise.resolve([])]);
  const rows = listRows.map((c) => toCard({ ...c, history: [] } as Contact));
  const { kept, byStage, total } = pageActions(summary, approvals);
  const relatedFor = async (b: CrmView['board']) => {
    const want = relatedIds(kept, summary.picks, [...b.flatMap((x) => x.cards), ...rows]);
    const found = want.size ? await store.crmRows(orgId, [...want]) : [];
    return found.map((r) => ({ ...r.card, history: [] } as Contact)).sort(compareContacts).map(toCard);
  };
  let cardsNow = cols;
  let v = assemblePage(summary, q, page, cardsNow, { rows, total: listTotal, page, pages }, await relatedFor(cardsNow), kept, byStage, total);
  while (JSON.stringify(v).length > maxBytes && q.cards > 5) {
    q = { ...q, cards: Math.max(5, Math.floor(q.cards / 2)) };
    cardsNow = await board(q.cards);
    v = assemblePage(summary, q, page, cardsNow, { rows, total: listTotal, page, pages }, await relatedFor(cardsNow), kept, byStage, total);
  }
  return JSON.stringify(v).length > maxBytes ? slimView(v) : v;
}

/** One contact in full with its next actions, for the customer page: the row, and the org's skipped actions. */
export async function tableContact(store: Store & CrmTableStore, orgId: string, id: string, now = Date.now()): Promise<{ contact: Contact; actions: NextAction[] } | null> {
  const [rows, orgEvents] = await Promise.all([store.crmRows(orgId, [id]), store.listAuditByActions(orgId, FLOW_ORG_EVENTS)]);
  if (!rows[0]) return null;
  const contact = rowContact(rows[0]);
  // A deal's own next actions depend only on the deal, the date and the actions the owner skipped.
  const actions = nextActions({ contacts: [contact], icps: [], prospectBatches: [], flowOrg: computeFlowOrg(orgEvents), lastProspectSearch: null }, now).filter((a) => a.contactId === id);
  return { contact, actions };
}

// ---- Using the table when it is there ----

let missingUntil = 0;
/**
 * The table, brought up to date with the events. Null when the store has no table, the migration has not run (checked
 * again a minute later) or another request is building it: the caller then works the old way.
 */
export async function upToDate(store: Store, orgId: string, now = Date.now(), part: StatePart = 'page'): Promise<{ t: Store & CrmTableStore; state: TableState; ready: boolean } | null> {
  if (!hasCrmTable(store) || now < missingUntil) return null;
  try {
    const up = await catchUp(store, orgId, now, part);
    return up ? { t: store, ...up } : null;
  } catch (e) {
    if (e instanceof CrmTableMissing) { missingUntil = now + 60_000; return null; }
    throw e;
  }
}

/** For tests: forget that the table was missing. */
export const resetTableCheck = () => { missingUntil = 0; };

/** One contact as it stands now, from the table when it is there (after catching up), or null to read it the old way. */
export async function findInTable(store: Store, orgId: string, id: string, now = Date.now()): Promise<Contact | undefined> {
  try {
    const up = await upToDate(store, orgId, now, 'cursor');
    if (!up) return undefined;
    const rows = await up.t.crmRows(orgId, [id]);
    // Not in the table: the old way decides (a removed contact, or one another request is still adding).
    return rows[0] ? rowContact(rows[0]) : undefined;
  } catch (e) {
    console.error('crm table read', e);
    return undefined;
  }
}

/**
 * Duplicate lookup for a list import from the table: only the rows with the file's names and companies. Undefined when
 * the table is missing or another request is applying events right now (the import then reads the whole CRM).
 */
export async function keysFromTable(store: Store, orgId: string, now = Date.now()): Promise<FindByKeys | undefined> {
  try {
    const up = await upToDate(store, orgId, now, 'cursor');
    if (!up?.ready) return undefined;
    // Sorted as the whole CRM is, so when two contacts share a key the same one is kept.
    return async (keys) => new Map((await up.t.crmRowsByKeys(orgId, keys)).map((r) => ({ ...r.card, history: [] } as Contact)).sort(compareContacts).map((c) => [dupKey(c.name, c.company), c as unknown as Record<string, unknown>]));
  } catch (e) {
    console.error('crm table read', e);
    return undefined;
  }
}
