// CRM tab: the ads flow, from the customer's requirements to booked calls. Five steps in one place:
// 1. the brief (offer, price, audience, goal, daily budget), which the owner approves;
// 2. the Ads Agent writes this round's image and UGC video ads into the studio queue;
// 3. the studio makes them with Viewmax and the owner approves or rejects each one;
// 4. approved ads become Instagram and Facebook drafts, which the owner publishes one by one;
// 5. what each ad brought in through the funnel: leads, qualified, booked, showed, won and revenue.
// Nothing here makes, posts or spends anything by itself.
import React, { useState } from 'react';
import type { AdBrief, AdGoal, AdResult } from '../../core/adbrief';
import type { Allowance, Creative } from '../../core/creatives';
import { AgentRun, money } from './AgentRun';
import { CreativeCard } from './AdStudio';
import { Fold } from './Fold';
import { RefreshButton, useAutoRefresh } from './Refresh';
import { Spinner } from './ui';

export interface AdsView {
  brief: AdBrief; gaps: string[]; goal: string; allowance: Allowance; creatives: Creative[]; studioConnected: boolean;
  publish: { connected: boolean; provider: string | null; instagram: boolean; facebook: boolean };
  funnelOn: boolean; bioLink: string; links: Record<string, string>;
  results: { rows: AdResult[]; untracked: Omit<AdResult, 'creativeId' | 'campaign' | 'kind' | 'headline' | 'status'> };
}

type Post = (key: string, body: Record<string, unknown>, ok?: string) => Promise<boolean>;
const GOALS: [AdGoal, string][] = [['calls', 'Booked sales calls'], ['leads', 'Enquiries and leads'], ['messages', 'Messages and DMs']];
const KIND: Record<Creative['kind'], string> = { image: 'Image', video: 'Video', ugc: 'UGC video' };

export function AdsFlow({ a, currency, busy, post, reload, goApprovals, goMarketing }: { a: AdsView; currency: string; busy: string | null; post: Post; reload: () => void; goApprovals: () => void; goMarketing?: () => void }) {
  const [b, setB] = useState<AdBrief>(a.brief);
  const [assets, setAssets] = useState(a.brief.assets.join('\n'));
  const [copied, setCopied] = useState('');
  const approved = a.brief.status === 'approved';
  const made = a.creatives.filter((c) => c.status === 'made').length;
  const queued = a.creatives.filter((c) => c.status === 'queued').length;
  const live = a.creatives.filter((c) => c.status === 'approved').length;
  const set = <K extends keyof AdBrief>(k: K, v: AdBrief[K]) => setB({ ...b, [k]: v });
  const body = () => ({ offer: b.offer, price: b.price, audience: b.audience, area: b.area, goal: b.goal, dailyBudget: b.dailyBudget, currency: b.currency, channels: b.channels, painPoints: b.painPoints, proof: b.proof, voice: b.voice, avoid: b.avoid, assets: assets.split(/\s+/).filter(Boolean), images: b.images, ugc: b.ugc, presenter: b.presenter });
  const copy = async (key: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 1500); } catch { /* clipboard blocked */ } };
  const step = !approved ? 'step 1: approve the brief' : made ? `${made} ad${made === 1 ? '' : 's'} waiting for your yes` : queued ? `${queued} with the studio` : live ? `${live} approved` : 'step 2: have the Ads Agent write the ads';
  const r = a.results;
  const days = b.dailyBudget * 30;
  useAutoRefresh(queued > 0, reload);

  return (
    <Fold id="appt-ads" title="Ads: from brief to booked calls" eyebrow="Requirements → Ads Agent → Viewmax → your yes → Instagram → funnel → sales → delivery" hint={step} open={!approved || made > 0}>
      <p className="muted small">Tell the Ads Agent what you sell and to whom. It writes image ads and UGC videos, the studio makes them with Viewmax, and every ad waits for your yes. Posts go out only when you press Publish, and every click lands on your qualifying page with the ad's tag, so each booking and sale traces back to the ad.</p>

      <h3>1. Your ads brief {approved ? <span className="small good">· approved</span> : <span className="small warn">· waiting for your yes</span>}</h3>
      <form className="stack-sm" onSubmit={(e) => { e.preventDefault(); post('brief', { action: 'brief_save', brief: body() }, 'Brief saved. Approve it when it is right.'); }}>
        <div className="grid2">
          <label className="field"><span>What you're selling</span><input value={b.offer} maxLength={300} onChange={(e) => set('offer', e.target.value)} placeholder="e.g. Done-for-you Meta ads and booking funnel" /></label>
          <label className="field"><span>Price <span className="muted small">· or "from …"</span></span><input value={b.price} maxLength={120} onChange={(e) => set('price', e.target.value)} placeholder="e.g. from $1,500 a month" /></label>
          <label className="field"><span>Who it's for</span><textarea rows={2} value={b.audience} maxLength={400} onChange={(e) => set('audience', e.target.value)} placeholder="Who buys it and what they want" /></label>
          <label className="field"><span>Where they are</span><input value={b.area} maxLength={120} onChange={(e) => set('area', e.target.value)} placeholder="A city, a country, or online anywhere" /></label>
          <label className="field"><span>What the ads should get</span><select value={b.goal} onChange={(e) => set('goal', e.target.value as AdGoal)}>{GOALS.map(([g, l]) => <option key={g} value={g}>{l}</option>)}</select></label>
          <label className="field"><span>Daily ad budget ({b.currency}) <span className="muted small">· about {money(days, b.currency)} a month</span></span><input type="number" min={1} step={1} value={b.dailyBudget} onChange={(e) => set('dailyBudget', Number(e.target.value))} /></label>
          <label className="field"><span>What they struggle with <span className="muted small">· optional</span></span><textarea rows={2} value={b.painPoints} maxLength={400} onChange={(e) => set('painPoints', e.target.value)} /></label>
          <label className="field"><span>Proof you can stand behind <span className="muted small">· optional; the agent uses nothing else</span></span><textarea rows={2} value={b.proof} maxLength={400} onChange={(e) => set('proof', e.target.value)} placeholder="Real reviews, years in business, client names you may use" /></label>
          <label className="field"><span>Voice <span className="muted small">· optional</span></span><input value={b.voice} maxLength={300} onChange={(e) => set('voice', e.target.value)} /></label>
          <label className="field"><span>Never say or show <span className="muted small">· optional</span></span><input value={b.avoid} maxLength={300} onChange={(e) => set('avoid', e.target.value)} /></label>
          <label className="field"><span>Image ads this round</span><input type="number" min={0} max={6} value={b.images} onChange={(e) => set('images', Number(e.target.value))} /></label>
          <label className="field"><span>UGC videos this round <span className="muted small">· a presenter talks to camera</span></span><input type="number" min={0} max={3} value={b.ugc} onChange={(e) => set('ugc', Number(e.target.value))} /></label>
          {b.ugc > 0 && <label className="field"><span>Who presents the videos</span><input value={b.presenter} maxLength={200} onChange={(e) => set('presenter', e.target.value)} placeholder="e.g. a business owner in their 40s, in a small office" /></label>}
          <label className="field"><span>Where they run</span>
            <span className="row-start">{(['instagram', 'facebook'] as const).map((ch) => (
              <label key={ch} className="check small"><input type="checkbox" checked={b.channels.includes(ch)} onChange={(e) => set('channels', e.target.checked ? [...b.channels, ch] : b.channels.filter((x) => x !== ch))} /> {ch === 'instagram' ? 'Instagram' : 'Facebook'}</label>
            ))}</span>
          </label>
          <label className="field"><span>Your own photos or videos <span className="muted small">· optional, links, one per line</span></span><textarea rows={2} value={assets} onChange={(e) => setAssets(e.target.value)} placeholder="https://" /></label>
        </div>
        {a.gaps.length > 0 && <ul className="small warn">{a.gaps.map((g) => <li key={g}>{g}</li>)}</ul>}
        <div className="row-end">
          <button type="submit" className="btn-ghost" disabled={!!busy}>{busy === 'brief' ? <Spinner label="Saving…" /> : 'Save brief'}</button>
          <button type="button" className="btn-primary" disabled={!!busy} onClick={() => post('approve', { action: 'brief_approve', brief: body() }, 'Brief approved. The Ads Agent can write this round.')}>
            {busy === 'approve' ? <Spinner label="Approving…" /> : approved ? 'Save and approve again' : 'Approve brief'}
          </button>
        </div>
      </form>

      <h3>2. The Ads Agent writes this round</h3>
      {!approved ? <p className="muted small">Approve the brief first. The agent works only from what you approved.</p> : (
        <>
          <p className="muted small">{a.allowance.images >= 9999 ? 'No monthly limit on the SIXXAB admin workspace.' : a.allowance.planName ? `This month: ${a.allowance.usedImages} of ${a.allowance.images} images and ${a.allowance.usedVideos} of ${a.allowance.videos} videos used on the ${a.allowance.planName} plan. A UGC video counts as a video.` : 'Pick a marketing plan on the Marketing tab first; ads come out of its monthly images and videos.'}</p>
          {a.goal && a.allowance.planName && <AgentRun agentId="ads-agent" goal={a.goal} label={`Write ${b.images} image ad${b.images === 1 ? '' : 's'} and ${b.ugc} UGC video${b.ugc === 1 ? '' : 's'}`} emptyText="This month's images and videos are all queued. More come on the 1st." goApprovals={goApprovals} onDone={reload} />}
        </>
      )}

      <div className="row-between"><h3>3. The studio makes them with Viewmax; you approve each one</h3><RefreshButton reload={reload} /></div>
      <p className="muted small">{a.studioConnected
        ? `Queued ads wait here until a studio run makes them with Viewmax: images on Nano Banana 2 (about 2 credits each) and UGC videos on MiniMax H3 Max (about 14 credits for 10 seconds). Each finished ad shows up here for your yes.${queued ? ` ${queued} waiting for the studio; this list checks for them every minute.` : ''}`
        : 'The studio is not connected yet, so queued ads wait here. Once it is, it makes images on Nano Banana 2 (about 2 Viewmax credits each) and UGC videos on MiniMax H3 Max (about 14 credits for 10 seconds).'}</p>
      {a.creatives.length === 0 ? <p className="muted small">No ads yet.</p> : (
        <div className="mk-creatives">
          {a.creatives.map((c) => (
            <CreativeCard key={c.id} c={c} busy={!!busy} decide={(id, decision) => post(`d:${id}`, { action: 'decide_ad', id, decision }, decision === 'approved' ? 'Ad approved. Nothing is posted until you publish it.' : 'Ad rejected.')}
              extra={a.links[c.id] ? <button type="button" className="btn-ghost small" onClick={() => copy(c.id, a.links[c.id])}>{copied === c.id ? 'Copied' : 'Copy tracked link for Ads Manager'}</button> : null} />
          ))}
        </div>
      )}

      <h3>4. Post to Instagram and Facebook</h3>
      <ul className="small stack-sm">
        <li>{a.publish.connected
          ? (a.publish.instagram ? 'Your Instagram is connected. Approved ads become posts you send now or schedule on the Marketing tab.' : 'Connect your Instagram on the Marketing tab, then approved ads become posts you send now or schedule.')
          : 'Publishing is not connected yet. Once it is, approved ads become Instagram posts that you send now or schedule on the Marketing tab.'}</li>
        <li>Instagram captions can't hold a link, so put this in your Instagram bio: {a.bioLink ? <><code>{a.bioLink}</code> <button type="button" className="btn-ghost small" onClick={() => copy('bio', a.bioLink)}>{copied === 'bio' ? 'Copied' : 'Copy'}</button></> : 'your funnel link, once the funnel is set up.'}</li>
        <li>On Facebook the booking link goes at the end of each post{a.funnelOn ? '' : ' once the funnel is switched on'}.</li>
        <li>For paid ads at {money(b.dailyBudget, b.currency)} a day, boost the post or set the ad up in Meta Ads Manager and use the ad's tracked link above as the website address. You launch and pay in Meta yourself.</li>
      </ul>
      {goMarketing && <div className="row-end"><button type="button" className="btn-ghost" onClick={goMarketing}>Open publishing on the Marketing tab</button></div>}

      <h3>5. What each ad brought in</h3>
      {r.rows.length === 0 ? <p className="muted small">Approved ads show here with their leads, bookings and sales once people come through the funnel.</p> : (
        <div className="table-wrap">
          <table className="small">
            <thead><tr><th>Ad</th><th>Leads</th><th>Qualified</th><th>Booked</th><th>Showed</th><th>Won</th><th>Revenue</th></tr></thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={x.creativeId}><td>{KIND[x.kind]} · {x.headline}</td><td>{x.leads}</td><td>{x.qualified}</td><td>{x.booked}</td><td>{x.showed}</td><td>{x.won}</td><td>{money(x.revenue, currency)}</td></tr>
              ))}
              <tr className="muted"><td>Not from a tracked ad</td><td>{r.untracked.leads}</td><td>{r.untracked.qualified}</td><td>{r.untracked.booked}</td><td>{r.untracked.showed}</td><td>{r.untracked.won}</td><td>{money(r.untracked.revenue, currency)}</td></tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">Won deals carry on below in Payments and delivery: paid in full or on a plan, then coaching, done with you or done for you with an account manager.</p>
    </Fold>
  );
}
