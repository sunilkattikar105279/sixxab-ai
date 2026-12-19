// What the CRM tab receives: one page of the pipeline, never every contact. With thousands of imported leads the
// whole CRM (every contact with its research, every next action, every CRM Sync issue) runs past the 4.5 MB a
// hosted function may answer with, so imports and the tab itself failed. The server still reads every contact to
// work out totals, counts per business line and stage, and the research and origin summaries; it sends those, the
// cards for each board column (for the chosen business line), one page of the Contacts list, and the few contacts
// the next actions and lead agents point at. A customer page fetches its one contact in full.
import { DEAL_STAGES, type Contact, type CrmState, type DealStage } from './crm.js';
import { ALL_LINES, businessLineCounts, businessLineOf, BUSINESS_LINES, OTHER_LINE, type BusinessLine } from './business-line.js';
import { researchImpact, type ResearchImpact } from './research-score.js';
import { pipelineByOrigin, type OriginPipeline } from './channels.js';
import { pickDeals } from './leadgen.js';
import { pipelineReviewGoal } from './gtm.js';
import { FLOW_STAGES, type FlowStage, type NextAction } from './salesflow-state.js';
import { matchDeal, phoneKey, siteKey } from './research-map.js';

export const LIST_PAGE = 50;
export const DEFAULT_CARDS = 25;
export const MAX_CARDS = 200;
/** Next actions sent per sales-flow stage; the counts cover all of them. */
export const ACTIONS_PER_STAGE = 15;
export const ISSUES_SENT = 20;
/** Well under the 4.5 MB a hosted function may answer with. */
export const MAX_VIEW_BYTES = 3_000_000;

export const SHOW = ['open', 'all', 'researched', ...DEAL_STAGES] as const;
export interface CrmQuery { line: string; show: string; page: number; cards: number; q: string }
export const DEFAULT_QUERY: CrmQuery = { line: ALL_LINES, show: 'open', page: 1, cards: DEFAULT_CARDS, q: '' };

const LINES: string[] = [ALL_LINES, ...BUSINESS_LINES, OTHER_LINE];
const int = (v: string | null, min: number, max: number, dflt: number) => {
  const n = Number(v);
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

/** Reads the view from the request's query string; anything unknown falls back to the default. */
export function parseCrmQuery(p: URLSearchParams): CrmQuery {
  const line = p.get('line') ?? '';
  const show = p.get('show') ?? '';
  return {
    line: LINES.includes(line) ? line : ALL_LINES,
    show: (SHOW as readonly string[]).includes(show) ? show : 'open',
    page: int(p.get('page'), 1, 100_000, 1),
    cards: int(p.get('cards'), 5, MAX_CARDS, DEFAULT_CARDS),
    q: (p.get('q') ?? '').trim().slice(0, 80),
  };
}

/** A contact as a card or a list row: everything but its history, which the customer page loads with the contact. */
export type Card = Omit<Contact, 'history'> & { history: [] };
export const toCard = (c: Contact): Card => ({ ...c, history: [] });

export interface StageCounts { open: number; all: number; researched: number; stages: Record<DealStage, number> }
export interface CrmView extends Omit<CrmState, 'contacts' | 'nextActions' | 'issues'> {
  /** Contacts in the whole CRM, and per business line (Other only when it has any). */
  total: number;
  lines: { line: BusinessLine; count: number }[];
  view: CrmQuery;
  /** Counts for the chosen line, for the Contacts filter and the board. */
  counts: StageCounts;
  /** One column per deal stage: how many deals it holds in the chosen line, and the first cards. */
  board: { stage: DealStage; count: number; cards: Card[] }[];
  /** One page of the Contacts list for the chosen line, filter and search. */
  list: { rows: Card[]; total: number; page: number; pages: number };
  /** Contacts the next actions and lead agents point at, so their cards can name and run them. */
  related: Card[];
  nextActions: NextAction[];
  actionTotal: number;
  actionsByStage: Record<FlowStage, number>;
  issues: CrmState['issues'];
  issueCount: number;
  impact: ResearchImpact;
  origin: OriginPipeline;
  reviewGoal: string;
  picks: { unscored: string[]; toSequence: string[] };
}

const isOpen = (c: Contact) => c.stage !== 'won' && c.stage !== 'lost';
export function showFilter(show: string): (c: Contact) => boolean {
  if (show === 'open') return isOpen;
  if (show === 'all') return () => true;
  if (show === 'researched') return (c) => !!c.researchReport;
  return (c) => c.stage === show;
}
export const search = (q: string) => {
  const needle = q.toLowerCase();
  return (c: Contact) => !needle || [c.name, c.company, c.city, c.niche, c.email, c.phone, c.website].some((v) => (v ?? '').toLowerCase().includes(needle));
};

export function countsFor(contacts: Contact[]): StageCounts {
  const stages = Object.fromEntries(DEAL_STAGES.map((s) => [s, 0])) as Record<DealStage, number>;
  let researched = 0;
  for (const c of contacts) {
    stages[c.stage]++;
    if (c.researchReport) researched++;
  }
  return { open: contacts.length - stages.won - stages.lost, all: contacts.length, researched, stages };
}

/** Up to `per` next actions from each sales-flow stage (in queue order), and how many each stage holds. */
export function trimActions(actions: NextAction[], per = ACTIONS_PER_STAGE): { kept: NextAction[]; byStage: Record<FlowStage, number> } {
  const byStage = Object.fromEntries(FLOW_STAGES.map((s) => [s.key, 0])) as Record<FlowStage, number>;
  const kept: NextAction[] = [];
  for (const a of actions) {
    byStage[a.stage] = (byStage[a.stage] ?? 0) + 1;
    if (byStage[a.stage] <= per) kept.push(a);
  }
  return { kept, byStage };
}

/** Actions kept per stage in a summary: one more than a page sends, so an approvals action put first still leaves 15. */
const ACTIONS_KEPT = ACTIONS_PER_STAGE + 1;

/**
 * Everything on a CRM page that comes from every contact: totals, counts per business line and stage, the next actions,
 * CRM Sync issues and the research and origin summaries. The contacts table (crm-table.ts) keeps it, so a page that
 * changes nothing reads no contact beyond the ones it shows.
 */
export interface CrmSummary {
  rest: Omit<CrmState, 'contacts' | 'nextActions' | 'issues'>;
  total: number;
  lines: { line: BusinessLine; count: number }[];
  /** Counts per business line (ALL_LINES too), for the Contacts filter and the board. */
  counts: Record<string, StageCounts>;
  /** The next actions, the first 16 of each sales-flow stage in queue order, and how many there are. */
  actions: NextAction[];
  byStage: Record<FlowStage, number>;
  actionTotal: number;
  issues: CrmState['issues'];
  issueCount: number;
  impact: ResearchImpact;
  origin: OriginPipeline;
  reviewGoal: string;
  picks: { unscored: string[]; toSequence: string[] };
}

export function summarize(crm: CrmState, now = Date.now()): CrmSummary {
  const { contacts, nextActions, issues, ...rest } = crm;
  const counts: Record<string, StageCounts> = { [ALL_LINES]: countsFor(contacts) };
  for (const line of [...BUSINESS_LINES, OTHER_LINE]) counts[line] = countsFor(contacts.filter((c) => businessLineOf(c.niche) === line));
  const { kept, byStage } = trimActions(nextActions, ACTIONS_KEPT);
  return {
    rest, total: contacts.length, lines: businessLineCounts(contacts), counts, actions: kept, byStage, actionTotal: nextActions.length,
    issues: issues.slice(0, ISSUES_SENT), issueCount: issues.length, impact: researchImpact(contacts), origin: pipelineByOrigin(contacts, now),
    reviewGoal: pipelineReviewGoal(contacts),
    picks: { unscored: pickDeals(contacts, 'unscored', 10), toSequence: pickDeals(contacts, 'no_sequence', 3) },
  };
}

/** The next actions a page sends: an approvals action (messages waiting in Approvals) first, then the queue. */
export function pageActions(s: CrmSummary, approvals?: NextAction | null): { kept: NextAction[]; byStage: Record<FlowStage, number>; total: number } {
  const { kept } = trimActions(approvals ? [approvals, ...s.actions] : s.actions);
  const byStage = { ...s.byStage };
  if (approvals) byStage[approvals.stage] = (byStage[approvals.stage] ?? 0) + 1;
  return { kept, byStage, total: s.actionTotal + (approvals ? 1 : 0) };
}

/** The contact ids a page's next actions and lead agents point at that the board and the list do not already show. */
export function relatedIds(kept: NextAction[], picks: CrmSummary['picks'], shown: Card[]): Set<string> {
  const seen = new Set(shown.map((c) => c.id));
  return new Set([...kept.map((a) => a.contactId), ...picks.unscored, ...picks.toSequence].filter((id): id is string => !!id && !seen.has(id)));
}

/** A page from its summary and the contacts it shows. */
export function assemblePage(s: CrmSummary, q: CrmQuery, page: number, board: CrmView['board'], list: CrmView['list'], related: Card[], kept: NextAction[], byStage: Record<FlowStage, number>, actionTotal: number): CrmView {
  return {
    ...s.rest,
    total: s.total,
    lines: s.lines,
    view: { ...q, page },
    counts: s.counts[q.line] ?? countsFor([]),
    board,
    list,
    related,
    nextActions: kept,
    actionTotal,
    actionsByStage: byStage,
    issues: s.issues,
    issueCount: s.issueCount,
    impact: s.impact,
    origin: s.origin,
    reviewGoal: s.reviewGoal,
    picks: s.picks,
  };
}

/** The page of the CRM for one view. `crm` is the whole CRM as loadCrm builds it; `approvals` leads the next actions. */
export function crmPage(crm: CrmState, query: Partial<CrmQuery> = {}, approvals?: NextAction | null, summary = summarize(crm)): CrmView {
  const q: CrmQuery = { ...DEFAULT_QUERY, ...query };
  const { contacts } = crm;
  const inLine = q.line === ALL_LINES ? contacts : contacts.filter((c) => businessLineOf(c.niche) === q.line);
  const board = DEAL_STAGES.map((stage) => {
    const all = inLine.filter((c) => c.stage === stage);
    return { stage, count: all.length, cards: all.slice(0, q.cards).map(toCard) };
  });
  const listed = inLine.filter(showFilter(q.show)).filter(search(q.q));
  const pages = Math.max(1, Math.ceil(listed.length / LIST_PAGE));
  const page = Math.min(q.page, pages);
  const rows = listed.slice((page - 1) * LIST_PAGE, page * LIST_PAGE).map(toCard);
  const { kept, byStage, total } = pageActions(summary, approvals);
  const want = relatedIds(kept, summary.picks, [...board.flatMap((b) => b.cards), ...rows]);
  const related = contacts.filter((c) => want.has(c.id)).map(toCard);
  return assemblePage(summary, q, page, board, { rows, total: listed.length, page, pages }, related, kept, byStage, total);
}

/** A page's contacts without their longest research, so a page of big research reports still opens rather than failing. */
export function slimView(v: CrmView): CrmView {
  const slim = (c: Card): Card => ({ ...c, research: '', researchReport: c.researchReport ? { ...c.researchReport, pains: [], opportunities: [], found: [], sources: [], summary: '' } : null, proposal: null });
  return { ...v, related: v.related.map(slim), board: v.board.map((b) => ({ ...b, cards: b.cards.map(slim) })), list: { ...v.list, rows: v.list.rows.map(slim) } };
}

/**
 * The page, made smaller until it fits the answer limit: fewer cards per column first, and the related contacts'
 * research left out last. A page of big research reports still opens rather than failing.
 */
export function crmPageWithin(crm: CrmState, query: Partial<CrmQuery> = {}, maxBytes = MAX_VIEW_BYTES, approvals?: NextAction | null): CrmView {
  let q: CrmQuery = { ...DEFAULT_QUERY, ...query };
  const summary = summarize(crm);
  let v = crmPage(crm, q, approvals, summary);
  while (JSON.stringify(v).length > maxBytes && q.cards > 5) {
    q = { ...q, cards: Math.max(5, Math.floor(q.cards / 2)) };
    v = crmPage(crm, q, approvals, summary);
  }
  return JSON.stringify(v).length > maxBytes ? slimView(v) : v;
}

/** One contact in full (with its history) and the next actions that point at it, for the customer page. */
export function contactPage(crm: CrmState, id: string): { contact: Contact; actions: NextAction[] } | null {
  const contact = crm.contacts.find((c) => c.id === id);
  if (!contact) return null;
  return { contact, actions: crm.nextActions.filter((a) => a.contactId === id) };
}

/** For the research import preview: each report's match and the customers it can go on, without sending every contact. */
export const MATCH_OPTIONS = 25;
const nameOf = (c: Contact) => `${c.company} ${c.name}`.toLowerCase();
export function researchMatches(contacts: Contact[], reports: Record<string, unknown>[]): { items: { autoId: string; autoBy: string; autoReason: string; options: string[] }[]; contacts: Card[] } {
  const used = new Set<string>();
  const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['the', 'and', 'inc', 'llc', 'ltd', 'company', 'pvt', 'private', 'limited'].includes(w));
  const items = reports.map((r) => {
    const company = String(r.company ?? r.business ?? '').trim().slice(0, 200);
    const m = matchDeal(contacts, { ...r, company });
    const options: string[] = [];
    const add = (id: string) => { if (options.length < MATCH_OPTIONS && !options.includes(id)) options.push(id); };
    if (m.deal) add(m.deal.id);
    // When several deals share the website or phone, each of them is an option.
    const site = siteKey(r.website);
    const phone = phoneKey(r.phone);
    if (site || phone) for (const c of contacts) if ((site && siteKey(c.website) === site) || (phone && phoneKey(c.phone) === phone)) add(c.id);
    const key = words(company);
    if (key.length) {
      for (const c of contacts) {
        const name = nameOf(c);
        if (key.every((w) => name.includes(w))) add(c.id);
      }
      for (const c of contacts) if (nameOf(c).includes(key[0])) add(c.id);
    }
    options.forEach((id) => used.add(id));
    return { autoId: m.deal?.id ?? '', autoBy: m.by ?? '', autoReason: m.reason, options };
  });
  return { items, contacts: contacts.filter((c) => used.has(c.id)).map(toCard) };
}
