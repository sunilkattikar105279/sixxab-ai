// The Ads Agent flow: the customer's brief and its approval, UGC video ads in the studio queue, tracked funnel links per
// ad, results per ad from the funnel through to revenue, and the Ads Agent's card. Nothing is made, posted or spent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { getAgent } from '../core/agents.js';
import { TOOLS } from '../core/tools.js';
import { recordPayment } from '../core/marketing.js';
import { FUNNEL_ACTOR, type ApptState, type Qualification } from '../core/appointments.js';
import { adCampaign, adLink, computeCreatives, decideCreative, loadCreatives, requestCreative, saveCreativeResult, studioQueue, type Creative } from '../core/creatives.js';
import { adResults, adsAgentGoal, approveBrief, briefGaps, cleanAssets, cleanBrief, loadBrief, prefillBrief, saveBrief } from '../core/adbrief.js';
import { draftPosts } from '../core/publishing.js';

const ORG = 'org-ads';
const VID = 'https://media.viewmax.io/users/u1/ugc/1/ad.mp4';
const ugc = (script: string) => ({ kind: 'ugc', format: '4:5', brief: 'A gym owner in her 30s talks to camera in her studio, warm morning light', script, headline: 'Calls booked while you coach', primaryText: 'We fill your calendar with qualified calls.', cta: 'Book now' });
const SCRIPT = 'I was tired of chasing leads. Now qualified calls land on my calendar every week. Tap below and book a call.';

test('UGC ads: tall, need a short spoken script, count as videos, and reach the studio queue with the script', async () => {
  const s = new MemoryStore();
  const starter = await loadCreatives(s, ORG, 'starter');
  await assert.rejects(requestCreative(s, ORG, ugc('Book now.'), starter, 'owner'), /two or three short sentences/);
  await assert.rejects(requestCreative(s, ORG, ugc(Array(45).fill('word').join(' ')), starter, 'owner'), /40 words or fewer/);
  await requestCreative(s, ORG, ugc(SCRIPT), starter, 'owner');
  const st = await loadCreatives(s, ORG, 'starter');
  const c = st.creatives[0];
  assert.deepEqual([c.kind, c.format, c.script], ['ugc', '9:16', SCRIPT]);
  assert.equal(st.allowance.usedVideos, 1, 'a UGC ad counts as a video');
  assert.equal(st.allowance.usedImages, 0);
  // An image never keeps a script.
  await requestCreative(s, ORG, { ...ugc(SCRIPT), kind: 'image' }, st, 'owner');
  assert.equal((await loadCreatives(s, ORG, 'starter')).creatives[0].script, '');

  const q = await studioQueue(s, [ORG], async () => ({ business: 'Iron Gym', voice: 'friendly', avoid: '' }));
  const job = q.find((j) => j.kind === 'ugc')!;
  assert.equal(job.script, SCRIPT);
  await saveCreativeResult(s, ORG, { id: c.id, mediaUrl: VID, credits: 14, model: 'MiniMax H3 Max' }, 'Ad studio');
  await decideCreative(s, ORG, c.id, 'approved', '', 'owner');
  assert.equal((await loadCreatives(s, ORG, 'starter')).creatives.find((x) => x.id === c.id)!.status, 'approved');
});

test('tracked links: each ad gets its own campaign tag, and posts send clicks to the funnel when it is on', async () => {
  const id = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  assert.equal(adCampaign(id), 'ad-1a2b3c4d');
  assert.equal(adLink('https://sixxab.ai/q/abc', id), 'https://sixxab.ai/q/abc?s=instagram&c=ad-1a2b3c4d');
  assert.equal(adLink('https://sixxab.ai/q/abc', id, 'facebook'), 'https://sixxab.ai/q/abc?s=facebook&c=ad-1a2b3c4d');

  const s = new MemoryStore();
  await requestCreative(s, ORG, ugc(SCRIPT), await loadCreatives(s, ORG, 'starter'), 'owner');
  const c = (await loadCreatives(s, ORG, 'starter')).creatives[0];
  await saveCreativeResult(s, ORG, { id: c.id, mediaUrl: VID }, 'Ad studio');
  await decideCreative(s, ORG, c.id, 'approved', '', 'owner');
  await draftPosts(s, ORG, { creativeId: c.id, networks: ['facebook', 'instagram', 'tiktok'], text: 'Fill your calendar.', leadLink: 'https://sixxab.ai/f/form1', funnelLink: 'https://sixxab.ai/q/abc' }, 'owner');
  const posts = (await s.listAuditByActions(ORG, ['post.drafted'])).map((e) => e.detail as { network: string; text: string; kind: string });
  const fb = posts.find((p) => p.network === 'facebook')!;
  assert.match(fb.text, new RegExp(`https://sixxab\\.ai/q/abc\\?s=facebook&c=${adCampaign(c.id)}$`));
  assert.doesNotMatch(fb.text, /\/f\/form1/, 'the funnel takes the click instead of the lead form');
  assert.equal(posts.find((p) => p.network === 'instagram')!.text, 'Fill your calendar.', 'Instagram captions get no link');
  assert.equal(posts.find((p) => p.network === 'tiktok')!.kind, 'ugc', 'a UGC ad posts as a video');
});

test('brief: starts from the marketing answers, asks for what is missing, and only an approved brief with no gaps feeds the agent', async () => {
  const seed = prefillBrief({ services: 'Done-for-you Meta ads', bestCustomer: 'Coaches with a $2k+ offer', location: 'USA', voice: 'plain', avoid: 'income claims' });
  assert.deepEqual([seed.offer, seed.audience, seed.area, seed.dailyBudget, seed.goal, seed.images, seed.ugc], ['Done-for-you Meta ads', 'Coaches with a $2k+ offer', 'USA', 25, 'calls', 3, 1]);
  assert.deepEqual(briefGaps(seed), ['What does it cost, or where does the price start?', 'Who should present the UGC videos: their age, look and setting?']);
  assert.equal(prefillBrief({}, 'INR').dailyBudget, 2000);

  assert.throws(() => cleanBrief({ dailyBudget: 0 }, seed), /between 1 and 1000 USD/);
  assert.throws(() => cleanBrief({ images: 0, ugc: 0 }, seed), /at least one/);
  const c = cleanBrief({ price: 'from $1,500 a month', presenter: 'a coach in their 40s at a desk', images: 99, ugc: -2, channels: ['instagram', 'tiktok'], goal: 'nope' }, seed);
  assert.deepEqual([c.images, c.ugc, c.channels, c.goal], [6, 0, ['instagram'], 'calls']);
  assert.deepEqual(cleanAssets(['https://acme.test/a.jpg?x=1', 'http://acme.test/b.jpg', 'https://u:p@acme.test/c.jpg', 'not a link']), ['https://acme.test/a.jpg']);

  const s = new MemoryStore();
  const answers = { services: 'Done-for-you Meta ads', bestCustomer: 'Coaches', location: 'USA' };
  let brief = await loadBrief(s, ORG, answers);
  await assert.rejects(approveBrief(s, ORG, brief, 'owner'), /Save the brief first/);
  brief = await saveBrief(s, ORG, { ugc: 1 }, brief, 'owner');
  await assert.rejects(approveBrief(s, ORG, brief, 'owner'), /The brief still needs: What does it cost/);
  brief = await saveBrief(s, ORG, { price: 'from $1,500 a month', presenter: 'a coach in their 40s at a desk' }, await loadBrief(s, ORG, answers), 'owner');
  await approveBrief(s, ORG, brief, 'owner');
  const approved = await loadBrief(s, ORG, answers);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.approvedBy, 'owner');
  // Any change sends it back for the owner's yes.
  await saveBrief(s, ORG, { dailyBudget: 30 }, approved, 'owner');
  const changed = await loadBrief(s, ORG, answers);
  assert.deepEqual([changed.status, changed.dailyBudget, changed.price], ['draft', 30, 'from $1,500 a month']);
});

test('agent: the Ads Agent reports to the CMO, only queues ads, and its goal sticks to the brief and the allowance', async () => {
  const agent = getAgent('ads-agent')!;
  assert.equal(agent.reportsTo, 'cmo');
  assert.deepEqual(agent.tools, ['recall', 'save_creative_brief']);
  assert.match(agent.instructions, /never invent prices/);
  assert.ok((TOOLS.save_creative_brief.spec.input_schema as { properties: { kind: { enum: string[] } } }).properties.kind.enum.includes('ugc'));

  const s = new MemoryStore();
  await recordPayment(s, ORG, { provider: 'stripe', ref: 'cs_test_9', subscriptionId: 'sub_9', planId: 'starter', amount: 79, currency: 'USD', mode: 'test', kind: 'first', payer: '' }, 'stripe');
  const ctx = { store: s, orgId: ORG, agent } as never;
  assert.match(String(await TOOLS.save_creative_brief.execute(ugc(SCRIPT), ctx)), /Queued the UGC video ad "Calls booked while you coach"/);
  assert.equal((await loadCreatives(s, ORG, 'starter')).creatives[0].requestedBy, 'Ads Agent');

  const brief = { ...prefillBrief({ services: 'Meta ads', bestCustomer: 'Coaches', location: 'USA', avoid: 'income claims' }), price: '$1,500', presenter: 'a coach in their 40s', status: 'approved' as const };
  const goal = adsAgentGoal({ business: 'SIXXAB', brief, allowance: computeCreatives([], 'starter').allowance, funnelOn: true });
  assert.match(goal, /Make 3 image ads \(kind image, format 4:5\) and 1 UGC video ad \(kind ugc\)/);
  assert.match(goal, /book a call through the qualifying page/);
  assert.match(goal, /Mention no price except "\$1,500"/);
  assert.match(goal, /Never say or show: income claims/);
  assert.match(goal, /claim none/);
  const nearlySpent = { ...computeCreatives([], 'starter').allowance, usedImages: 19, usedVideos: 4 };
  assert.match(adsAgentGoal({ business: 'SIXXAB', brief, allowance: nearlySpent, funnelOn: false }), /Make 1 image ad .* and 0 UGC video ads .*That is all the plan has left/);
});

test('results: funnel leads add up per ad, through qualified, booked, showed, won and revenue', () => {
  const ad = (id: string, status: Creative['status'] = 'approved') => ({ id, kind: 'image', headline: `Ad ${id.slice(0, 4)}`, brief: '', status } as Creative);
  const a1 = ad('aaaa1111-0000-4000-8000-000000000001');
  const a2 = ad('bbbb2222-0000-4000-8000-000000000002');
  const a3 = ad('cccc3333-0000-4000-8000-000000000003', 'made');
  const q = (contactId: string, campaign: string, qualified = true, by = FUNNEL_ACTOR) => ({ contactId, campaign, qualified, by } as Qualification);
  const state = {
    quals: [q('p1', adCampaign(a1.id)), q('p2', adCampaign(a1.id), false), q('p3', adCampaign(a2.id)), q('p4', 'Winter push'), q('p1', 'later visit'), q('p5', adCampaign(a1.id), true, 'owner')],
    appts: [{ contactId: 'p1', status: 'booked', outcome: 'showed' }, { contactId: 'p3', status: 'cancelled', outcome: null }],
  } as unknown as ApptState;
  const contacts = [{ id: 'p1', stage: 'won', value: 3000 }, { id: 'p2', stage: 'new', value: 0 }, { id: 'p3', stage: 'qualified', value: 0 }, { id: 'p4', stage: 'won', value: 500 }, { id: 'p5', stage: 'new', value: 0 }] as never;
  const r = adResults(state, contacts, [a1, a2, a3]);
  assert.deepEqual(r.rows.map((x) => x.creativeId), [a1.id, a2.id], 'approved ads only, unless an unapproved one already has leads');
  const one = r.rows[0];
  assert.deepEqual([one.leads, one.qualified, one.booked, one.showed, one.won, one.revenue], [2, 1, 1, 1, 1, 3000]);
  assert.deepEqual([r.rows[1].leads, r.rows[1].booked], [1, 0], 'a cancelled call is not a booking');
  assert.deepEqual([r.untracked.leads, r.untracked.won, r.untracked.revenue], [1, 1, 500], 'an owner-entered lead is not a funnel lead');
});
