// A member's side of the growth engine: the assessments and milestones they run, their score and plans, the school,
// and their money (earnings, tax set-aside, Credits). Members never see a client's link, SIXXAB's split or anyone
// else's earnings. Every change here is the member's own choice; a person at SIXXAB decides what follows.
import React, { useState } from 'react';
import { money, usePost } from './AgentRun';
import { AssessmentForm, Scorecard } from './CxoEngine';
import { day, nice, pct, type Vocab } from './cxoShared';
import type { MemberView } from '../../core/network';
import { payPlan } from '../../core/earnings';
import type { MemberWork } from '../../core/engine';
import type { memberLeague } from '../../core/league';

export type MemberLeague = ReturnType<typeof memberLeague>;

// ---------- Work: assessments and milestones ----------

export function WorkTab({ work, vocab, reload }: { work: MemberWork; vocab: Vocab; reload: () => void }) {
  const { busy, msg, post } = usePost('/api/network', reload);
  const [open, setOpen] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  return (
    <>
      {msg && <p className="error">{msg}</p>}
      <section className="panel glass-card">
        <p className="eyebrow">Step 2 of every lead</p>
        <h2>Assessments</h2>
        <p className="muted small">For each lead you run, write down the current state across business, technology, spending, process and people, plus a few numbers. SIXXAB turns it into three priced options for the client. You can update it until the proposal is shared.</p>
        {work.assessments.length ? (
          <ul className="sequence">{work.assessments.map((a) => (
            <li key={a.leadId}>
              <div className="row-between">
                <strong>{a.client}</strong>
                <span className={`pill ${a.locked ? 'pill-done' : a.assessment ? 'pill-awaiting_approval' : 'pill'}`}>{a.locked ? 'Proposal shared' : a.assessment ? 'Written' : 'Not written yet'}</span>
              </div>
              <p className="small muted">{nice(a.objective)} · {a.region === 'IN' ? 'India' : 'United States'}</p>
              {a.locked ? (
                <p className="small">{a.assessment?.goal}</p>
              ) : open === a.leadId ? (
                <AssessmentForm vocab={vocab} leadId={a.leadId} client={a.client} initial={a.assessment} admin={false} busy={busy === `as-${a.leadId}`}
                  onSubmit={async (assessment) => { const ok = await post(`as-${a.leadId}`, { action: 'assessment_submit', assessment }); if (ok) setOpen(null); return ok; }} />
              ) : (
                <div className="row-end"><button type="button" className="btn-mini" onClick={() => setOpen(a.leadId)}>{a.assessment ? 'Update assessment' : 'Write assessment'}</button></div>
              )}
            </li>
          ))}</ul>
        ) : <p className="muted small">Accept a lead under Leads and its assessment shows here.</p>}
      </section>

      <section className="panel glass-card">
        <h2>Milestones you lead</h2>
        <p className="muted small">Mark a milestone delivered when the work is done. SIXXAB's QA reviews it and the client scores it; your payout is prepared once it's accepted and paid.</p>
        {work.milestones.length ? (
          <ul className="sequence">{work.milestones.map((m) => (
            <li key={m.id}>
              <div className="row-between"><strong>{m.title}: {m.label}</strong><span className="pill">{nice(m.work)}</span></div>
              <p className="small muted">Due {m.dueBy}{m.reworks ? ` · ${m.reworks} rework${m.reworks === 1 ? '' : 's'}` : ''}{m.client?.accept ? ` · client scored ${m.client.score}/5` : ''}</p>
              {m.qa && !m.qa.accept && m.qa.note && <p className="small">QA asked: {m.qa.note}</p>}
              {m.client && !m.client.accept && m.client.note && <p className="small">The client asked: "{m.client.note}"</p>}
              {(m.work === 'pending' || m.work === 'rework') && (
                <div className="row-end" style={{ gap: 6 }}>
                  <input aria-label="What was delivered" placeholder="What you delivered (optional)" value={notes[m.id] ?? ''} onChange={(e) => setNotes({ ...notes, [m.id]: e.target.value })} style={{ maxWidth: 260 }} />
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`md-${m.id}`, { action: 'milestone_delivered', milestoneId: m.id, note: notes[m.id] ?? '' })}>{busy === `md-${m.id}` ? 'Saving…' : 'Mark delivered'}</button>
                </div>
              )}
            </li>
          ))}</ul>
        ) : <p className="muted small">Milestones show here when you lead an engagement.</p>}
      </section>
    </>
  );
}

// ---------- Scores: scorecard, plans, appeals, agent listings ----------

export function ScoresTab({ league, vocab, reload }: { league: MemberLeague; vocab: Vocab; reload: () => void }) {
  const { busy, msg, post } = usePost('/api/network', reload);
  const [ask, setAsk] = useState('');
  const [appeal, setAppeal] = useState({ about: '', note: '' });
  const [agent, setAgent] = useState({ name: '', summary: '' });
  const tier = league.tiers.find((t) => t.id === league.score.tier);
  return (
    <>
      {msg && <p className="error">{msg}</p>}
      <section className="panel glass-card">
        <p className="eyebrow">Your score, last six months</p>
        <Scorecard card={league.score} />
        {league.rank > 0 && <p className="small muted">{league.rank} of {league.of} active members this quarter ({league.quarter}).</p>}
        {tier && <p className="small">{tier.label} unlocks: {tier.unlocks}.</p>}
        <p className="fine">Client ratings, first-time QA, on-time delivery, certification and helping others (teaching, cases, agents others use). Scores are guidance; a person decides anything that follows from them.</p>
      </section>

      {league.pod && (
        <section className="panel glass-card">
          <p className="eyebrow">{league.quarter} league</p>
          <h2>{league.pod.name}</h2>
          {league.pod.standing ? (
            <p>{league.pod.standing.total ?? '–'} points{league.pod.standing.bonus ? ` (including +${league.pod.standing.bonus} for lending people)` : ''} · {league.pod.rank} of {league.pod.of} pods{league.pod.standing.tier ? ` · ${nice(league.pod.standing.tier)}` : ''}{league.pod.standing.awarded ? ' · award granted' : ''}</p>
          ) : <p className="muted small">Not enough work yet to rank.</p>}
          {league.pod.standing?.heldBack && <p className="notice">Held back this quarter: first-time QA is under {pct(vocab.league?.league.qualityFloor ?? 0.7)}.</p>}
        </section>
      )}

      <section className="panel glass-card">
        <h2>Improvement plans</h2>
        {league.plans.length ? (
          <ul className="sequence">{league.plans.map((p) => (
            <li key={p.id}>
              <div className="row-between"><strong>{p.reason}</strong><span className="pill">{nice(p.status)}</span></div>
              <p className="small muted">Target {p.target}{p.scoreAtStart !== null ? ` from ${p.scoreAtStart}` : ''}</p>
              <ul className="small">{p.steps.map((s, i) => <li key={i}>By day {s.days}: {s.text}</li>)}</ul>
              {p.status === 'draft' && <div className="row-end"><button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`pa-${p.id}`, { action: 'plan_agree', planId: p.id })}>Agree to this plan</button></div>}
            </li>
          ))}</ul>
        ) : <p className="muted small">No plans. Ask for one any time.</p>}
        <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('plan', { action: 'plan_request', note: ask })) setAsk(''); }}>
          <label className="field"><span>Ask for a plan</span><input value={ask} onChange={(e) => setAsk(e.target.value)} maxLength={300} placeholder="What you'd like to get better at" /></label>
          <div className="row-end"><button className="btn-ghost" disabled={!!busy}>Ask the Coach</button></div>
        </form>
      </section>

      <section className="panel glass-card">
        <h2>Something look wrong?</h2>
        <p className="muted small">Appeal a score, a QA decision or a rating. A person at SIXXAB answers.</p>
        {league.appeals.length > 0 && <ul className="plain small">{league.appeals.map((a) => <li key={a.id}>{day(a.createdAt)} · {a.about}: {nice(a.status)}{a.answer ? `. ${a.answer}` : ''}</li>)}</ul>}
        <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('appeal', { action: 'appeal', ...appeal })) setAppeal({ about: '', note: '' }); }}>
          <label className="field"><span>About</span><input value={appeal.about} onChange={(e) => setAppeal({ ...appeal, about: e.target.value })} maxLength={120} required placeholder="QA on the Acme milestone" /></label>
          <label className="field"><span>What happened</span><textarea rows={3} value={appeal.note} onChange={(e) => setAppeal({ ...appeal, note: e.target.value })} maxLength={1500} required /></label>
          <div className="row-end"><button className="btn-ghost" disabled={!!busy}>Send appeal</button></div>
        </form>
      </section>

      <section className="panel glass-card">
        <h2>Agents you built</h2>
        <p className="muted small">List an agent you built for other teams to use. Once SIXXAB approves it, you earn {vocab.league?.royalty ?? 25} Credits each time another team uses it, within your monthly cap.</p>
        {league.listings.length > 0 && <ul className="plain small">{league.listings.map((l) => <li key={l.id}>{l.name}: {nice(l.status)} · used {l.uses} time{l.uses === 1 ? '' : 's'} · {l.royalties} Credits</li>)}</ul>}
        <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('agent', { action: 'agent_list', ...agent })) setAgent({ name: '', summary: '' }); }}>
          <label className="field"><span>Agent name</span><input value={agent.name} onChange={(e) => setAgent({ ...agent, name: e.target.value })} maxLength={80} required /></label>
          <label className="field"><span>What it does</span><textarea rows={2} value={agent.summary} onChange={(e) => setAgent({ ...agent, summary: e.target.value })} maxLength={800} required /></label>
          <div className="row-end"><button className="btn-ghost" disabled={!!busy}>List for review</button></div>
        </form>
      </section>
    </>
  );
}

// ---------- School ----------

export function SchoolTab({ league, vocab, reload, credits, currency }: { league: MemberLeague; vocab: Vocab; reload: () => void; credits: number; currency: 'USD' | 'INR' }) {
  const { busy, msg, post } = usePost('/api/network', reload);
  const [use, setUse] = useState<Record<string, string>>({});
  const s = league.school;
  const share = vocab.league?.creditShareMax ?? 0.5;
  const creditValue = currency === 'INR' ? vocab.league?.creditInr ?? 85 : 1;
  return (
    <>
      {msg && <p className="error">{msg}</p>}
      <section className="panel glass-card">
        <p className="eyebrow">SIXXAB School</p>
        <h2>{s.certification === 'none' ? 'Not certified yet' : `${nice(s.certification)} certified`}</h2>
        {s.dueAt && <p className="small">Recertify by {day(s.dueAt)}. Leads stop being offered to you if it lapses.</p>}
        <p className="muted small">Pay up to {pct(share)} of a course in Credits. Passing earns Credits back, within your monthly cap. Fees are paid outside SIXXAB; SIXXAB records the payment and the exam result.</p>
      </section>
      <section className="panel glass-card">
        <h2>Tracks</h2>
        <ul className="sequence">{s.options.map((t) => {
          const listPrice = currency === 'INR' ? t.inr : t.usd;
          const price = t.founding ? 0 : listPrice;
          const maxCredits = Math.min(credits, Math.floor((price * share) / creditValue));
          const n = Math.max(0, Math.min(maxCredits, Number(use[t.id] ?? 0) || 0));
          return (
            <li key={t.id}>
              <div className="row-between"><strong>{t.label}</strong><span>{t.founding ? <><s className="muted">{money(listPrice, currency)}</s> Free</> : money(price, currency)}</span></div>
              {t.founding && <p className="small">Free under the founding member offer. {t.freeSeats} free {t.freeSeats === 1 ? 'seat' : 'seats'} left.</p>}
              <p className="small muted">{t.who} · {t.taughtBy} · pass to earn {t.credits} Credits{t.fastTrack ? ' · you qualify for the short exam' : ''}</p>
              {t.open ? (
                <div className="row-end" style={{ gap: 6 }}>
                  {maxCredits > 0 && <label className="small">Credits to use (up to {maxCredits})<input type="number" min={0} max={maxCredits} value={use[t.id] ?? ''} onChange={(e) => setUse({ ...use, [t.id]: e.target.value })} style={{ width: 80, marginLeft: 6 }} /></label>}
                  <span className="small muted">{t.founding ? 'You pay nothing' : `You pay ${money(Math.max(0, price - n * creditValue), currency)}`}</span>
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`en-${t.id}`, { action: 'school_enroll', track: t.id, credits: n })}>{busy === `en-${t.id}` ? 'Enrolling…' : 'Enrol'}</button>
                </div>
              ) : <p className="small muted">{t.why}</p>}
            </li>
          );
        })}</ul>
      </section>
      {s.enrollments.length > 0 && (
        <section className="panel glass-card">
          <h2>Your courses</h2>
          <div className="table-wrap"><table><thead><tr><th>Track</th><th>Status</th><th>Paid</th><th>Exam</th></tr></thead><tbody>
            {s.enrollments.map((x) => (
              <tr key={x.id}>
                <td>{vocab.league?.tracks.find((t) => t.id === x.track)?.label ?? nice(x.track)}</td>
                <td>{nice(x.status)}{x.founding ? <div className="fine">Free: founding member offer</div> : null}{x.status === 'enrolled' && x.cashDue > 0 ? <div className="fine">Waiting for your {money(x.cashDue, x.currency)} fee to be recorded</div> : null}</td>
                <td>{money(x.cashDue, x.currency)}{x.creditsUsed ? ` + ${x.creditsUsed} Credits` : ''}</td>
                <td>{x.examScore ?? '–'}{x.creditsEarned ? ` · +${x.creditsEarned} Credits` : ''}</td>
              </tr>
            ))}
          </tbody></table></div>
        </section>
      )}
    </>
  );
}

// ---------- SIXXAB Money: earnings, pay plan, set-aside, Credits ----------
// The member's earnings app, in SIXXAB Money's look: each job and milestone with their seat and share, what each month
// brought in, and a plain pay plan (tax first, steady pay, a buffer). Education only: SIXXAB pays the full share and
// withholds nothing. Credits stay closed-loop: no cash value, no cash-out, no transfers.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (k: string) => `${MONTHS[Number(k.slice(5, 7)) - 1] ?? ''} ${k.slice(2, 4)}`;
const SEAT: Record<string, string> = { lead: 'Pod lead', specialist: 'Specialist', associate: 'Associate', pod: 'Pod owner' };

export function MoneyTab({ league, me, reload }: { league: MemberLeague; me: MemberView; reload: () => void }) {
  const { busy, msg, post } = usePost('/api/network', reload);
  const m = league.money;
  const [p, setP] = useState(String(m.setAsidePct));
  const e = me.earnings;
  const months = e.months ?? [];
  const plan = payPlan(months, m.setAsidePct);
  const top = Math.max(1, ...months.map((x) => x.paidUsd + x.comingUsd));
  return (
    <div className="sxm">
      {msg && <p className="error">{msg}</p>}
      <section className="sxm-band">
        <div>
          <p className="sxm-brand">SIXXAB <b>Money</b></p>
          <h2>Your earnings</h2>
          <p className="small">Every job you're paid for, your share and when it's paid, in one place.</p>
        </div>
        <div className="sxm-totals">
          <div><span>Being prepared</span><strong>{money(m.preparedUsd)}</strong></div>
          <div><span>Approved</span><strong>{money(m.approvedUsd)}</strong></div>
          <div><span>Paid</span><strong>{money(m.paidUsd)}</strong></div>
        </div>
      </section>

      <section className="panel sxm-card">
        <h2>By month</h2>
        <p className="muted small">This quarter so far: {money(m.quarterUsd)}. A person at SIXXAB approves each payout, milestone by milestone.</p>
        <div className="sxm-bars" role="list" aria-label="Earnings by month">
          {months.map((x) => (
            <div key={x.month} className="sxm-bar" role="listitem" aria-label={`${monthLabel(x.month)}: ${money(x.paidUsd)} paid, ${money(x.comingUsd)} coming`}>
              <div className="sxm-col">
                <i className="coming" style={{ height: `${(x.comingUsd / top) * 100}%` }} />
                <i className="paid" style={{ height: `${(x.paidUsd / top) * 100}%` }} />
              </div>
              <b>{x.paidUsd + x.comingUsd ? money(x.paidUsd + x.comingUsd) : '–'}</b>
              <span>{monthLabel(x.month)}</span>
            </div>
          ))}
        </div>
        <p className="small sxm-key"><i className="paid" /> Paid <i className="coming" /> Approved or being prepared</p>
      </section>

      <section className="panel sxm-card">
        <h2>Jobs and payouts</h2>
        {e.lines.length ? (
          <div className="table-wrap"><table><thead><tr><th>Job</th><th>Your seat</th><th>Your share</th><th>Status</th></tr></thead><tbody>
            {e.lines.map((l, i) => <tr key={i}><td>{l.title}{l.at ? <span className="muted small"> · {day(l.at)}</span> : null}</td><td>{SEAT[l.role] ?? nice(String(l.role ?? ''))}</td><td>{money(l.localAmount, l.currency)}{l.currency !== 'USD' ? <span className="muted small"> ({money(l.usd)})</span> : null}</td><td>{nice(l.status)}</td></tr>)}
          </tbody></table></div>
        ) : <p className="muted small">Your jobs show here once a milestone you worked on is accepted. Your share is set by your seat on the pod.</p>}
      </section>

      <section className="panel sxm-card">
        <h2>Your pay plan</h2>
        {plan.monthsCounted ? (
          <>
            <p className="muted small">Project income comes in uneven amounts. This plan, from your last {plan.monthsCounted} month{plan.monthsCounted === 1 ? '' : 's'} of payouts, turns it into steady pay. It's education, not tax or financial advice.</p>
            <ol className="sxm-plan">
              <li><span>Average paid a month</span><strong>{money(plan.avgMonthlyUsd)}</strong></li>
              <li><span>Set aside for tax ({plan.setAsidePct}%)</span><strong>{money(plan.taxMonthlyUsd)}</strong></li>
              <li><span>Steady pay to yourself</span><strong>{money(plan.steadyPayUsd)}</strong></li>
              <li><span>Into your buffer</span><strong>{money(plan.toBufferUsd)}</strong></li>
            </ol>
            <p className="small">Keep the buffer growing until it holds {money(plan.bufferGoalUsd)}, three months of steady pay, so a quiet month doesn't change what you pay yourself.</p>
          </>
        ) : <p className="muted small">Your pay plan appears after your first payout: tax set aside first, steady pay to yourself, and the rest into a buffer.</p>}
        <p className="small"><a href="https://money.sixxab.com/join" target="_blank" rel="noopener noreferrer">Get the free SIXXAB Money coach</a> for a 90-day plan, debt and savings goals.</p>
      </section>

      <section className="panel sxm-card">
        <h2>Tax set-aside</h2>
        <p className="muted small">A reminder only: SIXXAB pays you the full amount and doesn't withhold tax. Pick a share of what you're paid to set aside yourself.</p>
        <p>{m.setAsidePct}% of {money(m.paidUsd)} paid is <strong>{money(m.setAsideUsd)}</strong> to set aside.</p>
        <form className="row-end" style={{ gap: 6 }} onSubmit={(ev) => { ev.preventDefault(); void post('tax', { action: 'set_tax_setaside', pct: Number(p) }); }}>
          <label className="small">Set aside %<input type="number" min={0} max={40} value={p} onChange={(ev) => setP(ev.target.value)} style={{ width: 72, marginLeft: 6 }} /></label>
          <button className="btn-mini" disabled={!!busy}>Save</button>
        </form>
      </section>

      <section className="panel sxm-card">
        <p className="eyebrow">SIXXAB Credits</p>
        <h2>{m.credits.toLocaleString('en-US')} Credits</h2>
        <p className="muted small">{m.creditsThisMonth} of {m.creditCap} earned this month, for top ratings, referrals and certifications. Credits pay for school courses and tools inside SIXXAB. They have no cash value, can't be cashed out and can't be sent to another member.</p>
        {m.ledger.length ? (
          <div className="table-wrap"><table><thead><tr><th>Date</th><th>What</th><th>Credits</th></tr></thead><tbody>
            {m.ledger.map((x) => <tr key={x.id}><td>{day(x.at)}</td><td>{nice(x.kind)}{x.note ? `: ${x.note}` : ''}</td><td>{x.credit.startsWith('member:') ? '+' : '-'}{x.amount}</td></tr>)}
          </tbody></table></div>
        ) : <p className="muted small">No Credits yet.</p>}
      </section>
    </div>
  );
}
