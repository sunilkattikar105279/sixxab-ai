// Admin only: assign each business its own n8n workflow, so its actions use its own accounts.
import React, { useState } from 'react';
import { api } from '../lib/auth';
import { useLoad } from './useLoad';
import {
  BACKED_ANSWER_DAYS, BACKED_REVIEW_STATUSES, BACKED_STAGES, backedScore, type BackedRecord, type BackedReview, type BackedReviewStatus,
  BACKED_OFFER_INSTRUMENTS, type BackedOffer, type BackedOfferInstrument,
} from '../../core/brandbacked-shared';
import { BRAND_MILESTONES } from '../../core/brandmilestones';

type BackedRow = BackedRecord & { orgId: string; business: string | null; review: BackedReview | null; offer?: BackedOffer | null };

interface Org { orgId: string; name: string | null; path: string | null }

export function AdminPanel() {
  const { data, error, reload } = useLoad<{ orgs: Org[]; brandPageTest?: { start: number; full: number }; brandProgress?: Record<'brands' | 'first-sale' | 'repeat-orders' | 'ondc' | 'quick-commerce', number>; backed?: BackedRow[]; successFees?: { thisMonth: string; lastMonth: string; rows: { orgId: string; business: string | null; month: string; sales: number; orders: number; fee: number }[] } }>('/api/admin');
  if (error || !data) return null; // not an admin, or not loaded yet
  return (
    <section className="panel glass-card">
      <h2>Businesses and workflows</h2>
      <p className="muted small">Admin only. Each business sends approved actions to its own n8n workflow (its own accounts). Without one, actions are recorded, not sent.</p>
      {data.brandPageTest && (
        <p className="muted small" aria-label="Brands page test">
          SIXXAB Brands page test, sign-ups so far: startup page {data.brandPageTest.start}, full page {data.brandPageTest.full}. Visitors are split half and half.
        </p>
      )}
      {data.brandProgress && (
        <p className="muted small" aria-label="Brand progress">
          SIXXAB Brands progress: {data.brandProgress.brands} brand businesses, {data.brandProgress['first-sale']} with a first sale, {data.brandProgress['repeat-orders']} with customers reordering, {data.brandProgress.ondc} live on ONDC, {data.brandProgress['quick-commerce']} live on quick commerce. Founders mark these themselves.
        </p>
      )}
      {data.successFees && <FeeTable fees={data.successFees} />}
      {data.backed && <ReviewBoard rows={data.backed} onSaved={reload} />}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Business</th><th>n8n workflow path</th><th /></tr></thead>
          <tbody>{data.orgs.map((o) => <OrgRow key={o.orgId} org={o} onSaved={reload} />)}</tbody>
        </table>
      </div>
    </section>
  );
}

function OrgRow({ org, onSaved }: { org: Org; onSaved: () => void }) {
  const [path, setPath] = useState(org.path ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await api('/api/admin', { method: 'POST', body: JSON.stringify({ orgId: org.orgId, path: path.trim() || null }) });
      setMsg('Saved');
      onSaved();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }
  return (
    <tr>
      <td>{org.name ?? <span className="muted">No profile yet</span>}<div className="muted small">{org.orgId.slice(0, 8)}</div></td>
      <td><input className="path-input" aria-label={`Workflow path for ${org.name ?? org.orgId}`} placeholder="e.g. ortho-tasgaon" value={path} onChange={(e) => setPath(e.target.value)} /></td>
      <td className="nowrap"><button type="button" className="btn-mini" disabled={busy || path === (org.path ?? '')} onClick={save}>Save</button>{msg && <span className="muted small"> {msg}</span>}</td>
    </tr>
  );
}

// ---- SIXXAB Investing review board (admin only; nothing here reaches the founder) ----

const OPEN: BackedReviewStatus[] = ['new', 'reviewing'];
const statusOf = (r: BackedRow): BackedReviewStatus => r.review?.status ?? 'new';
const daysSince = (iso: string, now = Date.now()) => Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000));

function ReviewBoard({ rows, onSaved }: { rows: BackedRow[]; onSaved: () => void }) {
  const [filter, setFilter] = useState<BackedReviewStatus | 'open' | 'all'>('open');
  const counts = Object.fromEntries(BACKED_REVIEW_STATUSES.map((s) => [s.id, rows.filter((r) => statusOf(r) === s.id).length])) as Record<BackedReviewStatus, number>;
  const open = rows.filter((r) => OPEN.includes(statusOf(r)));
  const late = open.filter((r) => daysSince(r.at) > BACKED_ANSWER_DAYS).length;
  const shown = rows
    .filter((r) => filter === 'all' || (filter === 'open' ? OPEN.includes(statusOf(r)) : statusOf(r) === filter))
    .sort((a, b) => (OPEN.includes(statusOf(a)) && OPEN.includes(statusOf(b)) ? (a.at < b.at ? -1 : 1) : (a.at < b.at ? 1 : -1)));
  return (
    <section className="backed-board" aria-label="SIXXAB Investing review board">
      <h3>SIXXAB Investing review board</h3>
      <p className="muted small">
        {rows.length} application{rows.length === 1 ? '' : 's'} · {open.length} waiting for review{late ? ` · ${late} waiting more than ${BACKED_ANSWER_DAYS} days` : ''}.
        Statuses, notes and reasons are for you only; nothing here is shown or sent to the founder.
      </p>
      <div className="backed-filters" role="group" aria-label="Filter applications">
        {(['open', 'all'] as const).map((f) => <button key={f} type="button" className={filter === f ? 'btn-mini on' : 'btn-mini'} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === 'open' ? `To review (${open.length})` : `All (${rows.length})`}</button>)}
        {BACKED_REVIEW_STATUSES.map((s) => <button key={s.id} type="button" className={filter === s.id ? 'btn-mini on' : 'btn-mini'} aria-pressed={filter === s.id} onClick={() => setFilter(s.id)}>{s.label} ({counts[s.id]})</button>)}
      </div>
      {shown.length === 0 ? <p className="muted small">Nothing here.</p> : shown.map((r) => <ReviewCard key={r.orgId} row={r} onSaved={onSaved} />)}
    </section>
  );
}

function ReviewCard({ row: a, onSaved }: { row: BackedRow; onSaved: () => void }) {
  const st = statusOf(a);
  const [status, setStatus] = useState<BackedReviewStatus>(st);
  const [note, setNote] = useState(a.review?.note ?? '');
  const [reason, setReason] = useState(a.review?.reason ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const score = backedScore(a);
  const wait = daysSince(a.at);
  const late = OPEN.includes(st) && wait > BACKED_ANSWER_DAYS;
  const dirty = status !== st || note !== (a.review?.note ?? '') || reason !== (a.review?.reason ?? '');
  async function save() {
    setBusy(true); setMsg(null);
    try {
      await api('/api/admin', { method: 'POST', body: JSON.stringify({ action: 'reviewBacked', orgId: a.orgId, status, note, reason }) });
      setMsg('Saved'); onSaved();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save'); } finally { setBusy(false); }
  }
  return (
    <details className="backed-card" data-backed-card={a.orgId} data-status={st}>
      <summary>
        <span className="backed-score" title="Automatic part of the scorecard">{score.auto}/{score.autoMax}</span>
        <strong>{a.brandName}</strong>
        <span className="muted small">{a.category} · {BACKED_STAGES.find((s) => s.id === a.stage)?.hint ?? a.stage}</span>
        <span className={late ? 'backed-wait late' : 'backed-wait'}>{BACKED_REVIEW_STATUSES.find((s) => s.id === st)?.label} · applied {wait === 0 ? 'today' : `${wait} day${wait === 1 ? '' : 's'} ago`}</span>
      </summary>
      <div className="backed-body">
        <div className="backed-cols">
          <div>
            <p className="eyebrow">Application</p>
            <p><b>{a.founderName}</b>{a.city ? `, ${a.city}` : ''}{a.business && a.business !== a.brandName ? <span className="muted small"> · business: {a.business}</span> : null}<br /><span className="muted small">{a.by}</span></p>
            <p className="small"><b>Makes:</b> {a.product}</p>
            {(a.costPrice != null || a.sellPrice != null) && <p className="small"><b>Unit cost / price:</b> ₹{a.costPrice ?? '?'} / ₹{a.sellPrice ?? '?'}</p>}
            {a.sales && <p className="small"><b>Sales so far:</b> {a.sales}</p>}
            <p className="small"><b>Money for:</b> {a.useOfMoney}</p>
            {a.licences && <p className="small"><b>Licences:</b> {a.licences}</p>}
            {a.links && <p className="small"><b>Links:</b> {a.links}</p>}
            <p className="small"><b>Progress marked:</b> {a.snapshot.milestones.length ? a.snapshot.milestones.map((m) => BRAND_MILESTONES.find((x) => x.id === m)?.label ?? m).join(', ') : 'none yet'}</p>
          </div>
          <div>
            <p className="eyebrow">Scorecard (weights are proposals)</p>
            <table className="backed-score-table">
              <tbody>{score.parts.map((p) => (
                <tr key={p.label}><td>{p.label}</td><td className="nowrap">{p.points == null ? `you / ${p.max}` : `${p.points} / ${p.max}`}</td><td className="muted small">{p.why}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
        <div className="backed-review">
          <label className="field">Status
            <select value={status} onChange={(e) => setStatus(e.target.value as BackedReviewStatus)}>
              {BACKED_REVIEW_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
          <label className="field">Your notes<textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you saw, questions for the call, next step" /></label>
          {status === 'not-yet' && <label className="field">The one thing to fix before applying again<input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Show three months of reorders" /></label>}
          <div className="backed-actions">
            <button type="button" className="btn-mini" disabled={busy || !dirty} onClick={save}>Save review</button>
            {msg && <span className="muted small" role="status"> {msg}</span>}
            {a.review && <span className="muted small"> Last saved {a.review.at.slice(0, 10)} by {a.review.by}{a.review.reapplyAfter ? ` · may apply again from ${a.review.reapplyAfter}` : ''}</span>}
          </div>
          <p className="muted small">Saving records your review only. Telling the founder is a separate step, yours to take.</p>
        </div>
        {(st === 'offer' || st === 'backed' || a.offer) && <OfferPanel row={a} onSaved={onSaved} />}
      </div>
    </details>
  );
}


const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Success fee on store sales: no fee until a brand sells ₹1 lakh in a month, then 1%. Worked out only; nothing is billed. */
function FeeTable({ fees }: { fees: { thisMonth: string; lastMonth: string; rows: { orgId: string; business: string | null; month: string; sales: number; orders: number; fee: number }[] } }) {
  const total = (m: string) => fees.rows.filter((r) => r.month === m).reduce((s, r) => s + r.fee, 0);
  return (
    <div aria-label="Success fees">
      <p className="muted small">
        SIXXAB Brands success fee: {rupees(total(fees.thisMonth))} this month ({fees.thisMonth}), {rupees(total(fees.lastMonth))} last month ({fees.lastMonth}). No fee until a brand's store sells ₹1 lakh in a month, then 1% of that month's sales. Counts orders marked paid, shipped or delivered. Worked out only: nothing is billed yet.
      </p>
      {fees.rows.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Brand</th><th>Month</th><th>Orders</th><th>Sales</th><th>Fee</th></tr></thead>
            <tbody>{fees.rows.map((r) => <tr key={`${r.orgId}-${r.month}`}><td>{r.business ?? r.orgId.slice(0, 8)}</td><td>{r.month}</td><td>{r.orders}</td><td>{rupees(r.sales)}</td><td>{rupees(r.fee)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Offer terms on an application. Drafts stay with the reviewer; "Show to the founder" puts them in the founder's Get
 *  investment tab (no email). When the founder accepts, the terms become the round in their own Fundraising tab. */
function OfferPanel({ row: a, onSaved }: { row: BackedRow; onSaved: () => void }) {
  const o = a.offer ?? null;
  const [f, setF] = useState({ instrument: (o?.instrument ?? 'ccps') as BackedOfferInstrument, amount: o ? String(o.amount) : '', valuation: o?.valuation ? String(o.valuation) : '', note: o?.note ?? '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const inst = BACKED_OFFER_INSTRUMENTS.find((i) => i.id === f.instrument)!;
  const dirty = !o || f.instrument !== o.instrument || f.amount !== String(o.amount) || f.valuation !== (o.valuation ? String(o.valuation) : '') || f.note !== o.note;
  const num = (v: string) => v.replace(/[^\d]/g, '');
  async function call(body: Record<string, unknown>, done: string) {
    setBusy(true); setMsg(null);
    try { await api('/api/admin', { method: 'POST', body: JSON.stringify({ orgId: a.orgId, ...body }) }); setMsg(done); setConfirm(false); onSaved(); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save'); } finally { setBusy(false); }
  }
  const state = o?.acceptedAt ? `Accepted by the founder on ${o.acceptedAt.slice(0, 10)}: the terms are in their Fundraising tab.`
    : o?.sharedAt ? `Shown to the founder on ${o.sharedAt.slice(0, 10)}. Waiting for them.` : o ? 'Draft: only you can see it.' : 'No offer drafted yet.';
  return (
    <div className="backed-review" aria-label="Offer">
      <p className="eyebrow">Offer, in rupees</p>
      <p className="muted small" role="status">{state}</p>
      <div className="grid3">
        <label className="field">How you invest
          <select value={f.instrument} disabled={!!o?.acceptedAt} onChange={(e) => setF({ ...f, instrument: e.target.value as BackedOfferInstrument })}>
            {BACKED_OFFER_INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
          </select>
        </label>
        <label className="field">Amount (₹)<input inputMode="numeric" disabled={!!o?.acceptedAt} value={f.amount} onChange={(e) => setF({ ...f, amount: num(e.target.value) })} placeholder="500000" /></label>
        <label className="field">{inst.valuation} (₹, optional)<input inputMode="numeric" disabled={!!o?.acceptedAt} value={f.valuation} onChange={(e) => setF({ ...f, valuation: num(e.target.value) })} /></label>
      </div>
      <label className="field">Note for the founder (optional)<textarea rows={2} maxLength={600} disabled={!!o?.acceptedAt} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="What the money is for, what you will help with, the next step" /></label>
      <div className="backed-actions">
        {!o?.acceptedAt && <button type="button" className="btn-mini" disabled={busy || !dirty || !f.amount} onClick={() => call({ action: 'saveOffer', offer: f }, o?.sharedAt ? 'Saved. The changed offer is hidden from the founder until you show it again.' : 'Saved as a draft')}>Save offer</button>}
        {o && !o.sharedAt && !dirty && !confirm && <button type="button" className="btn-mini" disabled={busy} onClick={() => setConfirm(true)}>Show to the founder</button>}
        {confirm && (
          <span className="small">The founder will see these terms in their Get investment tab and can accept them into their Fundraising tab. No email is sent.{' '}
            <button type="button" className="btn-mini" disabled={busy} onClick={() => call({ action: 'shareOffer' }, 'Shown to the founder')}>Yes, show it</button>{' '}
            <button type="button" className="btn-mini" disabled={busy} onClick={() => setConfirm(false)}>Not yet</button>
          </span>
        )}
        {msg && <span className="muted small" role="status"> {msg}</span>}
      </div>
      <p className="muted small">An offer is proposed terms, not a contract. Before the first shared deal, your CA should confirm the India private placement limit (200 people a financial year) and FEMA if the money goes from a US account.</p>
    </div>
  );
}
