// AI Marketing Agency, phase 3: publishing approved ads to social media. Instagram goes through Composio (each business
// connects its own Instagram Business or Creator account with a Composio link); Ayrshare stays as an option for the
// other networks. The Social Publisher agent (or the owner) drafts posts from approved ads; nothing leaves until the owner
// presses Publish now, or Schedule for a time they pick, on a draft. That press is their yes for that one post.
// Scheduled posts wait in SIXXAB's own queue (the owner can cancel them) and go out from the post scheduler, which a
// GitHub Actions job calls every 10 minutes, with the daily cron as a backstop. Everything is an append-only audit event;
// keys stay in env (COMPOSIO_API_KEY, optionally COMPOSIO_INSTAGRAM_AUTH_CONFIG_ID; or AYRSHARE_API_KEY).
import { newId, nowIso, type Store } from './store.js';
import { adLink, loadCreatives, type Creative } from './creatives.js';

export type Network = 'instagram' | 'facebook' | 'tiktok' | 'linkedin' | 'x' | 'youtube' | 'threads' | 'google';
export type PublishProvider = 'composio' | 'ayrshare';

interface NetworkInfo { label: string; maxChars: number; image: boolean; video: boolean; ayrshare: string | null; composio: boolean }
export const NETWORKS: Record<Network, NetworkInfo> = {
  instagram: { label: 'Instagram', maxChars: 2200, image: true, video: true, ayrshare: 'instagram', composio: true },
  facebook: { label: 'Facebook Page', maxChars: 5000, image: true, video: true, ayrshare: 'facebook', composio: false },
  tiktok: { label: 'TikTok', maxChars: 2200, image: false, video: true, ayrshare: 'tiktok', composio: false },
  linkedin: { label: 'LinkedIn', maxChars: 3000, image: true, video: true, ayrshare: 'linkedin', composio: false },
  // Ayrshare needs the business's own X developer keys for X since March 2026, so X has no publishing service here yet.
  x: { label: 'X', maxChars: 280, image: true, video: true, ayrshare: null, composio: false },
  youtube: { label: 'YouTube Shorts', maxChars: 5000, image: false, video: true, ayrshare: 'youtube', composio: false },
  threads: { label: 'Threads', maxChars: 500, image: true, video: true, ayrshare: 'threads', composio: false },
  google: { label: 'Google Business Profile', maxChars: 1500, image: true, video: false, ayrshare: 'gmb', composio: false },
};
export const NETWORK_IDS = Object.keys(NETWORKS) as Network[];

export interface PublishEnv { COMPOSIO_API_KEY?: string; COMPOSIO_INSTAGRAM_AUTH_CONFIG_ID?: string; AYRSHARE_API_KEY?: string }
export interface PublishSetup { provider: PublishProvider | null; connected: boolean; note: string }

/** Which publishing service is connected. Composio wins when both keys are set. */
export function publishSetup(env: PublishEnv): PublishSetup {
  if (env.COMPOSIO_API_KEY?.trim()) return { provider: 'composio', connected: true, note: 'Publishing to Instagram through Composio.' };
  if (env.AYRSHARE_API_KEY?.trim()) return { provider: 'ayrshare', connected: true, note: 'Publishing through Ayrshare.' };
  return { provider: null, connected: false, note: 'Publishing is not connected yet: it needs a Composio API key.' };
}

// ── Each business's link to its social accounts ─────────────────────────────────────────────────────────

/** A business's Instagram account, connected in Composio. igUserId is the Instagram professional account id posts go to. */
export interface ComposioAccount { connectedAccountId: string; userId: string; igUserId: string; username: string }
export type PublishLink =
  | { provider: 'ayrshare'; profileKey: string; networks: Network[] }
  | { provider: 'composio'; instagram: ComposioAccount };
/** What the browser may see of a link: never the Ayrshare profile key or Composio's account ids. */
export interface PublicLink { provider: PublishProvider; networks: Network[]; channels: Partial<Record<Network, string>> }

export const LINK_EVENT = 'publishing.link';

export function publicLink(link: PublishLink | null): PublicLink | null {
  if (!link) return null;
  if (link.provider === 'ayrshare') return { provider: 'ayrshare', networks: link.networks, channels: {} };
  if (link.provider === 'composio' && link.instagram) return { provider: 'composio', networks: ['instagram'], channels: { instagram: `@${link.instagram.username}` } };
  return null; // a link to a service that is no longer used (Postiz) counts as no link
}

function cleanAccount(raw: unknown): ComposioAccount {
  const r = (raw ?? {}) as Record<string, unknown>;
  const a = { connectedAccountId: String(r.connectedAccountId ?? '').trim(), userId: String(r.userId ?? '').trim(), igUserId: String(r.igUserId ?? '').trim(), username: String(r.username ?? '').trim().replace(/^@/, '') };
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(a.connectedAccountId) || !/^[A-Za-z0-9_.:@-]{1,120}$/.test(a.userId)) throw new Error("That Composio account doesn't look right");
  if (!/^\d{5,30}$/.test(a.igUserId) || !/^[A-Za-z0-9._]{1,30}$/.test(a.username)) throw new Error("Couldn't read that Instagram account's id and username");
  return a;
}

function cleanLink(raw: unknown): PublishLink | null {
  if (raw === null) return null;
  const r = (raw ?? {}) as Record<string, unknown>;
  if (r.provider === 'ayrshare') {
    const profileKey = String(r.profileKey ?? '').trim();
    if (!/^[A-Za-z0-9-]{8,80}$/.test(profileKey)) throw new Error('Paste the Ayrshare profile key for this business');
    const networks = (Array.isArray(r.networks) ? r.networks : []).filter((n): n is Network => NETWORK_IDS.includes(n as Network) && NETWORKS[n as Network].ayrshare !== null);
    if (!networks.length) throw new Error('Tick the networks linked in that Ayrshare profile');
    return { provider: 'ayrshare', profileKey, networks: [...new Set(networks)] };
  }
  if (r.provider === 'composio') return { provider: 'composio', instagram: cleanAccount(r.instagram) };
  throw new Error('Pick Composio or Ayrshare');
}

export async function setPublishLink(store: Store, orgId: string, raw: unknown, by: string): Promise<void> {
  const link = cleanLink(raw);
  const p = publicLink(link);
  const via = p?.provider === 'ayrshare' ? 'Ayrshare' : 'Composio';
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: LINK_EVENT, taskId: null, detail: { link, summary: p ? `Social accounts linked through ${via}: ${p.networks.map((n) => `${NETWORKS[n].label}${p.channels[n] ? ` ${p.channels[n]}` : ''}`).join(', ')}` : 'Social accounts unlinked' } });
}

export async function loadPublishLink(store: Store, orgId: string): Promise<PublishLink | null> {
  const last = (await store.listAuditByActions(orgId, [LINK_EVENT])).at(-1);
  const link = (last?.detail.link as PublishLink | null | undefined) ?? null;
  return publicLink(link) ? link : null;
}

/** The networks a business can post to now: linked, and supported by the connected service. */
export function linkedNetworks(link: PublishLink | null, setup: PublishSetup): Network[] {
  if (!link || !setup.connected || link.provider !== setup.provider) return [];
  return publicLink(link)?.networks ?? [];
}

// ── Composio: connecting a business's Instagram, and running Instagram tools ────────────────────────────

const COMPOSIO_API = 'https://backend.composio.dev/api';
/** The Composio user a business's connected accounts belong to: one per business. */
export const composioUser = (orgId: string) => `sixxab-${orgId}`;

async function readJsonSafe(res: Response): Promise<Record<string, unknown>> {
  try { return (await res.json()) as Record<string, unknown>; } catch { return {}; }
}

function composioError(r: Record<string, unknown>, status: number): string {
  const e = r.error;
  const msg = typeof e === 'string' ? e : e && typeof e === 'object' ? String((e as { message?: unknown }).message ?? '') : String(r.message ?? '');
  return (msg || `error ${status}`).replace(/\s+/g, ' ').slice(0, 240);
}

async function composioApi(env: PublishEnv, path: string, init: RequestInit, fetchImpl: typeof fetch, timeoutMs = 20_000): Promise<Record<string, unknown>> {
  const key = env.COMPOSIO_API_KEY?.trim();
  if (!key) throw new Error("Composio isn't connected yet");
  const res = await fetchImpl(`${COMPOSIO_API}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs), headers: { 'content-type': 'application/json', 'x-api-key': key } });
  const r = await readJsonSafe(res);
  if (!res.ok) throw new Error(`Composio: ${composioError(r, res.status)}`);
  return r;
}

/** Runs one Composio tool for a connected account and returns its data. Throws with Composio's or Instagram's message. */
export async function composioTool(env: PublishEnv, slug: string, account: Pick<ComposioAccount, 'connectedAccountId' | 'userId'>, args: Record<string, unknown>, fetchImpl: typeof fetch = fetch, timeoutMs = 30_000): Promise<Record<string, unknown>> {
  const r = await composioApi(env, `/v3.1/tools/execute/${slug}`, { method: 'POST', body: JSON.stringify({ connected_account_id: account.connectedAccountId, user_id: account.userId, arguments: args }) }, fetchImpl, timeoutMs);
  if (r.successful === false) throw new Error(`Instagram: ${composioError(r, 200)}`);
  return (r.data ?? {}) as Record<string, unknown>;
}

/** Finds a field in a tool's data, which may be wrapped once more in data or response_data. */
function pick(d: Record<string, unknown>, key: string): string {
  for (const o of [d, d.data, d.response_data] as Record<string, unknown>[]) {
    const v = o && typeof o === 'object' ? o[key] : undefined;
    if (typeof v === 'string' || typeof v === 'number') return String(v);
  }
  return '';
}

/** The Instagram auth config in Composio: COMPOSIO_INSTAGRAM_AUTH_CONFIG_ID, or the first enabled one for Instagram. */
async function instagramAuthConfig(env: PublishEnv, fetchImpl: typeof fetch): Promise<string> {
  const set = env.COMPOSIO_INSTAGRAM_AUTH_CONFIG_ID?.trim();
  if (set) return set;
  const r = await composioApi(env, '/v3/auth_configs?toolkit_slug=instagram&limit=50', { method: 'GET' }, fetchImpl);
  const items = (Array.isArray(r.items) ? r.items : []) as { id?: string; status?: string; toolkit?: { slug?: string } }[];
  const hit = items.find((c) => c.id && (c.status ?? 'ENABLED') === 'ENABLED' && (c.toolkit?.slug ?? 'instagram') === 'instagram');
  if (!hit?.id) throw new Error('Composio has no Instagram auth config yet: add one in the Composio dashboard (Auth configs, Instagram, Composio managed)');
  return hit.id;
}

/** Starts connecting a business's Instagram: a Composio page to send the owner to, which comes back to returnUrl. */
export async function composioConnectLink(env: PublishEnv, orgId: string, returnUrl: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const u = new URL(returnUrl);
  if (u.protocol !== 'https:' && u.hostname !== 'localhost') throw new Error('Connecting Instagram needs a secure connection');
  const auth = await instagramAuthConfig(env, fetchImpl);
  const r = await composioApi(env, '/v3/connected_accounts/link', { method: 'POST', body: JSON.stringify({ auth_config_id: auth, user_id: composioUser(orgId), callback_url: u.toString() }) }, fetchImpl);
  const url = String(r.redirect_url ?? '');
  if (!url.startsWith('https://')) throw new Error("Composio didn't return a link to connect Instagram");
  return url;
}

export interface ComposioInstagram { connectedAccountId: string; userId: string; status: string; alias: string; createdAt: string }

/** Instagram accounts connected in Composio: one business's (userId set), or every one in the project (admin). Newest first. */
export async function composioInstagramAccounts(env: PublishEnv, userId: string | null, fetchImpl: typeof fetch = fetch): Promise<ComposioInstagram[]> {
  const q = new URLSearchParams({ toolkit_slugs: 'instagram', limit: '100', order_by: 'created_at', order_direction: 'desc' });
  if (userId) q.set('user_ids', userId);
  const r = await composioApi(env, `/v3/connected_accounts?${q}`, { method: 'GET' }, fetchImpl);
  const items = (Array.isArray(r.items) ? r.items : []) as Record<string, unknown>[];
  return items
    .filter((a) => typeof a.id === 'string' && !a.is_disabled && ((a.toolkit as { slug?: string } | undefined)?.slug ?? 'instagram') === 'instagram')
    .map((a) => ({ connectedAccountId: String(a.id), userId: String(a.user_id ?? ''), status: String(a.status ?? ''), alias: String(a.alias ?? '').slice(0, 80), createdAt: String(a.created_at ?? '') }));
}

/** Reads the Instagram account behind a connected account: its professional account id and username. */
export async function composioAccountInfo(env: PublishEnv, a: Pick<ComposioAccount, 'connectedAccountId' | 'userId'>, fetchImpl: typeof fetch = fetch): Promise<ComposioAccount> {
  const d = await composioTool(env, 'INSTAGRAM_GET_USER_INFO', a, { ig_user_id: 'me', fields: 'id,user_id,username,account_type' }, fetchImpl);
  return cleanAccount({ ...a, igUserId: pick(d, 'user_id') || pick(d, 'id'), username: pick(d, 'username') });
}

/**
 * After the owner comes back from Composio: links the business's newest active Instagram account. Only accounts made
 * for this business's own Composio user count, so one business can never link another's account.
 */
export async function linkComposioInstagram(store: Store, orgId: string, env: PublishEnv, by: string, fetchImpl: typeof fetch = fetch): Promise<PublicLink> {
  const accounts = await composioInstagramAccounts(env, composioUser(orgId), fetchImpl);
  const active = accounts.find((a) => a.status === 'ACTIVE' && a.userId === composioUser(orgId));
  if (!active) throw new Error(accounts.length ? "Instagram isn't connected yet: finish the Composio page, then check again" : 'No Instagram account is connected yet');
  const account = await composioAccountInfo(env, active, fetchImpl);
  await setPublishLink(store, orgId, { provider: 'composio', instagram: account }, by);
  return publicLink({ provider: 'composio', instagram: account })!;
}

/** Admin: links a business to an Instagram account already connected in the Composio project. */
export async function adminLinkComposio(store: Store, orgId: string, env: PublishEnv, connectedAccountId: unknown, by: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const hit = (await composioInstagramAccounts(env, null, fetchImpl)).find((a) => a.connectedAccountId === connectedAccountId);
  if (!hit) throw new Error('Pick an Instagram account connected in Composio');
  if (hit.status !== 'ACTIVE') throw new Error(`That Instagram connection is ${hit.status.toLowerCase() || 'not active'}; reconnect it in Composio`);
  await setPublishLink(store, orgId, { provider: 'composio', instagram: await composioAccountInfo(env, hit, fetchImpl) }, by);
}

// ── Posts ───────────────────────────────────────────────────────────────────────────────────────────────

export type PostStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'discarded';
export interface SocialPost {
  id: string; creativeId: string; network: Network; text: string; kind: Creative['kind']; mediaUrl: string; headline: string;
  status: PostStatus; draftedBy: string; draftedAt: string;
  /** Who pressed Schedule, and for when: the owner's yes for this post at that time. */
  scheduledBy: string; scheduledFor: string | null;
  sentBy: string; sentAt: string | null; provider: PublishProvider | null; providerId: string; postUrl: string; error: string; attempts: number;
  /** The claim that is sending the post now (the first since it was last scheduled or failed), and when it was made. */
  claim: string; claimedAt: string | null;
}
export interface PublishingState { posts: SocialPost[]; drafts: number; scheduled: number; sent: number; failed: number }
export const POST_EVENTS = ['post.drafted', 'post.discarded', 'post.scheduled', 'post.unscheduled', 'post.claimed', 'post.sent', 'post.failed'];
/** A post still marked as going out this long after its claim has lost its sender: it may or may not be on Instagram. */
export const STUCK_MS = 15 * 60_000;
export const SCHEDULER = 'Post scheduler';

export function computePublishing(events: { action: string; at: string; actor: string; detail: Record<string, unknown> }[], now = new Date()): PublishingState {
  const map = new Map<string, SocialPost>();
  for (const e of events) {
    const d = e.detail; const id = String(d.id ?? '');
    if (e.action === 'post.drafted') {
      map.set(id, {
        id, creativeId: String(d.creativeId ?? ''), network: d.network as Network, text: String(d.text ?? ''), kind: d.kind as Creative['kind'], mediaUrl: String(d.mediaUrl ?? ''), headline: String(d.headline ?? ''),
        status: 'draft', draftedBy: e.actor, draftedAt: e.at, scheduledBy: '', scheduledFor: null,
        sentBy: '', sentAt: null, provider: null, providerId: '', postUrl: '', error: '', attempts: 0, claim: '', claimedAt: null,
      });
      continue;
    }
    const p = map.get(id);
    if (!p || p.status === 'discarded') continue;
    if (e.action === 'post.discarded') p.status = 'discarded';
    if (e.action === 'post.scheduled') Object.assign(p, { status: 'scheduled', scheduledBy: e.actor, scheduledFor: String(d.scheduledFor ?? ''), error: '', claim: '', claimedAt: null });
    if (e.action === 'post.unscheduled') Object.assign(p, { status: 'draft', scheduledBy: '', scheduledFor: null });
    if (e.action === 'post.claimed') {
      // The first claim wins. A claim long after a lost one (the post shows as failed) starts over.
      if (p.status === 'sending' && p.claimedAt && Date.parse(e.at) - Date.parse(p.claimedAt) > STUCK_MS) Object.assign(p, { claim: '', claimedAt: null });
      if (!p.claim) Object.assign(p, { status: 'sending', claim: String(d.claim ?? ''), claimedAt: e.at });
    }
    if (e.action === 'post.sent') Object.assign(p, { status: 'sent', sentBy: e.actor, sentAt: e.at, scheduledFor: (d.scheduledFor as string | null) ?? p.scheduledFor, provider: d.provider as PublishProvider, providerId: String(d.providerId ?? ''), postUrl: String(d.postUrl ?? ''), error: '' });
    if (e.action === 'post.failed') Object.assign(p, { status: 'failed', error: String(d.reason ?? ''), attempts: p.attempts + 1, claim: '', claimedAt: null });
  }
  const posts = [...map.values()].filter((p) => p.status !== 'discarded').reverse();
  for (const p of posts) {
    if (p.status === 'sending' && p.claimedAt && now.getTime() - Date.parse(p.claimedAt) > STUCK_MS) {
      Object.assign(p, { status: 'failed', error: "We couldn't confirm this post went out. Check your Instagram before trying again." });
    }
  }
  const count = (s: PostStatus) => posts.filter((p) => p.status === s).length;
  return { posts, drafts: count('draft'), scheduled: count('scheduled'), sent: count('sent'), failed: count('failed') };
}

export async function loadPublishing(store: Store, orgId: string, now = new Date()): Promise<PublishingState> {
  return computePublishing(await store.listAuditByActions(orgId, POST_EVENTS), now);
}

/** Whether an ad's media fits a network (TikTok and YouTube take video; Google takes images). */
export const fits = (network: Network, kind: Creative['kind']): boolean => (kind !== 'image' ? NETWORKS[network].video : NETWORKS[network].image);

/** Networks where a link in the caption can be clicked. Instagram, TikTok and YouTube Shorts take the link in the bio instead. */
export const LINK_NETWORKS: Network[] = ['facebook', 'linkedin', 'x', 'threads', 'google'];

/** The tracked lead form link for one post: which network it was on and a short reference to the post. */
export const postLeadLink = (formUrl: string, network: Network, postId: string) => `${formUrl}?s=${network}&p=${postId.replace(/-/g, '').slice(0, 8)}`;

/**
 * Saves one draft per network from an approved ad. Sends nothing. With leadLink (the business's lead form address), posts
 * on networks with clickable links end with a tracked link, so enquiries from that post land in the CRM marked with where
 * they came from.
 */
export async function draftPosts(store: Store, orgId: string, input: { creativeId?: unknown; networks?: unknown; text?: unknown; leadLink?: string; funnelLink?: string }, by: string): Promise<string[]> {
  const creative = (await loadCreatives(store, orgId, null)).creatives.find((c) => c.id === input.creativeId);
  if (!creative) throw new Error('Pick an ad from the ad studio');
  if (creative.status !== 'approved') throw new Error('Approve the ad in the ad studio before drafting posts');
  const networks = [...new Set((Array.isArray(input.networks) ? input.networks : [input.networks]).filter((n): n is Network => NETWORK_IDS.includes(n as Network)))];
  if (!networks.length) throw new Error('Pick at least one network');
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  if (!text) throw new Error('Write the caption');
  // The appointments funnel, when it is on, takes the click instead of the lead form, tagged with the ad so its bookings trace back to it.
  const base = input.funnelLink || input.leadLink;
  const linkFor = (n: Network, id: string) => (input.funnelLink ? adLink(input.funnelLink, creative.id, n) : postLeadLink(input.leadLink!, n, id));
  const withLink = (n: Network, id: string) => (base && LINK_NETWORKS.includes(n) && !text.includes(base) ? `${text}\n\n${linkFor(n, id)}` : text);
  const ids = networks.map(() => newId());
  networks.forEach((n, i) => {
    if (!fits(n, creative.kind)) throw new Error(`${NETWORKS[n].label} doesn't take ${creative.kind !== 'image' ? 'videos' : 'images'} here`);
    // An Instagram feed photo must be between 4:5 and 1.91:1, so a tall 9:16 image can't go there.
    if (n === 'instagram' && creative.kind === 'image' && creative.format === '9:16') throw new Error('Instagram feed posts take 4:5, 1:1 or 16:9 images, and this ad is 9:16');
    const full = withLink(n, ids[i]);
    if (full.length > NETWORKS[n].maxChars) throw new Error(`The caption is ${full.length} characters${full !== text ? (input.funnelLink ? ' with the booking link' : ' with the lead form link') : ''}; ${NETWORKS[n].label} allows ${NETWORKS[n].maxChars}`);
    if (n === 'instagram' && (full.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 30) throw new Error('Instagram allows at most 30 hashtags in a caption');
  });
  for (const [i, network] of networks.entries()) {
    const id = ids[i];
    await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'post.drafted', taskId: null, detail: { id, creativeId: creative.id, network, text: withLink(network, id), kind: creative.kind, mediaUrl: creative.mediaUrl, headline: creative.headline, summary: `Drafted a ${NETWORKS[network].label} post for the ad "${creative.headline || creative.brief.slice(0, 40)}"; waiting for the owner's yes` } });
  }
  return ids;
}

/** Drops a draft, a failed post or a scheduled one (which also takes it off the queue). */
export async function discardPost(store: Store, orgId: string, id: string, by: string): Promise<void> {
  const p = (await loadPublishing(store, orgId)).posts.find((x) => x.id === id);
  if (!p || p.status === 'sent' || p.status === 'sending') throw new Error('Only a draft, a scheduled post or one that failed can be discarded');
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'post.discarded', taskId: null, detail: { id, summary: `Discarded the ${NETWORKS[p.network].label} ${p.status === 'scheduled' ? 'scheduled post' : 'draft'}` } });
}

/** A publish time: undefined or past means now; otherwise between 10 minutes and 90 days ahead, to the second. */
export function scheduleTime(raw: unknown, now = new Date()): string | null {
  if (raw === undefined || raw === null || raw === '' || raw === 'now') return null;
  const t = new Date(String(raw));
  if (Number.isNaN(t.getTime())) throw new Error('Pick a valid time');
  const ms = t.getTime() - now.getTime();
  if (ms < 10 * 60_000) throw new Error('Pick a time at least 10 minutes from now, or post now');
  if (ms > 90 * 86_400_000) throw new Error('Pick a time within 90 days');
  return t.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

interface SendResult { providerId: string; postUrl: string }

async function sendAyrshare(env: PublishEnv, link: Extract<PublishLink, { provider: 'ayrshare' }>, p: SocialPost, fetchImpl: typeof fetch): Promise<SendResult> {
  const body: Record<string, unknown> = { post: p.text, platforms: [NETWORKS[p.network].ayrshare], mediaUrls: [p.mediaUrl], isVideo: p.kind !== 'image', idempotencyKey: p.attempts ? `${p.id}-${p.attempts}` : p.id };
  if (p.network === 'youtube') body.youTubeOptions = { title: (p.headline || p.text).slice(0, 100) };
  const res = await fetchImpl('https://api.ayrshare.com/api/post', {
    method: 'POST', signal: AbortSignal.timeout(25_000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.AYRSHARE_API_KEY!.trim()}`, 'profile-key': link.profileKey },
    body: JSON.stringify(body),
  });
  const r = await readJsonSafe(res);
  const entry = (Array.isArray(r.posts) ? r.posts[0] : r) as Record<string, unknown> | undefined;
  const errors = (entry?.errors ?? r.errors) as { message?: string }[] | undefined;
  const status = String(entry?.status ?? r.status ?? '');
  if (!res.ok || status === 'error') throw new Error(`Ayrshare: ${errors?.[0]?.message ?? `error ${res.status}`}`);
  const first = ((entry?.postIds ?? []) as { postUrl?: string }[])[0];
  return { providerId: String(entry?.id ?? r.id ?? ''), postUrl: typeof first?.postUrl === 'string' && first.postUrl.startsWith('https://') ? first.postUrl : '' };
}

/**
 * Instagram through Composio, in Instagram's two steps: a media container from the ad's link (an image, or a Reel shared
 * to the feed), then publishing it once Instagram has processed it. A video can take a minute or two.
 */
async function sendComposio(env: PublishEnv, link: Extract<PublishLink, { provider: 'composio' }>, p: SocialPost, fetchImpl: typeof fetch): Promise<SendResult> {
  const a = link.instagram;
  const video = p.kind !== 'image';
  const media = video ? { video_url: p.mediaUrl, media_type: 'REELS', share_to_feed: true } : { image_url: p.mediaUrl };
  let container: Record<string, unknown>;
  try {
    container = await composioTool(env, 'INSTAGRAM_POST_IG_USER_MEDIA', a, { ig_user_id: a.igUserId, caption: p.text, ...media }, fetchImpl, 60_000);
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Instagram did not take the ad';
    // Instagram's photo posts take JPEG; say so when the ad isn't one.
    throw new Error(!video && !/\.jpe?g$/i.test(new URL(p.mediaUrl).pathname) ? `${msg} (Instagram takes JPEG photos, and this ad isn't a JPEG)` : msg);
  }
  const creationId = pick(container, 'id');
  if (!creationId) throw new Error("Instagram didn't return a media container for the ad");
  const done = await composioTool(env, 'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH', a, { ig_user_id: a.igUserId, creation_id: creationId, max_wait_seconds: video ? 150 : 30, poll_interval_seconds: video ? 5 : 3 }, fetchImpl, video ? 200_000 : 60_000);
  const mediaId = pick(done, 'id');
  if (!mediaId) throw new Error("Instagram didn't confirm the post");
  let postUrl = '';
  try {
    const m = await composioTool(env, 'INSTAGRAM_GET_IG_MEDIA', a, { ig_media_id: mediaId, fields: 'id,permalink' }, fetchImpl, 20_000);
    const permalink = pick(m, 'permalink');
    if (/^https:\/\/(www\.)?instagram\.com\//.test(permalink)) postUrl = permalink;
  } catch { /* the post is out; only its link is missing */ }
  return { providerId: mediaId, postUrl };
}

/** Checks a post may go out now: the service is connected, its network is linked, and its ad is still approved. */
async function readyToSend(store: Store, orgId: string, p: SocialPost, env: PublishEnv): Promise<PublishLink> {
  const setup = publishSetup(env);
  if (!setup.connected) throw new Error("Publishing isn't connected yet");
  const link = await loadPublishLink(store, orgId);
  if (!linkedNetworks(link, setup).includes(p.network)) throw new Error(`${NETWORKS[p.network].label} isn't linked for this business yet`);
  const creative = (await loadCreatives(store, orgId, null)).creatives.find((c) => c.id === p.creativeId);
  if (creative?.status !== 'approved') throw new Error('The ad is no longer approved in the ad studio');
  return link!;
}

/**
 * Sends one post now. A claim comes first, so the post goes out once even if the owner's press and the scheduler meet;
 * the outcome is recorded either way, and a failure can be retried.
 */
async function sendPost(store: Store, orgId: string, p: SocialPost, link: PublishLink, env: PublishEnv, by: string, fetchImpl: typeof fetch, now: Date): Promise<SocialPost> {
  const claim = newId();
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'post.claimed', taskId: null, detail: { id: p.id, claim, summary: `Sending the ${NETWORKS[p.network].label} post for "${p.headline || 'an ad'}"` } });
  const mine = (await loadPublishing(store, orgId, now)).posts.find((x) => x.id === p.id);
  if (mine?.claim !== claim) throw new Error('This post is already going out');
  const owner = p.scheduledBy && by === SCHEDULER ? `, as ${p.scheduledBy} scheduled` : '';
  try {
    const r = link.provider === 'composio' ? await sendComposio(env, link, p, fetchImpl) : await sendAyrshare(env, link, p, fetchImpl);
    await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'post.sent', taskId: null, detail: { id: p.id, provider: link.provider, providerId: r.providerId, postUrl: r.postUrl, scheduledFor: p.scheduledFor, summary: `Published the ${NETWORKS[p.network].label} post for "${p.headline || 'an ad'}"${owner}` } });
  } catch (e) {
    const reason = (e instanceof Error ? e.message : 'The service did not take the post').slice(0, 300);
    await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'post.failed', taskId: null, detail: { id: p.id, reason, summary: `The ${NETWORKS[p.network].label} post did not go out: ${reason.slice(0, 120)}` } });
    throw new Error(reason);
  }
  return (await loadPublishing(store, orgId, now)).posts.find((x) => x.id === p.id)!;
}

/**
 * The owner's press on one draft, which is their yes for that post: Publish now sends it, Schedule puts it on the queue
 * for the time they picked (it can be cancelled until then). Either way the service must be connected, the network linked
 * and the ad still approved.
 */
export async function publishDraft(store: Store, orgId: string, id: string, rawWhen: unknown, env: PublishEnv, by: string, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<SocialPost> {
  const p = (await loadPublishing(store, orgId, now)).posts.find((x) => x.id === id);
  if (!p || (p.status !== 'draft' && p.status !== 'failed')) throw new Error('This post is not a draft');
  const link = await readyToSend(store, orgId, p, env);
  const when = scheduleTime(rawWhen, now);
  if (!when) return sendPost(store, orgId, { ...p, scheduledBy: '', scheduledFor: null }, link, env, by, fetchImpl, now);
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'post.scheduled', taskId: null, detail: { id, scheduledFor: when, summary: `Scheduled the ${NETWORKS[p.network].label} post for "${p.headline || 'an ad'}" for ${when}` } });
  return (await loadPublishing(store, orgId, now)).posts.find((x) => x.id === id)!;
}

/** Takes a scheduled post off the queue; it goes back to the drafts. */
export async function cancelScheduled(store: Store, orgId: string, id: string, by: string): Promise<void> {
  const p = (await loadPublishing(store, orgId)).posts.find((x) => x.id === id);
  if (!p || p.status !== 'scheduled') throw new Error(p?.status === 'sending' ? 'This post is going out now and can no longer be cancelled' : 'This post is not scheduled');
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'post.unscheduled', taskId: null, detail: { id, summary: `Cancelled the ${NETWORKS[p.network].label} post scheduled for ${p.scheduledFor}; it is a draft again` } });
}

export interface DueResult { checked: number; sent: number; failed: number; missed: number; left: number }

/**
 * The post scheduler: sends every scheduled post whose time has come, across businesses. Each one was scheduled by the
 * owner's own press, and is checked again before it goes (still scheduled, still linked, ad still approved). A post more
 * than maxLateMs late is not sent but marked as missed, so nothing goes out hours after the moment it was meant for.
 * minLateMs lets the daily backstop leave posts to the 10-minute runner unless it has missed them. budgetMs is the time
 * the whole run may take; a post that might not finish inside it waits for the next run.
 */
export async function publishDue(store: Store, orgIds: string[], env: PublishEnv, o: { now?: Date; minLateMs?: number; maxLateMs?: number; budgetMs?: number; fetchImpl?: typeof fetch } = {}): Promise<DueResult> {
  const now = o.now ?? new Date();
  const minLate = o.minLateMs ?? 0, maxLate = o.maxLateMs ?? 6 * 3_600_000, budget = o.budgetMs ?? 280_000;
  const started = Date.now();
  const out: DueResult = { checked: 0, sent: 0, failed: 0, missed: 0, left: 0 };
  for (const orgId of orgIds) {
    let due: SocialPost[];
    try {
      due = (await loadPublishing(store, orgId, now)).posts
        .filter((p) => p.status === 'scheduled' && p.scheduledFor && Date.parse(p.scheduledFor) <= now.getTime() - minLate)
        .sort((a, b) => Date.parse(a.scheduledFor!) - Date.parse(b.scheduledFor!));
    } catch (e) { console.error('post scheduler: load failed', orgId, e); continue; }
    for (const p of due) {
      out.checked++;
      if (now.getTime() - Date.parse(p.scheduledFor!) > maxLate) {
        const reason = 'This post missed its scheduled time by more than 6 hours, so it was not sent. Pick a new time or post it now.';
        await store.audit({ id: newId(), orgId, at: nowIso(), actor: SCHEDULER, action: 'post.failed', taskId: null, detail: { id: p.id, reason, summary: `The ${NETWORKS[p.network].label} post missed its time and was not sent` } });
        out.missed++;
        continue;
      }
      // Start a post only if it can finish inside the budget: a video can take up to about 200 seconds.
      if (Date.now() - started + (p.kind !== 'image' ? 210_000 : 70_000) > budget) { out.left++; continue; }
      try {
        const link = await readyToSend(store, orgId, p, env).catch(async (e) => {
          const reason = e instanceof Error ? e.message : 'The post could not go out';
          await store.audit({ id: newId(), orgId, at: nowIso(), actor: SCHEDULER, action: 'post.failed', taskId: null, detail: { id: p.id, reason, summary: `The scheduled ${NETWORKS[p.network].label} post did not go out: ${reason.slice(0, 120)}` } });
          throw e;
        });
        await sendPost(store, orgId, p, link, env, SCHEDULER, o.fetchImpl ?? fetch, now);
        out.sent++;
      } catch (e) {
        if (!(e instanceof Error && e.message === 'This post is already going out')) out.failed++;
      }
    }
  }
  return out;
}

/** The networks a marketing plan's channel names point to, for drafting before any account is linked. */
export function channelNetworks(channels: string[]): Network[] {
  const words: [RegExp, Network][] = [[/insta/i, 'instagram'], [/facebook|meta\b/i, 'facebook'], [/tiktok/i, 'tiktok'], [/linkedin/i, 'linkedin'], [/\bx\b|twitter/i, 'x'], [/youtube|shorts/i, 'youtube'], [/threads/i, 'threads'], [/google|gbp|maps/i, 'google']];
  return NETWORK_IDS.filter((n) => channels.some((c) => words.some(([re, net]) => net === n && re.test(c))));
}

/** The Social Publisher's task: draft posts for approved ads that have none yet, on the networks that fit. */
export function publishingGoal(o: { business: string; voice: string; avoid: string; creatives: Creative[]; posts: SocialPost[]; networks: Network[] }): string {
  const done = new Set(o.posts.map((p) => p.creativeId));
  const ads = o.creatives.filter((c) => c.status === 'approved' && !done.has(c.id)).slice(0, 5);
  if (!ads.length || !o.networks.length) return '';
  return [
    `Draft social posts for ${o.business || 'this business'} from these approved ads, and save each with draft_social_post. Networks: ${o.networks.map((n) => `${n} (${NETWORKS[n].label}, up to ${NETWORKS[n].maxChars} characters)`).join(', ')}.`,
    ...ads.map((c) => `- Ad ${c.id}: ${c.kind}, headline "${c.headline}", text "${c.primaryText}", button "${c.cta}".`),
    'For each ad, draft one post per network that fits its media (TikTok and YouTube take video only; Google takes images only). Write a caption native to each network: a hook in the first line, the offer from the ad text, the call to action, and two to four relevant hashtags on Instagram, TikTok and Threads only.',
    `Brand voice: ${o.voice || 'friendly and plain'}. Claims to avoid: ${o.avoid || 'none given'}. Never invent prices, discounts, guarantees or results.`,
    'You only draft. Nothing is posted in this task: the owner publishes each draft, now or at a time they pick.',
  ].join('\n');
}
