// sixxab.ai/school: SIXXAB School cohorts, starting with Real Life Foundations cohort 1 (Feb 1, 2027). Anyone can read
// the plan; signing up uses the same sign-in as the rest of sixxab.ai. Weeks 1 and 2 are free; a learner pays once by the
// start of week 3, by card in dollars or by UPI in rupees. Nothing here charges anyone until the learner presses Pay.
import React, { useEffect, useState } from 'react';
import { api, getSession, sessionFromRedirect, signOut, type Session } from '../lib/auth';
import { Brand, Spinner } from './ui';
import { useLoad } from './useLoad';
import { money } from './AgentRun';
import { COUNTRIES, RLF_COHORT_1, type Cohort, type Country, type Enrollment, type PayState } from '../../core/school';

interface Pay { provider: 'stripe' | 'razorpay'; amount: number; currency: 'USD' | 'INR'; connected: boolean; mode: 'test' | 'live' | null; note: string; state: PayState }
interface RosterRow extends Enrollment { pay: PayState }
interface Payload {
  open: boolean; admin: boolean; cohort: Cohort; seatsLeft: number; me: Enrollment | null; pay: Pay | null;
  roster: { seats: number; taken: number; left: number; waitlist: number; paid: number; rows: RosterRow[] } | null;
  confirmed?: boolean;
}

const C = RLF_COHORT_1;
const SUPPORT = 'mailto:support@sunilkattikar.com?subject=SIXXAB%20School%3A%20Real%20Life%20Foundations';
const day = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });

export default function SchoolApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => { (async () => setSession((await sessionFromRedirect()) ?? (await getSession())))(); }, []);
  if (session === undefined) return <div className="center-page"><Spinner label="Opening SIXXAB School…" /></div>;
  return (
    <div className="cxl">
      <Nav session={session} />
      <Hero signedIn={!!session} />
      {session ? <Signed /> : null}
      <Plan />
      <HowItWorks />
      <Faq />
      <footer className="cxl-foot">
        <span>© {new Date().getFullYear()} SIXXAB LLC · Education only, not financial, medical, legal or tax advice</span>
        <a href="https://school.sixxab.com/pathways">All pathways</a>
        <a href="https://school.sixxab.com/circle">Free Circle</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </footer>
    </div>
  );
}

function Nav({ session }: { session: Session | null }) {
  return (
    <header className="cxl-nav">
      <div className="cxl-nav-brand"><Brand /><span className="cxl-nav-tag">School</span></div>
      <nav className="cxl-nav-links" aria-label="School pages">
        <a href="#plan">The 6 weeks</a>
        <a href="#how">How it works</a>
        <a href="#faq">Questions</a>
      </nav>
      <div className="cxl-nav-cta">
        {session
          ? <button type="button" className="btn-ghost cxl-btn-sm" onClick={async () => { await signOut(); location.replace('/school'); }}>Sign out</button>
          : <a className="btn-primary cxl-btn-sm" href="/login?next=school">Sign up free</a>}
      </div>
    </header>
  );
}

function Hero({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="cxl-hero cxl-hero-apply">
      <div className="cxl-hero-copy">
        <p className="cxl-eyebrow">SIXXAB School · Cohort {C.number} · Starts {day(C.starts, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
        <h1 className="cxl-h1">{C.name}: <em>a one-year plan for your whole life, in six weeks</em></h1>
        <p className="cxl-sub">Live online sessions with {C.teacher}, one reading and one real task a week, and a demo of your plan at the end. Weeks 1 and 2 are free. Stay for weeks 3 to 6 for {money(C.priceUsd)} or {money(C.priceInr, 'INR')}, paid once.</p>
        <div className="cxl-actions">
          <a className="btn-primary" href={signedIn ? '#signup' : '/login?next=school'}>{signedIn ? 'Go to my sign-up' : 'Sign up free'}</a>
          <a className="btn-ghost cxl-ghost" href="#plan">See the six weeks</a>
        </div>
        <p className="cxl-note">{C.seats} seats · for adults 18 or older · progress saved to your sixxab.ai account</p>
      </div>
      <figure className="cxl-hero-vis cxl-hero-vis-crop">
        <img src="/media/founder-sunil.webp" alt={`${C.teacher}, who teaches cohort ${C.number}`} loading="eager" decoding="async" />
      </figure>
    </section>
  );
}

function Signed() {
  const { data, error, reload } = useLoad<Payload>('/api/school');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [back, setBack] = useState<string | null>(null);

  // Back from a payment page: check it with the provider once, then clean the address.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const provider = q.get('paid');
    const ref = provider === 'stripe' ? q.get('ref') : provider === 'razorpay' ? q.get('razorpay_payment_link_id') : null;
    if (!provider || !ref) return;
    history.replaceState(null, '', '/school#signup');
    (async () => {
      try {
        const r = await api<Payload>('/api/school', { method: 'POST', body: JSON.stringify({ action: 'confirm', provider, ref }) });
        setBack(r.confirmed ? 'Payment received. Your seat for weeks 3 to 6 is confirmed.' : 'Your payment is still processing. This page updates once it goes through.');
        await reload();
      } catch (e) { setBack(e instanceof Error ? e.message : 'We could not check the payment yet.'); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function post(key: string, body: Record<string, unknown>): Promise<Payload | null> {
    setBusy(key); setMsg(null);
    try { const r = await api<Payload & { url?: string }>('/api/school', { method: 'POST', body: JSON.stringify(body) }); if (r.url) { location.assign(r.url); return null; } await reload(); return r; }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save.'); return null; }
    finally { setBusy(null); }
  }

  return (
    <section id="signup" className="cxl-sec cxl-deep" aria-labelledby="signup-h">
      <div className="cxl-wrap">
        <p className="cxl-eyebrow">Your place</p>
        <h2 id="signup-h" className="cxl-h2">{data?.me ? (data.me.status === 'waitlist' ? 'You are on the waitlist' : `You're in, ${data.me.name.split(' ')[0]}`) : 'Sign up for cohort 1'}</h2>
        {error && <p className="error">{error}</p>}
        {!data && !error && <Spinner label="Loading your place…" />}
        {back && <p className="cxl-band" role="status">{back}</p>}
        {data && !data.open && <p className="cxl-intro">Sign-up opens soon. <a href={SUPPORT}>Email us</a> to hear first.</p>}
        {data?.open && !data.me && <SignupForm seatsLeft={data.seatsLeft} busy={busy === 'enroll'} onSubmit={(b) => post('enroll', { action: 'enroll', ...b })} />}
        {data?.open && data.me && <MyPlace me={data.me} pay={data.pay} busy={busy} onPay={() => post('pay', { action: 'pay' })} onLeave={() => post('withdraw', { action: 'withdraw' })} />}
        {msg && <p className="error" role="alert">{msg}</p>}
        {data?.roster && <Roster roster={data.roster} busy={busy} post={post} />}
      </div>
    </section>
  );
}

function SignupForm({ seatsLeft, busy, onSubmit }: { seatsLeft: number; busy: boolean; onSubmit: (b: { name: string; country: Country; adult: boolean }) => void }) {
  const [name, setName] = useState('');
  const [country, setCountry] = useState<Country | ''>('');
  const [adult, setAdult] = useState(false);
  return (
    <form className="panel glass-card form" onSubmit={(e) => { e.preventDefault(); if (country) onSubmit({ name, country, adult }); }}>
      <p className="cxl-intro">{seatsLeft > 0 ? `${seatsLeft} of ${C.seats} seats left.` : 'All seats are taken. Sign up to join the waitlist; you move up when a seat frees.'} Signing up is free and keeps your seat for weeks 1 and 2.</p>
      <label className="field"><span>Your name</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required minLength={2} maxLength={80} /></label>
      <label className="field"><span>Where you live</span>
        <select value={country} onChange={(e) => setCountry(e.target.value as Country)} required>
          <option value="" disabled>Pick one</option>
          {COUNTRIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
      <p className="muted small">{country === 'IN' ? `You'd pay ${money(C.priceInr, 'INR')} by UPI, card or netbanking.` : country ? `You'd pay ${money(C.priceUsd)} by card, Apple Pay or Google Pay.` : 'This sets your price: rupees in India, dollars elsewhere.'}</p>
      <label className="row-start"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> <span>I am 18 or older and understand SIXXAB School is education, not professional advice.</span></label>
      <button type="submit" className="btn-primary" disabled={busy || !adult || !country || name.trim().length < 2}>{busy ? 'Saving…' : seatsLeft > 0 ? 'Save my free seat' : 'Join the waitlist'}</button>
    </form>
  );
}

function MyPlace({ me, pay, busy, onPay, onLeave }: { me: Enrollment; pay: Pay | null; busy: string | null; onPay: () => void; onLeave: () => void }) {
  const price = pay ? money(pay.amount, pay.currency) : '';
  const how = pay?.provider === 'razorpay' ? 'UPI, card or netbanking' : 'card, Apple Pay or Google Pay';
  return (
    <div className="panel glass-card">
      {me.status === 'waitlist'
        ? <p>All {C.seats} seats are taken right now. You're on the waitlist in sign-up order, and you'll see your seat here as soon as one frees.</p>
        : <p>Your seat is saved. Week 1 starts {day(C.starts, { weekday: 'long', month: 'long', day: 'numeric' })}. We'll email the live session time and link to {me.email || 'you'} before then.</p>}
      {pay?.state === 'free' && <p><strong>Weeks 1 and 2 are free.</strong> To stay for weeks 3 to 6, pay {price} once by {day(C.payBy, { weekday: 'long', month: 'long', day: 'numeric' })}. You can pay now or after week 2.</p>}
      {(pay?.state === 'due' || pay?.state === 'overdue') && <p><strong>Payment for weeks 3 to 6 was due {day(C.payBy, { month: 'long', day: 'numeric' })}.</strong> Pay {price} to keep your seat.</p>}
      {pay?.state === 'paid' && me.payment && <p><strong>Paid {money(me.payment.amount, me.payment.currency)}</strong> on {day(me.payment.at.slice(0, 10), { month: 'long', day: 'numeric' })}{me.payment.mode === 'test' ? ' (test payment, no real money moved)' : ''}. You're in for all six weeks.</p>}
      {pay && pay.state !== 'paid' && pay.state !== 'none' && (
        <div className="cxl-actions">
          <button type="button" className="btn-primary" onClick={onPay} disabled={!!busy || !pay.connected}>{busy === 'pay' ? 'Opening…' : `Pay ${price} by ${how}`}</button>
          {pay.connected && pay.mode === 'test' && <span className="muted small">Test mode: no real money moves.</span>}
          {!pay.connected && <span className="muted small">Payment isn't open yet. Your free seat is kept, and we'll email you when it opens.</span>}
        </div>
      )}
      {!me.payment && <p className="small"><button type="button" className="btn-link" onClick={() => { if (confirm('Leave cohort 1? Your seat goes to the next person on the waitlist.')) onLeave(); }} disabled={!!busy}>Leave the cohort</button></p>}
    </div>
  );
}

function Roster({ roster, busy, post }: { roster: NonNullable<Payload['roster']>; busy: string | null; post: (k: string, b: Record<string, unknown>) => Promise<Payload | null> }) {
  const label: Record<PayState, string> = { free: 'Free weeks', due: 'Due', overdue: 'Overdue', paid: 'Paid', none: 'Waitlist' };
  function markPaid(r: RosterRow) {
    const reference = prompt(`Payment reference for ${r.name} (from your bank, Stripe or Razorpay):`);
    if (reference) void post(`mark-${r.id}`, { action: 'mark_paid', enrollmentId: r.id, reference });
  }
  function takeBack(r: RosterRow) {
    const reason = prompt(`Why take back the payment for ${r.name}?`);
    if (reason) void post(`void-${r.id}`, { action: 'void_payment', enrollmentId: r.id, reason });
  }
  return (
    <div className="panel glass-card" style={{ marginTop: '1.5rem' }}>
      <h3 className="cxl-h3">Cohort {C.number} roster (admins only)</h3>
      <p className="muted">{roster.taken} of {roster.seats} seats taken · {roster.waitlist} waiting · {roster.paid} paid</p>
      {roster.rows.length === 0 ? <p>No sign-ups yet.</p> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Name</th><th>Email</th><th>Lives in</th><th>Signed up</th><th>Seat</th><th>Payment</th><th></th></tr></thead>
          <tbody>{roster.rows.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td><td>{r.email}</td><td>{COUNTRIES.find((c) => c.id === r.country)?.label}</td><td>{day(r.at.slice(0, 10), { month: 'short', day: 'numeric' })}</td>
              <td>{r.status === 'enrolled' ? 'Seat' : r.status === 'waitlist' ? 'Waitlist' : 'Left'}</td>
              <td>{r.status === 'withdrawn' ? '' : label[r.pay]}{r.payment ? ` · ${money(r.payment.amount, r.payment.currency)} ${r.payment.provider}${r.payment.mode === 'test' ? ' (test)' : ''}` : ''}</td>
              <td>{r.status === 'enrolled' && (r.payment
                ? <button type="button" className="btn-mini" disabled={!!busy} onClick={() => takeBack(r)}>Take back</button>
                : <button type="button" className="btn-mini" disabled={!!busy} onClick={() => markPaid(r)}>Mark paid</button>)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

function Plan() {
  return (
    <section id="plan" className="cxl-sec" aria-labelledby="plan-h">
      <div className="cxl-wrap">
        <p className="cxl-eyebrow">The six weeks</p>
        <h2 id="plan-h" className="cxl-h2">One theme, one reading and one real task each week</h2>
        <p className="cxl-intro">About 3 hours a week: a 60-minute live session (recorded if you miss it), a Library reading, a 10-minute daily action and one piece of proof.</p>
        <div className="table-wrap"><table>
          <thead><tr><th>Week</th><th>Theme</th><th>Reading</th><th>Live session</th><th>Proof you add</th></tr></thead>
          <tbody>{C.weeks.map((w) => (
            <tr key={w.n}>
              <td><strong>{w.n}</strong>{w.free ? ' · free' : ''}<br /><span className="muted small">from {day(w.starts, { month: 'short', day: 'numeric' })}</span></td>
              <td>{w.title}<br /><span className="muted small">{w.areas}</span></td>
              <td>{w.reading}</td><td>{w.session}</td><td>{w.proof}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps: [string, string][] = [
    ['Sign up free', 'Save your seat with your sixxab.ai account. There are 24 seats; after that you join the waitlist.'],
    ['Try two weeks free', `Weeks 1 and 2 cost nothing. You take the assessment, pick three areas to grow and build your money and career picture.`],
    ['Stay for weeks 3 to 6', `Pay ${money(C.priceUsd)} or ${money(C.priceInr, 'INR')} once by ${day(C.payBy, { month: 'long', day: 'numeric' })}. If you stop, you keep your free Circle badges and your proof.`],
    ['Show your plan', 'In week 6 you present your one-year plan in 3 minutes and earn the certificate.'],
  ];
  return (
    <section id="how" className="cxl-sec cxl-deep" aria-labelledby="how-h">
      <div className="cxl-wrap">
        <p className="cxl-eyebrow">How it works</p>
        <div className="cxl-split">
          <div>
            <h2 id="how-h" className="cxl-h2">Free to start, one payment to finish</h2>
            <ol className="cxl-steps">
              {steps.map(([h, p], i) => <li key={h}><span className="cxl-step-n" aria-hidden="true">{i + 1}</span><div><h3>{h}</h3><p>{p}</p></div></li>)}
            </ol>
          </div>
          <figure className="cxl-vis cxl-vis-tall">
            <img src="https://school.sixxab.com/img/school-mentor.webp?w=960" alt="A mentor and a learner working on a real project together" width="960" height="720" loading="lazy" decoding="async" />
          </figure>
        </div>
        <div className="cxl-band"><p><strong>Certificate:</strong> attend or watch at least 80% of sessions, add every proof item and give your week 6 demo. A missed week can be made up from the recording within 7 days.</p></div>
      </div>
    </section>
  );
}

function Faq() {
  const qs: [string, string][] = [
    ['Who teaches it?', `${C.teacher} teaches and mentors cohort 1 himself, live.`],
    ['What if I miss a live session?', 'Every session is recorded. Watch it and add your proof within 7 days.'],
    ['Do I pay anything to start?', `No. Weeks 1 and 2 are free. You pay only if you stay for weeks 3 to 6.`],
    ['How do I pay?', `In India, ${money(C.priceInr, 'INR')} by UPI, card or netbanking. Elsewhere, ${money(C.priceUsd)} by card, Apple Pay or Google Pay. One payment, no subscription.`],
    ['Is this professional advice?', 'No. SIXXAB School is education. For money, health, legal or tax decisions, speak with a qualified professional.'],
  ];
  return (
    <section id="faq" className="cxl-sec" aria-labelledby="faq-h">
      <div className="cxl-wrap">
        <p className="cxl-eyebrow">Questions</p>
        <h2 id="faq-h" className="cxl-h2">Before you sign up</h2>
        <div className="cxl-faq">{qs.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
        <p className="cxl-note">Anything else? <a href={SUPPORT}>Email support@sunilkattikar.com</a></p>
      </div>
    </section>
  );
}
