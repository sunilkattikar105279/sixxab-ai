// The SIXXAB CxO Network app at /cxo (cxo.sixxab.com once the domain is added): experienced leaders and emerging talent
// apply, get matched to SIXXAB's AI projects, accept offers, and see their Credits and earnings. Admins also get the
// network console. Same sign-in and rules as the workspace: a person activates members, approves teams and approves
// every payout; nothing here pays, emails or texts anyone.
import React, { useEffect, useState } from 'react';
import { getSession, sessionFromRedirect, signOut, type Session } from '../lib/auth';
import { Brand, Spinner } from './ui';
import { useLoad } from './useLoad';
import { money, usePost } from './AgentRun';
import { CxoAdmin } from './CxoAdmin';
import type { Member, MemberView } from '../../core/network';
import { nice, type Vocab } from './cxoShared';

interface MemberPayload { open: boolean; admin: boolean; vocab: Vocab; me: MemberView | null }

export default function CxoApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    (async () => setSession((await sessionFromRedirect()) ?? (await getSession())))();
  }, []);
  if (session === undefined) return <div className="center-page"><Spinner label="Opening the CxO Network…" /></div>;
  if (!session) return <Welcome />;
  return <Signed session={session} />;
}

function Top({ who }: { who?: string }) {
  return (
    <header className="app-top">
      <Brand />
      <div className="app-user">
        <span className="muted small">CxO Network{who ? ` · ${who}` : ''}</span>
        {who
          ? <button type="button" className="btn-ghost" onClick={async () => { await signOut(); location.replace('/cxo'); }}>Sign out</button>
          : <a className="btn-ghost" href="/login?next=cxo">Sign in</a>}
      </div>
    </header>
  );
}

function Welcome() {
  return (
    <div className="app">
      <Top />
      <main className="app-main stack">
        <section className="panel glass-card">
          <p className="eyebrow">SIXXAB CxO Network · pilot</p>
          <h1 style={{ margin: '0 0 12px', fontWeight: 500 }}>Lead AI projects for growing businesses</h1>
          <p className="lead">
            The CxO Network brings together experienced leaders and emerging talent to deliver AI projects for small and mid-sized businesses.
            SIXXAB brings in the work, matches you on your skills, and pays you for what you deliver, in US dollars or Indian rupees.
          </p>
          <div className="row-start" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <a className="btn-primary" href="/login?next=cxo">Apply to join</a>
            <a className="btn-ghost" href="/login?next=cxo">I already applied</a>
          </div>
        </section>
        <section className="panel glass-card">
          <h2>How it works</h2>
          <ol className="steps">
            <li><strong>Apply</strong> with your skills, industries and the hours you can give each week.</li>
            <li><strong>A person at SIXXAB reviews</strong> every application and activates the people the pilot needs.</li>
            <li><strong>Get matched</strong> to projects that fit: hybrid teams of an engagement lead, specialists and associates.</li>
            <li><strong>Deliver with SIXXAB's AI agents</strong>, get rated by the client, and get paid for the work you deliver.</li>
          </ol>
        </section>
        <section className="panel glass-card">
          <h2>What members get</h2>
          <ul className="plain">
            <li>Work you don't have to sell: SIXXAB finds, contracts and bills the client.</li>
            <li>Your own SIXXAB workspace with AI agents for research, proposals, delivery and follow-up.</li>
            <li>A SIXXAB certification path, from foundation to engagement lead.</li>
            <li>SIXXAB Credits for certifications and great work, to use inside SIXXAB. Credits have no cash value and can't be transferred.</li>
          </ul>
          <p className="fine">The pilot opens to a small first group. Client names stay private until an engagement starts.</p>
        </section>
      </main>
    </div>
  );
}

type Tab = 'offers' | 'profile' | 'credits' | 'earnings' | 'admin';

function Signed({ session }: { session: Session }) {
  const { data, error, reload } = useLoad<MemberPayload>('/api/network');
  const q = new URLSearchParams(location.search);
  const [tab, setTab] = useState<Tab>(q.has('deal') || q.get('tab') === 'admin' ? 'admin' : 'offers');
  const who = session.user.email ?? session.user.phone ?? undefined;
  if (error) return <div className="app"><Top who={who} /><main className="app-main"><p className="error">{error}</p></main></div>;
  if (!data) return <div className="center-page"><Spinner label="Opening the CxO Network…" /></div>;
  const me = data.me;
  const member = me?.member ?? null;
  const tabs: Tab[] = [...(member ? (['offers', 'profile', 'credits', 'earnings'] as Tab[]) : []), ...(data.admin ? (['admin'] as Tab[]) : [])];
  const show: Tab = tabs.includes(tab) ? tab : member ? 'offers' : data.admin ? 'admin' : 'profile';
  const label = (t: Tab) => (t === 'offers' ? `Offers${me?.offers.some((o) => o.status === 'sent') ? ` (${me.offers.filter((o) => o.status === 'sent').length})` : ''}` : t === 'profile' ? 'Profile' : t === 'credits' ? 'Credits' : t === 'earnings' ? 'Earnings' : 'Network admin');

  return (
    <div className="app">
      <Top who={who} />
      {tabs.length > 1 && (
        <nav className="app-tabs" aria-label="CxO Network">
          {tabs.map((t) => <button key={t} type="button" className={show === t ? 'app-tab on' : 'app-tab'} aria-current={show === t ? 'page' : undefined} onClick={() => setTab(t)}>{label(t)}</button>)}
        </nav>
      )}
      <main className="app-main stack">
        {show === 'admin' && data.admin ? <CxoAdmin vocab={data.vocab} dealId={q.get('deal')} />
          : !data.open ? <section className="panel glass-card"><h2>The network opens soon</h2><p className="muted">The CxO Network isn't taking applications yet. Please check back shortly.</p></section>
          : !member ? <Apply vocab={data.vocab} reload={reload} first />
          : (
            <>
              <Status member={member} />
              {show === 'offers' && <Offers me={me!} reload={reload} />}
              {show === 'profile' && <Apply vocab={data.vocab} reload={reload} member={member} />}
              {show === 'credits' && <Credits me={me!} />}
              {show === 'earnings' && <Earnings me={me!} />}
            </>
          )}
      </main>
    </div>
  );
}

function Status({ member }: { member: Member }) {
  if (member.status === 'active') return null;
  const text = member.status === 'applied' ? 'Thanks for applying. A person at SIXXAB reviews every application; you can keep your profile up to date meanwhile.'
    : member.status === 'paused' ? 'Your membership is paused, so new offers won\'t come in for now.'
    : 'Thanks for applying. The pilot can\'t take you on right now; we\'ll keep your profile for the next intake.';
  return <p className="notice">{text}</p>;
}

function Chips({ all, value, onChange }: { all: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="row-wrap" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {all.map((s) => {
        const on = value.includes(s);
        return <button key={s} type="button" className={on ? 'pill pill-done' : 'pill'} style={{ border: 0, cursor: 'pointer', minHeight: 32 }} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== s) : [...value, s])}>{nice(s)}</button>;
      })}
    </div>
  );
}

const ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Asia/Kolkata', 'Europe/London', 'Asia/Dubai', 'Asia/Singapore'];

function Apply({ vocab, reload, member, first }: { vocab: Vocab; reload: () => void; member?: Member; first?: boolean }) {
  const blank = { name: '', headline: '', bio: '', linkedin: '', seniority: 'specialist', skills: [] as string[], industries: [] as string[], yearsExperience: 0, hourlyRateUsd: 0, country: 'US', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || '', hoursPerWeek: 10, available: true, conflicts: '', payoutCurrency: 'USD' };
  const from = (m?: Member) => (m ? { ...blank, ...m, conflicts: m.conflicts.join(', ') } : blank);
  const [f, setF] = useState(from(member));
  useEffect(() => setF(from(member)), [member]); // eslint-disable-line react-hooks/exhaustive-deps
  const { busy, msg, post } = usePost('/api/network', reload);
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  const [saved, setSaved] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    if (await post('apply', { action: 'apply', profile: { ...f, conflicts: f.conflicts } })) setSaved(true);
  }

  return (
    <section className="panel glass-card">
      <p className="eyebrow">{first ? 'Apply' : 'Your profile'}</p>
      <h2>{first ? 'Join the CxO Network' : 'Keep your profile current'}</h2>
      <p className="muted small">SIXXAB matches you to projects from this profile. Your status and certification are set by a person at SIXXAB.</p>
      <form className="form" onSubmit={submit}>
        <div className="grid2">
          <label className="field"><span>Full name</span><input value={f.name} onChange={(e) => set('name', e.target.value)} required maxLength={80} /></label>
          <label className="field"><span>Headline</span><input value={f.headline} onChange={(e) => set('headline', e.target.value)} maxLength={120} placeholder="Former CTO, healthcare and AI automation" /></label>
          <label className="field"><span>Experience level</span>
            <select value={f.seniority} onChange={(e) => set('seniority', e.target.value)}>{vocab.seniorities.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
          </label>
          <label className="field"><span>Years of experience</span><input type="number" min={0} max={60} value={f.yearsExperience} onChange={(e) => set('yearsExperience', Number(e.target.value))} /></label>
        </div>
        <div className="field"><span>Skills (pick all that fit)</span><Chips all={vocab.skills} value={f.skills} onChange={(v) => set('skills', v)} /></div>
        <div className="field"><span>Industries you know</span><Chips all={vocab.industries} value={f.industries} onChange={(v) => set('industries', v)} /></div>
        <div className="grid2">
          <label className="field"><span>Hours a week you can give</span><input type="number" min={0} max={60} value={f.hoursPerWeek} onChange={(e) => set('hoursPerWeek', Number(e.target.value))} /></label>
          <label className="field"><span>Hourly rate you expect (USD)</span><input type="number" min={0} max={2000} value={f.hourlyRateUsd} onChange={(e) => set('hourlyRateUsd', Number(e.target.value))} /></label>
          <label className="field"><span>Country</span>
            <select value={f.country} onChange={(e) => set('country', e.target.value)}><option value="US">United States</option><option value="IN">India</option><option value="GB">United Kingdom</option><option value="CA">Canada</option><option value="AE">United Arab Emirates</option><option value="SG">Singapore</option></select>
          </label>
          <label className="field"><span>Time zone</span>
            <select value={f.timeZone} onChange={(e) => set('timeZone', e.target.value)}>{[...new Set([f.timeZone, ...ZONES])].filter(Boolean).map((z) => <option key={z} value={z}>{z}</option>)}</select>
          </label>
          <label className="field"><span>Get paid in</span>
            <select value={f.payoutCurrency} onChange={(e) => set('payoutCurrency', e.target.value)}><option value="USD">US dollars</option><option value="INR">Indian rupees</option></select>
          </label>
          <label className="field"><span>LinkedIn profile</span><input value={f.linkedin} onChange={(e) => set('linkedin', e.target.value)} placeholder="https://www.linkedin.com/in/…" /></label>
        </div>
        <label className="field"><span>About you: the outcomes you've delivered</span><textarea rows={4} value={f.bio} onChange={(e) => set('bio', e.target.value)} maxLength={1500} /></label>
        <label className="field"><span>Companies you can't work with (conflicts), separated by commas</span><input value={f.conflicts} onChange={(e) => set('conflicts', e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={f.available} onChange={(e) => set('available', e.target.checked)} /> I'm available for new projects</label>
        {msg && <p className="error">{msg}</p>}
        {saved && <p className="notice">{first ? 'Application sent. A person at SIXXAB will review it.' : 'Profile saved.'}</p>}
        <div className="row-end"><button className="btn-primary" disabled={busy === 'apply'}>{busy === 'apply' ? 'Saving…' : first ? 'Send my application' : 'Save profile'}</button></div>
      </form>
    </section>
  );
}

function Offers({ me, reload }: { me: MemberView; reload: () => void }) {
  const { busy, msg, post } = usePost('/api/network', reload);
  if (!me.offers.length) return <section className="panel glass-card"><h2>Offers</h2><p className="muted">No offers yet. When SIXXAB matches you to a project, the offer shows here for you to accept or decline.</p></section>;
  return (
    <section className="panel glass-card">
      <h2>Offers</h2>
      {msg && <p className="error">{msg}</p>}
      <ul className="sequence">
        {me.offers.map((o) => (
          <li key={o.id}>
            <div className="row-between"><strong>{o.title}</strong><span className={`pill ${o.status === 'accepted' ? 'pill-done' : o.status === 'declined' ? 'pill-rejected' : 'pill-awaiting_approval'}`}>{o.status === 'sent' ? 'Waiting for you' : nice(o.status)}</span></div>
            <p className="small muted">{nice(o.role)} · {o.hoursPerWeek} hours a week for {o.weeks} week{o.weeks === 1 ? '' : 's'}{o.startBy ? ` · starts by ${o.startBy}` : ''}{o.client ? ` · client: ${o.client}` : ''}</p>
            {o.brief && <p className="small prewrap">{o.brief}</p>}
            <p className="small"><strong>Your share: {money(o.payUsd)}</strong> <span className="muted">from the agreed split. The signed engagement terms set the final amount.</span></p>
            {o.status === 'sent' && (
              <div className="row-end">
                <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => void post(o.id, { action: 'reply_offer', offerId: o.id, accept: false })}>Decline</button>
                <button type="button" className="btn-primary" disabled={!!busy} onClick={() => void post(o.id, { action: 'reply_offer', offerId: o.id, accept: true })}>{busy === o.id ? 'Saving…' : 'Accept'}</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Credits({ me }: { me: MemberView }) {
  const c = me.credits;
  return (
    <section className="panel glass-card">
      <p className="eyebrow">SIXXAB Credits</p>
      <h2>{c.balance.toLocaleString('en-US')} Credits</h2>
      <p className="muted small">You earn Credits for certifications, referrals and great work (up to {c.monthlyCap} a month) and use them inside SIXXAB. Credits have no cash value, can't be cashed out and can't be sent to another member.</p>
      {c.entries.length ? (
        <div className="table-wrap"><table><thead><tr><th>Date</th><th>What</th><th>Credits</th></tr></thead><tbody>
          {c.entries.map((e) => <tr key={e.id}><td>{e.at.slice(0, 10)}</td><td>{nice(e.kind)}{e.note ? `: ${e.note}` : ''}</td><td>{e.credit.startsWith('member:') ? '+' : '-'}{e.amount}</td></tr>)}
        </tbody></table></div>
      ) : <p className="muted">No Credits yet.</p>}
    </section>
  );
}

function Earnings({ me }: { me: MemberView }) {
  const e = me.earnings;
  return (
    <section className="panel glass-card">
      <h2>Earnings</h2>
      <div className="grid3">
        <div><p className="eyebrow">Being prepared</p><strong>{money(e.pendingUsd)}</strong></div>
        <div><p className="eyebrow">Approved</p><strong>{money(e.approvedUsd)}</strong></div>
        <div><p className="eyebrow">Paid</p><strong>{money(e.paidUsd)}</strong></div>
      </div>
      {e.lines.length ? (
        <div className="table-wrap"><table><thead><tr><th>Engagement</th><th>Amount</th><th>Status</th></tr></thead><tbody>
          {e.lines.map((l, i) => <tr key={i}><td>{l.title}</td><td>{money(l.localAmount, l.currency)}{l.currency !== 'USD' ? <span className="muted small"> ({money(l.usd)})</span> : null}</td><td>{nice(l.status)}</td></tr>)}
        </tbody></table></div>
      ) : <p className="muted">Payouts show here once a delivered engagement is approved for payment.</p>}
    </section>
  );
}
