// AI Marketing Agency, phase 3: publishing approved ads to social media. Instagram and LinkedIn go through Composio (each
// business connects its own Instagram Business or Creator account, and its own LinkedIn profile, with a Composio link);
// Ayrshare stays as an option for the other networks. A LinkedIn post carries the ad's image (put in Composio's file store
// first) and its booking link goes in the post's first comment, where LinkedIn doesn't hold a link against the post.
// The Social Publisher agent (or the owner) drafts posts from approved ads; nothing leaves until the owner
// presses Publish now, or Schedule for a time they pick, on a draft. That press is their yes for that one post.
// Scheduled posts wait in SIXXAB's own queue (the owner can cancel them) and go out from the post scheduler, which a
// GitHub Actions job calls every 10 minutes, with the daily cron as a backstop. Everything is an append-only audit event;
// keys stay in env (COMPOSIO_API_KEY, optionally COMPOSIO_INSTAGRAM_AUTH_CONFIG_ID and COMPOSIO_LINKEDIN_AUTH_CONFIG_ID; or
// AYRSHARE_API_KEY).
import { createHash } from 'node:crypto';
import { newId, nowIso, type Store } from './store.js';
import { adLink, loadCreatives, mediaUrlOk, type Creative } from './creatives.js';

export type Network = 'instagram' | 'facebook' | 'tiktok' | 'linkedin' | 'x' | 'youtube' | 'threads' | 'google';
export type PublishProvider = 'composio' | 'ayrshare';

interface NetworkInfo { label: string; maxChars: number; image: boolean; video: boolean; ayrshare: string | null; composio: boolean }
export const NETWORKS: Record<Network, NetworkInfo> = {
  instagram: { label: 'Instagram', maxChars: 2200, image: true, video: true, ayrshare: 'instagram', composio: true },
  facebook: { label: 'Facebook Page', maxChars: 5000, image: true, video: true, ayrshare: 'facebook', composio: false },
  tiktok: { label: 'TikTok', maxChars: 2200, image: false, video: true, ayrshare: 'tiktok', composio: false },
  linkedin: { label: 'LinkedIn', maxChars: 3000, image: true, video: true, ayrshare: 'linkedin', composio: true },
  // Ayrshare needs the business's own X developer keys for X since March 2026, so X has no publishing service here yet.
  x: { label: 'X', maxChars: 280, image: true, video: true, ayrshare: null, composio: false },
  youtube: { label: 'YouTube Shorts', maxChars: 5000, image: false, video: true, ayrshare: 'youtube', composio: false },
  threads: { label: 'Threads', maxChars: 500, image: true, video: true, ayrshare: 'threads', composio: false },
  google: { label: 'Google Business Profile', maxChars: 1500, image: true, video: false, ayrshare: 'gmb', composio: false },
};
export const NETWORK_IDS = Object.keys(NETWORKS) as Network[];

export interface PublishEnv { COMPOSIO_API_KEY?: string; COMPOSIO_INSTAGRAM_AUTH_CONFIG_ID?: string; COMPOSIO_LINKEDIN_AUTH_CONFIG_ID?: string; AYRSHARE_API_KEY?: string }
export interface PublishSetup { provider: PublishProvider | null; connected: boolean; note: string }

/** Which publishing service is connected. Composio wins when both keys are set. */
export function publishSetup(env: PublishEnv): PublishSetup {
  if (env.COMPOSIO_API_KEY?.trim()) return { provider: 'composio', connected: true, note: 'Publishing to Instagram and LinkedIn through Composio.' };
  if (env.AYRSHARE_API_KEY?.trim()) return { provider: 'ayrshare', connected: true, note: 'Publishing through Ayrshare.' };
  return { provider: null, connected: false, note: 'Publishing is not connected yet: it needs a Composio API key.' };
}

// ── Each business's link to its social accounts ─────────────────────────────────────────────────────────

/** A business's Instagram account, connected in Composio. igUserId is the Instagram professional account id posts go to. */
export interface ComposioAccount { connectedAccountId: string; userId: string; igUserId: string; username: string }
/** A business's LinkedIn profile, connected in Composio. personId is the member id posts are made as (urn:li:person:…). */
export interface LinkedInAccount { connectedAccountId: string; userId: string; personId: string; name: string }
export type ComposioLink = { provider: 'composio'; instagram?: ComposioAccount; linkedin?: LinkedInAccount };
export type PublishLink =
  | { provider: 'ayrshare'; profileKey: string; networks: Network[] }
  | ComposioLink;
/** What the browser may see of a link: never the Ayrshare profile key or Composio's account ids. */
export interface PublicLink { provider: PublishProvider; networks: Network[]; channels: Partial<Record<Network, string>> }

export const LINK_EVENT = 'publishing.link';

export function publicLink(link: PublishLink | null): PublicLink | null {
  if (!link) return null;
  if (link.provider === 'ayrshare') return { provider: 'ayrshare', networks: link.networks, channels: {} };
  if (link.provider === 'composio') {
    const networks: Network[] = [];
    const channels: Partial<Record<Network, string>> = {};
    if (link.instagram) { networks.push('instagram'); channels.instagram = `@${link.instagram.username}`; }
    if (link.linkedin) { networks.push('linkedin'); channels.linkedin = link.linkedin.name; }
    if (networks.length) return { provider: 'composio', networks, channels };
  }
  return null; // a link to a service that is no longer used (Postiz) counts as no link
}

function cleanIds(r: Record<string, unknown>): { connectedAccountId: string; userId: string } {
  const a = { connectedAccountId: String(r.connectedAccountId ?? '').trim(), userId: String(r.userId ?? '').trim() };
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(a.connectedAccountId) || !/^[A-Za-z0-9_.:@-]{1,120}$/.test(a.userId)) throw new Error("That Composio account doesn't look right");
  return a;
}

function cleanAccount(raw: unknown): ComposioAccount {
  const r = (raw ?? {}) as Record<string, unknown>;
  const a = { ...cleanIds(r), igUserId: String(r.igUserId ?? '').trim(), username: String(r.username ?? '').trim().replace(/^@/, '') };
  if (!/^\d{5,30}$/.test(a.igUserId) || !/^[A-Za-z0-9._]{1,30}$/.test(a.username)) throw new Error("Couldn't read that Instagram account's id and username");
  return a;
}

function cleanLinkedIn(raw: unknown): LinkedInAccount {
  const r = (raw ?? {}) as Record<string, unknown>;
  const name = String(r.name ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const a = { ...cleanIds(r), personId: String(r.personId ?? '').trim().replace(/^urn:li:person:/, ''), name: name || 'LinkedIn profile' };
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(a.personId)) throw new Error("Couldn't read that LinkedIn profile's id");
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
  if (r.provider === 'composio') {
    const link: ComposioLink = { provider: 'composio' };
    if (r.instagram || !r.linkedin) link.instagram = cleanAccount(r.instagram);
    if (r.linkedin) link.linkedin = cleanLinkedIn(r.linkedin);
    return link;
  }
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

// ── Composio: connecting a business's Instagram and LinkedIn, and running their tools ───────────────────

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

/** Runs one Composio tool for a connected account and returns its data. Throws with Composio's, Instagram's or LinkedIn's message. */
export async function composioTool(env: PublishEnv, slug: string, account: Pick<ComposioAccount, 'connectedAccountId' | 'userId'>, args: Record<string, unknown>, fetchImpl: typeof fetch = fetch, timeoutMs = 30_000): Promise<Record<string, unknown>> {
  const r = await composioApi(env, `/v3.1/tools/execute/${slug}`, { method: 'POST', body: JSON.stringify({ connected_account_id: account.connectedAccountId, user_id: account.userId, arguments: args }) }, fetchImpl, timeoutMs);
  if (r.successful === false) throw new Error(`${slug.startsWith('LINKEDIN') ? 'LinkedIn' : 'Instagram'}: ${composioError(r, 200)}`);
  return (r.data ?? {}) as Record<string, unknown>;
}

/** Finds a field in a tool's data, which may be wrapped once more in data, response_data or response_dict. */
function pick(d: Record<string, unknown>, key: string): string {
  for (const o of [d, d.data, d.response_data, d.response_dict] as Record<string, unknown>[]) {
    const v = o && typeof o === 'object' ? o[key] : undefined;
    if (typeof v === 'string' || typeof v === 'number') return String(v);
  }
  return '';
}

/** The networks a business connects in Composio itself. */
export type ComposioNetwork = 'instagram' | 'linkedin';
export const COMPOSIO_NETWORKS: ComposioNetwork[] = ['instagram', 'linkedin'];
const AUTH_ENV: Record<ComposioNetwork, keyof PublishEnv> = { instagram: 'COMPOSIO_INSTAGRAM_AUTH_CONFIG_ID', linkedin: 'COMPOSIO_LINKEDIN_AUTH_CONFIG_ID' };
export const composioNetwork = (raw: unknown): ComposioNetwork => (raw === 'linkedin' ? 'linkedin' : 'instagram');

/** A network's auth config in Composio: COMPOSIO_<NETWORK>_AUTH_CONFIG_ID, or the first enabled one for that toolkit. */
async function authConfig(env: PublishEnv, network: ComposioNetwork, fetchImpl: typeof fetch): Promise<string> {
  const set = env[AUTH_ENV[network]]?.trim();
  if (set) return set;
  const label = NETWORKS[network].label;
  const r = await composioApi(env, `/v3/auth_configs?toolkit_slug=${network}&limit=50`, { method: 'GET' }, fetchImpl);
  const items = (Array.isArray(r.items) ? r.items : []) as { id?: string; status?: string; toolkit?: { slug?: string } }[];
  const hit = items.find((c) => c.id && (c.status ?? 'ENABLED') === 'ENABLED' && (c.toolkit?.slug ?? network) === network);
  if (!hit?.id) throw new Error(`Composio has no ${label} auth config yet: add one in the Composio dashboard (Auth configs, ${label}, Composio managed)`);
  return hit.id;
}

/** Starts connecting a business's Instagram or LinkedIn: a Composio page to send the owner to, which comes back to returnUrl. */
export async function composioConnectLink(env: PublishEnv, orgId: string, returnUrl: string, fetchImpl: typeof fetch = fetch, network: ComposioNetwork = 'instagram'): Promise<string> {
  const label = NETWORKS[network].label;
  const u = new URL(returnUrl);
  if (u.protocol !== 'https:' && u.hostname !== 'localhost') throw new Error(`Connecting ${label} needs a secure connection`);
  const auth = await authConfig(env, network, fetchImpl);
  const r = await composioApi(env, '/v3/connected_accounts/link', { method: 'POST', body: JSON.stringify({ auth_config_id: auth, user_id: composioUser(orgId), callback_url: u.toString() }) }, fetchImpl);
  const url = String(r.redirect_url ?? '');
  if (!url.startsWith('https://')) throw new Error(`Composio didn't return a link to connect ${label}`);
  return url;
}

export interface ComposioInstagram { connectedAccountId: string; userId: string; status: string; alias: string; createdAt: string }

/** One network's accounts connected in Composio: one business's (userId set), or every one in the project (admin). Newest first. */
export async function composioAccounts(env: PublishEnv, network: ComposioNetwork, userId: string | null, fetchImpl: typeof fetch = fetch): Promise<ComposioInstagram[]> {
  const q = new URLSearchParams({ toolkit_slugs: network, limit: '100', order_by: 'created_at', order_direction: 'desc' });
  if (userId) q.set('user_ids', userId);
  const r = await composioApi(env, `/v3/connected_accounts?${q}`, { method: 'GET' }, fetchImpl);
  const items = (Array.isArray(r.items) ? r.items : []) as Record<string, unknown>[];
  return items
    .filter((a) => typeof a.id === 'string' && !a.is_disabled && ((a.toolkit as { slug?: string } | undefined)?.slug ?? network) === network)
    .map((a) => ({ connectedAccountId: String(a.id), userId: String(a.user_id ?? ''), status: String(a.status ?? ''), alias: String(a.alias ?? '').slice(0, 80), createdAt: String(a.created_at ?? '') }));
}

/** Instagram accounts connected in Composio (see composioAccounts). */
export const composioInstagramAccounts = (env: PublishEnv, userId: string | null, fetchImpl: typeof fetch = fetch) => composioAccounts(env, 'instagram', userId, fetchImpl);

/** Reads the Instagram account behind a connected account: its professional account id and username. */
export async function composioAccountInfo(env: PublishEnv, a: Pick<ComposioAccount, 'connectedAccountId' | 'userId'>, fetchImpl: typeof fetch = fetch): Promise<ComposioAccount> {
  const d = await composioTool(env, 'INSTAGRAM_GET_USER_INFO', a, { ig_user_id: 'me', fields: 'id,user_id,username,account_type' }, fetchImpl);
  return cleanAccount({ ...a, igUserId: pick(d, 'user_id') || pick(d, 'id'), username: pick(d, 'username') });
}

/** Reads the LinkedIn member behind a connected account: the id posts are made as, and their name. */
export async function composioLinkedInInfo(env: PublishEnv, a: Pick<LinkedInAccount, 'connectedAccountId' | 'userId'>, fetchImpl: typeof fetch = fetch): Promise<LinkedInAccount> {
  const d = await composioTool(env, 'LINKEDIN_GET_MY_INFO', a, {}, fetchImpl);
  const personId = pick(d, 'sub') || pick(d, 'id') || pick(d, 'author_id') || (JSON.stringify(d).match(/urn:li:person:([A-Za-z0-9_-]{3,40})/)?.[1] ?? '');
  const first = pick(d, 'localizedFirstName') || pick(d, 'given_name');
  const last = pick(d, 'localizedLastName') || pick(d, 'family_name');
  return cleanLinkedIn({ ...a, personId, name: pick(d, 'name') || [first, last].filter(Boolean).join(' ') });
}

/** The business's current Composio link, so connecting one network keeps the other. */
async function composioLinkNow(store: Store, orgId: string): Promise<ComposioLink> {
  const prev = await loadPublishLink(store, orgId);
  return prev?.provider === 'composio' ? prev : { provider: 'composio' };
}

/** The business's newest active account on one network, made for its own Composio user, or a clear reason there is none. */
async function ownActiveAccount(env: PublishEnv, orgId: string, network: ComposioNetwork, fetchImpl: typeof fetch): Promise<ComposioInstagram> {
  const accounts = await composioAccounts(env, network, composioUser(orgId), fetchImpl);
  const active = accounts.find((a) => a.status === 'ACTIVE' && a.userId === composioUser(orgId));
  const label = NETWORKS[network].label;
  if (!active) throw new Error(accounts.length ? `${label} isn't connected yet: finish the Composio page, then check again` : `No ${label} account is connected yet`);
  return active;
}

/**
 * After the owner comes back from Composio: links the business's newest active Instagram account. Only accounts made
 * for this business's own Composio user count, so one business can never link another's account.
 */
export async function linkComposioInstagram(store: Store, orgId: string, env: PublishEnv, by: string, fetchImpl: typeof fetch = fetch): Promise<PublicLink> {
  const account = await composioAccountInfo(env, await ownActiveAccount(env, orgId, 'instagram', fetchImpl), fetchImpl);
  const link: ComposioLink = { ...(await composioLinkNow(store, orgId)), instagram: account };
  await setPublishLink(store, orgId, link, by);
  return publicLink(link)!;
}

/** The same for LinkedIn: links the business's newest active LinkedIn profile, keeping its Instagram. */
export async function linkComposioLinkedIn(store: Store, orgId: string, env: PublishEnv, by: string, fetchImpl: typeof fetch = fetch): Promise<PublicLink> {
  const account = await composioLinkedInInfo(env, await ownActiveAccount(env, orgId, 'linkedin', fetchImpl), fetchImpl);
  const link: ComposioLink = { ...(await composioLinkNow(store, orgId)), linkedin: account };
  await setPublishLink(store, orgId, link, by);
  return publicLink(link)!;
}

/** Stops publishing to one network's account from SIXXAB, keeping the other. Nothing changes in Composio itself. */
export async function unlinkComposio(store: Store, orgId: string, network: ComposioNetwork, by: string): Promise<void> {
  const prev = await loadPublishLink(store, orgId);
  if (prev?.provider !== 'composio' || !prev[network]) throw new Error(`No ${NETWORKS[network].label} account is connected`);
  const rest: ComposioLink = { provider: 'composio' };
  for (const n of COMPOSIO_NETWORKS) if (n !== network && prev[n]) Object.assign(rest, { [n]: prev[n] });
  await setPublishLink(store, orgId, rest.instagram || rest.linkedin ? rest : null, by);
}

/** Admin: links a business to an Instagram account already connected in the Composio project. */
export async function adminLinkComposio(store: Store, orgId: string, env: PublishEnv, connectedAccountId: unknown, by: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const hit = (await composioInstagramAccounts(env, null, fetchImpl)).find((a) => a.connectedAccountId === connectedAccountId);
  if (!hit) throw new Error('Pick an Instagram account connected in Composio');
  if (hit.status !== 'ACTIVE') throw new Error(`That Instagram connection is ${hit.status.toLowerCase() || 'not active'}; reconnect it in Composio`);
  const instagram = await composioAccountInfo(env, hit, fetchImpl);
  await setPublishLink(store, orgId, { ...(await composioLinkNow(store, orgId)), instagram }, by);
}

// ── Posts ───────────────────────────────────────────────────────────────────────────────────────────────

export type PostStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'discarded';
export interface SocialPost {
  id: string; creativeId: string; network: Network; text: string; kind: Creative['kind']; mediaUrl: string; headline: string;
  status: PostStatus; draftedBy: string; draftedAt: string;
  /** Who pressed Schedule, and for when: the owner's yes for this post at that time. */
  scheduledBy: string; scheduledFor: string | null;
  sentBy: string; sentAt: string | null; provider: PublishProvider | null; providerId: string; postUrl: string; error: string; attempts: number;
  /** LinkedIn: the first comment posted under the post (it carries the booking link), and a note if it didn't go. */
  comment: string; note: string;
  /** The claim that is sending the post now (the first since it was last scheduled or failed), and when it was made. */
  claim: string; claimedAt: string | null;
}
export interface PublishingState { posts: SocialPost[]; drafts: number; scheduled: number; sent: number; failed: number }
export const POST_EVENTS = ['post.drafted', 'post.discarded', 'post.scheduled', 'post.unscheduled', 'post.claimed', 'post.sent', 'post.failed'];
/** A post still marked as going out this long after its claim has lost its sender: it may or may not be out. */
export const STUCK_MS = 15 * 60_000;
export const SCHEDULER = 'Post scheduler';

export function computePublishing(events: { action: string; at: string; actor: string; detail: Record<string, unknown> }[], now = new Date()): PublishingState {
  const map = new Map<string, SocialPost>();
  for (const e of events) {
    const d = e.detail; const id = String(d.id ?? '');
    if (e.action === 'post.drafted') {
      map.set(id, {
        id, creativeId: String(d.creativeId ?? ''), network: d.network as Network, text: String(d.text ?? ''), kind: d.kind as Creative['kind'], mediaUrl: String(d.mediaUrl ?? ''), headline: String(d.headline ?? ''),
        comment: String(d.comment ?? ''), note: '', status: 'draft', draftedBy: e.actor, draftedAt: e.at, scheduledBy: '', scheduledFor: null,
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
    if (e.action === 'post.sent') Object.assign(p, { status: 'sent', sentBy: e.actor, sentAt: e.at, scheduledFor: (d.scheduledFor as string | null) ?? p.scheduledFor, provider: d.provider as PublishProvider, providerId: String(d.providerId ?? ''), postUrl: String(d.postUrl ?? ''), note: String(d.note ?? ''), error: '' });
    if (e.action === 'post.failed') Object.assign(p, { status: 'failed', error: String(d.reason ?? ''), attempts: p.attempts + 1, claim: '', claimedAt: null });
  }
  const posts = [...map.values()].filter((p) => p.status !== 'discarded').reverse();
  for (const p of posts) {
    if (p.status === 'sending' && p.claimedAt && now.getTime() - Date.parse(p.claimedAt) > STUCK_MS) {
      Object.assign(p, { status: 'failed', error: `We couldn't confirm this post went out. Check your ${NETWORKS[p.network].label} before trying again.` });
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

/** Networks where the link goes in the post's first comment instead of its caption, as LinkedIn shows fewer people posts with a link. */
export const COMMENT_NETWORKS: Network[] = ['linkedin'];
/** LinkedIn's limit for a comment. */
export const COMMENT_MAX = 1250;

/** The tracked lead form link for one post: which network it was on and a short reference to the post. */
export const postLeadLink = (formUrl: string, network: Network, postId: string) => `${formUrl}?s=${network}&p=${postId.replace(/-/g, '').slice(0, 8)}`;

/**
 * Saves one draft per network from an approved ad. Sends nothing. With leadLink (the business's lead form address), posts
 * on networks with clickable links end with a tracked link, so enquiries from that post land in the CRM marked with where
 * they came from. On LinkedIn that link goes in a first comment instead (comment is the owner's words before it).
 */
export async function draftPosts(store: Store, orgId: string, input: { creativeId?: unknown; networks?: unknown; text?: unknown; comment?: unknown; leadLink?: string; funnelLink?: string }, by: string): Promise<string[]> {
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
  const withLink = (n: Network, id: string) => (base && LINK_NETWORKS.includes(n) && !COMMENT_NETWORKS.includes(n) && !text.includes(base) ? `${text}\n\n${linkFor(n, id)}` : text);
  const said = typeof input.comment === 'string' ? input.comment.trim() : '';
  const commentFor = (n: Network, id: string): string => {
    if (!COMMENT_NETWORKS.includes(n)) return '';
    if (!base || text.includes(base) || said.includes(base)) return said;
    return `${said || (input.funnelLink ? 'Book a call here:' : 'Get in touch here:')} ${linkFor(n, id)}`;
  };
  const ids = networks.map(() => newId());
  networks.forEach((n, i) => {
    if (!fits(n, creative.kind)) throw new Error(`${NETWORKS[n].label} doesn't take ${creative.kind !== 'image' ? 'videos' : 'images'} here`);
    // An Instagram feed photo must be between 4:5 and 1.91:1, so a tall 9:16 image can't go there.
    if (n === 'instagram' && creative.kind === 'image' && creative.format === '9:16') throw new Error('Instagram feed posts take 4:5, 1:1 or 16:9 images, and this ad is 9:16');
    const full = withLink(n, ids[i]);
    if (full.length > NETWORKS[n].maxChars) throw new Error(`The caption is ${full.length} characters${full !== text ? (input.funnelLink ? ' with the booking link' : ' with the lead form link') : ''}; ${NETWORKS[n].label} allows ${NETWORKS[n].maxChars}`);
    if (n === 'instagram' && (full.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 30) throw new Error('Instagram allows at most 30 hashtags in a caption');
    const comment = commentFor(n, ids[i]);
    if (comment.length > COMMENT_MAX) throw new Error(`The first comment is ${comment.length} characters${comment !== said ? (input.funnelLink ? ' with the booking link' : ' with the lead form link') : ''}; ${NETWORKS[n].label} allows ${COMMENT_MAX}`);
  });
  for (const [i, network] of networks.entries()) {
    const id = ids[i];
    const comment = commentFor(network, id);
    await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'post.drafted', taskId: null, detail: { id, creativeId: creative.id, network, text: withLink(network, id), ...(comment ? { comment } : {}), kind: creative.kind, mediaUrl: creative.mediaUrl, headline: creative.headline, summary: `Drafted ${/^[AEIOU]/i.test(NETWORKS[network].label) ? 'an' : 'a'} ${NETWORKS[network].label} post for the ad "${creative.headline || creative.brief.slice(0, 40)}"; waiting for the owner's yes` } });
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

interface SendResult { providerId: string; postUrl: string; note?: string }

async function sendAyrshare(env: PublishEnv, link: Extract<PublishLink, { provider: 'ayrshare' }>, p: SocialPost, fetchImpl: typeof fetch): Promise<SendResult> {
  // Ayrshare takes one text, so a LinkedIn first comment (the booking link) goes at the end of the post there.
  const body: Record<string, unknown> = { post: p.comment ? `${p.text}\n\n${p.comment}` : p.text, platforms: [NETWORKS[p.network].ayrshare], mediaUrls: [p.mediaUrl], isVideo: p.kind !== 'image', idempotencyKey: p.attempts ? `${p.id}-${p.attempts}` : p.id };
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

/** Sends a post through Composio, to the business's Instagram or LinkedIn. */
async function sendComposio(env: PublishEnv, link: ComposioLink, p: SocialPost, fetchImpl: typeof fetch): Promise<SendResult> {
  if (p.network === 'linkedin') {
    if (!link.linkedin) throw new Error("LinkedIn isn't linked for this business yet");
    return sendLinkedIn(env, link.linkedin, p, fetchImpl);
  }
  if (!link.instagram) throw new Error("Instagram isn't linked for this business yet");
  return sendInstagram(env, link.instagram, p, fetchImpl);
}

/**
 * Instagram through Composio, in Instagram's two steps: a media container from the ad's link (an image, or a Reel shared
 * to the feed), then publishing it once Instagram has processed it. A video can take a minute or two.
 */
async function sendInstagram(env: PublishEnv, a: ComposioAccount, p: SocialPost, fetchImpl: typeof fetch): Promise<SendResult> {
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

const IMAGE_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif' };
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/**
 * Puts an ad's image in Composio's file store for one tool, as Composio's tools take files by their key there: Composio
 * gives a one-time upload address for the file's name, type and MD5, and the image goes up to it. Only images on the ad
 * studio's media hosts are fetched.
 */
async function stageImage(env: PublishEnv, url: string, network: ComposioNetwork, toolSlug: string, fetchImpl: typeof fetch): Promise<{ name: string; mimetype: string; s3key: string }> {
  const ok = mediaUrlOk(url);
  if (!ok) throw new Error("The ad's image isn't on the ad studio's media host");
  const u = new URL(ok);
  const mimetype = IMAGE_TYPES[(u.pathname.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase()];
  if (!mimetype) throw new Error(`${NETWORKS[network].label} takes JPEG, PNG or GIF images, and this ad is not one`);
  const res = await fetchImpl(ok, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Couldn't fetch the ad's image (error ${res.status})`);
  const bytes = await res.arrayBuffer();
  if (!bytes.byteLength) throw new Error("The ad's image is empty");
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error("The ad's image is over 20 MB");
  const name = (u.pathname.split('/').pop() || 'ad.jpg').replace(/[^A-Za-z0-9._-]/g, '-').slice(-100);
  const md5 = createHash('md5').update(new Uint8Array(bytes)).digest('hex');
  const r = await composioApi(env, '/v3.1/files/upload/request', { method: 'POST', body: JSON.stringify({ toolkit_slug: network, tool_slug: toolSlug, filename: name, mimetype, md5 }) }, fetchImpl);
  const key = String(r.key ?? '');
  if (!key) throw new Error("Composio didn't take the ad's image");
  if (r.type !== 'existing') {
    const put = String(r.new_presigned_url ?? r.newPresignedUrl ?? '');
    if (!put.startsWith('https://')) throw new Error("Composio didn't give a place to upload the ad's image");
    const headers: Record<string, string> = { 'content-type': mimetype };
    if ((r.metadata as { storage_backend?: string } | undefined)?.storage_backend === 'azure_blob_storage') headers['x-ms-blob-type'] = 'BlockBlob';
    const up = await fetchImpl(put, { method: 'PUT', headers, body: bytes, signal: AbortSignal.timeout(30_000) });
    if (!up.ok) throw new Error(`Couldn't upload the ad's image to Composio (error ${up.status})`);
  }
  return { name, mimetype, s3key: key };
}

/**
 * LinkedIn through Composio: the ad's image goes to Composio's file store, then one post on the member's profile with the
 * caption and the image, then the first comment (the booking link) under it. A comment that doesn't go leaves a note on
 * the post; it doesn't undo a post that is already out.
 */
async function sendLinkedIn(env: PublishEnv, a: LinkedInAccount, p: SocialPost, fetchImpl: typeof fetch): Promise<SendResult> {
  if (p.kind !== 'image') throw new Error('LinkedIn posts from here take images for now, and this ad is a video');
  const image = await stageImage(env, p.mediaUrl, 'linkedin', 'LINKEDIN_CREATE_LINKED_IN_POST', fetchImpl);
  const author = `urn:li:person:${a.personId}`;
  const d = await composioTool(env, 'LINKEDIN_CREATE_LINKED_IN_POST', a, { author, commentary: p.text, visibility: 'PUBLIC', images: [image] }, fetchImpl, 45_000);
  const urn = JSON.stringify(d).match(/urn:li:(?:share|ugcPost):\d+/)?.[0] ?? '';
  let note = '';
  if (p.comment) {
    if (!urn) note = "The post is out, but LinkedIn didn't say which post it was, so the first comment wasn't added. Add it on LinkedIn.";
    else {
      try {
        await composioTool(env, 'LINKEDIN_CREATE_COMMENT_ON_POST', a, { target_urn: urn, object: urn, actor: author, message: { text: p.comment } }, fetchImpl, 20_000);
      } catch (e) {
        note = `The post is out, but the first comment didn't go (${(e instanceof Error ? e.message : 'no reason given').slice(0, 160)}). Add it on LinkedIn.`;
      }
    }
  }
  return { providerId: urn, postUrl: urn ? `https://www.linkedin.com/feed/update/${urn}/` : '', ...(note ? { note } : {}) };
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
    await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'post.sent', taskId: null, detail: { id: p.id, provider: link.provider, providerId: r.providerId, postUrl: r.postUrl, ...(r.note ? { note: r.note } : {}), scheduledFor: p.scheduledFor, summary: `Published the ${NETWORKS[p.network].label} post for "${p.headline || 'an ad'}"${owner}` } });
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
      // Start a post only if it can finish inside the budget: a video can take up to about 200 seconds, a LinkedIn post 140.
      if (Date.now() - started + (p.kind !== 'image' ? 210_000 : p.network === 'linkedin' ? 140_000 : 70_000) > budget) { out.left++; continue; }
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
