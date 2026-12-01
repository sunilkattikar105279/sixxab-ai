// The growth engine in the CxO Network console: assessments and proposals, milestone delivery and test-mode billing,
// scores and the Coach's plans, the school, and the quarterly league. Every button is a person's decision. Invoices
// run in Stripe or Razorpay test mode only, payouts go to the existing approve-then-pay batches, and Credits stay
// inside the monthly cap. Nothing here emails, texts or charges anyone.
import React, { useState } from 'react';
import { money } from './AgentRun';
import { day, nice, pct, TIER_PILL, type Vocab } from './cxoShared';
import type { NetworkState } from '../../core/network';
import type { Assessment, AssessmentInput, EngineDesk, Milestone, AdminProposal } from '../../core/engine';
import type { adminLeague, EngineNumber, Scorecard } from '../../core/league';

export type AdminLeague = ReturnType<typeof adminLeague>;
export interface EngineCtx {
  net: NetworkState; vocab: Vocab; busy: string | null; post: (key: string, body: Record<string, unknown>) => Promise<boolean>;
  name: (id: string | null) => string; engine: EngineDesk; league: AdminLeague;
}

const n = (v: string) => (v === '' ? 0 : Number(v));

// ---------- Shared: the assessment form (admin and members) ----------

const BLANK_NUMBERS = { manualHoursPerWeek: '', hourlyCost: '', monthlyToolSpend: '', teamSize: '', sites: '1' };

export function AssessmentForm({ vocab, leadId, client, initial, busy, onSubmit, admin }: {
  vocab: Vocab; leadId: string | null; client?: string; initial?: Assessment | null; busy: boolean; admin: boolean;
  onSubmit: (input: AssessmentInput) => Promise<boolean>;
}) {
  const areas = vocab.engine?.areas ?? [];
  const [f, setF] = useState({
    client: initial?.client ?? client ?? '', contact: initial?.contact ?? '', region: initial?.region ?? 'US', industry: initial?.industry ?? '',
    objective: initial?.objective ?? 'automation', goal: initial?.goal ?? '', chargeFee: initial ? initial.fee.status !== 'waived' : true,
    areas: Object.fromEntries(areas.map((a) => [a.id, initial?.areas[a.id as keyof Assessment['areas']] ?? ''])) as Record<string, string>,
    numbers: initial ? Object.fromEntries(Object.entries(initial.numbers).map(([k, v]) => [k, String(v)])) as typeof BLANK_NUMBERS : BLANK_NUMBERS,
  });
  const [saved, setSaved] = useState(false);
  const cur = f.region === 'IN' ? 'INR' : 'USD';
  const sym = cur === 'INR' ? '₹' : '$';
  const fee = vocab.engine?.fee[cur] ?? 0;
  const setNum = (k: keyof typeof BLANK_NUMBERS, v: string) => setF({ ...f, numbers: { ...f.numbers, [k]: v } });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    const numbers = Object.fromEntries(Object.entries(f.numbers).map(([k, v]) => [k, n(String(v))]));
    const ok = await onSubmit({
      leadId, goal: f.goal, areas: f.areas, numbers, objective: f.objective,
      ...(leadId ? {} : { client: f.client, contact: f.contact, region: f.region, industry: f.industry, ...(initial ? { assessmentId: initial.id } : {}) }),
      ...(admin ? { chargeFee: f.chargeFee } : {}),
    });
    if (ok) setSaved(true);
  }
  return (
    <form className="form" onSubmit={submit}>
      {!leadId && (
        <div className="grid2">
          <label className="field"><span>Client</span><input value={f.client} onChange={(e) => setF({ ...f, client: e.target.value })} required maxLength={120} /></label>
          <label className="field"><span>Contact name</span><input value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} maxLength={80} /></label>
          <label className="field"><span>Region</span><select value={f.region} onChange={(e) => setF({ ...f, region: e.target.value as 'US' | 'IN' })}><option value="US">United States (dollars)</option><option value="IN">India (rupees)</option></select></label>
          <label className="field"><span>Industry</span><select value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })}><option value="">Not set</option>{vocab.industries.map((i) => <option key={i} value={i}>{nice(i)}</option>)}</select></label>
          <label className="field"><span>Objective</span><select value={f.objective} onChange={(e) => setF({ ...f, objective: e.target.value as Assessment['objective'] })}>{vocab.leads.objectives.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
        </div>
      )}
      <label className="field"><span>The client's goal, in their words</span><input value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} maxLength={300} placeholder="Answer every call, day and night" /></label>
      <p className="small muted">Fill in at least three of the five areas, a sentence or two each.</p>
      {areas.map((a) => (
        <label key={a.id} className="field"><span>{a.label}</span><textarea rows={2} value={f.areas[a.id] ?? ''} onChange={(e) => setF({ ...f, areas: { ...f.areas, [a.id]: e.target.value } })} maxLength={1500} /></label>
      ))}
      <p className="small muted">The numbers price the options and estimate the saving. Best guesses are fine.</p>
      <div className="grid3">
        <label className="field"><span>Manual hours a week</span><input type="number" min={0} max={2000} value={f.numbers.manualHoursPerWeek} onChange={(e) => setNum('manualHoursPerWeek', e.target.value)} /></label>
        <label className="field"><span>Cost of one of those hours ({sym})</span><input type="number" min={0} value={f.numbers.hourlyCost} onChange={(e) => setNum('hourlyCost', e.target.value)} /></label>
        <label className="field"><span>Tool spend a month ({sym})</span><input type="number" min={0} value={f.numbers.monthlyToolSpend} onChange={(e) => setNum('monthlyToolSpend', e.target.value)} /></label>
        <label className="field"><span>Team size</span><input type="number" min={1} max={100000} value={f.numbers.teamSize} onChange={(e) => setNum('teamSize', e.target.value)} /></label>
        <label className="field"><span>Sites or locations</span><input type="number" min={1} max={1000} value={f.numbers.sites} onChange={(e) => setNum('sites', e.target.value)} /></label>
      </div>
      {admin && !initial && <label className="check"><input type="checkbox" checked={f.chargeFee} onChange={(e) => setF({ ...f, chargeFee: e.target.checked })} /> Charge the assessment fee ({money(fee, cur)}), credited to the first milestone if they go ahead</label>}
      {saved && <p className="notice">Assessment saved.</p>}
      <div className="row-end"><button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Update assessment' : 'Save assessment'}</button></div>
    </form>
  );
}

// ---------- Overview: the eight numbers ----------

const fmtNumber = (x: EngineNumber) => (x.value === null ? '–' : x.unit === 'pct' ? pct(x.value) : x.unit === 'usd' ? money(x.value) : x.unit === 'hours' ? `${x.value} h` : x.value.toFixed(1));

export function EngineNumbers({ numbers }: { numbers: EngineNumber[] }) {
  return (
    <section className="panel glass-card">
      <p className="eyebrow">The engine, last 90 days</p>
      <div className="grid3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        {numbers.map((x) => <div key={x.key} title={x.detail}><p className="eyebrow">{x.label}</p><strong>{fmtNumber(x)}</strong><p className="fine">{x.detail}</p></div>)}
      </div>
    </section>
  );
}

export function engineWaiting(engine: EngineDesk, league: AdminLeague): [string, number, string][] {
  const w = engine.waiting;
  const l = league.waiting;
  return [
    ['assessments without a proposal', w.toDraft, 'proposals'],
    ['draft proposals to share', w.toSend, 'proposals'],
    ['signed proposals to countersign', w.toCountersign, 'proposals'],
    ['milestones to invoice', w.toInvoice, 'delivery'],
    ['delivered milestones to sign off', w.toReview, 'delivery'],
    ['paid milestones to pay out', w.toPay, 'delivery'],
    ['improvement plans waiting to be agreed', l.plans, 'scores'],
    ['appeals to answer', l.appeals, 'scores'],
    ['course fees to record', l.fees, 'school'],
    ['exam results to record', l.exams, 'school'],
    ['agent listings to review', l.listings, 'league'],
    ['pods eligible for this quarter\'s award', l.awards, 'league'],
    ['agents flagged under 70% approval', l.demotions, 'scores'],
  ];
}

// ---------- Proposals ----------

export function ProposalsAdmin({ net, vocab, busy, post, name, engine }: EngineCtx) {
  const [form, setForm] = useState<{ leadId: string | null; client?: string; edit?: Assessment | null } | null>(null);
  const [refs, setRefs] = useState<Record<string, string>>({});
  return (
    <>
      <p className="notice">The client terms are pilot wording (version {engine.termsVersion}). Have a lawyer review them before a real client signs.</p>
      <section className="panel glass-card">
        <div className="row-between"><h2>Leads waiting for an assessment</h2><button type="button" className="btn-mini" onClick={() => setForm({ leadId: null })}>Walk-in client</button></div>
        {engine.needAssessment.length ? (
          <ul className="plain">{engine.needAssessment.map((l) => (
            <li key={l.leadId} className="row-between"><span>{l.client} <span className="muted small">· {l.runBy ? `run by ${name(l.runBy)}` : nice(l.status)}</span></span><button type="button" className="btn-mini" onClick={() => setForm({ leadId: l.leadId, client: l.client })}>Write it</button></li>
          ))}</ul>
        ) : <p className="muted small">None. Members write the assessment for leads they run; you can write one for any lead or walk-in client.</p>}
        {form && (
          <>
            <h3>{form.edit ? `Update the assessment for ${form.edit.client}` : form.leadId ? `Assessment for ${form.client}` : 'Assessment for a walk-in client'}</h3>
            <AssessmentForm key={`${form.leadId}-${form.edit?.id ?? 'new'}`} vocab={vocab} leadId={form.leadId} client={form.client} initial={form.edit ?? null} admin busy={busy === 'assessment'}
              onSubmit={async (assessment) => { const ok = await post('assessment', { action: 'assessment_submit', assessment }); if (ok) setForm(null); return ok; }} />
          </>
        )}
      </section>

      <section className="panel glass-card">
        <h2>Assessments</h2>
        {engine.assessments.length ? (
          <div className="table-wrap"><table><thead><tr><th>Client</th><th>Run by</th><th>Fee</th><th></th></tr></thead><tbody>
            {engine.assessments.map((a) => (
              <tr key={a.id}>
                <td>{a.client}<div className="fine">{a.goal}</div></td>
                <td>{a.runByName}</td>
                <td>{money(a.fee.amount, a.currency)} · {a.fee.status}{a.fee.reference ? ` (${a.fee.reference})` : ''}
                  {a.fee.status === 'quoted' && (
                    <div className="row-wrap" style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      <input aria-label="Payment reference" placeholder="Payment reference" value={refs[a.id] ?? ''} onChange={(e) => setRefs({ ...refs, [a.id]: e.target.value })} style={{ maxWidth: 160 }} />
                      <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`fee-${a.id}`, { action: 'assessment_fee', assessmentId: a.id, status: 'paid', reference: refs[a.id] ?? '' })}>Paid</button>
                      <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`fee-${a.id}`, { action: 'assessment_fee', assessmentId: a.id, status: 'waived', reference: '' })}>Waive</button>
                    </div>
                  )}
                </td>
                <td className="row-end" style={{ gap: 6 }}>
                  {!a.proposalId && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => setForm({ leadId: a.leadId, client: a.client, edit: a })}>Edit</button>}
                  {!a.proposalId && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`build-${a.id}`, { action: 'proposal_build', assessmentId: a.id })}>{busy === `build-${a.id}` ? 'Drafting…' : 'Draft proposal'}</button>}
                </td>
              </tr>
            ))}
          </tbody></table></div>
        ) : <p className="muted small">No assessments yet.</p>}
      </section>

      <section className="panel glass-card">
        <h2>Proposals</h2>
        {engine.proposals.length ? <ul className="sequence">{engine.proposals.map((p) => <ProposalCard key={p.id} p={p} busy={busy} post={post} />)}</ul> : <p className="muted small">Draft a proposal from an assessment. The Solution Architect agent prices three options; you edit and share it.</p>}
      </section>
      {net.members.length === 0 && <p className="fine">Tip: activate members first so countersigned projects can be staffed.</p>}
    </>
  );
}

const STATUS_PILL: Record<string, string> = { draft: 'pill-awaiting_approval', sent: 'pill', signed: 'pill-awaiting_approval', countersigned: 'pill-done', declined: 'pill-rejected', withdrawn: 'pill-rejected' };

function ProposalCard({ p, busy, post }: { p: AdminProposal; busy: string | null; post: EngineCtx['post'] }) {
  const [edit, setEdit] = useState({ options: p.options.map((o) => ({ id: o.id, price: String(o.price), weeks: String(o.weeks), scope: o.scope })), recommended: p.recommended as string, outcomeAllowed: p.outcomeAllowed, summary: p.summary });
  const [reason, setReason] = useState('');
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${p.link}`;
  const s = p.signature;
  return (
    <li>
      <div className="row-between"><strong>{p.client}</strong><span className={`pill ${STATUS_PILL[p.status] ?? 'pill'}`}>{nice(p.status)}{p.edited ? ' · edited' : ''}</span></div>
      {p.status === 'draft' ? (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void post(`save-${p.id}`, { action: 'proposal_save', proposalId: p.id, edit: { ...edit, options: edit.options.map((o) => ({ ...o, price: n(o.price), weeks: n(o.weeks) })) } }); }}>
          <label className="field"><span>Summary the client reads</span><textarea rows={3} value={edit.summary} onChange={(e) => setEdit({ ...edit, summary: e.target.value })} maxLength={1500} /></label>
          {edit.options.map((o, i) => {
            const orig = p.options[i];
            return (
              <div key={o.id} className="grid3">
                <label className="field"><span>{orig.label}: price ({p.currency})</span><input type="number" min={0} value={o.price} onChange={(e) => setEdit({ ...edit, options: edit.options.map((x) => (x.id === o.id ? { ...x, price: e.target.value } : x)) })} /></label>
                <label className="field"><span>Weeks</span><input type="number" min={1} max={104} value={o.weeks} onChange={(e) => setEdit({ ...edit, options: edit.options.map((x) => (x.id === o.id ? { ...x, weeks: e.target.value } : x)) })} /></label>
                <p className="small muted" style={{ alignSelf: 'end' }}>Saving {money(orig.monthlySaving, p.currency)}/mo · retainer {money(orig.retainerMonthly, p.currency)}/mo</p>
              </div>
            );
          })}
          <div className="grid2">
            <label className="field"><span>Recommend</span><select value={edit.recommended} onChange={(e) => setEdit({ ...edit, recommended: e.target.value })}>{p.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
            <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={edit.outcomeAllowed} onChange={(e) => setEdit({ ...edit, outcomeAllowed: e.target.checked })} /> Offer outcome-based pricing (20% at risk)</label>
          </div>
          {p.feeCredit > 0 && <p className="small muted">The paid assessment fee ({money(p.feeCredit, p.currency)}) comes off the first milestone.</p>}
          <div className="row-end" style={{ gap: 8 }}>
            <button className="btn-ghost" disabled={!!busy}>{busy === `save-${p.id}` ? 'Saving…' : 'Save changes'}</button>
            <button type="button" className="btn-primary" disabled={!!busy} onClick={() => void post(`send-${p.id}`, { action: 'proposal_send', proposalId: p.id })}>{busy === `send-${p.id}` ? 'Sharing…' : 'Share with the client'}</button>
          </div>
          <p className="fine">Sharing creates the client's private link for you to send. Nothing is emailed.</p>
        </form>
      ) : (
        <p className="small muted">{p.options.map((o) => `${o.label} ${money(o.price, p.currency)}`).join(' · ')} · recommended {p.options.find((o) => o.id === p.recommended)?.label}</p>
      )}
      {(p.status === 'sent' || p.status === 'signed' || p.status === 'countersigned') && (
        <div className="row-wrap" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <code className="small" style={{ wordBreak: 'break-all' }}>{link}</code>
          <button type="button" className="btn-mini" onClick={() => { void navigator.clipboard?.writeText(link); setCopied(true); }}>{copied ? 'Copied' : 'Copy link'}</button>
        </div>
      )}
      {s && <p className="small">Signed by {s.name}{s.title ? `, ${s.title}` : ''} ({s.email}) on {day(s.at)}: {p.option?.label}{s.retainer ? ' with the Run retainer' : ''}{s.outcome ? ', outcome-based' : ''}.</p>}
      {p.status === 'signed' && (
        <div className="row-end"><button type="button" className="btn-primary" disabled={!!busy} onClick={() => void post(`cs-${p.id}`, { action: 'proposal_countersign', proposalId: p.id })}>{busy === `cs-${p.id}` ? 'Countersigning…' : 'Countersign and open the project'}</button></div>
      )}
      {p.status === 'countersigned' && <p className="small muted">Countersigned {day(p.countersignedAt)}. Staff it under Requests; bill and deliver it under Delivery.</p>}
      {(p.status === 'declined' || p.status === 'withdrawn') && p.closedReason && <p className="small muted">{p.closedReason}</p>}
      {(p.status === 'draft' || p.status === 'sent') && (
        <div className="row-end" style={{ gap: 6 }}>
          <input aria-label="Reason" placeholder="Why withdraw? (optional)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ maxWidth: 220 }} />
          <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`wd-${p.id}`, { action: 'proposal_withdraw', proposalId: p.id, reason })}>Withdraw</button>
        </div>
      )}
    </li>
  );
}

// ---------- Delivery and billing ----------

export function DeliveryAdmin({ net, busy, post, engine }: EngineCtx) {
  const live = engine.proposals.filter((p) => p.status === 'countersigned');
  const paidOut = new Set(net.payouts.filter((b) => b.milestoneId && b.status !== 'rejected').map((b) => b.milestoneId));
  return (
    <>
      <p className="notice">{engine.billing.note}</p>
      {live.length ? live.map((p) => {
        const ms = p.milestones;
        const project = ms.filter((m) => m.kind === 'project');
        const canRun = !!p.signature?.retainer && project.every((m) => m.work === 'accepted') && !ms.some((m) => m.kind === 'retainer' && m.work !== 'accepted');
        return (
          <section key={p.id} className="panel glass-card">
            <div className="row-between"><h2>{p.client}</h2><span className="muted small">{p.option?.label} · {p.currency}</span></div>
            <ul className="sequence">{ms.map((m) => <MilestoneAdmin key={m.id} m={m} p={p} busy={busy} post={post} billing={engine.billing} paidOut={paidOut.has(m.id)} />)}</ul>
            {canRun && <div className="row-end"><button type="button" className="btn-ghost" disabled={!!busy} onClick={() => void post(`run-${p.id}`, { action: 'retainer_month', proposalId: p.id })}>Start the next Run month</button></div>}
          </section>
        );
      }) : <section className="panel glass-card"><p className="muted">Countersigned projects show here with their milestones.</p></section>}
    </>
  );
}

function MilestoneAdmin({ m, p, busy, post, billing, paidOut }: { m: Milestone; p: AdminProposal; busy: string | null; post: EngineCtx['post']; billing: EngineDesk['billing']; paidOut: boolean }) {
  const [ref, setRef] = useState('');
  const [note, setNote] = useState('');
  const [overrun, setOverrun] = useState('0');
  const go = (action: string, extra: Record<string, unknown> = {}) => void post(`${action}-${m.id}`, { action, milestoneId: m.id, ...extra });
  const invoiceable = m.payment === 'planned' && (m.kind !== 'outcome' || m.outcomeMet === true);
  return (
    <li>
      <div className="row-between"><strong>{m.label}</strong><span>{money(m.amount, m.currency)}{m.currency !== 'USD' ? <span className="muted small"> ({money(m.usd)})</span> : null}</span></div>
      <p className="small muted">
        Due {m.dueBy} · payment: {m.payment}{m.invoice ? ` (${m.invoice.provider}${m.invoice.mode === 'test' ? ' test' : ''})` : ''}{m.paidRef ? ` · ref ${m.paidRef}` : ''}
        {m.kind !== 'outcome' ? ` · work: ${m.work}${m.reworks ? ` (${m.reworks} rework${m.reworks === 1 ? '' : 's'})` : ''}` : ` · outcome: ${m.outcomeMet === null ? 'not measured' : m.outcomeMet ? 'met' : 'not met'}`}
        {m.client ? ` · client ${m.client.accept ? `${m.client.score}/5` : 'asked for changes'}` : ''}{paidOut ? ' · payout prepared' : ''}
      </p>
      {m.note && <p className="fine">{m.note}</p>}
      {m.client && !m.client.accept && m.client.note && <p className="small">Client asked: "{m.client.note}"</p>}
      {m.qa && !m.qa.accept && m.qa.note && <p className="small">QA sent back: {m.qa.note}</p>}
      <div className="row-wrap" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        {invoiceable && (
          <>
            {m.currency === 'USD' && <button type="button" className="btn-mini" disabled={!!busy || !billing.stripe} title={billing.stripe ? '' : billing.note} onClick={() => go('milestone_invoice', { provider: 'stripe' })}>Stripe test invoice</button>}
            {m.currency === 'INR' && <button type="button" className="btn-mini" disabled={!!busy || !billing.razorpay} title={billing.razorpay ? '' : billing.note} onClick={() => go('milestone_invoice', { provider: 'razorpay' })}>Razorpay test link</button>}
            <button type="button" className="btn-mini" disabled={!!busy} onClick={() => go('milestone_invoice', { provider: 'manual' })}>I'll send payment details</button>
          </>
        )}
        {m.kind === 'outcome' && m.outcomeMet === null && m.payment !== 'waived' && (
          <>
            <input aria-label="How it was measured" placeholder="How the saving was measured" value={note} onChange={(e) => setNote(e.target.value)} style={{ maxWidth: 240 }} />
            <button type="button" className="btn-mini" disabled={!!busy} onClick={() => go('milestone_outcome', { met: true, note })}>Saving met</button>
            <button type="button" className="btn-mini" disabled={!!busy} onClick={() => go('milestone_outcome', { met: false, note })}>Not met</button>
          </>
        )}
        {m.payment === 'invoiced' && (
          <>
            {m.invoice && m.invoice.provider !== 'manual' && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => go('milestone_check')}>Check payment</button>}
            <input aria-label="Payment reference" placeholder="Payment reference" value={ref} onChange={(e) => setRef(e.target.value)} style={{ maxWidth: 160 }} />
            <button type="button" className="btn-mini" disabled={!!busy} onClick={() => go('milestone_paid', { reference: ref })}>Record payment</button>
          </>
        )}
        {m.kind !== 'outcome' && (m.work === 'pending' || m.work === 'rework') && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => go('milestone_delivered', { note: '' })}>Mark delivered</button>}
        {m.work === 'delivered' && (
          <>
            <input aria-label="QA note" placeholder="QA note" value={note} onChange={(e) => setNote(e.target.value)} style={{ maxWidth: 200 }} />
            <label className="small">Over budget %<input type="number" min={0} max={200} value={overrun} onChange={(e) => setOverrun(e.target.value)} style={{ width: 64, marginLeft: 4 }} /></label>
            <button type="button" className="btn-mini" disabled={!!busy} onClick={() => go('milestone_review', { accept: false, note })}>Send back</button>
            <button type="button" className="btn-mini" disabled={!!busy} onClick={() => go('milestone_review', { accept: true, note, overrunPct: n(overrun) })}>Sign off</button>
          </>
        )}
        {m.payment === 'paid' && m.work === 'accepted' && !paidOut && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => go('milestone_payout')}>{busy === `milestone_payout-${m.id}` ? 'Preparing…' : 'Prepare payout'}</button>}
      </div>
      {p.currency === 'INR' && m.kind === 'project' && m.payment === 'planned' && !billing.razorpay && <p className="fine">Add Razorpay test keys to send a payment link.</p>}
    </li>
  );
}

// ---------- Scores, plans and appeals ----------

export function Scorecard({ card, compact }: { card: Scorecard; compact?: boolean }) {
  return (
    <>
      <p><strong style={{ fontSize: compact ? '1.1em' : '1.6em' }}>{card.score ?? '–'}</strong> {card.tier && <span className={`pill ${TIER_PILL[card.tier] ?? 'pill'}`}>{nice(card.tier)}</span>}{card.score === null && <span className="muted small"> Not enough work yet to score</span>}</p>
      {!compact && (
        <div className="table-wrap"><table><thead><tr><th>Factor</th><th>Weight</th><th>Now</th><th></th></tr></thead><tbody>
          {card.factors.map((f) => <tr key={f.key}><td>{f.label}</td><td>{f.weight}</td><td>{pct(f.value)}</td><td className="small muted">{f.detail}</td></tr>)}
        </tbody></table></div>
      )}
    </>
  );
}

export function ScoresAdmin({ busy, post, league }: EngineCtx) {
  const st = league.standings;
  const [answers, setAnswers] = useState<Record<string, string>>({});
  return (
    <>
      <section className="panel glass-card">
        <div className="row-between"><h2>People</h2><button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post('coach', { action: 'coach_run' })}>{busy === 'coach' ? 'Running…' : 'Run the Coach'}</button></div>
        <p className="muted small">The Coach drafts a 30, 60 and 90 day plan where a score fell 10 points this quarter or QA sent work back. Nothing changes until the member agrees.</p>
        {st.people.length ? (
          <div className="table-wrap"><table><thead><tr><th>Member</th><th>Score</th><th>Tier</th></tr></thead><tbody>
            {st.people.map((p) => <tr key={p.memberId}><td>{p.name}</td><td>{p.score ?? '–'}</td><td>{p.tier ? nice(p.tier) : '–'}</td></tr>)}
          </tbody></table></div>
        ) : <p className="muted small">No active members yet.</p>}
      </section>
      <section className="panel glass-card">
        <h2>Agents</h2>
        <p className="muted small">Scored from people's decisions at each agent's gate. Under 70% approval with five or more decisions is flagged; a person decides whether to lower its autonomy.</p>
        {st.agents.length ? (
          <div className="table-wrap"><table><thead><tr><th>Agent</th><th>Score</th><th>Approved</th><th>Decisions</th><th></th></tr></thead><tbody>
            {st.agents.map((a) => <tr key={a.agentId}><td>{nice(a.agentId.replace(/^network-/, ''))}</td><td>{a.score ?? '–'}</td><td>{pct(a.approval)}</td><td>{a.decisions}</td><td>{a.demote ? <span className="pill pill-rejected">Review autonomy</span> : null}</td></tr>)}
          </tbody></table></div>
        ) : <p className="muted small">No agent decisions in the last six months.</p>}
      </section>
      <section className="panel glass-card">
        <h2>Improvement plans</h2>
        {league.plans.length ? (
          <ul className="sequence">{league.plans.map((p) => (
            <li key={p.id}>
              <div className="row-between"><strong>{p.name}</strong><span className={`pill ${p.status === 'agreed' ? 'pill-done' : p.status === 'draft' ? 'pill-awaiting_approval' : 'pill'}`}>{nice(p.status)}</span></div>
              <p className="small">{p.reason} · target {p.target}</p>
              <ul className="small">{p.steps.map((s, i) => <li key={i}>Day {s.days}: {s.text}</li>)}</ul>
              {(p.status === 'draft' || p.status === 'agreed') && (
                <div className="row-end" style={{ gap: 6 }}>
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`plan-${p.id}`, { action: 'plan_status', planId: p.id, status: 'dropped', note: '' })}>Drop</button>
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`plan-${p.id}`, { action: 'plan_status', planId: p.id, status: 'done', note: '' })}>Mark done</button>
                </div>
              )}
            </li>
          ))}</ul>
        ) : <p className="muted small">No plans yet.</p>}
      </section>
      <section className="panel glass-card">
        <h2>Appeals</h2>
        {league.appeals.length ? (
          <ul className="sequence">{league.appeals.map((a) => (
            <li key={a.id}>
              <div className="row-between"><strong>{a.name}: {a.about}</strong><span className="pill">{nice(a.status)}</span></div>
              <p className="small prewrap">{a.note}</p>
              {a.status === 'open' ? (
                <div className="form">
                  <label className="field"><span>Your answer (the member sees it)</span><textarea rows={2} value={answers[a.id] ?? ''} onChange={(e) => setAnswers({ ...answers, [a.id]: e.target.value })} maxLength={1000} /></label>
                  <div className="row-end" style={{ gap: 6 }}>
                    <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`ap-${a.id}`, { action: 'appeal_decision', appealId: a.id, upheld: false, answer: answers[a.id] ?? '' })}>Not upheld</button>
                    <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`ap-${a.id}`, { action: 'appeal_decision', appealId: a.id, upheld: true, answer: answers[a.id] ?? '' })}>Uphold</button>
                  </div>
                </div>
              ) : <p className="small muted">{a.answer}</p>}
            </li>
          ))}</ul>
        ) : <p className="muted small">No appeals.</p>}
      </section>
    </>
  );
}

// ---------- School ----------

export function SchoolAdmin({ net, vocab, busy, post, league }: EngineCtx) {
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [exam, setExam] = useState<Record<string, { score: string; note: string }>>({});
  const [cohort, setCohort] = useState({ organization: '', seats: '', currency: 'USD', podId: '', reference: '' });
  const [teach, setTeach] = useState({ memberId: '', title: '' });
  const [cs, setCs] = useState({ requestId: '', title: '', problem: '', approach: '', result: '', authorId: '', clientAgreed: false });
  const track = (id: string) => vocab.league?.tracks.find((t) => t.id === id)?.label ?? nice(id);
  const active = net.members.filter((m) => m.status === 'active');
  return (
    <>
      <section className="panel glass-card">
        <h2>Enrolments</h2>
        {league.enrollments.length ? (
          <ul className="sequence">{league.enrollments.map((x) => (
            <li key={x.id}>
              <div className="row-between"><strong>{x.name}: {track(x.track)}</strong><span className="pill">{nice(x.status)}</span></div>
              <p className="small muted">{x.founding ? 'Free (founding member offer)' : money(x.price, x.currency)}{x.creditsUsed ? `, ${x.creditsUsed} Credits used` : ''} · cash due {money(x.cashDue, x.currency)}{x.fastTrack ? ' · short exam' : ''}{x.paidRef ? ` · ref ${x.paidRef}` : ''}{x.examScore !== null ? ` · exam ${x.examScore}` : ''}{x.creditsEarned ? ` · earned ${x.creditsEarned} Credits` : ''}</p>
              {x.status === 'enrolled' && (
                <div className="row-end" style={{ gap: 6 }}>
                  {x.cashDue > 0 && <input aria-label="Payment reference" placeholder="Payment reference" value={refs[x.id] ?? ''} onChange={(e) => setRefs({ ...refs, [x.id]: e.target.value })} style={{ maxWidth: 160 }} />}
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`en-${x.id}`, { action: 'school_paid', enrollmentId: x.id, status: 'cancelled', reference: 'Cancelled' })}>Cancel</button>
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`en-${x.id}`, { action: 'school_paid', enrollmentId: x.id, status: 'paid', reference: refs[x.id] ?? '' })}>Fee paid</button>
                </div>
              )}
              {x.status === 'paid' && (
                <div className="row-end" style={{ gap: 6 }}>
                  <input aria-label="Exam score" type="number" min={0} max={100} placeholder="Score" value={exam[x.id]?.score ?? ''} onChange={(e) => setExam({ ...exam, [x.id]: { note: exam[x.id]?.note ?? '', score: e.target.value } })} style={{ width: 80 }} />
                  <input aria-label="Note" placeholder="Note" value={exam[x.id]?.note ?? ''} onChange={(e) => setExam({ ...exam, [x.id]: { score: exam[x.id]?.score ?? '', note: e.target.value } })} style={{ maxWidth: 200 }} />
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`ex-${x.id}`, { action: 'school_result', enrollmentId: x.id, pass: false, score: n(exam[x.id]?.score ?? ''), note: exam[x.id]?.note ?? '' })}>Not passed</button>
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`ex-${x.id}`, { action: 'school_result', enrollmentId: x.id, pass: true, score: n(exam[x.id]?.score ?? ''), note: exam[x.id]?.note ?? '' })}>Passed</button>
                </div>
              )}
            </li>
          ))}</ul>
        ) : <p className="muted small">Members enrol from their School tab. Fees are paid outside SIXXAB and recorded here.</p>}
      </section>

      <section className="panel glass-card">
        <h2>Publish a case</h2>
        <p className="muted small">An anonymized case from delivered work. The client must agree, and their name can't appear. Cases show on the school feed.</p>
        <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('case', { action: 'case_publish', caseStudy: { ...cs, authorId: cs.authorId || null } })) setCs({ requestId: '', title: '', problem: '', approach: '', result: '', authorId: '', clientAgreed: false }); }}>
          <div className="grid2">
            <label className="field"><span>Engagement</span><select value={cs.requestId} onChange={(e) => setCs({ ...cs, requestId: e.target.value })} required><option value="">Pick one</option>{league.delivered.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
            <label className="field"><span>Written by</span><select value={cs.authorId} onChange={(e) => setCs({ ...cs, authorId: e.target.value })}><option value="">SIXXAB</option>{active.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          </div>
          <label className="field"><span>Title</span><input value={cs.title} onChange={(e) => setCs({ ...cs, title: e.target.value })} maxLength={120} required /></label>
          <label className="field"><span>The problem</span><textarea rows={2} value={cs.problem} onChange={(e) => setCs({ ...cs, problem: e.target.value })} maxLength={1500} /></label>
          <label className="field"><span>What we did</span><textarea rows={2} value={cs.approach} onChange={(e) => setCs({ ...cs, approach: e.target.value })} maxLength={1500} /></label>
          <label className="field"><span>The result</span><textarea rows={2} value={cs.result} onChange={(e) => setCs({ ...cs, result: e.target.value })} maxLength={1500} /></label>
          <label className="check"><input type="checkbox" checked={cs.clientAgreed} onChange={(e) => setCs({ ...cs, clientAgreed: e.target.checked })} /> The client agreed to an anonymized case</label>
          <div className="row-end"><button className="btn-primary" disabled={!!busy}>Publish case</button></div>
        </form>
        {league.cases.length > 0 && <ul className="plain">{league.cases.map((c) => <li key={c.id} className="row-between"><span>{c.title}</span><span className="small muted">{day(c.at)}</span></li>)}</ul>}
      </section>

      <section className="panel glass-card">
        <h2>Teaching and cohorts</h2>
        <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('teach', { action: 'teaching', ...teach })) setTeach({ memberId: '', title: '' }); }}>
          <div className="grid2">
            <label className="field"><span>Member who taught</span><select value={teach.memberId} onChange={(e) => setTeach({ ...teach, memberId: e.target.value })} required><option value="">Pick one</option>{active.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            <label className="field"><span>Session</span><input value={teach.title} onChange={(e) => setTeach({ ...teach, title: e.target.value })} maxLength={120} required /></label>
          </div>
          <div className="row-end"><button className="btn-ghost" disabled={!!busy}>Record session ({vocab.league?.teaching ?? 100} Credits)</button></div>
        </form>
        <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('cohort', { action: 'school_cohort', cohort: { ...cohort, seats: n(cohort.seats), podId: cohort.podId || null } })) setCohort({ organization: '', seats: '', currency: 'USD', podId: '', reference: '' }); }}>
          <div className="grid3">
            <label className="field"><span>Company or college</span><input value={cohort.organization} onChange={(e) => setCohort({ ...cohort, organization: e.target.value })} maxLength={120} required /></label>
            <label className="field"><span>Seats</span><input type="number" min={1} max={1000} value={cohort.seats} onChange={(e) => setCohort({ ...cohort, seats: e.target.value })} required /></label>
            <label className="field"><span>Currency</span><select value={cohort.currency} onChange={(e) => setCohort({ ...cohort, currency: e.target.value })}><option value="USD">Dollars ({money(vocab.league?.cohort.usd ?? 399)} a seat)</option><option value="INR">Rupees ({money(vocab.league?.cohort.inr ?? 14999, 'INR')} a seat)</option></select></label>
            <label className="field"><span>Taught by pod</span><select value={cohort.podId} onChange={(e) => setCohort({ ...cohort, podId: e.target.value })}><option value="">Not set</option>{net.pods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="field"><span>Reference</span><input value={cohort.reference} onChange={(e) => setCohort({ ...cohort, reference: e.target.value })} maxLength={120} /></label>
          </div>
          <div className="row-end"><button className="btn-ghost" disabled={!!busy}>Record cohort sale</button></div>
        </form>
        {league.teaching.length > 0 && <ul className="plain small">{league.teaching.slice(0, 10).map((t) => <li key={t.id}>{day(t.at)} · {t.name}: {t.title} ({t.credits} Credits)</li>)}</ul>}
        {league.cohorts.length > 0 && <ul className="plain small">{league.cohorts.slice(0, 10).map((c) => <li key={c.id}>{day(c.at)} · {c.organization}: {c.seats} seats, {money(c.total, c.currency)}{c.podId ? ` · ${net.pods.find((p) => p.id === c.podId)?.name ?? ''}` : ''}</li>)}</ul>}
      </section>
      {active.length === 0 && <p className="fine">Activate members under Members to record teaching and cases they wrote.</p>}
    </>
  );
}

// ---------- League ----------

export function LeagueAdmin({ net, busy, post, league }: EngineCtx) {
  const st = league.standings;
  const [use, setUse] = useState<Record<string, { usedBy: string; note: string }>>({});
  return (
    <>
      <section className="panel glass-card">
        <p className="eyebrow">{st.quarter} league</p>
        <h2>Pods</h2>
        <p className="muted small">Pods under 70% first-time QA are held back. Lending people to another pod adds 2 points each, up to 5. Gold and Platinum pods can get one 500-Credit award a quarter, split within each member's monthly cap.</p>
        {st.pods.length ? (
          <div className="table-wrap"><table><thead><tr><th>Pod</th><th>Score</th><th>Bonus</th><th>Total</th><th>Tier</th><th></th></tr></thead><tbody>
            {st.pods.map((p) => (
              <tr key={p.podId}>
                <td>{p.name} <span className="muted small">({p.members})</span>{p.heldBack && <div className="fine">Held back: under the QA floor</div>}</td>
                <td>{p.score ?? '–'}</td><td>{p.bonus ? `+${p.bonus}` : '–'}</td><td>{p.total ?? '–'}</td><td>{p.tier ? nice(p.tier) : '–'}</td>
                <td>{p.awarded ? <span className="pill pill-done">Awarded</span> : !p.heldBack && (p.total ?? 0) >= 75 ? <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`aw-${p.podId}`, { action: 'award_grant', podId: p.podId })}>Grant award</button> : null}</td>
              </tr>
            ))}
          </tbody></table></div>
        ) : <p className="muted small">Create pods under Members to start the league.</p>}
      </section>
      <section className="panel glass-card">
        <h2>Agents members built</h2>
        <p className="muted small">Approved listings earn their builder 25 Credits each time another team uses them, within the monthly cap.</p>
        {league.listings.length ? (
          <ul className="sequence">{league.listings.map((l) => (
            <li key={l.id}>
              <div className="row-between"><strong>{l.name}</strong><span className="pill">{nice(l.status)}</span></div>
              <p className="small">{l.summary}</p>
              <p className="small muted">By {l.owner} · used {l.uses} time{l.uses === 1 ? '' : 's'} · {l.royalties} Credits earned</p>
              {l.status === 'requested' && (
                <div className="row-end" style={{ gap: 6 }}>
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`ls-${l.id}`, { action: 'agent_listing_decision', listingId: l.id, approve: false })}>Decline</button>
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`ls-${l.id}`, { action: 'agent_listing_decision', listingId: l.id, approve: true })}>Approve</button>
                </div>
              )}
              {l.status === 'approved' && (
                <div className="row-end" style={{ gap: 6 }}>
                  <select aria-label="Used by" value={use[l.id]?.usedBy ?? ''} onChange={(e) => setUse({ ...use, [l.id]: { note: use[l.id]?.note ?? '', usedBy: e.target.value } })}><option value="">Used by…</option>{net.members.filter((m) => m.id !== l.memberId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                  <input aria-label="Where" placeholder="Where it was used" value={use[l.id]?.note ?? ''} onChange={(e) => setUse({ ...use, [l.id]: { usedBy: use[l.id]?.usedBy ?? '', note: e.target.value } })} style={{ maxWidth: 200 }} />
                  <button type="button" className="btn-mini" disabled={!!busy || !use[l.id]?.usedBy} onClick={() => void post(`use-${l.id}`, { action: 'agent_use', listingId: l.id, ...use[l.id] })}>Record use</button>
                </div>
              )}
            </li>
          ))}</ul>
        ) : <p className="muted small">Members list agents they built from their Scores tab.</p>}
      </section>
      {league.awards.length > 0 && (
        <section className="panel glass-card">
          <h2>Awards</h2>
          <ul className="plain small">{league.awards.map((a) => <li key={a.id}>{a.quarter} · {net.pods.find((p) => p.id === a.podId)?.name ?? 'Pod'}: {a.credits} Credits</li>)}</ul>
        </section>
      )}
    </>
  );
}
