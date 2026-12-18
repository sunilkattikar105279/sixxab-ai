// CxO Network admin: "Signals & matches". Public company signals (hiring for leadership seats, layoff notices), the CxOs
// the matcher proposes for each hiring signal, and layoff companies as outplacement prospects. The matcher is off until
// you turn it on here; Approve opens a CRM deal and a client need in Practice & coaching (the offer still waits for your
// Offer press there), and Add as prospect puts a layoff company in the CRM. Nothing here contacts anyone.
import React, { useState } from 'react';
import { api } from '../lib/auth';
import { Spinner } from './ui';
import { useLoad } from './useLoad';
import { money, usePost } from './AgentRun';
import { day, nice } from './cxoShared';
import type { AdminSignals, ImportResult, SignalKind, TalentSignal } from '../../core/talent-signals';

type Payload = AdminSignals & { vocab: { maxImportRows: number; matchesPerSignal: number } };
type View = 'matches' | 'hiring' | 'layoffs' | 'load' | 'settings';

const SEAT: Record<string, string> = {
  ceo: 'CEO', coo: 'COO', cfo: 'CFO', cto: 'CTO', cio: 'CIO', cmo: 'CMO', cro: 'CRO', cdo: 'CDO', caio: 'CAIO', chro: 'CHRO', ciso: 'CISO', cpo: 'CPO',
  cso: 'CSO', clo: 'CLO', cco: 'CCO', scm: 'Supply chain', esg: 'ESG',
};
const where = (s: TalentSignal) => [s.location, s.region].filter(Boolean).join(' · ');
const Source = ({ s }: { s: TalentSignal }) => (s.sourceUrl ? <a href={s.sourceUrl} target="_blank" rel="noreferrer noopener">{s.source || 'source'}</a> : <>{s.source}</>);

export function SignalsAdmin() {
  const { data, error, reload } = useLoad<Payload>('/api/signals');
  const { busy, msg, post } = usePost('/api/signals', reload);
  const [view, setView] = useState<View>('matches');
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner label="Loading signals…" />;
  const m = data.metrics;
  const VIEWS: [View, string][] = [
    ['matches', `Proposed matches${m.proposals ? ` (${m.proposals})` : ''}`], ['hiring', `Hiring signals (${m.hiring})`], ['layoffs', `Layoff companies (${m.layoff})`],
    ['load', 'Load signals'], ['settings', 'Settings'],
  ];
  const ctx = { d: data, busy, post };
  return (
    <div className="stack">
      <section className="panel glass-card">
        <p className="eyebrow">CxO Signal Matcher · {data.settings.enabled ? 'on' : 'off'}</p>
        <div className="grid3">
          <div><p className="small muted">Hiring signals</p><p><strong>{m.newHiring}</strong> new · {m.approved} approved</p></div>
          <div><p className="small muted">Layoff companies</p><p><strong>{m.newLayoff}</strong> new · {m.prospects} in the CRM</p></div>
          <div><p className="small muted">CxOs to match</p><p><strong>{m.activeMembers}</strong> active · {m.waitingApplicants} applications to review</p></div>
        </div>
        {!data.settings.enabled && <p className="fine">The matcher is off. You can load and review signals; matches are proposed, and the CRM and Practice change, only after you turn it on in Settings.</p>}
        <p className="fine">Signals are company facts from public sources. Members are only those who applied on cxo.sixxab.com/apply. Nothing here emails, messages or calls anyone.</p>
      </section>
      <nav className="app-tabs" aria-label="Signals" style={{ padding: 0 }}>
        {VIEWS.map(([k, l]) => <button key={k} type="button" className={view === k ? 'app-tab on' : 'app-tab'} onClick={() => setView(k)}>{l}</button>)}
      </nav>
      {msg && <p className="error">{msg}</p>}
      {view === 'matches' && <Matches {...ctx} />}
      {view === 'hiring' && <SignalList {...ctx} kind="hiring" />}
      {view === 'layoffs' && <SignalList {...ctx} kind="layoff" />}
      {view === 'load' && <Load reload={reload} max={data.vocab.maxImportRows} />}
      {view === 'settings' && <Settings {...ctx} />}
    </div>
  );
}

type Ctx = { d: Payload; busy: string | null; post: (key: string, body: Record<string, unknown>) => Promise<boolean> };

function Matches({ d, busy, post }: Ctx) {
  if (!d.settings.enabled) return <section className="panel glass-card"><p className="muted">Turn the matcher on in Settings to see proposed matches.</p></section>;
  if (!d.proposals.length) return <section className="panel glass-card"><p className="muted">No new hiring signals with a leadership seat. Load some under Load signals.</p></section>;
  return (
    <section className="panel glass-card">
      <h2>Proposed matches</h2>
      <p className="muted small">Approve puts the company in the CRM and opens a client need in Practice & coaching with this CxO named. The offer goes out only when you press Offer there.</p>
      <ul className="sequence">{d.proposals.map(({ signal: s, candidates, nearMisses }) => (
        <li key={s.id}>
          <div className="row-between"><strong>{s.company}: {s.title}</strong><span className="pill">{SEAT[s.role] ?? s.role} · {nice(s.model)}</span></div>
          <p className="small muted">{[where(s), s.industry && nice(s.industry), day(s.date)].filter(Boolean).join(' · ')} {s.source || s.sourceUrl ? <>· <Source s={s} /></> : null}</p>
          {candidates.length ? (
            <div className="table-wrap"><table><thead><tr><th>CxO</th><th>Fit</th><th>Why</th><th /></tr></thead><tbody>
              {candidates.map((r) => (
                <tr key={r.memberId}>
                  <td>{r.name}</td><td>{r.score}</td><td className="small">{r.reasons.join(', ')}</td>
                  <td className="row-end">
                    <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(`a${s.id}${r.memberId}`, { action: 'approve', signalId: s.id, memberId: r.memberId })}>{busy === `a${s.id}${r.memberId}` ? 'Approving…' : 'Approve'}</button>
                    <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => post(`k${s.id}${r.memberId}`, { action: 'skip', signalId: s.id, memberId: r.memberId })}>Skip</button>
                  </td>
                </tr>
              ))}
            </tbody></table></div>
          ) : <p className="small">No CxO fits yet{nearMisses.length ? `. Closest: ${nearMisses.map((r) => `${r.name} (${r.eligible ? `fit ${r.score}` : r.blocked})`).join('; ')}` : ''}.</p>}
          <div className="row-end"><button type="button" className="btn-ghost" disabled={!!busy} onClick={() => post(`d${s.id}`, { action: 'status', signalId: s.id, status: 'dismissed' })}>Dismiss signal</button></div>
        </li>
      ))}</ul>
    </section>
  );
}

function SignalList({ d, busy, post, kind }: Ctx & { kind: SignalKind }) {
  const [showAll, setShowAll] = useState(false);
  const all = kind === 'hiring' ? d.hiring : d.layoffs;
  const list = all.filter((s) => showAll || s.status === 'new');
  return (
    <section className="panel glass-card">
      <div className="row-between"><h2>{kind === 'hiring' ? 'Hiring signals' : 'Layoff companies'}</h2><label className="small"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show done and dismissed</label></div>
      {kind === 'layoff' && <p className="muted small">Outplacement prospects for the CxO Network (free founding membership for affected leaders) and SIXXAB School. Add as prospect puts the company in the CRM with a note; find the HR or people leader on their own site before any outreach.</p>}
      {list.length ? (
        <div className="table-wrap"><table><thead><tr><th>Company</th><th>{kind === 'hiring' ? 'Role' : 'Roles cut'}</th><th>Where</th><th>Date</th><th>Source</th><th /></tr></thead><tbody>
          {list.map((s) => (
            <tr key={s.id}>
              <td>{s.company}{s.status !== 'new' ? <span className="pill" style={{ marginLeft: 6 }}>{nice(s.status)}</span> : null}</td>
              <td className="small">{kind === 'hiring' ? `${s.title} (${SEAT[s.role] ?? s.role})` : s.headcount ? s.headcount.toLocaleString('en-US') : ''}</td>
              <td className="small">{where(s)}</td><td className="small">{day(s.date)}</td><td className="small"><Source s={s} /></td>
              <td className="row-end">
                {s.status === 'new' && kind === 'layoff' && <button type="button" className="btn-mini" disabled={!!busy || !d.settings.enabled} title={d.settings.enabled ? '' : 'Turn the matcher on first'} onClick={() => post(`p${s.id}`, { action: 'prospect', signalId: s.id })}>{busy === `p${s.id}` ? 'Adding…' : 'Add as prospect'}</button>}
                {s.status === 'new' && <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => post(`d${s.id}`, { action: 'status', signalId: s.id, status: 'dismissed' })}>Dismiss</button>}
                {s.status === 'dismissed' && <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => post(`r${s.id}`, { action: 'status', signalId: s.id, status: 'new' })}>Reopen</button>}
              </td>
            </tr>
          ))}
        </tbody></table></div>
      ) : <p className="muted">Nothing here yet.</p>}
    </section>
  );
}

function Load({ reload, max }: { reload: () => void; max: number }) {
  const [kind, setKind] = useState<SignalKind>('hiring');
  const [csv, setCsv] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<ImportResult | null>(null);
  const [one, setOne] = useState({ company: '', title: '', location: '', headcount: '', date: '', source: '', sourceUrl: '' });
  const send = async (body: Record<string, unknown>) => {
    setBusy(true); setErr(null); setRes(null);
    try {
      const r = await api<{ result?: ImportResult }>('/api/signals', { method: 'POST', body: JSON.stringify(body) });
      if (r.result) setRes(r.result);
      reload();
      return true;
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not load.'); return false; } finally { setBusy(false); }
  };
  const readFile = (f: File | undefined) => { if (f) f.text().then(setCsv); };
  return (
    <>
      <section className="panel glass-card">
        <h2>Load signals from a file</h2>
        <p className="muted small">CSV or tab-separated, with a header row and a Company column. Hiring: Title, Location, Date, URL, Source, Industry. Layoffs: Headcount, Date, City, Source, URL. Up to {max} rows. Columns about people (names, emails, phones, profiles) are ignored, and titles that aren't leadership seats are skipped.</p>
        <div className="grid2">
          <label className="field"><span>Kind</span><select value={kind} onChange={(e) => setKind(e.target.value as SignalKind)}><option value="hiring">Hiring signals</option><option value="layoff">Layoff companies</option></select></label>
          <label className="field"><span>File</span><input type="file" accept=".csv,.tsv,.txt,.psv" onChange={(e) => readFile(e.target.files?.[0])} /></label>
        </div>
        <label className="field"><span>Or paste</span><textarea rows={6} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'company,title,location,url\nAcme Robotics,Fractional CTO,"Austin, TX",https://acme.example/careers'} /></label>
        <div className="row-end"><button type="button" className="btn-mini" disabled={busy || !csv.trim()} onClick={async () => { if (await send({ action: 'import', kind, csv: csv.replace(/\|/g, '\t') })) setCsv(''); }}>{busy ? 'Loading…' : 'Load'}</button></div>
        {err && <p className="error">{err}</p>}
        {res && (
          <div className="small">
            <p>Added {res.added}. {res.duplicates ? `${res.duplicates} were already on the list. ` : ''}{res.skipped.length ? `${res.skipped.length} skipped.` : ''}{res.ignoredColumns.length ? ` Ignored columns: ${res.ignoredColumns.join(', ')}.` : ''}</p>
            {res.skipped.length > 0 && <ul>{res.skipped.slice(0, 10).map((s) => <li key={s.row}>Row {s.row} {s.company}: {s.reason}</li>)}</ul>}
          </div>
        )}
      </section>
      <section className="panel glass-card">
        <h2>Add one by hand</h2>
        <div className="grid2">
          <label className="field"><span>Company</span><input value={one.company} maxLength={120} onChange={(e) => setOne({ ...one, company: e.target.value })} /></label>
          <label className="field"><span>{kind === 'hiring' ? 'Job title' : 'What happened'}</span><input value={one.title} maxLength={160} onChange={(e) => setOne({ ...one, title: e.target.value })} /></label>
          <label className="field"><span>Location</span><input value={one.location} maxLength={120} onChange={(e) => setOne({ ...one, location: e.target.value })} /></label>
          {kind === 'layoff' && <label className="field"><span>Roles cut</span><input type="number" min={0} value={one.headcount} onChange={(e) => setOne({ ...one, headcount: e.target.value })} /></label>}
          <label className="field"><span>Date</span><input type="date" value={one.date} onChange={(e) => setOne({ ...one, date: e.target.value })} /></label>
          <label className="field"><span>Source</span><input value={one.source} maxLength={120} onChange={(e) => setOne({ ...one, source: e.target.value })} /></label>
          <label className="field"><span>Source link</span><input type="url" value={one.sourceUrl} maxLength={400} onChange={(e) => setOne({ ...one, sourceUrl: e.target.value })} /></label>
        </div>
        <div className="row-end"><button type="button" className="btn-mini" disabled={busy || !one.company.trim()} onClick={async () => { if (await send({ action: 'add', kind, signal: one })) setOne({ company: '', title: '', location: '', headcount: '', date: '', source: '', sourceUrl: '' }); }}>Add</button></div>
      </section>
    </>
  );
}

function Settings({ d, busy, post }: Ctx) {
  const [minScore, setMinScore] = useState(d.settings.minScore);
  return (
    <section className="panel glass-card">
      <h2>Matcher settings</h2>
      <p className="muted small">While it's off, no matches are proposed and Approve and Add as prospect are closed. Turning it on still sends nothing: every match and prospect waits for your press.</p>
      <div className="grid2">
        <div><p className="small muted">Status</p><p><strong>{d.settings.enabled ? 'On' : 'Off'}</strong></p></div>
        <label className="field"><span>Lowest fit score to propose (0 to 90)</span><input type="number" min={0} max={90} value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} /></label>
      </div>
      <div className="row-end">
        <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => post('min', { action: 'settings', minScore })}>Save fit score</button>
        <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post('on', { action: 'settings', enabled: !d.settings.enabled })}>{d.settings.enabled ? 'Turn off' : 'Turn on'}</button>
      </div>
      <p className="fine">Fit uses the same scoring as Practice & coaching: seat badge, certification, industry, capacity, region and rating. Fees on approved needs start at the model's lowest price ({money(2000)} advisory to {money(12000)} interim); change them in Practice before you offer.</p>
    </section>
  );
}
