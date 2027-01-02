// Business OS tab: the plan and the 14-day free trial, the unified inbox, reviews, website pages and industry editions.
// Nothing here sends or posts for the owner: review requests and replies are drafts they copy and send (or hand to an
// agent, whose send waits in Approvals); publishing a page is their own click.
import React, { useEffect, useState } from 'react';
import { api } from '../lib/auth';
import { Spinner } from './ui';
import { useLoad } from './useLoad';
import { AgentRun, money, usePost } from './AgentRun';

interface Plan { id: string; name: string; who: string; usd: number; inr: number | null; selfServe: boolean; trialDays: number; contractMonths: number; features: string[] }
interface Access { plan: Plan; status: 'free' | 'trial' | 'trial-ended' | 'active'; trialPlan: string | null; trialEndsAt: string | null; daysLeft: number; trialUsed: boolean; modules: string[]; limits: { pages: number; editions: number } }
interface Thread { id: string; kind: string; name: string; channelLabel: string; preview: string; lastAt: string; needsReply: boolean; waitingMinutes: number | null; stage: string }
interface Inbox { threads: Thread[]; needsReply: number; byChannel: Record<string, number>; slowest: number | null }
interface Review { id: string; source: string; author: string; rating: number; text: string; url: string; on: string; show: boolean; reply: string; replyPosted: boolean }
interface Reviews { settings: { reviewUrl: string; ask: string }; reviews: Review[]; average: number | null; count: number; drafts: Record<string, string> }
interface Due { id: string; name: string; email: boolean; phone: boolean; message: string }
interface Section { kind: string; heading: string; body: string; items: { title: string; text: string }[] }
interface Page { id: string; slug: string; title: string; description: string; sections: Section[]; status: string; url: string; changed?: boolean }
interface Edition { id: string; name: string; trade: string; healthcare: boolean; agents: { id: string; does: string }[]; kpis: { name: string; target: string }[]; scripts: { name: string; text: string }[] }
interface Outcomes { month: string; leads: number; answered: number; answeredInTime: number; missed: number; medianReplyMinutes: number | null; booked: number; showed: number; quotesSent: number; quotesAccepted: number; wonValue: number; currency: string; reviews: number; reviewAverage: number | null; agentTasks: number; aiCostUsd: number; hoursSaved: number }
interface Kpi { name: string; value: string; target: string; status: 'good' | 'watch' | 'low' | 'none' }
interface Guarantee { month: string; eligible: boolean; missed: { id: string; name: string; waitedMinutes: number | null }[]; credit: number; credited: boolean }
interface Revenue { months: { outcomes: Outcomes; kpis: Kpi[]; guarantee: Guarantee }[]; wallet: { balance: number; spentThisMonth: number; cap: number | null; byKind: Record<string, number> }; plan: { name: string; monthlyFee: number; currency: string } | null;
  outcomeTerms: { on: boolean; perBooking: number; currency: string; countShowsOnly: boolean } | null; outcomeBills: { month: string; count: number; amount: number; billed: boolean }[] }
interface PartnerProfile { brand: string; logoUrl: string; color: string; supportEmail: string; domain: string; website: string; markupPct: number; offer: string[] }
interface ClientRow { orgId: string; business: string; plan: string; status: string; daysLeft: number; joinedAt: string; starter: boolean; paidThisMonth: number; currency: string }
interface PartnerInfo { profile: PartnerProfile | null; code: string | null; joinUrl: string | null; sharePct: number; clients: ClientRow[]; earnings: Record<string, number>; starterLeft: number;
  belongsTo: { brand: string; supportEmail: string; website: string; color: string } | null }
interface JobCard { id: string; name: string; goal: string; steps: string[]; good: string; avoid: string; trigger: 'manual' | 'daily' | 'weekly'; on: boolean; task?: string }
interface FlowStep { kind: 'trigger' | 'agent' | 'gate' | 'outcome'; label: string; agent?: string }
interface Workflow { id: string; name: string; steps: FlowStep[]; status: 'on' | 'setup' | 'plan'; why: string }
interface QuoteRow { id: string; customer: string; title: string; total: number; currency: string; status: string; url: string; validUntil: string; signedName: string }
interface OsState { access: Access; plans: Plan[]; business: string; healthcare: boolean; inbox: Inbox | null; reviews: Reviews; reviewsDue: Due[]; pages: Page[]; editions: Edition[]; applied: string[];
  links: { booking: string | null; bookingBuiltIn: boolean; audit: string }; pay: { stripe: boolean; paypal: boolean; razorpay: boolean }; quotes: QuoteRow[]; revenue: Revenue; partner: PartnerInfo; studio: JobCard[]; workflows: Workflow[]; deals: { id: string; name: string; company: string }[] }

type Post = (k: string, b: Record<string, unknown>) => Promise<boolean>;
const SOURCES = ['google', 'facebook', 'yelp', 'justdial', 'practo', 'website', 'other'];
const wait = (m: number | null) => (m == null ? '' : m < 60 ? `${m} min` : m < 1_440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1_440)} d`);
const copy = (t: string) => navigator.clipboard?.writeText(t).catch(() => undefined);

export function BusinessOS({ goApprovals }: { goApprovals: () => void }) {
  const { data, error, reload } = useLoad<OsState>('/api/os');
  const { busy, msg, post } = usePost('/api/os', reload);
  const [payMsg, setPayMsg] = useState<string | null>(null);
  // Back from a card or PayPal checkout (?os=stripe&ref=… or ?os=paypal&subscription_id=…): record the payment.
  useEffect(() => {
    const q = new URLSearchParams(location.search), how = q.get('os');
    const ref = how === 'stripe' ? q.get('ref') : how === 'paypal' ? q.get('subscription_id') : null;
    if (how === 'cancelled') setPayMsg('Checkout was cancelled. Nothing was charged.');
    if (!ref || !how) return;
    api<{ paid: boolean }>('/api/os', { method: 'POST', body: JSON.stringify({ action: 'checkout.confirm', provider: how, ref }) })
      .then((r) => { setPayMsg(r.paid ? 'Payment received. Thank you!' : 'Your payment is still being confirmed. This page updates once it is.'); void reload(); })
      .catch((e) => setPayMsg(e instanceof Error ? e.message : 'Could not check the payment'));
    history.replaceState(null, '', '/app?tab=os');
  }, [reload]);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner label="Opening your Business OS…" />;
  const on = (m: string) => data.access.modules.includes(m);
  return (
    <div className="stack">
      <JoinPartner s={data} busy={!!busy} post={post} />
      <PlanPanel s={data} busy={!!busy} post={post} />
      <OutcomePanel r={data.revenue} busy={!!busy} post={post} />
      {payMsg && <p className="muted" role="status">{payMsg}</p>}
      {msg && <p className="error" role="alert">{msg}</p>}
      {data.inbox ? <InboxPanel inbox={data.inbox} goApprovals={goApprovals} /> : <Locked title="Unified inbox" what="Every call, WhatsApp, email, chat and form in one list, with the waiting ones first." />}
      {on('reviews') ? <ReviewsPanel s={data} busy={!!busy} post={post} /> : <Locked title="Reviews" what="Ask every happy customer for a review, draft replies and show your best reviews on your site." />}
      <PagesPanel s={data} busy={!!busy} post={post} goApprovals={goApprovals} />
      <BookingPanel s={data} busy={!!busy} post={post} />
      <QuotesPanel s={data} busy={!!busy} post={post} />
      <WorkflowMap flows={data.workflows} />
      <StudioPanel s={data} busy={!!busy} post={post} goApprovals={goApprovals} />
      <EditionsPanel s={data} busy={!!busy} post={post} />
      {on('partner') ? <PartnerPanel s={data} busy={!!busy} post={post} /> : null}
      <section className="panel glass-card">
        <p className="eyebrow">Share</p>
        <h2>Free AI Business Audit</h2>
        <p className="muted small">Send this link to prospects, or put it in your first emails: they get a scored audit of their website in under a minute.</p>
        <div className="row-between"><code className="small">{data.links.audit}</code><button type="button" className="btn-mini" onClick={() => copy(data.links.audit)}>Copy link</button></div>
      </section>
    </div>
  );
}

function Locked({ title, what }: { title: string; what: string }) {
  return (
    <section className="panel glass-card">
      <h2>{title}</h2>
      <p className="muted">{what}</p>
      <p className="small">Included in AI Employee and above. Start the free 14-day trial at the top of this page; no card needed.</p>
    </section>
  );
}

function PlanPanel({ s, busy, post }: { s: OsState; busy: boolean; post: Post }) {
  const a = s.access;
  const headline = a.status === 'trial' ? `${a.plan.name} free trial · ${a.daysLeft} day${a.daysLeft === 1 ? '' : 's'} left`
    : a.status === 'active' ? `${a.plan.name} plan`
    : a.status === 'trial-ended' ? 'Your free trial has ended. You are on Free OS.' : 'You are on Free OS';
  return (
    <section className="panel glass-card">
      <p className="eyebrow">SIXXAB Business OS</p>
      <h2>{headline}</h2>
      {a.status === 'trial' && a.trialEndsAt && <p className="muted small">Ends {new Date(a.trialEndsAt).toLocaleDateString()}. Nothing is charged; to keep going after it, reply to your welcome email or book a call and we'll switch your plan on.</p>}
      <div className="grid3">
        {s.plans.filter((p) => p.selfServe).map((p) => (
          <div key={p.id} className="journey-step">
            <strong>{p.name}</strong> <span className="muted small">· {p.who}</span>
            <p><strong>{money(p.usd)}</strong><span className="muted small"> / month{p.inr != null ? ` · ₹${p.inr.toLocaleString('en-IN')} in India` : ''}</span></p>
            <ul className="small">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
            {p.trialDays > 0 && !a.trialUsed && a.status !== 'active' && (
              <button type="button" className="btn-primary" disabled={busy} onClick={() => post(`trial-${p.id}`, { action: 'trial', plan: p.id })}>Start {p.trialDays}-day free trial</button>
            )}
            {a.plan.id === p.id && a.status !== 'trial' && <span className="pill pill-done">Current</span>}
            {p.usd > 0 && !(a.status === 'active' && a.plan.id === p.id) && <Checkout plan={p} pay={s.pay} busy={busy} />}
          </div>
        ))}
      </div>
      <p className="muted small">Done-with-you plans: {s.plans.filter((p) => !p.selfServe).map((p) => `${p.name} ${money(p.usd)}/month`).join(' · ')}, on 12-month contracts.</p>
    </section>
  );
}

const KPI_PILL: Record<Kpi['status'], string> = { good: 'done', watch: 'awaiting_approval', low: 'failed', none: 'planned' };

function OutcomePanel({ r, busy, post }: { r: Revenue; busy: boolean; post: Post }) {
  const [which, setWhich] = useState(0);
  const m = r.months[which];
  const o = m.outcomes;
  const [cap, setCap] = useState(r.wallet.cap == null ? '' : String(r.wallet.cap));
  const tiles: [string, string][] = [
    ['Enquiries', String(o.leads)], ['Answered in an hour', `${o.answeredInTime}`], ['Median first reply', o.medianReplyMinutes == null ? '—' : `${o.medianReplyMinutes} min`],
    ['Booked', String(o.booked)], ['Quotes won', `${o.quotesAccepted} of ${o.quotesSent}`], ['Won value', money(o.wonValue, o.currency)],
    ['New reviews', o.reviewAverage == null ? String(o.reviews) : `${o.reviews} · ${o.reviewAverage}★`], ['Hours saved', String(o.hoursSaved)], ['AI cost', money(o.aiCostUsd, 'USD')],
  ];
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Outcome meter · what your AI team did</p>
      <div className="row-between">
        <h2>{new Date(`${o.month}-01T12:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
        <span className="row-end">{r.months.map((x, i) => <button key={x.outcomes.month} type="button" className={`btn-mini${i === which ? ' active' : ''}`} aria-pressed={i === which} onClick={() => setWhich(i)}>{i === 0 ? 'This month' : 'Last month'}</button>)}</span>
      </div>
      <div className="cost-tiles">{tiles.map(([k, v]) => <div key={k}><span className="muted small">{k}</span><strong>{v}</strong></div>)}</div>
      <p className="muted small">Counted from your CRM, bookings, quotes and reviews. Hours saved is the one estimate: 6 minutes per answered enquiry, 20 per agent task, 30 per won quote and 5 per review.</p>
      <h3>KPI board</h3>
      <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {m.kpis.map((k) => <li key={k.name} className="row-between small"><span>{k.name}</span><span className="row-end"><strong>{k.value}</strong><span className="muted">target {k.target}</span><span className={`pill pill-${KPI_PILL[k.status]}`}>{k.status === 'none' ? 'no data yet' : k.status}</span></span></li>)}
      </ul>
      <h3>"Answered or it's free"</h3>
      {m.guarantee.eligible
        ? <p className="small">{m.guarantee.missed.length} enquir{m.guarantee.missed.length === 1 ? 'y' : 'ies'} waited more than an hour this month{r.plan ? `, so this month's ${money(m.guarantee.credit, r.plan.currency)} qualifies for a credit` : ''}. {m.guarantee.credited ? 'The credit has been applied.' : 'SIXXAB applies it to your next invoice.'}</p>
        : <p className="small">Every enquiry {o.leads ? 'was answered within the hour' : 'will be counted here'}. If one waits longer than an hour while your AI receptionist is on, that month is credited.</p>}
      <h3>Usage wallet</h3>
      <div className="cost-tiles">
        <div><span className="muted small">Balance</span><strong>{money(r.wallet.balance, 'USD')}</strong></div>
        <div><span className="muted small">Spent this month</span><strong>{money(r.wallet.spentThisMonth, 'USD')}</strong></div>
        <div><span className="muted small">Monthly cap</span><strong>{r.wallet.cap == null ? 'None' : money(r.wallet.cap, 'USD')}</strong></div>
      </div>
      <form className="row-between" onSubmit={(e) => { e.preventDefault(); void post('cap', { action: 'wallet.cap', cap: cap === '' ? null : Number(cap) }); }}>
        <label className="field" style={{ flex: 1 }}><span>Monthly cap for SMS, calls, email and AI, $ (empty for none)</span><input type="number" min={0} max={5000} value={cap} onChange={(e) => setCap(e.target.value)} /></label>
        <button type="submit" className="btn-mini" disabled={busy}>Save cap</button>
      </form>
      <p className="muted small">Texts, calls and emails stop before they pass your balance or your cap. Prices: 2¢ a text, 5¢ a call minute, 0.2¢ an email, AI at cost plus 30%.</p>
      {r.outcomeTerms?.on && <>
        <h3>Pay per booking</h3>
        <p className="small">{money(r.outcomeTerms.perBooking, r.outcomeTerms.currency)} per {r.outcomeTerms.countShowsOnly ? 'kept appointment' : 'booking'}. {r.outcomeBills.map((b) => `${b.month}: ${b.count} → ${money(b.amount, r.outcomeTerms!.currency)}${b.billed ? ' (invoiced)' : ''}`).join(' · ')}</p>
      </>}
    </section>
  );
}

function JoinPartner({ s, busy, post }: { s: OsState; busy: boolean; post: Post }) {
  const code = (new URLSearchParams(location.search).get('partner') ?? '').toUpperCase();
  const b = s.partner.belongsTo;
  if (b) return <p className="muted small" role="note">Supported by <strong>{b.brand}</strong>{b.supportEmail && <> · <a href={`mailto:${b.supportEmail}`}>{b.supportEmail}</a></>}</p>;
  if (!/^[A-Z0-9]{6,12}$/.test(code)) return null;
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Partner invitation</p>
      <h2>Work with the partner who invited you?</h2>
      <p className="small">Joining with code <strong>{code}</strong> lets that partner set up and support your Business OS and see your plan. You can ask SIXXAB to remove the link at any time.</p>
      <div className="row-end">
        <button type="button" className="btn-mini" onClick={() => history.replaceState(null, '', '/app?tab=os')}>Not now</button>
        <button type="button" className="btn-primary" disabled={busy} onClick={async () => { if (await post('join', { action: 'partner.join', code })) history.replaceState(null, '', '/app?tab=os'); }}>Join partner</button>
      </div>
    </section>
  );
}

function PartnerPanel({ s, busy, post }: { s: OsState; busy: boolean; post: Post }) {
  const p = s.partner;
  const [f, setF] = useState<PartnerProfile>(p.profile ?? { brand: '', logoUrl: '', color: '#0f766e', supportEmail: '', domain: '', website: '', markupPct: 20, offer: ['employee', 'team'] });
  const toggle = (id: string) => setF({ ...f, offer: f.offer.includes(id) ? f.offer.filter((x) => x !== id) : [...f.offer, id] });
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Partner mode · white label</p>
      <h2>{p.profile ? p.profile.brand : 'Set up your partner brand'}</h2>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void post('pprofile', { action: 'partner.profile', profile: f }); }}>
        <div className="grid3">
          <label className="field"><span>Brand name</span><input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} maxLength={60} required /></label>
          <label className="field"><span>Logo (https image link)</span><input value={f.logoUrl} onChange={(e) => setF({ ...f, logoUrl: e.target.value })} maxLength={500} /></label>
          <label className="field"><span>Brand colour</span><input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></label>
          <label className="field"><span>Support email</span><input type="email" value={f.supportEmail} onChange={(e) => setF({ ...f, supportEmail: e.target.value })} maxLength={200} /></label>
          <label className="field"><span>Your website</span><input value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} maxLength={500} placeholder="https://" /></label>
          <label className="field"><span>Your domain for clients (optional)</span><input value={f.domain} onChange={(e) => setF({ ...f, domain: e.target.value })} maxLength={100} placeholder="app.youragency.com" /></label>
        </div>
        <div className="row-between">
          <span className="small">Plans you offer: {['free', 'employee', 'team'].map((id) => <label key={id} className="small" style={{ marginRight: 12 }}><input type="checkbox" checked={f.offer.includes(id)} onChange={() => toggle(id)} /> {s.plans.find((x) => x.id === id)?.name}</label>)}</span>
          <label className="small">Usage markup <input type="number" min={0} max={200} value={f.markupPct} onChange={(e) => setF({ ...f, markupPct: Number(e.target.value) })} style={{ width: 70 }} />%</label>
        </div>
        <div className="row-end"><button type="submit" className="btn-primary" disabled={busy}>Save brand</button></div>
      </form>
      {f.domain && <p className="muted small">Custom domains are connected by the SIXXAB team after you point a CNAME record at sixxab.ai; we'll email you the steps.</p>}
      {p.joinUrl && <>
        <h3>Your join link</h3>
        <div className="row-between"><code className="small">{p.joinUrl}</code><button type="button" className="btn-mini" onClick={() => copy(p.joinUrl!)}>Copy link</button></div>
        <p className="muted small">Starter kit: {p.starterLeft} of 3 free 60-day AI Team seats left. Your revenue share: {p.sharePct}% of what your clients pay.</p>
      </>}
      <h3>Clients ({p.clients.length})</h3>
      {p.clients.length === 0 ? <p className="muted small">Businesses that sign up with your link show up here.</p> : (
        <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {p.clients.map((c) => <li key={c.orgId} className="journey-step row-between small"><span><strong>{c.business}</strong> <span className="muted">· joined {new Date(c.joinedAt).toLocaleDateString()}{c.starter ? ' · starter seat' : ''}</span></span><span className="row-end"><span>{c.plan}{c.status === 'trial' ? ` trial, ${c.daysLeft} days left` : ''}</span>{c.paidThisMonth > 0 && <strong>{money(c.paidThisMonth, c.currency)}</strong>}</span></li>)}
        </ul>
      )}
      <p className="small">Earned this month: {Object.keys(p.earnings).length ? Object.entries(p.earnings).map(([c, v]) => money(v, c)).join(' + ') : money(0, 'USD')}. Paid out by the 15th of next month.</p>
    </section>
  );
}

const STEP_STYLE: Record<FlowStep['kind'], React.CSSProperties> = {
  trigger: { background: 'rgba(30,58,138,.08)', color: '#1e3a8a' }, agent: { background: 'rgba(15,118,110,.1)', color: '#0b5e57' },
  gate: { background: 'rgba(180,83,9,.1)', color: '#92400e' }, outcome: { background: 'rgba(15,31,51,.06)', color: 'inherit' },
};
const FLOW_PILL: Record<Workflow['status'], [string, string]> = { on: ['done', 'on'], setup: ['awaiting_approval', 'needs setup'], plan: ['planned', 'higher plan'] };

function WorkflowMap({ flows }: { flows: Workflow[] }) {
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Workflow map · what runs in your business</p>
      <h2>Triggers, agents and your approvals</h2>
      <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {flows.map((f) => (
          <li key={f.id} className="journey-step">
            <div className="row-between"><strong>{f.name}</strong><span className={`pill pill-${FLOW_PILL[f.status][0]}`} title={f.why}>{FLOW_PILL[f.status][1]}</span></div>
            <ol aria-label={`${f.name} steps`} style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              {f.steps.map((st, i) => (
                <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="small" style={{ ...STEP_STYLE[st.kind], borderRadius: 999, padding: '4px 10px' }}>{st.kind === 'gate' ? '✋ ' : ''}{st.label}</span>
                  {i < f.steps.length - 1 && <span aria-hidden="true" className="muted">→</span>}
                </li>
              ))}
            </ol>
            {f.status !== 'on' && <p className="muted small" style={{ margin: '6px 0 0' }}>{f.why}</p>}
          </li>
        ))}
      </ul>
      <p className="muted small">✋ marks where a person approves. Nothing reaches a customer or spends money without it.</p>
    </section>
  );
}

function StudioPanel({ s, busy, post, goApprovals }: { s: OsState; busy: boolean; post: Post; goApprovals: () => void }) {
  const [words, setWords] = useState('');
  const [card, setCard] = useState<JobCard | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const draft = async () => {
    setErr(null);
    try { const r = await api<{ card: JobCard }>('/api/os', { method: 'POST', body: JSON.stringify({ action: 'studio.draft', words }) }); setCard({ ...r.card, id: '', on: true }); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not draft the agent'); }
  };
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Agent Studio · no code</p>
      <h2>Make your own agent</h2>
      <p className="muted small">Describe a job in plain words. You get a job card to check and edit; the agent follows it, and any customer message it drafts waits for your approval.</p>
      {!card && <>
        <label className="field"><span>What should the agent do?</span><textarea rows={3} value={words} onChange={(e) => setWords(e.target.value)} maxLength={1500} placeholder="Every Monday, look at deals with no reply for a week, then draft a friendly follow-up for each." /></label>
        <div className="row-end">{err && <span className="error small" role="alert">{err}</span>}<button type="button" className="btn-primary" disabled={busy || words.trim().length < 15} onClick={draft}>Draft the job card</button></div>
      </>}
      {card && (
        <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('studio', { action: 'studio.save', card: { ...card, id: card.id || undefined } })) { setCard(null); setWords(''); } }}>
          <div className="grid2">
            <label className="field"><span>Name</span><input value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} maxLength={60} required /></label>
            <label className="field"><span>When it runs</span><select value={card.trigger} onChange={(e) => setCard({ ...card, trigger: e.target.value as JobCard['trigger'] })}><option value="manual">When I press Run</option><option value="daily">Every day</option><option value="weekly">Every week</option></select></label>
          </div>
          <label className="field"><span>Goal</span><textarea rows={2} value={card.goal} onChange={(e) => setCard({ ...card, goal: e.target.value })} maxLength={600} /></label>
          <label className="field"><span>Steps, one per line</span><textarea rows={3} value={card.steps.join('\n')} onChange={(e) => setCard({ ...card, steps: e.target.value.split('\n') })} /></label>
          <div className="grid2">
            <label className="field"><span>What good looks like</span><input value={card.good} onChange={(e) => setCard({ ...card, good: e.target.value })} maxLength={300} /></label>
            <label className="field"><span>What to avoid</span><input value={card.avoid} onChange={(e) => setCard({ ...card, avoid: e.target.value })} maxLength={300} /></label>
          </div>
          <div className="row-end"><button type="button" className="btn-mini" onClick={() => setCard(null)}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Save agent</button></div>
        </form>
      )}
      {s.studio.length > 0 && (
        <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {s.studio.map((c) => (
            <li key={c.id} className="journey-step">
              <div className="row-between"><span><strong>{c.name}</strong> <span className="muted small">· {c.trigger === 'manual' ? 'on demand' : c.trigger}{c.on ? '' : ' · paused'}</span></span>
                <span className="row-end"><button type="button" className="btn-mini" onClick={() => setCard(c)}>Edit</button><button type="button" className="btn-mini" disabled={busy} onClick={() => post(`sw-${c.id}`, { action: 'studio.switch', id: c.id, on: !c.on })}>{c.on ? 'Pause' : 'Resume'}</button></span></div>
              {c.on && c.task && <AgentRun agentId="studio-agent" cardId={c.id} goal={c.task} label={`Run ${c.name}`} emptyText="" goApprovals={goApprovals} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Checkout({ plan, pay, busy }: { plan: Plan; pay: OsState['pay']; busy: boolean }) {
  const [err, setErr] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const go = async (provider: 'stripe' | 'paypal' | 'razorpay') => {
    setErr(null); setWorking(true);
    try {
      const r = await api<{ url: string }>('/api/os', { method: 'POST', body: JSON.stringify({ action: 'checkout', plan: plan.id, provider }) });
      location.assign(r.url);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not open checkout'); setWorking(false); }
  };
  if (!pay.stripe && !pay.paypal && !pay.razorpay) return <p className="muted small">Online payment opens soon. To choose this plan now, book a call.</p>;
  return (
    <div className="row-end">
      {pay.stripe && <button type="button" className="btn-mini" disabled={busy || working} onClick={() => go('stripe')}>Pay by card</button>}
      {pay.paypal && <button type="button" className="btn-mini" disabled={busy || working} onClick={() => go('paypal')}>PayPal</button>}
      {pay.razorpay && plan.inr != null && <button type="button" className="btn-mini" disabled={busy || working} onClick={() => go('razorpay')}>UPI / India ₹{plan.inr.toLocaleString('en-IN')}</button>}
      {err && <span className="error small" role="alert">{err}</span>}
    </div>
  );
}

function BookingPanel({ s, busy, post }: { s: OsState; busy: boolean; post: Post }) {
  const link = s.links.booking;
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Booking</p>
      <h2>Your booking link</h2>
      {link ? (
        <>
          <div className="row-between"><code className="small">{link}</code><button type="button" className="btn-mini" onClick={() => copy(link)}>Copy link</button></div>
          <p className="muted small">{s.links.bookingBuiltIn ? 'Your built-in SIXXAB booking page: customers answer a few questions and pick an open time. Change hours and questions in CRM.' : 'Your own booking page, set in Support → Front Desk.'} Your website pages and quotes use this link.</p>
        </>
      ) : (
        <>
          <p className="muted small">No booking link yet. Make your built-in booking page, or paste your own (Calendly, Cal.com…) in Support → Front Desk.</p>
          <div className="row-end"><button type="button" className="btn-primary" disabled={busy} onClick={() => post('booking', { action: 'booking.create' })}>Make my booking page</button></div>
        </>
      )}
    </section>
  );
}

const parseLines = (t: string) => t.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p[0]).map(([name, qty, price]) => ({ name, qty: Number(qty) || 1, price: Number((price ?? '').replace(/[^\d.]/g, '')) || 0 }));

function QuotesPanel({ s, busy, post }: { s: OsState; busy: boolean; post: Post }) {
  const blank = { contactId: '', title: '', lines: '', currency: 'USD', payUrl: '', terms: '', validDays: 14 };
  const [f, setF] = useState(blank);
  const items = parseLines(f.lines);
  const total = items.reduce((n, i) => n + i.qty * i.price, 0);
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Lead to cash · Proposal Writer agent</p>
      <h2>Quotes</h2>
      <p className="muted small">Make a quote for a deal, send the private link yourself, and the customer accepts by typing their name. Payment goes to your own payment link. An accepted quote marks the deal won.</p>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('quote', { action: 'quote.create', contactId: f.contactId, quote: { ...f, items } })) setF(blank); }}>
        <div className="grid3">
          <label className="field"><span>Deal</span><select value={f.contactId} onChange={(e) => setF({ ...f, contactId: e.target.value })} required><option value="">Pick a deal…</option>{s.deals.map((d) => <option key={d.id} value={d.id}>{d.name}{d.company ? ` · ${d.company}` : ''}</option>)}</select></label>
          <label className="field"><span>Title</span><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} placeholder="AC replacement" /></label>
          <label className="field"><span>Currency / valid for</span><span className="grid2">
            <select aria-label="Currency" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}><option>USD</option><option>INR</option></select>
            <select aria-label="Valid for" value={f.validDays} onChange={(e) => setF({ ...f, validDays: Number(e.target.value) })}>{[7, 14, 30, 60].map((d) => <option key={d} value={d}>{d} days</option>)}</select>
          </span></label>
        </div>
        <label className="field"><span>Lines, one per line as "Item | quantity | price"</span><textarea rows={3} value={f.lines} onChange={(e) => setF({ ...f, lines: e.target.value })} placeholder={'3-ton AC unit | 1 | 4200\nInstall and haul-away | 1 | 900'} /></label>
        <div className="grid2">
          <label className="field"><span>Your payment link (Stripe, Razorpay, UPI…; optional)</span><input value={f.payUrl} onChange={(e) => setF({ ...f, payUrl: e.target.value })} placeholder="https://…" maxLength={500} /></label>
          <label className="field"><span>Terms (optional)</span><input value={f.terms} onChange={(e) => setF({ ...f, terms: e.target.value })} maxLength={2000} placeholder="50% deposit, balance on completion" /></label>
        </div>
        <div className="row-between"><span className="small">Total: <strong>{money(total, f.currency)}</strong></span><button type="submit" className="btn-primary" disabled={busy || !f.contactId || !items.length}>Make quote link</button></div>
      </form>
      {s.quotes.length > 0 && (
        <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {s.quotes.map((q) => (
            <li key={q.id} className="journey-step row-between">
              <span><strong>{q.title}</strong> <span className="muted small">· {q.customer} · {money(q.total, q.currency)} · valid to {q.validUntil}</span>{q.signedName && <><br /><span className="small">Signed by {q.signedName}</span></>}</span>
              <span className="row-end">
                <span className={`pill pill-${q.status === 'accepted' ? 'done' : q.status === 'declined' ? 'failed' : 'planned'}`}>{q.status}</span>
                <button type="button" className="btn-mini" onClick={() => copy(q.url)}>Copy link</button>
                {q.status === 'draft' && <button type="button" className="btn-mini" disabled={busy} onClick={() => post(`qs-${q.id}`, { action: 'quote.sent', id: q.id })}>I sent it</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function InboxPanel({ inbox, goApprovals }: { inbox: Inbox; goApprovals: () => void }) {
  const [all, setAll] = useState(false);
  const shown = inbox.threads.filter((t) => all || t.needsReply).slice(0, 50);
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Unified inbox · Speed-to-Lead agent</p>
      <h2>{inbox.needsReply ? `${inbox.needsReply} waiting for an answer` : 'Everyone has an answer'}</h2>
      <div className="cost-tiles">
        {Object.entries(inbox.byChannel).map(([c, n]) => <div key={c}><span className="muted small">{c}</span><strong>{n}</strong></div>)}
        <div><span className="muted small">Longest wait</span><strong>{inbox.slowest == null ? '—' : wait(inbox.slowest)}</strong></div>
      </div>
      {inbox.needsReply > 0 && <AgentRun agentId="speed-to-lead" goal={`Draft a first reply to each of the ${inbox.needsReply} enquiries waiting in the CRM at the lead stage with no reply yet, on the channel they came in on, and offer a time to talk or book.`} label={`Draft replies to ${inbox.needsReply} waiting`} emptyText="" goApprovals={goApprovals} />}
      <label className="small"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show answered too</label>
      {shown.length === 0 ? <p className="muted small">Nothing waiting. New calls, WhatsApps, emails, chats and form enquiries show up here.</p> : (
        <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {shown.map((t) => (
            <li key={`${t.kind}-${t.id}`} className="journey-step row-between">
              <span><strong>{t.name}</strong> <span className="muted small">· {t.channelLabel} · {new Date(t.lastAt).toLocaleString()}</span><br /><span className="small">{t.preview}</span></span>
              <span className={`pill pill-${t.needsReply ? 'awaiting_approval' : 'done'}`}>{t.needsReply ? `waiting ${wait(t.waitingMinutes)}` : t.stage}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">Replies are drafted by the agent and wait for you in Approvals; handle a ticket in Support and a deal in CRM.</p>
    </section>
  );
}

function ReviewsPanel({ s, busy, post }: { s: OsState; busy: boolean; post: Post }) {
  const r = s.reviews;
  const [url, setUrl] = useState(r.settings.reviewUrl);
  const [f, setF] = useState({ source: 'google', rating: 5, author: '', text: '', url: '', on: '' });
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Reputation loop</p>
      <h2>Reviews {r.average != null && <span className="muted small">· {r.average} ★ from {r.count}</span>}</h2>
      <form className="row-between" onSubmit={(e) => { e.preventDefault(); void post('rurl', { action: 'reviews.settings', reviewUrl: url, ask: r.settings.ask }); }}>
        <label className="field" style={{ flex: 1 }}><span>Your review link (for example your Google review link)</span><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://g.page/r/…/review" maxLength={500} /></label>
        <button type="submit" className="btn-mini" disabled={busy}>Save</button>
      </form>

      <h3>Ask for reviews ({s.reviewsDue.length})</h3>
      {s.reviewsDue.length === 0 ? <p className="muted small">Customers you mark as won in the CRM show up here to be asked.</p> : (
        <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {s.reviewsDue.map((d) => <DueRow key={`${d.id}:${d.message}`} d={d} busy={busy} post={post} />)}
        </ul>
      )}

      <h3>Log a review you received</h3>
      <p className="muted small">Copy it from the review site as written. Reviews are never written for you.</p>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('radd', { action: 'review.add', review: f })) setF({ ...f, author: '', text: '', url: '' }); }}>
        <div className="grid3">
          <label className="field"><span>Where</span><select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{SOURCES.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="field"><span>Stars</span><select value={f.rating} onChange={(e) => setF({ ...f, rating: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
          <label className="field"><span>Reviewer name</span><input value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} maxLength={60} /></label>
        </div>
        <label className="field"><span>Review text</span><textarea rows={2} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} maxLength={2000} /></label>
        <label className="field"><span>Link to the review (optional)</span><input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} maxLength={500} /></label>
        <div className="row-end"><button type="submit" className="btn-primary" disabled={busy || !f.author.trim()}>Log review</button></div>
      </form>

      {r.reviews.length > 0 && (
        <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {r.reviews.map((x) => <ReviewRow key={x.id} r={x} draft={r.drafts[x.id] ?? ''} busy={busy} post={post} />)}
        </ul>
      )}
    </section>
  );
}

function DueRow({ d, busy, post }: { d: Due; busy: boolean; post: Post }) {
  const [text, setText] = useState(d.message);
  const channel = d.phone ? 'whatsapp' : 'email';
  return (
    <li className="journey-step">
      <strong>{d.name}</strong>
      <textarea aria-label={`Review request for ${d.name}`} rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={600} />
      <div className="row-end">
        {text.includes('[REVIEW LINK]') && <span className="muted small">Add your review link above first.</span>}
        <button type="button" className="btn-mini" disabled={text.includes('[REVIEW LINK]')} onClick={() => copy(text)}>Copy</button>
        <button type="button" className="btn-mini" disabled={busy} onClick={() => post(`req-${d.id}`, { action: 'review.request', contactId: d.id, channel, message: text, sent: true })}>I sent it</button>
      </div>
    </li>
  );
}

function ReviewRow({ r, draft, busy, post }: { r: Review; draft: string; busy: boolean; post: Post }) {
  const [reply, setReply] = useState(r.reply || draft);
  return (
    <li className="journey-step">
      <details>
        <summary className="row-between">
          <span>{'★'.repeat(r.rating)} <strong>{r.author}</strong> <span className="muted small">· {r.source} · {r.on}</span></span>
          <span className={`pill pill-${r.replyPosted ? 'done' : 'planned'}`}>{r.replyPosted ? 'replied' : 'no reply yet'}</span>
        </summary>
        <p className="small">{r.text}</p>
        <label className="small"><input type="checkbox" checked={r.show} disabled={busy} onChange={(e) => post(`show-${r.id}`, { action: 'review.show', id: r.id, show: e.target.checked })} /> Show on my website pages</label>
        <textarea aria-label={`Reply to ${r.author}`} rows={2} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={1500} />
        <div className="row-end">
          <button type="button" className="btn-mini" onClick={() => copy(reply)}>Copy reply</button>
          <button type="button" className="btn-mini" disabled={busy || !reply.trim()} onClick={() => post(`rep-${r.id}`, { action: 'review.reply', id: r.id, text: reply, posted: false })}>Save draft</button>
          <button type="button" className="btn-mini" disabled={busy || !reply.trim()} onClick={() => post(`rep-${r.id}`, { action: 'review.reply', id: r.id, text: reply, posted: true })}>I posted it</button>
        </div>
      </details>
    </li>
  );
}

const linesToItems = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [title, ...rest] = l.split(':'); return { title: title.trim(), text: rest.join(':').trim() }; });
const itemsToLines = (items: { title: string; text: string }[]) => items.map((i) => (i.text ? `${i.title}: ${i.text}` : i.title)).join('\n');

function PagesPanel({ s, busy, post, goApprovals }: { s: OsState; busy: boolean; post: Post; goApprovals: () => void }) {
  const [edit, setEdit] = useState<Page | null>(null);
  const blank: Page = { id: '', slug: '', title: s.business === 'your business' ? '' : s.business, description: '', status: 'draft', url: '', sections: [
    { kind: 'hero', heading: '', body: '', items: [] }, { kind: 'services', heading: 'What we do', body: '', items: [] }, { kind: 'reviews', heading: 'What customers say', body: '', items: [] }, { kind: 'faq', heading: 'Questions', body: '', items: [] }, { kind: 'cta', heading: 'Get in touch', body: '', items: [] },
  ] };
  const full = s.pages.length >= s.access.limits.pages;
  return (
    <section className="panel glass-card">
      <p className="eyebrow">One-click presence · Website & App Builder agent</p>
      <h2>Website pages <span className="muted small">· {s.pages.length} of {s.access.limits.pages}</span></h2>
      {s.pages.length > 0 && (
        <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {s.pages.map((p) => (
            <li key={p.id} className="journey-step row-between">
              <span><strong>{p.title}</strong><br /><span className="muted small">{p.url}</span></span>
              <span className="row-end">
                <span className={`pill pill-${p.status === 'published' ? 'done' : 'planned'}`}>{p.status}{p.changed ? ' · changes not live' : ''}</span>
                {p.changed && <button type="button" className="btn-mini" disabled={busy} onClick={() => post(`pub-${p.id}`, { action: 'page.publish', id: p.id, on: true })}>Publish changes</button>}
                {p.status === 'published' && <a className="btn-mini" href={p.url} target="_blank" rel="noopener">Open</a>}
                <button type="button" className="btn-mini" onClick={() => setEdit(p)}>Edit</button>
                <button type="button" className="btn-mini" disabled={busy} onClick={() => post(`pub-${p.id}`, { action: 'page.publish', id: p.id, on: p.status !== 'published' })}>{p.status === 'published' ? 'Take down' : 'Publish'}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!edit && <div className="row-end"><button type="button" className="btn-primary" disabled={full} onClick={() => setEdit(blank)}>{full ? 'Page limit reached' : 'New page'}</button></div>}
      {edit && <PageEditor key={edit.id || 'new'} page={edit} busy={busy} onSave={async (p) => { if (await post('psave', { action: 'page.save', page: p })) setEdit(null); }} onCancel={() => setEdit(null)} />}
      <AgentRun agentId="website-builder" goal={`Write the words for ${s.business}'s one-page website from the company profile: a hero heading and two sentences, four services each with one line, five customer questions with short answers, and a closing line. No invented prices, reviews, awards or numbers; write [CHECK] where a fact is missing. Save it as a note titled "Website page copy".`} label="Ask the agent to write my page" emptyText="" goApprovals={goApprovals} />
      <p className="muted small">Pages go live at sixxab.ai/w/your-address only when you press Publish. The booking and message buttons use your Front Desk booking link and lead form.</p>
    </section>
  );
}

function PageEditor({ page, busy, onSave, onCancel }: { page: Page; busy: boolean; onSave: (p: Partial<Page>) => void; onCancel: () => void }) {
  const [p, setP] = useState(page);
  const [lines, setLines] = useState<Record<number, string>>(() => Object.fromEntries(page.sections.map((x, i) => [i, itemsToLines(x.items)])));
  const sec = (i: number, patch: Partial<Section>) => setP({ ...p, sections: p.sections.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const save = () => onSave({ id: p.id || undefined, slug: p.slug, title: p.title, description: p.description, sections: p.sections.map((x, i) => ({ ...x, items: linesToItems(lines[i] ?? '') })) } as Partial<Page>);
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="grid2">
        <label className="field"><span>Page title</span><input value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} maxLength={80} required /></label>
        <label className="field"><span>Address: sixxab.ai/w/…</span><input disabled={page.status === 'published'} value={p.slug} onChange={(e) => setP({ ...p, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} maxLength={40} required placeholder="acme-hvac-dallas" /></label>
      </div>
      <label className="field"><span>Search description</span><input value={p.description} onChange={(e) => setP({ ...p, description: e.target.value })} maxLength={160} /></label>
      {p.sections.map((x, i) => (
        <fieldset key={i} className="journey-step">
          <legend className="small muted">{x.kind}</legend>
          <label className="field"><span>Heading</span><input value={x.heading} onChange={(e) => sec(i, { heading: e.target.value })} maxLength={120} /></label>
          {x.kind !== 'reviews' && <label className="field"><span>Text</span><textarea rows={2} value={x.body} onChange={(e) => sec(i, { body: e.target.value })} maxLength={1200} /></label>}
          {(x.kind === 'services' || x.kind === 'faq' || x.kind === 'about') && <label className="field"><span>{x.kind === 'faq' ? 'Questions, one per line as "Question: answer"' : 'Items, one per line as "Name: one line about it"'}</span><textarea rows={4} value={lines[i] ?? ''} onChange={(e) => setLines({ ...lines, [i]: e.target.value })} /></label>}
          {x.kind === 'reviews' && <p className="muted small">Shows the reviews you chose to show in Reviews.</p>}
        </fieldset>
      ))}
      {page.status === 'published' && <p className="muted small">This page is live. Saving keeps your changes as a draft until you press Publish changes.</p>}
      <div className="row-end"><button type="button" className="btn-mini" onClick={onCancel}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Save draft</button></div>
    </form>
  );
}

function EditionsPanel({ s, busy, post }: { s: OsState; busy: boolean; post: Post }) {
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Industry editions</p>
      <h2>Set up for your trade in one click</h2>
      <p className="muted small">Sets your Front Desk questions, your review request and a starter website page. Nothing is sent or published.</p>
      <div className="grid2">
        {s.editions.map((e) => (
          <div key={e.id} className="journey-step">
            <strong>{e.name}</strong> <span className="muted small">· {e.trade}</span>
            <p className="small"><strong>Agents:</strong> {e.agents.map((a) => a.does).join('; ')}.</p>
            <p className="small"><strong>Numbers to watch:</strong> {e.kpis.map((k) => `${k.name} (${k.target})`).join(', ')}.</p>
            <details><summary className="small">Scripts</summary>{e.scripts.map((x) => <p key={x.name} className="small"><strong>{x.name}:</strong> {x.text}</p>)}</details>
            {e.healthcare && <p className="muted small">Business and scheduling details only: never symptoms or records.</p>}
            {s.applied.includes(e.id) ? <span className="pill pill-done">Applied</span>
              : <button type="button" className="btn-primary" disabled={busy} onClick={() => post(`ed-${e.id}`, { action: 'edition', edition: e.id })}>Apply {e.name}</button>}
          </div>
        ))}
      </div>
    </section>
  );
}
