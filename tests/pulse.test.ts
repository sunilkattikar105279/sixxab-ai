// The live business dashboard (core/pulse.ts, server/money-stats.ts): the journey funnel per property, live versus test
// money, the four tracker signs, and the honest "No data source" where a property has nothing behind it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, PROPERTIES, computePulse, crmFromEvents, propertyOf, slimContacts, trackerOf, type PulseInput, type SlimCrmEvent } from '../core/pulse.js';
import { paymentSetup } from '../core/payments.js';
import { moneyStats } from '../server/money-stats.js';
import type { AuditEvent } from '../core/types.js';

const NOW = Date.parse('2026-12-19T10:00:00Z');
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
let n = 0;
const ev = (action: string, detail: Record<string, unknown>, daysAgo = 1, orgId = 'org-a'): AuditEvent => ({ id: `e${++n}`, orgId, at: iso(daysAgo), actor: 'x', action, taskId: null, detail });
const contact = (id: string, niche: string, daysAgo = 1, value = 0): SlimCrmEvent => ({ action: 'crm.contact', at: iso(daysAgo), id, niche, value: String(value) });
const stage = (id: string, s: string, daysAgo = 0.5): SlimCrmEvent => ({ action: 'crm.stage', at: iso(daysAgo), contactId: id, stage: s });

const base = (over: Partial<PulseInput> = {}): PulseInput => ({
  now: NOW, crm: crmFromEvents([], NOW), events: [], network: null, league: null, appt: null, tasks: [], approvalsPending: 0, workspaces: 3,
  pay: paymentSetup({}), money: null, ...over,
});

test('the slim CRM keeps the latest niche and stage and drops removed contacts', () => {
  const list = slimContacts([
    contact('a', 'SIXXAB Money: Coaching'), stage('a', 'contacted'),
    contact('b', 'SIXXAB Brands: Skincare'), { action: 'crm.removed', at: iso(0.2), contactId: 'b' },
    contact('a', 'SIXXAB School: Tutoring', 0.4),
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].line, 'SIXXAB School');
  assert.equal(list[0].stage, 'contacted');
});

test('the journey funnel counts every contact that reached a stage, per property, and lost apart', () => {
  const crm = [
    contact('1', 'SIXXAB Money: a', 20), contact('2', 'SIXXAB Money: b'), contact('3', 'SIXXAB Money: c'), contact('4', 'SIXXAB Money: d'),
    stage('2', 'contacted'), stage('3', 'proposal'), stage('4', 'lost'),
    contact('5', 'Roofing'), stage('5', 'won'),
  ];
  const v = computePulse(base({ crm: crmFromEvents(crm, NOW) }));
  const money = v.properties.find((p) => p.id === 'money')!;
  assert.deepEqual(money.journey.stages, [4, 2, 1, 1, 0, null], 'Prospects, Contacted, Qualified, Proposal, Won; Paying has no source');
  assert.equal(money.journey.lost, 1);
  const platform = v.properties.find((p) => p.id === 'platform')!;
  assert.deepEqual(platform.journey.stages.slice(0, 5), [1, 1, 1, 1, 1], 'a lead with no line prefix belongs to the platform');
  assert.equal(v.journeyAll.stages[0], 5);
  assert.equal(money.newProspects.reduce((a, b) => a + b, 0), 3, 'the one added 20 days ago is outside the 14-day chart');
  assert.equal(v.sales.openDeals, 3, 'lead, contacted and proposal are open; won and lost are not');
});

test('live money counts as revenue and test money never does', () => {
  const events = [
    ev('marketing.payment', { amount: 249, currency: 'USD', mode: 'live', provider: 'stripe', ref: 'r1' }, 1, 'org-b'),
    ev('marketing.payment', { amount: 79, currency: 'USD', mode: 'test', provider: 'stripe', ref: 'r2' }),
    ev('brands.payment', { amount: 499, currency: 'INR', mode: 'test', provider: 'razorpay', ref: 'r3' }),
    ev('brands.payment', { amount: 100, currency: 'INR', mode: 'live', provider: 'razorpay', ref: 'r4' }, 1, 'org-c'),
  ];
  const v = computePulse(base({ events }));
  assert.deepEqual(v.finance.live, { usd: 249, inr: 100 });
  assert.equal(v.finance.test.count, 2);
  assert.deepEqual(v.finance.byProperty.brands, { usd: 0, inr: 100 });
  assert.equal(v.properties.find((p) => p.id === 'platform')!.journey.stages[5], 1, 'one paying business on the platform');
});

test('payments in test mode make the finance sign wait on the owner; a live payment makes it move', () => {
  const testPay = paymentSetup({ STRIPE_SECRET_KEY: 'sk_test_abc' });
  const quiet = computePulse(base({ pay: testPay }));
  const sign = quiet.properties.find((p) => p.id === 'platform')!.signs.finance;
  assert.equal(sign.state, 'warn');
  assert.match(sign.detail, /test mode/);
  assert.equal(quiet.finance.providers.find((p) => p.name.startsWith('Stripe'))!.state, 'test');
  const paid = computePulse(base({ pay: testPay, events: [ev('marketing.payment', { amount: 10, currency: 'USD', mode: 'live' })] }));
  assert.equal(paid.properties.find((p) => p.id === 'platform')!.signs.finance.state, 'good');
});

test('failed posts and stopped agent tasks turn their signs red; approvals waiting turn workflow amber', () => {
  const events = [ev('post.drafted', { id: 'p1' }, 3), ev('post.failed', { id: 'p1', summary: 'The LinkedIn post did not go out' }, 1), ev('post.sent', { id: 'p2' }, 2)];
  const v = computePulse(base({ events, approvalsPending: 2 }));
  const p = v.properties.find((x) => x.id === 'platform')!;
  assert.equal(p.signs.business.state, 'bad');
  assert.equal(p.signs.workflow.state, 'warn');
  assert.deepEqual(v.sales.posts, { sent7: 1, scheduled: 0, drafted: 0, failed7: 1 });
  const stopped = computePulse(base({ tasks: [{ status: 'failed', createdAt: iso(0.5), updatedAt: iso(0.2) }] }));
  assert.equal(stopped.properties.find((x) => x.id === 'platform')!.signs.workflow.state, 'bad');
});

test('the library has no sales or visit source, its prospects come from its CRM lines, and Money says what it needs until its database is connected', () => {
  const v = computePulse(base());
  const lib = v.properties.find((p) => p.id === 'library')!;
  for (const t of ['business', 'finance', 'workflow'] as const) assert.equal(lib.signs[t].state, 'none');
  assert.equal(lib.kpis[0].label, 'Prospects in CRM');
  assert.equal(lib.journey.stages.at(-1), null, 'book sales run on Payhip, so Paying has no source');
  const money = v.properties.find((p) => p.id === 'money')!;
  assert.equal(money.signs.workflow.state, 'none');
  assert.equal(v.workflows.moneyJoin, null);
  assert.ok(v.sources.some((s) => s.name.startsWith('Money') && s.state === 'none'));
  const connected = computePulse(base({ money: { members: 40, newMembers7: 5, founding: 40, joinRequests: 12, waiting: 3, joined: 8, briefs7: 6 } }));
  const m = connected.properties.find((p) => p.id === 'money')!;
  assert.equal(m.signs.workflow.state, 'warn');
  assert.equal(m.signs.customer.value, '40 members');
  assert.deepEqual(connected.workflows.moneyJoin, { waiting: 3, joined: 8, total: 12 });
});

test('brand founders, stores and open store orders come from every brand workspace', () => {
  const events = [
    ev('brands.signup', { page: 'start' }, 2, 'b1'), ev('brands.signup', { page: 'full' }, 9, 'b2'),
    ev('brands.store.saved', {}, 1, 'b1'),
    ev('brands.order', { orderId: 'o1', total: 450 }, 1, 'b1'), ev('brands.order', { orderId: 'o2', total: 300 }, 1, 'b1'),
    ev('brands.order.status', { orderId: 'o2', status: 'delivered' }, 0.5, 'b1'),
  ];
  const v = computePulse(base({ events }));
  const b = v.properties.find((p) => p.id === 'brands')!;
  assert.equal(b.signs.customer.value, '2 founders');
  assert.equal(b.signs.workflow.value, '1 order open');
  assert.equal(v.finance.brandStoreSales, 750);
  assert.deepEqual(v.workflows.brandOrders, { new: 1, delivered: 1 });
});

test('activity and the feed sort events into the four trackers', () => {
  assert.equal(trackerOf('marketing.payment'), 'finance');
  assert.equal(trackerOf('lead.captured'), 'customer');
  assert.equal(trackerOf('post.sent'), 'business');
  assert.equal(trackerOf('autopilot.ran'), 'workflow');
  assert.equal(propertyOf('brands.order'), 'brands');
  assert.equal(propertyOf('network.school_enroll'), 'school');
  const v = computePulse(base({ crm: crmFromEvents([contact('x', 'SIXXAB AI: dental', 0)], NOW), events: [ev('lead.captured', { summary: 'Lead from the website form' }, 0), ev('post.sent', { id: 'p', summary: 'Published' }, 0)] }));
  const today = v.activity[v.activity.length - 1].counts;
  assert.equal(today.customer, 2);
  assert.equal(today.business, 1);
  assert.equal(v.feed[0].text, 'Published');
  assert.equal(v.days.length, 14);
  assert.equal(v.properties.length, PROPERTIES.length);
});

test('Money counts come from its own database, counts only, and null when its tables are not there', async () => {
  const calls: string[] = [];
  const counts: Record<string, number> = { join_requests: 12, profiles: 40 };
  const fake = (async (url: string) => {
    calls.push(url);
    const path = url.split('/rest/v1/')[1];
    const table = path.split('?')[0];
    const n = path.includes('status=eq.requested') ? 3 : path.includes('status=eq.joined') ? 8 : path.includes('created_at') ? 5 : path.includes('founding_number') ? 40 : counts[table] ?? 0;
    return new Response(null, { status: 200, headers: { 'content-range': `0-0/${n}` } });
  }) as unknown as typeof fetch;
  const s = await moneyStats({ MONEY_SUPABASE_URL: 'https://money.example.co', MONEY_SUPABASE_SERVICE_ROLE_KEY: 'k' }, NOW, fake);
  assert.deepEqual(s, { members: 40, newMembers7: 5, founding: 40, joinRequests: 12, waiting: 3, joined: 8, briefs7: 5 });
  assert.ok(calls.every((c) => c.startsWith('https://money.example.co/rest/v1/') && c.includes('limit=1')));
  const missing = (async () => new Response('{"message":"relation does not exist"}', { status: 404 })) as unknown as typeof fetch;
  assert.equal(await moneyStats({ SUPABASE_URL: 'https://main.example.co', SUPABASE_SERVICE_ROLE_KEY: 'k' }, NOW, missing), null);
  assert.equal(await moneyStats({}, NOW, missing), null);
});

test('the dashboard route reads the admin workspace, every workspace\'s light events and the network home, and nothing else', async () => {
  const { buildPulse } = await import('../server/routes/pulse.js');
  const asked: string[] = [];
  const readCrm = async (org: string) => { asked.push(`crm:${org}`); return crmFromEvents([contact('a', 'SIXXAB Brands: candles', 0)], NOW); };
  const store = {
    listAuditAcrossOrgs: async (actions: string[]) => { asked.push(`all:${actions.includes('crm.contact') ? 'crm' : 'light'}`); return [ev('brands.signup', { page: 'start', summary: 'Signed up' }, 0, 'b1')]; },
    listAuditByActions: async (org: string, actions: string[]) => { asked.push(`${org}:${actions[0]}`); return org === 'home' ? [ev('network.home', { summary: 'home' }, 30, 'home')] : []; },
    listTasks: async () => [], listApprovals: async () => [], listOrgIds: async () => ['admin', 'b1', 'home'],
  };
  const noMoney = (async () => new Response(null, { status: 404 })) as unknown as typeof fetch;
  const v = await buildPulse(store as never, readCrm, 'admin', 'home', {}, NOW, noMoney);
  assert.deepEqual(asked.sort(), ['admin:appt.funnel', 'all:light', 'crm:admin', 'home:network.home']);
  assert.equal(v.properties.find((p) => p.id === 'brands')!.journey.stages[0], 1);
  assert.equal(v.properties.find((p) => p.id === 'brands')!.signs.customer.value, '1 founder');
  assert.equal(v.workflows.cxo?.active, 0, 'the network is read from its home workspace');
  assert.equal(v.properties.find((p) => p.id === 'platform')!.kpis[0].value, '3');
});

test('the CRM table picture and the event picture give the same journey', () => {
  const events = [contact('1', 'SIXXAB Money: a', 2), contact('2', 'SIXXAB Money: b', 2), stage('2', 'qualified'), contact('3', 'SIXXAB CxO: c', 1), stage('3', 'lost')];
  const fromEvents = computePulse(base({ crm: crmFromEvents(events, NOW) }));
  const table = { source: 'table' as const, total: 3, openValue: 0, lines: { 'SIXXAB Money': { lead: 1, qualified: 1 }, 'SIXXAB CxO': { lost: 1 } }, recent: crmFromEvents(events, NOW).recent };
  const fromTable = computePulse(base({ crm: table }));
  assert.deepEqual(fromTable.journeyAll, fromEvents.journeyAll);
  assert.deepEqual(fromTable.properties.map((p) => p.journey.stages), fromEvents.properties.map((p) => p.journey.stages));
  assert.deepEqual(fromTable.properties.map((p) => p.newProspects), fromEvents.properties.map((p) => p.newProspects));
  assert.match(fromTable.sources[0].note, /contacts table/);
});
