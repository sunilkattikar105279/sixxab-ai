// Consulting leads in the CxO Network app. Admins see every sixxab.ai CRM deal not yet opened as a consulting lead, open
// leads with the router's lane and ranked picks, and the scoreboard; each click is that gate's approval. Members see the
// leads offered to them (accept within 4 business hours), the ones they run, and can bring in a client of their own.
// Nothing here emails, texts or pays anyone.
import React, { useState } from 'react';
import { money, usePost } from './AgentRun';
import { nice, type Vocab } from './cxoShared';
import { channelLabel } from './cxoShare';
import type { AdminDesk, DeskLead, LeadInput, MemberLead, MemberLeads } from '../../core/consulting';
import type { NetworkState } from '../../core/network';

type Post = (key: string, body: Record<string, unknown>) => Promise<boolean>;

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const LANE_PILL: Record<string, string> = { self: '', agent: 'pill-awaiting_approval', pod: 'pill-done' };
const STATUS_TEXT: Record<string, string> = { new: 'Waiting for you', offered: 'Offered', accepted: 'Accepted', contacted: 'Client reached', findings: 'Findings in', selfserve: 'Self-serve', converted: 'Became a project', closed: 'Closed' };
const STATUS_PILL: Record<string, string> = { new: 'pill-awaiting_approval', offered: 'pill-awaiting_approval', accepted: 'pill-done', contacted: 'pill-done', findings: 'pill-done', selfserve: '', converted: 'pill-done', closed: 'pill-rejected' };
const CHANNEL: Record<string, string> = {
  website: 'Website form', referral: 'Referral', linkedin: 'LinkedIn', whatsapp: 'WhatsApp', 'walk-in': 'Walk-in', event: 'Event', apollo: 'Apollo',
  'web-search': 'Web search', social: 'Social media', ads: 'Ads', phone: 'Phone call', email: 'Email', other: 'Other', member: 'A member brought it', partner: 'A partner brought it',
};
const chan = (c: string) => CHANNEL[c] ?? channelLabel(c);
const label = (list: { id: string; label: string }[], id: string) => list.find((x) => x.id === id)?.label ?? nice(id);

// ---------- Admin ----------

export function LeadDeskAdmin({ desk, net, vocab, busy, post, name, focusDealId }: { desk: AdminDesk; net: NetworkState; vocab: Vocab; busy: string | null; post: Post; name: (id: string | null) => string; focusDealId: string | null }) {
  const m = desk.metrics;
  const lv = vocab.leads;
  return (
    <>
      <section className="panel glass-card">
        <p className="eyebrow">Consulting leads from every sixxab.ai channel</p>
        <div className="grid3">
          <div><p className="eyebrow">Waiting for you</p><strong>{m.toAssign}</strong> <span className="muted small">{desk.queue.length} more in the CRM</span></div>
          <div><p className="eyebrow">Offered · being assessed</p><strong>{m.offered} · {m.working}</strong>{m.overdue > 0 && <span className="small" style={{ color: 'var(--gold)' }}> {m.overdue} overdue</span>}</div>
          <div><p className="eyebrow">Became projects</p><strong>{m.converted}</strong> <span className="muted small">{Math.round(m.conversionRate * 100)}% of decided leads</span></div>
        </div>
        <p className="fine">Lanes: self-serve under {money(lv.limits.selfUnderUsd)}; agent-led with a Practitioner reviewing up to {money(lv.limits.podOverUsd)}; a Lead-certified pod partner above that, for {lv.regulated.join(', ')}, more than one site, or when the client asks for a person.
          Ranking: industry {lv.weights.industry}, response {lv.weights.response}, conversion {lv.weights.conversion}, certification {lv.weights.certification}, region {lv.weights.region}, load {lv.weights.load}, rotating among the top three.
          Members accept within {lv.sla.acceptBusinessHours} business hours, reach the client within {lv.sla.contactHours} hours and share findings within {lv.sla.findingsBusinessDays} business days; {lv.sla.missesToBench} misses in {lv.sla.missWindowDays} days take them off the rotation for {lv.sla.benchDays} days.</p>
      </section>

      <Queue desk={desk} net={net} vocab={vocab} busy={busy} post={post} focusDealId={focusDealId} />

      <section className="panel glass-card">
        <h2>Open leads</h2>
        {!desk.leads.length && <p className="muted">No consulting leads yet. Open one from the CRM deals above.</p>}
        <ul className="sequence">{desk.leads.map((l) => <LeadCard key={l.id} l={l} vocab={vocab} busy={busy} post={post} name={name} />)}</ul>
      </section>

      {(m.byChannel.length > 0 || desk.benched.length > 0) && (
        <section className="panel glass-card">
          <h2>Where leads came from</h2>
          {m.byChannel.length > 0 && (
            <div className="table-wrap"><table><thead><tr><th>Channel</th><th>Leads</th><th>Became projects</th></tr></thead><tbody>
              {m.byChannel.map((c) => <tr key={c.channel}><td>{chan(c.channel)}</td><td>{c.leads}</td><td>{c.converted}</td></tr>)}
            </tbody></table></div>
          )}
          {desk.benched.length > 0 && <p className="small">Off the rotation: {desk.benched.map((b) => `${name(b.memberId)} until ${when(b.until)} (${b.misses} misses)`).join('; ')}.</p>}
        </section>
      )}
    </>
  );
}

function Queue({ desk, net, vocab, busy, post, focusDealId }: { desk: AdminDesk; net: NetworkState; vocab: Vocab; busy: string | null; post: Post; focusDealId: string | null }) {
  const [open, setOpen] = useState<string | null>(focusDealId && desk.queue.some((q) => q.dealId === focusDealId) ? focusDealId : null);
  const [showAll, setShowAll] = useState(false);
  const list = showAll ? desk.queue : desk.queue.slice(0, 8);
  return (
    <section className="panel glass-card">
      <div className="row-between"><h2>New from the sixxab.ai CRM</h2><a className="btn-mini" href="/app?tab=crm">Open the CRM</a></div>
      <p className="muted small">Deals from the website form, calls, WhatsApp, email, chat, walk-ins, referrals, ads, LinkedIn and Apollo that aren't consulting leads yet. Opening one picks its lane and ranks who should run the assessment.</p>
      {!desk.queue.length && <p className="muted">Nothing waiting. New deals show here as they reach the CRM.</p>}
      <ul className="sequence">
        {list.map((q) => (
          <li key={q.dealId}>
            <div className="row-between">
              <div className="stack-xs"><strong>{q.company || q.name}</strong><span className="small muted">{chan(q.channel)} · {nice(q.stage)}{q.valueUsd ? ` · ${money(q.valueUsd)}` : ' · no value yet'}{q.company && q.name !== q.company ? ` · ${q.name}` : ''}</span></div>
              {open !== q.dealId && <button type="button" className="btn-mini" onClick={() => setOpen(q.dealId)}>Open as a consulting lead</button>}
            </div>
            {open === q.dealId && <LeadForm draft={q.draft} net={net} vocab={vocab} busy={busy} onCancel={() => setOpen(null)} onSave={async (lead) => { if (await post(`open-${q.dealId}`, { action: 'lead_open', lead })) setOpen(null); }} saving={busy === `open-${q.dealId}`} />}
          </li>
        ))}
      </ul>
      {desk.queue.length > list.length && <button type="button" className="btn-ghost" onClick={() => setShowAll(true)}>Show all {desk.queue.length}</button>}
    </section>
  );
}

function LeadForm({ draft, net, vocab, busy, onSave, onCancel, saving }: { draft: LeadInput; net: NetworkState; vocab: Vocab; busy: string | null; onSave: (l: LeadInput) => void; onCancel: () => void; saving: boolean }) {
  const [f, setF] = useState<LeadInput>({ ...draft, budgetUsd: draft.budgetUsd ?? 0, multiSite: false, wantsPerson: false });
  const set = (patch: Partial<LeadInput>) => setF({ ...f, ...patch });
  const lv = vocab.leads;
  const brought = f.source === 'member' || f.source === 'partner';
  return (
    <form className="form" style={{ marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <div className="grid2">
        <label className="field"><span>Client</span><input value={f.client ?? ''} onChange={(e) => set({ client: e.target.value })} /></label>
        <label className="field"><span>What they want</span><select value={f.objective} onChange={(e) => set({ objective: e.target.value })}>{lv.objectives.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
        <label className="field"><span>Budget in dollars (0 if unknown)</span><input type="number" min={0} value={f.budgetUsd ?? 0} onChange={(e) => set({ budgetUsd: Number(e.target.value) })} /></label>
        <label className="field"><span>Industry</span><select value={f.industry ?? ''} onChange={(e) => set({ industry: e.target.value })}><option value="">Not sure</option>{vocab.industries.map((i) => <option key={i} value={i}>{nice(i)}</option>)}</select></label>
        <label className="field"><span>Region</span><select value={f.region ?? ''} onChange={(e) => set({ region: e.target.value })}><option value="">Not sure</option>{lv.regions.map((r) => <option key={r} value={r}>{r === 'IN' ? 'India' : 'United States'}</option>)}</select></label>
        <label className="field"><span>Who brought it in</span><select value={f.source} onChange={(e) => set({ source: e.target.value, sourcedBy: e.target.value === 'sixxab' ? null : f.sourcedBy })}><option value="sixxab">SIXXAB</option><option value="partner">A partner</option><option value="member">A member</option></select></label>
        {brought && <label className="field"><span>Which {f.source}</span><select value={f.sourcedBy ?? ''} onChange={(e) => set({ sourcedBy: e.target.value || null })}><option value="">Pick one</option>{net.members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
      </div>
      <label className="field"><span>The problem, opportunity, cost or automation goal, in their words</span><textarea rows={3} maxLength={2000} value={f.summary ?? ''} onChange={(e) => set({ summary: e.target.value })} /></label>
      <div className="row-wrap" style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <label className="small"><input type="checkbox" checked={!!f.multiSite} onChange={(e) => set({ multiSite: e.target.checked })} /> More than one site</label>
        <label className="small"><input type="checkbox" checked={!!f.wantsPerson} onChange={(e) => set({ wantsPerson: e.target.checked })} /> The client asked for a person</label>
      </div>
      <div className="row-end">
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={!f.client || (brought && !f.sourcedBy) || !!busy}>{saving ? 'Routing…' : 'Open lead and route it'}</button>
      </div>
    </form>
  );
}

function LeadCard({ l, vocab, busy, post, name }: { l: DeskLead; vocab: Vocab; busy: string | null; post: Post; name: (id: string | null) => string }) {
  const [reason, setReason] = useState('');
  const [closing, setClosing] = useState(false);
  const [budget, setBudget] = useState(l.budgetUsd);
  const rec = l.recommendation;
  const lv = vocab.leads;
  const owner = l.assignment ? name(l.assignment.memberId) : null;
  const assign = (memberId: string | null, lane?: string) => post(`a-${l.id}`, { action: 'lead_assign', leadId: l.id, memberId, lane });
  const canConvert = ['accepted', 'contacted', 'findings', 'selfserve'].includes(l.status);
  const open = !['converted', 'closed'].includes(l.status);
  return (
    <li>
      <div className="row-between">
        <div className="stack-xs"><strong>{l.client}</strong><span className="small muted">{chan(l.channel)} · {label(lv.objectives, l.objective)} · {l.budgetUsd ? money(l.budgetUsd) : 'no budget yet'}{l.industry ? ` · ${nice(l.industry)}` : ''}{l.region ? ` · ${l.region}` : ''}{l.source !== 'sixxab' ? ` · ${l.source}-sourced by ${name(l.sourcedBy)}` : ''}</span></div>
        <span className={`pill ${STATUS_PILL[l.status]}`}>{STATUS_TEXT[l.status]}</span>
      </div>
      <p className="small"><span className={`pill ${LANE_PILL[l.lane]}`}>{label(lv.lanes, l.lane)}</span> <span className="muted">{l.laneReasons.join('; ')}</span></p>
      {l.summary && <p className="small prewrap">{l.summary}</p>}
      {l.status === 'offered' && l.assignment && <p className="small">Offered to <strong>{owner}</strong>{l.assignment.auto ? ' at L3' : ''}; they have until {when(l.assignment.acceptBy)} to accept.</p>}
      {['accepted', 'contacted', 'findings'].includes(l.status) && (
        <p className="small"><strong>{owner}</strong> runs the assessment. {l.contactedAt ? `Reached the client ${when(l.contactedAt)}.` : `Client contact due ${when(l.contactBy)}.`} {l.findingsAt ? `Findings in ${when(l.findingsAt)}.` : `Findings due ${when(l.findingsBy)}.`}
          {l.overdue && <span style={{ color: 'var(--gold)' }}> {l.overdue === 'contact' ? 'Client contact is overdue.' : 'Findings are overdue.'}</span>}</p>
      )}
      {l.findings && <details className="small" open><summary>Findings from {owner}</summary><p className="prewrap">{l.findings}</p></details>}
      {l.passed.length > 0 && open && <p className="small muted">Passed on it: {l.passed.map((id) => name(id)).join(', ')}</p>}

      {rec && open && (
        <div className="stack-xs" style={{ marginTop: 8 }}>
          {rec.ranked.length ? (
            <ul className="plain small">
              {rec.ranked.slice(0, 5).map((c) => (
                <li key={c.memberId} className="row-between" style={{ gap: 8 }}>
                  <span><strong>{name(c.memberId)}</strong> · score {c.score}{c.memberId === rec.pick ? ' · next in rotation' : ''}<br /><span className="muted">{c.reasons.join(' · ')}</span></span>
                  {l.assignment?.memberId !== c.memberId && <button type="button" className={c.memberId === rec.pick ? 'btn-primary' : 'btn-mini'} disabled={!!busy} onClick={() => void assign(c.memberId)}>{l.status === 'offered' ? 'Offer instead' : 'Offer'}</button>}
                </li>
              ))}
            </ul>
          ) : l.lane !== 'self' ? <p className="notice small">Nobody fits yet ({Object.entries(rec.left).map(([why, n]) => `${n} ${why}`).join('; ') || 'no active members'}). Certify or activate members, or send it to self-serve.</p> : null}
          <div className="row-wrap" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {l.lane === 'self' && <button type="button" className="btn-primary" disabled={!!busy} onClick={() => void assign(null, 'self')}>Send to self-serve</button>}
            {l.lane !== 'self' && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void assign(null, 'self')}>Self-serve instead</button>}
            {l.lane !== 'pod' && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void assign(null, 'pod')}>Give it to a pod partner</button>}
          </div>
        </div>
      )}

      {open && (
        <div className="row-wrap" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
          {canConvert && <>
            <label className="small">Contract value <input type="number" min={1} style={{ width: 110 }} value={budget} onChange={(e) => setBudget(Number(e.target.value))} /></label>
            <button type="button" className="btn-ghost" disabled={!!busy || budget <= 0} onClick={() => void post(`c-${l.id}`, { action: 'lead_convert', leadId: l.id, budgetUsd: budget })}>{busy === `c-${l.id}` ? 'Matching…' : 'Make it a staffing request'}</button>
          </>}
          {!closing ? <button type="button" className="btn-mini" onClick={() => setClosing(true)}>Close lead</button> : <>
            <input aria-label={`Why ${l.client} is closing`} placeholder="Why (no fit, no budget, gone quiet)" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
            <button type="button" className="btn-mini" disabled={!!busy} onClick={() => void post(`x-${l.id}`, { action: 'lead_close', leadId: l.id, reason })}>Close it</button>
          </>}
        </div>
      )}
      {l.status === 'converted' && <p className="small muted">Now a staffing request; the matcher has proposed a team under Requests.</p>}
      {l.status === 'closed' && l.closedReason && <p className="small muted">Closed: {l.closedReason}</p>}
    </li>
  );
}

// ---------- Member ----------

export function MemberLeadsPanel({ leads, vocab, reload }: { leads: MemberLeads; vocab: Vocab; reload: () => void }) {
  const { busy, msg, post } = usePost('/api/network', reload);
  const [findings, setFindings] = useState<Record<string, string>>({});
  const lv = vocab.leads;
  const card = (l: MemberLead, extra: React.ReactNode) => (
    <li key={l.id}>
      <div className="row-between"><strong>{l.client}</strong><span className={`pill ${STATUS_PILL[l.status]}`}>{l.status === 'offered' ? 'Waiting for you' : STATUS_TEXT[l.status]}</span></div>
      <p className="small muted">{label(lv.objectives, l.objective)} · {label(lv.lanes, l.lane)}{l.budgetUsd ? ` · about ${money(l.budgetUsd)}` : ''}{l.industry ? ` · ${nice(l.industry)}` : ''}{l.region ? ` · ${l.region}` : ''}</p>
      {l.summary && <p className="small prewrap">{l.summary}</p>}
      {extra}
    </li>
  );
  return (
    <>
      {msg && <p className="error">{msg}</p>}
      {leads.benchedUntil && <p className="notice">You're off the consulting-lead rotation until {when(leads.benchedUntil)} after {lv.sla.missesToBench} missed service levels. Offers already running still count.</p>}
      <section className="panel glass-card">
        <h2>Leads for you</h2>
        <p className="muted small">SIXXAB offers you a client's first assessment. Accept within {lv.sla.acceptBusinessHours} business hours or it moves to the next person; then reach the client within {lv.sla.contactHours} hours and share findings within {lv.sla.findingsBusinessDays} business days.</p>
        {!leads.offered.length && !leads.mine.length && <p className="muted">Nothing for you right now. Leads that fit your industries, certification and region show here.</p>}
        <ul className="sequence">
          {leads.offered.map((l) => card(l, (
            <>
              <p className="small">Accept by <strong>{when(l.acceptBy)}</strong>. Client contact details show once you accept.</p>
              <div className="row-end">
                <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => void post(`r-${l.id}`, { action: 'lead_reply', leadId: l.id, accept: false })}>Pass</button>
                <button type="button" className="btn-primary" disabled={!!busy} onClick={() => void post(`r-${l.id}`, { action: 'lead_reply', leadId: l.id, accept: true })}>{busy === `r-${l.id}` ? 'Saving…' : 'Accept'}</button>
              </div>
            </>
          )))}
          {leads.mine.map((l) => card(l, (
            <>
              <p className="small">Contact: <strong>{l.contact || l.client}</strong>{l.contactEmail ? ` · ${l.contactEmail}` : ''}{l.contactPhone ? ` · ${l.contactPhone}` : ''}</p>
              <p className="small">{l.status === 'accepted' ? `Reach them by ${when(l.contactBy)}.` : 'Client reached.'} Findings due {when(l.findingsBy)}.</p>
              {l.status === 'accepted' && <div className="row-end"><button type="button" className="btn-ghost" disabled={!!busy} onClick={() => void post(`u-${l.id}`, { action: 'lead_update', leadId: l.id, step: 'contacted' })}>I've reached the client</button></div>}
              {(l.status === 'accepted' || l.status === 'contacted') && (
                <form className="form" onSubmit={(e) => { e.preventDefault(); void post(`f-${l.id}`, { action: 'lead_update', leadId: l.id, step: 'findings', findings: findings[l.id] ?? '' }); }}>
                  <label className="field"><span>Findings: the problem, what it costs them today, and the options you see</span><textarea rows={4} maxLength={4000} value={findings[l.id] ?? ''} onChange={(e) => setFindings({ ...findings, [l.id]: e.target.value })} /></label>
                  <div className="row-end"><button className="btn-primary" disabled={!!busy || (findings[l.id] ?? '').trim().length < 40}>{busy === `f-${l.id}` ? 'Saving…' : 'Share findings'}</button></div>
                </form>
              )}
              {l.status === 'findings' && <p className="small muted">Findings shared. SIXXAB turns them into options for the client and a staffing request.</p>}
            </>
          )))}
        </ul>
      </section>
      {leads.canSubmit && <BringClient vocab={vocab} busy={busy} post={post} brought={leads.brought} />}
    </>
  );
}

function BringClient({ vocab, busy, post, brought }: { vocab: Vocab; busy: string | null; post: Post; brought: MemberLead[] }) {
  const blank: LeadInput = { client: '', contact: '', contactEmail: '', contactPhone: '', objective: 'problem', summary: '', budgetUsd: 0, industry: '', region: '' };
  const [f, setF] = useState<LeadInput>(blank);
  const set = (patch: Partial<LeadInput>) => setF({ ...f, ...patch });
  const lv = vocab.leads;
  return (
    <section className="panel glass-card">
      <h2>Bring in a client</h2>
      <p className="muted small">A client you know who needs help with a problem, an opportunity, costs or automation. It goes into SIXXAB's CRM as your referral, you're first in line to run the assessment if your certification fits the lane, and it counts as member-sourced work. A client SIXXAB already works with, or one you met through SIXXAB, stays SIXXAB-sourced.</p>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await post('submit', { action: 'lead_submit', lead: f })) setF(blank); }}>
        <div className="grid2">
          <label className="field"><span>Company</span><input value={f.client ?? ''} maxLength={120} onChange={(e) => set({ client: e.target.value })} /></label>
          <label className="field"><span>Contact name</span><input value={f.contact ?? ''} maxLength={120} onChange={(e) => set({ contact: e.target.value })} /></label>
          <label className="field"><span>Contact email</span><input type="email" value={f.contactEmail ?? ''} maxLength={160} onChange={(e) => set({ contactEmail: e.target.value })} /></label>
          <label className="field"><span>Contact phone</span><input value={f.contactPhone ?? ''} maxLength={40} onChange={(e) => set({ contactPhone: e.target.value })} /></label>
          <label className="field"><span>What they want</span><select value={f.objective} onChange={(e) => set({ objective: e.target.value })}>{lv.objectives.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
          <label className="field"><span>Rough budget in dollars (0 if unknown)</span><input type="number" min={0} value={f.budgetUsd ?? 0} onChange={(e) => set({ budgetUsd: Number(e.target.value) })} /></label>
          <label className="field"><span>Industry</span><select value={f.industry ?? ''} onChange={(e) => set({ industry: e.target.value })}><option value="">Not sure</option>{vocab.industries.map((i) => <option key={i} value={i}>{nice(i)}</option>)}</select></label>
          <label className="field"><span>Region</span><select value={f.region ?? ''} onChange={(e) => set({ region: e.target.value })}><option value="">Not sure</option>{lv.regions.map((r) => <option key={r} value={r}>{r === 'IN' ? 'India' : 'United States'}</option>)}</select></label>
        </div>
        <label className="field"><span>What they told you</span><textarea rows={3} maxLength={2000} value={f.summary ?? ''} onChange={(e) => set({ summary: e.target.value })} /></label>
        <p className="fine">Only share a client's details when they've agreed to hear from SIXXAB.</p>
        <div className="row-end"><button className="btn-primary" disabled={!f.client || !!busy}>{busy === 'submit' ? 'Saving…' : 'Bring them in'}</button></div>
      </form>
      {brought.length > 0 && <ul className="plain small">{brought.map((l) => <li key={l.id}><strong>{l.client}</strong> · {STATUS_TEXT[l.status]}</li>)}</ul>}
    </section>
  );
}
