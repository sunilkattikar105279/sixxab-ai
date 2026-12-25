// CxO Network pilot: members apply, a person activates them, the matcher proposes hybrid teams, a person approves,
// members accept offers, delivery is rated, and payouts are prepared for a person to approve. Every step is an
// append-only audit event; nothing pays, sends or posts by itself, and money never runs above L2.
import { test } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import {
  NETWORK_GATES, computeSplit, creditBalance, grantCredits, loadNetwork, matchTeam, memberView, networkGate,
  prepareGatePromotion, replyToOffer, saveMember, sendOffers, setGateLevel, setMemberStatus, setRequestStatus,
  createRequest, decideMatch, decidePayout, markPayoutPaid, preparePayout, rateMember, scoreMember,
  currentVenture, decideVenture, linkVenture, normalizeClient, protectedClients, requestVenture, sameClient, ventureEligibility,
  NON_SOLICIT_MONTHS, PARTNER_TERMS,
  type Member, type StaffingRequest,
} from '../core/network.js';

const NET = 'org-network';
const ADMIN = 'owner@sixxab.ai';

const member = (id: string, over: Partial<Member> = {}): Member => ({
  id, name: id, email: `${id}@example.com`, headline: '', bio: '', linkedin: '', seniority: 'senior', skills: ['ai-strategy', 'automation'],
  industries: ['legal'], yearsExperience: 15, hourlyRateUsd: 120, country: 'US', timeZone: 'America/Chicago', hoursPerWeek: 20, available: true,
  conflicts: [], payoutCurrency: 'USD', status: 'active', certification: 'practitioner', appliedAt: '2026-11-01T00:00:00Z', podId: null, ...over,
});

const request = (over: Partial<StaffingRequest> = {}): StaffingRequest => ({
  id: 'r1', title: 'AI front desk rollout', brief: 'Roll out a 24/7 AI receptionist and CRM for a law firm.', client: 'Barber Law Firm', dealId: null,
  skills: ['ai-strategy', 'automation'], industry: 'legal', roles: [{ role: 'lead', count: 1, hoursPerWeek: 10 }, { role: 'specialist', count: 1, hoursPerWeek: 15 }, { role: 'associate', count: 2, hoursPerWeek: 20 }],
  budgetUsd: 5000, weeks: 4, source: 'sixxab', sourcedBy: null, podId: null, requiredCertification: 'none', regions: [], startBy: '', status: 'open', createdAt: '2026-11-02T00:00:00Z', ...over,
});

test('splits reproduce the $5,000 example and always add up to the contract value', () => {
  const s = computeSplit(5000, 'sixxab', [{ memberId: 'L', role: 'lead' }, { memberId: 'S', role: 'specialist' }, { memberId: 'A1', role: 'associate' }, { memberId: 'A2', role: 'associate' }], 'P');
  assert.equal(s.takeRate, 0.25);
  assert.equal(s.takeCents, 125_000);
  const by = (id: string) => s.lines.filter((l) => l.memberId === id).reduce((n, l) => n + l.cents, 0);
  assert.deepEqual([by('L'), by('S'), by('A1') + by('A2'), by('P')], [150_000, 93_750, 93_750, 37_500]);
  assert.equal(s.takeCents + s.lines.reduce((n, l) => n + l.cents, 0), 500_000);

  const own = computeSplit(1000, 'member', [{ memberId: 'L', role: 'lead' }]);
  assert.equal(own.takeRate, 0.15, 'member-sourced work keeps more for the member');
  assert.equal(own.lines[0].cents, 85_000, 'a lone lead takes the whole pool when other roles are missing');

  const odd = computeSplit(333.33, 'partner', [{ memberId: 'L', role: 'lead' }, { memberId: 'A1', role: 'associate' }, { memberId: 'A2', role: 'associate' }, { memberId: 'A3', role: 'associate' }]);
  assert.equal(odd.takeCents + odd.lines.reduce((n, l) => n + l.cents, 0), 33_333, 'no cent is lost to rounding');
});

test('matching applies hard filters, then builds a hybrid team with reasons', () => {
  const pool = [
    member('cxo1', { seniority: 'cxo', yearsExperience: 25, hourlyRateUsd: 200 }),
    member('sen1', { seniority: 'senior' }),
    member('spec1', { seniority: 'specialist', yearsExperience: 6, hourlyRateUsd: 70 }),
    member('assoc1', { seniority: 'associate', yearsExperience: 1, hourlyRateUsd: 25, skills: ['automation'] }),
    member('assoc2', { seniority: 'associate', yearsExperience: 0, hourlyRateUsd: 20, skills: ['automation', 'crm'] }),
    member('assoc3', { seniority: 'associate', status: 'applied' }),
    member('conflicted', { seniority: 'cxo', conflicts: ['Barber Law Firm'] }),
    member('uncertified', { seniority: 'cxo', certification: 'none' }),
    member('busy', { seniority: 'associate', available: false }),
    member('noskill', { seniority: 'associate', skills: ['finance'] }),
  ];
  const req = request({ requiredCertification: 'foundation' });
  assert.equal(scoreMember(pool[5], req, 'associate', {}).eligible, false, 'only active members are matched');
  assert.match(scoreMember(pool[6], req, 'lead', {}).blocked ?? '', /conflict/);
  assert.match(scoreMember(pool[7], req, 'lead', {}).blocked ?? '', /certification/);
  assert.equal(scoreMember(pool[8], req, 'associate', {}).eligible, false, 'unavailable members are skipped');
  assert.equal(scoreMember(pool[9], req, 'associate', {}).eligible, false, 'no matching skill');
  assert.equal(scoreMember(pool[3], req, 'lead', {}).eligible, false, 'a lead must be a CxO or senior');

  const m = matchTeam(pool, req, {});
  const roles = Object.fromEntries(m.team.map((t) => [t.memberId, t.role]));
  assert.equal(roles.cxo1 === 'lead' || roles.sen1 === 'lead', true);
  assert.equal(m.team.filter((t) => t.role === 'associate').length, 2);
  assert.ok(m.team.every((t) => !['assoc3', 'conflicted', 'uncertified', 'busy', 'noskill'].includes(t.memberId)));
  assert.equal(new Set(m.team.map((t) => t.memberId)).size, m.team.length, 'nobody fills two seats');
  assert.deepEqual(m.gaps, []);
  assert.ok(m.team.every((t) => t.score > 0 && t.score <= 100 && t.reasons.length > 0));

  const short = matchTeam([pool[1]], req, {});
  assert.ok(short.gaps.some((g) => g.includes('associate')), 'unfilled seats are reported, never invented');
});

test('the full pilot loop: apply, activate, match, approve, offer, accept, deliver, rate, pay', async () => {
  const store = new MemoryStore();
  const ids = ['m-lead', 'm-spec', 'm-a1', 'm-a2'];
  const seniority = ['cxo', 'specialist', 'associate', 'associate'] as const;
  for (let i = 0; i < ids.length; i++) {
    await saveMember(store, NET, ids[i], `${ids[i]}@example.com`, { name: ids[i], seniority: seniority[i], skills: ['ai-strategy', 'automation'], industries: ['legal'], hoursPerWeek: 25, hourlyRateUsd: 30 + i, country: i < 2 ? 'US' : 'IN', payoutCurrency: i < 2 ? 'USD' : 'INR' });
  }
  let net = await loadNetwork(store, NET);
  assert.equal(net.members.length, 4);
  assert.ok(net.members.every((m) => m.status === 'applied'), 'applications wait for a person');
  for (const id of ids) await setMemberStatus(store, NET, id, { status: 'active', certification: 'foundation' }, ADMIN);

  const req = await createRequest(store, NET, { title: 'AI front desk rollout', brief: 'Roll out a 24/7 AI receptionist.', client: 'Barber Law Firm', skills: ['ai-strategy', 'automation'], industry: 'legal', budgetUsd: 5000, weeks: 4, roles: request().roles }, ADMIN);
  net = await loadNetwork(store, NET);
  const match = net.matches.find((x) => x.requestId === req.id)!;
  assert.equal(match.status, 'proposed', 'matches wait at L2 for a person');
  assert.equal(net.requests[0].status, 'proposed');

  await decideMatch(store, NET, match.id, { approve: true }, ADMIN);
  const sent = await sendOffers(store, NET, match.id, ADMIN);
  assert.equal(sent, 4);
  net = await loadNetwork(store, NET);
  assert.equal(net.requests[0].status, 'offered');

  const leadView = memberView(net, 'm-lead');
  assert.equal(leadView.offers.length, 1, 'a member sees only their own offer');
  const expected = computeSplit(5000, 'sixxab', match.team.map((t) => ({ memberId: t.memberId, role: t.role })));
  const leadCents = expected.lines.filter((l) => l.memberId === 'm-lead').reduce((n, l) => n + l.cents, 0);
  assert.equal(leadView.offers[0].payUsd, leadCents / 100, 'with no pod owner, the 10% pod share is spread across the roles by weight');
  assert.ok(leadCents > 150_000);
  assert.ok(!('client' in leadView.offers[0]), 'the client name stays with SIXXAB until the work starts');
  await assert.rejects(replyToOffer(store, NET, 'm-spec', leadView.offers[0].id, true), /not yours/);

  for (const id of ids) {
    const o = memberView(await loadNetwork(store, NET), id).offers[0];
    await replyToOffer(store, NET, id, o.id, true);
  }
  net = await loadNetwork(store, NET);
  assert.equal(net.requests[0].status, 'staffed');
  await assert.rejects(preparePayout(store, NET, req.id, ADMIN, 85), /delivered/, 'nobody is paid before delivery');
  await setRequestStatus(store, NET, req.id, 'active', ADMIN);
  await setRequestStatus(store, NET, req.id, 'delivered', ADMIN);
  await rateMember(store, NET, req.id, 'm-lead', 5, 'Client loved it', ADMIN);

  const batch = await preparePayout(store, NET, req.id, ADMIN, 85);
  net = await loadNetwork(store, NET);
  const b = net.payouts.find((p) => p.id === batch)!;
  assert.equal(b.status, 'prepared', 'payouts wait for a person; money is never autonomous');
  assert.equal(b.lines.reduce((n, l) => n + l.cents, 0) + b.takeCents, 500_000);
  const inr = b.lines.find((l) => l.memberId === 'm-a1')!;
  assert.equal(inr.currency, 'INR');
  assert.equal(inr.localAmount, Math.round((inr.cents / 100) * 85));
  await assert.rejects(markPayoutPaid(store, NET, batch, 'ref-1', ADMIN), /approved/);
  await decidePayout(store, NET, batch, true, ADMIN);
  await markPayoutPaid(store, NET, batch, 'bank batch 1', ADMIN);
  net = await loadNetwork(store, NET);
  assert.equal(net.payouts[0].status, 'paid');
  const earn = memberView(net, 'm-lead').earnings;
  assert.equal(earn.paidUsd, leadCents / 100);
  assert.equal(memberView(net, 'm-lead').member!.rating, 5);
  assert.equal(net.metrics.gmvUsd, 5000);
  assert.equal(net.metrics.takeUsd, 1250);
});

test('a member can edit their own profile but never their status, certification or tier', async () => {
  const store = new MemoryStore();
  await saveMember(store, NET, 'u1', 'u1@example.com', { name: 'Asha', seniority: 'associate', skills: ['automation'], status: 'active', certification: 'lead' } as never);
  let me = memberView(await loadNetwork(store, NET), 'u1').member!;
  assert.deepEqual([me.status, me.certification], ['applied', 'none']);
  await setMemberStatus(store, NET, 'u1', { status: 'active' }, ADMIN);
  await saveMember(store, NET, 'u1', 'u1@example.com', { name: 'Asha K', seniority: 'associate', skills: ['automation', 'crm'] });
  me = memberView(await loadNetwork(store, NET), 'u1').member!;
  assert.deepEqual([me.name, me.status, me.skills.length], ['Asha K', 'active', 2], 'editing keeps the status a person set');
  assert.equal(memberView(await loadNetwork(store, NET), 'someone-else').member, null);
});

test('SIXXAB Credits are a closed loop: capped, never negative, never transferable', async () => {
  const store = new MemoryStore();
  await saveMember(store, NET, 'u1', 'u1@example.com', { name: 'A', seniority: 'senior', skills: ['automation'] });
  await setMemberStatus(store, NET, 'u1', { status: 'active' }, ADMIN);
  await grantCredits(store, NET, 'u1', 300, 'bonus', 'Pilot welcome', ADMIN, '2026-11-10T00:00:00Z');
  await assert.rejects(grantCredits(store, NET, 'u1', 300, 'bonus', 'Too much', ADMIN, '2026-11-11T00:00:00Z'), /monthly/);
  await grantCredits(store, NET, 'u1', 300, 'certification', 'Next month', ADMIN, '2026-12-02T00:00:00Z');
  await assert.rejects(grantCredits(store, NET, 'u1', 700, 'redeem', 'Too much', ADMIN), /balance/);
  await grantCredits(store, NET, 'u1', 100, 'redeem', 'Course seat', ADMIN);
  await assert.rejects(grantCredits(store, NET, 'u1', 10, 'transfer' as never, '', ADMIN), /kind/);
  await assert.rejects(grantCredits(store, NET, 'u1', 1.5, 'bonus', '', ADMIN), /whole/);
  const net = await loadNetwork(store, NET);
  assert.equal(creditBalance(net.ledger, 'u1'), 500);
  for (const e of net.ledger) assert.notEqual(e.debit, e.credit, 'every entry moves between two different accounts');
  assert.ok(net.ledger.every((e) => !(e.debit.startsWith('member:') && e.credit.startsWith('member:'))), 'no member-to-member moves');
});

test('approval gates: a person sets levels, money stays at L2, big matches always wait', async () => {
  const store = new MemoryStore();
  assert.equal(networkGate(await loadNetwork(store, NET), 'network_match').level, 2);
  await assert.rejects(setGateLevel(store, NET, 'network_payout', 3, ADMIN), /L2/);
  await assert.rejects(setGateLevel(store, NET, 'network_contract', 2, ADMIN), /L1/);
  assert.ok(NETWORK_GATES.filter((g) => g.risk === 'money').every((g) => g.maxLevel <= 2));

  for (const [id, s] of [['l', 'cxo'], ['a', 'associate']] as const) {
    await saveMember(store, NET, id, `${id}@x.com`, { name: id, seniority: s, skills: ['automation'], hoursPerWeek: 40 });
    await setMemberStatus(store, NET, id, { status: 'active' }, ADMIN);
  }
  await setGateLevel(store, NET, 'network_match', 3, ADMIN);
  const roles = [{ role: 'lead' as const, count: 1, hoursPerWeek: 10 }, { role: 'associate' as const, count: 1, hoursPerWeek: 10 }];
  const small = await createRequest(store, NET, { title: 'Small', brief: 'x', client: 'C1', skills: ['automation'], budgetUsd: 4000, roles }, ADMIN);
  const big = await createRequest(store, NET, { title: 'Big', brief: 'x', client: 'C2', skills: ['automation'], budgetUsd: 25000, roles }, ADMIN);
  const net = await loadNetwork(store, NET);
  assert.equal(net.matches.find((m) => m.requestId === small.id)!.status, 'approved', 'L3 approves small matches by itself');
  assert.equal(net.matches.find((m) => m.requestId === big.id)!.status, 'proposed', 'matches over $10,000 always wait for a person');
});

test('a clean run of approvals proposes a promotion, but only a person applies it', async () => {
  const store = new MemoryStore();
  for (let i = 0; i < 30; i++) {
    const id = `m${i}`;
    await saveMember(store, NET, id, `${id}@x.com`, { name: id, seniority: 'senior', skills: ['automation'] });
    await setMemberStatus(store, NET, id, { status: 'active' }, ADMIN);
  }
  const net = await loadNetwork(store, NET);
  const p = prepareGatePromotion(net, 'network_activate');
  assert.deepEqual([p?.from, p?.to], [2, 3]);
  assert.equal(networkGate(net, 'network_activate').level, 2, 'proposing never changes the level');
});

test('network agents are on the roster: they draft or propose, and never contact, post or spend', async () => {
  const { AGENTS, getAgent } = await import('../core/agents.js');
  const { computeAgentProof } = await import('../core/proof.js');
  for (const id of ['network-recruiter', 'network-matcher', 'network-delivery-qa', 'network-payouts']) {
    const a = getAgent(id)!;
    assert.ok(a, id);
    assert.ok(!a.tools.some((t) => ['send_message', 'publish_post', 'reply_comment', 'send_email_campaign', 'spend_money'].includes(t)), `${id} only drafts`);
  }
  assert.equal(new Set(AGENTS.map((a) => a.id)).size, AGENTS.length);
  const ev = (action: string) => ({ id: action, orgId: NET, at: '2026-11-30T00:00:00Z', actor: 'network-matcher', action, taskId: null, detail: {} });
  const proof = computeAgentProof([ev('network.match')], {});
  assert.deepEqual([proof.find((p) => p.id === 'network-matcher')!.proven, proof.find((p) => p.id === 'network-payouts')!.proven], [true, false]);
});

test('signing in from the CxO Network comes back to it, and ?next never leaves the site', async () => {
  const { afterSignInPath, magicLinkPath } = await import('../src/lib/auth.js');
  assert.equal(afterSignInPath('?next=cxo'), '/cxo');
  assert.equal(magicLinkPath('?next=cxo'), '/app?go=cxo');
  assert.equal(afterSignInPath('?next=//cxo.evil.example'), '/app');
});

test('client names match across punctuation and company suffixes, but short or partial words do not', () => {
  assert.equal(normalizeClient('The Barber Law Firm, PLLC'), 'barber law firm');
  assert.ok(sameClient('The Barber Law Firm, PLLC', 'barber law firm'));
  assert.ok(sameClient('Barber Law Firm', 'Barber Law Firm Dallas'), 'a longer name with the whole client name inside still matches');
  assert.ok(!sameClient('Acme', 'Acme Dental'), 'four letters is too short to call it the same client');
  assert.ok(!sameClient('Law', 'Barber Law Firm'));
  assert.ok(!sameClient('', 'Barber Law Firm'));
});

test('partner businesses: certified and delivered first, a person approves, and SIXXAB clients stay protected', async () => {
  const store = new MemoryStore();
  const ref = { source: 'linkedin', medium: 'social', campaign: 'cxo_pilot', page: 'partners' };
  await saveMember(store, NET, 'p1', 'p1@example.com', { name: 'Priya', seniority: 'cxo', skills: ['ai-strategy', 'automation'], industries: ['legal'], hoursPerWeek: 25, hourlyRateUsd: 40, country: 'US', payoutCurrency: 'USD', partnerInterest: true }, ref);
  let net = await loadNetwork(store, NET);
  assert.equal(net.members[0].partnerInterest, true);
  assert.deepEqual(net.members[0].ref, ref, 'the channel that brought the applicant is kept');
  await saveMember(store, NET, 'p1', 'p1@example.com', { name: 'Priya S', seniority: 'cxo', skills: ['ai-strategy'], partnerInterest: true }, { source: 'x' });
  assert.deepEqual((await loadNetwork(store, NET)).members[0].ref, ref, 'a later edit never rewrites where they came from');

  await assert.rejects(requestVenture(store, NET, 'p1', { businessName: 'Priya Advisory', acceptTerms: true }), /active member/);
  await setMemberStatus(store, NET, 'p1', { status: 'active' }, ADMIN);
  await assert.rejects(requestVenture(store, NET, 'p1', { businessName: 'Priya Advisory', acceptTerms: true }), /certification/);
  await setMemberStatus(store, NET, 'p1', { certification: 'foundation' }, ADMIN);
  await assert.rejects(requestVenture(store, NET, 'p1', { businessName: 'Priya Advisory', acceptTerms: true }), /deliver your first project/);

  // A SIXXAB-sourced project, staffed and delivered.
  const req = await createRequest(store, NET, { title: 'AI front desk', client: 'Barber Law Firm', skills: ['ai-strategy'], industry: 'legal', budgetUsd: 3000, weeks: 3, roles: [{ role: 'lead', count: 1, hoursPerWeek: 10 }] }, ADMIN);
  net = await loadNetwork(store, NET);
  const match = net.matches.find((x) => x.requestId === req.id)!;
  await decideMatch(store, NET, match.id, { approve: true }, ADMIN);
  await sendOffers(store, NET, match.id, ADMIN);
  const offer = memberView(await loadNetwork(store, NET), 'p1').offers[0];
  await replyToOffer(store, NET, 'p1', offer.id, true);
  net = await loadNetwork(store, NET);
  assert.equal(protectedClients(net, 'p1').length, 1, 'a client is protected from the moment the work is staffed');
  await setRequestStatus(store, NET, req.id, 'active', ADMIN);
  await setRequestStatus(store, NET, req.id, 'delivered', ADMIN);
  net = await loadNetwork(store, NET);
  assert.ok(ventureEligibility(net, 'p1').eligible);

  const prot = protectedClients(net, 'p1');
  assert.equal(prot[0].client, 'Barber Law Firm');
  const months = (Date.parse(prot[0].until) - Date.now()) / (30.44 * 24 * 3600 * 1000);
  assert.ok(Math.abs(months - NON_SOLICIT_MONTHS) < 0.1, 'protected for the non-solicit window after delivery');
  assert.deepEqual(protectedClients(net, 'p1', Date.now() + (NON_SOLICIT_MONTHS + 1) * 30.44 * 24 * 3600 * 1000), [], 'and free once the window ends');

  // The data model refuses to call a SIXXAB client the member's own.
  await assert.rejects(
    createRequest(store, NET, { title: 'Phase 2', client: 'The Barber Law Firm, PLLC', budgetUsd: 2000, source: 'member', sourcedBy: 'p1', roles: [{ role: 'lead', count: 1, hoursPerWeek: 10 }] }, ADMIN),
    /stays SIXXAB-sourced/,
  );
  const own = await createRequest(store, NET, { title: 'Own client', client: 'Lakeview Dental', budgetUsd: 2000, source: 'member', sourcedBy: 'p1', roles: [{ role: 'lead', count: 1, hoursPerWeek: 10 }] }, ADMIN);
  assert.equal(own.source, 'member', "the member's own clients stay theirs");

  // Asking: terms must be accepted, one open request at a time.
  await assert.rejects(requestVenture(store, NET, 'p1', { businessName: 'Priya Advisory' }), /Accept the partner terms/);
  await assert.rejects(requestVenture(store, NET, 'p1', { businessName: '', acceptTerms: true }), /Name your business/);
  const v = await requestVenture(store, NET, 'p1', { businessName: 'Priya Advisory', summary: 'AI advisory for law firms', acceptTerms: true });
  assert.equal(v.status, 'requested');
  await assert.rejects(requestVenture(store, NET, 'p1', { businessName: 'Again', acceptTerms: true }), /already with SIXXAB/);
  await assert.rejects(linkVenture(store, NET, 'p1', 'org-p1'), /not approved/, 'nothing opens before a person approves');

  // A person approves; the member opens it in their own workspace, never the network's.
  await decideVenture(store, NET, v.id, 'approve', 'Welcome', ADMIN);
  net = await loadNetwork(store, NET);
  assert.equal(currentVenture(net, 'p1')!.status, 'approved');
  assert.ok((net.decisions.network_venture ?? []).some((d) => d.outcome === 'approved'), 'the approval is a recorded human decision');
  await assert.rejects(linkVenture(store, NET, 'p1', NET), /runs the network/);
  await linkVenture(store, NET, 'p1', 'org-p1');
  await linkVenture(store, NET, 'p1', 'org-p1');
  net = await loadNetwork(store, NET);
  assert.equal(currentVenture(net, 'p1')!.orgId, 'org-p1');
  assert.equal(net.ventures.length, 1);
  await assert.rejects(linkVenture(store, NET, 'p1', 'org-other'), /another workspace/);

  const view = memberView(net, 'p1').venture;
  assert.equal(view.protectedClients.length, 1);
  assert.deepEqual(view.terms, PARTNER_TERMS);

  await assert.rejects(decideVenture(store, NET, v.id, 'decline', '', ADMIN), /already decided/);
  await decideVenture(store, NET, v.id, 'pause', 'Client complaint', ADMIN);
  await assert.rejects(linkVenture(store, NET, 'p1', 'org-p1'), /paused/);
  await decideVenture(store, NET, v.id, 'approve', '', ADMIN);
  assert.equal(currentVenture(await loadNetwork(store, NET), 'p1')!.status, 'approved', 'a person can resume it');
});

test('a partner workspace keeps SIXXAB clients out of a contact import', async () => {
  const { importContacts, loadCrm } = await import('../core/crm.js');
  const s = new MemoryStore();
  const csv = ['name,company', 'Kris Barber,The Barber Law Firm', 'Dana Lee,Lakeview Dental'].join('\n');
  const res = await importContacts(s, 'org-p1', csv, 'p1', (company) => sameClient('Barber Law Firm', company));
  assert.deepEqual(res, { added: 1, skipped: 0, duplicates: 0, updated: 0, held: 1 });
  assert.deepEqual((await loadCrm(s, 'org-p1')).contacts.map((c) => c.name), ['Dana Lee']);
});

test('share links: short tagged URLs per platform, and the channel an applicant came from', async () => {
  const sh = await import('../src/app/cxoShare.js');
  assert.equal(sh.taggedUrl('apply', 'linkedin'), 'https://cxo.sixxab.com/apply?utm_source=linkedin&utm_medium=social&utm_campaign=cxo_pilot');
  assert.equal(sh.taggedUrl('network', 'x'), 'https://cxo.sixxab.com/?utm_source=x&utm_medium=social&utm_campaign=cxo_pilot');
  const li = sh.shareUrl('linkedin', 'partners');
  assert.equal(li, `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent('https://cxo.sixxab.com/partners?utm_source=linkedin&utm_medium=share&utm_campaign=cxo_pilot')}`);
  assert.ok(sh.shareUrl('whatsapp', 'apply').startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(sh.shareUrl('whatsapp', 'apply')).includes('https://cxo.sixxab.com/apply?utm_source=whatsapp&utm_medium=share'));
  assert.ok(sh.shareUrl('x', 'network').startsWith('https://twitter.com/intent/tweet?text='));
  assert.ok(sh.shareUrl('facebook', 'network').startsWith('https://www.facebook.com/sharer/sharer.php?u='));

  assert.equal(sh.pageFromPath('/cxo/apply/'), 'apply');
  assert.equal(sh.pageFromPath('/partners'), 'partners');
  assert.equal(sh.pageFromPath('/cxo'), 'network');

  assert.deepEqual(sh.refFromVisit('?utm_source=LinkedIn&utm_medium=social&utm_campaign=cxo_pilot', '', '/apply'), { source: 'linkedin', medium: 'social', campaign: 'cxo_pilot', page: 'apply' });
  assert.deepEqual(sh.refFromVisit('', 'https://lnkd.in/abc', '/partners'), { source: 'linkedin', medium: 'referral', campaign: '', page: 'partners' });
  assert.deepEqual(sh.refFromVisit('', 'https://t.co/xyz', '/'), { source: 'x', medium: 'referral', campaign: '', page: 'network' });
  assert.equal(sh.refFromVisit('', 'https://example.com/', '/'), null);
  assert.equal(sh.refFromVisit('', 'not a url', '/'), null);

  const rows = sh.applicantsByChannel([{ ref: { source: 'linkedin', medium: 'social', campaign: 'cxo_pilot', page: 'apply' }, partnerInterest: true }, { ref: { source: 'linkedin', medium: 'share', campaign: 'cxo_pilot', page: 'apply' } }, { ref: null }]);
  assert.deepEqual(rows, [{ source: 'linkedin', count: 2, partners: 1 }, { source: 'direct', count: 1, partners: 0 }]);
  assert.equal(sh.channelLabel('direct'), 'Direct or unknown');

  for (const key of sh.SHARE_PAGE_KEYS) {
    const p = sh.SHARE_PAGES[key];
    assert.ok(p.title.length <= 70 && p.description.length <= 200, `${key}: preview text fits the cards`);
    assert.ok(!/layoff|laid off|guarantee/i.test(`${p.title} ${p.description} ${p.text}`), `${key}: no layoff words or earnings promises`);
  }
});

test('cxo.sixxab.com short links rewrite to real pages (with cleanUrls, a destination must not end in .html)', async () => {
  const fs = await import('node:fs');
  const cfg = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(cfg.cleanUrls, true);
  const cxo = cfg.rewrites.filter((r: { source: string; destination: string }) => r.destination.startsWith('/cxo'));
  const by = Object.fromEntries(cxo.map((r: { source: string; destination: string }) => [r.source, r.destination]));
  assert.deepEqual(by, { '/apply': '/cxo/apply', '/partners': '/cxo/partners', '/doors': '/cxo/doors', '/p/:token([0-9a-f]{32})': '/cxo', '/cxo/:path*': '/cxo' });
  // A client's proposal link is only the 32-character token, and only on cxo.sixxab.com; it comes before the catch-all.
  const p = cfg.rewrites.findIndex((r: { source: string }) => r.source.startsWith('/p/'));
  assert.equal(cfg.rewrites[p].has[0].value, 'cxo.sixxab.com');
  assert.ok(p < cfg.rewrites.findIndex((r: { source: string }) => r.source === '/cxo/:path*'));
  const robots = fs.readFileSync(new URL('../dist/robots.txt', import.meta.url), 'utf8');
  assert.ok(robots.includes('Disallow: /cxo/p/') && robots.includes('Disallow: /p/'), 'proposal links stay out of search');
  for (const r of cxo) {
    assert.ok(!r.destination.endsWith('.html'), `${r.source}: Vercel 404s a .html destination when cleanUrls is on`);
    assert.ok(fs.existsSync(new URL(`../dist${r.destination}/index.html`, import.meta.url)), `${r.destination} is a built page`);
  }
});

test('vercel.json: main always deploys, and other branches do not use up the daily deployment limit', () => {
  const cfg = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  // Vercel deploys a branch when at least one matching rule is true, so main wins over the catch-all.
  assert.deepEqual(cfg.git.deploymentEnabled, { '**': false, main: true });
});

test('vercel.json: with clean URLs on, no rewrite points at an .html file (Vercel answers those with Not found)', async () => {
  const fs = await import('node:fs');
  const cfg = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(cfg.cleanUrls, true);
  const html = cfg.rewrites.filter((r: { destination: string }) => /\.html(\?|$)/.test(r.destination));
  assert.deepEqual(html, []);
  const by = Object.fromEntries(cfg.rewrites.map((r: { source: string; destination: string }) => [r.source, r.destination]));
  assert.equal(by['/app/:path*'], '/app');
  assert.equal(by['/marketing/:path*'], '/marketing');
  assert.equal(by['/brands/app/:path*'], '/brands/app');
  assert.equal(by['/brands/s/:slug([a-z0-9-]{3,40})'], '/brands/shop');
});
