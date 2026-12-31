// Raise tab: the SIXXAB fund list (core/vc-funds.ts), filterable by stage, sector and region, with one click to put a
// fund in the investor pipeline. A fund added here has no "how you know them", so the 506(b) guard in core/raise.ts
// keeps outreach blocked until the founder records a warm introduction.
import React, { useMemo, useState } from 'react';
import {
  CHECKED_ON, FUND_REGIONS, FUND_SECTORS, FUND_STAGES, REGION_LABEL, SECTOR_LABEL, STAGE_LABEL, VC_FUNDS, filterFunds, fundToInvestor, indiaConsumerFunds,
  type Fund, type FundFilter,
} from '../../core/vc-funds';
import { Spinner } from './ui';
import { raiseAction, type InvestorView } from './raiseApi';

const norm = (s: string) => s.trim().toLowerCase();

export function RaiseFunds({ investors, onChange }: { investors: InvestorView[]; onChange: () => void }) {
  const [q, setQ] = useState<FundFilter>({ stage: 'all', sector: 'all', region: 'all', hideCaution: false });
  const [india, setIndia] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const funds = useMemo(() => (india ? indiaConsumerFunds().filter((f) => (q.stage === 'all' || !q.stage || f.stages.includes(q.stage)) && !(q.hideCaution && f.caution)) : filterFunds(q)), [q, india]);
  const inPipeline = useMemo(() => new Set(investors.map((i) => norm(i.name))), [investors]);

  async function add(f: Fund) {
    setBusy(f.id);
    setMsg(null);
    try {
      await raiseAction({ action: 'investor', investor: fundToInvestor(f) });
      setMsg(`${f.name} is in your pipeline as a target. Record how you know them before any outreach.`);
      onChange();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not add the fund.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel glass-card">
      <p className="eyebrow">Fund list · checked {CHECKED_ON}</p>
      <h2>Early-stage funds to research</h2>
      <p className="muted small">{VC_FUNDS.length} funds, each checked against its own website where one exists. Add a fund to your pipeline, then look for a warm introduction: under a private 506(b) round, nothing goes out to an investor you have no relationship with. <a className="btn-link" href="/fundraising#funds" target="_blank" rel="noopener">Open the full guide</a></p>
      <div className="row-end" role="group" aria-label="Ready filters">
        <button type="button" className={india ? 'btn-mini on' : 'btn-mini'} aria-pressed={india} onClick={() => setIndia(!india)}>Indian consumer and food funds</button>
      </div>
      {india && <p className="muted small">Funds based in India that back consumer, food or any sector, for brands on SIXXAB Brands. A rupee round is a private placement: approach only funds you have a warm introduction to.</p>}
      <div className="grid3">
        <label className="field"><span>Stage</span>
          <select value={q.stage} onChange={(e) => setQ({ ...q, stage: e.target.value as FundFilter['stage'] })}>
            <option value="all">All stages</option>{FUND_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select></label>
        <label className="field"><span>Sector</span>
          <select disabled={india} value={q.sector} onChange={(e) => setQ({ ...q, sector: e.target.value as FundFilter['sector'] })}>
            <option value="all">All sectors</option>{FUND_SECTORS.map((s) => <option key={s} value={s}>{SECTOR_LABEL[s]}</option>)}
          </select></label>
        <label className="field"><span>Region</span>
          <select disabled={india} value={q.region} onChange={(e) => setQ({ ...q, region: e.target.value as FundFilter['region'] })}>
            <option value="all">All regions</option>{FUND_REGIONS.map((s) => <option key={s} value={s}>{REGION_LABEL[s]}</option>)}
          </select></label>
      </div>
      <label className="check"><input type="checkbox" checked={!!q.hideCaution} onChange={(e) => setQ({ ...q, hideCaution: e.target.checked })} /> Hide funds to check first</label>
      <p className="muted small" role="status">{funds.length === VC_FUNDS.length ? `${funds.length} funds` : `Showing ${funds.length} of ${VC_FUNDS.length} funds`}. Generalist funds show under every sector, and global funds under every region.</p>
      {funds.length === 0 ? <p className="muted">No fund matches all of these filters. Try a wider stage, sector or region.</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Fund</th><th>Stage</th><th>Focus</th><th /></tr></thead>
            <tbody>{funds.map((f) => (
              <tr key={f.id}>
                <td>
                  <strong>{f.website ? <a href={f.website} target="_blank" rel="noopener noreferrer nofollow">{f.name}</a> : f.name}</strong>
                  <div className="muted small">{f.hq ?? 'Location not stated'}{f.check ? ` · ${f.check}` : ''}</div>
                </td>
                <td className="nowrap">{f.stages.map((s) => STAGE_LABEL[s]).join(', ')}</td>
                <td>
                  <span className="small">{f.focus}</span>
                  {(f.only || f.caution) && <ul className="warnings">{f.only && <li>{f.only}</li>}{f.caution && <li>Check first: {f.caution}</li>}</ul>}
                </td>
                <td className="nowrap">{inPipeline.has(norm(f.name))
                  ? <span className="pill pill-done">In your pipeline</span>
                  : <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void add(f)}>{busy === f.id ? <Spinner label="Adding…" /> : 'Add to pipeline'}</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {msg && <p className={/pipeline as a target/.test(msg) ? 'muted small' : 'error'} role="status">{msg}</p>}
    </section>
  );
}
