// The SIXXAB CxO Network app at /cxo (cxo.sixxab.com once the domain is added): experienced leaders and emerging talent
// apply, get matched to SIXXAB's AI projects, accept offers, and see their Credits and earnings. Admins also get the
// network console. Same sign-in and rules as the workspace: a person activates members, approves teams and approves
// every payout; nothing here pays, emails or texts anyone.
import React, { useEffect, useState } from 'react';
import { api, getSession, sessionFromRedirect, signOut, type Session } from '../lib/auth';
import { Brand, Spinner } from './ui';
import { useLoad } from './useLoad';
import { money, usePost } from './AgentRun';
import { CxoAdmin } from './CxoAdmin';
import { CXO_CLEAN_HTML } from './cxoClean';
import CxoApplyPage from './CxoApply';
import CxoDoors from './CxoDoors';
import CxoProposal from './CxoProposal';
import { MoneyTab, SchoolTab, ScoresTab, WorkTab, type MemberLeague } from './CxoMember';
import type { Member, MemberView } from '../../core/network';
import type { MemberLeads } from '../../core/consulting';
import type { MemberWork } from '../../core/engine';
import { MemberLeadsPanel } from './CxoLeads';
import { AcademyTab, PracticeTab } from './CxoPractice';
import { RESUME_ACCEPT, RESUME_MAX, nice, openResume, uploadResume, type Vocab } from './cxoShared';
import { forgetCheck, hasPartnerIntent, pageFromPath, rememberVisit, setPartnerIntent, storedCheckScore, storedDoor, storedRef } from './cxoShare';
import { DOORS, isMemberDoor } from '../../core/doors';

interface MemberPayload { open: boolean; admin: boolean; vocab: Vocab; me: MemberView | null; leads: MemberLeads | null; work: MemberWork | null; league: MemberLeague | null }

export default function CxoApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const page = pageFromPath(location.pathname);
  useEffect(() => {
    rememberVisit();
    (async () => setSession((await sessionFromRedirect()) ?? (await getSession())))();
  }, []);
  // A client's proposal link needs no account: the 128-bit token in the address is the key.
  const proposal = location.pathname.match(/^(?:\/cxo)?\/p\/([0-9a-f]{32})\/?$/)?.[1];
  if (proposal) return <CxoProposal token={proposal} />;
  if (session === undefined) return <div className="center-page"><Spinner label="Opening the CxO Network…" /></div>;
  // The partner program page is public information, so it shows signed in or out; its button opens the profile when signed in.
  if (page === 'partners') return <CxoApplyPage kind="partners" signedIn={!!session} />;
  // The eight doors and the AI Skill Check are public too, signed in or out.
  if (page === 'doors') return <CxoDoors signedIn={!!session} />;
  if (!session) return page === 'apply' ? <CxoApplyPage kind="apply" signedIn={false} /> : <Welcome />;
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

// Dec 31: the signed-out landing follows S's clean standard (banalo.business layout, teal). Static text from the clean kit.
function Welcome() {
  return <div dangerouslySetInnerHTML={{ __html: CXO_CLEAN_HTML }} />;
}

type Tab = 'offers' | 'leads' | 'practice' | 'academy' | 'work' | 'scores' | 'school' | 'money' | 'profile' | 'business' | 'admin';
const TABS: Tab[] = ['offers', 'leads', 'practice', 'academy', 'work', 'scores', 'school', 'money', 'profile', 'business', 'admin'];
/** Older links: the Credits and Earnings tabs became Money. */
const OLD_TABS: Record<string, Tab> = { credits: 'money', earnings: 'money' };

function Signed({ session }: { session: Session }) {
  const { data, error, reload } = useLoad<MemberPayload>('/api/network');
  const q = new URLSearchParams(location.search);
  const asked = (OLD_TABS[q.get('tab') ?? ''] ?? q.get('tab')) as Tab | null;
  const [tab, setTab] = useState<Tab>(q.has('deal') || q.has('lead') ? 'admin' : asked && TABS.includes(asked) ? asked : 'offers');
  useEffect(() => { if (q.get('partner') === '1') setPartnerIntent(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const who = session.user.email ?? session.user.phone ?? undefined;
  if (error) return <div className="app"><Top who={who} /><main className="app-main"><p className="error">{error}</p></main></div>;
  if (!data) return <div className="center-page"><Spinner label="Opening the CxO Network…" /></div>;
  const me = data.me;
  const member = me?.member ?? null;
  // Active members get the growth-engine tabs; anyone else keeps their Credits and payouts under Money.
  const engine: Tab[] = data.work && data.league ? ['work', 'scores', 'school', 'money'] : ['money'];
  const practiceTabs: Tab[] = member && member.status !== 'declined' ? ['practice', 'academy'] : [];
  const tabs: Tab[] = [...(member ? (['offers', 'leads', ...practiceTabs, ...engine, 'profile', 'business'] as Tab[]) : []), ...(data.admin ? ((member ? ['admin'] : ['academy', 'admin']) as Tab[]) : [])];
  const leadsWaiting = data.leads?.offered.length ?? 0;
  const workWaiting = (data.work?.assessments.filter((a) => !a.assessment).length ?? 0) + (data.work?.milestones.filter((m) => m.work === 'pending' || m.work === 'rework').length ?? 0);
  const plansWaiting = data.league?.plans.filter((p) => p.status === 'draft').length ?? 0;
  const count = (n: number) => (n ? ` (${n})` : '');
  const LABEL: Record<Tab, string> = { offers: 'Offers', leads: 'Leads', practice: 'Practice', academy: 'Academy', work: 'Work', scores: 'Scores', school: 'School', money: 'SIXXAB Money', profile: 'Profile', business: 'Your business', admin: 'Network admin' };
  const show: Tab = tabs.includes(tab) ? tab : member ? 'offers' : data.admin ? 'admin' : 'profile';
  const label = (t: Tab) => LABEL[t] + (t === 'offers' ? count(me?.offers.filter((o) => o.status === 'sent').length ?? 0) : t === 'leads' ? count(leadsWaiting) : t === 'work' ? count(workWaiting) : t === 'scores' ? count(plansWaiting) : '');

  return (
    <div className="app">
      <Top who={who} />
      {tabs.length > 1 && (
        <nav className="app-tabs" aria-label="CxO Network">
          {tabs.map((t) => <button key={t} type="button" className={show === t ? 'app-tab on' : 'app-tab'} aria-current={show === t ? 'page' : undefined} onClick={() => setTab(t)}>{label(t)}</button>)}
        </nav>
      )}
      <main className="app-main stack">
        {show === 'admin' && data.admin ? <CxoAdmin vocab={data.vocab} dealId={q.get('deal')} leadDealId={q.get('lead')} />
          : show === 'academy' && data.admin && !member ? <AcademyTab />
          : !data.open ? <section className="panel glass-card"><h2>The network opens soon</h2><p className="muted">The CxO Network isn't taking applications yet. Please check back shortly.</p></section>
          : !member ? <Apply vocab={data.vocab} reload={reload} first />
          : (
            <>
              <Status member={member} />
              {show === 'offers' && <Offers me={me!} reload={reload} />}
              {show === 'leads' && data.leads && <MemberLeadsPanel leads={data.leads} vocab={data.vocab} reload={reload} />}
              {show === 'practice' && <PracticeTab industries={data.vocab.industries} />}
              {show === 'academy' && <AcademyTab />}
              {show === 'profile' && <Apply vocab={data.vocab} reload={reload} member={member} />}
              {show === 'business' && <Business me={me!} reload={reload} />}
              {show === 'work' && data.work && <WorkTab work={data.work} vocab={data.vocab} reload={reload} />}
              {show === 'scores' && data.league && <ScoresTab league={data.league} vocab={data.vocab} reload={reload} />}
              {show === 'school' && data.league && <SchoolTab league={data.league} vocab={data.vocab} reload={reload} credits={data.league.money.credits} currency={member.payoutCurrency === 'INR' ? 'INR' : 'USD'} />}
              {show === 'money' && (data.league ? <MoneyTab league={data.league} me={me!} reload={reload} /> : <><Earnings me={me!} /><Credits me={me!} /></>)}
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
  const blank = { name: '', headline: '', bio: '', linkedin: '', seniority: 'specialist', skills: [] as string[], industries: [] as string[], yearsExperience: 0, hourlyRateUsd: 0, country: 'US', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || '', hoursPerWeek: 10, available: true, conflicts: '', payoutCurrency: 'USD', partnerInterest: !member && hasPartnerIntent(), door: (!member && isMemberDoor(storedDoor()) ? storedDoor() : '') as string, careerPause: !member && storedDoor() === 'returnship', skillScore: null as number | null };
  const checkScore = member ? null : storedCheckScore();
  const [addScore, setAddScore] = useState(false);
  const from = (m?: Member) => (m ? { ...blank, ...m, door: m.door ?? '', careerPause: m.careerPause ?? false, skillScore: m.skillScore ?? null, conflicts: m.conflicts.join(', ') } : blank);
  const [f, setF] = useState(from(member));
  useEffect(() => setF(from(member)), [member]); // eslint-disable-line react-hooks/exhaustive-deps
  const { busy, msg, post } = usePost('/api/network', reload);
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  const [saved, setSaved] = useState(false);
  const [resume, setResume] = useState<File | null>(null);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  function pickResume(file: File | null) {
    setFileMsg(file && file.size > RESUME_MAX ? 'Your resume must be 4 MB or smaller' : null);
    setResume(file && file.size <= RESUME_MAX ? file : null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    if (resume) {
      // The resume goes first, so the application (and the email to SIXXAB) already has it.
      setUploading(true);
      try {
        await uploadResume(resume);
        setResume(null);
      } catch (err) {
        setFileMsg(err instanceof Error ? err.message : 'Could not upload your resume.');
        return;
      } finally {
        setUploading(false);
      }
    }
    const profile = { ...f, conflicts: f.conflicts, ...(addScore && checkScore !== null ? { skillScore: checkScore } : {}) };
    if (await post('apply', { action: 'apply', profile, ...(first ? { ref: storedRef() } : {}) })) { setSaved(true); if (first) forgetCheck(); }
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
        <div className="field"><span>Resume (PDF or Word, up to 4 MB, optional)</span>
          {member?.resume && <p className="small muted">On file: {member.resume.name} <button type="button" className="btn-mini" onClick={() => void openResume()}>View</button>{resume ? ' (the new file replaces it when you save)' : ''}</p>}
          <input type="file" accept={RESUME_ACCEPT} onChange={(e) => pickResume(e.target.files?.[0] ?? null)} />
          {fileMsg && <p className="error">{fileMsg}</p>}
        </div>
        <div className="grid2">
          <label className="field"><span>The door you're joining through (<a href="/cxo/doors" target="_blank" rel="noopener">see the eight doors</a>)</span>
            <select value={f.door} onChange={(e) => set('door', e.target.value)}><option value="">Not sure yet</option>{DOORS.filter((d) => isMemberDoor(d.id)).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          </label>
          <div className="field"><span>Career break</span><label className="check"><input type="checkbox" checked={f.careerPause} onChange={(e) => set('careerPause', e.target.checked)} /> I'm coming back after a career break. A break never counts against you here.</label></div>
        </div>
        {checkScore !== null && !member && <label className="check"><input type="checkbox" checked={addScore} onChange={(e) => setAddScore(e.target.checked)} /> Add my AI Skill Check score ({checkScore} of 100) to my application</label>}
        <label className="field"><span>About you: the outcomes you've delivered</span><textarea rows={4} value={f.bio} onChange={(e) => set('bio', e.target.value)} maxLength={1500} /></label>
        <label className="field"><span>Companies you can't work with (conflicts), separated by commas</span><input value={f.conflicts} onChange={(e) => set('conflicts', e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={f.available} onChange={(e) => set('available', e.target.checked)} /> I'm available for new projects</label>
        <label className="check"><input type="checkbox" checked={f.partnerInterest} onChange={(e) => set('partnerInterest', e.target.checked)} /> I'd like to be a partner: bring clients, lead a pod, and later run my own business on sixxab.ai (<a href="/cxo/partners" target="_blank" rel="noopener">partner program</a>)</label>
        {msg && <p className="error">{msg}</p>}
        {saved && <p className="notice">{first ? 'Application sent. A person at SIXXAB will review it.' : 'Profile saved.'}</p>}
        <div className="row-end"><button className="btn-primary" disabled={busy === 'apply' || uploading}>{uploading ? 'Uploading your resume…' : busy === 'apply' ? 'Saving…' : first ? 'Send my application' : 'Save profile'}</button></div>
      </form>
    </section>
  );
}

/** Partner businesses: a certified member who has delivered a project can ask to run their own business on sixxab.ai. */
function Business({ me, reload }: { me: MemberView; reload: () => void }) {
  const v = me.venture;
  const { busy, msg, post } = usePost('/api/network', reload);
  const [form, setForm] = useState({ businessName: '', summary: '', acceptTerms: false });
  const [openMsg, setOpenMsg] = useState<string | null>(null);
  const cur = v.current;
  const canAsk = v.eligibility.eligible && (!cur || cur.status === 'declined');

  async function open() {
    setOpenMsg(null);
    try {
      const r = await api<{ open_url?: string }>('/api/network', { method: 'POST', body: JSON.stringify({ action: 'venture_open' }) });
      location.assign(r.open_url || '/app');
    } catch (e) {
      setOpenMsg(e instanceof Error ? e.message : 'Could not open your business.');
    }
  }

  return (
    <>
      <section className="panel glass-card">
        <p className="eyebrow">Partner business</p>
        <h2>{cur?.status === 'approved' ? cur.businessName : 'Start your own business on sixxab.ai'}</h2>
        {cur?.status === 'approved' ? (
          <>
            <p className="muted small">Approved{cur.decidedAt ? ` on ${cur.decidedAt.slice(0, 10)}` : ''}. Your business runs in your own sixxab.ai workspace, with the same AI agents and the same rule: a person approves anything that spends money or speaks for you.</p>
            <p className="muted small">Raising money for it? Open your business and use its Fundraising tab: the checked fund list and every step from readiness to close. <a href="https://sixxab.ai/fundraising#partners" target="_blank" rel="noopener">How SIXXAB supports a partner raise</a></p>
            {openMsg && <p className="error">{openMsg}</p>}
            <div className="row-end"><button type="button" className="btn-primary" onClick={() => void open()}>{cur.orgId ? 'Open your business' : 'Start your business on sixxab.ai'}</button></div>
          </>
        ) : cur?.status === 'requested' ? (
          <p className="notice">Your request for {cur.businessName} is with SIXXAB. A person reviews every partner business.</p>
        ) : cur?.status === 'paused' ? (
          <p className="notice">The link to {cur.businessName} is paused{cur.note ? `: ${cur.note}` : ''}. Contact SIXXAB to talk it through.</p>
        ) : (
          <>
            <p className="muted small">Partners can run their own business on sixxab.ai once these are done.{cur?.status === 'declined' ? ` Your last request wasn't approved${cur.note ? `: ${cur.note}` : ''}. You can ask again.` : ''}</p>
            <ul className="cxo-steps-check">
              {v.eligibility.steps.map((st) => <li key={st.key}><span className={`tick${st.done ? ' on' : ''}`} aria-hidden="true">{st.done ? '✓' : ''}</span><span>{st.label}{st.done ? '' : ' (not yet)'}</span></li>)}
            </ul>
          </>
        )}
      </section>

      <section className="panel glass-card">
        <h2>Partner terms</h2>
        <ol className="small">{v.terms.map((t) => <li key={t} style={{ marginBottom: 8 }}>{t}</li>)}</ol>
        <p className="fine">Pilot terms, version {v.termsVersion}, in plain words. The signed partner agreement governs.</p>
        {canAsk && (
          <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('venture', { action: 'venture_request', ...form })) setForm({ businessName: '', summary: '', acceptTerms: false }); }}>
            <label className="field"><span>Your business name</span><input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} required maxLength={80} /></label>
            <label className="field"><span>What it will do, and for whom</span><textarea rows={3} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} maxLength={600} /></label>
            <label className="check"><input type="checkbox" checked={form.acceptTerms} onChange={(e) => setForm({ ...form, acceptTerms: e.target.checked })} required /> I accept the partner terms above, including that clients I meet through SIXXAB stay SIXXAB's for {v.nonSolicitMonths} months after my last engagement with them</label>
            {msg && <p className="error">{msg}</p>}
            <div className="row-end"><button className="btn-primary" disabled={busy === 'venture' || !form.acceptTerms}>{busy === 'venture' ? 'Sending…' : 'Ask to start my business'}</button></div>
          </form>
        )}
      </section>

      {v.protectedClients.length > 0 && (
        <section className="panel glass-card">
          <h2>Clients that stay with SIXXAB</h2>
          <p className="muted small">You met these clients through SIXXAB. If they want more work, it comes through SIXXAB and you still earn your share.</p>
          <ul className="plain">{v.protectedClients.map((c) => <li key={c.requestId} className="row-between"><span>{c.client}</span><span className="small muted">until {c.until.slice(0, 10)}</span></li>)}</ul>
        </section>
      )}
    </>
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
