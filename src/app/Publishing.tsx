// Social publishing on the Marketing tab: approved ads become draft posts, one per network (by hand or with the Social
// Publisher agent), and the owner publishes each draft now, or schedules it for a time they pick. Each press is the owner's
// yes for that one post; nothing goes out otherwise. Scheduled posts wait in a queue the owner can cancel from until they go.
// Each business connects its own Instagram and LinkedIn through Composio; the SIXXAB admin can also link an Instagram account
// already connected in Composio, or an Ayrshare profile. On LinkedIn the booking link goes in the post's first comment.
import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/auth';
import type { Creative } from '../../core/creatives';
import type { Network, PublicLink, PublishingState, PublishSetup, SocialPost } from '../../core/publishing';
import { Fold } from './Fold';
import { RefreshButton, useAutoRefresh } from './Refresh';
import { Spinner } from './ui';
import { AgentRun } from './AgentRun';

// Mirrors NETWORKS in core/publishing.ts (kept here so the browser bundle takes no server code).
const NET: Record<Network, { label: string; max: number; image: boolean; video: boolean; ayrshare: boolean }> = {
  instagram: { label: 'Instagram', max: 2200, image: true, video: true, ayrshare: true },
  facebook: { label: 'Facebook Page', max: 5000, image: true, video: true, ayrshare: true },
  tiktok: { label: 'TikTok', max: 2200, image: false, video: true, ayrshare: true },
  linkedin: { label: 'LinkedIn', max: 3000, image: true, video: true, ayrshare: true },
  x: { label: 'X', max: 280, image: true, video: true, ayrshare: false },
  youtube: { label: 'YouTube Shorts', max: 5000, image: false, video: true, ayrshare: true },
  threads: { label: 'Threads', max: 500, image: true, video: true, ayrshare: true },
  google: { label: 'Google Business Profile', max: 1500, image: true, video: false, ayrshare: true },
};
const IDS = Object.keys(NET) as Network[];
// Mirrors LINK_NETWORKS in core/publishing.ts: where a link in the caption can be clicked.
const LINKABLE: Network[] = ['facebook', 'linkedin', 'x', 'threads', 'google'];
// Mirrors COMMENT_NETWORKS and COMMENT_MAX: where the link goes in the first comment instead of the caption.
const IN_COMMENT: Network[] = ['linkedin'];
const COMMENT_MAX = 1250;
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
const fits = (n: Network, kind: Creative['kind']) => (kind !== 'image' ? NET[n].video : NET[n].image);
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const caption = (c: Creative) => [c.headline, c.primaryText, c.cta].filter(Boolean).join('\n\n');
/** A datetime-local value (the browser's own time zone) for a moment. */
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const KIND: Record<Creative['kind'], string> = { image: 'image', video: 'video', ugc: 'UGC video' };

interface BusinessLink { orgId: string; name: string; link: PublicLink | null }
interface ComposioAccount { connectedAccountId: string; userId: string; status: string; alias: string; createdAt: string }
interface Props {
  publishing: PublishingState; setup: PublishSetup; linked: Network[]; link: PublicLink | null; creatives: Creative[]; goal: string;
  admin: BusinessLink[] | null; reload: () => void; goApprovals: () => void;
  /** The business's lead form address while the form is on; posts on LINKABLE networks can end with a tracked link to it. */
  leadFormUrl?: string | null;
  /** The appointments funnel's booking page while it is on; it takes the click instead of the lead form. */
  bookingUrl?: string | null;
  /** Where the Composio page sends the owner back to: this workspace, or the standalone marketing app. */
  app?: 'workspace' | 'marketing';
}

const CONNECT: Record<'instagram' | 'linkedin', string> = {
  instagram: "Connect your Instagram to publish from here. It must be an Instagram Business or Creator account. You'll sign in on Instagram's own page through Composio, and come back here.",
  linkedin: "Connect your LinkedIn to publish from here. Posts go to your personal profile; company pages aren't supported yet. You'll sign in on LinkedIn's own page through Composio, and come back here.",
};

/** The owner's own Instagram or LinkedIn, connected through Composio: connect, check after coming back, or stop publishing to it. */
function ConnectAccount({ network, link, reload, app }: { network: 'instagram' | 'linkedin'; link: PublicLink | null; reload: () => void; app: 'workspace' | 'marketing' }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const checked = useRef(false);
  const handle = link?.provider === 'composio' ? link.channels[network] ?? '' : '';
  const label = NET[network].label;

  async function call<T>(key: string, body: Record<string, unknown>): Promise<T | null> {
    setBusy(key); setMsg(null);
    try { return await api<T>('/api/marketing', { method: 'POST', body: JSON.stringify(body) }); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not reach Composio.'); return null; } finally { setBusy(null); }
  }
  const check = async () => { if (await call('check', { action: 'composio_check', network })) reload(); };

  // Back from the Composio page (?composio=instagram or linkedin): link the account once, then tidy the address.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (checked.current || q.get('composio') !== network) return;
    checked.current = true;
    q.delete('composio'); q.delete('status'); q.delete('connected_account_id');
    history.replaceState(null, '', `${location.pathname}${q.toString() ? `?${q}` : ''}`);
    void check();
  }, []);

  return (
    <div className="stack-sm">
      {msg && <p className="error small" role="alert">{msg}</p>}
      {handle ? (
        <div className="row-end">
          <p className="small muted" style={{ marginRight: 'auto' }}>{label}: <strong>{handle}</strong>, connected through Composio.</p>
          <button type="button" className="btn-ghost" disabled={!!busy} onClick={async () => { if (window.confirm(`Stop publishing to ${handle} on ${label} from SIXXAB? Scheduled ${label} posts will fail until you connect again.`) && await call('unlink', { action: 'composio_unlink', network })) reload(); }}>Disconnect</button>
        </div>
      ) : (
        <>
          <p className="notice">{CONNECT[network]}</p>
          <div className="row-end">
            <button type="button" className="btn-ghost" disabled={!!busy} onClick={check}>{busy === 'check' ? <Spinner label="Checking…" /> : 'I connected it, check again'}</button>
            <button type="button" className="btn-primary" disabled={!!busy} onClick={async () => { const r = await call<{ url: string }>('connect', { action: 'composio_connect', network, app }); if (r?.url?.startsWith('https://')) location.assign(r.url); }}>
              {busy === 'connect' ? <Spinner label="Opening…" /> : `Connect ${label}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function Publishing({ publishing, setup, linked, link, creatives, goal, admin, reload, goApprovals, leadFormUrl = null, bookingUrl = null, app = 'workspace' }: Props) {
  const approved = creatives.filter((c) => c.status === 'approved');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adId, setAdId] = useState('');
  const [nets, setNets] = useState<Network[]>([]);
  const [text, setText] = useState('');
  const [comment, setComment] = useState('');
  const [times, setTimes] = useState<Record<string, string>>({});
  const ad = approved.find((c) => c.id === adId) ?? null;
  const [withLink, setWithLink] = useState(true);
  const linkUrl = bookingUrl || leadFormUrl;
  const linkOn = Boolean(linkUrl) && withLink;
  // The tracked link adds two line breaks (or a space in a comment), the address and ?s=<network>&<tag of up to 12 characters>.
  const linkLen = linkUrl ? linkUrl.length + 25 : 0;
  const limit = nets.length ? Math.min(...nets.map((n) => NET[n].max - (linkOn && LINKABLE.includes(n) && !IN_COMMENT.includes(n) ? linkLen : 0))) : 0;
  const inComment = nets.some((n) => IN_COMMENT.includes(n));
  const commentLimit = COMMENT_MAX - (linkOn ? linkLen : 0);
  const captionNets = nets.filter((n) => LINKABLE.includes(n) && !IN_COMMENT.includes(n)).map((n) => NET[n].label);
  const linkWhere = [captionNets.length ? `at the end of the ${list(captionNets)} caption${captionNets.length > 1 ? 's' : ''}` : '', inComment ? 'in the first LinkedIn comment' : ''].filter(Boolean).join(', and ');

  async function post(key: string, body: Record<string, unknown>, after?: () => void) {
    setBusy(key); setMsg(null); setNotice(null);
    try {
      await api('/api/marketing', { method: 'POST', body: JSON.stringify(body) });
      after?.();
      reload();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not update publishing.'); reload(); } finally { setBusy(null); }
  }

  function pickAd(id: string) {
    setAdId(id);
    const c = approved.find((x) => x.id === id);
    setText(c ? caption(c) : '');
    setNets((c ? nets.filter((n) => fits(n, c.kind)) : []));
  }

  function publish(p: SocialPost) {
    const raw = times[p.id];
    const at = raw ? new Date(raw) : null;
    const ask = at ? `Schedule this ${NET[p.network].label} post for ${when(at.toISOString())}? It will go out publicly on your account then, unless you cancel it first.` : `Publish this ${NET[p.network].label} post now? It goes out publicly on your account.`;
    if (!window.confirm(ask)) return;
    post(`p:${p.id}`, { action: 'publish_draft', id: p.id, ...(at ? { when: at.toISOString() } : {}) }, () => {
      setNotice(at ? `Scheduled the ${NET[p.network].label} post for ${when(at.toISOString())}. It's in your queue.` : `Published the ${NET[p.network].label} post.`);
      setTimes(({ [p.id]: _done, ...rest }) => rest);
    });
  }

  function cancel(p: SocialPost) {
    if (!window.confirm(`Cancel the ${NET[p.network].label} post scheduled for ${p.scheduledFor ? when(p.scheduledFor) : 'later'}? It goes back to your drafts.`)) return;
    post(`c:${p.id}`, { action: 'cancel_post', id: p.id }, () => setNotice('Cancelled. The post is a draft again.'));
  }

  const queue = publishing.posts.filter((p) => p.status === 'scheduled' || p.status === 'sending').sort((a, b) => Date.parse(a.scheduledFor ?? '') - Date.parse(b.scheduledFor ?? ''));
  const others = publishing.posts.filter((p) => p.status !== 'scheduled' && p.status !== 'sending');
  useAutoRefresh(queue.length > 0, reload);
  const minTime = localInput(new Date(Date.now() + 11 * 60_000));
  const hint = !setup.connected ? `${publishing.drafts} drafts · not connected yet` : `${publishing.drafts} drafts${publishing.scheduled ? ` · ${publishing.scheduled} scheduled` : ''} · ${publishing.sent} out${publishing.failed ? ` · ${publishing.failed} failed` : ''}`;

  return (
    <Fold id="mk-publish" title="Social publishing" hint={hint} open={publishing.drafts > 0 || publishing.failed > 0 || publishing.scheduled > 0}>
      <div className="row-between">
        <p className="muted small">Approved ads become posts for each network. Every post waits for you to press Publish now, or Schedule for a time you pick, and nothing goes out without it. Scheduled posts sit in your queue, where you can cancel them until they go.</p>
        <RefreshButton reload={reload} />
      </div>
      {!setup.connected ? <p className="notice">{setup.provider ? setup.note : 'Publishing to your social accounts isn\'t switched on yet. You can draft posts now; they wait here until it is.'}</p>
        : setup.provider === 'composio' ? <div className="stack-sm"><ConnectAccount network="instagram" link={link} reload={reload} app={app} /><ConnectAccount network="linkedin" link={link} reload={reload} app={app} /></div>
          : linked.length ? <p className="muted small">Linked: {linked.map((n) => NET[n].label).join(', ')}.</p>
            : <p className="notice">Your social accounts aren't linked yet. SIXXAB links them for you, and drafts wait here until then.</p>}
      {msg && <p className="error" role="alert">{msg}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}

      {!approved.length ? <p className="muted small">Approve an ad in the ad studio above to start drafting posts.</p> : (
        <>
          <AgentRun agentId="social-publisher" goal={goal} label="Have the agent draft posts" emptyText="Every approved ad has drafts. Approve more ads in the ad studio." goApprovals={goApprovals} onDone={reload} />
          <details className="mk-brief">
            <summary>Draft a post yourself</summary>
            <div className="stack-sm">
              <label className="field"><span>Ad</span>
                <select value={adId} onChange={(e) => pickAd(e.target.value)}>
                  <option value="">Pick an approved ad</option>
                  {approved.map((c) => <option key={c.id} value={c.id}>{c.kind === 'image' ? 'Image' : c.kind === 'ugc' ? 'UGC video' : 'Video'} · {c.headline || c.brief.slice(0, 50)}</option>)}
                </select>
              </label>
              {ad && (
                <>
                  <fieldset className="mk-nets">
                    <legend className="small">Networks</legend>
                    {IDS.filter((n) => fits(n, ad.kind)).map((n) => (
                      <label key={n} className="small"><input type="checkbox" checked={nets.includes(n)} onChange={(e) => setNets(e.target.checked ? [...nets, n] : nets.filter((x) => x !== n))} /> {NET[n].label}</label>
                    ))}
                  </fieldset>
                  <label className="field"><span>Caption{limit ? <span className="muted small"> · {text.length}/{limit}</span> : null}</span>
                    <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
                  </label>
                  {linkUrl && nets.some((n) => LINKABLE.includes(n)) && (
                    <label className="small"><input type="checkbox" checked={withLink} onChange={(e) => setWithLink(e.target.checked)} /> Add your {bookingUrl ? 'booking link' : 'lead form link'} {linkWhere}, so enquiries land in the CRM</label>
                  )}
                  {inComment && (
                    <label className="field"><span>First comment on LinkedIn{linkOn ? ', before the link' : ''} <span className="muted small"> · {comment.length}/{commentLimit}</span></span>
                      <textarea rows={2} value={comment} placeholder={linkOn ? (bookingUrl ? 'Book a call here:' : 'Get in touch here:') : 'Optional'} onChange={(e) => setComment(e.target.value)} />
                      <span className="muted small">LinkedIn shows posts with a link in them to fewer people, so the link goes in the first comment, posted right after the post.</span>
                    </label>
                  )}
                  <div className="row-end">
                    <button type="button" className="btn-primary" disabled={!!busy || !nets.length || !text.trim() || (limit > 0 && text.length > limit) || (inComment && comment.length > commentLimit)}
                      onClick={() => post('draft', { action: 'draft_posts', creativeId: ad.id, networks: nets, text, ...(inComment && comment.trim() ? { comment } : {}), leadLink: linkOn }, () => { setAdId(''); setNets([]); setText(''); setComment(''); })}>
                      {busy === 'draft' ? <Spinner label="Drafting…" /> : `Save ${nets.length > 1 ? `${nets.length} drafts` : 'draft'}`}
                    </button>
                  </div>
                </>
              )}
            </div>
          </details>
        </>
      )}

      {queue.length > 0 && (
        <div className="mk-queue">
          <h3>Queue <span className="muted small">· {queue.length} scheduled, in your time zone. Each goes out within about 15 minutes of its time.</span></h3>
          <ul className="mk-posts">
            {queue.map((p) => (
              <li key={p.id} className={`mk-post ${p.status}`}>
                <p className="eyebrow">{NET[p.network].label} · {KIND[p.kind]} · {p.status === 'sending' ? 'going out now' : `scheduled for ${p.scheduledFor ? when(p.scheduledFor) : ''}`}</p>
                <p className="small mk-post-text">{p.text}</p>
                {p.comment && <p className="small muted mk-post-text">First comment: {p.comment}</p>}
                {p.status === 'scheduled' && (
                  <div className="row-end">
                    <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => cancel(p)}>{busy === `c:${p.id}` ? <Spinner label="Cancelling…" /> : 'Cancel'}</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {others.length > 0 && (
        <ul className="mk-posts">
          {others.map((p) => {
            const ready = setup.connected && linked.includes(p.network);
            return (
              <li key={p.id} className={`mk-post ${p.status}`}>
                <p className="eyebrow">{NET[p.network].label} · {KIND[p.kind]} · {p.status === 'draft' ? 'draft, waiting for you' : p.status === 'failed' ? 'did not go out' : `published ${p.sentAt ? when(p.sentAt) : ''}${p.scheduledFor ? ' as scheduled' : ''}`}</p>
                <p className="small mk-post-text">{p.text}</p>
                {p.comment && <p className="small muted mk-post-text">First comment: {p.comment}</p>}
                {p.status === 'failed' && <p className="error small">{p.error}</p>}
                {p.status === 'sent' && p.note && <p className="notice small">{p.note}</p>}
                {p.status === 'sent' && p.postUrl.startsWith('https://') && <a className="small" href={p.postUrl} target="_blank" rel="noreferrer noopener">View the post</a>}
                {(p.status === 'draft' || p.status === 'failed') && (
                  <div className="row-end">
                    <label className="small mk-when">Schedule for (optional)
                      <input type="datetime-local" min={minTime} value={times[p.id] ?? ''} onChange={(e) => setTimes({ ...times, [p.id]: e.target.value })} disabled={!ready} />
                    </label>
                    <button type="button" className="btn-primary" disabled={!!busy || !ready} title={ready ? '' : 'Publishing for this network isn\'t linked yet'} onClick={() => publish(p)}>
                      {busy === `p:${p.id}` ? <Spinner label={times[p.id] ? 'Scheduling…' : p.kind !== 'image' ? 'Posting… a video can take a minute or two' : p.network === 'linkedin' ? 'Posting… uploading the image first' : 'Posting…'} /> : times[p.id] ? 'Schedule' : p.status === 'failed' ? 'Try again now' : 'Publish now'}
                    </button>
                    <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => post(`x:${p.id}`, { action: 'discard_post', id: p.id })}>Discard</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {admin && <LinkAccounts setup={setup} businesses={admin} reload={reload} />}
    </Fold>
  );
}

/** Admin: link a business to an Instagram account already connected in Composio, or to an Ayrshare profile. */
function LinkAccounts({ setup, businesses, reload }: { setup: PublishSetup; businesses: BusinessLink[]; reload: () => void }) {
  const [orgId, setOrgId] = useState(businesses[0]?.orgId ?? '');
  const [profileKey, setProfileKey] = useState('');
  const [nets, setNets] = useState<Network[]>([]);
  const [accounts, setAccounts] = useState<ComposioAccount[] | null>(null);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const current = businesses.find((b) => b.orgId === orgId) ?? null;

  async function call<T>(key: string, body: Record<string, unknown>): Promise<T | null> {
    setBusy(key); setMsg(null);
    try { return await api<T>('/api/marketing', { method: 'POST', body: JSON.stringify(body) }); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not update the link.'); return null; } finally { setBusy(null); }
  }

  async function save(link: unknown) {
    if (await call('save', { action: 'publishing_link', orgId, link })) { setProfileKey(''); setNets([]); setPick(''); reload(); }
  }

  const describe = (l: PublicLink) => `${l.provider === 'ayrshare' ? 'Ayrshare' : 'Composio'}: ${l.networks.map((n) => `${NET[n].label}${l.channels[n] ? ` ${l.channels[n]}` : ''}`).join(', ')}`;

  return (
    <div className="mk-studio-queue">
      <h3>Link social accounts <span className="muted small">· SIXXAB admin</span></h3>
      {!setup.provider ? <p className="muted small">No publishing service is connected yet, so there is nothing to link to.</p> : (
        <div className="stack-sm">
          {msg && <p className="error" role="alert">{msg}</p>}
          <label className="field"><span>Business</span>
            <select value={orgId} onChange={(e) => setOrgId(e.target.value)}>{businesses.map((b) => <option key={b.orgId} value={b.orgId}>{b.name}</option>)}</select>
          </label>
          <p className="muted small">{current?.link ? `Linked through ${describe(current.link)}.` : 'Not linked yet.'}</p>
          {setup.provider === 'ayrshare' ? (
            <>
              <label className="field"><span>Ayrshare profile key for this business</span>
                <input type="password" autoComplete="off" value={profileKey} onChange={(e) => setProfileKey(e.target.value)} />
              </label>
              <fieldset className="mk-nets">
                <legend className="small">Networks connected in that profile</legend>
                {IDS.filter((n) => NET[n].ayrshare).map((n) => (
                  <label key={n} className="small"><input type="checkbox" checked={nets.includes(n)} onChange={(e) => setNets(e.target.checked ? [...nets, n] : nets.filter((x) => x !== n))} /> {NET[n].label}</label>
                ))}
              </fieldset>
              <div className="row-end">
                {current?.link && <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => save(null)}>Unlink</button>}
                <button type="button" className="btn-primary" disabled={!!busy || profileKey.trim().length < 8 || !nets.length} onClick={() => save({ provider: 'ayrshare', profileKey: profileKey.trim(), networks: nets })}>Save link</button>
              </div>
            </>
          ) : (
            <>
              <p className="muted small">Owners connect their own Instagram under Social publishing. Here you can link an Instagram account that is already connected in your Composio project instead.</p>
              <div className="row-end">
                <button type="button" className="btn-ghost" disabled={!!busy} onClick={async () => { const r = await call<{ accounts: ComposioAccount[] }>('load', { action: 'publishing_channels' }); if (r) setAccounts(r.accounts); }}>
                  {busy === 'load' ? <Spinner label="Loading…" /> : accounts ? 'Reload Composio accounts' : 'Load Composio Instagram accounts'}
                </button>
              </div>
              {accounts && (accounts.length ? (
                <label className="field"><span>Instagram account in Composio</span>
                  <select value={pick} onChange={(e) => setPick(e.target.value)}>
                    <option value="">Pick an account</option>
                    {accounts.map((a) => <option key={a.connectedAccountId} value={a.connectedAccountId} disabled={a.status !== 'ACTIVE'}>{a.alias || a.connectedAccountId} · user {a.userId} · {a.status.toLowerCase()}</option>)}
                  </select>
                </label>
              ) : <p className="muted small">No Instagram accounts are connected in this Composio project yet.</p>)}
              <div className="row-end">
                {current?.link && <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => save(null)}>Unlink</button>}
                <button type="button" className="btn-primary" disabled={!!busy || !pick} onClick={() => save({ provider: 'composio', connectedAccountId: pick })}>{busy === 'save' ? <Spinner label="Linking…" /> : 'Save link'}</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
