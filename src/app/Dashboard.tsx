import React, { useCallback, useEffect, useState } from 'react';
import { api, getSession, sessionFromRedirect, signOut, type Session } from '../lib/auth';
import type { Approval, AuditEvent, Briefing, RoleCard, TaskType } from '../../core/types';
import { Brand, Spinner } from './ui';
import { BusinessProfile } from './BusinessProfile';
import { BrandPlans } from './BrandPlans';
import { Journey } from './Journey';
import { Raise } from './Raise';
import { Crm } from './Crm';
import { Support } from './Support';
import { Accounts } from './Accounts';
import { Rate } from './Rate';
import { AdminPanel } from './AdminPanel';
import { Governance } from './Governance';
import { Pulse } from './Pulse';
import { Home } from './Home';
import { Billing } from './Billing';
import { Marketing } from './Marketing';
import { BusinessOS } from './BusinessOS';
import { useLoad } from './useLoad';
import { AgentRun } from './AgentRun';
import { UpdateBanner } from './UpdateBanner';

type Tab = 'home' | 'os' | 'journey' | 'today' | 'approvals' | 'crm' | 'marketing' | 'support' | 'accounts' | 'raise' | 'agents' | 'activity' | 'live' | 'governance' | 'billing';
type AgentInfo = Omit<RoleCard, 'instructions'>;
interface TaskRow { id: string; agentId: string; goal: string; status: string; output: string | null; updatedAt: string; createdAt: string; parentTaskId: string | null }

const LEVEL = { 1: 'L1 Assist', 2: 'L2 Approve', 3: 'L3 Autonomous' } as const;
const STATUS: Record<string, string> = {
  done: 'Done', running: 'Running', planned: 'Planned', awaiting_approval: 'Waiting for you', draft_for_human: 'Draft for you', failed: 'Stopped', rejected: 'Rejected',
};

export default function Dashboard() {
  const [session, setSession] = useState<Session | null>(null);
  const [checked, setChecked] = useState(false);
  // Coming back from a marketing checkout (?marketing=…) opens the Marketing tab, which records the payment. The
  // marketing app sends ?tab=approvals or ?tab=crm to open those tabs here; the fundraising guide sends ?tab=raise; ?tab=live opens the admins' live dashboard.
  const [tab, setTab] = useState<Tab>(() => {
    const q = new URLSearchParams(location.search);
    const t = q.get('tab');
    return q.has('marketing') ? 'marketing' : t === 'approvals' ? 'approvals' : t === 'crm' ? 'crm' : t === 'marketing' ? 'marketing' : t === 'raise' ? 'raise' : t === 'os' ? 'os' : t === 'live' ? 'live' : t === 'home' ? 'home' : 'journey';
  });
  const [pendingCount, setPendingCount] = useState(0);
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    (async () => {
      const s = (await sessionFromRedirect()) ?? (await getSession());
      if (!s) {
        // Keep where they were going, so a sign-in link opened elsewhere still ends up in the right app. /login only honours known names.
        const q = new URLSearchParams(location.search), next = q.get('go') ?? q.get('journey');
        location.replace(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
        return;
      }
      // An emailed sign-in link from the marketing app, the CxO Network, SIXXAB Brands or SIXXAB School lands here first (?go=marketing|cxo|brands|school): carry on there.
      const go = new URLSearchParams(location.search).get('go');
      if (go === 'marketing' || go === 'cxo' || go === 'brands' || go === 'school') {
        location.replace(go === 'brands' ? '/brands/app' : `/${go}`);
        return;
      }
      setSession(s);
      setChecked(true);
      api<{ admin: boolean }>('/api/me').then((m) => { setAdmin(m.admin); const q = new URLSearchParams(location.search); if (!m.admin) setTab((t) => (t === 'home' ? 'journey' : t)); else if (!q.get('tab') && !q.has('marketing')) setTab((t) => (t === 'journey' ? 'home' : t)); }).catch(() => { setAdmin(false); setTab((t) => (t === 'home' ? 'journey' : t)); });
    })();
  }, []);

  if (!checked || !session) return <div className="center-page"><Spinner label="Opening your workspace…" /></div>;
  const who = session.user.email ?? session.user.phone ?? 'Founder';

  return (
    <div className="app">
      <header className="app-top">
        <Brand />
        <div className="app-user">
          <span className="muted small">{who}</span>
          <button type="button" className="btn-ghost" onClick={async () => { await signOut(); location.replace('/'); }}>Sign out</button>
        </div>
      </header>
      <UpdateBanner />
      <nav className="app-tabs" aria-label="Workspace">
        {([...(admin ? (['home'] as Tab[]) : []), ...(['os', 'journey', 'today', 'approvals', 'crm', 'marketing', 'support', 'accounts', 'raise', 'agents', 'activity'] as Tab[]), ...(admin ? (['live', 'governance', 'billing'] as Tab[]) : [])]).map((t) => (
          <button key={t} type="button" className={tab === t ? 'app-tab on' : 'app-tab'} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
            {t === 'home' ? 'Home' : t === 'os' ? 'Business OS' : t === 'journey' ? 'Journey' : t === 'today' ? 'Today' : t === 'approvals' ? `Approvals${pendingCount ? ` (${pendingCount})` : ''}` : t === 'crm' ? 'CRM' : t === 'marketing' ? 'Marketing' : t === 'support' ? 'Support' : t === 'accounts' ? 'Accounts' : t === 'raise' ? 'Fundraising' : t === 'agents' ? 'Agents' : t === 'activity' ? 'Activity' : t === 'live' ? 'Live' : t === 'governance' ? 'Governance' : 'Billing'}
          </button>
        ))}
      </nav>
      <main className="app-main">
        {tab === 'home' && admin && <Home pending={pendingCount} onPending={setPendingCount} go={(t) => { setTab(t); window.scrollTo?.({ top: 0 }); }} />}
        {tab === 'os' && <BusinessOS goApprovals={() => setTab('approvals')} />}
        {tab === 'journey' && <Journey goApprovals={() => setTab('approvals')} />}
        {tab === 'crm' && <Crm goApprovals={() => setTab('approvals')} />}
        {tab === 'marketing' && <Marketing goApprovals={() => setTab('approvals')} goCrm={() => { setTab('crm'); window.scrollTo?.({ top: 0 }); }} />}
        {tab === 'support' && <Support goApprovals={() => setTab('approvals')} />}
        {tab === 'accounts' && <Accounts goApprovals={() => setTab('approvals')} />}
        {tab === 'raise' && <Raise goApprovals={() => setTab('approvals')} />}
        {tab === 'today' && <Today onPending={setPendingCount} goApprovals={() => setTab('approvals')} />}
        {tab === 'approvals' && <Approvals onCount={setPendingCount} />}
        {tab === 'agents' && <Agents />}
        {tab === 'activity' && <Activity />}
        {tab === 'live' && admin && <Pulse />}
        {tab === 'governance' && admin && <Governance />}
        {tab === 'billing' && admin && <Billing />}
      </main>
      <nav className="app-bottom" aria-label="Main">
        {(admin ? (['home', 'crm', 'approvals', 'marketing'] as Tab[]) : (['journey', 'crm', 'approvals', 'marketing'] as Tab[])).map((t) => (
          <button key={t} type="button" className={tab === t ? 'on' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => { setTab(t); window.scrollTo?.({ top: 0 }); }}>
            <span aria-hidden="true">{t === 'home' ? '⌂' : t === 'journey' ? '◎' : t === 'crm' ? '☰' : t === 'approvals' ? '✓' : '✦'}</span>
            {t === 'home' ? 'Home' : t === 'os' ? 'Business OS' : t === 'journey' ? 'Journey' : t === 'crm' ? 'CRM' : t === 'approvals' ? `Inbox${pendingCount ? ` (${pendingCount})` : ''}` : 'Ads'}
          </button>
        ))}
      </nav>
    </div>
  );
}


interface Step { taskId: string; agentId: string; goal: string; status: string; output?: string | null; queued?: number }

function Today({ onPending, goApprovals }: { onPending: (n: number) => void; goApprovals: () => void }) {
  const brief = useLoad<{ briefing: Briefing }>('/api/briefing');
  const [goal, setGoal] = useState('');
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [phase, setPhase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshPending = useCallback(() => {
    api<{ approvals: Approval[] }>('/api/approvals').then((r) => onPending(r.approvals.length)).catch(() => undefined);
  }, [onPending]);
  useEffect(refreshPending, [refreshPending]);

  const waiting = useLoad<{ tasks: TaskRow[] }>('/api/agents');
  const leftover: Step[] = busy || steps ? [] : (waiting.data?.tasks ?? [])
    .filter((t) => t.status === 'planned' && t.agentId !== 'founder-orchestrator')
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
    .map((t) => ({ taskId: t.id, agentId: t.agentId, goal: t.goal, status: 'planned' }));

  /** Runs planned steps one request at a time, showing progress. Each step is its own server call. */
  async function runSteps(initial: Step[]) {
    let current = initial;
    setSteps(current);
    for (let i = 0; i < current.length; i++) {
      setPhase(`Step ${i + 1} of ${current.length}: ${current[i].agentId} is working…`);
      current = current.map((s, j) => (j === i ? { ...s, status: 'running' } : s));
      setSteps(current);
      try {
        const r = await api<{ status: string; output: string | null; queued: number }>('/api/agents', { method: 'POST', body: JSON.stringify({ taskId: current[i].taskId }) });
        current = current.map((s, j) => (j === i ? { ...s, status: r.status, output: r.output, queued: r.queued } : s));
      } catch (err) {
        current = current.map((s, j) => (j === i ? { ...s, status: 'failed', output: err instanceof Error ? err.message : 'Step failed' } : s));
      }
      setSteps(current);
      refreshPending();
    }
    setPhase(null);
    brief.reload();
    waiting.reload();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (goal.trim().length < 3) return;
    setBusy(true);
    setError(null);
    setSteps(null);
    try {
      setPhase('Planning…');
      const plan = await api<{ steps: Step[] }>('/api/agents', { method: 'POST', body: JSON.stringify({ goal }) });
      setGoal('');
      await runSteps(plan.steps);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the agents.');
      setPhase(null);
    } finally {
      setBusy(false);
    }
  }

  async function continueLeftover() {
    setBusy(true);
    setError(null);
    try {
      await runSteps(leftover);
    } finally {
      setBusy(false);
    }
  }

  const queuedTotal = (steps ?? []).reduce((n, s) => n + (s.queued ?? 0), 0);

  const b = brief.data?.briefing;
  return (
    <div className="stack">
      <BusinessProfile />
      <BrandPlans />
      <section className="panel glass-card">
        <h2>What should your business get done?</h2>
        <form onSubmit={submit} className="goal-form">
          <label className="sr-only" htmlFor="goal">Goal</label>
          <textarea id="goal" rows={3} placeholder="e.g. Plan our launch week and draft three LinkedIn posts" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={4000} />
          <button type="submit" className="btn-primary" disabled={busy || goal.trim().length < 3}>{busy ? <Spinner label={phase ?? 'Working…'} /> : 'Hand it to the agents'}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {leftover.length > 0 && (
          <div className="notice" role="status">
            <p style={{ margin: '0 0 10px' }}>{leftover.length} planned step{leftover.length === 1 ? '' : 's'} from an earlier goal haven&apos;t run yet.</p>
            <button type="button" className="btn-primary" onClick={continueLeftover}>Run {leftover.length === 1 ? 'it' : `all ${leftover.length}`} now</button>
          </div>
        )}
        {steps && (
          <ol className="steps">
            {steps.map((s) => (
              <li key={s.taskId}>
                <strong>{s.agentId}</strong> <span className={`pill pill-${s.status}`}>{s.status === 'running' ? 'Working…' : STATUS[s.status] ?? s.status}</span>
                {!!s.queued && <span className="pill pill-awaiting_approval">{s.queued} for your approval</span>}
                <div className="muted small">{s.goal}</div>
                {s.output && <p className="output">{s.output}</p>}
                {s.output && s.status === 'done' && <Rate taskId={s.taskId} />}
              </li>
            ))}
          </ol>
        )}
        {!busy && queuedTotal > 0 && (
          <button type="button" className="btn-primary" onClick={goApprovals}>Review {queuedTotal} item{queuedTotal === 1 ? '' : 's'} waiting for your yes</button>
        )}
      </section>

      <section className="panel glass-card">
        <h2>Morning briefing</h2>
        {brief.error && <p className="error">{brief.error}</p>}
        {!b && !brief.error && <Spinner label="Loading…" />}
        {b && (
          <>
            <p className="lead">{b.summary}</p>
            <div className="grid3">
              <BriefList title="Done" items={b.shipped} empty="Nothing yet today." />
              <BriefList title="Needs you" items={b.needsYou} empty="Nothing is waiting on you." />
              <BriefList title="Learned" items={b.learned} empty="No new lessons." />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

const BriefList = ({ title, items, empty }: { title: string; items: string[]; empty: string }) => (
  <div>
    <h3>{title}</h3>
    {items.length ? <ul className="plain">{items.map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className="muted small">{empty}</p>}
  </div>
);

/** Tells the founder plainly when approved actions are only recorded because no automation is connected. */
function AutomationsNotice() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    fetch('/api/health').then((r) => r.json()).then((h: { automations?: boolean }) => setOff(h.automations === false)).catch(() => undefined);
  }, []);
  if (!off) return null;
  return (
    <p className="notice" role="status">
      Publishing is not connected yet. Approving records each item in your activity log and teaches your agents, but nothing is posted, sent or paid until automations are switched on.
    </p>
  );
}

function Approvals({ onCount }: { onCount: (n: number) => void }) {
  const { data, error, reload } = useLoad<{ approvals: Approval[] }>('/api/approvals');
  useEffect(() => { if (data) onCount(data.approvals.length); }, [data, onCount]);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner label="Loading approvals…" />;
  if (!data.approvals.length) return <section className="panel glass-card"><h2>All clear</h2><p className="muted">Nothing needs your yes right now.</p></section>;
  return (
    <div className="stack">
      <AutomationsNotice />
      {data.approvals.map((a) => <ApprovalCard key={a.id} a={a} onDone={reload} />)}
    </div>
  );
}

function ApprovalCard({ a, onDone }: { a: Approval; onDone: () => void }) {
  const fields = Object.entries(a.proposed).filter(([, v]) => typeof v === 'string' || typeof v === 'number');
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(fields.map(([k, v]) => [k, String(v)])));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const changed = fields.some(([k, v]) => String(v) !== vals[k]);
  async function decide(approved: boolean) {
    setBusy(true);
    setMsg(null);
    const edited = changed
      ? Object.fromEntries(Object.entries(a.proposed).map(([k, v]) => [k, k in vals ? (typeof v === 'number' ? Number(vals[k]) : vals[k]) : v]))
      : null;
    try {
      const r = await api<{ promotion: { taskType: string; from: number; to: number; because: string } | null }>('/api/approvals', {
        method: 'POST', body: JSON.stringify({ approvalId: a.id, approved, edited, reason: reason || undefined }),
      });
      if (r.promotion) setMsg(`This task has earned an upgrade to L${r.promotion.to} (${r.promotion.because}). Confirm it in Agents.`);
      setTimeout(onDone, r.promotion ? 2500 : 0);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not save your decision.');
      setBusy(false);
    }
  }

  return (
    <article className="panel glass-card approval">
      <div className="row-between">
        <span className={`pill ${a.kind === 'draft' ? 'pill-draft_for_human' : 'pill-awaiting_approval'}`}>{a.kind === 'draft' ? 'Draft for you to send' : 'Needs your approval'}</span>
        <span className="muted small">{new Date(a.createdAt).toLocaleString()}</span>
      </div>
      <h3>{a.summary}</h3>
      {fields.map(([k]) => (
        <label key={k} className="field">
          <span>{k}</span>
          {String(vals[k]).length > 60 ? (
            <textarea rows={4} value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
          ) : (
            <input value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
          )}
        </label>
      ))}
      <label className="field">
        <span>Note to the agent (optional)</span>
        <input value={reason} placeholder="Why, or what to change next time" onChange={(e) => setReason(e.target.value)} maxLength={1000} />
      </label>
      <div className="row-end">
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => decide(false)}>Reject</button>
        <button type="button" className="btn-primary" disabled={busy} onClick={() => decide(true)}>
          {busy ? <Spinner label="Saving…" /> : a.kind === 'draft' ? 'Accept draft' : changed ? 'Approve with my edits' : 'Approve'}
        </button>
      </div>
      {msg && <p className="notice" role="status">{msg}</p>}
    </article>
  );
}

interface Cost { last30Days: { costUsd: number; tasks: number; avgPerTaskUsd: number; inputTokens: number; outputTokens: number }; byAgent: { agentId: string; costUsd: number; tasks: number }[] }
const money = (n: number) => `$${n < 1 ? n.toFixed(3) : n.toFixed(2)}`;

function CostPanel({ cost }: { cost?: Cost }) {
  if (!cost) return null;
  const c = cost.last30Days;
  return (
    <section className="panel glass-card">
      <h2>Cost</h2>
      <p className="muted small">What your agents cost in AI model usage over the last 30 days.</p>
      <div className="cost-tiles">
        <div><span className="muted small">Total</span><strong>{money(c.costUsd)}</strong></div>
        <div><span className="muted small">Tasks</span><strong>{c.tasks}</strong></div>
        <div><span className="muted small">Per task</span><strong>{money(c.avgPerTaskUsd)}</strong></div>
        <div><span className="muted small">Tokens in / out</span><strong>{c.inputTokens.toLocaleString()} / {c.outputTokens.toLocaleString()}</strong></div>
      </div>
      {cost.byAgent.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Agent</th><th>Tasks</th><th>Cost</th></tr></thead>
            <tbody>{cost.byAgent.map((a) => <tr key={a.agentId}><td>{a.agentId}</td><td>{a.tasks}</td><td>{money(a.costUsd)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

interface Progress { taskType: string; level: number; maxLevel: number; streak: number; needed: number | null; proposal: { to: number; because: string } | null }

/** "12 of 15 clean approvals", or a clear prompt once the next level is earned. */
function EarnedCell({ p }: { p?: Progress }) {
  if (!p || p.needed === null) return <span className="muted small">Highest level</span>;
  if (p.proposal) return <span className="earned">Earned {LEVEL[p.proposal.to]}: {p.proposal.because}. Press Raise to confirm.</span>;
  if (p.needed === 0) return <span className="muted small">—</span>;
  return <span className="muted small">{Math.min(p.streak, p.needed)} of {p.needed} approvals with no edits</span>;
}

function AgentTask({ agent }: { agent: AgentInfo }) {
  const [goal, setGoal] = useState(agent.starter ?? `In five bullet points, say what you will do for this business in the next 30 days, given its profile, stage and goals. Save it as a note titled "Plan: ${agent.name}".`);
  return (
    <details className="agent-task">
      <summary className="muted small">Give {agent.name} a task</summary>
      <textarea aria-label={`Task for ${agent.name}`} rows={4} value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={4000} />
      <AgentRun agentId={agent.id} goal={goal.trim()} label="Run" emptyText="Write a task first." goApprovals={() => undefined} />
    </details>
  );
}

function Agents() {
  const { data, error, reload } = useLoad<{ agents: AgentInfo[]; taskTypes: TaskType[]; tasks: TaskRow[]; progress?: Progress[]; cost?: Cost }>('/api/agents');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner label="Loading agents…" />;

  async function setLevel(t: TaskType, to: number) {
    setBusy(t.key);
    setMsg(null);
    try {
      await api('/api/autonomy', { method: 'POST', body: JSON.stringify({ taskType: t.key, from: t.level, to }) });
      reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not change the level.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="stack">
      <section className="panel glass-card">
        <h2>Autonomy</h2>
        <p className="muted small">Each kind of action earns autonomy on its own: approvals with no edits count up, and any edit or rejection starts the count again. Nothing is upgraded until you press Raise. Money stays capped at L2.</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Action</th><th>Level</th><th>Earned so far</th><th>Change</th></tr></thead>
            <tbody>
              {data.taskTypes.map((t) => (
                <tr key={t.key}>
                  <td>{t.label}</td>
                  <td><span className={`lvl lvl-${t.level}`}>{LEVEL[t.level]}</span></td>
                  <td><EarnedCell p={data.progress?.find((x) => x.taskType === t.key)} /></td>
                  <td className="nowrap">
                    <button type="button" className="btn-mini" disabled={busy === t.key || t.level <= 1} onClick={() => setLevel(t, t.level - 1)} aria-label={`Lower ${t.label}`}>Lower</button>
                    <button type="button" className="btn-mini" disabled={busy === t.key || t.level >= t.maxLevel} onClick={() => setLevel(t, t.level + 1)} aria-label={`Raise ${t.label}`}>Raise</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {msg && <p className="error">{msg}</p>}
      </section>
      <CostPanel cost={data.cost} />
      <AdminPanel />
      <section className="panel glass-card">
        <h2>Your agents</h2>
        <div className="grid2">
          {data.agents.map((a) => (
            <div key={a.id} className="agent">
              <div className="row-between"><strong>{a.name}</strong><span className="muted small">{a.layer}</span></div>
              <p className="muted small">{a.job}</p>
              {a.usesModel && <AgentTask agent={a} />}
            </div>
          ))}
        </div>
      </section>
      <section className="panel glass-card">
        <h2>Recent tasks</h2>
        {data.tasks.length ? (
          <ul className="plain">
            {data.tasks.map((t) => (
              <li key={t.id}>
                <span className={`pill pill-${t.status}`}>{STATUS[t.status] ?? t.status}</span> <strong>{t.agentId}</strong>: {t.goal}
                {t.output && t.status === 'done' && (
                  <details className="task-output"><summary className="muted small">Result</summary><p className="output">{t.output}</p><Rate taskId={t.id} /></details>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="muted">No tasks yet. Give the agents a goal on the Today tab.</p>}
      </section>
    </div>
  );
}

/** Tools whose result is a delivery receipt from the automation layer (n8n). */
const EXTERNAL_TOOLS = new Set(['publish_post', 'send_message', 'send_email_campaign', 'spend_money']);

/** Shows what actually happened ("Posted on LinkedIn: https://…"), with https links clickable. */
function Receipt({ text }: { text: string }) {
  const parts = text.split(/(https:\/\/[^\s]+)/g);
  return (
    <span className="receipt">
      {' → '}
      {parts.map((p, i) =>
        p.startsWith('https://') ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p}</a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </span>
  );
}

function Activity() {
  const { data, error } = useLoad<{ events: AuditEvent[] }>('/api/activity');
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner label="Loading activity…" />;
  return (
    <section className="panel glass-card">
      <h2>Activity</h2>
      <p className="muted small">Every action and who approved it. This log cannot be edited.</p>
      <ul className="plain activity">
        {data.events.map((e) => (
          <li key={e.id}>
            <span className="muted small">{new Date(e.at).toLocaleString()}</span>
            <span>
              <strong>{e.actor}</strong> {e.action === 'tool.recorded' ? 'recorded (not sent)' : e.action.replace('.', ' ')}
              {typeof e.detail.summary === 'string' ? `: ${e.detail.summary}` : typeof e.detail.tool === 'string' ? `: ${e.detail.tool}` : ''}
              {typeof e.detail.error === 'string' && <span className="error-inline"> ({e.detail.error})</span>}
              {e.action === 'tool.executed' && EXTERNAL_TOOLS.has(String(e.detail.tool)) && typeof e.detail.result === 'string' && (
                <Receipt text={e.detail.result} />
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
