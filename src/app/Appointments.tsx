// CRM tab: Qualified appointments. Meta ads → VSL + qualification funnel → booked call → showed up → closed revenue, and
// after the win: how the deal pays and how it is delivered. The owner's numbers against their own targets, the board,
// what needs them, the funnel's settings, follow-up emails, money and delivery, the sales playbook, and the Meta loop.
// Everything here reads the business's own CRM. Nothing reaches a prospect unless the owner switched reminders or
// follow-up on, or presses Send on one email. Payments are records of money received elsewhere; nothing moves money.
import React, { useState } from 'react';
import { api } from '../lib/auth';
import { money } from './AgentRun';
import { AdsFlow, type AdsView } from './AdsFlow';
import { OneClickAds } from './OneClickAds';
import { Fold, reveal } from './Fold';
import { useLoad } from './useLoad';
import { Spinner } from './ui';
import type {
  ApptAction, ApptMetrics, ApptStage, Appointment, BoardCard, Balance, Client, DeliveryModel, Funnel, NurtureSent, Question, SignalRecord, Targets, Track,
} from '../../core/appointments';

interface View {
  funnel: Funnel; url: string; business: string; board: BoardCard[]; actions: ApptAction[];
  metrics: { month: ApptMetrics; prev: ApptMetrics; all: ApptMetrics }; spend: Record<string, number>; home: boolean; admin: boolean; healthcare: boolean;
  meta: { ready: boolean; pixelSet: boolean; tokenSet: boolean; testing: boolean; sends: boolean; recent: SignalRecord[] };
  mail: { enabled: boolean; sender: boolean };
  followUp: { due: { contactId: string; name: string; track: Track; label: string; step: number }[]; recent: (NurtureSent & { name: string; label: string })[]; optedOut: number };
  clients: { contactId: string; name: string; company: string; value: number; balance: Balance; client: Client | null }[];
  ads: AdsView;
}

const STAGES: ApptStage[] = ['new', 'qualified', 'booked', 'showed', 'won'];
const STAGE_LABEL: Record<ApptStage, string> = { new: 'New from Meta ads', qualified: 'Qualified', booked: 'Booked', showed: 'Showed up', won: 'Closed revenue', filtered: 'Filtered out', 'no-show': 'No-show', lost: 'Lost' };
const MODEL_LABEL: Record<DeliveryModel, string> = { coaching: 'Coaching', dwy: 'Done with you', dfy: 'Done for you (agency)' };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pct = (n: number | null) => (n === null ? '—' : `${n}%`);
const when = (iso: string, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

type Post = (key: string, body: Record<string, unknown>, ok?: string) => Promise<boolean>;

export function Appointments({ goApprovals }: { goApprovals: () => void }) {
  const { data, error, reload } = useLoad<View>('/api/appointments');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const post: Post = async (key, body, ok) => {
    setBusy(key);
    setMsg(null);
    try {
      const r = await api<{ sent?: boolean; detail?: string }>('/api/appointments', { method: 'POST', body: JSON.stringify(body) });
      if (r.detail) setMsg({ ok: r.sent !== false, text: r.detail });
      else if (ok) setMsg({ ok: true, text: ok });
      reload();
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
      return false;
    } finally {
      setBusy(null);
    }
  };
  if (error) return <Fold id="appointments" title="Qualified appointments"><p className="error">{error}</p></Fold>;
  if (!data) return <Fold id="appointments" title="Qualified appointments" open><Spinner label="Loading appointments…" /></Fold>;
  const m = data.metrics.month;
  const note = msg && <p className={msg.ok ? 'notice' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>;
  return (
    <>
      <Overview v={data} busy={busy} post={post} note={note} />
      <OneClickAds a={data.ads} currency={m.currency === 'INR' ? 'INR' : 'USD'} reload={reload} />
      <AdsFlow key={data.ads.brief.savedAt ?? 'new'} a={data.ads} currency={m.currency} busy={busy} post={post} reload={reload} goApprovals={goApprovals} />
      <ApptBoard v={data} busy={busy} post={post} />
      <FunnelSettings v={data} busy={busy} post={post} />
      <FollowUp v={data} busy={busy} post={post} />
      <MoneyAndDelivery v={data} busy={busy} post={post} hint={`${m.activeClients} client${m.activeClients === 1 ? '' : 's'}${m.outstanding ? ` · ${money(m.outstanding, m.currency)} owed` : ''}`} />
      <Playbook v={data} />
      <MetaLoop v={data} busy={busy} post={post} />
    </>
  );
}

// ---------- the numbers against the owner's targets ----------

function Overview({ v, busy, post, note }: { v: View; busy: string | null; post: Post; note: React.ReactNode }) {
  const [period, setPeriod] = useState<'month' | 'prev' | 'all'>('month');
  const [spend, setSpend] = useState('');
  const [copied, setCopied] = useState(false);
  const m = v.metrics[period];
  const t = v.funnel.targets;
  const c = m.currency;
  const vs = (ok: boolean | null, text: string) => <span className={`small ${ok === null ? 'muted' : ok ? 'good' : 'warn'}`}>{text}</span>;
  const inRange = (x: number | null, lo: number, hi: number) => (x === null ? null : x >= lo && x <= hi);
  const tiles: [string, string, React.ReactNode][] = [
    ['Cost per qualified appointment', m.costPerQualifiedAppt === null ? '—' : money(m.costPerQualifiedAppt, c), vs(m.costPerQualifiedAppt === null ? null : m.costPerQualifiedAppt <= t.costHigh, `target ${money(t.costLow, c)} to ${money(t.costHigh, c)}`)],
    ['Show-up rate', pct(m.showRate), vs(m.showRate === null ? null : m.showRate >= t.showRate, `target ${t.showRate}%${m.awaitingOutcome ? ` · ${m.awaitingOutcome} to mark` : ''}`)],
    ['Close rate', pct(m.closeRate), vs(inRange(m.closeRate, t.closeLow, 100), `target ${t.closeLow} to ${t.closeHigh}% of calls held`)],
    ['Pipeline', money(m.pipelineValue, c), <span className="muted small">{m.booked} booked call{m.booked === 1 ? '' : 's'}</span>],
    ['Closed revenue', money(m.closedRevenue, c), <span className="muted small">{m.won} won</span>],
    ['ROI', m.roi === null ? '—' : `${m.roi}x`, <span className="muted small">closed revenue ÷ ad spend</span>],
    ['Ad spend a day', m.adsPerDay === null ? '—' : money(m.adsPerDay, c), vs(m.adsPerDay === null ? null : m.adsPerDay <= t.adsDailyHigh, `plan ${money(t.adsDailyLow, c)} to ${money(t.adsDailyHigh, c)}`)],
    ['Monthly churn', pct(m.churnRate), vs(m.churnRate === null ? null : m.churnRate <= t.churn, `target ${t.churn}% or less`)],
  ];
  const month = new Date().toISOString().slice(0, 7);
  return (
    <Fold id="appointments" title="Qualified appointments" eyebrow="Meta ads → qualification funnel → booked call → closed revenue" open
      hint={`${v.metrics.month.booked} booked this month · show-up ${pct(v.metrics.month.showRate)}${v.actions.length ? ` · ${v.actions.length} need you` : ''}`}>
      <p className="muted small">Your funnel only lets qualified people book. These numbers come from your own CRM and are measured against the targets you set (Targets, below). They are not results anyone has promised.</p>
      <div className="row-between">
        <div className="small">Your funnel: <a href={v.url} target="_blank" rel="noopener noreferrer">{v.url}</a> {v.funnel.on ? <span className="pill pill-done">On</span> : <span className="pill">Off</span>}</div>
        <div className="row-end">
          <button type="button" className="btn-mini" onClick={async () => { try { await navigator.clipboard.writeText(v.url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard: the link is shown */ } }}>{copied ? 'Copied' : 'Copy link'}</button>
          <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post('onoff', { action: 'change', change: v.funnel.on ? 'off' : 'on' })}>{v.funnel.on ? 'Turn off' : 'Turn on'}</button>
        </div>
      </div>
      <div className="row-end">
        <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}><option value="month">This month</option><option value="prev">Last month</option><option value="all">All time</option></select>
      </div>
      <div className="cost-tiles">{tiles.map(([label, value, sub]) => <div key={label}><span className="muted small">{label}</span><strong>{value}</strong>{sub}</div>)}</div>
      <p className="muted small">{m.funnelLeads} took the funnel · {m.qualified} qualified{m.filterRate !== null ? ` (${m.filterRate}% filtered out)` : ''} · {m.showed} showed, {m.noShow} no-show · {money(m.collected, c)} collected · {m.followUps} follow-up email{m.followUps === 1 ? '' : 's'}</p>
      <form className="row-end" onSubmit={async (e) => { e.preventDefault(); if (await post('spend', { action: 'spend', month, amount: spend }, 'Ad spend saved.')) setSpend(''); }}>
        <label className="field" style={{ flex: '0 1 260px' }}><span>Meta ad spend this month {v.spend[month] !== undefined ? `(now ${money(v.spend[month], c)})` : ''}</span><input inputMode="decimal" value={spend} onChange={(e) => setSpend(e.target.value.replace(/[^\d.]/g, ''))} placeholder="From Ads Manager" /></label>
        <button type="submit" className="btn-ghost" disabled={!!busy || !spend}>Save spend</button>
      </form>
      {note}
      <h3>What needs you</h3>
      {v.actions.length === 0 ? <p className="muted small">Nothing right now.</p> : (
        <ul className="stack-sm" style={{ listStyle: 'none', padding: 0 }}>
          {v.actions.map((a) => (
            <li key={a.key} className="row-between">
              <span><strong className="small">{a.title}</strong><br /><span className="muted small">{a.why}</span></span>
              <span className="row-end">
                {a.kind === 'outcome' && a.apptId && <>
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(a.key, { action: 'outcome', apptId: a.apptId, showed: true })}>Showed up</button>
                  <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(a.key, { action: 'outcome', apptId: a.apptId, showed: false })}>No-show</button>
                </>}
                {a.kind === 'rebook' && a.apptId && <button type="button" className="btn-mini" disabled={!!busy || !v.mail.enabled} title={v.mail.enabled ? 'Emails them a link to pick a new time' : 'Email is not set up yet'} onClick={() => post(a.key, { action: 'remind', apptId: a.apptId, kind: 'rebook' })}>Send rebooking email</button>}
                {a.kind === 'confirm' && a.apptId && <button type="button" className="btn-mini" disabled={!!busy || !v.mail.enabled} onClick={() => post(a.key, { action: 'remind', apptId: a.apptId, kind: 'final' })}>Send a reminder now</button>}
                {a.kind === 'call' && <button type="button" className="btn-mini" onClick={() => reveal('appt-board')}>See on the board</button>}
                {(a.kind === 'terms' || a.kind === 'client' || a.kind === 'collect') && <button type="button" className="btn-mini" onClick={() => reveal('appt-money')}>Open</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Fold>
  );
}

// ---------- the board ----------

function ApptBoard({ v, busy, post }: { v: View; busy: string | null; post: Post }) {
  const tz = v.funnel.booking.tz;
  const side = v.board.filter((c) => !STAGES.includes(c.stage));
  return (
    <Fold id="appt-board" title="Appointment board" hint={STAGES.map((s) => `${v.board.filter((c) => c.stage === s).length} ${STAGE_LABEL[s].toLowerCase()}`).join(' · ')}>
      <p className="muted small">One card per person who took the funnel, came from a Meta ad, or has a call booked. Leads from your Meta lead form show under New until you mark them qualified.</p>
      <div className="board" role="list" aria-label="Appointment board">
        {STAGES.map((s) => {
          const list = v.board.filter((c) => c.stage === s);
          return (
            <div key={s} className="board-col" role="listitem">
              <div className="board-head"><strong>{STAGE_LABEL[s]}</strong><span className="muted small">{list.length}</span></div>
              <div className="board-cards">
                {list.length === 0 ? <p className="muted small">Nothing here.</p> : list.map((c) => <Card key={c.contactId} c={c} tz={tz} v={v} busy={busy} post={post} />)}
              </div>
            </div>
          );
        })}
      </div>
      {side.length > 0 && (
        <details className="head-group">
          <summary>Filtered out, no-shows and lost <span className="muted small">{side.length}</span></summary>
          <ul className="small">{side.map((c) => <li key={c.contactId}><strong>{c.name}</strong> · {STAGE_LABEL[c.stage]}{c.knockedOut ? ` (answer to "${c.knockedOut}")` : c.score !== null ? ` · score ${c.score}/100` : ''}</li>)}</ul>
        </details>
      )}
    </Fold>
  );
}

function Card({ c, tz, v, busy, post }: { c: BoardCard; tz: string; v: View; busy: string | null; post: Post }) {
  const [local, setLocal] = useState('');
  const [value, setValue] = useState('');
  const [leadId, setLeadId] = useState('');
  const a: Appointment | null = c.appt;
  const past = a ? Date.parse(a.at) + a.minutes * 60_000 <= Date.now() : false;
  return (
    <div className="board-card">
      <strong className="small">{c.company || c.name}</strong>
      {c.company && c.company !== c.name && <span className="small">{c.name}</span>}
      <span className="muted small">{[c.score !== null && `Score ${c.score}/100`, c.fromMeta && 'Meta ad', c.value > 0 && money(c.value, v.metrics.month.currency)].filter(Boolean).join(' · ')}</span>
      {a && a.status === 'booked' && <span className="small">{when(a.at, tz)}{a.confirmedAt ? ' · confirmed' : ''}</span>}
      {c.signals.length > 0 && <span className="muted small">Sent to Meta: {c.signals.join(', ')}</span>}
      {c.stage === 'new' && (
        <form onSubmit={(e) => { e.preventDefault(); post(`q:${c.contactId}`, { action: 'qualify', contactId: c.contactId, metaLeadId: leadId }); }}>
          <input aria-label={`Meta lead id for ${c.name}`} placeholder="Meta lead id (optional)" value={leadId} inputMode="numeric" onChange={(e) => setLeadId(e.target.value.replace(/\D/g, ''))} />
          <button type="submit" className="btn-mini" disabled={!!busy}>Mark qualified</button>
        </form>
      )}
      {c.stage === 'qualified' && (
        <form onSubmit={(e) => { e.preventDefault(); post(`b:${c.contactId}`, { action: 'log_booking', contactId: c.contactId, local }); }}>
          <label className="small">Log a booked call ({tz.replace(/_/g, ' ')})<input type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} /></label>
          <button type="submit" className="btn-mini" disabled={!!busy || !local}>Log booking</button>
        </form>
      )}
      {c.stage === 'booked' && a && (past ? (
        <span className="row-end">
          <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(`o:${a.id}`, { action: 'outcome', apptId: a.id, showed: true })}>Showed</button>
          <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(`o:${a.id}`, { action: 'outcome', apptId: a.id, showed: false })}>No-show</button>
        </span>
      ) : (
        <span className="row-end">
          <button type="button" className="btn-mini" disabled={!!busy || !v.mail.enabled} onClick={() => post(`r:${a.id}`, { action: 'remind', apptId: a.id, kind: a.reminders.some((r) => r.kind === 'confirm' && r.sent) ? 'final' : 'confirm' })}>Email {a.reminders.some((r) => r.kind === 'confirm' && r.sent) ? 'a reminder' : 'the confirmation'}</button>
          <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(`x:${a.id}`, { action: 'cancel', apptId: a.id })}>Cancel</button>
        </span>
      ))}
      {c.stage === 'showed' && (
        <form onSubmit={(e) => { e.preventDefault(); post(`w:${c.contactId}`, { action: 'won', contactId: c.contactId, value }); }}>
          <input aria-label={`Deal value for ${c.name}`} placeholder="Deal value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ''))} />
          <button type="submit" className="btn-mini" disabled={!!busy}>Mark won</button>
        </form>
      )}
    </div>
  );
}

// ---------- funnel settings ----------

function FunnelSettings({ v, busy, post }: { v: View; busy: string | null; post: Post }) {
  const [f, setF] = useState<Funnel>(v.funnel);
  const b = f.booking;
  const setB = (k: keyof Funnel['booking'], x: unknown) => setF({ ...f, booking: { ...b, [k]: x } });
  const setQ = (i: number, q: Question) => setF({ ...f, questions: f.questions.map((x, j) => (j === i ? q : x)) });
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    post('save', { action: 'save', funnel: {
      headline: f.headline, intro: f.intro, vslUrl: f.vslUrl, threshold: f.threshold, questions: f.questions, booking: b, dealValue: f.dealValue, currency: f.currency,
      replyTo: f.replyTo, reminders: f.reminders, preCall: f.preCall,
    } }, 'Funnel saved.');
  };
  return (
    <Fold id="appt-funnel" title="Funnel settings" hint={`qualifies at ${v.funnel.threshold}/100 · ${v.funnel.booking.perSlot === 2 ? 'double booking' : 'one per time'} · reminders ${v.funnel.reminders ? 'on' : 'off'}`}>
      <form className="stack-sm" onSubmit={save}>
        <h3>The page</h3>
        <label className="field"><span>Headline</span><input value={f.headline} maxLength={120} onChange={(e) => setF({ ...f, headline: e.target.value })} /></label>
        <label className="field"><span>Intro</span><textarea rows={2} value={f.intro} maxLength={400} onChange={(e) => setF({ ...f, intro: e.target.value })} /></label>
        <label className="field"><span>Video (VSL) link <span className="muted small">· YouTube, Vimeo or a video file; make one in the Ad studio on the Marketing tab</span></span><input value={f.vslUrl} placeholder="https://" onChange={(e) => setF({ ...f, vslUrl: e.target.value })} /></label>

        <h3>Qualifying questions</h3>
        <p className="muted small">Each answer scores 0 to 10 points. The score is out of 100; people at or above the bar can book. A knock-out answer rules someone out whatever else they say.</p>
        <label className="field" style={{ maxWidth: 220 }}><span>Qualifying score</span><input type="number" min={0} max={100} value={f.threshold} onChange={(e) => setF({ ...f, threshold: Number(e.target.value) })} /></label>
        {f.questions.map((q, i) => (
          <details key={q.id} className="head-group">
            <summary>{i + 1}. {q.label}</summary>
            <label className="field"><span>Question</span><input value={q.label} maxLength={160} onChange={(e) => setQ(i, { ...q, label: e.target.value })} /></label>
            {q.options.map((o, j) => (
              <div key={j} className="grid3">
                <label className="field"><span>Answer {j + 1}</span><input value={o.label} maxLength={80} onChange={(e) => setQ(i, { ...q, options: q.options.map((x, k) => (k === j ? { ...x, label: e.target.value } : x)) })} /></label>
                <label className="field"><span>Points</span><input type="number" min={0} max={10} value={o.points} onChange={(e) => setQ(i, { ...q, options: q.options.map((x, k) => (k === j ? { ...x, points: Number(e.target.value) } : x)) })} /></label>
                <label className="check small"><input type="checkbox" checked={o.disqualify} onChange={(e) => setQ(i, { ...q, options: q.options.map((x, k) => (k === j ? { ...x, disqualify: e.target.checked } : x)) })} /> Knock-out</label>
              </div>
            ))}
          </details>
        ))}

        <h3>Booking</h3>
        <div className="grid3">
          <label className="field"><span>How people book</span><select value={b.mode} onChange={(e) => setB('mode', e.target.value)}><option value="slots">Pick a time on the funnel page</option><option value="link">Go to my booking page</option></select></label>
          {b.mode === 'link' && <label className="field"><span>Booking page link</span><input value={b.link} placeholder="https://" onChange={(e) => setB('link', e.target.value)} /></label>}
          <label className="field"><span>Call length</span><select value={b.minutes} onChange={(e) => setB('minutes', Number(e.target.value))}>{[15, 20, 30, 45, 60, 90].map((x) => <option key={x} value={x}>{x} minutes</option>)}</select></label>
          <label className="field"><span>Time zone</span><input value={b.tz} onChange={(e) => setB('tz', e.target.value)} placeholder="America/Chicago" /></label>
          <label className="field"><span>Open from</span><input type="time" value={b.start} onChange={(e) => setB('start', e.target.value)} /></label>
          <label className="field"><span>Until</span><input type="time" value={b.end} onChange={(e) => setB('end', e.target.value)} /></label>
          <label className="field"><span>Notice (hours)</span><input type="number" min={0} max={168} value={b.noticeHours} onChange={(e) => setB('noticeHours', Number(e.target.value))} /></label>
          <label className="field"><span>Book up to (days ahead)</span><input type="number" min={1} max={60} value={b.horizonDays} onChange={(e) => setB('horizonDays', Number(e.target.value))} /></label>
          <label className="field"><span>Prospects per time</span><select value={b.perSlot} onChange={(e) => setB('perSlot', Number(e.target.value))}><option value={1}>One</option><option value={2}>Two (double booking for closer calls)</option></select></label>
        </div>
        <div className="row-end" style={{ justifyContent: 'flex-start' }}>{DAYS.map((d, i) => <label key={d} className="check small"><input type="checkbox" checked={b.days.includes(i)} onChange={(e) => setB('days', e.target.checked ? [...b.days, i].sort() : b.days.filter((x) => x !== i))} /> {d}</label>)}</div>
        <label className="field"><span>How the call happens (shown in every email)</span><input value={b.where} maxLength={200} onChange={(e) => setB('where', e.target.value)} /></label>
        {b.perSlot === 2 && <p className="muted small">Two prospects can book the same time. Plan for both to show: have a second closer ready, or call the first one who confirms.</p>}

        <h3>Before the call</h3>
        <label className="field"><span>Pre-call video link</span><input value={f.preCall.videoUrl} placeholder="https:// (optional)" onChange={(e) => setF({ ...f, preCall: { ...f.preCall, videoUrl: e.target.value } })} /></label>
        <label className="field"><span>Pricing to share before the call</span><textarea rows={3} maxLength={600} value={f.preCall.pricing} placeholder="e.g. Programs start at $2,000 a month. Pay in full or over three months." onChange={(e) => setF({ ...f, preCall: { ...f.preCall, pricing: e.target.value } })} /></label>
        <p className="muted small">Shown on the "You're booked" page and in the confirmation and day-before reminder, so prospects arrive informed.</p>

        <h3>Emails and value</h3>
        <div className="grid3">
          <label className="field"><span>Replies go to</span><input type="email" value={f.replyTo} onChange={(e) => setF({ ...f, replyTo: e.target.value })} /></label>
          <label className="field"><span>Typical deal value</span><input inputMode="numeric" value={f.dealValue} onChange={(e) => setF({ ...f, dealValue: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></label>
          <label className="field"><span>Currency</span><select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value as Funnel['currency'] })}><option>USD</option><option>INR</option></select></label>
        </div>
        <label className="check small"><input type="checkbox" checked={f.reminders} onChange={(e) => setF({ ...f, reminders: e.target.checked })} /> Email a confirmation when someone books, a reminder the day before and one on the day</label>
        {f.reminders && !v.mail.enabled && <p className="error">Email isn't set up on this site yet, so nothing will go until it is.</p>}
        {f.reminders && v.mail.enabled && !v.mail.sender && <p className="muted small">Until a sending domain is verified, emails reach only the site owner's own inbox.</p>}
        <div className="row-end">
          <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => post('newlink', { action: 'change', change: 'new' }, 'New link made; the old one stopped working.')}>Give the funnel a new link</button>
          <button type="submit" className="btn-primary" disabled={!!busy}>{busy === 'save' ? <Spinner label="Saving…" /> : 'Save the funnel'}</button>
        </div>
      </form>
    </Fold>
  );
}

// ---------- follow-up emails ----------

function FollowUp({ v, busy, post }: { v: View; busy: string | null; post: Post }) {
  const fu = v.funnel.followUp;
  const [days, setDays] = useState(fu.days);
  const [address, setAddress] = useState(fu.address);
  const save = (on: boolean) => post('followup', { action: 'save', funnel: { followUp: { on, days, address }, replyTo: v.funnel.replyTo } }, on ? `Follow-up switched on for ${days} days. It reaches only leads who arrive from now on.` : 'Follow-up switched off.');
  return (
    <Fold id="appt-followup" title="Follow-up emails" hint={fu.on ? `on · ${fu.days} days · ${v.followUp.due.length} due next run` : 'off'}>
      <p className="muted small">For up to 21 or 30 days, one short email every few days to people who contacted you and haven't moved on: qualified but not booked (with a link to pick a time), missed their call (a link to rebook), had the call and are deciding, or enquired another way and never took the funnel. Booking, winning, losing or unsubscribing stops it. Prospects you found by search never get these. Each email has an unsubscribe link and your postal address, which the law requires on marketing email.</p>
      <p className="muted small">Text messages need a texting service connected to the site first; until then, follow-up is by email only.</p>
      <div className="grid2">
        <label className="field"><span>Run for</span><select value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={21}>21 days (6 emails)</option><option value={30}>30 days (7 emails)</option></select></label>
        <label className="field"><span>Your business's postal address</span><input value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} placeholder="Street, city, postcode" /></label>
      </div>
      {!v.funnel.replyTo && <p className="error">Add the address replies go to in Funnel settings first.</p>}
      <div className="row-end">
        {fu.on && <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => save(false)}>Switch off</button>}
        <button type="button" className="btn-primary" disabled={!!busy || !v.funnel.replyTo || address.trim().length < 10} onClick={() => save(true)}>{fu.on ? 'Save' : 'Switch on'}</button>
      </div>
      {fu.on && (
        <div className="grid2">
          <div><h3>Due next run</h3>{v.followUp.due.length === 0 ? <p className="muted small">Nobody yet.</p> : <ul className="small">{v.followUp.due.map((d) => <li key={d.contactId}>{d.name}: email {d.step} · {d.label.toLowerCase()}</li>)}</ul>}</div>
          <div><h3>Recently sent</h3>{v.followUp.recent.length === 0 ? <p className="muted small">None yet.</p> : <ul className="small">{v.followUp.recent.map((n, i) => <li key={i}>{n.name}: email {n.step + 1} · {n.sent ? 'sent' : 'not sent'}</li>)}</ul>}<p className="muted small">{v.followUp.optedOut} unsubscribed</p></div>
        </div>
      )}
    </Fold>
  );
}

// ---------- money and delivery ----------

function MoneyAndDelivery({ v, busy, post, hint }: { v: View; busy: string | null; post: Post; hint: string }) {
  const c = v.metrics.month.currency;
  const m = v.metrics.month;
  return (
    <Fold id="appt-money" title="Payments and delivery" hint={hint}>
      <p className="muted small">For each won deal: paid in full or on a plan, the payments you've received (from your own payment app or bank; nothing here moves money), how you deliver, who manages the account, and whether they stay.</p>
      <div className="cost-tiles">
        <div><span className="muted small">Collected this month</span><strong>{money(m.collected, c)}</strong><span className="muted small">{money(m.contracted, c)} agreed</span></div>
        <div><span className="muted small">Owed on plans</span><strong>{money(m.outstanding, c)}</strong><span className="muted small">{m.paidInFull} paid in full · {m.onPlans} on plans</span></div>
        <div><span className="muted small">Active clients</span><strong>{m.activeClients}</strong><span className="muted small">{m.byModel.coaching} coaching · {m.byModel.dwy} done with you · {m.byModel.dfy} done for you</span></div>
        <div><span className="muted small">Monthly fees</span><strong>{money(m.monthlyFees, c)}</strong><span className="muted small">{m.churned} churned this month</span></div>
      </div>
      {v.clients.length === 0 ? <p className="muted small">Won deals from the funnel show here.</p> : v.clients.map((x) => <ClientRow key={x.contactId} x={x} currency={c} busy={busy} post={post} />)}
    </Fold>
  );
}

function ClientRow({ x, currency, busy, post }: { x: View['clients'][number]; currency: string; busy: string | null; post: Post }) {
  const b = x.balance;
  const [terms, setTerms] = useState({ kind: b.terms?.kind ?? 'pif', total: String(b.terms?.total ?? (x.value || '')), installments: String(b.terms?.installments ?? 3) });
  const [pay, setPay] = useState({ amount: b.nextAmount ? String(b.nextAmount) : '', paidOn: '', note: '' });
  const [cl, setCl] = useState({ model: x.client?.model ?? 'dfy', manager: x.client?.manager ?? '', monthly: String(x.client?.monthly ?? '') });
  const [reason, setReason] = useState('');
  return (
    <details className="head-group">
      <summary>
        <strong>{x.company || x.name}</strong>{' '}
        <span className="muted small">{b.terms ? `${b.terms.kind === 'pif' ? 'Paid in full' : `Plan of ${b.terms.installments}`} · ${money(b.paid, currency)} of ${money(b.terms.total, currency)} received` : 'Payment not recorded'}{x.client ? ` · ${MODEL_LABEL[x.client.model]}${x.client.manager ? `, ${x.client.manager}` : ''}${x.client.churnedAt ? ' · churned' : ''}` : ''}</span>
      </summary>
      <form className="grid3" onSubmit={(e) => { e.preventDefault(); post(`t:${x.contactId}`, { action: 'terms', contactId: x.contactId, ...terms }, 'Payment terms saved.'); }}>
        <label className="field"><span>How they pay</span><select value={terms.kind} onChange={(e) => setTerms({ ...terms, kind: e.target.value as 'pif' | 'plan' })}><option value="pif">Paid in full</option><option value="plan">Payment plan</option></select></label>
        <label className="field"><span>Deal total</span><input inputMode="decimal" value={terms.total} onChange={(e) => setTerms({ ...terms, total: e.target.value.replace(/[^\d.]/g, '') })} /></label>
        {terms.kind === 'plan' ? <label className="field"><span>Payments</span><input type="number" min={2} max={24} value={terms.installments} onChange={(e) => setTerms({ ...terms, installments: e.target.value })} /></label> : <span />}
        <div className="row-end mk-wide"><button type="submit" className="btn-mini" disabled={!!busy}>Save terms</button></div>
      </form>
      {b.terms && (
        <form className="grid3" onSubmit={async (e) => { e.preventDefault(); if (await post(`p:${x.contactId}`, { action: 'paid', contactId: x.contactId, ...pay }, 'Payment recorded.')) setPay({ amount: '', paidOn: '', note: '' }); }}>
          <label className="field"><span>Payment received</span><input inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value.replace(/[^\d.]/g, '') })} /></label>
          <label className="field"><span>On</span><input type="date" value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} /></label>
          <label className="field"><span>Note</span><input value={pay.note} maxLength={160} onChange={(e) => setPay({ ...pay, note: e.target.value })} placeholder="e.g. Stripe, payment 2 of 3" /></label>
          <div className="row-end mk-wide"><span className="muted small">{b.outstanding ? `${money(b.outstanding, currency)} still owed` : 'Fully paid'}</span><button type="submit" className="btn-mini" disabled={!!busy || !pay.amount}>Record payment</button></div>
        </form>
      )}
      <form className="grid3" onSubmit={(e) => { e.preventDefault(); post(`c:${x.contactId}`, { action: 'client', contactId: x.contactId, ...cl }, 'Delivery saved.'); }}>
        <label className="field"><span>Delivery</span><select value={cl.model} onChange={(e) => setCl({ ...cl, model: e.target.value as DeliveryModel })}>{(Object.keys(MODEL_LABEL) as DeliveryModel[]).map((k) => <option key={k} value={k}>{MODEL_LABEL[k]}</option>)}</select></label>
        <label className="field"><span>Account manager {cl.model === 'dfy' ? '' : '(optional)'}</span><input value={cl.manager} maxLength={80} onChange={(e) => setCl({ ...cl, manager: e.target.value })} /></label>
        <label className="field"><span>Monthly fee</span><input inputMode="decimal" value={cl.monthly} onChange={(e) => setCl({ ...cl, monthly: e.target.value.replace(/[^\d.]/g, '') })} /></label>
        <div className="row-end mk-wide"><button type="submit" className="btn-mini" disabled={!!busy}>Save delivery</button></div>
      </form>
      {x.client && (x.client.churnedAt ? (
        <div className="row-end"><span className="muted small">Stopped{x.client.churnReason ? `: ${x.client.churnReason}` : ''}</span><button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(`ch:${x.contactId}`, { action: 'churn', contactId: x.contactId, back: true })}>They're back</button></div>
      ) : (
        <form className="row-end" onSubmit={(e) => { e.preventDefault(); post(`ch:${x.contactId}`, { action: 'churn', contactId: x.contactId, reason }); }}>
          <input aria-label="Why they stopped" placeholder="Why they stopped (optional)" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
          <button type="submit" className="btn-mini" disabled={!!busy}>Mark as stopped</button>
        </form>
      ))}
    </details>
  );
}

// ---------- targets and the playbook ----------

function Playbook({ v }: { v: View }) {
  const t = v.funnel.targets;
  return (
    <Fold id="appt-playbook" title="Sales playbook and targets" hint="coordinator SOP · reverse selling · your targets">
      <TargetsForm v={v} />
      <h3>The plan, end to end</h3>
      <ol className="small">
        <li><strong>Offer and price:</strong> write the offer and its price in Funnel settings (pre-call pricing) so every prospect hears the same thing.</li>
        <li><strong>Ads:</strong> AI image and short UGC-style video ads from the Ad studio on the Marketing tab, at {money(t.adsDailyLow, v.metrics.month.currency)} to {money(t.adsDailyHigh, v.metrics.month.currency)} a day to start. Send every ad to your funnel link.</li>
        <li><strong>Funnel:</strong> every lead, from any ad, post, form or call, goes through the same video and questions. Only qualified people can book.</li>
        <li><strong>Book and show up:</strong> confirmation, day-before and on-the-day emails, a confirm-or-move link, pre-call video and pricing, and the coordinator's calls below.</li>
        <li><strong>Follow-up:</strong> 21 or 30 days of emails for everyone who hasn't booked, missed, or is deciding.</li>
        <li><strong>Close:</strong> the reverse-selling call below; record paid in full or a plan.</li>
        <li><strong>Deliver and keep:</strong> pick coaching, done with you, or done for you with an account manager, and watch monthly churn.</li>
      </ol>
      <details className="head-group">
        <summary>Sales coordinator SOP <span className="muted small">the person who protects the show-up rate</span></summary>
        <ol className="small">
          <li><strong>Within 5 minutes of a booking:</strong> call or text to say hello, confirm the time and time zone, and ask them to watch the pre-call video.</li>
          <li><strong>Check fit:</strong> glance at their answers on the board card. If something looks off, flag it to the closer before the call, not during it.</li>
          <li><strong>The day before:</strong> the reminder email goes by itself. If they haven't pressed "I'll be there", call them.</li>
          <li><strong>One hour before:</strong> a short text with how the call happens. If they can't make it, move it with them there and then.</li>
          <li><strong>Double-booked times:</strong> whoever confirms first goes to the main closer; have the second closer ready or offer the next open time.</li>
          <li><strong>No-show:</strong> call within 10 minutes of the start, then let the rebooking emails run. Mark No-show on the board so the numbers stay true.</li>
          <li><strong>After every call:</strong> mark Showed or No-show the same day, and Won with the deal value when it closes.</li>
        </ol>
      </details>
      <details className="head-group">
        <summary>Reverse sales playbook <span className="muted small">the closer lets the prospect sell themselves</span></summary>
        <ol className="small">
          <li><strong>Set the frame:</strong> "We'll spend a few minutes on where you are and where you want to be. If it's a fit, I'll show you how we'd get you there. If not, I'll tell you. Fair?"</li>
          <li><strong>Their goal, in their words:</strong> ask what they want in 90 days and why now. Write their words down; you'll read them back.</li>
          <li><strong>The gap and what it costs:</strong> ask what they've tried, why it didn't work, and what staying where they are costs each month.</li>
          <li><strong>Make them qualify to you:</strong> "What makes you think you're ready for this?" and "What would stop you?" People defend what they argue for.</li>
          <li><strong>Present only what fits:</strong> one recommendation tied to their stated goal; skip the parts they don't need.</li>
          <li><strong>Price, plainly:</strong> state it once, then stop talking. Offer paid in full or a plan; never discount to close.</li>
          <li><strong>Hand them the decision:</strong> "Based on what you told me, what would you like to do?" If they need time, book the follow-up call before you hang up.</li>
        </ol>
      </details>
    </Fold>
  );
}

function TargetsForm({ v }: { v: View }) {
  const [t, setT] = useState<Targets>(v.funnel.targets);
  const [saved, setSaved] = useState('');
  const [err, setErr] = useState('');
  const n = (k: keyof Targets) => <input inputMode="decimal" value={t[k]} onChange={(e) => setT({ ...t, [k]: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} aria-label={k} />;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaved(''); setErr('');
    try {
      await api('/api/appointments', { method: 'POST', body: JSON.stringify({ action: 'save', funnel: { targets: t } }) });
      setSaved('Targets saved.');
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Could not save.');
    }
  }
  return (
    <form className="stack-sm" onSubmit={save}>
      <h3>Your targets</h3>
      <p className="muted small">The numbers at the top are measured against these. They're your goals, not promises to anyone.</p>
      <div className="grid3">
        <label className="field"><span>Cost per qualified call, from</span>{n('costLow')}</label>
        <label className="field"><span>to</span>{n('costHigh')}</label>
        <label className="field"><span>Show-up rate, %</span>{n('showRate')}</label>
        <label className="field"><span>Close rate, from %</span>{n('closeLow')}</label>
        <label className="field"><span>to %</span>{n('closeHigh')}</label>
        <label className="field"><span>Monthly churn, at most %</span>{n('churn')}</label>
        <label className="field"><span>Ad spend a day, from</span>{n('adsDailyLow')}</label>
        <label className="field"><span>to</span>{n('adsDailyHigh')}</label>
      </div>
      <div className="row-end"><button type="submit" className="btn-ghost">Save targets</button></div>
      {saved && <p className="notice" role="status">{saved}</p>}
      {err && <p className="error" role="alert">{err}</p>}
    </form>
  );
}

// ---------- the Meta feedback loop ----------

function MetaLoop({ v, busy, post }: { v: View; busy: string | null; post: Post }) {
  const sent = v.meta.recent.filter((s) => s.status === 'sent').length;
  return (
    <Fold id="appt-meta" title="Meta feedback loop" hint={v.meta.ready && v.meta.sends && v.home ? `on · ${sent} recent sent` : 'off'}>
      <p className="muted small">Only qualified conversions go back to Meta, so its targeting learns from the people you want: Lead when someone qualifies, Schedule when they book, Purchase with the value when the deal is won. People the funnel filtered out are never sent. Names, emails and phones are hashed before they leave.</p>
      {v.healthcare && <p className="notice">This business is set up as healthcare, so nothing is sent to Meta.</p>}
      <ul className="small">
        <li>Pixel and access token: {v.meta.ready ? <>set{v.meta.testing ? ' (test mode: events show in Test events only)' : ''}</> : `not set yet${v.meta.pixelSet ? ' (pixel set, token missing)' : v.meta.tokenSet ? ' (token set, pixel missing)' : ''}. They go in the site's settings, never in the browser.`}</li>
        <li>This workspace: {v.home ? 'answers "Book a call" on sixxab.ai and sends to SIXXAB\'s pixel' : 'not sending (only SIXXAB\'s own workspace uses its pixel)'}</li>
      </ul>
      {v.admin && <div className="row-end"><button type="button" className="btn-ghost" disabled={!!busy} onClick={() => post('home', { action: 'home', on: !v.home })}>{v.home ? 'Stop answering Book a call' : 'Use this funnel for sixxab.ai\'s Book a call'}</button></div>}
      {v.meta.ready && v.meta.sends && v.home && <div className="row-end"><button type="button" className="btn-mini" disabled={!!busy} onClick={() => post('meta', { action: 'meta_send' })}>Send what's due now</button></div>}
      {v.meta.recent.length > 0 && <ul className="small">{v.meta.recent.map((s, i) => <li key={i}>{s.event} · {s.status}{s.detail ? ` · ${s.detail}` : ''}</li>)}</ul>}
    </Fold>
  );
}
