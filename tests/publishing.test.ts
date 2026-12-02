// Social publishing: which service is connected, per-business links that never show the Ayrshare profile key or Composio
// ids, connecting Instagram through Composio, drafting rules, publish times, sending through Ayrshare and Composio, the
// post scheduler's queue (with fetch mocked, so nothing leaves), and the Social Publisher's tool and goal. Nothing is posted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { getAgent } from '../core/agents.js';
import { TOOLS } from '../core/tools.js';
import { decideCreative, loadCreatives, requestCreative, saveCreativeResult } from '../core/creatives.js';
import {
  adminLinkComposio, cancelScheduled, channelNetworks, composioConnectLink, composioUser, discardPost, draftPosts, fits, linkComposioInstagram, linkedNetworks,
  loadPublishing, loadPublishLink, publicLink, publishDraft, publishDue, publishingGoal, publishSetup, scheduleTime, setPublishLink, SCHEDULER,
} from '../core/publishing.js';

const ORG = 'org-shop';
const IMG = 'https://media.viewmax.io/users/u1/generated/abc.jpg';
const VID = 'https://media.viewmax.io/users/u1/sora-videos/1/clip.mp4';
const AYR = { AYRSHARE_API_KEY: 'ayr-primary-key-123' };
const CMP = { COMPOSIO_API_KEY: 'cmp-key-456' };
const IG = { connectedAccountId: 'ca_shop123', userId: 'sixxab-org-shop', igUserId: '17841400000000001', username: 'lonestarbakery' };
const NOW = new Date('2026-11-24T18:00:00Z');

async function approvedAd(s: MemoryStore, kind: 'image' | 'video' = 'image', approve = true) {
  await requestCreative(s, ORG, { kind, brief: 'A baker hands a warm loaf to a smiling customer at dawn', headline: 'Fresh bread, every morning', primaryText: 'Come by before 9.', cta: 'Book now' }, await loadCreatives(s, ORG, 'growth'), 'owner');
  const c = (await loadCreatives(s, ORG, 'growth')).creatives[0];
  await saveCreativeResult(s, ORG, { id: c.id, mediaUrl: kind === 'video' ? VID : IMG }, 'Ad studio');
  if (approve) await decideCreative(s, ORG, c.id, 'approved', '', 'owner');
  return c.id;
}

interface Call { url: string; init: RequestInit }
function mockFetch(responses: { status?: number; body: unknown }[]) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const r = responses.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { calls, impl, body: (i: number) => JSON.parse(String(calls[i].init.body)) as Record<string, unknown>, header: (i: number, h: string) => (calls[i].init.headers as Record<string, string>)[h] };
}

test('setup: nothing connected by default; Composio wins over Ayrshare; Postiz is gone', () => {
  assert.deepEqual(publishSetup({}), { provider: null, connected: false, note: 'Publishing is not connected yet: it needs a Composio API key.' });
  assert.equal(publishSetup({ ...AYR, ...CMP }).provider, 'composio');
  assert.equal(publishSetup(AYR).provider, 'ayrshare');
  assert.equal(publishSetup({ POSTIZ_API_KEY: 'pz' } as never).connected, false);
  assert.equal(composioUser('org-1'), 'sixxab-org-1');
});

test('links: the admin links a business; the browser view never carries the Ayrshare profile key', async () => {
  const s = new MemoryStore();
  await assert.rejects(setPublishLink(s, ORG, { provider: 'ayrshare', profileKey: 'short', networks: ['instagram'] }, 'admin'), /profile key/);
  await assert.rejects(setPublishLink(s, ORG, { provider: 'ayrshare', profileKey: 'PROFILE-KEY-1234', networks: ['x'] }, 'admin'), /Tick the networks/);
  await setPublishLink(s, ORG, { provider: 'ayrshare', profileKey: 'PROFILE-KEY-1234', networks: ['instagram', 'x', 'facebook', 'instagram'] }, 'admin');
  const link = await loadPublishLink(s, ORG);
  assert.deepEqual(link, { provider: 'ayrshare', profileKey: 'PROFILE-KEY-1234', networks: ['instagram', 'facebook'] });
  const pub = publicLink(link);
  assert.equal(JSON.stringify(pub).includes('PROFILE-KEY'), false);
  assert.deepEqual(linkedNetworks(link, publishSetup(AYR)), ['instagram', 'facebook']);
  assert.deepEqual(linkedNetworks(link, publishSetup(CMP)), [], 'a link for another service does not count');
  assert.deepEqual(linkedNetworks(link, publishSetup({})), []);

  await assert.rejects(setPublishLink(s, ORG, { provider: 'composio', instagram: { ...IG, igUserId: 'abc' } }, 'admin'), /id and username/);
  await setPublishLink(s, ORG, { provider: 'composio', instagram: { ...IG, username: '@lonestarbakery' } }, 'owner');
  const cmp = await loadPublishLink(s, ORG);
  assert.deepEqual(publicLink(cmp), { provider: 'composio', networks: ['instagram'], channels: { instagram: '@lonestarbakery' } });
  assert.equal(JSON.stringify(publicLink(cmp)).includes('ca_shop123'), false, 'the browser never sees Composio ids');
  assert.deepEqual(linkedNetworks(cmp, publishSetup(CMP)), ['instagram']);
  // A link left over from Postiz counts as no link.
  await s.audit({ id: 'old', orgId: ORG, at: new Date().toISOString(), actor: 'admin', action: 'publishing.link', taskId: null, detail: { link: { provider: 'postiz', channels: {} } } });
  assert.equal(await loadPublishLink(s, ORG), null);
  await setPublishLink(s, ORG, null, 'admin');
  assert.equal(await loadPublishLink(s, ORG), null);
  await assert.rejects(setPublishLink(s, ORG, { provider: 'postiz' }, 'admin'), /Pick Composio or Ayrshare/);
});

test('drafting: only approved ads, one draft per network, media must fit, captions within the limit; drafts can be discarded', async () => {
  const s = new MemoryStore();
  const pending = await approvedAd(s, 'image', false);
  await assert.rejects(draftPosts(s, ORG, { creativeId: pending, networks: ['instagram'], text: 'Hi' }, 'owner'), /Approve the ad/);
  await assert.rejects(draftPosts(s, ORG, { creativeId: 'nope', networks: ['instagram'], text: 'Hi' }, 'owner'), /Pick an ad/);
  await decideCreative(s, ORG, pending, 'approved', '', 'owner');
  await assert.rejects(draftPosts(s, ORG, { creativeId: pending, networks: ['tiktok'], text: 'Hi' }, 'owner'), /TikTok doesn't take images/);
  await assert.rejects(draftPosts(s, ORG, { creativeId: pending, networks: ['x'], text: 'x'.repeat(281) }, 'owner'), /X allows 280/);
  await assert.rejects(draftPosts(s, ORG, { creativeId: pending, networks: [], text: 'Hi' }, 'owner'), /at least one network/);
  await assert.rejects(draftPosts(s, ORG, { creativeId: pending, networks: ['x'], text: '  ' }, 'owner'), /Write the caption/);
  const ids = await draftPosts(s, ORG, { creativeId: pending, networks: ['instagram', 'x', 'instagram'], text: 'Fresh bread at dawn' }, 'owner');
  assert.equal(ids.length, 2);
  let st = await loadPublishing(s, ORG);
  assert.equal(st.drafts, 2);
  assert.deepEqual(st.posts.map((p) => [p.network, p.mediaUrl, p.status]).sort(), [['instagram', IMG, 'draft'], ['x', IMG, 'draft']]);
  await discardPost(s, ORG, ids[0], 'owner');
  st = await loadPublishing(s, ORG);
  assert.deepEqual([st.drafts, st.posts.length], [1, 1]);
  assert.equal(fits('youtube', 'video'), true);
  assert.equal(fits('google', 'video'), false);
});

test('publish times: now by default, otherwise 10 minutes to 90 days ahead, with no milliseconds', () => {
  assert.equal(scheduleTime(undefined, NOW), null);
  assert.equal(scheduleTime('', NOW), null);
  assert.equal(scheduleTime('2026-11-25T09:30:00.000Z', NOW), '2026-11-25T09:30:00Z');
  assert.throws(() => scheduleTime('2026-11-24T18:05:00Z', NOW), /at least 10 minutes/);
  assert.throws(() => scheduleTime('2027-03-01T00:00:00Z', NOW), /within 90 days/);
  assert.throws(() => scheduleTime('soon', NOW), /valid time/);
});

test('publishing through Ayrshare: needs a connected service and a linked network; sends the ad with the profile key; failures can be retried', async () => {
  const s = new MemoryStore();
  const ad = await approvedAd(s, 'video');
  const [id] = await draftPosts(s, ORG, { creativeId: ad, networks: ['youtube'], text: 'Fresh bread at dawn #bakery' }, 'Social Publisher');
  const none = mockFetch([]);
  await assert.rejects(publishDraft(s, ORG, id, undefined, {}, 'owner', none.impl, NOW), /isn't connected yet/);
  await assert.rejects(publishDraft(s, ORG, id, undefined, AYR, 'owner', none.impl, NOW), /YouTube Shorts isn't linked/);
  assert.equal(none.calls.length, 0);
  await setPublishLink(s, ORG, { provider: 'ayrshare', profileKey: 'PROFILE-KEY-1234', networks: ['youtube'] }, 'admin');

  const bad = mockFetch([{ status: 400, body: { status: 'error', errors: [{ code: 156, message: 'YouTube is not linked in this profile', platform: 'youtube' }] } }]);
  await assert.rejects(publishDraft(s, ORG, id, undefined, AYR, 'owner', bad.impl, NOW), /Ayrshare: YouTube is not linked/);
  let p = (await loadPublishing(s, ORG)).posts[0];
  assert.deepEqual([p.status, p.attempts], ['failed', 1]);
  assert.equal(bad.header(0, 'authorization'), 'Bearer ayr-primary-key-123');
  assert.equal(bad.header(0, 'profile-key'), 'PROFILE-KEY-1234');
  assert.deepEqual(bad.body(0), { post: 'Fresh bread at dawn #bakery', platforms: ['youtube'], mediaUrls: [VID], isVideo: true, idempotencyKey: id, youTubeOptions: { title: 'Fresh bread, every morning' } });

  const ok = mockFetch([{ body: { status: 'success', posts: [{ status: 'success', id: 'ayr_post_1', postIds: [{ postUrl: 'https://youtube.com/shorts/abc' }] }] } }]);
  p = await publishDraft(s, ORG, id, undefined, AYR, 'owner', ok.impl, NOW);
  assert.equal(ok.calls[0].url, 'https://api.ayrshare.com/api/post');
  assert.equal(ok.body(0).scheduleDate, undefined, 'timing is SIXXAB\'s own queue now, not the service\'s');
  assert.equal(ok.body(0).idempotencyKey, `${id}-1`, 'a retry gets a fresh idempotency key');
  assert.deepEqual([p.status, p.scheduledFor, p.provider, p.providerId, p.postUrl, p.sentBy], ['sent', null, 'ayrshare', 'ayr_post_1', 'https://youtube.com/shorts/abc', 'owner']);
  await assert.rejects(publishDraft(s, ORG, id, undefined, AYR, 'owner', ok.impl, NOW), /not a draft/);
  await assert.rejects(discardPost(s, ORG, id, 'owner'), /Only a draft/);

  // An ad that is no longer approved can't go out.
  const [id2] = await draftPosts(s, ORG, { creativeId: ad, networks: ['youtube'], text: 'Second' }, 'owner');
  await decideCreative(s, ORG, ad, 'rejected', 'Wrong mood', 'owner');
  await assert.rejects(publishDraft(s, ORG, id2, undefined, AYR, 'owner', ok.impl, NOW), /no longer approved/);
  const actions = (await s.listAuditByActions(ORG, ['post.drafted', 'post.claimed', 'post.sent', 'post.failed'])).map((e) => e.action);
  assert.deepEqual(actions, ['post.drafted', 'post.claimed', 'post.failed', 'post.claimed', 'post.sent', 'post.drafted']);
});

const ok = (data: Record<string, unknown>) => ({ body: { data, error: null, successful: true, log_id: 'log_1' } });

test('connecting Instagram through Composio: a link for the business\'s own Composio user, then only that user\'s account is linked', async () => {
  const s = new MemoryStore();
  const cfg = mockFetch([{ body: { items: [{ id: 'ac_off', status: 'DISABLED', toolkit: { slug: 'instagram' } }, { id: 'ac_ig1', status: 'ENABLED', toolkit: { slug: 'instagram' } }] } }, { status: 201, body: { redirect_url: 'https://connect.composio.dev/link/lk_1', link_token: 'lk_1' } }]);
  const url = await composioConnectLink(CMP, ORG, 'https://sixxab.ai/app?tab=marketing&composio=instagram', cfg.impl);
  assert.equal(url, 'https://connect.composio.dev/link/lk_1');
  assert.equal(cfg.calls[0].url, 'https://backend.composio.dev/api/v3/auth_configs?toolkit_slug=instagram&limit=50');
  assert.equal(cfg.header(0, 'x-api-key'), 'cmp-key-456');
  assert.deepEqual(cfg.body(1), { auth_config_id: 'ac_ig1', user_id: 'sixxab-org-shop', callback_url: 'https://sixxab.ai/app?tab=marketing&composio=instagram' });
  // A set auth config skips the lookup.
  const set = mockFetch([{ status: 201, body: { redirect_url: 'https://connect.composio.dev/link/lk_2' } }]);
  await composioConnectLink({ ...CMP, COMPOSIO_INSTAGRAM_AUTH_CONFIG_ID: 'ac_mine' }, ORG, 'https://sixxab.ai/marketing?composio=instagram', set.impl);
  assert.equal(set.body(0).auth_config_id, 'ac_mine');
  await assert.rejects(composioConnectLink(CMP, ORG, 'http://evil.example/x', set.impl), /secure connection/);
  const noCfg = mockFetch([{ body: { items: [] } }]);
  await assert.rejects(composioConnectLink(CMP, ORG, 'https://sixxab.ai/app', noCfg.impl), /no Instagram auth config/);

  // Coming back: only accounts made for this business's Composio user count, and the newest active one is linked.
  const back = mockFetch([
    { body: { items: [{ id: 'ca_pending', user_id: 'sixxab-org-shop', status: 'INITIATED', toolkit: { slug: 'instagram' } }, { id: 'ca_shop123', user_id: 'sixxab-org-shop', status: 'ACTIVE', toolkit: { slug: 'instagram' } }] } },
    ok({ id: '987654321', user_id: '17841400000000001', username: 'lonestarbakery', account_type: 'BUSINESS' }),
  ]);
  const pub = await linkComposioInstagram(s, ORG, CMP, 'owner', back.impl);
  assert.deepEqual(pub, { provider: 'composio', networks: ['instagram'], channels: { instagram: '@lonestarbakery' } });
  assert.match(back.calls[0].url, /\/v3\/connected_accounts\?toolkit_slugs=instagram&limit=100&order_by=created_at&order_direction=desc&user_ids=sixxab-org-shop$/);
  assert.equal(back.calls[1].url, 'https://backend.composio.dev/api/v3.1/tools/execute/INSTAGRAM_GET_USER_INFO');
  assert.deepEqual(back.body(1), { connected_account_id: 'ca_shop123', user_id: 'sixxab-org-shop', arguments: { ig_user_id: 'me', fields: 'id,user_id,username,account_type' } });
  assert.deepEqual(await loadPublishLink(s, ORG), { provider: 'composio', instagram: IG });
  const none = mockFetch([{ body: { items: [{ id: 'ca_x', user_id: 'sixxab-org-shop', status: 'INITIATED' }] } }]);
  await assert.rejects(linkComposioInstagram(s, ORG, CMP, 'owner', none.impl), /finish the Composio page/);
  // Even if the API returned another business's account, it is not linked.
  const other = mockFetch([{ body: { items: [{ id: 'ca_other', user_id: 'sixxab-org-other', status: 'ACTIVE' }] } }]);
  await assert.rejects(linkComposioInstagram(s, ORG, CMP, 'owner', other.impl), /No Instagram|isn't connected/);

  // The admin can link an account already connected in the Composio project, if it is active.
  const adm = mockFetch([{ body: { items: [{ id: 'ca_sixxab', user_id: 'default', status: 'ACTIVE' }, { id: 'ca_dead', user_id: 'default', status: 'EXPIRED' }] } }, ok({ data: { id: '17841400000000002', username: 'sixxab_money' } })]);
  await adminLinkComposio(s, 'org-admin', CMP, 'ca_sixxab', 'admin', adm.impl);
  assert.deepEqual(publicLink(await loadPublishLink(s, 'org-admin'))!.channels, { instagram: '@sixxab_money' });
  const dead = mockFetch([{ body: { items: [{ id: 'ca_dead', user_id: 'default', status: 'EXPIRED' }] } }]);
  await assert.rejects(adminLinkComposio(s, 'org-admin', CMP, 'ca_dead', 'admin', dead.impl), /expired; reconnect/);
});

test('publishing to Instagram through Composio: a container from the ad, then publish; a Reel waits for processing; failures are clear', async () => {
  const s = new MemoryStore();
  const img = await approvedAd(s, 'image');
  await setPublishLink(s, ORG, { provider: 'composio', instagram: IG }, 'owner');
  const [id] = await draftPosts(s, ORG, { creativeId: img, networks: ['instagram'], text: 'Warm loaves at 6 AM #bakery' }, 'owner');
  const m = mockFetch([ok({ id: 'cont_1' }), ok({ id: '18000000000000001' }), ok({ id: '18000000000000001', permalink: 'https://www.instagram.com/p/ABC123/' })]);
  const p = await publishDraft(s, ORG, id, undefined, CMP, 'owner', m.impl, NOW);
  assert.deepEqual(m.calls.map((c) => c.url.split('/').pop()), ['INSTAGRAM_POST_IG_USER_MEDIA', 'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH', 'INSTAGRAM_GET_IG_MEDIA']);
  assert.deepEqual(m.body(0).arguments, { ig_user_id: '17841400000000001', caption: 'Warm loaves at 6 AM #bakery', image_url: IMG });
  assert.equal(m.body(0).connected_account_id, 'ca_shop123');
  assert.deepEqual(m.body(1).arguments, { ig_user_id: '17841400000000001', creation_id: 'cont_1', max_wait_seconds: 30, poll_interval_seconds: 3 });
  assert.deepEqual([p.status, p.provider, p.providerId, p.postUrl, p.sentBy], ['sent', 'composio', '18000000000000001', 'https://www.instagram.com/p/ABC123/', 'owner']);

  // A video goes as a Reel shared to the feed, and the publish step waits up to 150 seconds for Instagram.
  const vid = await approvedAd(s, 'video');
  const [v] = await draftPosts(s, ORG, { creativeId: vid, networks: ['instagram'], text: 'Watch the bake' }, 'owner');
  const mv = mockFetch([ok({ id: 'cont_2' }), ok({ id: '18000000000000002' }), { status: 500, body: {} }]);
  const pv = await publishDraft(s, ORG, v, undefined, CMP, 'owner', mv.impl, NOW);
  assert.deepEqual(mv.body(0).arguments, { ig_user_id: '17841400000000001', caption: 'Watch the bake', video_url: VID, media_type: 'REELS', share_to_feed: true });
  assert.equal((mv.body(1).arguments as { max_wait_seconds: number }).max_wait_seconds, 150);
  assert.deepEqual([pv.status, pv.postUrl], ['sent', ''], 'a missing permalink does not undo a published post');

  // Instagram's own refusal is recorded; a PNG gets a hint about JPEG.
  await requestCreative(s, ORG, { kind: 'image', brief: 'A second loaf on the counter at dawn', headline: 'Rye', primaryText: 'x', cta: 'Book now' }, await loadCreatives(s, ORG, 'growth'), 'owner');
  const png = (await loadCreatives(s, ORG, 'growth')).creatives.find((c) => c.headline === 'Rye')!;
  await saveCreativeResult(s, ORG, { id: png.id, mediaUrl: 'https://media.viewmax.io/users/u1/generated/rye.png' }, 'Ad studio');
  await decideCreative(s, ORG, png.id, 'approved', '', 'owner');
  const [r] = await draftPosts(s, ORG, { creativeId: png.id, networks: ['instagram'], text: 'Rye' }, 'owner');
  const bad = mockFetch([{ body: { data: {}, error: 'Only photo or video can be accepted as media type.', successful: false } }]);
  await assert.rejects(publishDraft(s, ORG, r, undefined, CMP, 'owner', bad.impl, NOW), /Instagram: Only photo or video can be accepted as media type\. \(Instagram takes JPEG photos/);
  assert.equal(bad.calls.length, 1, 'nothing is published after a failed container');
  const auth = mockFetch([{ status: 401, body: { error: { message: 'Invalid API key', code: 401 } } }]);
  await assert.rejects(publishDraft(s, ORG, r, undefined, CMP, 'owner', auth.impl, NOW), /Composio: Invalid API key/);
  assert.equal((await loadPublishing(s, ORG, NOW)).posts.find((x) => x.id === r)!.attempts, 2);

  // Instagram rules at drafting: no tall 9:16 images in the feed, and at most 30 hashtags.
  await requestCreative(s, ORG, { kind: 'image', format: '9:16', brief: 'A tall poster of the bakery front at night', headline: 'Tall', primaryText: 'x', cta: 'Book now' }, await loadCreatives(s, ORG, 'growth'), 'owner');
  const tall = (await loadCreatives(s, ORG, 'growth')).creatives.find((c) => c.headline === 'Tall')!;
  await saveCreativeResult(s, ORG, { id: tall.id, mediaUrl: IMG }, 'Ad studio');
  await decideCreative(s, ORG, tall.id, 'approved', '', 'owner');
  await assert.rejects(draftPosts(s, ORG, { creativeId: tall.id, networks: ['instagram'], text: 'Tall' }, 'owner'), /this ad is 9:16/);
  await assert.rejects(draftPosts(s, ORG, { creativeId: img, networks: ['instagram'], text: Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(' ') }, 'owner'), /at most 30 hashtags/);
});

test('scheduling: Schedule puts the post on the queue (nothing is sent), it can be cancelled, and the scheduler sends it when due', async () => {
  const s = new MemoryStore();
  const img = await approvedAd(s, 'image');
  await setPublishLink(s, ORG, { provider: 'composio', instagram: IG }, 'owner');
  const [a, b, c] = await draftPosts(s, ORG, { creativeId: img, networks: ['instagram'], text: 'One' }, 'owner')
    .then(async (x) => [...x, ...(await draftPosts(s, ORG, { creativeId: img, networks: ['instagram'], text: 'Two' }, 'owner')), ...(await draftPosts(s, ORG, { creativeId: img, networks: ['instagram'], text: 'Three' }, 'owner'))]);
  const none = mockFetch([]);
  await assert.rejects(publishDraft(s, ORG, a, '2026-11-24T18:05:00Z', CMP, 'owner', none.impl, NOW), /at least 10 minutes/);
  let p = await publishDraft(s, ORG, a, '2026-11-24T19:00:00Z', CMP, 'owner', none.impl, NOW);
  assert.deepEqual([p.status, p.scheduledFor, p.scheduledBy], ['scheduled', '2026-11-24T19:00:00Z', 'owner']);
  await publishDraft(s, ORG, b, '2026-11-24T20:00:00Z', CMP, 'owner', none.impl, NOW);
  await publishDraft(s, ORG, c, '2026-11-24T21:00:00Z', CMP, 'owner', none.impl, NOW);
  assert.equal(none.calls.length, 0, 'scheduling sends nothing');
  let st = await loadPublishing(s, ORG, NOW);
  assert.deepEqual([st.scheduled, st.drafts], [3, 0]);
  await assert.rejects(publishDraft(s, ORG, a, undefined, CMP, 'owner', none.impl, NOW), /not a draft/, 'a scheduled post is not sent by a second press');

  // The owner cancels Two: back to the drafts. Three is discarded straight from the queue.
  await cancelScheduled(s, ORG, b, 'owner');
  await discardPost(s, ORG, c, 'owner');
  await assert.rejects(cancelScheduled(s, ORG, b, 'owner'), /not scheduled/);
  st = await loadPublishing(s, ORG, NOW);
  assert.deepEqual([st.scheduled, st.drafts, st.posts.length], [1, 1, 2]);

  // Before its time, the scheduler leaves it alone.
  const early = mockFetch([]);
  assert.deepEqual(await publishDue(s, [ORG], CMP, { now: new Date('2026-11-24T18:59:00Z'), fetchImpl: early.impl }), { checked: 0, sent: 0, failed: 0, missed: 0, left: 0 });
  // The daily backstop leaves a post that is only a few minutes late to the 10-minute runner.
  assert.equal((await publishDue(s, [ORG], CMP, { now: new Date('2026-11-24T19:05:00Z'), minLateMs: 20 * 60_000, fetchImpl: early.impl })).checked, 0);
  // At its time, it goes out, by the scheduler, on the owner's earlier press.
  const due = mockFetch([ok({ id: 'cont_9' }), ok({ id: '18000000000000009' }), ok({ permalink: 'https://www.instagram.com/p/XYZ/' })]);
  assert.deepEqual(await publishDue(s, [ORG, 'org-empty'], CMP, { now: new Date('2026-11-24T19:02:00Z'), fetchImpl: due.impl }), { checked: 1, sent: 1, failed: 0, missed: 0, left: 0 });
  p = (await loadPublishing(s, ORG, NOW)).posts.find((x) => x.id === a)!;
  assert.deepEqual([p.status, p.sentBy, p.scheduledFor, p.postUrl], ['sent', SCHEDULER, '2026-11-24T19:00:00Z', 'https://www.instagram.com/p/XYZ/']);
  const sentEvent = (await s.listAuditByActions(ORG, ['post.sent'])).at(-1)!;
  assert.match(String(sentEvent.detail.summary), /as owner scheduled/);
  // Running again sends nothing twice.
  assert.equal((await publishDue(s, [ORG], CMP, { now: new Date('2026-11-24T19:12:00Z'), fetchImpl: mockFetch([]).impl })).checked, 0);
});

test('scheduler safety: rechecks approval and the link, skips posts hours late, sends once when two runs meet, and flags a lost send', async () => {
  const s = new MemoryStore();
  const img = await approvedAd(s, 'image');
  await setPublishLink(s, ORG, { provider: 'composio', instagram: IG }, 'owner');
  const draft = async (t: string) => (await draftPosts(s, ORG, { creativeId: img, networks: ['instagram'], text: t }, 'owner'))[0];
  const late = await draft('Late'); const ok1 = await draft('On time');
  await publishDraft(s, ORG, late, '2026-11-24T19:00:00Z', CMP, 'owner', mockFetch([]).impl, NOW);
  await publishDraft(s, ORG, ok1, '2026-11-25T03:00:00Z', CMP, 'owner', mockFetch([]).impl, NOW);
  // The scheduler was down until 03:05 the next day: the 19:00 post is 8 hours late and is not sent.
  const run = mockFetch([ok({ id: 'cont_a' }), ok({ id: '18000000000000010' }), ok({})]);
  assert.deepEqual(await publishDue(s, [ORG], CMP, { now: new Date('2026-11-25T03:05:00Z'), fetchImpl: run.impl }), { checked: 2, sent: 1, failed: 0, missed: 1, left: 0 });
  const st = await loadPublishing(s, ORG, NOW);
  assert.match(st.posts.find((p) => p.id === late)!.error, /missed its scheduled time/);
  assert.equal(st.posts.find((p) => p.id === ok1)!.status, 'sent');

  // The ad was rejected after scheduling: the post does not go out.
  const rej = await draft('Rejected later');
  await publishDraft(s, ORG, rej, '2026-11-24T19:00:00Z', CMP, 'owner', mockFetch([]).impl, NOW);
  await decideCreative(s, ORG, img, 'rejected', 'Off brand', 'owner');
  const none = mockFetch([]);
  assert.deepEqual(await publishDue(s, [ORG], CMP, { now: new Date('2026-11-24T19:01:00Z'), fetchImpl: none.impl }), { checked: 1, sent: 0, failed: 1, missed: 0, left: 0 });
  assert.equal(none.calls.length, 0);
  assert.match((await loadPublishing(s, ORG, NOW)).posts.find((p) => p.id === rej)!.error, /no longer approved/);
});

test('claims: a second sender backs off, and a send that never reported back shows as failed so it can be checked and retried', async () => {
  const s = new MemoryStore();
  const img = await approvedAd(s, 'image');
  await setPublishLink(s, ORG, { provider: 'composio', instagram: IG }, 'owner');
  const [id] = await draftPosts(s, ORG, { creativeId: img, networks: ['instagram'], text: 'Once' }, 'owner');
  await publishDraft(s, ORG, id, '2026-11-24T19:00:00Z', CMP, 'owner', mockFetch([]).impl, NOW);
  // Another run has just claimed it.
  await s.audit({ id: 'c0', orgId: ORG, at: new Date(Date.now() + 5).toISOString(), actor: SCHEDULER, action: 'post.claimed', taskId: null, detail: { id, claim: 'other-run' } });
  const second = mockFetch([]);
  assert.deepEqual(await publishDue(s, [ORG], CMP, { now: new Date('2026-11-24T19:01:00Z'), fetchImpl: second.impl }), { checked: 0, sent: 0, failed: 0, missed: 0, left: 0 }, 'a post going out is not due again');
  await assert.rejects(cancelScheduled(s, ORG, id, 'owner'), /going out now/);
  assert.equal(second.calls.length, 0);
  // 20 minutes later that run has still not reported back: the post shows as failed with a warning to check Instagram first.
  const later = new Date(Date.now() + 20 * 60_000);
  let p = (await loadPublishing(s, ORG, later)).posts[0];
  assert.equal(p.status, 'failed');
  assert.match(p.error, /Check your Instagram before trying again/);
});

test('agent: the Social Publisher reports to the CMO, only drafts, and its goal covers approved ads without posts', async () => {
  const agent = getAgent('social-publisher')!;
  assert.equal(agent.reportsTo, 'cmo');
  assert.deepEqual(agent.tools, ['recall', 'draft_social_post']);
  assert.equal(TOOLS.draft_social_post.taskType, undefined);
  const s = new MemoryStore();
  const ad = await approvedAd(s, 'image');
  const ctx = { store: s, orgId: ORG, agent } as never;
  assert.match(String(await TOOLS.draft_social_post.execute({ creativeId: ad, network: 'instagram', text: 'Fresh bread at dawn' }, ctx)), /Drafted the Instagram post/);
  const st = await loadPublishing(s, ORG);
  assert.equal(st.posts[0].draftedBy, 'Social Publisher');

  const creatives = (await loadCreatives(s, ORG, 'growth')).creatives;
  assert.equal(publishingGoal({ business: 'Lone Star Bakery', voice: 'warm', avoid: '', creatives, posts: st.posts, networks: ['instagram'] }), '', 'the ad already has a draft');
  const goal = publishingGoal({ business: 'Lone Star Bakery', voice: 'warm', avoid: 'health claims', creatives, posts: [], networks: ['instagram', 'x'] });
  assert.match(goal, /Draft social posts for Lone Star Bakery/);
  assert.match(goal, new RegExp(`Ad ${ad}: image`));
  assert.match(goal, /x \(X, up to 280 characters\)/);
  assert.match(goal, /You only draft/);
  assert.equal(publishingGoal({ business: '', voice: '', avoid: '', creatives, posts: [], networks: [] }), '');
  assert.deepEqual(channelNetworks(['Instagram Reels', 'Google Business Profile', 'Email', 'TikTok', 'X (Twitter)']), ['instagram', 'tiktok', 'x', 'google']);
});
