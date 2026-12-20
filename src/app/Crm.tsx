// CRM tab: pipeline board, contacts and deals by stage with their lead research, CSV import, the lead
// generation agents (ICP, prospects, scoring, outreach drafts, CRM Sync) and agent follow-ups.
import React, { useEffect, useState } from 'react';
import { Spinner } from './ui';
import { useLoad } from './useLoad';
import { AgentRun, money, usePost } from './AgentRun';
import { DealPanel } from './DealPanel';
import type { Meddic } from '../../core/gtm';
import { ApolloSearch } from './ApolloSearch';
import { api } from '../lib/auth';
import { fileToCsv } from '../lib/sheet';
import { CustomerPage, STAGES, stageName, webHref, type Contact } from './Customer';
import { LeadAgents, type LeadgenState } from './LeadAgents';
import { SalesFlow } from './SalesFlow';
import { Fold, reveal } from './Fold';
import { ResearchMapper, type ResearchMatches } from './ResearchMapper';
import { Appointments } from './Appointments';
import { OneClickOutreach } from './OneClickOutreach';
import { Calling } from './Calling';
import { RESEARCH_SCORER, type ResearchImpact } from '../../core/research-score';
import type { OriginPipeline } from '../../core/channels';
import { researchGoal } from '../../core/research';
import { ALL_LINES } from '../../core/business-line';
import type { FlowOrg, FlowStage, NextAction } from '../../core/salesflow-state';
import type { ResearchImportSummary } from '../../core/research-state';

/** One page of the CRM, as GET /api/crm answers (core/crm-view.ts): counts over every contact, and only some contacts. */
interface CrmState extends LeadgenState {
  flowOrg: FlowOrg; flowCounts: Record<FlowStage, number>; nextActions: NextAction[]; actionTotal: number; actionsByStage: Record<FlowStage, number>;
  pipeline: Record<string, number>; totals: { open: number; openValue: number; won: number; wonValue: number; winRate: number | null; followUps: number }; followUpGoal: string; newLeads?: number; speedGoal?: string;
  lines: { line: string; count: number }[];
  view: { line: string; show: string; page: number; cards: number; q: string };
  counts: { open: number; all: number; researched: number; stages: Record<string, number> };
  board: { stage: string; count: number; cards: Contact[] }[];
  list: { rows: Contact[]; total: number; page: number; pages: number };
  related: Contact[];
  impact: ResearchImpact; origin: OriginPipeline; reviewGoal: string;
}
const CARDS_STEP = 25;
const CARDS_MAX = 200;

/** The customer page loads its one contact in full, with its history, so the CRM page never has to carry every history. */
function CustomerLoader({ id, section, back, goApprovals, reloadCrm }: { id: string; section?: string; back: () => void; goApprovals: () => void; reloadCrm: () => void }) {
  const { data, error, reload } = useLoad<{ contact: Contact; actions: NextAction[]; admin?: boolean }>(`/api/crm?contact=${encodeURIComponent(id)}`);
  const loaded = !!data;
  useEffect(() => {
    if (loaded && section) setTimeout(() => document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }, [loaded, section]);
  const again = () => { void reload(); reloadCrm(); };
  const { busy, msg, post } = usePost('/api/crm', again);
  if (error) return <div className="stack"><p className="error">{error}</p><div><button type="button" className="btn-ghost" onClick={back}>Back to the CRM</button></div></div>;
  if (!data) return <Spinner label="Loading the customer…" />;
  return <CustomerPage key={data.contact.id} c={data.contact} busy={!!busy} msg={msg} post={post} back={back} goApprovals={goApprovals} reload={again} admin={!!data.admin} actions={data.actions} />;
}

/** Everything the lead research recorded about a business, shown when a deal is opened. */
export function LeadDetails({ c }: { c: Contact }) {
  const facts: [string, React.ReactNode][] = [
    ['Rank', c.rank ?? ''], ['Niche', c.niche], ['City', c.city],
    ['Website', c.website ? <a href={webHref(c.website)} target="_blank" rel="noopener noreferrer">{c.website}</a> : ''],
    ['Phone', c.phone], ['Size', c.size], ['Decision maker', [c.name, c.title].filter(Boolean).join(', ')],
    ['Deal size', c.dealTier], ['Ease of win', c.ease], ['Source', c.sourceDetail || c.source],
  ];
  const long: [string, string | undefined][] = [['Why they fit', c.whyFit], ['Agent to pitch', c.pitch], ['Check before outreach', c.checkFirst], ['Notes', c.notes]];
  return (
    <div className="stack-sm lead-details">
      <strong>Lead research</strong>
      <dl className="lead-facts">{facts.filter(([, v]) => v !== '' && v != null).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {long.filter(([, v]) => v).map(([k, v]) => <p key={k} className="small"><span className="muted">{k}: </span>{v}</p>)}
    </div>
  );
}

type Open = (c: Contact, section?: string) => void;

/** On each board card: run the Business Research agent for this deal, or open its report. Nothing is sent. */
function BoardResearch({ c, open, reload }: { c: Contact; open: Open; reload: () => void }) {
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (c.stage === 'lost') return null;
  if (c.researchReport) return <div className="board-research"><span className="pill pill-done">Researched</span><button type="button" className="btn-mini" onClick={() => open(c, 'research-and-proposal')}>See report</button></div>;
  if (c.stage === 'won') return null;
  async function go() {
    setRunning(true);
    setErr(null);
    try {
      await api('/api/agents', { method: 'POST', body: JSON.stringify({ goal: researchGoal(c.id), agentId: 'business-research', contactId: c.id }) });
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The research could not run.');
    } finally {
      setRunning(false);
    }
  }
  return (
    <div className="board-research">
      <button type="button" className="btn-mini" disabled={running} onClick={go} title="Public pages only, up to eight web searches. Nothing is sent.">{running ? <Spinner label="Researching…" /> : 'Research this business'}</button>
      {err && <span className="error small" role="alert">{err}</span>}
    </div>
  );
}

/** Pipeline board: one column per stage, a card per deal, moved with its stage menu. */
export function Board({ columns, busy, move, open, reload }: { columns: CrmState['board']; busy: boolean; move: (c: Contact, stage: string) => void; open: Open; reload: () => void }) {
  return (
    <div className="board" role="list" aria-label="Pipeline board">
      {STAGES.map((s) => {
        const col = columns.find((x) => x.stage === s);
        const list = col?.cards ?? [];
        const count = col?.count ?? 0;
        return (
          <div key={s} className="board-col" role="listitem">
            <div className="board-head"><strong>{stageName(s)}</strong><span className="muted small">{count > list.length ? `${list.length} of ${count.toLocaleString()}` : count}</span></div>
            <div className="board-cards">
              {list.length === 0 ? <p className="muted small">Nothing here.</p> : list.map((c) => (
                <div key={c.id} className="board-card">
                  <button type="button" className="board-open" aria-label={`Open ${c.company || c.name}`} onClick={() => open(c)}>
                    <span className="row-between" style={{ width: '100%' }}><strong className="small">{c.company || c.name}</strong>{c.rank ? <span className="muted small">#{c.rank}</span> : null}</span>
                    {c.company && c.name !== c.company ? <span className="small">{c.name}</span> : null}
                    {(c.niche || c.city) && <span className="muted small">{[c.niche, c.city].filter(Boolean).join(' · ')}</span>}
                    {(c.dealTier || c.ease || c.value > 0) && <span className="muted small">{[c.value > 0 && money(c.value), c.dealTier && `Deal ${c.dealTier}`, c.ease && `Win ${c.ease}`].filter(Boolean).join(' · ')}</span>}
                    {(c.leadScore || c.sequence) && <span className="muted small">{[c.leadScore && `Score ${c.leadScore.score} ${c.leadScore.grade}`, c.sequence && `Outreach ${c.sequence.steps.filter((x) => x.sentAt).length}/${c.sequence.steps.length} sent`].filter(Boolean).join(' · ')}</span>}
                    <span className="muted small">Tap to open the full record</span>
                  </button>
                  <BoardResearch c={c} open={open} reload={reload} />
                  <select aria-label={`Move ${c.name}`} value={c.stage} disabled={busy} onChange={(e) => move(c, e.target.value)}>{STAGES.map((x) => <option key={x} value={x}>{stageName(x)}</option>)}</select>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
const SOURCES = ['website', 'referral', 'linkedin', 'whatsapp', 'walk-in', 'event', 'social', 'ads', 'phone', 'email', 'other'];
const ENQUIRY_CHANNELS: [string, string][] = [['call', 'Phone call'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['walk-in', 'Walk-in'], ['chat', 'Website chat']];
const NO_ENQUIRY = { channel: 'call', name: '', phone: '', email: '', message: '', when: 'Any time', spoke: false };

/**
 * Log an enquiry that came by phone, WhatsApp, email, chat or in person. It lands as a new lead with its source, exactly as
 * the lead form and the 24/7 attendant's webhook do, and the sales flow then asks for a call-back or a reply. Nothing is sent.
 */
function LogEnquiry({ busy, post }: { busy: boolean; post: (k: string, b: Record<string, unknown>) => Promise<boolean> }) {
  const [e, setE] = useState(NO_ENQUIRY);
  const [done, setDone] = useState('');
  const set = (k: keyof typeof NO_ENQUIRY) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setE({ ...e, [k]: ev.target.type === 'checkbox' ? (ev.target as HTMLInputElement).checked : ev.target.value });
  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setDone('');
    const ok = await post('inbound', { action: 'inbound', spoke: e.spoke, enquiry: { channel: e.channel, name: e.name, phone: e.phone, email: e.email, message: e.message, when: e.when } });
    if (ok) { setDone(`Saved ${e.name || 'the enquiry'} as a new lead. It is at the top of the sales flow.`); setE({ ...NO_ENQUIRY, channel: e.channel }); }
  }
  return (
    <Fold id="log-enquiry" title="Log an enquiry" hint="a call, WhatsApp, email or walk-in">
      <p className="muted small">For enquiries that didn't come through your lead form. It joins the CRM as a new lead with its source, and the sales flow asks you to call back or reply. The 24/7 attendant adds enquiries the same way once it is connected.</p>
      <form className="grid2" onSubmit={save}>
        <label className="field"><span>How they got in touch</span><select value={e.channel} onChange={set('channel')}>{ENQUIRY_CHANNELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="field"><span>Name</span><input value={e.name} maxLength={120} onChange={set('name')} placeholder="If they gave it" /></label>
        <label className="field"><span>Phone</span><input type="tel" value={e.phone} maxLength={20} onChange={set('phone')} placeholder="With the country code, e.g. +91" /></label>
        <label className="field"><span>Email</span><input type="email" value={e.email} maxLength={200} onChange={set('email')} /></label>
        <label className="field mk-wide"><span>What they asked <span className="muted small">· for a clinic, leave out medical details: only the best time to call is kept</span></span><textarea rows={2} value={e.message} maxLength={1000} onChange={set('message')} /></label>
        <label className="field"><span>Best time to call</span><select value={e.when} onChange={set('when')}>{['Morning', 'Afternoon', 'Evening', 'Any time'].map((t) => <option key={t}>{t}</option>)}</select></label>
        {e.channel !== 'walk-in' && <label className="check small"><input type="checkbox" checked={e.spoke} onChange={set('spoke')} /> I already spoke with them</label>}
        <div className="row-end mk-wide"><button type="submit" className="btn-primary" disabled={busy}>Save the enquiry</button></div>
      </form>
      {done && <p className="notice" role="status">{done}</p>}
    </Fold>
  );
}
const EMPTY = { name: '', company: '', email: '', phone: '', source: 'website', value: '', nextStep: '' };
const since = (iso: string | null) => (iso ? `${Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 864e5))}d ago` : 'never');

export function Crm({ goApprovals }: { goApprovals: () => void }) {
  const [filter, setFilterState] = useState('open');
  const [line, setLineState] = useState(ALL_LINES);
  const [page, setPage] = useState(1);
  const [cards, setCards] = useState(CARDS_STEP);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const query = new URLSearchParams({ line, show: filter, page: String(page), cards: String(cards), ...(q ? { q } : {}) });
  const { data, error, reload } = useLoad<{ crm: CrmState; apollo?: boolean; admin?: boolean }>(`/api/crm?${query}`);
  const { busy, msg, post } = usePost('/api/crm', reload);
  const setFilter = (v: string) => { setFilterState(v); setPage(1); };
  const setLine = (v: string) => { setLineState(v); setPage(1); setCards(CARDS_STEP); };
  const [f, setF] = useState(EMPTY);
  const [csv, setCsv] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [fileName, setFileName] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerSection, setCustomerSection] = useState<string | undefined>(undefined);
  const [researchFile, setResearchFile] = useState<{ name: string; json: string; count: number; reports: Record<string, unknown>[]; matches: ResearchMatches } | null>(null);
  const [importingResearch, setImportingResearch] = useState(false);
  const [researchMsg, setResearchMsg] = useState<{ ok: boolean; text: string; lines: string[] } | null>(null);
  async function importResearchFile(deals: Record<string, string>, fill: Record<string, string[]>): Promise<void> {
    if (!researchFile) return;
    setImportingResearch(true);
    setResearchMsg(null);
    try {
      const r = await api<ResearchImportSummary>('/api/crm', { method: 'POST', body: JSON.stringify({ action: 'import_research', json: researchFile.json, deals, fill }) });
      const notPlaced = r.reports - r.matched - r.skipped;
      const parts = [
        `Attached research to ${r.researchSaved} customer${r.researchSaved === 1 ? '' : 's'}`,
        r.proposalsSaved ? `proposal drafts to ${r.proposalsSaved}` : '',
        r.detailsFilled ? `copied ${r.detailsFilled} detail${r.detailsFilled === 1 ? '' : 's'} onto their records` : '',
        r.unchanged ? `${r.unchanged} already had this research` : '',
        r.skipped ? `${r.skipped} skipped` : '',
        notPlaced ? `${notPlaced} not placed` : '',
      ].filter(Boolean);
      const moved = r.scored ? ` Scored ${r.scored} researched lead${r.scored === 1 ? '' : 's'} from the research with no agent run: ${r.workNow} worth working now${r.workNow ? ' moved on (send the proposal next)' : ''}${r.scored - r.workNow ? `, ${r.scored - r.workNow} scored under 60 stay in Qualify` : ''}.` : '';
      const lines = r.results.filter((x) => x.filled.length || x.reason).map((x) => `${x.dealName || x.company}: ${[x.filled.length ? `copied ${x.filled.join(', ').toLowerCase()}` : '', x.reason].filter(Boolean).join('; ')}`);
      setResearchMsg({ ok: r.matched > 0 || r.skipped > 0, text: `${parts.join(', ')}.${moved} No contacts were added and nothing was sent.`, lines });
      setResearchFile(null);
      reload();
    } catch (e) {
      setResearchMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not import the research.', lines: [] });
    } finally {
      setImportingResearch(false);
    }
  }
  async function importCsv(text: string): Promise<boolean> {
    setImporting(true);
    setImportMsg(null);
    try {
      const r = await api<{ added: number; skipped: number; duplicates?: number; updated?: number; held?: number }>('/api/crm', { method: 'POST', body: JSON.stringify({ action: 'import', csv: text }) });
      const summary = `Added ${r.added} contact${r.added === 1 ? '' : 's'}${r.updated ? `, filled in details for ${r.updated}` : ''}${r.duplicates ? `, ${r.duplicates} already in the CRM` : ''}${r.skipped ? `, ${r.skipped} row${r.skipped === 1 ? '' : 's'} skipped` : ''}${r.held ? `, ${r.held} left out because they came to you through SIXXAB (your partner terms)` : ''}.`;
      setImportMsg({ ok: r.added > 0 || !!r.duplicates || !!r.updated, text: r.added === 0 && !r.duplicates && !r.updated ? `${summary} No row had a name or business we could read. Check the first row holds the column headers.` : summary });
      reload();
      return r.added > 0 || !!r.duplicates || !!r.updated;
    } catch (e) {
      setImportMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not import the list.' });
      return false;
    } finally {
      setImporting(false);
    }
  }
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner label="Loading your CRM…" />;
  const { crm } = data;
  const t = crm.totals;
  const openCustomer = (c: Contact, section?: string) => {
    setCustomerId(c.id);
    setCustomerSection(section);
    window.scrollTo?.({ top: 0 });
  };
  if (customerId) return <CustomerLoader key={customerId} id={customerId} section={customerSection} back={() => setCustomerId(null)} goApprovals={goApprovals} reloadCrm={reload} />;
  const impact = crm.impact;
  const counts = crm.counts;
  // The deals this page carries: the board's cards, the list's rows and the ones the next actions name.
  const known = new Map<string, Contact>();
  for (const x of [...crm.board.flatMap((b) => b.cards), ...crm.list.rows, ...crm.related]) known.set(x.id, x);
  const flow = { ...crm, contacts: [...known.values()] };
  const lineOpen = counts.open;
  const linePick = (
    <label className="field line-filter"><span>Business line</span>
      <select aria-label="Business line" value={line} onChange={(e) => setLine(e.target.value)}>
        <option value={ALL_LINES}>All lines ({crm.total.toLocaleString()})</option>
        {crm.lines.map((r) => <option key={r.line} value={r.line}>{r.line} ({r.count.toLocaleString()})</option>)}
      </select>
    </label>
  );
  const shown = crm.list.rows;
  const moreCards = crm.board.some((b) => b.count > b.cards.length) && cards < CARDS_MAX;

  return (
    <div className="stack">
      <SalesFlow crm={flow} busy={!!busy} post={post} reload={reload} goApprovals={goApprovals} open={openCustomer} admin={data.admin} />
      {msg && <p className="error" role="alert">{msg}</p>}
      <h2 className="crm-step"><span>1</span>Find and research leads<small>Who to sell to, new prospects, imports and research</small></h2>
      <LeadAgents part="find" crm={crm} busy={!!busy} post={post} reload={reload} goApprovals={goApprovals} />
      {data.apollo && <ApolloSearch onImported={reload} />}
      <Fold id="import" title="Import leads and research" hint={impact.researched ? `${impact.researched} researched · ${impact.workNow} moved on to Outreach` : 'Excel, CSV or a research file'}>
        {impact.researched > 0 && (
          <div className="research-impact" id="research-impact">
            <h3>What the research has done</h3>
            <div className="cost-tiles">
              <div><span className="muted small">Researched leads</span><strong>{impact.researched}</strong><span className="muted small">{impact.imported === impact.researched ? 'all from research files' : `${impact.imported} from research files`}</span></div>
              <div><span className="muted small">Details copied</span><strong>{impact.detailsCopied}</strong><span className="muted small">onto customer records</span></div>
              <div><span className="muted small">Moved on</span><strong>{impact.workNow}</strong><span className="muted small">{impact.scored ? `of ${impact.scored} scored, now in Outreach` : 'none scored yet'}</span></div>
              <div><span className="muted small">Agent runs not needed</span><strong>{impact.agentRunsSaved}</strong><span className="muted small">research, scoring and proposals</span></div>
            </div>
            <p className="muted small">{impact.proposals} proposal draft{impact.proposals === 1 ? '' : 's'} wait for you to edit and send. Researched leads are scored from their research with no agent run and no tokens used ({RESEARCH_SCORER.toLowerCase()} shows as the scorer). Those scoring 60 or more with a proposal draft move to Outreach; the rest stay in Qualify, as does a lead whose proposal shows no net gain for them.</p>
            <div className="row-end">
              <button type="button" className="btn-ghost" onClick={() => { setFilter('researched'); reveal('contacts'); }}>Show researched leads</button>
              {impact.waiting > 0 && <button type="button" className="btn-primary" disabled={!!busy} onClick={() => post('research_advance', { action: 'research_advance' })}>Move {impact.waiting} researched lead{impact.waiting === 1 ? '' : 's'} on</button>}
            </div>
          </div>
        )}
        <div className="grid2 import-grid">
          <div className="import-box" id="import-list">
            <h3>1. Import a list</h3>
            <p className="muted small">Your lead sheet as an Excel (.xlsx) or CSV file, or rows pasted from a spreadsheet. Adds each lead as a deal.</p>
            <details><summary className="small">Which columns are kept</summary><p className="muted small">Columns are matched by their header, so a lead sheet with Rank, Business, Niche, City, Website, Main phone, Size, Decision maker, Deal size, Ease of win, Why they fit, Agent to pitch, Source and Check before outreach keeps every column, and Pain points, Offer, Outreach angle and Research columns are kept too. Importing a list again never duplicates anyone: it only fills in details a customer is missing.</p></details>
            <label className="field"><span>Choose a file</span><input type="file" accept=".xlsx,.csv,.tsv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setImportMsg(null);
              try {
                const text = await fileToCsv(file);
                setCsv(text);
                setFileName(file.name);
                const rows = text.split(/\r?\n/).filter((l) => l.trim()).length;
                setImportMsg({ ok: true, text: `Loaded ${file.name}: ${Math.max(0, rows - 1)} rows under the header. Press Import to add them.` });
              } catch (err) {
                setImportMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not read that file.' });
              }
            }} /></label>
            <textarea aria-label="Contacts CSV" rows={4} value={csv} onChange={(e) => { setCsv(e.target.value); setFileName(''); }} placeholder="Or paste rows here, header row first" />
            <div className="row-end"><button type="button" className={csv.trim() ? 'btn-primary' : 'btn-ghost'} disabled={!!busy || importing || !csv.trim()} onClick={async () => { if (await importCsv(csv)) { setCsv(''); setFileName(''); } }}>{importing ? <Spinner label="Importing…" /> : fileName ? `Import ${fileName}` : 'Import'}</button></div>
            {importMsg && <p className={importMsg.ok ? 'small' : 'error'} role={importMsg.ok ? 'status' : 'alert'}>{importMsg.text}</p>}
          </div>
          <div className="import-box" id="import-research">
            <h3>2. Import research</h3>
            <p className="muted small">A research file (.json), for example from Claude Duet. Each report goes on a customer already in the CRM, so import the list first.</p>
            <details><summary className="small">How reports are matched</summary><p className="muted small">Each report is matched to the customer with the same website, business name or main phone, and you can pick a different customer or skip it before anything is saved. The report brings pain points, opportunities, missing contact details with the page each came from, and a proposal draft with ROI when the file has one. Tick the details to copy onto the customer, such as an email, phone or address; nothing else on the customer changes. It never adds a contact. Importing the same file again changes nothing, and a proposal you edited or sent is kept.</p></details>
            <label className="field"><span>Choose a research file</span><input type="file" accept=".json,application/json" onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setResearchMsg(null);
              try {
                const json = await file.text();
                const data = JSON.parse(json) as { reports?: unknown[] } | unknown[];
                const list = Array.isArray(data) ? data : Array.isArray(data?.reports) ? data.reports : null;
                if (!list?.length) throw new Error('No reports in that file. A research file has a "reports" list.');
                // The server matches each report to a customer, so the CRM never has to send every contact here.
                const matches = await api<ResearchMatches>('/api/crm', { method: 'POST', body: JSON.stringify({ action: 'research_match', json }) });
                setResearchFile({ name: file.name, json, count: list.length, reports: list.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object').slice(0, 500), matches });
                setResearchMsg({ ok: true, text: `Loaded ${file.name}: ${list.length} report${list.length === 1 ? '' : 's'}. Check where each one goes below, then import.`, lines: [] });
                setTimeout(() => reveal('research-map'), 80);
              } catch (err) {
                setResearchFile(null);
                setResearchMsg({ ok: false, text: err instanceof SyntaxError ? 'That file is not valid JSON. Choose the research file (.json) exactly as it was delivered.' : err instanceof Error ? err.message : 'Could not read that file.', lines: [] });
              }
            }} /></label>
            {researchFile && <div className="row-end"><button type="button" className="btn-ghost" onClick={() => reveal('research-map')}>Check the {researchFile.count} report{researchFile.count === 1 ? '' : 's'} below</button></div>}
            {researchMsg && <div role={researchMsg.ok ? 'status' : 'alert'}><p className={researchMsg.ok ? 'small' : 'error'}>{researchMsg.text}</p>{researchMsg.lines.length > 0 && <ul className="small">{researchMsg.lines.map((l) => <li key={l}>{l}</li>)}</ul>}</div>}
          </div>
        </div>
        {researchFile && <ResearchMapper key={researchFile.json.length + researchFile.name} fileName={researchFile.name} reports={researchFile.reports} matches={researchFile.matches} importing={importingResearch} onImport={importResearchFile} onCancel={() => { setResearchFile(null); setResearchMsg(null); }} />}
      </Fold>
      <h2 className="crm-step"><span>2</span>Score leads<small>Best leads first</small></h2>
      <LeadAgents part="score" crm={crm} busy={!!busy} post={post} reload={reload} goApprovals={goApprovals} />
      <h2 className="crm-step"><span>3</span>Reach out and answer<small>Outreach, new enquiries and calls</small></h2>
      {data.admin && <OneClickOutreach reload={reload} showLine={setLine} />}
      <Fold id="new-leads" title="Answer new leads" eyebrow="New business · Speed-to-Lead" hint={crm.newLeads ? `${crm.newLeads} new` : 'None waiting'}>
        <AgentRun agentId="speed-to-lead" goal={crm.speedGoal ?? ''} label={`Reply to ${crm.newLeads ?? 0} new lead${crm.newLeads === 1 ? '' : 's'}`} emptyText="No new leads from the last 48 hours are waiting for a first reply." goApprovals={goApprovals} />
      </Fold>
      <LogEnquiry busy={!!busy} post={post} />
      <Calling />
      <h2 className="crm-step"><span>4</span>Discovery calls<small>Qualified appointments</small></h2>
      <Appointments goApprovals={goApprovals} />
      <h2 className="crm-step"><span>5</span>Proposals and deals<small>Pipeline and deal stages</small></h2>
      <Fold id="pipeline" title="Pipeline" eyebrow="CRM · Sales CRM agent" hint={`${t.open} open · ${money(t.openValue)}${t.followUps ? ` · ${t.followUps} need a follow-up` : ''}`}>
        <div className="cost-tiles">
          <div><span className="muted small">Open deals</span><strong>{t.open}</strong><span className="muted small">{money(t.openValue)} in play</span></div>
          <div><span className="muted small">Won</span><strong>{t.won}</strong><span className="muted small">{money(t.wonValue)}</span></div>
          <div><span className="muted small">Win rate</span><strong>{t.winRate === null ? '—' : `${t.winRate}%`}</strong></div>
          <div><span className="muted small">Need a follow-up</span><strong>{t.followUps}</strong><span className="muted small">quiet 7+ days</span></div>
        </div>
        <AgentRun agentId="sales-crm" goal={crm.followUpGoal} label={`Draft ${t.followUps} follow-up${t.followUps === 1 ? '' : 's'}`} emptyText="No open deal with an email has gone quiet for a week." goApprovals={goApprovals} />
        <details className="head-group">
          <summary>Weekly pipeline review <span className="muted small">Head of GTM</span></summary>
          <p className="muted small">Focus deals, stuck deals and the forecast weighted by each deal's MEDDIC score. Open a contact below to prep a call, debrief it, send the follow-up or answer an objection.</p>
          <AgentRun agentId="head-of-gtm" goal={crm.reviewGoal} label="Run the weekly review" emptyText="Add an open deal to review the pipeline." goApprovals={goApprovals} />
        </details>
      </Fold>
      <Fold id="board" title="Deals by stage" eyebrow="Pipeline board" hint={crm.view.line === ALL_LINES ? `${t.open.toLocaleString()} open deal${t.open === 1 ? '' : 's'}` : `${crm.view.line} · ${lineOpen} open deal${lineOpen === 1 ? '' : 's'}`}>
        <div className="row-end">{linePick}</div>
        <p className="muted small">Tap a card to open the customer's full record. "Research this business" on a card runs the Business Research agent on public pages and saves the report on the deal.</p>
        <Board columns={crm.board} busy={!!busy} move={(c, stage) => post(c.id, { action: 'stage', contactId: c.id, stage })} open={openCustomer} reload={reload} />
        {moreCards && <div className="row-end"><button type="button" className="btn-ghost" onClick={() => setCards(Math.min(CARDS_MAX, cards + CARDS_STEP))}>Show {CARDS_STEP} more in each column</button></div>}
        {!moreCards && crm.board.some((b) => b.count > b.cards.length) && <p className="muted small">Each column shows its first {cards}. Use the Contacts list below to page through the rest or search for a business.</p>}
      </Fold>
      <h2 className="crm-step"><span>6</span>Records<small>Contacts and data quality</small></h2>
      <Fold id="contacts" title="Contacts" hint={crm.view.line === ALL_LINES ? `${crm.total.toLocaleString()} in the CRM` : `${counts.all.toLocaleString()} in ${crm.view.line}`}>
        <div className="row-end">
          {linePick}
          <select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="open">Open deals ({counts.open.toLocaleString()})</option><option value="all">All ({counts.all.toLocaleString()})</option><option value="researched">Researched ({counts.researched.toLocaleString()})</option>{STAGES.map((s) => <option key={s} value={s}>{stageName(s)} ({(counts.stages[s] ?? 0).toLocaleString()})</option>)}
          </select>
          <form className="row-end" role="search" onSubmit={(e) => { e.preventDefault(); setQ(search.trim()); setPage(1); }}>
            <input aria-label="Search contacts" type="search" value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value) { setQ(''); setPage(1); } }} placeholder="Search name, business, city" maxLength={80} />
            <button type="submit" className="btn-mini">Search</button>
          </form>
        </div>
        <details className="head-group">
          <summary>Add a contact</summary>
          <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('add', { action: 'contact', contact: f })) setF(EMPTY); }}>
            <div className="grid3">
              <label className="field"><span>Name</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} /></label>
              <label className="field"><span>Company</span><input value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} maxLength={120} /></label>
              <label className="field"><span>Email</span><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
              <label className="field"><span>Phone</span><input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
              <label className="field"><span>Source</span><select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select></label>
              <label className="field"><span>Deal value</span><input inputMode="numeric" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value.replace(/[^\d.]/g, '') })} /></label>
            </div>
            <label className="field"><span>Next step</span><input value={f.nextStep} onChange={(e) => setF({ ...f, nextStep: e.target.value })} maxLength={200} placeholder="e.g. send price list on Friday" /></label>
            <div className="row-end"><button type="submit" className="btn-primary" disabled={!!busy || !f.name.trim()}>{busy === 'add' ? <Spinner label="Saving…" /> : 'Add contact'}</button></div>
          </form>
        </details>
        {msg && <p className="error" role="alert">{msg}</p>}
        {shown.length === 0 ? <p className="muted small">{q ? `No contacts match "${q}".` : 'No contacts here yet.'}</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Value</th><th>Stage</th><th>MEDDIC</th><th>Last touch</th><th>Next step</th><th /></tr></thead>
              <tbody>{shown.map((c) => (
                <React.Fragment key={c.id}>
                <tr>
                  <td><strong>{c.name}</strong>{c.company && c.company !== c.name ? <span className="muted small"> · {c.company}</span> : null}{c.researchReport && <> <span className="pill pill-done">Researched</span></>}<br /><span className="muted small">{[c.leadScore && `Score ${c.leadScore.score} ${c.leadScore.grade}`, [c.niche, c.city].filter(Boolean).join(' · ') || c.email || c.phone || c.source].filter(Boolean).join(' · ')}</span></td>
                  <td>{c.value ? money(c.value) : '—'}</td>
                  <td><select aria-label={`Stage for ${c.name}`} value={c.stage} disabled={!!busy} onChange={(e) => post(c.id, { action: 'stage', contactId: c.id, stage: e.target.value })}>{STAGES.map((s) => <option key={s} value={s}>{stageName(s)}</option>)}</select></td>
                  <td>{c.score == null ? <span className="muted small">—</span> : `${c.score}%`}</td>
                  <td className="nowrap">{since(c.lastTouch)}</td>
                  <td>{c.nextStep || <span className="muted small">—</span>}</td>
                  <td className="nowrap">
                    <button type="button" className="btn-mini" aria-label={`Open record for ${c.name}`} onClick={() => openCustomer(c)}>Open</button>
                    <button type="button" className="btn-mini" aria-expanded={openId === c.id} onClick={() => setOpenId(openId === c.id ? null : c.id)}>{openId === c.id ? 'Close' : 'Sell'}</button>
                    <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(c.id, { action: 'touch', contactId: c.id, note: 'Spoke today' })}>Spoke today</button>
                    {data.apollo && c.apolloId && !c.email && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(c.id, { action: 'apollo_enrich', contactId: c.id })}>Find email (1 credit)</button>}
                    <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(c.id, { action: 'remove', contactId: c.id })}>Remove</button>
                  </td>
                </tr>
                {openId === c.id && <tr><td colSpan={7}><LeadDetails c={c} /><DealPanel c={c} busy={!!busy} post={post} goApprovals={goApprovals} reload={reload} admin={!!data.admin} /></td></tr>}
                </React.Fragment>
              ))}</tbody>
            </table>
          </div>
        )}
        {crm.list.pages > 1 && (
          <div className="row-between" aria-label="Pages">
            <span className="muted small">{((crm.list.page - 1) * 50 + 1).toLocaleString()} to {Math.min(crm.list.page * 50, crm.list.total).toLocaleString()} of {crm.list.total.toLocaleString()}</span>
            <span className="row-end">
              <button type="button" className="btn-mini" disabled={crm.list.page <= 1} onClick={() => setPage(crm.list.page - 1)}>Previous</button>
              <span className="small">Page {crm.list.page} of {crm.list.pages.toLocaleString()}</span>
              <button type="button" className="btn-mini" disabled={crm.list.page >= crm.list.pages} onClick={() => setPage(crm.list.page + 1)}>Next</button>
            </span>
          </div>
        )}
      </Fold>
      <LeadAgents part="sync" crm={crm} busy={!!busy} post={post} reload={reload} goApprovals={goApprovals} />
    </div>
  );
}
