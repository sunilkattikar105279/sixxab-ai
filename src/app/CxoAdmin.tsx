// CxO Network console for SIXXAB admins. Each button is a person's decision for that gate: activate members, approve
// the matcher's team, send offers (they show in the member app; nothing is emailed), move engagements on, rate,
// prepare payouts, approve them, and record a payout as paid after paying outside SIXXAB. Money never runs by itself.
import React, { useEffect, useState } from 'react';
import { useLoad } from './useLoad';
import { PracticeAdmin } from './CxoPractice';
import { SignalsAdmin } from './CxoSignals';
import { money, usePost } from './AgentRun';
import { Spinner } from './ui';
import { nice, openResume, type Vocab } from './cxoShared';
import { protectedClients, ventureEligibility, type Match, type Member, type NetworkState, type RequestInput, type RoleNeed, type StaffingRequest, type Venture } from '../../core/network';
import { PLATFORMS, PLATFORM_LABEL, SHARE_PAGES, SHARE_PAGE_KEYS, applicantsByChannel, channelLabel, taggedUrl } from './cxoShare';
import { LeadDeskAdmin } from './CxoLeads';
import { applicantsByDoor, doorById } from '../../core/doors';
import type { AdminDesk } from '../../core/consulting';
import type { EngineDesk } from '../../core/engine';
import { DeliveryAdmin, EngineNumbers, LeagueAdmin, ProposalsAdmin, SchoolAdmin, ScoresAdmin, engineWaiting, type AdminLeague } from './CxoEngine';

interface AdminPayload { network: NetworkState; draft: RequestInput | null; desk: AdminDesk; inrPerUsd: number; vocab: Vocab; engine?: EngineDesk; league?: AdminLeague; alerts?: { applicationEmail: boolean } }
type Sub = 'overview' | 'leads' | 'practice' | 'signals' | 'proposals' | 'delivery' | 'members' | 'requests' | 'scores' | 'school' | 'league' | 'partners' | 'payouts' | 'credits' | 'gates' | 'share';

export function CxoAdmin({ vocab, dealId, leadDealId = null }: { vocab: Vocab; dealId: string | null; leadDealId?: string | null }) {
  const path = `/api/network?view=admin${dealId ? `&deal=${encodeURIComponent(dealId)}` : ''}${leadDealId ? `&lead=${encodeURIComponent(leadDealId)}` : ''}`;
  const { data, error, reload } = useLoad<AdminPayload>(path);
  const [sub, setSub] = useState<Sub>(dealId ? 'requests' : leadDealId ? 'leads' : 'overview');
  const { busy, msg, post } = usePost('/api/network', reload);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <Spinner label="Loading the network…" />;
  const net = data.network;
  const name = (id: string | null) => net.members.find((m) => m.id === id)?.name || 'Unknown member';
  const ctx = { net, vocab, busy, post, name, inr: data.inrPerUsd };
  const asking = (net.ventures ?? []).filter((v) => v.status === 'requested').length;
  const toAssign = data.desk?.metrics.toAssign ?? 0;
  const eng = data.engine && data.league ? { ...ctx, engine: data.engine, league: data.league } : null;
  const wait = eng ? engineWaiting(eng.engine, eng.league) : [];
  const waitFor = (s: Sub) => { const n = wait.filter((w) => w[2] === s).reduce((t, w) => t + w[1], 0); return n ? ` (${n})` : ''; };
  const SUBS: [Sub, string][] = [
    ['overview', 'Overview'], ['leads', `Consulting leads${toAssign ? ` (${toAssign})` : ''}`], ['practice', 'Practice & coaching'], ['signals', 'Signals & matches'],
    ...(eng ? [['proposals', `Proposals${waitFor('proposals')}`], ['delivery', `Delivery${waitFor('delivery')}`]] as [Sub, string][] : []),
    ['members', `Members (${net.members.length})`], ['requests', `Requests (${net.requests.length})`],
    ...(eng ? [['scores', `Scores${waitFor('scores')}`], ['school', `School${waitFor('school')}`], ['league', `League${waitFor('league')}`]] as [Sub, string][] : []),
    ['partners', `Partner businesses${asking ? ` (${asking})` : ''}`], ['payouts', 'Payouts'], ['credits', 'Credits'], ['gates', 'Approval gates'], ['share', 'Share links'],
  ];
  return (
    <div className="stack">
      <nav className="app-tabs" aria-label="Network admin" style={{ padding: 0 }}>
        {SUBS.map(([k, l]) => <button key={k} type="button" className={sub === k ? 'app-tab on' : 'app-tab'} onClick={() => setSub(k)}>{l}</button>)}
      </nav>
      {msg && <p className="error">{msg}</p>}
      {sub === 'overview' && <Overview {...ctx} go={setSub} toAssign={toAssign} queued={data.desk?.queue.length ?? 0} engineWait={wait as [string, number, Sub][]} emailOff={data.alerts?.applicationEmail === false} />}
      {sub === 'overview' && eng && <EngineNumbers numbers={eng.league.numbers} />}
      {sub === 'proposals' && eng && <ProposalsAdmin {...eng} />}
      {sub === 'delivery' && eng && <DeliveryAdmin {...eng} />}
      {sub === 'scores' && eng && <ScoresAdmin {...eng} />}
      {sub === 'school' && eng && <SchoolAdmin {...eng} />}
      {sub === 'league' && eng && <LeagueAdmin {...eng} />}
      {sub === 'leads' && data.desk && <LeadDeskAdmin desk={data.desk} net={net} vocab={vocab} busy={busy} post={post} name={name} focusDealId={leadDealId} />}
      {sub === 'practice' && <PracticeAdmin industries={vocab.industries} />}
      {sub === 'signals' && <SignalsAdmin />}
      {sub === 'members' && <Members {...ctx} />}
      {sub === 'requests' && <Requests {...ctx} draft={data.draft} />}
      {sub === 'payouts' && <Payouts {...ctx} />}
      {sub === 'credits' && <CreditsAdmin {...ctx} />}
      {sub === 'gates' && <Gates {...ctx} />}
      {sub === 'partners' && <Ventures {...ctx} />}
      {sub === 'share' && <ShareLinks />}
    </div>
  );
}

interface Ctx { net: NetworkState; vocab: Vocab; busy: string | null; post: (key: string, body: Record<string, unknown>) => Promise<boolean>; name: (id: string | null) => string; inr: number }

function Overview({ net, vocab, go, toAssign = 0, queued = 0, engineWait = [], emailOff = false }: Ctx & { go: (s: Sub) => void; toAssign?: number; queued?: number; engineWait?: [string, number, Sub][]; emailOff?: boolean }) {
  const waiting: [string, number, Sub][] = [
    ['consulting leads to assign', toAssign, 'leads'],
    ['new CRM deals not yet opened as consulting leads', queued, 'leads'],
    ['applications to review', net.members.filter((m) => m.status === 'applied').length, 'members'],
    ['proposed teams to approve', net.matches.filter((m) => m.status === 'proposed').length, 'requests'],
    ['approved teams without offers', net.matches.filter((m) => m.status === 'approved' && !m.offersSent).length, 'requests'],
    ['delivered engagements to pay', net.requests.filter((r) => r.status === 'delivered' && !net.payouts.some((p) => p.requestId === r.id && p.status !== 'rejected')).length, 'payouts'],
    ['payout batches to approve', net.payouts.filter((p) => p.status === 'prepared').length, 'payouts'],
    ['partner businesses to review', (net.ventures ?? []).filter((v) => v.status === 'requested').length, 'partners'],
    ...engineWait.filter((w) => w[1] > 0),
  ];
  const channels = applicantsByChannel(net.members);
  const doors = applicantsByDoor(net.members);
  const m = net.metrics;
  return (
    <>
      <section className="panel glass-card">
        <p className="eyebrow">Pilot: 10 members (5 senior, 5 emerging)</p>
        <div className="grid3">
          <div><p className="eyebrow">Active members</p><strong>{m.active} of {m.members}</strong></div>
          <div><p className="eyebrow">Staffed engagements</p><strong>{m.staffed} of {m.requests}</strong> <span className="muted small">fill rate {Math.round(m.fillRate * 100)}%</span></div>
          <div><p className="eyebrow">Contract value · SIXXAB take</p><strong>{money(m.gmvUsd)} · {money(m.takeUsd)}</strong></div>
        </div>
      </section>
      <section className="panel glass-card">
        <h2>What waits for you</h2>
        <ul className="plain">{waiting.map(([l, n, s]) => <li key={l} className="row-between"><span>{n} {l}</span>{n > 0 && <button type="button" className="btn-mini" onClick={() => go(s)}>Open</button>}</li>)}</ul>
        {emailOff && <p className="fine">Application emails are off. Add a Resend key (RESEND_API_KEY) in Vercel and redeploy, and each new application emails you. Until then, new ones show here and under Members.</p>}
      </section>
      <section className="panel glass-card">
        <div className="row-between"><h2>Where applicants came from</h2><button type="button" className="btn-mini" onClick={() => go('share')}>Share links</button></div>
        {channels.length ? (
          <div className="table-wrap"><table><thead><tr><th>Channel</th><th>Applicants</th><th>Want to be partners</th></tr></thead><tbody>
            {channels.map((c) => <tr key={c.source}><td>{channelLabel(c.source)}</td><td>{c.count}</td><td>{c.partners}</td></tr>)}
          </tbody></table></div>
        ) : <p className="muted">No applications yet. Each share link carries its channel, so this table fills in as people apply.</p>}
      </section>
      <section className="panel glass-card">
        <div className="row-between"><h2>Applicants by door</h2><a className="btn-mini" href="/cxo/doors" target="_blank" rel="noopener">Open the doors page</a></div>
        {net.members.length ? (
          <div className="table-wrap"><table><thead><tr><th>Door</th><th>Applicants</th><th>Coming back from a break</th></tr></thead><tbody>
            {doors.map((d) => <tr key={d.door}><td>{doorById(d.door)?.name ?? 'Before the doors, or not sure'}</td><td>{d.count}</td><td>{net.members.filter((x) => (x.door || 'none') === d.door && x.careerPause).length}</td></tr>)}
          </tbody></table></div>
        ) : <p className="muted">No applications yet. Each applicant can name the door they came through, so this table fills in as people apply.</p>}
      </section>
      <section className="panel glass-card">
        <h2>How the money splits</h2>
        <p className="small">SIXXAB's take: {Math.round(vocab.takeRates.sixxab * 100)}% on SIXXAB-sold work, {Math.round(vocab.takeRates.partner * 100)}% on partner work, {Math.round(vocab.takeRates.member * 100)}% on work a member brings in.
          The rest is the member pool: engagement lead {vocab.poolShares.lead}%, specialists {vocab.poolShares.specialist}%, associates {vocab.poolShares.associate}%, pod owner {vocab.poolShares.pod}%. A missing role's share spreads across the others by weight.</p>
        <p className="fine">SIXXAB bills the client and pays members in USD or INR after a person approves each payout batch. Credits are a closed loop with no cash value; a public token waits for US and India lawyers.</p>
      </section>
    </>
  );
}

function Members({ net, vocab, busy, post }: Ctx) {
  const [pod, setPod] = useState({ name: '', ownerId: '', memberIds: [] as string[] });
  const order = { applied: 0, active: 1, paused: 2, declined: 3 } as const;
  const list = [...net.members].sort((a, b) => order[a.status] - order[b.status] || a.appliedAt.localeCompare(b.appliedAt));
  const act = (m: Member, change: Record<string, unknown>) => post(`m-${m.id}`, { action: 'member_status', memberId: m.id, ...change });
  return (
    <>
      <section className="panel glass-card">
        <h2>Members</h2>
        {!list.length && <p className="muted">No applications yet. Share the network's page (/cxo) with the people you'd like in the pilot.</p>}
        <ul className="sequence">
          {list.map((m) => (
            <li key={m.id}>
              <div className="row-between">
                <div className="stack-xs"><strong>{m.name}</strong><span className="small muted">{m.email} · {m.headline || nice(m.seniority)} · {m.yearsExperience} yrs · {m.country} · {m.hoursPerWeek} h/wk{m.hourlyRateUsd ? ` · asks $${m.hourlyRateUsd}/h` : ''}{m.rating ? ` · rated ${m.rating}` : ''}{m.ref ? ` · via ${channelLabel(m.ref.source)}` : ''}{m.partnerInterest ? ' · wants to be a partner' : ''}{m.door ? ` · ${doorById(m.door)?.name ?? m.door}` : ''}{m.careerPause ? ' · back from a break' : ''}{typeof m.skillScore === 'number' ? ` · skill check ${m.skillScore}` : ''}</span></div>
                <span className={`pill ${m.status === 'active' ? 'pill-done' : m.status === 'applied' ? 'pill-awaiting_approval' : 'pill-rejected'}`}>{nice(m.status)}</span>
              </div>
              <p className="small">{m.skills.map(nice).join(', ')}{m.industries.length ? ` · ${m.industries.map(nice).join(', ')}` : ''}</p>
              {m.bio && <details className="small"><summary>About</summary><p className="prewrap">{m.bio}</p>{m.linkedin && <p><a href={m.linkedin} target="_blank" rel="noreferrer noopener">LinkedIn</a></p>}</details>}
              <div className="row-wrap" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                <label className="small">Level <select value={m.seniority} onChange={(e) => void act(m, { seniority: e.target.value })}>{vocab.seniorities.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
                <label className="small">Certification <select value={m.certification} onChange={(e) => void act(m, { certification: e.target.value })}>{vocab.certifications.map((c) => <option key={c} value={c}>{nice(c)}</option>)}</select></label>
                <label className="small">Pod <select value={m.podId ?? ''} onChange={(e) => void act(m, { podId: e.target.value || null })}><option value="">None</option>{net.pods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                {m.resume && <button type="button" className="btn-mini" onClick={() => void openResume(m.id)}>Resume</button>}
                {m.status !== 'active' && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void act(m, { status: 'active' })}>Activate</button>}
                {m.status === 'applied' && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void act(m, { status: 'declined' })}>Decline</button>}
                {m.status === 'active' && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void act(m, { status: 'paused' })}>Pause</button>}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel glass-card">
        <h2>Pods</h2>
        <p className="muted small">A pod is a standing team under one owner (the start of the partner and, later, franchise programs). Requests can be staffed from one pod, and its owner gets the pod share.</p>
        <ul className="plain">{net.pods.map((p) => <li key={p.id}><strong>{p.name}</strong> <span className="muted small">owner {net.members.find((m) => m.id === p.ownerId)?.name ?? '?'} · {p.memberIds.length} member{p.memberIds.length === 1 ? '' : 's'}</span></li>)}</ul>
        <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('pod', { action: 'pod', pod })) setPod({ name: '', ownerId: '', memberIds: [] }); }}>
          <div className="grid2">
            <label className="field"><span>Pod name</span><input value={pod.name} onChange={(e) => setPod({ ...pod, name: e.target.value })} /></label>
            <label className="field"><span>Owner</span><select value={pod.ownerId} onChange={(e) => setPod({ ...pod, ownerId: e.target.value })}><option value="">Pick a member</option>{net.members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          </div>
          <div className="row-end"><button className="btn-ghost" disabled={!pod.name || !pod.ownerId || !!busy}>Create pod</button></div>
        </form>
      </section>
    </>
  );
}

const DEFAULT_ROLES: RoleNeed[] = [{ role: 'lead', count: 1, hoursPerWeek: 10 }, { role: 'specialist', count: 1, hoursPerWeek: 15 }, { role: 'associate', count: 2, hoursPerWeek: 20 }];

function RequestForm({ net, vocab, busy, post, draft }: Ctx & { draft: RequestInput | null }) {
  const blank = { title: '', client: '', brief: '', skills: [] as string[], industry: '', budgetUsd: 0, weeks: 4, source: 'sixxab', sourcedBy: '', podId: '', requiredCertification: 'none', regions: [] as string[], startBy: '', dealId: '' };
  const [f, setF] = useState({ ...blank, ...(draft ?? {}) } as typeof blank);
  const [roles, setRoles] = useState<RoleNeed[]>(DEFAULT_ROLES);
  useEffect(() => { if (draft) setF((cur) => ({ ...cur, ...(draft as typeof blank) })); }, [draft]);
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  const setRole = (i: number, k: keyof RoleNeed, v: number) => setRoles(roles.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <section className="panel glass-card">
      <p className="eyebrow">{draft ? 'Staff this deal' : 'New staffing request'}</p>
      <h2>{draft ? `Staff ${draft.client}` : 'Open a staffing request'}</h2>
      <p className="muted small">The matcher proposes a team as soon as you save. Members see the title and brief in their offer; the client's name stays with SIXXAB until the work starts.</p>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('request', { action: 'request', request: { ...f, roles } })) { setF(blank); setRoles(DEFAULT_ROLES); } }}>
        <div className="grid2">
          <label className="field"><span>Title members see</span><input value={f.title} onChange={(e) => set('title', e.target.value)} required maxLength={120} /></label>
          <label className="field"><span>Client (private)</span><input value={f.client} onChange={(e) => set('client', e.target.value)} maxLength={120} /></label>
          <label className="field"><span>Contract value (USD)</span><input type="number" min={0} step="0.01" value={f.budgetUsd} onChange={(e) => set('budgetUsd', Number(e.target.value))} required /></label>
          <label className="field"><span>Weeks</span><input type="number" min={1} max={104} value={f.weeks} onChange={(e) => set('weeks', Number(e.target.value))} /></label>
          <label className="field"><span>Who brought it in</span><select value={f.source} onChange={(e) => set('source', e.target.value)}><option value="sixxab">SIXXAB ({Math.round(vocab.takeRates.sixxab * 100)}% take)</option><option value="partner">A partner ({Math.round(vocab.takeRates.partner * 100)}%)</option><option value="member">A member ({Math.round(vocab.takeRates.member * 100)}%)</option></select></label>
          {f.source === 'member' && <label className="field"><span>Member who brought it</span><select value={f.sourcedBy} onChange={(e) => set('sourcedBy', e.target.value)}><option value="">Pick a member</option>{net.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
          <label className="field"><span>Industry</span><select value={f.industry} onChange={(e) => set('industry', e.target.value)}><option value="">Any</option>{vocab.industries.map((i) => <option key={i} value={i}>{nice(i)}</option>)}</select></label>
          <label className="field"><span>Certification needed</span><select value={f.requiredCertification} onChange={(e) => set('requiredCertification', e.target.value)}>{vocab.certifications.map((c) => <option key={c} value={c}>{nice(c)}</option>)}</select></label>
          <label className="field"><span>Staff from a pod</span><select value={f.podId} onChange={(e) => set('podId', e.target.value)}><option value="">Whole network</option>{net.pods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="field"><span>Start by</span><input type="date" value={f.startBy} onChange={(e) => set('startBy', e.target.value)} /></label>
        </div>
        <label className="field"><span>Brief members see</span><textarea rows={4} value={f.brief} onChange={(e) => set('brief', e.target.value)} maxLength={2000} /></label>
        <div className="field"><span>Skills needed</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{vocab.skills.map((s) => { const on = f.skills.includes(s); return <button key={s} type="button" className={on ? 'pill pill-done' : 'pill'} style={{ border: 0, cursor: 'pointer', minHeight: 32 }} aria-pressed={on} onClick={() => set('skills', on ? f.skills.filter((x) => x !== s) : [...f.skills, s])}>{nice(s)}</button>; })}</div>
        </div>
        <div className="field"><span>Regions (leave empty for any)</span>
          <div style={{ display: 'flex', gap: 12 }}>{['US', 'IN'].map((r) => <label key={r} className="check"><input type="checkbox" checked={f.regions.includes(r)} onChange={(e) => set('regions', e.target.checked ? [...f.regions, r] : f.regions.filter((x) => x !== r))} /> {r === 'US' ? 'United States' : 'India'}</label>)}</div>
        </div>
        <div className="field"><span>Team shape</span>
          <div className="table-wrap"><table><thead><tr><th>Role</th><th>People</th><th>Hours a week each</th></tr></thead><tbody>
            {roles.map((r, i) => <tr key={r.role}><td>{nice(r.role)}</td><td><input type="number" min={0} max={10} value={r.count} onChange={(e) => setRole(i, 'count', Number(e.target.value))} style={{ width: 70 }} /></td><td><input type="number" min={1} max={60} value={r.hoursPerWeek} onChange={(e) => setRole(i, 'hoursPerWeek', Number(e.target.value))} style={{ width: 70 }} /></td></tr>)}
          </tbody></table></div>
        </div>
        <div className="row-end"><button className="btn-primary" disabled={busy === 'request'}>{busy === 'request' ? 'Matching…' : 'Save and propose a team'}</button></div>
      </form>
    </section>
  );
}

const STATUS_PILL: Record<string, string> = { open: '', proposed: 'pill-awaiting_approval', offered: 'pill-awaiting_approval', staffed: 'pill-done', active: 'pill-done', delivered: 'pill-done', closed: '', cancelled: 'pill-rejected' };

function Requests(props: Ctx & { draft: RequestInput | null }) {
  const { net } = props;
  const list = [...net.requests].reverse();
  return (
    <>
      <RequestForm {...props} />
      {list.map((r) => <RequestCard key={r.id} {...props} r={r} match={[...net.matches].reverse().find((m) => m.requestId === r.id) ?? null} />)}
    </>
  );
}

function RequestCard({ net, busy, post, name, r, match }: Ctx & { r: StaffingRequest; match: Match | null }) {
  const offers = net.offers.filter((o) => o.requestId === r.id);
  const [scores, setScores] = useState<Record<string, number>>({});
  const accepted = offers.filter((o) => o.status === 'accepted');
  const rated = new Set(net.ratings.filter((x) => x.requestId === r.id).map((x) => x.memberId));
  const move = (status: string, label: string) => <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`s-${r.id}`, { action: 'request_status', requestId: r.id, status })}>{label}</button>;
  return (
    <section className="panel glass-card">
      <div className="row-between"><h3>{r.title}</h3><span className={`pill ${STATUS_PILL[r.status] ?? ''}`}>{nice(r.status)}</span></div>
      <p className="small muted">{r.client || 'No client named'} · {money(r.budgetUsd)} · {r.weeks} weeks · {nice(r.source)}-sourced{r.dealId ? ' · from the CRM' : ''}{r.requiredCertification !== 'none' ? ` · needs ${r.requiredCertification}` : ''}</p>
      {match && (
        <>
          <p className="sub">Proposed team {match.status !== 'proposed' && <span className="muted small">· {nice(match.status)}{match.decidedBy === 'network-matcher' ? ' at L3' : ''}</span>}</p>
          <ul className="plain small">
            {match.team.map((s) => {
              const o = offers.find((x) => x.memberId === s.memberId && x.matchId === match.id);
              return <li key={s.memberId}><strong>{name(s.memberId)}</strong> · {nice(s.role)} · {s.hoursPerWeek} h/wk · score {s.score}{o ? ` · offer ${o.status === 'sent' ? 'waiting' : o.status} (${money(o.payUsd)})` : ''}<br /><span className="muted">{s.reasons.join(' · ')}</span></li>;
            })}
          </ul>
          {match.gaps.length > 0 && <p className="notice small">{match.gaps.join('. ')}. Activate more members or change the team shape, then rematch.</p>}
        </>
      )}
      <div className="row-end">
        {match?.status === 'proposed' && <>
          <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => void post(`d-${match.id}`, { action: 'match_decision', matchId: match.id, approve: false })}>Reject team</button>
          <button type="button" className="btn-primary" disabled={!!busy || !match.team.length} onClick={() => void post(`d-${match.id}`, { action: 'match_decision', matchId: match.id, approve: true })}>Approve team</button>
        </>}
        {(r.status === 'open' || (r.status === 'proposed' && match?.status !== 'approved')) && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`rm-${r.id}`, { action: 'rematch', requestId: r.id })}>Rematch</button>}
        {match?.status === 'approved' && !match.offersSent && <button type="button" className="btn-primary" disabled={!!busy} onClick={() => void post(`o-${match.id}`, { action: 'send_offers', matchId: match.id })}>Send offers</button>}
        {r.status === 'staffed' && move('active', 'Start the work')}
        {r.status === 'active' && move('delivered', 'Client signed off')}
        {r.status === 'delivered' && move('closed', 'Close')}
        {['open', 'proposed', 'offered', 'staffed', 'active'].includes(r.status) && move('cancelled', 'Cancel')}
        {r.status === 'delivered' && !net.payouts.some((p) => p.requestId === r.id && p.status !== 'rejected') && <button type="button" className="btn-primary" disabled={!!busy} onClick={() => void post(`p-${r.id}`, { action: 'payout_prepare', requestId: r.id })}>Prepare payout</button>}
      </div>
      {['delivered', 'closed'].includes(r.status) && accepted.some((o) => !rated.has(o.memberId)) && (
        <div className="stack-sm">
          <p className="sub">Rate the team</p>
          {accepted.filter((o) => !rated.has(o.memberId)).map((o) => (
            <div key={o.memberId} className="row-between small">
              <span>{name(o.memberId)}</span>
              <span>
                <select value={scores[o.memberId] ?? 5} onChange={(e) => setScores({ ...scores, [o.memberId]: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}</select>
                <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`r-${o.memberId}`, { action: 'rating', requestId: r.id, memberId: o.memberId, score: scores[o.memberId] ?? 5 })}>Save rating</button>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Payouts({ net, busy, post, name, inr }: Ctx) {
  const [refs, setRefs] = useState<Record<string, string>>({});
  const title = (id: string) => net.requests.find((r) => r.id === id)?.title ?? 'Engagement';
  return (
    <section className="panel glass-card">
      <h2>Payouts</h2>
      <p className="muted small">Prepared from the agreed split once the client signs off. Approve a batch, pay it outside SIXXAB (bank, Wise or payroll), then record the reference here. Rupee amounts use {inr} INR per USD.</p>
      {!net.payouts.length && <p className="muted">No payout batches yet.</p>}
      <ul className="sequence">
        {[...net.payouts].reverse().map((b) => (
          <li key={b.id}>
            <div className="row-between"><strong>{title(b.requestId)}</strong><span className={`pill ${b.status === 'paid' ? 'pill-done' : b.status === 'rejected' ? 'pill-rejected' : 'pill-awaiting_approval'}`}>{nice(b.status)}</span></div>
            <div className="table-wrap"><table><thead><tr><th>Payee</th><th>Role</th><th>Amount</th></tr></thead><tbody>
              {b.lines.map((l, i) => <tr key={i}><td>{name(l.memberId)}</td><td>{nice(l.role)}</td><td>{money(l.cents / 100)}{l.currency === 'INR' ? ` (${money(l.localAmount, 'INR')})` : ''}</td></tr>)}
              <tr><td>SIXXAB</td><td>Take</td><td>{money(b.takeCents / 100)}</td></tr>
            </tbody></table></div>
            {b.paidRef && <p className="small muted">Paid · {b.paidRef}</p>}
            <div className="row-end">
              {b.status === 'prepared' && <>
                <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => void post(`pd-${b.id}`, { action: 'payout_decision', batchId: b.id, approve: false })}>Reject</button>
                <button type="button" className="btn-primary" disabled={!!busy} onClick={() => void post(`pd-${b.id}`, { action: 'payout_decision', batchId: b.id, approve: true })}>Approve batch</button>
              </>}
              {b.status === 'approved' && <>
                <input placeholder="Payment reference" value={refs[b.id] ?? ''} onChange={(e) => setRefs({ ...refs, [b.id]: e.target.value })} />
                <button type="button" className="btn-mini" disabled={!!busy || !(refs[b.id] ?? '').trim()} onClick={() => void post(`pp-${b.id}`, { action: 'payout_paid', batchId: b.id, reference: refs[b.id] })}>I paid this</button>
              </>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CreditsAdmin({ net, vocab, busy, post, name }: Ctx) {
  const [f, setF] = useState({ memberId: '', amount: 50, kind: 'bonus', note: '' });
  const bal = (id: string) => net.ledger.reduce((n, e) => n + (e.credit === `member:${id}` ? e.amount : 0) - (e.debit === `member:${id}` ? e.amount : 0), 0);
  return (
    <section className="panel glass-card">
      <h2>SIXXAB Credits</h2>
      <p className="muted small">Closed loop: whole Credits, at most {vocab.monthlyCreditCap} earned per member per month, never below zero, no transfers between members, no cash-out. A redemption uses Credits inside SIXXAB.</p>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('credit', { action: 'credit', ...f })) setF({ ...f, note: '' }); }}>
        <div className="grid2">
          <label className="field"><span>Member</span><select value={f.memberId} onChange={(e) => setF({ ...f, memberId: e.target.value })} required><option value="">Pick a member</option>{net.members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name} ({bal(m.id)})</option>)}</select></label>
          <label className="field"><span>Kind</span><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{vocab.creditKinds.map((k) => <option key={k} value={k}>{nice(k)}</option>)}</select></label>
          <label className="field"><span>Credits</span><input type="number" step={1} value={f.amount} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} /></label>
          <label className="field"><span>Note</span><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={200} /></label>
        </div>
        <div className="row-end"><button className="btn-ghost" disabled={!f.memberId || !!busy}>Record Credits</button></div>
      </form>
      {net.ledger.length > 0 && (
        <div className="table-wrap"><table><thead><tr><th>Date</th><th>Member</th><th>What</th><th>Credits</th></tr></thead><tbody>
          {[...net.ledger].reverse().map((e) => <tr key={e.id}><td>{e.at.slice(0, 10)}</td><td>{name(e.memberId)}</td><td>{nice(e.kind)}{e.note ? `: ${e.note}` : ''}</td><td>{e.credit.startsWith('member:') ? '+' : '-'}{e.amount}</td></tr>)}
        </tbody></table></div>
      )}
    </section>
  );
}

function Gates({ net, busy, post }: Ctx) {
  return (
    <section className="panel glass-card">
      <h2>Approval gates</h2>
      <p className="muted small">L1: the agent drafts and a person does it. L2: the agent does it after a person approves. L3: the agent does it and you review it after. A clean run of approvals earns a proposal; only you apply it. Payouts and QA stop at L2, contracts at L1, and teams for contracts over $10,000 always wait for you.</p>
      <div className="table-wrap"><table><thead><tr><th>Gate</th><th>Level</th><th>Clean approvals</th><th></th></tr></thead><tbody>
        {net.gates.map((g) => (
          <tr key={g.key}>
            <td>{g.label}{g.proposal && <><br /><span className="small" style={{ color: 'var(--gold)' }}>Earned L{g.proposal.to}: {g.proposal.because}</span></>}</td>
            <td><span className={`lvl lvl-${g.level}`}>L{g.level}</span> <span className="muted small">max L{g.maxLevel}</span></td>
            <td>{g.approvalsToPromote ? `${g.streak} of ${g.approvalsToPromote}` : 'Stays with a person'}</td>
            <td className="nowrap">{([1, 2, 3] as const).filter((l) => l <= g.maxLevel && l !== g.level).map((l) => <button key={l} type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`g-${g.key}`, { action: 'gate', key: g.key, level: l })}>Set L{l}</button>)}</td>
          </tr>
        ))}
      </tbody></table></div>
    </section>
  );
}

/** Partner businesses: approve, decline or pause a member's own business on sixxab.ai. Each click is a person's decision. */
function Ventures({ net, busy, post, name }: Ctx) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const order: Record<Venture['status'], number> = { requested: 0, approved: 1, paused: 2, declined: 3 };
  const list = [...(net.ventures ?? [])].sort((a, b) => order[a.status] - order[b.status] || b.requestedAt.localeCompare(a.requestedAt));
  const hopefuls = net.members.filter((m) => m.partnerInterest && !(net.ventures ?? []).some((v) => v.memberId === m.id));
  const decide = (v: Venture, choice: 'approve' | 'decline' | 'pause') => post(`v-${v.id}`, { action: 'venture_decision', ventureId: v.id, choice, note: notes[v.id] ?? '' });
  return (
    <>
      <section className="panel glass-card">
        <h2>Partner businesses</h2>
        <p className="muted small">A member can ask to run their own business on sixxab.ai once they're active, certified and have delivered a project. They accept the partner terms when they ask, including the non-solicit rule: clients they met through SIXXAB can't be booked as their own work here or added to their own workspace's CRM.</p>
        {!list.length && <p className="muted">No requests yet.</p>}
        <ul className="sequence">
          {list.map((v) => {
            const el = ventureEligibility(net, v.memberId);
            const prot = protectedClients(net, v.memberId);
            return (
              <li key={v.id}>
                <div className="row-between"><strong>{v.businessName}</strong><span className={`pill ${v.status === 'approved' ? 'pill-done' : v.status === 'requested' ? 'pill-awaiting_approval' : 'pill-rejected'}`}>{nice(v.status)}</span></div>
                <p className="small muted">{name(v.memberId)} · asked {v.requestedAt.slice(0, 10)} · terms {v.termsVersion}{v.orgId ? ` · opened on sixxab.ai ${v.linkedAt?.slice(0, 10) ?? ''}` : ''}</p>
                {v.summary && <p className="small prewrap">{v.summary}</p>}
                <p className="small">{el.steps.map((st) => `${st.done ? '✓' : '✗'} ${st.label}`).join(' · ')}</p>
                {prot.length > 0 && <p className="small">Protected clients: {prot.map((c) => `${c.client} (until ${c.until.slice(0, 10)})`).join(', ')}</p>}
                {v.note && <p className="small muted">Note: {v.note}</p>}
                {v.status !== 'declined' && (
                  <div className="row-wrap" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                    <input className="small" placeholder="Note to the member (optional)" value={notes[v.id] ?? ''} onChange={(e) => setNotes({ ...notes, [v.id]: e.target.value })} maxLength={300} style={{ minWidth: 220 }} />
                    {(v.status === 'requested' || v.status === 'paused') && <button type="button" className="btn-mini" disabled={!!busy || !el.eligible} onClick={() => void decide(v, 'approve')}>{v.status === 'paused' ? 'Resume' : 'Approve'}</button>}
                    {v.status === 'requested' && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void decide(v, 'decline')}>Decline</button>}
                    {v.status === 'approved' && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void decide(v, 'pause')}>Pause the link</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {hopefuls.length > 0 && (
        <section className="panel glass-card">
          <h2>Members who want to be partners</h2>
          <ul className="plain">{hopefuls.map((m) => { const el = ventureEligibility(net, m.id); return <li key={m.id} className="row-between"><span>{m.name || m.email}</span><span className="small muted">{el.steps.filter((x) => x.done).length} of 3 steps done</span></li>; })}</ul>
        </section>
      )}
    </>
  );
}

/** Ready-to-post links for each public page and platform, each tagged with its channel so applications show where they came from. */
function ShareLinks() {
  const [copied, setCopied] = useState('');
  const copy = async (url: string) => {
    try { await navigator.clipboard.writeText(url); } catch { window.prompt('Copy this link', url); }
    setCopied(url);
    setTimeout(() => setCopied(''), 2000);
  };
  return (
    <section className="panel glass-card">
      <h2>Share links</h2>
      <p className="muted small">Post these on your own accounts. Each one tells the network which channel an applicant came from (Overview shows the count). People who share from the pages' own buttons are counted separately, as shares.</p>
      {SHARE_PAGE_KEYS.map((k) => (
        <div key={k} style={{ marginTop: 18 }}>
          <h3>{SHARE_PAGES[k].label}</h3>
          <p className="small muted">{SHARE_PAGES[k].title}</p>
          <ul className="plain">
            {[...PLATFORMS, 'email' as const].map((p) => {
              const url = taggedUrl(k, p);
              return <li key={p} className="row-between" style={{ gap: 8 }}><span className="small"><strong>{PLATFORM_LABEL[p]}</strong> <span className="muted" style={{ wordBreak: 'break-all' }}>{url}</span></span><button type="button" className="btn-mini" onClick={() => void copy(url)}>{copied === url ? 'Copied' : 'Copy'}</button></li>;
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
