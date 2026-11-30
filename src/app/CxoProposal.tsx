// The client's proposal page at /cxo/p/<token> (cxo.sixxab.com/p/<token>). No sign-in: the 128-bit link is the key. The
// client compares three options, picks one (with the Run retainer and outcome pricing if they want them), signs by
// typing their name, then pays and reviews each milestone here. It shows nothing about members, sources or SIXXAB's
// split. Payments run in Stripe or Razorpay test mode only until a person switches live payments on.
import React, { useEffect, useState } from 'react';
import { Brand, Spinner } from './ui';
import { money } from './AgentRun';
import type { ClientProposal, ClientMilestone, ProposalOption } from '../../core/engine';

async function call<T>(init?: { body: Record<string, unknown> }, token?: string): Promise<T> {
  const res = init
    ? await fetch('/api/network', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...init.body, token }) })
    : await fetch(`/api/network?proposal=${encodeURIComponent(token ?? '')}`);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export default function CxoProposal({ token }: { token: string }) {
  const [p, setP] = useState<ClientProposal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const paid = new URLSearchParams(location.search).get('paid') === '1';
  useEffect(() => {
    document.title = 'Your proposal · SIXXAB';
    // A private link: keep it out of search even if it is shared somewhere public.
    const robots = document.querySelector('meta[name="robots"]') ?? document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'robots' }));
    robots.setAttribute('content', 'noindex, nofollow');
    call<{ proposal: ClientProposal }>(undefined, token).then((r) => setP(r.proposal), (e) => setError(e instanceof Error ? e.message : 'This proposal link is not valid'));
  }, [token]);
  async function send(body: Record<string, unknown>): Promise<string | null> {
    try {
      const r = await call<{ proposal: ClientProposal }>({ body }, token);
      setP(r.proposal);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'Could not save. Please try again.';
    }
  }

  return (
    <div className="app">
      <header className="app-top"><Brand /><div className="app-user"><span className="muted small">Your proposal</span></div></header>
      <main className="app-main stack" style={{ maxWidth: 880, margin: '0 auto' }}>
        {error ? <section className="panel glass-card"><h2>This link isn't working</h2><p className="muted">{error}. Please reply to your SIXXAB contact for a fresh link.</p></section>
          : !p ? <Spinner label="Opening your proposal…" />
          : <Proposal p={p} send={send} paid={paid} />}
      </main>
    </div>
  );
}

function Proposal({ p, send, paid }: { p: ClientProposal; send: (b: Record<string, unknown>) => Promise<string | null>; paid: boolean }) {
  const chosen = p.signature ? p.options.find((o) => o.id === p.signature!.optionId) ?? null : null;
  return (
    <>
      <section className="panel glass-card">
        <p className="eyebrow">Proposal for {p.client}</p>
        <h1 style={{ margin: '4px 0 8px' }}>{p.status === 'countersigned' ? 'Your project' : p.status === 'sent' ? 'Pick the option that fits' : 'Your proposal'}</h1>
        {p.summary && <p className="prewrap">{p.summary}</p>}
        {p.testMode && <p className="notice">Payments on this page are in test mode. No real money moves.</p>}
        {paid && <p className="notice">Thank you. Your payment is being confirmed and will show here shortly.</p>}
      </section>

      {p.status === 'declined' && <section className="panel glass-card"><p>You declined this proposal. Thank you for considering SIXXAB. Reply to your contact any time to pick it back up.</p></section>}
      {p.status === 'withdrawn' && <section className="panel glass-card"><p>This proposal was withdrawn. Your SIXXAB contact will send an updated one.</p></section>}

      {(p.status === 'sent' || p.status === 'signed') && <Options p={p} />}
      {p.status === 'sent' && <Sign p={p} send={send} />}
      {p.status === 'signed' && chosen && (
        <section className="panel glass-card">
          <h2>Signed. Thank you.</h2>
          <p>{p.signature!.name} signed for the {chosen.label} option on {p.signature!.at.slice(0, 10)}{p.signature!.retainer ? ', with the Run retainer' : ''}{p.signature!.outcome ? ', with outcome-based pricing' : ''}.</p>
          <p className="muted small">SIXXAB countersigns next. Your milestones and the first invoice then show on this page.</p>
        </section>
      )}
      {p.status === 'countersigned' && <Milestones p={p} chosen={chosen} send={send} />}

      {p.status !== 'declined' && p.status !== 'withdrawn' && (
        <section className="panel glass-card">
          <h2>Terms in plain words</h2>
          <ol className="small">{p.terms.map((t) => <li key={t} style={{ marginBottom: 8 }}>{t}</li>)}</ol>
          <p className="fine">Version {p.termsVersion}. Questions? Reply to your SIXXAB contact.</p>
        </section>
      )}
    </>
  );
}

function OptionFacts({ o, currency }: { o: ProposalOption; currency: string }) {
  return (
    <>
      <p className="small">{o.scope}</p>
      <p style={{ margin: '8px 0 4px' }}><strong style={{ fontSize: '1.4em' }}>{money(o.price, currency)}</strong> <span className="muted small">over {o.weeks} weeks</span></p>
      {o.monthlySaving > 0 && <p className="small">Estimated saving {money(o.monthlySaving, currency)} a month{o.paybackMonths ? `, paying for itself in about ${o.paybackMonths} months` : ''}.</p>}
      <p className="small muted">Optional Run retainer after delivery: {money(o.retainerMonthly, currency)} a month.</p>
    </>
  );
}

function Options({ p }: { p: ClientProposal }) {
  return (
    <section className="grid3" aria-label="Options">
      {p.options.map((o) => (
        <article key={o.id} className="panel glass-card" style={o.id === p.recommended ? { outline: '2px solid var(--gold)' } : undefined}>
          <div className="row-between"><h2 style={{ margin: 0 }}>{o.label}</h2>{o.id === p.recommended && <span className="pill pill-done">Recommended</span>}</div>
          <OptionFacts o={o} currency={p.currency} />
        </article>
      ))}
      {p.feeCredit > 0 && <p className="small muted" style={{ gridColumn: '1 / -1' }}>The {money(p.feeCredit, p.currency)} assessment fee you paid comes off the first milestone.</p>}
    </section>
  );
}

function Sign({ p, send }: { p: ClientProposal; send: (b: Record<string, unknown>) => Promise<string | null> }) {
  const [f, setF] = useState({ optionId: p.recommended as string, retainer: false, outcome: false, name: '', title: '', email: '', agree: false });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const o = p.options.find((x) => x.id === f.optionId)!;
  async function go(body: Record<string, unknown>) {
    setBusy(true);
    setMsg(await send(body));
    setBusy(false);
  }
  return (
    <section className="panel glass-card">
      <h2>Choose and sign</h2>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void go({ action: 'client_sign', ...f }); }}>
        <fieldset className="field" style={{ border: 0, padding: 0 }}>
          <legend>Option</legend>
          {p.options.map((x) => (
            <label key={x.id} className="check"><input type="radio" name="option" checked={f.optionId === x.id} onChange={() => setF({ ...f, optionId: x.id })} /> {x.label}: {money(x.price, p.currency)}, {x.weeks} weeks</label>
          ))}
        </fieldset>
        <label className="check"><input type="checkbox" checked={f.retainer} onChange={(e) => setF({ ...f, retainer: e.target.checked })} /> Add the Run retainer after delivery: {money(o.retainerMonthly, p.currency)} a month, cancel with 30 days' notice</label>
        {p.outcomeAllowed && <label className="check"><input type="checkbox" checked={f.outcome} onChange={(e) => setF({ ...f, outcome: e.target.checked })} /> Use outcome-based pricing: {Math.round(p.outcomeShare * 100)}% of the fee ({money(Math.round(o.price * p.outcomeShare), p.currency)}) is due only if the saving we agree is measured</label>}
        <div className="grid2">
          <label className="field"><span>Your full name</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={80} autoComplete="name" /></label>
          <label className="field"><span>Your title</span><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={80} autoComplete="organization-title" /></label>
          <label className="field"><span>Your email</span><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required maxLength={120} autoComplete="email" /></label>
        </div>
        <label className="check"><input type="checkbox" checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} required /> I've read the terms below and agree to them for {p.client}. Typing my name is my signature.</label>
        {msg && <p className="error">{msg}</p>}
        <div className="row-between">
          <button type="button" className="btn-ghost" onClick={() => setDeclining(!declining)}>Not now</button>
          <button className="btn-primary" disabled={busy || !f.agree}>{busy ? 'Signing…' : `Sign for ${o.label}`}</button>
        </div>
      </form>
      {declining && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void go({ action: 'client_decline', reason }); }}>
          <label className="field"><span>Anything we should know? (optional)</span><textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></label>
          <div className="row-end"><button className="btn-ghost" disabled={busy}>Decline this proposal</button></div>
        </form>
      )}
    </section>
  );
}

const PAY_LABEL: Record<string, string> = { planned: 'Not invoiced yet', invoiced: 'Invoice sent', paid: 'Paid', waived: 'Nothing due' };
const WORK_LABEL: Record<string, string> = { pending: 'In progress', delivered: 'Ready for your review', accepted: 'Accepted', rework: 'Being changed' };

function Milestones({ p, chosen, send }: { p: ClientProposal; chosen: ProposalOption | null; send: (b: Record<string, unknown>) => Promise<string | null> }) {
  return (
    <section className="panel glass-card">
      <h2>{chosen ? `${chosen.label}: milestones` : 'Milestones'}</h2>
      <p className="muted small">Pay each invoice from here, and review each milestone once it's delivered.</p>
      <ul className="sequence">{p.milestones.map((m) => <MilestoneRow key={m.id} m={m} currency={p.currency} send={send} />)}</ul>
    </section>
  );
}

function MilestoneRow({ m, currency, send }: { m: ClientMilestone; currency: string; send: (b: Record<string, unknown>) => Promise<string | null> }) {
  const [score, setScore] = useState(5);
  const [note, setNote] = useState('');
  const [changes, setChanges] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function review(accept: boolean) {
    setBusy(true);
    setMsg(await send({ action: 'client_review', milestoneId: m.id, accept, score, note }));
    setBusy(false);
  }
  return (
    <li>
      <div className="row-between"><strong>{m.label}</strong><span>{money(m.amount, currency)}</span></div>
      <p className="small muted">Due by {m.dueBy} · {PAY_LABEL[m.payment] ?? m.payment}{m.kind !== 'outcome' ? ` · ${WORK_LABEL[m.work] ?? m.work}` : ''}</p>
      {m.note && <p className="small">{m.note}</p>}
      {m.payUrl && <p><a className="btn-primary" href={m.payUrl} target="_blank" rel="noopener noreferrer">Pay {money(m.amount, currency)}</a></p>}
      {m.payment === 'invoiced' && !m.payUrl && <p className="small">SIXXAB sent the payment details for this invoice.</p>}
      {m.review && <p className="small">Your review: {m.review.accept ? `accepted, ${m.review.score} out of 5` : 'asked for changes'}{m.review.note ? `: "${m.review.note}"` : ''}</p>}
      {m.canReview && (
        <div className="form">
          <label className="field"><span>How did we do? (1 to 5)</span>
            <select value={score} onChange={(e) => setScore(Number(e.target.value))}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
          {(changes || m.canReview === 'score') && <label className="field"><span>{changes ? 'What should we change?' : 'Anything to add? (optional)'}</span><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={600} /></label>}
          {msg && <p className="error">{msg}</p>}
          <div className="row-end">
            {m.canReview === 'full' && <button type="button" className="btn-ghost" disabled={busy} onClick={() => (changes ? void review(false) : setChanges(true))}>{changes ? 'Send changes' : 'Ask for changes'}</button>}
            {!changes && <button type="button" className="btn-primary" disabled={busy} onClick={() => void review(true)}>{busy ? 'Saving…' : 'Accept'}</button>}
          </div>
        </div>
      )}
    </li>
  );
}
