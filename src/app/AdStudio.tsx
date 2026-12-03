// Ad studio on the Marketing tab: queue image, short-video and UGC video ad briefs (by hand or with the Ad Creative Producer),
// see what the studio made with Viewmax, and approve or reject each one. Approving only marks an ad ready to publish;
// nothing is posted or spent from here. The SIXXAB admin also sees the studio queue across businesses and saves results.
import React, { useState } from 'react';
import { api } from '../lib/auth';
import type { Creative, CreativeKind, CreativesState, StudioJob } from '../../core/creatives';
import { Fold } from './Fold';
import { RefreshButton, useAutoRefresh } from './Refresh';
import { Spinner } from './ui';
import { AgentRun } from './AgentRun';

const FORMATS: [string, string][] = [['4:5', 'Feed, 4:5'], ['1:1', 'Square, 1:1'], ['9:16', 'Reels and Stories, 9:16'], ['16:9', 'Wide, 16:9']];
const CTAS = ['Book now', 'Call now', 'Get a quote', 'Send a message', 'Learn more', 'Shop now'];
const MEDIA = /^https:\/\/media\.(everygen\.ai|viewmax\.io)\/[^?#]+\.(jpe?g|png|webp|mp4|mov|webm)$/i;
const STATUS: Record<Creative['status'], string> = { queued: 'waiting for the studio', made: 'ready for your yes', approved: 'approved', rejected: 'rejected', failed: 'could not be made' };
const blank = { kind: 'image', format: '4:5', brief: '', headline: '', primaryText: '', cta: 'Book now', script: '' };
export const KIND_NAME: Record<CreativeKind, string> = { image: 'Image', video: 'Video', ugc: 'UGC video' };
/** What the studio run uses for each kind, and its credits (quoted by Viewmax on 2026-12-02). */
export const STUDIO_MODEL: Record<CreativeKind, [string, number]> = { image: ['Nano Banana 2', 2], video: ['Kling 3.0 Turbo', 15], ugc: ['MiniMax H3 Max', 14] };
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** One ad with its picture or video, copy and, when it is made, Approve and Reject. */
export function CreativeCard({ c, busy, decide, extra }: { c: Creative; busy: boolean; decide: (id: string, decision: 'approved' | 'rejected') => void; extra?: React.ReactNode }) {
  return (
    <div className={`mk-creative ${c.status}`}>
      {MEDIA.test(c.mediaUrl) ? (c.kind !== 'image'
        ? <video src={c.mediaUrl} controls muted={c.kind === 'video'} playsInline preload="metadata" />
        : <img src={c.mediaUrl} alt={c.headline || 'Ad image'} loading="lazy" />)
        : <div className="mk-media-empty">{c.status === 'failed' ? c.failReason || 'The studio could not make this ad.' : 'The studio makes this next.'}</div>}
      <p className="eyebrow">{KIND_NAME[c.kind] ?? c.kind} · {c.format} · {STATUS[c.status]}</p>
      {c.headline && <strong>{c.headline}</strong>}
      {c.script && <p className="small"><em>“{c.script}”</em></p>}
      {c.primaryText && <p className="small">{c.primaryText}</p>}
      <p className="muted small">{c.cta}{c.credits ? ` · ${c.credits} credits` : ''}</p>
      {(c.status === 'made' || c.status === 'approved' || c.status === 'rejected') && (
        <div className="row-end">
          {c.status !== 'approved' && <button type="button" className="btn-primary" disabled={busy} onClick={() => decide(c.id, 'approved')}>Approve</button>}
          {c.status !== 'rejected' && <button type="button" className="btn-ghost" disabled={busy} onClick={() => decide(c.id, 'rejected')}>Reject</button>}
        </div>
      )}
      {extra}
    </div>
  );
}

interface Props { creatives: CreativesState; goal: string; admin: boolean; studio: StudioJob[] | null; reload: () => void; goApprovals: () => void }

export function AdStudio({ creatives, goal, admin, studio, reload, goApprovals }: Props) {
  const [draft, setDraft] = useState(blank);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const a = creatives.allowance;
  const unlimited = a.images >= 9999;
  useAutoRefresh(creatives.queued > 0, reload);

  async function post(key: string, body: Record<string, unknown>, after?: () => void) {
    setBusy(key); setMsg(null);
    try {
      await api('/api/marketing', { method: 'POST', body: JSON.stringify(body) });
      after?.();
      reload();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not update the ad studio.'); } finally { setBusy(null); }
  }

  const set = (k: keyof typeof blank, v: string) => setDraft({ ...draft, [k]: v, ...(k === 'kind' ? { format: v === 'image' ? '4:5' : '9:16' } : {}) });
  const hint = !a.planName ? 'pick a plan to start'
    : unlimited ? `${creatives.creatives.length} made or queued` : `${a.usedImages}/${a.images} images · ${a.usedVideos}/${a.videos} videos this month`;

  return (
    <Fold id="mk-studio" title="Ad studio" hint={hint} open={creatives.awaiting > 0 || (admin && !!studio?.length)}>
      <div className="row-between">
        <p className="muted small">Image, short-video and UGC video ads, made with Viewmax from a brief. Each one waits for your yes here, and approving it only marks it ready for publishing.{creatives.queued ? ` ${creatives.queued} waiting for the studio; this checks for them every minute.` : ''}</p>
        <RefreshButton reload={reload} />
      </div>
      {msg && <p className="error" role="alert">{msg}</p>}
      {!a.planName ? <p className="muted small">Ads come out of your plan's monthly images and videos, so pick a plan below first.</p> : (
        <>
          <p className="muted small">{unlimited ? 'No monthly limit on the SIXXAB admin workspace.' : `This month: ${a.usedImages} of ${a.images} images and ${a.usedVideos} of ${a.videos} videos on the ${a.planName} plan.`}</p>
          <AgentRun agentId="ad-creative-producer" goal={goal} label="Have the agent write this week's ads" emptyText="This month's images and videos are all queued. More come on the 1st." goApprovals={goApprovals} onDone={reload} />
          <details className="mk-brief">
            <summary>Write an ad brief yourself</summary>
            <div className="grid2">
              <label className="field"><span>Kind</span>
                <select value={draft.kind} onChange={(e) => set('kind', e.target.value)}><option value="image">Image</option><option value="video">Video, 8 seconds</option><option value="ugc">UGC video, a presenter talks to camera</option></select>
              </label>
              <label className="field"><span>Shape</span>
                <select value={draft.format} disabled={draft.kind === 'ugc'} onChange={(e) => set('format', e.target.value)}>{FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </label>
              <label className="field mk-wide"><span>What's in it<span className="muted small"> · who, what happens, the setting and mood</span></span>
                <textarea rows={3} maxLength={1200} value={draft.brief} onChange={(e) => set('brief', e.target.value)} />
              </label>
              {draft.kind === 'ugc' && (
                <label className="field mk-wide"><span>What the presenter says<span className="muted small"> · 8 to 40 words, about 15 seconds · {words(draft.script)} words</span></span>
                  <textarea rows={2} maxLength={400} value={draft.script} onChange={(e) => set('script', e.target.value)} />
                </label>
              )}
              <label className="field"><span>Headline<span className="muted small"> · up to 8 words</span></span><input maxLength={60} value={draft.headline} onChange={(e) => set('headline', e.target.value)} /></label>
              <label className="field"><span>Button</span><select value={draft.cta} onChange={(e) => set('cta', e.target.value)}>{CTAS.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="field mk-wide"><span>Ad text<span className="muted small"> · one or two sentences</span></span><textarea rows={2} maxLength={300} value={draft.primaryText} onChange={(e) => set('primaryText', e.target.value)} /></label>
            </div>
            <div className="row-end">
              <button type="button" className="btn-primary" disabled={!!busy || draft.brief.trim().length < 10 || (draft.kind === 'ugc' && (words(draft.script) < 8 || words(draft.script) > 40))} onClick={() => post('request', { action: 'request_creative', creative: draft }, () => setDraft(blank))}>
                {busy === 'request' ? <Spinner label="Queuing…" /> : 'Queue for the studio'}
              </button>
            </div>
          </details>
        </>
      )}

      {creatives.creatives.length > 0 && (
        <div className="mk-creatives">
          {creatives.creatives.map((c) => <CreativeCard key={c.id} c={c} busy={!!busy} decide={(id, decision) => post(`d:${id}`, { action: 'decide_creative', id, decision })} />)}
        </div>
      )}

      {admin && studio && (
        <div className="mk-studio-queue">
          <h3>Studio queue <span className="muted small">· {studio.length} waiting across businesses</span></h3>
          {studio.length === 0 ? <p className="muted small">Nothing waiting. Queued ads from any business show here for the studio run.</p> : (
            <ul className="mk-pays">
              {studio.map((j) => (
                <li key={j.id} className="stack-sm">
                  <span><strong>{j.business}</strong> <span className="muted small">· {KIND_NAME[j.kind] ?? j.kind} · {j.format} · {j.headline || j.brief.slice(0, 60)}</span></span>
                  <span className="muted small">{j.brief}</span>
                  {j.script && <span className="small"><em>Script: “{j.script}”</em></span>}
                  <div className="row-end">
                    <input aria-label="Finished Viewmax link" placeholder="https://media.everygen.ai/…" value={links[j.id] ?? ''} onChange={(e) => setLinks({ ...links, [j.id]: e.target.value })} />
                    <button type="button" className="btn-primary" disabled={!!busy || !MEDIA.test((links[j.id] ?? '').trim())} onClick={() => post(`s:${j.id}`, { action: 'studio_save', orgId: j.orgId, id: j.id, mediaUrl: (links[j.id] ?? '').trim(), credits: STUDIO_MODEL[j.kind][1], model: STUDIO_MODEL[j.kind][0] })}>Save</button>
                    <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => post(`s:${j.id}`, { action: 'studio_fail', orgId: j.orgId, id: j.id, reason: 'The studio could not make this one. Try a simpler brief.' })}>Couldn't make it</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Fold>
  );
}
