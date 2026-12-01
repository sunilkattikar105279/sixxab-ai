// Growth engine phases 4 to 6: scores and tiers for people, pods and agents; the Coach's improvement plans; the school
// (certification, recertification, cases, teaching); members' money view; the quarterly league and agent royalties.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOUNDATION_PRICE, FOUNDING_OFFER } from '../core/offer.js';
import { MemoryStore, newId } from '../core/store.js';
import {
  creditBalance, decideMatch, effectiveCertification, grantCredits, loadNetwork, memberView, rateMember, replyToOffer, saveMember, savePod, sendOffers,
  setMemberStatus, setRequestStatus, createRequest, type Certification,
} from '../core/network.js';
import { assignLead, openLead } from '../core/consulting.js';
import {
  buildProposal, clientReview, countersignProposal, deliverMilestone, reviewMilestone, sendProposal, signProposal, submitAssessment, type Milestone,
} from '../core/engine.js';
import {
  agentScores, agreePlan, decideAgentListing, decideAppeal, engineNumbers, enrollSchool, fileAppeal, grantAward, listAgent, loadEverything, memberLeague,
  memberMoney, personScore, podScore, publishCase, recordAgentUse, recordExam, recordTeaching, requestPlan, runCoach, schoolFeed, schoolOptions,
  setTaxSetAside, settleEnrollment, standings, tierFor, adminLeague,
} from '../core/league.js';

const NET = 'org-network';
const ADMIN = 'owner@sixxab.ai';
const DAY = 86_400_000;

async function seed(store: MemoryStore, people: [string, Certification][]) {
  for (const [id, cert] of people) {
    await saveMember(store, NET, id, `${id}@example.com`, { name: id, seniority: 'senior', skills: ['ai-strategy', 'automation'], industries: ['retail'], hoursPerWeek: 20, country: 'US', timeZone: 'America/Chicago' });
    await setMemberStatus(store, NET, id, { status: 'active', certification: cert }, ADMIN);
  }
}

const AREAS = {
  business: 'Three dental clinics in Dallas growing new patients by word of mouth.',
  technology: 'A booking system, Google Workspace and a phone line with voicemail.',
  process: 'Front desk staff call back missed calls the next morning by hand.',
};

/** A countersigned project, staffed with a lead and an associate. */
async function project(store: MemoryStore, lead: string, associate: string, opts: { retainer?: boolean; client?: string } = {}) {
  const a = await submitAssessment(store, NET, { client: opts.client ?? 'Oak Dental', region: 'US', areas: AREAS, numbers: { manualHoursPerWeek: 30, hourlyCost: 40, monthlyToolSpend: 500, teamSize: 5, sites: 1 } }, ADMIN, null);
  const p = await buildProposal(store, NET, a.id, ADMIN, 85);
  await sendProposal(store, NET, p.id, ADMIN);
  await signProposal(store, NET, p.token, { optionId: 'balanced', retainer: opts.retainer ?? false, name: 'Dr Jane Oak', email: 'oak@example.com', agree: true });
  const { requestId, milestones } = await countersignProposal(store, NET, p.id, ADMIN);
  const match = (await loadNetwork(store, NET)).matches.find((x) => x.requestId === requestId)!;
  await decideMatch(store, NET, match.id, { approve: true, team: [{ memberId: lead, role: 'lead' }, { memberId: associate, role: 'associate' }] }, ADMIN);
  await sendOffers(store, NET, match.id, ADMIN);
  for (const id of [lead, associate]) {
    const offer = memberView(await loadNetwork(store, NET), id).offers.find((o) => o.requestId === requestId)!;
    await replyToOffer(store, NET, id, offer.id, true);
  }
  return { requestId, milestones, proposal: p };
}

/** Delivers and signs off a milestone; `rework` sends it back once first. */
async function finish(store: MemoryStore, m: Milestone, lead: string, rework = false) {
  await deliverMilestone(store, NET, m.id, '', lead, lead);
  if (rework) {
    await reviewMilestone(store, NET, m.id, { accept: false, note: 'Missing the Saturday schedule' }, ADMIN);
    await deliverMilestone(store, NET, m.id, 'Fixed', lead, lead);
  }
  await reviewMilestone(store, NET, m.id, { accept: true, overrunPct: 0 }, ADMIN);
}

test('tiers: Platinum 90 and up, Gold 75, Silver 60, Bronze below; no score until enough is known', () => {
  assert.deepEqual([95, 90, 89, 75, 74, 60, 59, 0].map(tierFor), ['platinum', 'platinum', 'gold', 'gold', 'silver', 'silver', 'bronze', 'bronze']);
  assert.equal(tierFor(null), null);
});

test('a person\'s score weighs ratings, QA first time, on-time delivery, certification and helping others', async () => {
  const store = new MemoryStore();
  await seed(store, [['ravi', 'practitioner'], ['asha', 'foundation']]);
  let all = await loadEverything(store, NET);
  const fresh = personScore(all, 'ravi');
  assert.equal(fresh.score, null, 'certification and helping alone (25 points) are too little to score');
  assert.equal(fresh.factors.find((f) => f.key === 'certification')!.detail, 'Practitioner');

  const { requestId, milestones } = await project(store, 'ravi', 'asha');
  await finish(store, milestones[0], 'ravi');
  await finish(store, milestones[1], 'ravi', true);
  await setRequestStatus(store, NET, requestId, 'active', ADMIN);
  await setRequestStatus(store, NET, requestId, 'delivered', ADMIN);
  await rateMember(store, NET, requestId, 'ravi', 5, 'Client', ADMIN);
  await rateMember(store, NET, requestId, 'ravi', 4, 'Peer', ADMIN);

  all = await loadEverything(store, NET);
  const card = personScore(all, 'ravi');
  const v = Object.fromEntries(card.factors.map((f) => [f.key, f.value]));
  assert.deepEqual(v, { ratings: 0.9, qa: 0.5, onTime: 1, certification: 0.8, helping: 0 });
  assert.equal(card.score, 71, '35×0.9 + 25×0.5 + 15×1 + 15×0.8 + 10×0');
  assert.equal(card.tier, 'silver');

  // Teaching a session and writing a case count as helping others.
  await recordTeaching(store, NET, 'ravi', 'Running a paid assessment', ADMIN);
  await publishCase(store, NET, { requestId, title: 'Answering every call', problem: 'A three-site clinic missed a third of calls after hours.', approach: 'A voice receptionist booking straight into the schedule.', result: 'Missed calls fell by half in six weeks.', authorId: 'ravi', clientAgreed: true }, ADMIN);
  all = await loadEverything(store, NET);
  assert.equal(personScore(all, 'ravi').factors.find((f) => f.key === 'helping')!.value, 2 / 3);
  assert.equal(memberLeague(all, 'ravi').score.score, personScore(all, 'ravi').score, 'the member sees their own card');
});

test('a lapsed certification reads as overdue, scores as none and blocks lead routing until recertified', async () => {
  const store = new MemoryStore();
  // Meera was certified 400 days ago and never renewed.
  const old = Date.now() - 400 * DAY;
  const at = (ms: number) => new Date(ms).toISOString();
  await store.audit({ id: newId(), orgId: NET, at: at(old - 60_000), actor: 'meera', action: 'network.member', taskId: null, detail: { memberId: 'meera', email: 'meera@example.com', profile: { name: 'Meera', seniority: 'senior', skills: ['automation'], industries: ['retail'], hoursPerWeek: 20, country: 'US', available: true, conflicts: [] } } });
  await store.audit({ id: newId(), orgId: NET, at: at(old), actor: ADMIN, action: 'network.member_status', taskId: null, detail: { memberId: 'meera', status: 'active', certification: 'practitioner' } });
  const all = await loadEverything(store, NET);
  const meera = all.net.members.find((m) => m.id === 'meera')!;
  assert.equal(meera.certifiedAt, at(old));
  assert.equal(meera.certification, 'practitioner', 'the record keeps what was earned');
  assert.equal(effectiveCertification(meera, Date.now()), 'none', 'but it no longer counts');
  assert.equal(effectiveCertification({ ...meera, certifiedAt: at(Date.now()) }, Date.now()), 'practitioner');
  assert.equal(personScore(all, 'meera').factors.find((f) => f.key === 'certification')!.detail, 'Recertification overdue');

  const l = await openLead(store, NET, { client: 'Oak Dental', contact: 'Dr Oak', contactEmail: 'oak@example.com', channel: 'website', objective: 'automation', summary: 'Missed calls after hours.', budgetUsd: 8000, industry: 'retail', region: 'US' }, ADMIN);
  await assert.rejects(assignLead(store, NET, l.id, { memberId: 'meera', lane: 'agent' }, ADMIN), /recertification overdue/);
  const recert = schoolOptions(all, 'meera').find((t) => t.id === 'recert')!;
  assert.equal(recert.open, true, 'recertification is open once it is due');

  // Passing recertification renews the date and the lead can be routed.
  const x = await enrollSchool(store, NET, 'meera', 'recert', 0);
  assert.equal(x.certification, 'practitioner');
  await settleEnrollment(store, NET, x.id, 'paid', 'UPI-1001', ADMIN);
  await recordExam(store, NET, x.id, true, 81, '', ADMIN);
  const renewed = (await loadNetwork(store, NET)).members.find((m) => m.id === 'meera')!;
  assert.equal(effectiveCertification(renewed, Date.now()), 'practitioner');
  await assignLead(store, NET, l.id, { memberId: 'meera', lane: 'agent' }, ADMIN);
});

test('pods: a pod under the QA floor is held back; lending people to another pod earns a bonus', async () => {
  const store = new MemoryStore();
  await seed(store, [['ravi', 'lead'], ['asha', 'practitioner'], ['neel', 'practitioner'], ['tara', 'practitioner']]);
  const north = await savePod(store, NET, { name: 'North', ownerId: 'ravi', memberIds: ['asha'] }, ADMIN);
  const south = await savePod(store, NET, { name: 'South', ownerId: 'neel', memberIds: ['tara'] }, ADMIN);
  for (const [id, pod] of [['ravi', north.id], ['asha', north.id], ['neel', south.id], ['tara', south.id]] as const) await setMemberStatus(store, NET, id, { podId: pod }, ADMIN);

  // North delivers with one milestone sent back: half accepted first time, under the 70% floor.
  const { milestones } = await project(store, 'ravi', 'asha');
  await finish(store, milestones[0], 'ravi');
  await finish(store, milestones[1], 'ravi', true);
  await clientReview(store, NET, (await loadEverything(store, NET)).engine.proposals[0].token, milestones[0].id, { accept: true, score: 5 });

  // Tara from South helps on a North engagement.
  const help = await createRequest(store, NET, { title: 'North audit', client: 'Elm Retail', budgetUsd: 9000, podId: north.id, skills: ['automation'] }, ADMIN);
  const match = (await loadNetwork(store, NET)).matches.find((x) => x.requestId === help.id)!;
  await decideMatch(store, NET, match.id, { approve: true, team: [{ memberId: 'tara', role: 'associate' }] }, ADMIN);
  await sendOffers(store, NET, match.id, ADMIN);
  await replyToOffer(store, NET, 'tara', memberView(await loadNetwork(store, NET), 'tara').offers[0].id, true);

  const all = await loadEverything(store, NET);
  const card = podScore(all, north.id);
  assert.equal(card.qaRate, 0.5);
  const st = standings(all);
  const n = st.pods.find((p) => p.podId === north.id)!;
  const s = st.pods.find((p) => p.podId === south.id)!;
  assert.equal(n.heldBack, true);
  assert.equal(st.pods.at(-1)!.podId, north.id, 'a held-back pod sorts last');
  assert.equal(s.lent, 1);
  assert.equal(s.bonus, 2, 'two points for each member lent');
  await assert.rejects(grantAward(store, NET, north.id, undefined, ADMIN), /under the quality floor/);
  await assert.rejects(grantAward(store, NET, south.id, undefined, ADMIN), /Gold and Platinum/);
  assert.equal(personScore(all, 'tara').factors.find((f) => f.key === 'helping')!.value, 1 / 3, 'Tara helped another pod');
});

test('agents are scored from people\'s decisions at their gate, and flagged for review under 70% approval', async () => {
  const store = new MemoryStore();
  const at = new Date().toISOString();
  const outcomes = ['approved', 'approved_with_edits', 'rejected', 'rejected', 'approved'];
  for (const outcome of outcomes) await store.audit({ id: newId(), orgId: NET, at, actor: ADMIN, action: 'network.decision', taskId: null, detail: { gate: 'network_invoice', outcome, agentId: 'network-billing', summary: '' } });
  await store.audit({ id: newId(), orgId: NET, at, actor: ADMIN, action: 'network.decision', taskId: null, detail: { gate: 'network_qa', outcome: 'approved', agentId: 'network-delivery-qa', summary: '' } });
  const cards = agentScores((await loadEverything(store, NET)).net);
  const billing = cards.find((c) => c.agentId === 'network-billing')!;
  assert.equal(billing.approval, 0.6);
  assert.equal(billing.demote, true);
  assert.equal(billing.factors.find((f) => f.key === 'noRework')!.value, 2 / 3, 'two of three approvals were as drafted');
  const qa = cards.find((c) => c.agentId === 'network-delivery-qa')!;
  assert.equal(qa.demote, false, 'one decision is too few to flag');
  assert.equal(cards[0].agentId, 'network-delivery-qa', 'best first');
});

test('school: enrol paying up to half in Credits, record the fee, pass the exam to certify and earn Credits within the cap; cancelling returns Credits', async () => {
  const store = new MemoryStore();
  await seed(store, [['asha', 'practitioner'], ['neel', 'none']]);
  let all = await loadEverything(store, NET);
  const opts = Object.fromEntries(schoolOptions(all, 'asha').map((t) => [t.id, t]));
  assert.equal(opts.foundation.why, 'You already hold this or higher');
  assert.equal(opts.lead.open, true);
  assert.match(opts.recert.why, /^Opens \d{4}-\d{2}-\d{2}$/, 'recertification opens 60 days before it is due');
  assert.equal(Object.fromEntries(schoolOptions(all, 'neel').map((t) => [t.id, t.why])).lead, 'Needs practitioner first');

  await grantCredits(store, NET, 'asha', 300, 'bonus', 'Referral', ADMIN);
  await assert.rejects(enrollSchool(store, NET, 'asha', 'lead', 1200), /up to 999 Credits/);
  await assert.rejects(enrollSchool(store, NET, 'asha', 'lead', 400), /You have 300 Credits/);
  const x = await enrollSchool(store, NET, 'asha', 'lead', 300);
  assert.equal(x.cashDue, 1699);
  assert.equal(creditBalance((await loadNetwork(store, NET)).ledger, 'asha'), 0, 'Credits are spent at enrolment');
  await assert.rejects(enrollSchool(store, NET, 'asha', 'recert', 0), /Finish your current course first/);
  await assert.rejects(recordExam(store, NET, x.id, true, 88, '', ADMIN), /Record the course fee first/);
  await assert.rejects(settleEnrollment(store, NET, x.id, 'paid', '', ADMIN), /payment reference/);
  await settleEnrollment(store, NET, x.id, 'paid', 'UPI-77812', ADMIN);
  const result = await recordExam(store, NET, x.id, true, 88, 'Strong case work', ADMIN);
  assert.equal(result.credits, 200, '500 for the Lead track, capped at 500 a month with 300 already earned');
  const net = await loadNetwork(store, NET);
  assert.equal(net.members.find((m) => m.id === 'asha')!.certification, 'lead');
  assert.equal(creditBalance(net.ledger, 'asha'), 200);

  // Neel takes Foundation under the founding offer: free, no Credits spent, and ready for the exam straight away.
  await grantCredits(store, NET, 'neel', 100, 'bonus', 'Welcome', ADMIN);
  const y = await enrollSchool(store, NET, 'neel', 'foundation', 100);
  assert.deepEqual([y.price, y.cashDue, y.creditsUsed, y.status, y.founding], [0, 0, 0, 'paid', true]);
  assert.equal(creditBalance((await loadNetwork(store, NET)).ledger, 'neel'), 100, 'the founding offer spends no Credits');
  all = await loadEverything(store, NET);
  assert.equal(adminLeague(all).waiting.fees, 0);
});

test('founding offer: the first ten members take Foundation free, one free course each; the eleventh pays and cancelling returns Credits', async () => {
  const store = new MemoryStore();
  const ids = Array.from({ length: 11 }, (_, i) => `m${i + 1}`);
  await seed(store, ids.map((id) => [id, 'none'] as [string, Certification]));
  let all = await loadEverything(store, NET);
  const first = schoolOptions(all, 'm1').find((t) => t.id === 'foundation')!;
  assert.deepEqual([first.founding, first.freeSeats, first.usd, first.inr], [true, FOUNDING_OFFER.seats, FOUNDATION_PRICE.usd, FOUNDATION_PRICE.inr]);
  for (const id of ids.slice(0, 10)) {
    const x = await enrollSchool(store, NET, id, 'foundation', 0);
    assert.equal(x.founding, true);
  }
  // A free course can go straight to the exam; failing it does not earn a second free course.
  all = await loadEverything(store, NET);
  const m1 = all.league.enrollments.find((x) => x.memberId === 'm1')!;
  await recordExam(store, NET, m1.id, false, 40, 'Retake next month', ADMIN);
  all = await loadEverything(store, NET);
  assert.equal(schoolOptions(all, 'm1').find((t) => t.id === 'foundation')!.founding, false, 'one free course per member');
  const last = schoolOptions(all, 'm11').find((t) => t.id === 'foundation')!;
  assert.deepEqual([last.founding, last.freeSeats], [false, 0], 'all ten seats are taken');

  await grantCredits(store, NET, 'm11', 100, 'bonus', 'Welcome', ADMIN);
  const y = await enrollSchool(store, NET, 'm11', 'foundation', 100);
  assert.deepEqual([y.cashDue, y.status, y.founding ?? false], [FOUNDATION_PRICE.usd - 100, 'enrolled', false]);
  await settleEnrollment(store, NET, y.id, 'cancelled', 'Changed plans', ADMIN);
  assert.equal(creditBalance((await loadNetwork(store, NET)).ledger, 'm11'), 100, 'Credits come back on a cancelled course');
});

test('cases need a delivered engagement, the client\'s agreement and no client name; the public feed names no one', async () => {
  const store = new MemoryStore();
  await seed(store, [['ravi', 'lead'], ['asha', 'practitioner']]);
  const { requestId } = await project(store, 'ravi', 'asha', { client: 'Oak Dental' });
  const input = { requestId, title: 'Answering every call', problem: 'A three-site clinic missed a third of calls after hours.', approach: 'A voice receptionist booking into the schedule.', result: 'Missed calls fell by half.', clientAgreed: true };
  await assert.rejects(publishCase(store, NET, input, ADMIN), /once the work is delivered/);
  await setRequestStatus(store, NET, requestId, 'active', ADMIN);
  await setRequestStatus(store, NET, requestId, 'delivered', ADMIN);
  await assert.rejects(publishCase(store, NET, { ...input, clientAgreed: false }, ADMIN), /client agreed/);
  await assert.rejects(publishCase(store, NET, { ...input, result: 'Oak Dental cut missed calls by half.' }, ADMIN), /client's name/);
  await publishCase(store, NET, { ...input, authorId: 'ravi' }, ADMIN);
  const feed = schoolFeed((await loadEverything(store, NET)).league);
  assert.equal(feed.cases.length, 1);
  assert.ok(!JSON.stringify(feed).includes('ravi') && !JSON.stringify(feed).includes('Oak'), 'no member or client in the public feed');
  assert.equal(feed.tracks.length, 4);
});

test('the Coach drafts a plan after a QA rework; only the member (or the pod partner) agrees it; appeals are answered by a person', async () => {
  const store = new MemoryStore();
  await seed(store, [['ravi', 'lead'], ['asha', 'practitioner']]);
  const pod = await savePod(store, NET, { name: 'North', ownerId: 'ravi', memberIds: ['asha'] }, ADMIN);
  const { milestones } = await project(store, 'ravi', 'asha');
  await deliverMilestone(store, NET, milestones[0].id, '', 'ravi', 'ravi');
  await reviewMilestone(store, NET, milestones[0].id, { accept: false, note: 'Booking sync misses Saturdays' }, ADMIN);

  const first = await runCoach(store, NET, ADMIN);
  const subjects = first.drafted.map((p) => `${p.subject}:${p.subjectId}`).sort();
  assert.deepEqual(subjects, ['member:asha', 'member:ravi', `pod:${pod.id}`]);
  assert.ok(first.drafted.every((p) => p.trigger === 'qa' && p.status === 'draft' && p.steps.length >= 3));
  assert.deepEqual([...new Set(first.drafted[0].steps.map((s) => s.days))], [30, 60, 90], 'a 30, 60 and 90 day plan');
  assert.equal((await runCoach(store, NET, ADMIN)).skipped, 3, 'no second plan while one is open');

  const ravis = first.drafted.find((p) => p.subjectId === 'ravi')!;
  const pods = first.drafted.find((p) => p.subject === 'pod')!;
  await assert.rejects(agreePlan(store, NET, ravis.id, 'asha'), /someone else's/);
  await assert.rejects(agreePlan(store, NET, pods.id, 'asha'), /pod partner agrees/);
  await agreePlan(store, NET, ravis.id, 'ravi');
  await agreePlan(store, NET, pods.id, 'ravi');
  await assert.rejects(agreePlan(store, NET, ravis.id, 'ravi'), /already agreed/);
  await assert.rejects(requestPlan(store, NET, 'asha', 'Help with QA'), /already have an open plan/);

  await assert.rejects(fileAppeal(store, NET, 'asha', 'QA decision', 'short'), /Say what you think/);
  const ap = await fileAppeal(store, NET, 'asha', 'QA decision', 'The Saturday schedule was out of scope in the signed proposal.');
  await assert.rejects(decideAppeal(store, NET, ap.id, true, '', ADMIN), /Write the answer/);
  await decideAppeal(store, NET, ap.id, true, 'Agreed, the rework will not count against you.', ADMIN);
  const all = await loadEverything(store, NET);
  assert.equal(memberLeague(all, 'asha').appeals[0].status, 'upheld');
  assert.equal(adminLeague(all).waiting.appeals, 0);
});

test('the quarterly award goes to a Gold or Platinum pod once, split equally within each member\'s cap', async () => {
  const store = new MemoryStore();
  await seed(store, [['ravi', 'lead'], ['asha', 'practitioner']]);
  const pod = await savePod(store, NET, { name: 'North', ownerId: 'ravi', memberIds: ['asha'] }, ADMIN);
  const { milestones, proposal } = await project(store, 'ravi', 'asha', { retainer: true });
  for (const m of milestones) await finish(store, m, 'ravi');
  await clientReview(store, NET, proposal.token, milestones[0].id, { accept: true, score: 5 });

  const all = await loadEverything(store, NET);
  const north = standings(all).pods.find((p) => p.podId === pod.id)!;
  assert.equal(north.score, 100);
  assert.equal(north.tier, 'platinum');
  await assert.rejects(grantAward(store, NET, pod.id, [{ memberId: 'ravi', credits: 400 }, { memberId: 'asha', credits: 200 }], ADMIN), /can't pass 500/);
  await grantCredits(store, NET, 'asha', 400, 'bonus', 'Earlier bonus', ADMIN);
  const award = await grantAward(store, NET, pod.id, undefined, ADMIN);
  assert.deepEqual(award.splits, [{ memberId: 'ravi', credits: 250 }, { memberId: 'asha', credits: 100 }], 'Asha had 100 left under the monthly cap');
  await assert.rejects(grantAward(store, NET, pod.id, undefined, ADMIN), /already has this quarter's award/);
});

test('agent royalties: a listed agent earns its builder 25 Credits each time another team uses it', async () => {
  const store = new MemoryStore();
  await seed(store, [['ravi', 'lead'], ['asha', 'practitioner'], ['neel', 'practitioner']]);
  const pod = await savePod(store, NET, { name: 'North', ownerId: 'ravi', memberIds: ['asha'] }, ADMIN);
  for (const id of ['ravi', 'asha']) await setMemberStatus(store, NET, id, { podId: pod.id }, ADMIN);
  await assert.rejects(listAgent(store, NET, 'ravi', { name: 'Intake bot', summary: 'Short' }), /say what it does/);
  const l = await listAgent(store, NET, 'ravi', { name: 'Clinic intake agent', summary: 'Answers new-patient questions and books first visits into the schedule.' });
  await assert.rejects(recordAgentUse(store, NET, l.id, 'neel', '', ADMIN), /Approved listing not found/);
  await decideAgentListing(store, NET, l.id, true, ADMIN);
  await assert.rejects(recordAgentUse(store, NET, l.id, 'ravi', '', ADMIN), /another team/);
  await assert.rejects(recordAgentUse(store, NET, l.id, 'asha', '', ADMIN), /another team/);
  const use = await recordAgentUse(store, NET, l.id, 'neel', 'Used at Elm Retail', ADMIN);
  assert.equal(use.credits, 25);
  const all = await loadEverything(store, NET);
  assert.equal(all.league.listings[0].uses, 1);
  assert.equal(all.league.listings[0].royalties, 25);
  assert.equal(creditBalance(all.net.ledger, 'ravi'), 25);
});

test('members\' money: earnings by status, a tax set-aside and Credits; the engine\'s eight numbers', async () => {
  const store = new MemoryStore();
  await seed(store, [['ravi', 'lead'], ['asha', 'practitioner']]);
  await assert.rejects(setTaxSetAside(store, NET, 'ravi', 55), /between 0% and 40%/);
  await setTaxSetAside(store, NET, 'ravi', 25);
  await grantCredits(store, NET, 'ravi', 120, 'bonus', 'Referral', ADMIN);
  await project(store, 'ravi', 'asha', { retainer: true });
  const all = await loadEverything(store, NET);
  const money = memberMoney(all.net, all.league, 'ravi');
  assert.equal(money.setAsidePct, 25);
  assert.equal(money.credits, 120);
  assert.equal(money.creditsThisMonth, 120);
  assert.equal(money.creditCap, 500);
  const nums = engineNumbers(all);
  assert.equal(nums.length, 8);
  const by = Object.fromEntries(nums.map((n) => [n.key, n.value]));
  assert.equal(by.assessmentToWin, 1, 'one assessment, one countersigned project');
  assert.equal(by.retainer, 1);
  assert.equal(by.utilisation, 1, 'both members are on the engagement');
});
