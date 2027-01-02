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
interface QuoteRow { id: string; customer: string; title: string; total: number; currency: string; status: string; url: string; validUntil: string; signedName: string }
interface OsState { access: Access; plans: Plan[]; business: string; healthcare: boolean; inbox: Inbox | null; reviews: Reviews; reviewsDue: Due[]; pages: Page[]; editions: Edition[]; applied: string[];
  links: { booking: string | null; bookingBuiltIn: boolean; audit: string }; pay: { stripe: boolean; paypal: boolean; razorpay: boolean }; quotes: QuoteRow[]; deals: { id: string; name: string; company: string }[] }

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
      <PlanPanel s={data} busy={!!busy} post={post} />
      {payMsg && <p className="muted" role="status">{payMsg}</p>}
      {msg && <p className="error" role="alert">{msg}</p>}
      {data.inbox ? <InboxPanel inbox={data.inbox} goApprovals={goApprovals} /> : <Locked title="Unified inbox" what="Every call, WhatsApp, email, chat and form in one list, with the waiting ones first." />}
      {on('reviews') ? <ReviewsPanel s={data} busy={!!busy} post={post} /> : <Locked title="Reviews" what="Ask every happy customer for a review, draft replies and show your best reviews on your site." />}
      <PagesPanel s={data} busy={!!busy} post={post} goApprovals={goApprovals} />
      <BookingPanel s={data} busy={!!busy} post={post} />
      <QuotesPanel s={data} busy={!!busy} post={post} />
      <EditionsPanel s={data} busy={!!busy} post={post} />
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
