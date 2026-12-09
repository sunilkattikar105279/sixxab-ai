// The Academy practice lab on the page: the learner's real-life profile, their tracker, and the parts of each module that
// are done on that profile (exercise answers, worked examples, scenario quizzes, assignment starters and the sixxab.ai
// agents of the module). The AI parts draft and explain; only the Head of Coaching approves and certifies.
import React, { useState } from 'react';
import { api } from '../lib/auth';
import type { LearnerProfile } from '../../core/academy-lab';
import type { LearnerTracker, ModuleStatus } from '../../core/academy';
import type { FractionalRole } from '../../core/practice';

export interface LabPayload { profile: LearnerProfile & { saved: boolean }; answers: Record<string, string>; agentsByModule: Record<string, string[]> }
export type AgentCards = Record<string, { name: string; job: string; isNew: boolean }>;

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');

function useAsk() {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run<T>(key: string, body: Record<string, unknown>): Promise<T | null> {
    setBusy(key); setErr(null);
    try { return await api<T>('/api/practice', { method: 'POST', body: JSON.stringify(body) }); }
    catch (x) { setErr(x instanceof Error ? x.message : 'Could not get an answer.'); return null; }
    finally { setBusy(null); }
  }
  return { busy, err, run };
}

const Answer = ({ text }: { text: string }) => <div className="small notice" style={{ whiteSpace: 'pre-wrap' }}>{text}</div>;

// ---------- Profile ----------

export function ProfilePanel({ lab, roles, reload, head }: { lab: LabPayload; roles: FractionalRole[]; reload: () => void; head: string }) {
  const p = lab.profile;
  const [open, setOpen] = useState(!p.saved);
  const [f, setF] = useState({ ...p });
  const { busy, err, run } = useAsk();
  const [ok, setOk] = useState(false);
  const set = (k: keyof LearnerProfile, val: string | number) => { setF({ ...f, [k]: val }); setOk(false); };
  async function save() {
    const r = await run('save', { action: 'lab_profile_save', profile: f });
    if (r) { setOk(true); reload(); }
  }
  const seat = roles.find((r) => r.id === p.targetSeat);
  return (
    <section className="panel glass-card">
      <div className="row-between">
        <div><p className="eyebrow">Your real-life profile</p><h3 style={{ margin: 0 }}>{p.name || 'Add your profile'}{seat ? ` · ${seat.title}` : ''}</h3></div>
        <button type="button" className="btn-mini" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Edit'}</button>
      </div>
      <p className="small muted">Every exercise, worked example, scenario quiz, assignment starter and agent in the Academy works on this profile.{p.saved ? '' : ' It is filled in from your records to start; check it and save.'}</p>
      {open && (
        <div className="stack" style={{ gap: 8 }}>
          <label className="field"><span>Name</span><input value={f.name} maxLength={80} onChange={(e) => set('name', e.target.value)} /></label>
          <label className="field"><span>Headline</span><input value={f.headline} maxLength={160} onChange={(e) => set('headline', e.target.value)} placeholder="Technology and AI executive, 20+ years" /></label>
          <label className="field"><span>Years of experience</span><input type="number" min={0} max={60} value={f.years} onChange={(e) => set('years', Number(e.target.value))} /></label>
          <label className="field"><span>Career</span><textarea rows={4} maxLength={1500} value={f.career} onChange={(e) => set('career', e.target.value)} placeholder="Roles, team sizes, budgets, what you were responsible for" /></label>
          <label className="field"><span>Proof: results you can show</span><textarea rows={3} maxLength={1200} value={f.proof} onChange={(e) => set('proof', e.target.value)} placeholder="Problem, what you did, the result" /></label>
          <label className="field"><span>Credentials</span><input value={f.credentials} maxLength={600} onChange={(e) => set('credentials', e.target.value)} /></label>
          <label className="field"><span>Industries</span><input value={f.industries} maxLength={300} onChange={(e) => set('industries', e.target.value)} /></label>
          <label className="field"><span>Target seat</span>
            <select value={f.targetSeat} onChange={(e) => set('targetSeat', e.target.value)}><option value="">Pick a seat</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select>
          </label>
          <label className="field"><span>Ideal client</span><textarea rows={2} maxLength={500} value={f.idealClient} onChange={(e) => set('idealClient', e.target.value)} /></label>
          <label className="field"><span>Your offer</span><textarea rows={2} maxLength={600} value={f.offer} onChange={(e) => set('offer', e.target.value)} /></label>
          <p className="fine">Leave out client names and anything confidential. {head} and the AI coach see this profile; nothing is published.</p>
          {err && <p className="error">{err}</p>}
          {ok && <p className="notice small">Saved. The exercises now use this profile.</p>}
          <div className="row-end"><button type="button" className="btn-mini" disabled={!!busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save profile'}</button></div>
        </div>
      )}
    </section>
  );
}

// ---------- Tracker ----------

const STATUS_PILL: Record<ModuleStatus, string> = { not_started: '', in_progress: '', quiz_passed: '', waiting_review: 'pill-awaiting_approval', returned: '', done: 'pill-done' };

export function TrackerTable({ t, labels, roleTitle }: { t: LearnerTracker; labels: Record<string, string>; roleTitle: (id: string) => string }) {
  if (!t.modules.length) return <p className="small muted">No module started yet.</p>;
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Module</th><th>Status</th><th>Lessons</th><th>Exercises</th><th>Quiz</th><th>Last activity</th><th>Completed</th></tr></thead>
      <tbody>{t.modules.map((r) => (
        <tr key={r.moduleId}>
          <td>{r.role ? `${roleTitle(r.role)}: ` : ''}{r.title.replace(/^[^:]+:\s*/, r.role ? '' : '$&')}</td>
          <td><span className={`pill ${STATUS_PILL[r.status]}`}>{labels[r.status] ?? r.status}</span></td>
          <td>{r.lessonsDone}/{r.lessons}</td><td>{r.exercises}/{r.lessons}</td>
          <td>{r.quizScore === null ? '' : `${Math.round(r.quizScore * 100)}%`}</td>
          <td>{day(r.lastAt)}</td><td>{day(r.completedAt)}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

export function TrackerSummary({ t, labels }: { t: LearnerTracker; labels: Record<string, string> }) {
  const order: ModuleStatus[] = ['done', 'waiting_review', 'returned', 'quiz_passed', 'in_progress'];
  return (
    <p className="small">
      Core modules completed: <strong>{t.core.done}/{t.core.total}</strong>
      {t.roles.map((r) => <span key={r.role}> · {r.role.toUpperCase()} course: {r.done}/{r.total}</span>)}
      {' · '}{order.filter((s) => t.counts[s]).map((s) => `${labels[s]}: ${t.counts[s]}`).join(' · ') || 'Nothing started yet'}
    </p>
  );
}

export function MyTracker({ t, labels, roleTitle }: { t: LearnerTracker; labels: Record<string, string>; roleTitle: (id: string) => string }) {
  return (
    <section className="panel glass-card">
      <p className="eyebrow">My tracker</p>
      <TrackerSummary t={t} labels={labels} />
      <details className="small"><summary>Status of every module I have started ({t.modules.length})</summary><TrackerTable t={t} labels={labels} roleTitle={roleTitle} /></details>
    </section>
  );
}

// ---------- Inside a module ----------

export function LessonLab({ moduleId, lessonId, exercise, saved, aiOff }: { moduleId: string; lessonId: string; exercise: string; saved: string; aiOff: string | null }) {
  const [text, setText] = useState(saved);
  const [stored, setStored] = useState(saved);
  const [example, setExample] = useState<string | null>(null);
  const { busy, err, run } = useAsk();
  async function save() { if (await run('save', { action: 'exercise_save', key: lessonId, text })) setStored(text); }
  async function worked() { const r = await run<{ answer: string }>('worked', { action: 'lab_worked', moduleId, lessonId }); if (r) setExample(r.answer); }
  return (
    <div className="stack" style={{ gap: 6 }}>
      <textarea aria-label={`Your answer: ${exercise}`} rows={4} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Do the exercise on your own profile here. It is saved to your tracker." />
      {err && <p className="error">{err}</p>}
      <div className="row-end" style={{ gap: 6 }}>
        <button type="button" className="btn-ghost" disabled={!!busy || !!aiOff} title={aiOff ?? ''} onClick={() => void worked()}>{busy === 'worked' ? 'Writing…' : 'Worked example on my profile'}</button>
        <button type="button" className="btn-mini" disabled={!!busy || text === stored} onClick={() => void save()}>{busy === 'save' ? 'Saving…' : stored && text === stored ? 'Answer saved' : 'Save my answer'}</button>
      </div>
      {example && <Answer text={example} />}
    </div>
  );
}

export function ScenarioQuiz({ moduleId, aiOff }: { moduleId: string; aiOff: string | null }) {
  const [qs, setQs] = useState<{ q: string; options: string[]; answer: number; why: string }[] | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const [shown, setShown] = useState(false);
  const { busy, err, run } = useAsk();
  async function build() {
    const r = await run<{ questions: typeof qs }>('quiz', { action: 'lab_scenario', moduleId });
    if (r?.questions) { setQs(r.questions); setPicks(r.questions.map(() => -1)); setShown(false); }
  }
  const right = qs ? qs.filter((q, i) => picks[i] === q.answer).length : 0;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row-between"><span className="small"><strong>Scenario quiz on my profile</strong> · practice, does not count toward passing</span>
        <button type="button" className="btn-ghost" disabled={!!busy || !!aiOff} title={aiOff ?? ''} onClick={() => void build()}>{busy ? 'Building…' : qs ? 'New questions' : 'Build my scenario quiz'}</button></div>
      {err && <p className="error">{err}</p>}
      {qs && qs.map((q, qi) => (
        <fieldset key={qi} className="small" style={{ border: 0, padding: 0 }}>
          <legend>{qi + 1}. {q.q}{shown ? (picks[qi] === q.answer ? ' ✓' : ' ✗') : ''}</legend>
          {q.options.map((o, oi) => <label key={oi} style={{ display: 'block' }}><input type="radio" name={`sc-${moduleId}-${qi}`} checked={picks[qi] === oi} onChange={() => { const n = picks.slice(); n[qi] = oi; setPicks(n); setShown(false); }} /> {o}</label>)}
          {shown && <p className="fine">{picks[qi] === q.answer ? '' : `Answer: ${q.options[q.answer]}. `}{q.why}</p>}
        </fieldset>
      ))}
      {qs && <div className="row-end">{shown && <span className="small">{right} of {qs.length} right</span>}<button type="button" className="btn-mini" disabled={picks.some((x) => x < 0)} onClick={() => setShown(true)}>Check</button></div>}
    </div>
  );
}

export function AssignmentStarter({ moduleId, aiOff, onDraft }: { moduleId: string; aiOff: string | null; onDraft: (text: string) => void }) {
  const { busy, err, run } = useAsk();
  async function go() { const r = await run<{ answer: string }>('starter', { action: 'lab_starter', moduleId }); if (r) onDraft(r.answer); }
  return (
    <>
      {err && <p className="error">{err}</p>}
      <button type="button" className="btn-ghost" disabled={!!busy || !!aiOff} title={aiOff ?? ''} onClick={() => void go()}>{busy ? 'Drafting…' : 'Start from my profile'}</button>
    </>
  );
}

export function ModuleAgents({ moduleId, ids, cards, draft, aiOff }: { moduleId: string; ids: string[]; cards: AgentCards; draft: string; aiOff: string | null }) {
  const [out, setOut] = useState<Record<string, string>>({});
  const { busy, err, run } = useAsk();
  async function go(agentId: string) {
    const r = await run<{ answer: string }>(agentId, { action: 'lab_agent', moduleId, agentId, text: agentId === 'academy-precheck' ? draft : '' });
    if (r) setOut({ ...out, [agentId]: r.answer });
  }
  if (!ids.length) return null;
  return (
    <div className="stack" style={{ gap: 6, borderTop: '1px solid rgba(127,127,127,.2)', paddingTop: 10 }}>
      <strong>Agents in this module</strong>
      <p className="fine">The sixxab.ai agents you use for this part of the job. Run one on your profile to see how it works, then do it yourself. They draft; you decide.</p>
      {err && <p className="error">{err}</p>}
      {ids.map((id) => {
        const c = cards[id];
        if (!c) return null;
        return (
          <div key={id} className="stack" style={{ gap: 4 }}>
            <div className="row-between">
              <span className="small"><strong>{c.name}</strong>{c.isNew ? ' · new for the Academy' : ''}: {c.job}</span>
              <button type="button" className="btn-ghost" disabled={!!busy || !!aiOff || (id === 'academy-precheck' && draft.trim().length < 40)} title={aiOff ?? (id === 'academy-precheck' ? 'Write your assignment draft first' : '')} onClick={() => void go(id)}>
                {busy === id ? 'Working…' : id === 'academy-precheck' ? 'Pre-check my draft' : id === 'academy-mock-client' ? 'Start the call' : 'Run on my profile'}
              </button>
            </div>
            {out[id] && <Answer text={out[id]} />}
          </div>
        );
      })}
    </div>
  );
}
