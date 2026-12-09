// SIXXAB Fractional CxO Practice and Academy, a CxO's side and the Head of Coaching's side.
// Practice: the CxO's plan, goal math (a goal, never a promise), practice clients, a client they bring (into the CRM as
// their referral), and their personal CxO agent, which only drafts. Academy: six phases, 25 core modules over soft, hard,
// tech and AI skills, a track for every seat, lessons with steps and video, quizzes, assignments a person reviews, and an
// AI coach that never grades. Admin: needs from CRM deals and consulting leads, ranked CxOs (a person presses Offer),
// the coaching queue, badges, progress, lesson videos and settings.
import React, { useState } from 'react';
import { api } from '../lib/auth';
import { Spinner } from './ui';
import { useLoad } from './useLoad';
import { money, usePost } from './AgentRun';
import { day, nice } from './cxoShared';
import type { MemberPractice, AdminPractice, FractionalRole, EngagementModel, PracticeDraft } from '../../core/practice';
import type { MemberAcademy, AdminAcademy } from '../../core/academy';
import type { CourseOverview } from '../../core/role-courses';
import type { LearnerTracker } from '../../core/academy';
import { AssignmentStarter, LessonLab, ModuleAgents, MyTracker, ProfilePanel, ScenarioQuiz, TrackerSummary, TrackerTable, type AgentCards, type LabPayload } from './AcademyLab';

interface PracticeVocab {
  roles: FractionalRole[]; models: EngagementModel[]; levels: Record<string, string>;
  goal: { minClients: number; maxClients: number; minMonthlyUsd: number; maxMonthlyUsd: number };
  takeRates: Record<string, number>; maxClients: number; maxBadges: number;
  academy: { tracks: { id: string; label: string }[]; quizPass: number; courses?: CourseOverview[]; statusLabel?: Record<string, string>; agents?: AgentCards };
  phases?: { id: string; n: number; label: string; goal: string }[];
  draftKinds: { id: string; label: string }[];
}

interface PracticePayload {
  open: boolean; admin: boolean; vocab: PracticeVocab; aiReady: boolean;
  member: { id: string; name: string; status: string; certification: string } | null;
  practice: MemberPractice | null; academy: MemberAcademy | null; aiUsedToday?: number; aiDailyCap?: number;
  lab?: LabPayload | null; tracker?: LearnerTracker | null;
}

interface AdminPayload {
  vocab: PracticeVocab; aiReady: boolean; practice: AdminPractice; academy: AdminAcademy;
  crmQueue: { dealId: string; client: string; stage: string; valueUsd: number; industry: string; region: string; brief: string }[];
  leads: { leadId: string; dealId: string | null; client: string; budgetUsd: number; industry: string; region: string; brief: string; status: string }[];
  members: { id: string; name: string; certification: string; badges: string[] }[];
}

type Turn = { role: 'user' | 'assistant'; text: string };
const roleTitle = (v: PracticeVocab, id: string) => v.roles.find((r) => r.id === id)?.title ?? nice(id);
const pctOf = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);

function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const p = pctOf(value, max);
  return (
    <div aria-label={label} title={`${p}%`} style={{ height: 8, borderRadius: 4, background: 'rgba(127,127,127,.2)', overflow: 'hidden' }}>
      <div style={{ width: `${p}%`, height: '100%', background: 'var(--accent, #c9a227)' }} />
    </div>
  );
}

function Picks({ all, value, onChange, max }: { all: { id: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; max?: number }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {all.map((o) => {
        const on = value.includes(o.id);
        const full = !on && max !== undefined && value.length >= max;
        return <button key={o.id} type="button" disabled={full} className={on ? 'pill pill-done' : 'pill'} style={{ border: 0, cursor: full ? 'default' : 'pointer', minHeight: 32, opacity: full ? 0.5 : 1 }} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}>{o.label}</button>;
      })}
    </div>
  );
}

/** A small chat with the personal agent or the coach. Answers are drafts for the CxO; nothing is sent anywhere. */
function Chat({ send, placeholder, disabled }: { send: (turns: Turn[]) => Promise<string>; placeholder: string; disabled?: string | null }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    const q = ask.trim();
    if (!q || busy) return;
    const next: Turn[] = [...turns, { role: 'user', text: q }];
    setTurns(next); setAsk(''); setBusy(true); setErr(null);
    try {
      const answer = await send(next.slice(-11));
      setTurns([...next, { role: 'assistant', text: answer }]);
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Could not get an answer.');
      setTurns(turns);
      setAsk(q);
    } finally { setBusy(false); }
  }
  if (disabled) return <p className="muted small">{disabled}</p>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      {turns.length > 0 && (
        <div style={{ maxHeight: 360, overflowY: 'auto', display: 'grid', gap: 8 }}>
          {turns.map((t, i) => (
            <div key={i} className={t.role === 'user' ? 'small' : 'small notice'} style={{ whiteSpace: 'pre-wrap', justifySelf: t.role === 'user' ? 'end' : 'stretch', maxWidth: t.role === 'user' ? '80%' : '100%' }}>
              {t.role === 'user' ? <strong>You: </strong> : null}{t.text}
            </div>
          ))}
        </div>
      )}
      {err && <p className="error">{err}</p>}
      <form className="row-end" style={{ gap: 6 }} onSubmit={go}>
        <input aria-label="Your question" placeholder={placeholder} value={ask} onChange={(e) => setAsk(e.target.value)} maxLength={2000} style={{ flex: 1 }} />
        <button type="submit" className="btn-mini" disabled={busy || !ask.trim()}>{busy ? 'Thinking…' : 'Ask'}</button>
        {turns.length > 0 && <button type="button" className="btn-ghost" onClick={() => setTurns([])}>Clear</button>}
      </form>
    </div>
  );
}

// ---------- Member: Practice ----------

export function PracticeTab({ industries }: { industries: string[] }) {
  const { data, error, reload } = useLoad<PracticePayload>('/api/practice');
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner label="Opening your practice…" />;
  if (!data.open || !data.member || !data.practice) return <section className="panel glass-card"><h2>Your fractional practice</h2><p className="muted">Apply to the CxO Network first; your practice opens once SIXXAB has your profile.</p></section>;
  return <Practice data={data} p={data.practice} industries={industries} reload={reload} />;
}

function Practice({ data, p, industries, reload }: { data: PracticePayload; p: MemberPractice; industries: string[]; reload: () => void }) {
  const v = data.vocab;
  const { busy, msg, post } = usePost('/api/practice', reload);
  const g = p.goal;
  const aiOff = !data.aiReady ? 'The personal agent switches on once SIXXAB connects the AI service.' : (data.aiUsedToday ?? 0) >= (data.aiDailyCap ?? 30) ? `You've used today's ${data.aiDailyCap} AI answers. They reset tomorrow.` : null;
  return (
    <>
      {msg && <p className="error">{msg}</p>}
      <section className="panel glass-card">
        <p className="eyebrow">Your fractional practice · {p.level}</p>
        <h2>{g.onTrack ? 'You are at your monthly goal' : `${money(g.gapUsd)} a month to your goal`}</h2>
        <div className="grid3">
          <div><p className="small muted">Clients</p><p><strong>{g.clients}</strong> of {g.targetClients} planned (up to {v.maxClients})</p></div>
          <div><p className="small muted">Your take-home a month</p><p><strong>{money(g.takeHomeUsd)}</strong> of {money(g.targetMonthlyUsd)}</p></div>
          <div><p className="small muted">Clients still needed</p><p><strong>{g.moreClientsNeeded}</strong> at your planned fee</p></div>
        </div>
        <Bar value={g.takeHomeUsd} max={g.targetMonthlyUsd} label="Progress to your monthly goal" />
        <p className="fine">Take-home is your fee after SIXXAB's share: {Math.round(v.takeRates.sixxab * 100)}% when SIXXAB brings the client, {Math.round(v.takeRates.partner * 100)}% from a partner, {Math.round(v.takeRates.member * 100)}% when you bring them. The {money(v.goal.minMonthlyUsd)} to {money(v.goal.maxMonthlyUsd)} range with {v.goal.minClients} to {v.goal.maxClients} clients is a goal to plan toward, not a promise of income.</p>
        {p.badges.length > 0 && <p className="small">Role badges: {p.badges.map((b) => roleTitle(v, b)).join(', ')}</p>}
      </section>

      <PlanForm v={v} p={p} industries={industries} busy={busy} post={post} />
      <Clients v={v} p={p} aiOff={aiOff} reload={reload} post={post} busy={busy} />
      <BringClient v={v} p={p} industries={industries} busy={busy} post={post} />
    </>
  );
}

type Post = (key: string, body: Record<string, unknown>) => Promise<boolean>;

function PlanForm({ v, p, busy, post }: { v: PracticeVocab; p: MemberPractice; industries: string[]; busy: string | null; post: Post }) {
  const pr = p.profile;
  const [f, setF] = useState({
    primaryRole: pr?.primaryRole ?? 'cto', secondaryRoles: pr?.secondaryRoles ?? [], models: pr?.models ?? ['fractional'], niche: pr?.niche ?? '', idealClient: pr?.idealClient ?? '',
    targetClients: pr?.targetClients ?? 3, targetMonthlyUsd: pr?.targetMonthlyUsd ?? 10_000, plannedFeeUsd: pr?.plannedFeeUsd ?? 5_000,
  });
  const set = (k: string, val: unknown) => setF({ ...f, [k]: val });
  const role = v.roles.find((r) => r.id === f.primaryRole);
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Step 1</p>
      <h2>Your practice plan</h2>
      <p className="muted small">Pick the seat you lead, the ways you work and your niche. Your personal agent and SIXXAB's matching both read this plan.</p>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void post('plan', { action: 'profile_save', profile: f }); }}>
        <div className="grid2">
          <label className="field"><span>The seat you lead</span>
            <select value={f.primaryRole} onChange={(e) => set('primaryRole', e.target.value)}>{v.roles.map((r) => <option key={r.id} value={r.id}>{r.title} ({r.label})</option>)}</select>
          </label>
          <label className="field"><span>Your niche</span><input value={f.niche} onChange={(e) => set('niche', e.target.value)} maxLength={120} placeholder="AI automation for healthcare clinics" /></label>
        </div>
        {role && <p className="small muted">{role.focus}. Typical work: {role.deliverables.slice(0, 3).join(', ')}.</p>}
        <div className="field"><span>Other seats you can cover (up to 2)</span><Picks all={v.roles.filter((r) => r.id !== f.primaryRole).map((r) => ({ id: r.id, label: r.label }))} value={f.secondaryRoles} onChange={(x) => set('secondaryRoles', x)} max={2} /></div>
        <div className="field"><span>How you work</span><Picks all={v.models.map((m) => ({ id: m.id, label: `${m.label} · ${m.time}` }))} value={f.models} onChange={(x) => set('models', x)} /></div>
        <label className="field"><span>Your ideal client</span><textarea rows={2} value={f.idealClient} onChange={(e) => set('idealClient', e.target.value)} maxLength={400} placeholder="Owner-led firms with 20 to 200 staff, growing but without a full-time executive in this seat" /></label>
        <div className="grid3">
          <label className="field"><span>Clients you want (3 to 5)</span><input type="number" min={1} max={v.maxClients} value={f.targetClients} onChange={(e) => set('targetClients', Number(e.target.value))} /></label>
          <label className="field"><span>Monthly take-home goal (USD)</span><input type="number" min={1000} max={50000} step={500} value={f.targetMonthlyUsd} onChange={(e) => set('targetMonthlyUsd', Number(e.target.value))} /></label>
          <label className="field"><span>Your usual monthly fee (USD)</span><input type="number" min={500} max={50000} step={250} value={f.plannedFeeUsd} onChange={(e) => set('plannedFeeUsd', Number(e.target.value))} /></label>
        </div>
        <p className="fine">SIXXAB's guide ranges: {v.models.map((m) => `${m.label} ${money(m.minUsd)} to ${money(m.maxUsd)}`).join(' · ')} a month. You agree the final fee with each client.</p>
        <div className="row-end"><button type="submit" className="btn-mini" disabled={!!busy}>{busy === 'plan' ? 'Saving…' : 'Save plan'}</button></div>
      </form>
    </section>
  );
}

function Clients({ v, p, aiOff, post, busy, reload }: { v: PracticeVocab; p: MemberPractice; aiOff: string | null; post: Post; busy: string | null; reload: () => void }) {
  const keys = [{ key: 'practice', title: 'My practice (pipeline, pricing, positioning)' }, ...p.clients.map((c) => ({ key: c.needId, title: `${c.client} · ${roleTitle(v, c.role)}` }))];
  const [key, setKey] = useState('practice');
  const [notes, setNotes] = useState<Record<string, string>>(p.notes);
  const [drafting, setDrafting] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const drafts = p.drafts.filter((d) => d.clientKey === key);
  async function draft(kind: string) {
    setDrafting(kind); setErr(null);
    try {
      const r = await api<{ draft: PracticeDraft }>('/api/practice', { method: 'POST', body: JSON.stringify({ action: 'agent_draft', clientKey: key, kind }) });
      setOpen(r.draft.id);
      reload();
    } catch (x) { setErr(x instanceof Error ? x.message : 'Could not draft that.'); } finally { setDrafting(null); }
  }
  return (
    <>
      <section className="panel glass-card">
        <p className="eyebrow">Step 2</p>
        <h2>Your clients</h2>
        {p.clients.length ? (
          <div className="table-wrap"><table><thead><tr><th>Client</th><th>Seat</th><th>Model</th><th>Fee a month</th><th>Your take-home</th><th>Since</th></tr></thead><tbody>
            {p.clients.map((c) => <tr key={c.needId}><td>{c.client}</td><td>{roleTitle(v, c.role)}</td><td>{nice(c.model)}</td><td>{money(c.monthlyFeeUsd)}</td><td>{money(c.takeHomeUsd)}</td><td>{day(c.since)}</td></tr>)}
          </tbody></table></div>
        ) : <p className="muted small">When SIXXAB matches you to a client, the offer shows under Offers. Accept it and the client shows here. You can also bring your own client below.</p>}
      </section>

      <section className="panel glass-card">
        <p className="eyebrow">Your personal {roleTitle(v, p.profile?.primaryRole ?? 'cto')} agent</p>
        <h2>Strategy and roadmap, drafted with you</h2>
        <p className="muted small">The agent works from your plan and the notes you keep for each client. It drafts; you check every fact and decide what goes to the client. It never sends anything and never invents numbers: it writes [NUMBER] or [CHECK] where a fact is missing. Don't paste passwords, card or bank numbers, or anything a client asked you to keep private.</p>
        <label className="field"><span>Working on</span>
          <select value={key} onChange={(e) => setKey(e.target.value)}>{keys.map((k) => <option key={k.key} value={k.key}>{k.title}</option>)}</select>
        </label>
        <label className="field"><span>Your notes for the agent</span>
          <textarea rows={5} maxLength={6000} value={notes[key] ?? ''} onChange={(e) => setNotes({ ...notes, [key]: e.target.value })} placeholder="What the client does, their goals, what you learned in discovery, current numbers you've confirmed" />
        </label>
        <div className="row-end"><button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`note-${key}`, { action: 'client_note', clientKey: key, notes: notes[key] ?? '' })}>{busy === `note-${key}` ? 'Saving…' : 'Save notes'}</button></div>
        <p className="small"><strong>Draft</strong></p>
        {aiOff ? <p className="muted small">{aiOff}</p> : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {v.draftKinds.map((k) => <button key={k.id} type="button" className="btn-mini" disabled={!!drafting} onClick={() => void draft(k.id)}>{drafting === k.id ? 'Drafting…' : k.label}</button>)}
          </div>
        )}
        {err && <p className="error">{err}</p>}
        {drafts.length > 0 && (
          <ul className="sequence">{drafts.map((d) => (
            <li key={d.id}>
              <div className="row-between"><strong>{d.title}</strong><span className="small muted">{day(d.at)}</span></div>
              {open === d.id ? (
                <>
                  <pre className="small" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{d.text}</pre>
                  <div className="row-end" style={{ gap: 6 }}>
                    <button type="button" className="btn-ghost" onClick={() => void navigator.clipboard?.writeText(d.text)}>Copy</button>
                    <button type="button" className="btn-ghost" onClick={() => setOpen(null)}>Hide</button>
                  </div>
                </>
              ) : <div className="row-end"><button type="button" className="btn-ghost" onClick={() => setOpen(d.id)}>Open</button></div>}
            </li>
          ))}</ul>
        )}
        <p className="small"><strong>Ask your agent</strong></p>
        <Chat disabled={aiOff} placeholder="What should my first 30 days focus on?"
          send={async (turns) => (await api<{ answer: string }>('/api/practice', { method: 'POST', body: JSON.stringify({ action: 'agent_chat', clientKey: key, turns }) })).answer} />
      </section>
    </>
  );
}

function BringClient({ v, p, industries, busy, post }: { v: PracticeVocab; p: MemberPractice; industries: string[]; busy: string | null; post: Post }) {
  const blank = { client: '', role: p.profile?.primaryRole ?? 'cto', model: 'fractional', monthlyFeeUsd: 5000, months: 6, industry: '', region: 'US', brief: '' };
  const [f, setF] = useState(blank);
  const set = (k: string, val: unknown) => setF({ ...f, [k]: val });
  return (
    <section className="panel glass-card">
      <p className="eyebrow">Step 3</p>
      <h2>Bring your own client</h2>
      <p className="muted small">A client you bring goes into SIXXAB's CRM as your referral, and SIXXAB keeps {Math.round(v.takeRates.member * 100)}% instead of {Math.round(v.takeRates.sixxab * 100)}%. A company already in SIXXAB's CRM stays SIXXAB-sourced, and the network's non-solicit rule applies. A person at SIXXAB sets up the engagement with you.</p>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('bring', { action: 'client_bring', need: f })) setF(blank); }}>
        <div className="grid2">
          <label className="field"><span>Company</span><input value={f.client} onChange={(e) => set('client', e.target.value)} required maxLength={120} /></label>
          <label className="field"><span>Seat</span><select value={f.role} onChange={(e) => set('role', e.target.value)}>{v.roles.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
          <label className="field"><span>Model</span><select value={f.model} onChange={(e) => set('model', e.target.value)}>{v.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
          <label className="field"><span>Monthly fee agreed or proposed (USD)</span><input type="number" min={500} max={100000} step={250} value={f.monthlyFeeUsd} onChange={(e) => set('monthlyFeeUsd', Number(e.target.value))} /></label>
          <label className="field"><span>Months</span><input type="number" min={1} max={24} value={f.months} onChange={(e) => set('months', Number(e.target.value))} /></label>
          <label className="field"><span>Industry</span><select value={f.industry} onChange={(e) => set('industry', e.target.value)}><option value="">Pick one</option>{industries.map((i) => <option key={i} value={i}>{nice(i)}</option>)}</select></label>
          <label className="field"><span>Region</span><select value={f.region} onChange={(e) => set('region', e.target.value)}><option value="US">United States</option><option value="IN">India</option></select></label>
        </div>
        <label className="field"><span>What they need</span><textarea rows={2} maxLength={2000} value={f.brief} onChange={(e) => set('brief', e.target.value)} /></label>
        <div className="row-end"><button type="submit" className="btn-mini" disabled={!!busy}>{busy === 'bring' ? 'Adding…' : 'Add client'}</button></div>
      </form>
      {p.brought.length > 0 && <ul className="plain small">{p.brought.map((n) => <li key={n.id}>{n.client} · {roleTitle(v, n.role)} · {money(n.monthlyFeeUsd)} a month · {nice(n.status)}</li>)}</ul>}
    </section>
  );
}

// ---------- Member: Academy ----------

export function AcademyTab() {
  const { data, error, reload } = useLoad<PracticePayload>('/api/practice');
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner label="Opening the Academy…" />;
  if (!data.open || !data.academy) return <section className="panel glass-card"><h2>Fractional CxO Academy</h2><p className="muted">Apply to the CxO Network to start the Academy.</p></section>;
  return <Academy data={data} a={data.academy} reload={reload} />;
}

type AModule = MemberAcademy['modules'][number];

function Academy({ data, a, reload }: { data: PracticePayload; a: MemberAcademy; reload: () => void }) {
  const v = data.vocab;
  const [view, setView] = useState<string>(a.phase);
  const [role, setRole] = useState<string>(data.practice?.profile?.primaryRole ?? v.roles[0].id);
  const [open, setOpen] = useState<string | null>(null);
  const head = data.practice?.headOfCoaching ?? 'the Head of Coaching';
  const coachOff = !data.aiReady ? 'The AI coach switches on once SIXXAB connects the AI service.' : (data.aiUsedToday ?? 0) >= (data.aiDailyCap ?? 30) ? `You've used today's ${data.aiDailyCap} AI answers. They reset tomorrow.` : null;
  const mods = view === 'role' ? a.modules.filter((m) => m.track === 'role' && m.role === role) : a.modules.filter((m) => m.track !== 'role' && m.phase === view);
  const labels = v.academy.statusLabel ?? {};
  const full = new Set((v.academy.courses ?? []).map((c) => c.role));
  return (
    <>
      <section className="panel glass-card">
        <p className="eyebrow">Fractional CxO Academy · Head of Coaching: {head}</p>
        <h2>Phase {a.phases.find((p) => p.id === a.phase)?.n}: {a.phaseLabel}</h2>
        <p className="small">{a.done} of {a.total} core modules done.</p>
        <Bar value={a.done} max={a.total} label="Core modules done" />
        {a.readyFor && <p className="notice">You've finished the modules for {v.levels[a.readyFor]}. {head} reviews your work and decides the certification.</p>}
        {a.preview && <p className="notice">Head of Coaching: every module is open, so you can take any course in any order. Your lessons, exercises, quizzes and assignments are tracked like a member's, and your assignments come to your own review queue.</p>}
        <p className="fine">Each module: three short lessons (video or written steps), each with an exercise you do on your own profile, a quiz to pass ({Math.round(v.academy.quizPass * 100)}%), a scenario quiz on your profile, the sixxab.ai agents for that part of the job, and an assignment {head} reviews. The next module opens when you pass the quiz.</p>
      </section>

      {data.lab && <ProfilePanel lab={data.lab} roles={v.roles} reload={reload} head={head} />}
      {data.tracker && <MyTracker t={data.tracker} labels={labels} roleTitle={(id) => roleTitle(v, id)} />}

      <nav className="app-tabs" aria-label="Academy phases" style={{ padding: 0 }}>
        {a.phases.map((p) => <button key={p.id} type="button" className={view === p.id ? 'app-tab on' : 'app-tab'} onClick={() => setView(p.id)}>{p.n}. {p.label} ({p.done}/{p.total})</button>)}
        <button type="button" className={view === 'role' ? 'app-tab on' : 'app-tab'} onClick={() => setView('role')}>Role tracks</button>
      </nav>

      {view === 'role' ? (
        <section className="panel glass-card">
          <p className="small"><strong>{v.roles.filter((r) => full.has(r.id)).length} of {v.roles.length} seats have a full course</strong>: 8 responsibilities, 11 modules over the six phases, 33 lessons with exercises, a quiz per module and a capstone exam. Pick any seat below.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{v.roles.map((r) => { const t = a.roleTracks.find((x) => x.role === r.id); return <button key={r.id} type="button" className={role === r.id ? 'pill pill-done' : 'pill'} style={{ border: 0, cursor: 'pointer', minHeight: 32 }} aria-pressed={role === r.id} onClick={() => setRole(r.id)}>{r.label} {t?.done ?? 0}/{t?.total ?? 11}{full.has(r.id) ? ' ✓' : ''}</button>; })}</div>
          <label className="field"><span>Seat</span>
            <select value={role} onChange={(e) => setRole(e.target.value)}>{v.roles.map((r) => { const t = a.roleTracks.find((x) => x.role === r.id); const full = (v.academy.courses ?? []).some((c) => c.role === r.id); return <option key={r.id} value={r.id}>{r.title}{full ? ' · full course' : ''} ({t?.done ?? 0}/{t?.total ?? 3})</option>; })}</select>
          </label>
          <CourseMap v={v} a={a} role={role} mods={mods} head={head} />
        </section>
      ) : (
        <p className="small muted">{a.phases.find((p) => p.id === view)?.goal}{a.phases.find((p) => p.id === view)?.gate ? ` · ends with ${v.levels[a.phases.find((p) => p.id === view)!.gate as string]}` : ''}</p>
      )}

      {mods.map((m) => <ModuleCard key={m.id} m={m} v={v} head={head} open={open === m.id} toggle={() => setOpen(open === m.id ? null : m.id)} reload={reload} coachOff={coachOff} preview={!!a.preview} lab={data.lab ?? null} />)}
    </>
  );
}

const shortTitle = (t: string) => t.replace(/^[^:]+:\s*/, '');

/** The course map above a role track: outcomes, each seat responsibility and where it is taught, and the six phases. */
function CourseMap({ v, a, role, mods, head }: { v: PracticeVocab; a: MemberAcademy; role: string; mods: AModule[]; head: string }) {
  const c = (v.academy.courses ?? []).find((x) => x.role === role);
  const t = a.roleTracks.find((x) => x.role === role);
  const num = (id: string) => mods.findIndex((m) => m.id === id) + 1;
  if (!c) return <p className="small muted">A short track of three modules for this seat; the full course is being written. Role tracks open after phases 1 and 2. A role badge is granted by {head} once the track is done and your work shows it.</p>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <h3 style={{ margin: 0 }}>{c.title}</h3>
      <p className="small">{c.summary}</p>
      <p className="small muted">For: {c.forWho} {c.modules} modules, {c.lessons} lessons, about {Math.round(c.minutes / 60)} hours of lessons plus assignments. Opens after phases 1 and 2, then module by module.</p>
      <Bar value={t?.done ?? 0} max={t?.total ?? c.modules} label="Course modules done" />
      <details className="small"><summary>What you will be able to do</summary><ol>{c.outcomes.map((o, i) => <li key={i}>{o}</li>)}</ol></details>
      <details className="small"><summary>How the course maps to the seat's responsibilities</summary>
        <div className="table-wrap"><table><thead><tr><th>Responsibility</th><th>What it covers</th><th>Modules</th></tr></thead>
          <tbody>{c.responsibilities.map((r) => <tr key={r.id}><td>{r.area}</td><td>{r.what}</td><td>{r.modules.map(num).filter((n) => n > 0).join(', ')}</td></tr>)}</tbody>
        </table></div>
      </details>
      <details className="small"><summary>How the course follows the six phases</summary>
        <ul className="plain">{c.phases.map((p) => { const ph = v.phases?.find((x) => x.id === p.phase); return <li key={p.phase}><strong>{ph ? `${ph.n}. ${ph.label}` : nice(p.phase)}</strong>: {p.modules.map((id) => `${num(id)}. ${shortTitle(mods.find((m) => m.id === id)?.title ?? id)}`).join('; ')}</li>; })}</ul>
      </details>
      <p className="fine">{c.badge.replace('the Head of Coaching', head)}</p>
    </div>
  );
}

function ModuleCard({ m, v, head, open, toggle, reload, coachOff, preview = false, lab }: { m: AModule; v: PracticeVocab; head: string; open: boolean; toggle: () => void; reload: () => void; coachOff: string | null; preview?: boolean; lab: LabPayload | null }) {
  const { busy, msg, post } = usePost('/api/practice', reload);
  const [answers, setAnswers] = useState<number[]>(m.quiz.map(() => -1));
  const [result, setResult] = useState<{ score: number; passed: boolean; correct: boolean[] } | null>(null);
  const [quizErr, setQuizErr] = useState<string | null>(null);
  const [text, setText] = useState(m.progress.assignmentText);
  const allLessons = m.lessons.every((l) => m.progress.lessonsDone.includes(l.id));
  const topVideo = m.lessons[0] ? m.videos[m.lessons[0].id] : undefined;
  const track = v.academy.tracks.find((t) => t.id === m.track)?.label ?? m.track;
  const status = m.done ? 'Done' : !m.unlocked ? 'Locked' : m.progress.quizPassed ? (m.progress.assignment === 'submitted' ? 'Waiting for review' : m.progress.assignment === 'returned' ? 'Assignment returned' : 'Assignment next') : `${m.progress.lessonsDone.length}/3 lessons`;
  async function quiz() {
    setQuizErr(null);
    try {
      const r = await api<{ quiz: { score: number; passed: boolean; correct: boolean[] } }>('/api/practice', { method: 'POST', body: JSON.stringify({ action: 'quiz', moduleId: m.id, answers }) });
      setResult(r.quiz);
      reload();
    } catch (x) { setQuizErr(x instanceof Error ? x.message : 'Could not score the quiz.'); }
  }
  return (
    <section className="panel glass-card" style={{ opacity: m.unlocked ? 1 : 0.6 }}>
      <div className="row-between">
        <div><p className="eyebrow">{m.responsibilities ? `Role course · ${(() => { const ph = v.phases?.find((x) => x.id === m.phase); return ph ? `Phase ${ph.n}: ${ph.label}` : nice(m.phase); })()}${m.capstone ? ' · Capstone and final exam' : ''}` : `${track} · Module ${m.n}`}</p><h3 style={{ margin: 0 }}>{m.title}</h3></div>
        <span className={`pill ${m.done ? 'pill-done' : m.progress.assignment === 'submitted' ? 'pill-awaiting_approval' : ''}`}>{status}</span>
      </div>
      <p className="small muted">{m.outcome}</p>
      {!m.unlocked ? <p className="small muted">{m.track === 'role' ? 'Opens after the phase 1 and 2 quizzes.' : 'Opens when you pass the quiz of the module before it.'}</p> : (
        <div className="row-end"><button type="button" className="btn-mini" onClick={toggle}>{open ? 'Close' : m.progress.lessonsDone.length ? 'Continue' : 'Start'}</button></div>
      )}
      {open && m.unlocked && (
        <div className="stack">
          {msg && <p className="error">{msg}</p>}
          {topVideo && (
            <video controls preload="metadata" playsInline src={topVideo} style={{ width: '100%', borderRadius: 12, background: '#000' }}>
              <a href={topVideo} target="_blank" rel="noopener noreferrer">Watch the module video</a>
            </video>
          )}
          {m.lessons.map((l, i) => {
            const done = m.progress.lessonsDone.includes(l.id);
            const video = i === 0 && topVideo ? '' : m.videos[l.id];
            const shownAbove = i === 0 && Boolean(topVideo);
            return (
              <div key={l.id} className="stack" style={{ gap: 6, borderTop: '1px solid rgba(127,127,127,.2)', paddingTop: 10 }}>
                <div className="row-between"><strong>Lesson {i + 1}: {l.title}</strong><span className="small muted">{l.minutes} min{done ? ' · done' : ''}</span></div>
                {shownAbove ? <p className="small muted">Watch the module video above first.</p> : video ? <p className="small"><a href={video} target="_blank" rel="noopener noreferrer">Watch the lesson video</a></p>
                  : <details className="small"><summary>Video coming soon: see the outline</summary><ol>{(m.outlines[l.id] ?? []).map((s, j) => <li key={j}>{s}</li>)}</ol></details>}
                {l.ideas?.length ? <><p className="small" style={{ margin: 0 }}><strong>Key ideas</strong></p><ul className="small">{l.ideas.map((s, j) => <li key={j}>{s}</li>)}</ul><p className="small" style={{ margin: 0 }}><strong>Steps</strong></p></> : null}
                <ol className="small">{l.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>
                <p className="small"><strong>Exercise:</strong> {l.exercise}</p>
                {lab && <LessonLab moduleId={m.id} lessonId={l.id} exercise={l.exercise} saved={lab.answers[l.id] ?? ''} aiOff={coachOff} />}
                {!done && <div className="row-end"><button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`l-${l.id}`, { action: 'lesson_done', lessonId: l.id })}>{busy === `l-${l.id}` ? 'Saving…' : 'Mark lesson done'}</button></div>}
              </div>
            );
          })}

          <div className="stack" style={{ gap: 6, borderTop: '1px solid rgba(127,127,127,.2)', paddingTop: 10 }}>
            <strong>Quiz{m.progress.quizScore !== null ? ` · best so far ${Math.round(m.progress.quizScore * 100)}%` : ''}</strong>
            {!allLessons ? <p className="small muted">Finish the three lessons to take the quiz.</p> : (
              <>
                {m.quiz.map((q, qi) => (
                  <fieldset key={qi} className="small" style={{ border: 0, padding: 0 }}>
                    <legend>{qi + 1}. {q.q}{result ? (result.correct[qi] ? ' ✓' : ' ✗') : ''}</legend>
                    {q.options.map((o, oi) => (
                      <label key={oi} style={{ display: 'block' }}>
                        <input type="radio" name={`${m.id}-${qi}`} checked={answers[qi] === oi} onChange={() => { const n = answers.slice(); n[qi] = oi; setAnswers(n); setResult(null); }} /> {o}
                      </label>
                    ))}
                  </fieldset>
                ))}
                {quizErr && <p className="error">{quizErr}</p>}
                {result && <p className={result.passed ? 'notice' : 'small'}>{result.passed ? `Passed with ${Math.round(result.score * 100)}%.` : `${Math.round(result.score * 100)}%. Read the lessons again and retake it.`}</p>}
                <div className="row-end"><button type="button" className="btn-mini" disabled={answers.some((x) => x < 0)} onClick={() => void quiz()}>Check answers</button></div>
              </>
            )}
            {lab && <ScenarioQuiz moduleId={m.id} aiOff={coachOff} />}
          </div>

          <div className="stack" style={{ gap: 6, borderTop: '1px solid rgba(127,127,127,.2)', paddingTop: 10 }}>
            <strong>Assignment</strong>
            <p className="small">{m.assignment}</p>
            {m.rubric?.length ? <details className="small"><summary>What {head} checks</summary><ul>{m.rubric.map((r, j) => <li key={j}>{r}</li>)}</ul></details> : null}
            {m.progress.assignment === 'returned' && m.progress.note && <p className="small">{head} asked: {m.progress.note}</p>}
            {m.progress.assignment === 'approved' ? <p className="small">Approved{m.progress.note ? `: ${m.progress.note}` : ''}.</p> : (
              <>
                <textarea aria-label="Your assignment" rows={6} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your answer here. Leave out client names and anything confidential." />
                <div className="row-end" style={{ gap: 6 }}>{lab && <AssignmentStarter moduleId={m.id} aiOff={coachOff} onDraft={(t) => setText(text.trim() ? `${text}\n\n${t}` : t)} />}<button type="button" className="btn-mini" disabled={!!busy || !m.progress.quizPassed} onClick={() => void post(`a-${m.id}`, { action: 'assignment', moduleId: m.id, text })}>{busy === `a-${m.id}` ? 'Sending…' : m.progress.assignment === 'submitted' ? 'Update for review' : `Send to ${head}`}</button></div>
                {!m.progress.quizPassed && <p className="fine">Pass the quiz first.</p>}
              </>
            )}
          </div>

          {lab && <ModuleAgents moduleId={m.id} ids={lab.agentsByModule[m.id] ?? []} cards={v.academy.agents ?? {}} draft={text} aiOff={coachOff} />}

          <div className="stack" style={{ gap: 6, borderTop: '1px solid rgba(127,127,127,.2)', paddingTop: 10 }}>
            <strong>AI coach</strong>
            <p className="fine">The coach explains, quizzes you and helps you practise. It doesn't grade or certify: {head} does.</p>
            <Chat disabled={coachOff} placeholder="Quiz me on this module, or role-play a discovery call"
              send={async (turns) => (await api<{ answer: string }>('/api/practice', { method: 'POST', body: JSON.stringify({ action: 'coach_chat', moduleId: m.id, turns }) })).answer} />
          </div>
        </div>
      )}
    </section>
  );
}

// ---------- Admin: Practice & coaching ----------

type ASub = 'needs' | 'coaching' | 'badges' | 'progress' | 'videos' | 'settings';

export function PracticeAdmin({ industries }: { industries: string[] }) {
  const { data, error, reload } = useLoad<AdminPayload>('/api/practice?view=admin');
  const { busy, msg, post } = usePost('/api/practice', reload);
  const [sub, setSub] = useState<ASub>('needs');
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner label="Loading practice and coaching…" />;
  const m = data.practice.metrics;
  const SUBS: [ASub, string][] = [
    ['needs', `Client needs${m.openNeeds ? ` (${m.openNeeds})` : ''}`], ['coaching', `Coaching queue${data.academy.queue.length ? ` (${data.academy.queue.length})` : ''}`],
    ['badges', 'Badges'], ['progress', `Tracker (${data.academy.tracker.length})`], ['videos', `Videos (${data.academy.totals.withVideo}/${data.academy.totals.lessons})`], ['settings', 'Settings'],
  ];
  const ctx = { d: data, busy, post, industries };
  return (
    <div className="stack">
      <section className="panel glass-card">
        <p className="eyebrow">Fractional CxO Practice · Head of Coaching: {data.practice.settings.headOfCoaching}</p>
        <div className="grid3">
          <div><p className="small muted">Open needs</p><p><strong>{m.openNeeds}</strong> · {m.offered} offered</p></div>
          <div><p className="small muted">Filled</p><p><strong>{m.filled}</strong> · {money(m.monthlyFeesUsd)} a month in fees</p></div>
          <div><p className="small muted">CxOs with clients</p><p><strong>{m.cxosWithClients}</strong> · {m.atGoal} at their goal</p></div>
        </div>
        {!data.aiReady && <p className="fine">The personal agent and AI coach are off until ANTHROPIC_API_KEY is set in Vercel.</p>}
      </section>
      <nav className="app-tabs" aria-label="Practice admin" style={{ padding: 0 }}>
        {SUBS.map(([k, l]) => <button key={k} type="button" className={sub === k ? 'app-tab on' : 'app-tab'} onClick={() => setSub(k)}>{l}</button>)}
      </nav>
      {msg && <p className="error">{msg}</p>}
      {sub === 'needs' && <NeedsAdmin {...ctx} />}
      {sub === 'coaching' && <CoachingAdmin {...ctx} />}
      {sub === 'badges' && <BadgesAdmin {...ctx} />}
      {sub === 'progress' && <ProgressAdmin {...ctx} />}
      {sub === 'videos' && <VideosAdmin {...ctx} />}
      {sub === 'settings' && <SettingsAdmin {...ctx} />}
    </div>
  );
}

type ACtx = { d: AdminPayload; busy: string | null; post: Post; industries: string[] };

function NeedsAdmin({ d, busy, post, industries }: ACtx) {
  const v = d.vocab;
  const blank = { client: '', dealId: '', leadId: '', role: 'cto', model: 'fractional', monthlyFeeUsd: 5000, months: 6, industry: '', region: 'US', brief: '' };
  const [f, setF] = useState(blank);
  const set = (k: string, val: unknown) => setF({ ...f, [k]: val });
  const [showAll, setShowAll] = useState(false);
  const fill = (x: Partial<typeof blank>) => { setF({ ...blank, ...x }); window.scrollTo?.({ top: 0, behavior: 'smooth' }); };
  const needs = d.practice.needs.filter((n) => showAll || n.status !== 'closed');
  return (
    <>
      <section className="panel glass-card">
        <h2>Add a client need</h2>
        <p className="muted small">A need is a seat a SIXXAB client wants filled. Pick a CRM deal or consulting lead below to fill this in, or type it. Nothing is offered until you press Offer on a CxO.</p>
        <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('need', { action: 'need_add', need: f })) setF(blank); }}>
          <div className="grid2">
            <label className="field"><span>Client</span><input value={f.client} onChange={(e) => set('client', e.target.value)} required maxLength={120} /></label>
            <label className="field"><span>Seat</span><select value={f.role} onChange={(e) => set('role', e.target.value)}>{v.roles.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
            <label className="field"><span>Model</span><select value={f.model} onChange={(e) => set('model', e.target.value)}>{v.models.map((x) => <option key={x.id} value={x.id}>{x.label} ({money(x.minUsd)} to {money(x.maxUsd)})</option>)}</select></label>
            <label className="field"><span>Monthly fee (USD)</span><input type="number" min={500} max={100000} step={250} value={f.monthlyFeeUsd} onChange={(e) => set('monthlyFeeUsd', Number(e.target.value))} /></label>
            <label className="field"><span>Months</span><input type="number" min={1} max={24} value={f.months} onChange={(e) => set('months', Number(e.target.value))} /></label>
            <label className="field"><span>Industry</span><select value={f.industry} onChange={(e) => set('industry', e.target.value)}><option value="">Any</option>{industries.map((i) => <option key={i} value={i}>{nice(i)}</option>)}</select></label>
            <label className="field"><span>Region</span><select value={f.region} onChange={(e) => set('region', e.target.value)}><option value="US">United States</option><option value="IN">India</option></select></label>
          </div>
          <label className="field"><span>Brief</span><textarea rows={2} maxLength={2000} value={f.brief} onChange={(e) => set('brief', e.target.value)} /></label>
          {(f.dealId || f.leadId) && <p className="fine">Linked to {f.dealId ? 'a CRM deal' : 'a consulting lead'}.</p>}
          <div className="row-end"><button type="submit" className="btn-mini" disabled={!!busy}>{busy === 'need' ? 'Adding…' : 'Add need'}</button></div>
        </form>
      </section>

      <section className="panel glass-card">
        <div className="row-between"><h2>Needs</h2><label className="small"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show closed</label></div>
        {needs.length ? <ul className="sequence">{needs.map((n) => (
          <li key={n.id}>
            <div className="row-between"><strong>{n.title}</strong><span className={`pill ${n.status === 'filled' ? 'pill-done' : n.status === 'offered' ? 'pill-awaiting_approval' : ''}`}>{nice(n.status)}</span></div>
            <p className="small muted">{nice(n.model)} · {money(n.monthlyFeeUsd)} a month × {n.months} · {n.source === 'member' ? 'brought by a member' : 'SIXXAB client'}{n.industry ? ` · ${nice(n.industry)}` : ''}{n.region ? ` · ${n.region}` : ''}{n.offeredName ? ` · offered to ${n.offeredName}` : ''}</p>
            {n.brief && <p className="small">{n.brief}</p>}
            {n.status === 'open' && (
              n.ranked.length ? (
                <div className="table-wrap"><table><thead><tr><th>CxO</th><th>Fit</th><th>Why</th><th /></tr></thead><tbody>
                  {n.ranked.slice(0, 6).map((r) => (
                    <tr key={r.memberId}>
                      <td>{r.name}</td><td>{r.eligible ? r.score : '—'}</td>
                      <td className="small">{r.eligible ? r.reasons.join(', ') : r.blocked}</td>
                      <td>{r.eligible && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`off-${n.id}-${r.memberId}`, { action: 'need_offer', needId: n.id, memberId: r.memberId })}>{busy === `off-${n.id}-${r.memberId}` ? 'Offering…' : 'Offer'}</button>}</td>
                    </tr>
                  ))}
                </tbody></table></div>
              ) : <p className="small muted">No active members yet.</p>
            )}
            {n.status === 'open' && <p className="fine">Offer opens a network request for this seat and shows the offer in that CxO's app. Nothing is emailed or sent to the client.</p>}
            <div className="row-end">
              {n.status === 'closed' ? <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => void post(`st-${n.id}`, { action: 'need_status', needId: n.id, status: 'open' })}>Reopen</button>
                : n.status !== 'filled' && <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => void post(`st-${n.id}`, { action: 'need_status', needId: n.id, status: 'closed' })}>Close</button>}
            </div>
          </li>
        ))}</ul> : <p className="muted small">No needs yet.</p>}
      </section>

      <section className="panel glass-card">
        <h2>From the CRM</h2>
        <p className="muted small">Open deals that don't have a need yet, biggest first. Pick one to fill in the form above.</p>
        {d.crmQueue.length ? <ul className="sequence">{d.crmQueue.map((c) => (
          <li key={c.dealId}>
            <div className="row-between"><strong>{c.client}</strong><span className="small muted">{nice(c.stage)} · {money(c.valueUsd)}</span></div>
            {c.brief && <p className="small muted">{c.brief.slice(0, 200)}</p>}
            <div className="row-end"><button type="button" className="btn-mini" onClick={() => fill({ client: c.client, dealId: c.dealId, industry: c.industry, region: c.region || 'US', brief: c.brief.slice(0, 2000) })}>Make a need</button></div>
          </li>
        ))}</ul> : <p className="muted small">No open CRM deals waiting.</p>}
        <h2>From consulting leads</h2>
        {d.leads.length ? <ul className="sequence">{d.leads.map((l) => (
          <li key={l.leadId}>
            <div className="row-between"><strong>{l.client}</strong><span className="small muted">{nice(l.status)}{l.budgetUsd ? ` · ${money(l.budgetUsd)}` : ''}</span></div>
            {l.brief && <p className="small muted">{l.brief.slice(0, 200)}</p>}
            <div className="row-end"><button type="button" className="btn-mini" onClick={() => fill({ client: l.client, leadId: l.leadId, dealId: l.dealId ?? '', industry: l.industry, region: l.region || 'US', brief: l.brief.slice(0, 2000) })}>Make a need</button></div>
          </li>
        ))}</ul> : <p className="muted small">No open consulting leads.</p>}
      </section>
    </>
  );
}

function CoachingAdmin({ d, busy, post }: ACtx) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const q = d.academy.queue;
  return (
    <section className="panel glass-card">
      <h2>Assignments to review</h2>
      <p className="muted small">Approve to complete the module, or return it with a note on what to improve. Members see your note.</p>
      {q.length ? <ul className="sequence">{q.map((x) => {
        const k = `${x.memberId}:${x.moduleId}`;
        return (
          <li key={k}>
            <div className="row-between"><strong>{x.name}: {x.module}</strong><span className="small muted">{day(x.at)}</span></div>
            <pre className="small" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{x.text}</pre>
            <div className="row-end" style={{ gap: 6 }}>
              <input aria-label="Note for the member" placeholder="Note (needed to return it)" value={notes[k] ?? ''} onChange={(e) => setNotes({ ...notes, [k]: e.target.value })} style={{ flex: 1 }} maxLength={1000} />
              <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => void post(`rv-${k}`, { action: 'review', memberId: x.memberId, moduleId: x.moduleId, approve: false, note: notes[k] ?? '' })}>Return</button>
              <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`rv-${k}`, { action: 'review', memberId: x.memberId, moduleId: x.moduleId, approve: true, note: notes[k] ?? '' })}>Approve</button>
            </div>
          </li>
        );
      })}</ul> : <p className="muted small">Nothing waiting for review.</p>}
    </section>
  );
}

function BadgesAdmin({ d, busy, post }: ACtx) {
  const v = d.vocab;
  const [pick, setPick] = useState<Record<string, string>>({});
  return (
    <section className="panel glass-card">
      <h2>Role badges</h2>
      <p className="muted small">A badge says a CxO is ready to lead that seat for SIXXAB clients, and ranks them first for it. Up to {v.maxBadges} each, Foundation level or above. Certification levels are set under Members.</p>
      {d.members.length ? <div className="table-wrap"><table><thead><tr><th>CxO</th><th>Level</th><th>Badges</th><th>Grant</th></tr></thead><tbody>
        {d.members.map((m) => (
          <tr key={m.id}>
            <td>{m.name}</td><td>{v.levels[m.certification] ?? nice(m.certification)}</td>
            <td>{m.badges.length ? m.badges.map((b) => (
              <button key={b} type="button" className="pill" style={{ border: 0, cursor: 'pointer', marginRight: 4 }} title="Remove badge" disabled={!!busy} onClick={() => void post(`bd-${m.id}-${b}`, { action: 'badge', memberId: m.id, role: b, grant: false })}>{roleTitle(v, b)} ×</button>
            )) : <span className="muted small">None</span>}</td>
            <td style={{ whiteSpace: 'nowrap' }}>
              <select aria-label="Seat" value={pick[m.id] ?? ''} onChange={(e) => setPick({ ...pick, [m.id]: e.target.value })}><option value="">Seat…</option>{v.roles.filter((r) => !m.badges.includes(r.id)).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>{' '}
              <button type="button" className="btn-mini" disabled={!!busy || !pick[m.id]} onClick={() => void post(`bd-${m.id}`, { action: 'badge', memberId: m.id, role: pick[m.id], grant: true })}>Grant</button>
            </td>
          </tr>
        ))}
      </tbody></table></div> : <p className="muted small">No active members yet.</p>}
    </section>
  );
}

function ProgressAdmin({ d }: ACtx) {
  const v = d.vocab;
  const labels = v.academy.statusLabel ?? {};
  const [who, setWho] = useState<string | null>(null);
  return (
    <>
      <section className="panel glass-card">
        <h2>Academy tracker</h2>
        <p className="muted small">Every learner, members and you, with their status on each module: lessons, exercises, quiz, assignment and completion date. It updates as they work.</p>
        {d.academy.tracker.length ? <div className="table-wrap"><table><thead><tr><th>Learner</th><th>Core completed</th><th>Completed</th><th>Waiting for review</th><th>In progress</th><th>Last activity</th><th></th></tr></thead><tbody>
          {d.academy.tracker.map((t) => {
            const going = t.counts.in_progress + t.counts.quiz_passed + t.counts.returned;
            return (
              <React.Fragment key={t.userId}>
                <tr><td>{t.name}{t.kind === 'head_of_coaching' ? ' (Head of Coaching)' : ''}</td><td>{t.core.done}/{t.core.total}</td><td>{t.counts.done}</td><td>{t.counts.waiting_review}</td><td>{going}</td><td>{t.lastAt ? day(t.lastAt) : '—'}</td>
                  <td><button type="button" className="btn-mini" onClick={() => setWho(who === t.userId ? null : t.userId)}>{who === t.userId ? 'Hide' : 'Modules'}</button></td></tr>
                {who === t.userId && <tr><td colSpan={7}><TrackerSummary t={t} labels={labels} /><TrackerTable t={t} labels={labels} roleTitle={(id) => roleTitle(v, id)} /></td></tr>}
              </React.Fragment>
            );
          })}
        </tbody></table></div> : <p className="muted small">Nobody has started the Academy yet.</p>}
      </section>
      <section className="panel glass-card">
        <h2>Academy progress by phase</h2>
        {d.academy.members.length ? <div className="table-wrap"><table><thead><tr><th>Member</th><th>Level</th><th>Phase</th><th>Core modules</th><th>Ready for</th></tr></thead><tbody>
          {d.academy.members.map((m) => <tr key={m.memberId}><td>{m.name}</td><td>{v.levels[m.certification]}</td><td>{m.phase}</td><td>{m.done}/{m.total}</td><td>{m.readyFor ? v.levels[m.readyFor] : ''}</td></tr>)}
        </tbody></table></div> : <p className="muted small">No members yet.</p>}
      </section>
      <section className="panel glass-card">
        <h2>Practices</h2>
        {d.practice.practices.length ? <div className="table-wrap"><table><thead><tr><th>CxO</th><th>Seat</th><th>Clients</th><th>Take-home a month</th><th>Goal</th></tr></thead><tbody>
          {d.practice.practices.map((p) => <tr key={p.memberId}><td>{p.name}</td><td>{p.primaryRole ? roleTitle(v, p.primaryRole) : '—'}</td><td>{p.clients}</td><td>{money(p.takeHomeUsd)}</td><td>{money(p.targetMonthlyUsd)}</td></tr>)}
        </tbody></table></div> : <p className="muted small">No active members yet.</p>}
      </section>
    </>
  );
}

function VideosAdmin({ d, busy, post }: ACtx) {
  const modules = [...new Set(d.academy.lessons.map((l) => l.module))];
  const [mod, setMod] = useState(modules[0] ?? '');
  const [urls, setUrls] = useState<Record<string, string>>({});
  return (
    <section className="panel glass-card">
      <h2>Lesson videos</h2>
      <p className="muted small">Paste an https link (YouTube unlisted, Vimeo, Loom or your own host) for each lesson. Until a lesson has one, members see its outline and written steps. AI-generated videos stay off until you decide on them.</p>
      <label className="field"><span>Module</span><select value={mod} onChange={(e) => setMod(e.target.value)}>{modules.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
      <ul className="sequence">{d.academy.lessons.filter((l) => l.module === mod).map((l) => (
        <li key={l.id}>
          <strong className="small">{l.title}</strong>
          <div className="row-end" style={{ gap: 6 }}>
            <input aria-label="Video link" type="url" placeholder="https://" value={urls[l.id] ?? l.video} onChange={(e) => setUrls({ ...urls, [l.id]: e.target.value })} style={{ flex: 1 }} />
            <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`v-${l.id}`, { action: 'video', lessonId: l.id, url: urls[l.id] ?? l.video })}>{busy === `v-${l.id}` ? 'Saving…' : 'Save'}</button>
          </div>
        </li>
      ))}</ul>
    </section>
  );
}

function SettingsAdmin({ d, busy, post }: ACtx) {
  const [f, setF] = useState({ headOfCoaching: d.practice.settings.headOfCoaching, aiDailyCap: d.practice.settings.aiDailyCap });
  return (
    <section className="panel glass-card">
      <h2>Settings</h2>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void post('settings', { action: 'settings', ...f }); }}>
        <div className="grid2">
          <label className="field"><span>Head of Coaching (shown to members)</span><input value={f.headOfCoaching} onChange={(e) => setF({ ...f, headOfCoaching: e.target.value })} maxLength={80} /></label>
          <label className="field"><span>AI answers per member a day</span><input type="number" min={0} max={200} value={f.aiDailyCap} onChange={(e) => setF({ ...f, aiDailyCap: Number(e.target.value) })} /></label>
        </div>
        <p className="fine">The cap covers the personal agent and the coach together, and keeps AI costs predictable. 0 switches both off.</p>
        <div className="row-end"><button type="submit" className="btn-mini" disabled={!!busy}>{busy === 'settings' ? 'Saving…' : 'Save settings'}</button></div>
      </form>
    </section>
  );
}
