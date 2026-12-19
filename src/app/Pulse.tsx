// Workspace > Live (admins only): the live business dashboard. Customer journey, sales and marketing, and business
// workflows across sixxab.ai, brands.sixxab.ai, money.sixxab.com, school.sixxab.com and sunilkattikar.com, each with
// four color-coded trackers (customer, business, finance, workflow). It asks /api/pulse again every 30 seconds while the
// tab is open and visible. A tracker with no data behind it says so instead of showing a made-up number.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/auth';
import { JOURNEY, TRACKERS, TRACKER_LABEL, moneyText, type Funnel, type PropertyId, type PulseView, type SignState, type Tracker } from '../../core/pulse';
import { Spinner } from './ui';

export const REFRESH_MS = 30_000;

const TRACKER_ICON: Record<Tracker, string> = { customer: '●', business: '■', finance: '◆', workflow: '▲' };
const STATE: Record<SignState, { icon: string; label: string }> = {
  good: { icon: '✓', label: 'Moving' },
  warn: { icon: '!', label: 'Needs you' },
  bad: { icon: '✕', label: 'Failing' },
  quiet: { icon: '–', label: 'Quiet this week' },
  none: { icon: '○', label: 'No data source' },
};
const fmt = (n: number) => n.toLocaleString('en-US');
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function usePulse() {
  const [data, setData] = useState<PulseView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const busy = useRef(false);
  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      setData(await api<PulseView>('/api/pulse'));
      setLoadedAt(Date.now());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the dashboard.');
    } finally {
      busy.current = false;
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (paused) return undefined;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, REFRESH_MS);
    const onShow = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow); };
  }, [paused, load]);
  return { data, error, loadedAt, paused, setPaused, load };
}

function Ago({ at }: { at: number | null }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  if (!at) return null;
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  return <>{s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`}</>;
}

export function TrackerTag({ t }: { t: Tracker }) {
  return <span className={`trk trk-${t}`}><i aria-hidden="true">{TRACKER_ICON[t]}</i>{TRACKER_LABEL[t]}</span>;
}

export function StatusSign({ state }: { state: SignState }) {
  return <span className={`sign sign-${state}`}><i aria-hidden="true">{STATE[state].icon}</i>{STATE[state].label}</span>;
}

function FunnelBars({ funnel }: { funnel: Funnel }) {
  const top = Math.max(1, ...funnel.stages.map((n) => n ?? 0));
  return (
    <div className="pl-funnel">
      {JOURNEY.map((label, i) => {
        const n = funnel.stages[i];
        const prev = i > 0 ? funnel.stages[i - 1] : null;
        const rate = n != null && prev ? Math.round((n / prev) * 100) : null;
        return (
          <div className="pl-frow" key={label}>
            <span className="pl-flabel">{label}</span>
            <span className="pl-ftrack" title={n == null ? `${label}: no data source` : `${label}: ${fmt(n)}`}>
              {n == null ? <span className="pl-fnone">No data source</span> : <span className="pl-fbar" style={{ width: `${Math.max(n ? 1.5 : 0, (n / top) * 100)}%` }} />}
            </span>
            <span className="pl-fval">{n == null ? '–' : fmt(n)}{rate != null && <small className="muted"> {rate}%</small>}</span>
          </div>
        );
      })}
      <p className="muted small">{fmt(funnel.lost)} lost. {funnel.note} The % is how many of the stage before reached this one.</p>
    </div>
  );
}

function DayBars({ values, days, label }: { values: number[]; days: string[]; label: string }) {
  const top = Math.max(1, ...values);
  const W = 14 * 10;
  return (
    <svg className="pl-days" viewBox={`0 0 ${W} 40`} role="img" aria-label={`${label}: ${values.reduce((a, b) => a + b, 0)} in 14 days`}>
      <line x1="0" y1="39.5" x2={W} y2="39.5" className="pl-axis" />
      {values.map((v, i) => {
        const h = v ? Math.max(2, (v / top) * 36) : 0;
        return (
          <g key={days[i]}>
            <rect x={i * 10} y="0" width="10" height="40" fill="transparent"><title>{`${dayLabel(days[i])}: ${fmt(v)}`}</title></rect>
            {h > 0 && <rect x={i * 10 + 1} y={39 - h} width="8" height={h} rx="2" className="pl-bar-customer"><title>{`${dayLabel(days[i])}: ${fmt(v)}`}</title></rect>}
          </g>
        );
      })}
    </svg>
  );
}

function ActivityChart({ data }: { data: PulseView['activity'] }) {
  const totals = data.map((d) => TRACKERS.reduce((s, t) => s + d.counts[t], 0));
  const top = Math.max(1, ...totals);
  const W = 560; const H = 150; const bw = W / data.length;
  return (
    <div>
      <ul className="pl-legend" aria-label="Trackers">{TRACKERS.map((t) => <li key={t}><TrackerTag t={t} /></li>)}</ul>
      <svg className="pl-activity" viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label="Activity per day for 14 days, by tracker">
        <line x1="0" y1={H + 0.5} x2={W} y2={H + 0.5} className="pl-axis" />
        {data.map((d, i) => {
          let y = H;
          const parts = TRACKERS.filter((t) => d.counts[t] > 0).map((t) => {
            const h = Math.max(2, (d.counts[t] / top) * (H - 8));
            y -= h;
            const seg = { t, y, h: Math.max(1, h - 2) };
            return seg;
          });
          return (
            <g key={d.day}>
              <title>{`${dayLabel(d.day)}: ${TRACKERS.map((t) => `${TRACKER_LABEL[t]} ${fmt(d.counts[t])}`).join(', ')}`}</title>
              <rect x={i * bw} y="0" width={bw} height={H} fill="transparent" />
              {parts.map((p, k) => <rect key={p.t} x={i * bw + 3} y={p.y} width={bw - 6} height={p.h} rx={k === parts.length - 1 ? 3 : 0} className={`pl-bar-${p.t}`} />)}
              {(i % 2 === 1 || data.length <= 7) && <text x={i * bw + bw / 2} y={H + 14} className="pl-tick" textAnchor="middle">{dayLabel(d.day)}</text>}
            </g>
          );
        })}
      </svg>
      <details className="pl-table">
        <summary>Show as a table</summary>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Day</th>{TRACKERS.map((t) => <th key={t}>{TRACKER_LABEL[t]}</th>)}</tr></thead>
            <tbody>{data.map((d) => <tr key={d.day}><td>{dayLabel(d.day)}</td>{TRACKERS.map((t) => <td key={t}>{fmt(d.counts[t])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Tile({ label, value, tracker, state, note }: { label: string; value: string; tracker: Tracker; state?: SignState; note?: string }) {
  return (
    <div className={`pl-tile pl-tile-${tracker}`}>
      <span className="pl-tile-label"><i aria-hidden="true" className={`trk-ic trk-${tracker}`}>{TRACKER_ICON[tracker]}</i>{label}</span>
      <strong className="pl-tile-value">{value}</strong>
      {state && <StatusSign state={state} />}
      {note && <span className="muted small">{note}</span>}
    </div>
  );
}

export function Pulse() {
  const { data, error, loadedAt, paused, setPaused, load } = usePulse();
  const [pick, setPick] = useState<PropertyId | 'all'>('all');
  if (!data) {
    return error
      ? <section className="panel glass-card" role="alert"><h2>Live business dashboard</h2><p className="muted">{error}</p><button type="button" className="btn-ghost" onClick={() => void load()}>Try again</button></section>
      : <section className="panel glass-card"><Spinner label="Reading every SIXXAB property…" /></section>;
  }
  const chosen = pick === 'all' ? null : data.properties.find((p) => p.id === pick) ?? null;
  const funnel = chosen ? chosen.journey : data.journeyAll;
  const { sales, workflows: wf, finance: fin } = data;
  const orderTotal = Object.values(wf.brandOrders).reduce((a, b) => a + b, 0);

  return (
    <div className="pulse">
      <section className="panel glass-card pl-head">
        <div>
          <h2>Live business dashboard</h2>
          <p className="muted small">Customer journey, sales and marketing, and workflows across every SIXXAB property. Admins only.</p>
        </div>
        <div className="pl-live" aria-live="polite">
          <span className={paused ? 'pl-dot off' : error ? 'pl-dot err' : 'pl-dot'} aria-hidden="true" />
          <span className="small">{paused ? 'Paused' : error ? 'Last refresh failed' : 'Live'} · updated <Ago at={loadedAt} /></span>
          <button type="button" className="btn-mini" onClick={() => setPaused(!paused)}>{paused ? 'Resume' : 'Pause'}</button>
          <button type="button" className="btn-mini" onClick={() => void load()}>Refresh now</button>
        </div>
        <div className="pl-keys">
          <ul className="pl-legend" aria-label="Trackers">{TRACKERS.map((t) => <li key={t}><TrackerTag t={t} /></li>)}</ul>
          <ul className="pl-legend" aria-label="Signs">{(Object.keys(STATE) as SignState[]).map((s) => <li key={s}><StatusSign state={s} /></li>)}</ul>
        </div>
      </section>

      <section className="pl-props" aria-label="Properties">
        {data.properties.map((p) => (
          <article key={p.id} className={pick === p.id ? 'pl-prop glass-card on' : 'pl-prop glass-card'}>
            <header>
              <h3>{p.name}</h3>
              <span className="muted small">{p.site}</span>
            </header>
            <ul className="pl-signs">
              {TRACKERS.map((t) => (
                <li key={t} title={p.signs[t].detail}>
                  <TrackerTag t={t} />
                  <StatusSign state={p.signs[t].state} />
                  <span className="pl-sval">{p.signs[t].value}</span>
                  <span className="pl-sdetail muted small">{p.signs[t].detail}</span>
                </li>
              ))}
            </ul>
            <p className="muted small">{p.note}</p>
            <button type="button" className="link-btn" aria-pressed={pick === p.id} onClick={() => setPick(pick === p.id ? 'all' : p.id)}>
              {pick === p.id ? 'Show all properties' : 'Show its journey'}
            </button>
          </article>
        ))}
      </section>

      <section className="panel glass-card">
        <h2>1. Customer journey, end to end</h2>
        <div className="pl-chips" role="group" aria-label="Property">
          <button type="button" className={pick === 'all' ? 'pl-chip on' : 'pl-chip'} aria-pressed={pick === 'all'} onClick={() => setPick('all')}>All properties</button>
          {data.properties.map((p) => <button key={p.id} type="button" className={pick === p.id ? 'pl-chip on' : 'pl-chip'} aria-pressed={pick === p.id} onClick={() => setPick(p.id)}>{p.site}</button>)}
        </div>
        <FunnelBars funnel={funnel} />
        {chosen && chosen.kpis.length > 0 && <div className="pl-tiles">{chosen.kpis.map((k) => <Tile key={k.label} label={k.label} value={k.value} tracker={k.tracker} />)}</div>}
      </section>

      <section className="panel glass-card">
        <h2>2. Sales and marketing</h2>
        <div className="pl-tiles">
          <Tile label="Open deals" value={fmt(sales.openDeals)} tracker="customer" note={sales.openValue ? `$${fmt(sales.openValue)} in deal values` : 'No deal values entered yet'} />
          <Tile label="Customers won" value={fmt(sales.wonDeals)} tracker="customer" />
          <Tile label="New prospects, 7 days" value={fmt(sales.newProspects7)} tracker="customer" />
          <Tile label="Posts out, 7 days" value={fmt(sales.posts.sent7)} tracker="business" state={sales.posts.failed7 ? 'bad' : sales.posts.sent7 ? 'good' : 'quiet'} note={`${sales.posts.scheduled} scheduled, ${sales.posts.drafted} drafts${sales.posts.failed7 ? `, ${sales.posts.failed7} failed` : ''}`} />
          <Tile label="Lead forms, 7 days" value={fmt(sales.leadForms7)} tracker="business" note={`${sales.leadForms30} in 30 days`} />
          {sales.appts
            ? <Tile label="Qualified calls" value={fmt(sales.appts.qualified)} tracker="business" note={`${sales.appts.booked} booked, ${sales.appts.showed} showed, ${sales.appts.noShow} no-shows, ${sales.appts.clients} clients`} />
            : <Tile label="Qualified calls" value="–" tracker="business" state="none" note="The appointments funnel isn't set up yet." />}
        </div>
        <h3>New prospects per day, last 14 days</h3>
        <div className="pl-multiples">
          {data.properties.filter((p) => p.id !== 'library').map((p) => (
            <div key={p.id} className="pl-multiple">
              <span className="small">{p.site} <span className="muted">· {fmt(p.newProspects.reduce((a, b) => a + b, 0))}</span></span>
              <DayBars values={p.newProspects} days={data.days} label={`New prospects for ${p.site}`} />
            </div>
          ))}
        </div>
      </section>

      <section className="panel glass-card">
        <h2>3. Business workflows</h2>
        <div className="pl-tiles">
          <Tile label="Approvals waiting" value={fmt(wf.approvalsPending)} tracker="workflow" state={wf.approvalsPending ? 'warn' : 'good'} />
          <Tile label="Agent tasks today" value={fmt(wf.tasks.done24)} tracker="workflow" state={wf.tasks.failed24 ? 'bad' : wf.tasks.done24 ? 'good' : 'quiet'} note={`${wf.tasks.running} running, ${wf.tasks.waiting} waiting for you${wf.tasks.failed24 ? `, ${wf.tasks.failed24} stopped` : ''}`} />
          <Tile label="Autopilot runs, 7 days" value={fmt(wf.autopilot7)} tracker="workflow" />
          <Tile label="Support tickets open" value={fmt(wf.supportOpen)} tracker="workflow" state={wf.supportOpen ? 'warn' : 'good'} />
          {wf.cxo
            ? <Tile label="CxO Network" value={`${fmt(wf.cxo.active)} active`} tracker="workflow" state={wf.cxo.applied || wf.cxo.payoutsWaiting ? 'warn' : 'good'} note={`${wf.cxo.applied} applications to review, ${wf.cxo.openRequests} open requests, ${wf.cxo.offersWaiting} offers out, ${wf.cxo.payoutsWaiting} payouts waiting`} />
            : <Tile label="CxO Network" value="–" tracker="workflow" state="none" note="No network home workspace yet." />}
          <Tile label="Brand store orders" value={fmt(orderTotal)} tracker="workflow" note={orderTotal ? Object.entries(wf.brandOrders).map(([s, n]) => `${n} ${s}`).join(', ') : 'No store orders yet'} />
          {wf.school
            ? <Tile label="School enrolments" value={fmt(wf.school.enrolled)} tracker="workflow" state={wf.school.waitingPayment + wf.school.waitingResult ? 'warn' : 'good'} note={`${wf.school.waitingPayment} fees unpaid, ${wf.school.waitingResult} results to record, ${wf.school.passed} passed`} />
            : <Tile label="School enrolments" value="–" tracker="workflow" state="none" />}
          {wf.moneyJoin
            ? <Tile label="Money join requests" value={fmt(wf.moneyJoin.waiting)} tracker="workflow" state={wf.moneyJoin.waiting ? 'warn' : 'good'} note={`waiting, of ${wf.moneyJoin.total}; ${wf.moneyJoin.joined} joined`} />
            : <Tile label="Money join requests" value="–" tracker="workflow" state="none" note="Money database not connected." />}
        </div>
      </section>

      <section className="panel glass-card">
        <h2>4. Finance</h2>
        <ul className="pl-providers">
          {fin.providers.map((p) => <li key={p.name} className={`prov prov-${p.state}`}><strong>{p.name}</strong> <span>{p.state === 'live' ? 'Live' : p.state === 'test' ? 'Test mode' : 'Not connected'}</span></li>)}
        </ul>
        <div className="pl-tiles">
          <Tile label="Live revenue recorded" value={moneyText(fin.live)} tracker="finance" state={fin.live.usd || fin.live.inr ? 'good' : 'warn'} note={fin.live.usd || fin.live.inr ? 'Real payments only.' : 'No real payments yet.'} />
          <Tile label="Test payments" value={fmt(fin.test.count)} tracker="finance" note={fin.test.count ? `${moneyText(fin.test)} in test money, not revenue` : 'None yet'} />
          {data.properties.filter((p) => p.id !== 'library').map((p) => <Tile key={p.id} label={`Live: ${p.site}`} value={moneyText(fin.byProperty[p.id])} tracker="finance" state={p.signs.finance.state} />)}
          <Tile label="Founders' store sales" value={`₹${fmt(fin.brandStoreSales)}`} tracker="finance" note="Brand founders' own revenue, not SIXXAB's" />
          <Tile label="Ad spend this month" value={fin.adSpendMonth == null ? '–' : fmt(fin.adSpendMonth)} tracker="finance" note="As entered in Appointments" />
          {fin.cxo && <Tile label="CxO work billed" value={`$${fmt(fin.cxo.gmvUsd)}`} tracker="finance" note={`SIXXAB share $${fmt(fin.cxo.takeUsd)}, paid out $${fmt(fin.cxo.paidUsd)}`} />}
          <Tile label="School fees recorded" value={moneyText(fin.schoolFeesRecorded)} tracker="finance" />
        </div>
      </section>

      <section className="panel glass-card">
        <h2>Activity, last 14 days</h2>
        <ActivityChart data={data.activity} />
        <h3>Live feed</h3>
        {data.feed.length ? (
          <ol className="pl-feed">
            {data.feed.map((f, i) => (
              <li key={`${f.at}-${i}`}>
                <i aria-hidden="true" className={`trk-ic trk-${f.tracker}`}>{TRACKER_ICON[f.tracker]}</i>
                <span className="sr-only">{TRACKER_LABEL[f.tracker]}: </span>
                <span>{f.text}</span>
                <time className="muted small" dateTime={f.at}>{new Date(f.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
              </li>
            ))}
          </ol>
        ) : <p className="muted small">Nothing recorded yet.</p>}
      </section>

      <section className="panel glass-card">
        <h2>Where the numbers come from</h2>
        <ul className="pl-sources">
          {data.sources.map((s) => (
            <li key={s.name}>
              <span className={`src src-${s.state}`}>{s.state === 'live' ? 'Live' : s.state === 'partial' ? 'Partly' : 'No source'}</span>
              <strong>{s.name}</strong> <span className="muted small">{s.note}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
