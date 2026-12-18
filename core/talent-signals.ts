// CxO Signal Matcher (cxo.sixxab.com admin): matches CxO Network members, who applied themselves, to companies that show a
// public hiring signal for a fractional, interim or leadership seat, and lists companies with public layoff notices as
// outplacement prospects for the CxO Network and SIXXAB School.
//
// What it does and what waits for a person:
// - Signals are company-level facts from public sources (job posts on a company's own careers page, WARN notices, news
//   about layoffs). An admin imports them as CSV or adds one by hand. The importer keeps company columns only: people's
//   names, emails, phones and profile links are never read, so no person is scraped or stored.
// - Only leadership titles become hiring signals; a title with no seat (for example "front desk") is skipped.
// - The matcher ranks active members for each hiring signal with the practice ranker (badges, seat, certification,
//   industry, capacity, region) and proposes the top fits. It sends nothing to anyone.
// - Approve is a person's press: it puts the company in the CRM (or links the existing deal) and opens a client need in
//   Practice & coaching with the proposed CxO named in the brief. Offers still go out only on the Offer press there.
// - Add as prospect is a person's press: it puts a layoff company in the CRM with an outplacement note. No outreach.
// - The whole matcher is off until an admin turns it on; while it's off, signals can be loaded and reviewed but no
//   matches are proposed and nothing is written to the CRM or Practice.
// Records are append-only audit events in the network home org, like the rest of the network, so no schema change.
import { addNewContact, loadCrm, splitCsvLine } from './crm.js';
import { NETWORK_INDUSTRIES, NetworkError, loadNetwork, sameClient, type NetworkState } from './network.js';
import { addNeed, loadPractice, modelById, rankForNeed, roleById, type PracticeNeed, type PracticeState, type Ranked } from './practice.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

// ---------- Vocabulary ----------

export const SIGNAL_EVENTS = ['network.signal', 'network.signal_status', 'network.signal_settings', 'network.signal_decision'];
export const SIGNAL_KINDS = ['hiring', 'layoff'] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];
export const SIGNAL_STATUSES = ['new', 'approved', 'prospect', 'dismissed'] as const;
export type SignalStatus = (typeof SIGNAL_STATUSES)[number];
/** What the role in a job post looks like: drives the engagement model of the need it opens. */
export const SIGNAL_MODELS = ['fractional', 'interim', 'advisory', 'full-time'] as const;
export type SignalModel = (typeof SIGNAL_MODELS)[number];

export const MAX_IMPORT_ROWS = 500;
export const MATCHES_PER_SIGNAL = 3;
export const DEFAULT_MIN_SCORE = 40;

export interface TalentSignal {
  id: string; kind: SignalKind; company: string; domain: string; region: 'US' | 'IN' | ''; location: string;
  /** The job title as posted (hiring) or a short description (layoff). */
  title: string;
  /** The fractional seat it maps to (practice role id), or '' when it isn't a leadership seat. */
  role: string; model: SignalModel; industry: string;
  /** Layoffs: people affected, when the source says. */
  headcount: number;
  /** When the source dates it (YYYY-MM-DD), or ''. */
  date: string; source: string; sourceUrl: string; notes: string;
  status: SignalStatus; needId: string | null; dealId: string | null; memberId: string | null; addedAt: string; by: string;
}

export interface SignalDecision { signalId: string; memberId: string; decision: 'approved' | 'skipped'; at: string; by: string }

export interface SignalSettings { enabled: boolean; minScore: number }

export interface SignalsState { settings: SignalSettings; signals: TalentSignal[]; decisions: SignalDecision[] }

// ---------- Title, region and industry reading ----------

// Ordered: the first rule that matches wins, so specific titles come before broad ones.
const ROLE_RULES: [RegExp, string][] = [
  [/\b(chief (ai|artificial intelligence) officer|caio|head of (ai|machine learning|ml)|(vp|vice president),? (of )?(ai|machine learning)|director of (ai|machine learning))\b/i, 'caio'],
  [/\b(chief information security officer|ciso|head of (information )?security|(vp|vice president),? (of )?(information )?security|director of (information )?security)\b/i, 'ciso'],
  [/\b(chief data officer|head of data|(vp|vice president),? (of )?data|director of data|chief digital officer|cdo)\b/i, 'cdo'],
  [/\b(chief technology officer|cto|(vp|vice president),? (of )?engineering|head of engineering|head of technology|(vp|vice president),? (of )?technology|director of engineering)\b/i, 'cto'],
  [/\b(chief information officer|cio|head of it|(vp|vice president),? (of )?(it|information technology)|it director|director of (it|information technology))\b/i, 'cio'],
  [/\b(chief financial officer|cfo|(vp|vice president),? (of )?finance|head of finance|finance director|director of finance|financial controller)\b/i, 'cfo'],
  [/\b(chief marketing officer|cmo|(vp|vice president),? (of )?marketing|head of marketing|marketing director|director of marketing|head of growth|(vp|vice president),? (of )?growth)\b/i, 'cmo'],
  [/\b(chief revenue officer|cro|chief sales officer|(vp|vice president),? (of )?sales|head of sales|sales director|director of sales|head of business development|(vp|vice president),? (of )?business development)\b/i, 'cro'],
  [/\b(chief people officer|chief human resources officer|chro|head of (people|hr|human resources)|(vp|vice president),? (of )?(people|hr|human resources)|hr director|director of (people|hr|human resources))\b/i, 'chro'],
  [/\b(chief product officer|cpo|head of product|(vp|vice president),? (of )?product|director of product)\b/i, 'cpo'],
  [/\b(chief strategy officer|head of strategy|(vp|vice president),? (of )?strategy|director of strategy)\b/i, 'cso'],
  [/\b(chief legal officer|general counsel|clo|head of legal|(vp|vice president),? (of )?legal)\b/i, 'clo'],
  [/\b(chief customer officer|head of customer (success|experience)|(vp|vice president),? (of )?customer (success|experience))\b/i, 'cco'],
  [/\b(chief supply chain officer|head of supply chain|(vp|vice president),? (of )?supply chain|supply chain director|director of supply chain)\b/i, 'scm'],
  [/\b(chief sustainability officer|head of (sustainability|esg)|(vp|vice president),? (of )?(sustainability|esg)|director of (sustainability|esg))\b/i, 'esg'],
  [/\b(chief operating officer|coo|(vp|vice president),? (of )?operations|head of operations|director of operations|operations director)\b/i, 'coo'],
  [/\b(chief executive officer|ceo|general manager|managing director|(?<!vice )president|country manager|country head|business head)\b/i, 'ceo'],
];

/** Maps a job title to a fractional seat, or '' when it isn't a leadership seat. */
export function guessRole(title: string): string {
  const t = ` ${title} `;
  for (const [re, role] of ROLE_RULES) if (re.test(t)) return role;
  return '';
}

export function guessModel(title: string): SignalModel {
  if (/\b(fractional|part[- ]time|\d+ (hours|days) (a|per) week)\b/i.test(title)) return 'fractional';
  if (/\b(interim|contract|temporary|maternity cover|transition)\b/i.test(title)) return 'interim';
  if (/\b(advisor|adviser|advisory|board)\b/i.test(title)) return 'advisory';
  return 'full-time';
}

const US_STATES = new Set('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' '));
const IN_PLACES = /\b(india|bengaluru|bangalore|mumbai|pune|delhi|new delhi|gurugram|gurgaon|noida|hyderabad|chennai|kolkata|ahmedabad|kochi|jaipur|indore|chandigarh|maharashtra|karnataka|telangana|tamil nadu)\b/i;
const US_PLACES = /\b(usa|united states|u\.s\.|remote us|texas|california|new york|florida|illinois|georgia|washington)\b/i;

export function guessRegion(...parts: string[]): 'US' | 'IN' | '' {
  const all = parts.filter(Boolean).join(' ');
  if (/^\s*(in|ind)\s*$/i.test(parts[0] ?? '') || IN_PLACES.test(all)) return 'IN';
  if (/^\s*(us|usa)\s*$/i.test(parts[0] ?? '') || US_PLACES.test(all)) return 'US';
  const code = all.match(/,\s*([A-Z]{2})\b/)?.[1] ?? all.trim().match(/^([A-Z]{2})$/)?.[1];
  if (code && US_STATES.has(code)) return 'US';
  return '';
}

const INDUSTRY_RULES: [RegExp, string][] = [
  [/\b(law|legal|attorney)\b/i, 'legal'],
  [/\b(health|hospital|clinic|medical|dental|pharma|care)\b/i, 'healthcare'],
  [/\b(real estate|property|realty)\b/i, 'real-estate'],
  [/\b(hvac|plumbing|roofing|home services|construction)\b/i, 'home-services'],
  [/\b(retail|e-?commerce|store|consumer|d2c)\b/i, 'retail'],
  [/\b(manufactur|industrial|factory|logistics|automotive)\b/i, 'manufacturing'],
  [/\b(bank|finance|fintech|insurance|lending|payments|capital)\b/i, 'finance'],
  [/\b(hotel|hospitality|restaurant|travel)\b/i, 'hospitality'],
  [/\b(education|school|edtech|university|learning)\b/i, 'education'],
  [/\b(consulting|services|agency|software|saas|technology|it services)\b/i, 'professional-services'],
];

export function guessIndustry(...parts: string[]): string {
  const all = parts.filter(Boolean).join(' ');
  if ((NETWORK_INDUSTRIES as readonly string[]).includes(all.trim().toLowerCase())) return all.trim().toLowerCase();
  for (const [re, ind] of INDUSTRY_RULES) if (re.test(all)) return ind;
  return '';
}

// ---------- Input cleaning ----------

const text = (v: unknown, max: number): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().replace(/\s+/g, ' ').slice(0, max) : '');
const isoDay = (v: unknown): string => {
  const s = text(v, 40);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
  const t = Date.parse(s);
  return s && Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '';
};
const httpsUrl = (v: unknown): string => {
  const s = text(v, 400);
  try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''; } catch { return ''; }
};
const domainOf = (v: unknown): string => {
  const s = text(v, 200).toLowerCase();
  if (!s) return '';
  try { return new URL(s.includes('://') ? s : `https://${s}`).hostname.replace(/^www\./, ''); } catch { return ''; }
};

export interface SignalInput {
  company?: unknown; domain?: unknown; region?: unknown; location?: unknown; title?: unknown; role?: unknown; model?: unknown; industry?: unknown;
  headcount?: unknown; date?: unknown; source?: unknown; sourceUrl?: unknown; notes?: unknown;
}

/** Cleans one signal. Returns a reason instead when the row can't be used. */
export function cleanSignal(kind: SignalKind, input: SignalInput): Omit<TalentSignal, 'id' | 'status' | 'needId' | 'dealId' | 'memberId' | 'addedAt' | 'by'> | { skip: string } {
  if (!(SIGNAL_KINDS as readonly string[]).includes(kind)) return { skip: 'unknown kind' };
  const company = text(input.company, 120);
  if (!company) return { skip: 'no company name' };
  const title = text(input.title, 160);
  const location = text(input.location, 120);
  const pickedRole = roleById(text(input.role, 20).toLowerCase()) ? text(input.role, 20).toLowerCase() : '';
  const role = pickedRole || (kind === 'hiring' ? guessRole(title) : '');
  if (kind === 'hiring' && !role) return { skip: title ? `"${title}" is not a leadership seat` : 'no job title' };
  const model = (SIGNAL_MODELS as readonly string[]).includes(text(input.model, 20).toLowerCase()) ? text(input.model, 20).toLowerCase() as SignalModel : guessModel(title);
  const regionIn = text(input.region, 40);
  const region = (['US', 'IN'] as string[]).includes(regionIn.toUpperCase()) ? regionIn.toUpperCase() as 'US' | 'IN' : guessRegion(regionIn, location);
  const headcount = Math.max(0, Math.min(1_000_000, Math.round(Number(text(input.headcount, 20).replace(/[,\s]/g, '')) || 0)));
  return {
    kind, company, domain: domainOf(input.domain), region, location, title: title || (kind === 'layoff' ? 'Layoff notice' : ''), role, model,
    industry: guessIndustry(text(input.industry, 80)), headcount, date: isoDay(input.date), source: text(input.source, 120),
    sourceUrl: httpsUrl(input.sourceUrl), notes: text(input.notes, 600),
  };
}

const key = (s: Pick<TalentSignal, 'kind' | 'company' | 'role' | 'date'>) =>
  `${s.kind}|${s.company.toLowerCase().replace(/[^a-z0-9]/g, '')}|${s.kind === 'hiring' ? s.role : s.date}`;

// Header names a CSV may use for each field. Columns about people (name, email, phone, linkedin) are never read.
const COLUMNS: Record<keyof SignalInput, string[]> = {
  company: ['company', 'companyname', 'employer', 'organization', 'organisation', 'business'],
  domain: ['domain', 'website', 'companywebsite', 'site'],
  region: ['region', 'country'],
  location: ['location', 'city', 'state', 'citystate', 'county'],
  title: ['title', 'jobtitle', 'role', 'position', 'job', 'description'],
  role: ['seat'],
  model: ['model', 'type', 'employmenttype'],
  industry: ['industry', 'sector'],
  headcount: ['headcount', 'employees', 'employeesaffected', 'affected', 'layoffs', 'count', 'numberofworkers', 'workers'],
  date: ['date', 'posted', 'noticedate', 'receiveddate', 'layoffdate', 'effectivedate'],
  source: ['source'],
  sourceUrl: ['url', 'sourceurl', 'link', 'joburl', 'newsurl'],
  notes: ['notes', 'note', 'details'],
};
const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, '');

export interface ParsedRows { rows: SignalInput[]; ignoredColumns: string[] }

/** Reads CSV (or tab-separated) text with a header row into signal inputs, keeping company-level columns only. */
export function parseSignalCsv(textIn: string): ParsedRows {
  const lines = String(textIn ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new NetworkError('Paste a header row and at least one row');
  const tabbed = lines[0].includes('\t');
  const split = (l: string) => (tabbed ? l.split('\t').map((c) => c.trim()) : splitCsvLine(l.trim()));
  const header = split(lines[0]).map(norm);
  const at: Partial<Record<keyof SignalInput, number>> = {};
  for (const [field, names] of Object.entries(COLUMNS) as [keyof SignalInput, string[]][]) {
    const i = header.findIndex((h, idx) => names.includes(h) && !Object.values(at).includes(idx));
    if (i >= 0) at[field] = i;
  }
  if (at.company === undefined) throw new NetworkError('The header needs a Company column');
  const used = new Set(Object.values(at));
  const ignoredColumns = split(lines[0]).filter((_, i) => !used.has(i));
  const rows = lines.slice(1, MAX_IMPORT_ROWS + 1).map((l) => {
    const cells = split(l);
    const row: SignalInput = {};
    for (const [field, i] of Object.entries(at) as [keyof SignalInput, number][]) row[field] = cells[i] ?? '';
    return row;
  });
  return { rows, ignoredColumns };
}

// ---------- Reducer ----------

export function computeSignals(events: AuditEvent[]): SignalsState {
  const s: SignalsState = { settings: { enabled: false, minScore: DEFAULT_MIN_SCORE }, signals: [], decisions: [] };
  const byId = new Map<string, TalentSignal>();
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    switch (e.action) {
      case 'network.signal_settings':
        if (typeof d.enabled === 'boolean') s.settings.enabled = d.enabled;
        if (Number.isFinite(d.minScore)) s.settings.minScore = d.minScore;
        break;
      case 'network.signal':
        for (const sig of (Array.isArray(d.signals) ? d.signals : []) as TalentSignal[]) if (sig?.id) byId.set(sig.id, { ...sig });
        break;
      case 'network.signal_status': {
        const sig = byId.get(d.signalId);
        if (sig && (SIGNAL_STATUSES as readonly string[]).includes(d.status)) {
          sig.status = d.status;
          if (d.needId !== undefined) sig.needId = d.needId;
          if (d.dealId !== undefined) sig.dealId = d.dealId;
          if (d.memberId !== undefined) sig.memberId = d.memberId;
        }
        break;
      }
      case 'network.signal_decision':
        if (d.signalId && d.memberId) s.decisions.push({ signalId: d.signalId, memberId: d.memberId, decision: d.decision === 'approved' ? 'approved' : 'skipped', at: e.at, by: e.actor });
        break;
    }
  }
  s.signals = [...byId.values()];
  return s;
}

export async function loadSignals(store: Store, orgId: string): Promise<SignalsState> {
  return computeSignals(await store.listAuditByActions(orgId, SIGNAL_EVENTS));
}

async function record(store: Store, orgId: string, by: string, action: string, detail: Record<string, unknown>) {
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action, taskId: null, detail });
}

// ---------- Writes ----------

export interface ImportResult { added: number; duplicates: number; skipped: { row: number; company: string; reason: string }[]; ignoredColumns: string[] }

/** Imports signals of one kind from CSV text. Rows already loaded (same company and seat, or same layoff date) are skipped. */
export async function importSignals(store: Store, orgId: string, kind: SignalKind, csv: string, by: string): Promise<ImportResult> {
  if (!(SIGNAL_KINDS as readonly string[]).includes(kind)) throw new NetworkError('Pick hiring or layoff signals');
  const { rows, ignoredColumns } = parseSignalCsv(csv);
  const state = await loadSignals(store, orgId);
  const seen = new Set(state.signals.map(key));
  const out: TalentSignal[] = [];
  const skipped: ImportResult['skipped'] = [];
  let duplicates = 0;
  rows.forEach((r, i) => {
    const c = cleanSignal(kind, r);
    if ('skip' in c) { skipped.push({ row: i + 2, company: text(r.company, 120), reason: c.skip }); return; }
    const k = key(c);
    if (seen.has(k)) { duplicates++; return; }
    seen.add(k);
    out.push({ id: newId(), ...c, status: 'new', needId: null, dealId: null, memberId: null, addedAt: nowIso(), by });
  });
  if (out.length) await record(store, orgId, by, 'network.signal', { signals: out, summary: `Loaded ${out.length} ${kind} signal${out.length === 1 ? '' : 's'}` });
  return { added: out.length, duplicates, skipped: skipped.slice(0, 50), ignoredColumns };
}

export async function addSignal(store: Store, orgId: string, kind: SignalKind, input: SignalInput, by: string): Promise<TalentSignal> {
  const c = cleanSignal(kind, input);
  if ('skip' in c) throw new NetworkError(c.skip.replace(/^./, (x) => x.toUpperCase()));
  const state = await loadSignals(store, orgId);
  if (state.signals.some((s) => key(s) === key(c) && s.status !== 'dismissed')) throw new NetworkError('This signal is already on the list');
  const sig: TalentSignal = { id: newId(), ...c, status: 'new', needId: null, dealId: null, memberId: null, addedAt: nowIso(), by };
  await record(store, orgId, by, 'network.signal', { signals: [sig], summary: `Added ${kind} signal: ${sig.company}` });
  return sig;
}

export async function saveSignalSettings(store: Store, orgId: string, input: { enabled?: unknown; minScore?: unknown }, by: string): Promise<SignalSettings> {
  const cur = (await loadSignals(store, orgId)).settings;
  const next: SignalSettings = {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : cur.enabled,
    minScore: Number.isFinite(Number(input.minScore)) && input.minScore !== undefined && input.minScore !== '' ? Math.round(Math.min(90, Math.max(0, Number(input.minScore)))) : cur.minScore,
  };
  await record(store, orgId, by, 'network.signal_settings', { ...next, summary: `Signal matcher ${next.enabled ? 'on' : 'off'} (lowest fit ${next.minScore})` });
  return next;
}

function findSignal(state: SignalsState, signalId: string): TalentSignal {
  const sig = state.signals.find((s) => s.id === signalId);
  if (!sig) throw new NetworkError('Signal not found');
  return sig;
}

export async function setSignalStatus(store: Store, orgId: string, signalId: string, status: 'new' | 'dismissed', by: string): Promise<void> {
  const sig = findSignal(await loadSignals(store, orgId), signalId);
  if (!['new', 'dismissed'].includes(status)) throw new NetworkError('A signal can only be dismissed or reopened');
  if (sig.status === 'approved' || sig.status === 'prospect') throw new NetworkError('This signal is already in the CRM; close it there instead');
  await record(store, orgId, by, 'network.signal_status', { signalId, status, summary: `${sig.company}: ${status === 'new' ? 'reopened' : 'dismissed'}` });
}

export async function skipMatch(store: Store, orgId: string, signalId: string, memberId: string, by: string): Promise<void> {
  const sig = findSignal(await loadSignals(store, orgId), signalId);
  await record(store, orgId, by, 'network.signal_decision', { signalId, memberId, decision: 'skipped', summary: `Skipped a match for ${sig.company}` });
}

/** The pseudo-need the practice ranker scores members against for a hiring signal. */
export function signalNeed(sig: TalentSignal): PracticeNeed {
  const modelId = sig.model === 'full-time' ? 'interim' : sig.model;
  const model = modelById(modelId) ?? modelById('fractional')!;
  return {
    id: `signal:${sig.id}`, title: `${roleById(sig.role)?.title ?? 'Leader'} for ${sig.company}`, client: sig.company, dealId: sig.dealId, leadId: null, role: sig.role,
    model: model.id, monthlyFeeUsd: model.minUsd, months: 6, industry: sig.industry, region: sig.region, brief: '', startBy: '', source: 'sixxab', sourcedBy: null,
    preferredMemberId: null, status: 'open', requestId: null, offeredTo: null, offeredAt: null, createdAt: sig.addedAt, by: sig.by,
  };
}

export interface SignalProposal { signal: TalentSignal; candidates: Ranked[]; nearMisses: Ranked[] }

/** The matcher: for each new hiring signal, the top eligible members at or above the lowest fit, minus ones a person skipped. */
export function proposeMatches(state: SignalsState, net: Pick<NetworkState, 'members' | 'offers' | 'requests'>, practice: PracticeState): SignalProposal[] {
  const skipped = new Set(state.decisions.filter((d) => d.decision === 'skipped').map((d) => `${d.signalId}|${d.memberId}`));
  return state.signals.filter((s) => s.kind === 'hiring' && s.status === 'new' && s.role).map((signal) => {
    const ranked = rankForNeed(signalNeed(signal), net, practice).filter((r) => !skipped.has(`${signal.id}|${r.memberId}`));
    return {
      signal,
      candidates: ranked.filter((r) => r.eligible && r.score >= state.settings.minScore).slice(0, MATCHES_PER_SIGNAL),
      nearMisses: ranked.filter((r) => !r.eligible || r.score < state.settings.minScore).slice(0, 2),
    };
  });
}

const signalBrief = (sig: TalentSignal, cxo: string | null) => [
  `Hiring signal: ${sig.company} posted "${sig.title}"${sig.date ? ` on ${sig.date}` : ''}${sig.source ? ` (${sig.source})` : ''}.`,
  sig.model === 'full-time' ? 'They posted a full-time role; pitch an interim or fractional seat while they search.' : `They asked for a ${sig.model} seat.`,
  cxo ? `Proposed CxO from the matcher: ${cxo}.` : '',
  'Confirm the role is still open and find the hiring manager on their own site before any outreach.',
].filter(Boolean).join(' ');

/**
 * A person's Approve press on a proposed match: puts the company in the CRM (or reuses its deal) and opens a client need
 * in Practice & coaching naming the proposed CxO. No offer, email or message goes out; the Offer press there does that.
 */
export async function approveMatch(store: Store, orgId: string, signalId: string, memberId: string, by: string): Promise<{ needId: string; dealId: string }> {
  const [state, net, practice] = await Promise.all([loadSignals(store, orgId), loadNetwork(store, orgId), loadPractice(store, orgId)]);
  if (!state.settings.enabled) throw new NetworkError('The signal matcher is off. Turn it on in its settings first.');
  const sig = findSignal(state, signalId);
  if (sig.kind !== 'hiring') throw new NetworkError('Only hiring signals are matched to CxOs');
  if (sig.status !== 'new') throw new NetworkError(`This signal is already ${sig.status}`);
  const r = rankForNeed(signalNeed(sig), net, practice).find((x) => x.memberId === memberId);
  if (!r) throw new NetworkError('Pick an active member');
  if (!r.eligible) throw new NetworkError(`${r.name} can't take this seat: ${r.blocked}`);
  const crm = await loadCrm(store, orgId);
  const existing = crm.contacts.find((c) => c.stage !== 'lost' && sameClient(c.company || c.name, sig.company));
  const model = signalNeed(sig).model;
  const fee = modelById(model)!.minUsd;
  const dealId = existing?.id ?? await addNewContact(store, orgId, {
    name: sig.company, company: sig.company, source: 'other', sourceDetail: `Hiring signal: ${sig.title}`.slice(0, 200), value: fee * 6,
    website: sig.domain ? `https://${sig.domain}` : '', city: sig.location, notes: signalBrief(sig, null), nextStep: 'Confirm the role is still open and who is hiring',
    checkFirst: 'Public hiring signal only. Confirm on their site before outreach.',
  }, by, `Hiring signal: ${sig.company} (${roleById(sig.role)?.title})`);
  const need = await addNeed(store, orgId, {
    client: sig.company, dealId, role: sig.role, model, monthlyFeeUsd: fee, months: 6, industry: sig.industry, region: sig.region, brief: signalBrief(sig, r.name),
  }, by);
  await record(store, orgId, by, 'network.signal_decision', { signalId, memberId, decision: 'approved', summary: `Approved ${r.name} for ${sig.company}` });
  await record(store, orgId, by, 'network.signal_status', { signalId, status: 'approved', needId: need.id, dealId, memberId, summary: `${sig.company}: need opened for ${r.name}` });
  return { needId: need.id, dealId };
}

/** A person's press on a layoff signal: puts the company in the CRM as an outplacement prospect for CxO and School. */
export async function addOutplacementProspect(store: Store, orgId: string, signalId: string, by: string): Promise<{ dealId: string }> {
  const state = await loadSignals(store, orgId);
  if (!state.settings.enabled) throw new NetworkError('The signal matcher is off. Turn it on in its settings first.');
  const sig = findSignal(state, signalId);
  if (sig.kind !== 'layoff') throw new NetworkError('Only layoff signals become outplacement prospects');
  if (sig.status !== 'new') throw new NetworkError(`This signal is already ${sig.status}`);
  const crm = await loadCrm(store, orgId);
  const existing = crm.contacts.find((c) => c.stage !== 'lost' && sameClient(c.company || c.name, sig.company));
  const note = `Layoff signal: ${sig.headcount ? `${sig.headcount} roles` : 'roles cut'}${sig.date ? ` (${sig.date})` : ''}${sig.source ? `, ${sig.source}` : ''}. Offer: outplacement for affected leaders through the CxO Network (free founding membership) and SIXXAB School. Confirm an HR or people leader on their own site before any outreach.`;
  const dealId = existing?.id ?? await addNewContact(store, orgId, {
    name: sig.company, company: sig.company, source: 'other', sourceDetail: `Layoff signal${sig.source ? `: ${sig.source}` : ''}`.slice(0, 200),
    website: sig.domain ? `https://${sig.domain}` : '', city: sig.location, notes: note, nextStep: 'Find the HR or people leader on their site',
    checkFirst: 'Public layoff notice only. Be respectful; offer help, not a pitch.',
  }, by, `Outplacement prospect: ${sig.company}`);
  await record(store, orgId, by, 'network.signal_status', { signalId, status: 'prospect', dealId, summary: `${sig.company}: outplacement prospect` });
  return { dealId };
}

// ---------- Views ----------

export interface AdminSignals {
  settings: SignalSettings;
  metrics: { hiring: number; layoff: number; newHiring: number; newLayoff: number; approved: number; prospects: number; proposals: number; activeMembers: number; waitingApplicants: number };
  proposals: SignalProposal[];
  hiring: TalentSignal[];
  layoffs: TalentSignal[];
}

export function adminSignals(state: SignalsState, net: NetworkState, practice: PracticeState): AdminSignals {
  const hiring = state.signals.filter((s) => s.kind === 'hiring');
  const layoffs = state.signals.filter((s) => s.kind === 'layoff');
  const proposals = state.settings.enabled ? proposeMatches(state, net, practice) : [];
  const newest = (a: TalentSignal, b: TalentSignal) => (b.date || b.addedAt).localeCompare(a.date || a.addedAt);
  return {
    settings: state.settings,
    metrics: {
      hiring: hiring.length, layoff: layoffs.length, newHiring: hiring.filter((s) => s.status === 'new').length, newLayoff: layoffs.filter((s) => s.status === 'new').length,
      approved: hiring.filter((s) => s.status === 'approved').length, prospects: layoffs.filter((s) => s.status === 'prospect').length,
      proposals: proposals.reduce((n, p) => n + p.candidates.length, 0),
      activeMembers: net.members.filter((m) => m.status === 'active').length, waitingApplicants: net.members.filter((m) => m.status === 'applied').length,
    },
    proposals: proposals.sort((a, b) => (b.candidates[0]?.score ?? 0) - (a.candidates[0]?.score ?? 0)),
    hiring: hiring.sort(newest).slice(0, 300),
    layoffs: layoffs.sort((a, b) => b.headcount - a.headcount || newest(a, b)).slice(0, 300),
  };
}

export const SIGNAL_VOCAB = { kinds: SIGNAL_KINDS, statuses: SIGNAL_STATUSES, models: SIGNAL_MODELS, maxImportRows: MAX_IMPORT_ROWS, matchesPerSignal: MATCHES_PER_SIGNAL };
