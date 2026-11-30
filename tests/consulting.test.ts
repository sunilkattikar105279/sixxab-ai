// Consulting lead assignment: every sixxab.ai lead channel reaches the right person for its first assessment. The router
// picks a lane and ranks members; a person assigns (L2); members accept within 4 business hours or the lead moves on;
// misses bench a member; a person converts the lead into a staffing request with its source and deal kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { loadCrm, upsertContact } from '../core/crm.js';
import { createRequest, decideMatch, networkGate, saveMember, sendOffers, replyToOffer, setGateLevel, setMemberStatus, type Member } from '../core/network.js';
import {
  LEAD_SLA, addBusinessHours, adminDesk, assignLead, closeLead, convertLead, leadDraftFromDeal, loadNetworkAndDesk, memberLeads, openLead,
  recommendLead, replyToLead, routeLane, submitMemberLead, updateLead, type ConsultingLead, type LeadDesk,
} from '../core/consulting.js';

const NET = 'org-network';
const ADMIN = 'owner@sixxab.ai';
const T0 = Date.parse('2026-12-01T15:00:00Z'); // Tuesday, 9:00 in Chicago
const HOUR = 3600_000;

const member = (id: string, over: Partial<Member> = {}): Member => ({
  id, name: id, email: `${id}@example.com`, headline: '', bio: '', linkedin: '', seniority: 'senior', skills: ['ai-strategy', 'automation'],
  industries: ['legal'], yearsExperience: 15, hourlyRateUsd: 120, country: 'US', timeZone: 'America/Chicago', hoursPerWeek: 20, available: true,
  conflicts: [], payoutCurrency: 'USD', status: 'active', certification: 'practitioner', appliedAt: '2026-11-01T00:00:00Z', podId: null,
  partnerInterest: false, ref: null, ...over,
});

const lead = (over: Partial<ConsultingLead> = {}): ConsultingLead => ({
  id: 'l1', dealId: null, client: 'Oak Dental', contact: 'Dr Oak', contactEmail: 'oak@example.com', contactPhone: '', channel: 'website',
  objective: 'automation', summary: 'Missed calls after hours.', budgetUsd: 6000, industry: 'healthcare', region: 'US', multiSite: false, wantsPerson: false,
  source: 'sixxab', sourcedBy: null, lane: 'agent', laneReasons: [], status: 'new', assignment: null, acceptedAt: null, contactBy: null, contactedAt: null,
  findingsBy: null, findingsAt: null, findings: '', passed: [], requestId: null, closedReason: '', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...over,
});

const emptyDesk = (): LeadDesk => ({ leads: [], misses: [], stats: {}, benched: {} });

async function seed(store: MemoryStore, people: [string, Partial<Member> & { cert?: Member['certification'] }][]) {
  for (const [id, p] of people) {
    await saveMember(store, NET, id, `${id}@example.com`, { name: id, seniority: p.seniority ?? 'senior', skills: ['ai-strategy', 'automation'], industries: p.industries ?? ['professional-services'], hoursPerWeek: 20, country: p.country ?? 'US', timeZone: p.timeZone ?? 'America/Chicago', conflicts: p.conflicts ?? [] });
    await setMemberStatus(store, NET, id, { status: 'active', certification: p.cert ?? 'practitioner' }, ADMIN);
  }
}

test('lanes: self-serve under $2,500, agent-led up to $15,000, a pod partner for big, regulated or complex work', () => {
  assert.equal(routeLane({ budgetUsd: 1500, industry: 'retail', multiSite: false, wantsPerson: false }).lane, 'self');
  assert.equal(routeLane({ budgetUsd: 6000, industry: 'retail', multiSite: false, wantsPerson: false }).lane, 'agent');
  assert.equal(routeLane({ budgetUsd: 15_000, industry: 'retail', multiSite: false, wantsPerson: false }).lane, 'agent');
  assert.equal(routeLane({ budgetUsd: 20_000, industry: 'retail', multiSite: false, wantsPerson: false }).lane, 'pod');
  const legal = routeLane({ budgetUsd: 3000, industry: 'legal', multiSite: false, wantsPerson: false });
  assert.equal(legal.lane, 'pod');
  assert.match(legal.reasons.join(' '), /regulated/);
  assert.equal(routeLane({ budgetUsd: 1000, industry: '', multiSite: true, wantsPerson: false }).lane, 'pod', 'more than one site goes to a person');
  assert.equal(routeLane({ budgetUsd: 1000, industry: '', multiSite: false, wantsPerson: true }).lane, 'pod', 'a client who asks for a person gets one');
  assert.match(routeLane({ budgetUsd: 0, industry: '', multiSite: false, wantsPerson: false }).reasons[0], /no budget yet/);
});

test('business hours skip nights and weekends in the member\'s own time zone', () => {
  // Friday 16:00 in Chicago (CST): 2 hours left on Friday, 2 more on Monday morning.
  assert.equal(addBusinessHours('2026-12-04T22:00:00Z', 4, 'America/Chicago'), '2026-12-07T17:00:00.000Z');
  // Tuesday 9:00 in Pune is 3:30 UTC; 4 hours later is 13:00 there.
  assert.equal(addBusinessHours('2026-12-01T03:30:00Z', 4, 'Asia/Kolkata'), '2026-12-01T07:30:00.000Z');
  // An offer at 23:00 waits for the morning.
  assert.equal(addBusinessHours('2026-12-02T05:00:00Z', 1, 'America/Chicago'), '2026-12-02T16:00:00.000Z');
  assert.equal(addBusinessHours('2026-12-01T10:00:00Z', 1, 'Not/AZone'), '2026-12-01T11:00:00.000Z', 'an unknown zone falls back to UTC');
});

test('ranking: hard filters, then industry, certification and region; the member who brought the client goes first', () => {
  const pool = [
    member('dentalPro', { industries: ['healthcare'], certification: 'lead' }),
    member('generalist', { industries: ['retail'] }),
    member('india', { industries: ['healthcare'], country: 'IN', timeZone: 'Asia/Kolkata' }),
    member('foundation', { industries: ['healthcare'], certification: 'foundation' }),
    member('conflicted', { industries: ['healthcare'], conflicts: ['Oak Dental'] }),
    member('paused', { status: 'paused' }),
  ];
  const net = { members: pool, offers: [], requests: [] };
  const rec = recommendLead(lead(), net, emptyDesk(), T0);
  assert.equal(rec.certification, 'practitioner');
  assert.deepEqual(rec.ranked.map((c) => c.memberId), ['dentalPro', 'india', 'generalist']);
  assert.equal(rec.left['needs practitioner certification'], 1);
  assert.equal(rec.left['declared a conflict with this client'], 1);
  assert.equal(rec.left['not an active member'], 1);
  assert.match(rec.ranked[0].reasons.join(', '), /healthcare experience/);

  const pod = recommendLead(lead({ lane: 'pod', budgetUsd: 30_000 }), net, emptyDesk(), T0);
  assert.deepEqual(pod.ranked.map((c) => c.memberId), ['dentalPro'], 'a pod lead needs Lead certification');

  const brought = recommendLead(lead({ source: 'member', sourcedBy: 'generalist' }), net, emptyDesk(), T0);
  assert.equal(brought.pick, 'generalist');
  assert.equal(brought.ranked[0].pinned, true);

  // Rotation: the top-ranked member already had leads this month, so the next of the top three goes first.
  const busy: LeadDesk = { ...emptyDesk(), stats: { dentalPro: { offered: 4, accepted: 4, declined: 0, lapsed: 0, converted: 3, recentOffers: 4 } } };
  assert.equal(recommendLead(lead(), net, busy, T0).pick, 'india');
  const benched: LeadDesk = { ...emptyDesk(), benched: { dentalPro: new Date(T0 + 24 * HOUR).toISOString() } };
  assert.ok(!recommendLead(lead(), net, benched, T0).ranked.some((c) => c.memberId === 'dentalPro'), 'benched members are off the rotation');
  assert.deepEqual(recommendLead(lead({ budgetUsd: 1000, lane: 'self' }), net, emptyDesk(), T0).ranked, [], 'self-serve needs nobody');
});

test('a CRM deal becomes a lead, a person assigns it, the member runs the assessment and it becomes a staffing request', async () => {
  const store = new MemoryStore();
  await seed(store, [['asha', { industries: ['healthcare'], cert: 'lead' }], ['ravi', { industries: ['retail'] }]]);
  await upsertContact(store, NET, { name: 'Dr Oak', company: 'Oak Dental', email: 'oak@example.com', source: 'whatsapp', value: 6000, niche: 'Dental clinic', painPoints: 'Misses calls after hours', city: 'Dallas', address: 'Dallas, TX' }, ADMIN);
  const crm = await loadCrm(store, NET);
  const deal = crm.contacts[0];
  const draft = leadDraftFromDeal(deal);
  assert.equal(draft.channel, 'whatsapp');
  assert.equal(draft.region, 'US');

  let { net, desk } = await loadNetworkAndDesk(store, NET, T0);
  assert.equal(adminDesk(net, desk, crm, T0).queue.length, 1, 'the deal waits in the queue');

  const l = await openLead(store, NET, { ...draft, industry: 'retail' }, ADMIN, T0);
  assert.equal(l.lane, 'agent');
  assert.equal(l.status, 'new', 'at L2 the router only recommends');
  await assert.rejects(openLead(store, NET, draft, ADMIN, T0), /already an open consulting lead/);

  ({ net, desk } = await loadNetworkAndDesk(store, NET, T0));
  const board = adminDesk(net, desk, crm, T0);
  assert.equal(board.queue.length, 0, 'an opened deal leaves the queue');
  const rec = board.leads[0].recommendation!;
  assert.equal(rec.pick, 'ravi', 'retail experience ranks first for a retail lead');

  const assigned = await assignLead(store, NET, l.id, { memberId: 'ravi' }, ADMIN, T0);
  assert.equal(assigned.status, 'offered');
  assert.equal(assigned.assignment!.acceptBy, '2026-12-01T19:00:00.000Z', '4 business hours from 9:00 in Chicago');
  assert.equal(networkGate((await loadNetworkAndDesk(store, NET, T0)).net, 'network_lead_assign').streak, 1, 'taking the pick is a clean approval');

  // Ravi sees it with no contact details until he accepts.
  ({ net, desk } = await loadNetworkAndDesk(store, NET, T0 + HOUR));
  let mine = memberLeads(net, desk, 'ravi');
  assert.equal(mine.offered.length, 1);
  assert.equal(mine.offered[0].contactEmail, '');
  await assert.rejects(replyToLead(store, NET, 'asha', l.id, true, '', T0 + HOUR), /isn't waiting on you/);
  await replyToLead(store, NET, 'ravi', l.id, true, '', T0 + HOUR);
  ({ net, desk } = await loadNetworkAndDesk(store, NET, T0 + 2 * HOUR));
  mine = memberLeads(net, desk, 'ravi');
  assert.equal(mine.mine[0].contactEmail, 'oak@example.com');
  assert.equal(mine.mine[0].contactBy, '2026-12-02T16:00:00.000Z', 'contact the client within 24 hours');

  await updateLead(store, NET, 'ravi', l.id, 'contacted', '', T0 + 3 * HOUR);
  await assert.rejects(updateLead(store, NET, 'ravi', l.id, 'findings', 'too short', T0 + 4 * HOUR), /few sentences/);
  await updateLead(store, NET, 'ravi', l.id, 'findings', 'They miss about 40 calls a week after 6 PM. An AI receptionist with booking would recover most of them; option two is an answering service.', T0 + 4 * HOUR);

  const req = await convertLead(store, NET, l.id, { weeks: 6 }, ADMIN, T0 + 5 * HOUR);
  assert.equal(req.dealId, deal.id);
  assert.equal(req.source, 'sixxab');
  assert.equal(req.budgetUsd, 6000);
  assert.match(req.brief, /Findings from ravi/);
  ({ net, desk } = await loadNetworkAndDesk(store, NET, T0 + 5 * HOUR));
  assert.equal(desk.leads[0].status, 'converted');
  assert.equal(desk.leads[0].requestId, req.id);
  assert.equal(desk.stats.ravi.converted, 1);
  assert.equal(net.requests.length, 1, 'the matcher has a request to staff');
  assert.equal(adminDesk(net, desk, crm, T0 + 5 * HOUR).metrics.byChannel[0].channel, 'whatsapp');
});

test('an offer lapses after 4 business hours and moves on; 3 misses in 30 days bench a member for 14 days', async () => {
  const store = new MemoryStore();
  await seed(store, [['slow', { industries: ['retail'] }], ['next', { industries: ['retail'] }]]);
  const ids: string[] = [];
  for (let i = 0; i < 3; i++) ids.push((await openLead(store, NET, { client: `Shop ${i}`, budgetUsd: 4000, industry: 'retail', channel: 'website' }, ADMIN, T0 + i * 24 * HOUR)).id);
  for (let i = 0; i < 3; i++) await assignLead(store, NET, ids[i], { memberId: 'slow' }, ADMIN, T0 + i * 24 * HOUR);

  await assert.rejects(replyToLead(store, NET, 'slow', ids[0], true, '', T0 + 5 * HOUR), /moved on after 4 business hours/);
  const now = T0 + 2 * 24 * HOUR + 5 * HOUR;
  const { net, desk } = await loadNetworkAndDesk(store, NET, now);
  assert.ok(desk.leads.every((l) => l.status === 'new' && l.passed.includes('slow')), 'each lapsed lead is back in the queue');
  assert.equal(desk.misses.filter((m) => m.memberId === 'slow').length, 3);
  assert.ok(desk.benched.slow, 'three misses bench the member');
  const rec = recommendLead(desk.leads[0], net, desk, now);
  assert.deepEqual(rec.ranked.map((c) => c.memberId), ['next']);
  await assert.rejects(assignLead(store, NET, ids[0], { memberId: 'slow' }, ADMIN, now), /can't take this lead/);
  const later = Date.parse(desk.benched.slow) + HOUR;
  assert.equal((await loadNetworkAndDesk(store, NET, later)).desk.benched.slow, undefined, 'back on the rotation after 14 days');

  // Declining also moves the lead on, and the member who declined isn't offered it again.
  await assignLead(store, NET, ids[1], { memberId: 'next' }, ADMIN, now);
  await replyToLead(store, NET, 'next', ids[1], false, 'Fully booked', now + HOUR);
  const after = (await loadNetworkAndDesk(store, NET, now + 2 * HOUR)).desk.leads.find((l) => l.id === ids[1])!;
  assert.equal(after.status, 'new');
  assert.deepEqual(after.passed.sort(), ['next', 'slow']);
  await closeLead(store, NET, ids[1], 'No fit', ADMIN, now + 3 * HOUR);
  await assert.rejects(closeLead(store, NET, ids[1], 'again', ADMIN, now + 3 * HOUR), /already closed/);
});

test('assignment waits for a person at L2; at L3 the router offers only small, unregulated leads', async () => {
  const store = new MemoryStore();
  await seed(store, [['asha', { industries: ['retail', 'legal'], cert: 'lead' }]]);
  const gate = networkGate((await loadNetworkAndDesk(store, NET)).net, 'network_lead_assign');
  assert.equal(gate.level, 2);
  assert.equal(gate.maxLevel, 3);
  assert.equal(gate.approvalsToPromote, 25);

  await setGateLevel(store, NET, 'network_lead_assign', 3, ADMIN);
  const small = await openLead(store, NET, { client: 'Corner Cafe', budgetUsd: 5000, industry: 'retail' }, ADMIN, T0);
  assert.equal(small.status, 'offered');
  assert.equal(small.assignment!.auto, true);
  assert.equal((await openLead(store, NET, { client: 'Big Retail', budgetUsd: 12_000, industry: 'retail' }, ADMIN, T0)).status, 'new', '$10,000 and up waits for a person');
  assert.equal((await openLead(store, NET, { client: 'Lee Law', budgetUsd: 5000, industry: 'legal' }, ADMIN, T0)).status, 'new', 'regulated work waits for a person');
  assert.equal((await openLead(store, NET, { client: 'Tiny Shop', budgetUsd: 900, industry: 'retail' }, ADMIN, T0)).status, 'new', 'self-serve is a person\'s call');
  assert.equal((await openLead(store, NET, { client: 'Unknown Co', budgetUsd: 0 }, ADMIN, T0)).status, 'new', 'no budget, no auto-offer');
});

test('a member brings in a client: it lands in the CRM as a referral and the member is first in line', async () => {
  const store = new MemoryStore();
  await seed(store, [['meera', { industries: ['retail'], country: 'IN', timeZone: 'Asia/Kolkata' }], ['other', { industries: ['retail'] }]]);
  await saveMember(store, NET, 'newbie', 'newbie@example.com', { name: 'newbie', skills: ['automation'] });
  await assert.rejects(submitMemberLead(store, NET, 'newbie', { client: 'Somewhere' }, T0), /Only active members/);

  const l = await submitMemberLead(store, NET, 'meera', { client: 'Pune Bakers', contact: 'Anil', contactEmail: 'anil@example.com', budgetUsd: 4000, industry: 'retail', region: 'IN', objective: 'cost', summary: 'Wants to cut ordering waste.' }, T0);
  assert.equal(l.source, 'member');
  assert.equal(l.sourcedBy, 'meera');
  assert.equal(l.channel, 'member');
  const crm = await loadCrm(store, NET);
  const c = crm.contacts.find((x) => x.company === 'Pune Bakers')!;
  assert.equal(c.source, 'referral');
  assert.equal(l.dealId, c.id);

  const { net, desk } = await loadNetworkAndDesk(store, NET, T0);
  const rec = recommendLead(desk.leads[0], net, desk, T0);
  assert.equal(rec.pick, 'meera');
  assert.equal(memberLeads(net, desk, 'meera').brought.length, 1);
  await assert.rejects(submitMemberLead(store, NET, 'other', { client: 'Pune Bakers Pvt Ltd' }, T0), /already talking to/);

  // A client the member met through SIXXAB stays SIXXAB's under the non-solicit rule.
  await setMemberStatus(store, NET, 'other', { seniority: 'cxo' }, ADMIN);
  await createRequest(store, NET, { title: 'AI desk', client: 'Lone Star Clinic', budgetUsd: 3000, roles: [{ role: 'lead', count: 1, hoursPerWeek: 10 }] }, ADMIN);
  const after = await loadNetworkAndDesk(store, NET);
  const match = after.net.matches[0];
  await decideMatch(store, NET, match.id, { approve: true, team: [{ memberId: 'other', role: 'lead' }] }, ADMIN);
  await sendOffers(store, NET, match.id, ADMIN);
  const offer = (await loadNetworkAndDesk(store, NET)).net.offers.find((o) => o.memberId === 'other')!;
  await replyToOffer(store, NET, 'other', offer.id, true);
  assert.equal((await loadNetworkAndDesk(store, NET)).net.requests[0].status, 'staffed');
  await assert.rejects(submitMemberLead(store, NET, 'other', { client: 'Lone Star Clinic' }, Date.now()), /stays SIXXAB-sourced/);
});

test('service levels stay as designed', () => {
  assert.deepEqual(LEAD_SLA, { acceptBusinessHours: 4, contactHours: 24, findingsBusinessDays: 5, missesToBench: 3, missWindowDays: 30, benchDays: 14 });
});
