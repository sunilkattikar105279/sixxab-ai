// Fractional CxO practice and Academy: needs from the CRM become offers only on a person's press, accepted offers become
// practice clients with the right split, member-brought clients respect the CRM and the non-solicit rule, the Academy
// gates modules on quizzes and assignments on the Head of Coaching, and the AI agent drafts within caps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { loadCrm, upsertContact } from '../core/crm.js';
import { loadNetwork, replyToOffer, saveMember, setMemberStatus, type Certification } from '../core/network.js';
import {
  FRACTIONAL_ROLES, PRACTICE_GOAL, addNeed, adminPractice, bringClient, goalMath, loadPractice, memberPractice, offerNeed, rankForNeed, savePracticeProfile,
  saveSettings, setBadge, takeHome,
} from '../core/practice.js';
import {
  ALL_MODULES, CORE_MODULES, ROLE_MODULES, adminAcademy, completeLesson, loadAcademy, memberAcademy, reviewAssignment, scoreQuiz, setVideo, submitAssignment, takeQuiz,
} from '../core/academy.js';
import { agentDraft, checkTurns, coachChat } from '../core/practice-ai.js';
import { getAgent } from '../core/agents.js';
import type { ModelClient, ModelRequest, ModelResponse } from '../core/types.js';

const NET = 'org-network';
const ADMIN = 'owner@sixxab.ai';

async function seed(store: MemoryStore, people: [string, Certification, string[]?][]) {
  for (const [id, cert, industries] of people) {
    await saveMember(store, NET, id, `${id}@example.com`, { name: id, seniority: 'cxo', skills: ['ai-strategy'], industries: industries ?? ['professional-services'], hoursPerWeek: 30, country: 'US', timeZone: 'America/Chicago' });
    await setMemberStatus(store, NET, id, { status: 'active', certification: cert }, ADMIN);
  }
}

class FakeModel implements ModelClient {
  calls: ModelRequest[] = [];
  async complete(req: ModelRequest): Promise<ModelResponse> {
    this.calls.push(req);
    return { content: [{ type: 'text', text: '**Roadmap**\n- Day 1 to 30: listen' }], stopReason: 'end_turn', usage: { inputTokens: 10, outputTokens: 10 } } as ModelResponse;
  }
}

test('the curriculum: 25 core modules over six phases, four skill tracks, three lessons each, and a track for every role', () => {
  assert.equal(CORE_MODULES.length, 25);
  assert.deepEqual([...new Set(CORE_MODULES.map((m) => m.phase))], ['startup', 'struggle', 'scale', 'success', 'significance', 'sixxab']);
  for (const t of ['soft', 'hard', 'tech', 'ai']) assert.ok(CORE_MODULES.some((m) => m.track === t), t);
  for (const m of ALL_MODULES) {
    assert.equal(m.lessons.length, 3, m.id);
    assert.ok(m.quiz.length >= 2 && m.quiz.every((x) => x.answer >= 0 && x.answer < x.options.length), m.id);
    for (const l of m.lessons) assert.ok(l.steps.length >= 3 && l.exercise, l.id);
  }
  for (const r of FRACTIONAL_ROLES) assert.ok(ROLE_MODULES.filter((m) => m.role === r.id).length >= 3, r.id);
  assert.equal(new Set(ALL_MODULES.map((m) => m.id)).size, ALL_MODULES.length, 'module ids unique');
  for (const id of ['ceo', 'cfo', 'cto', 'cio', 'cmo', 'cdo', 'chro', 'caio']) assert.ok(FRACTIONAL_ROLES.some((r) => r.id === id), id);
  assert.ok(getAgent('fractional-cxo-agent') && getAgent('academy-coach'));
});

test('goal math: three SIXXAB-sourced fractional clients at $4,500 clear $10k; the gap says how many more clients are needed', () => {
  assert.equal(takeHome(4500, 'sixxab'), 3375);
  assert.equal(takeHome(3000, 'member'), 2550);
  const three = goalMath([1, 2, 3].map(() => ({ monthlyFeeUsd: 4500, source: 'sixxab' as const })), { targetMonthlyUsd: 10_000, targetClients: 3, plannedFeeUsd: 4500 });
  assert.equal(three.takeHomeUsd, 10_125);
  assert.ok(three.onTrack);
  const none = goalMath([], { targetMonthlyUsd: 15_000, targetClients: 4, plannedFeeUsd: 5000 });
  assert.equal(none.moreClientsNeeded, 4, '$3,750 a client means four clients for $15k');
  assert.equal(PRACTICE_GOAL.maxClients, 5);
});

test('a need from a CRM deal is ranked, offered on a person\'s press, and becomes the CxO\'s practice client when accepted', async () => {
  const store = new MemoryStore();
  await seed(store, [['ana', 'practitioner', ['healthcare']], ['raj', 'lead'], ['new', 'foundation']]);
  await savePracticeProfile(store, NET, 'ana', { primaryRole: 'cfo', models: ['fractional'], targetClients: 4, targetMonthlyUsd: 15000, plannedFeeUsd: 5000 });
  await setBadge(store, NET, 'ana', 'cfo', true, ADMIN);
  await upsertContact(store, NET, { name: 'Dr Oak', company: 'Oak Dental', source: 'website', value: 30000 }, ADMIN);
  const deal = (await loadCrm(store, NET)).contacts[0];
  const need = await addNeed(store, NET, { client: 'Oak Dental', dealId: deal.id, role: 'cfo', model: 'fractional', monthlyFeeUsd: 5000, months: 6, industry: 'healthcare', region: 'US' }, ADMIN);
  await assert.rejects(addNeed(store, NET, { client: 'Oak Dental', dealId: deal.id, role: 'cfo', monthlyFeeUsd: 5000 }, ADMIN), /already has an open need/);

  let practice = await loadPractice(store, NET);
  let net = await loadNetwork(store, NET);
  const ranked = rankForNeed(practice.needs[0], net, practice);
  assert.equal(ranked[0].memberId, 'ana', 'the badge holder ranks first');
  assert.match(ranked[0].reasons.join(' '), /badge/);
  const fresh = ranked.find((r) => r.memberId === 'new')!;
  assert.equal(fresh.eligible, false, 'Foundation alone is not enough for a SIXXAB client');
  assert.equal(net.offers.length, 0, 'ranking offers nothing');

  await assert.rejects(offerNeed(store, NET, need.id, 'new', ADMIN), /Certified Fractional CxO/);
  await offerNeed(store, NET, need.id, 'ana', ADMIN);
  net = await loadNetwork(store, NET);
  const offer = net.offers.find((o) => o.memberId === 'ana')!;
  assert.equal(offer.payUsd, 22_500, '$30,000 contract less SIXXAB\'s 25%');
  await assert.rejects(offerNeed(store, NET, need.id, 'raj', ADMIN), /already offered/);

  await replyToOffer(store, NET, 'ana', offer.id, true);
  practice = await loadPractice(store, NET);
  net = await loadNetwork(store, NET);
  const mine = memberPractice(practice, net, 'ana');
  assert.equal(mine.clients.length, 1);
  assert.equal(mine.clients[0].takeHomeUsd, 3750);
  assert.equal(mine.goal.gapUsd, 11_250);
  assert.equal(mine.headOfCoaching, 'Sunil Kattikar');
  const admin = adminPractice(practice, net);
  assert.equal(admin.metrics.filled, 1);
  assert.equal(admin.metrics.monthlyFeesUsd, 5000);
});

test('a declined offer opens the need again for someone else', async () => {
  const store = new MemoryStore();
  await seed(store, [['ana', 'practitioner'], ['raj', 'practitioner']]);
  const need = await addNeed(store, NET, { client: 'Pine Retail', role: 'cmo', model: 'advisory', monthlyFeeUsd: 3000, months: 6 }, ADMIN);
  await offerNeed(store, NET, need.id, 'ana', ADMIN);
  let net = await loadNetwork(store, NET);
  await replyToOffer(store, NET, 'ana', net.offers[0].id, false, 'Full this quarter');
  await offerNeed(store, NET, need.id, 'raj', ADMIN);
  net = await loadNetwork(store, NET);
  assert.equal(net.requests.filter((r) => r.status === 'cancelled').length, 1, 'the first request is cancelled');
  assert.ok(net.offers.some((o) => o.memberId === 'raj' && o.status === 'sent'));
});

test('a member-brought client goes into the CRM as their referral, at the 15% rate; a SIXXAB client is refused', async () => {
  const store = new MemoryStore();
  await seed(store, [['ana', 'foundation']]);
  await upsertContact(store, NET, { name: 'Lee', company: 'Lake Law', source: 'website', value: 5000 }, ADMIN);
  await assert.rejects(bringClient(store, NET, 'ana', { client: 'Lake Law', role: 'cto', monthlyFeeUsd: 4000 }), /stays SIXXAB-sourced/);
  const need = await bringClient(store, NET, 'ana', { client: 'Birch Labs', role: 'cto', model: 'fractional', monthlyFeeUsd: 6000, months: 6 });
  assert.equal(need.source, 'member');
  const crm = await loadCrm(store, NET);
  assert.ok(crm.contacts.some((c) => c.company === 'Birch Labs' && c.source === 'referral'));
  const practice = await loadPractice(store, NET);
  const net = await loadNetwork(store, NET);
  const r = rankForNeed(practice.needs[0], net, practice).find((x) => x.memberId === 'ana')!;
  assert.ok(r.eligible, 'a Foundation member may lead a client they brought, supervised');
  await offerNeed(store, NET, need.id, 'ana', ADMIN);
  const offer = (await loadNetwork(store, NET)).offers[0];
  assert.equal(offer.payUsd, 30_600, '$36,000 less 15%');
});

test('Academy: lessons, then a quiz, open the next module; assignments wait for the Head of Coaching', async () => {
  const store = new MemoryStore();
  await seed(store, [['ana', 'none']]);
  const [m1, m2] = CORE_MODULES;
  await assert.rejects(completeLesson(store, NET, 'ana', m2.lessons[0].id), /Finish the quiz/);
  await assert.rejects(takeQuiz(store, NET, 'ana', m1.id, m1.quiz.map((x) => x.answer)), /three lessons/);
  for (const l of m1.lessons) await completeLesson(store, NET, 'ana', l.id);
  const wrong = await takeQuiz(store, NET, 'ana', m1.id, m1.quiz.map((x) => (x.answer + 1) % x.options.length));
  assert.equal(wrong.passed, false);
  const right = await takeQuiz(store, NET, 'ana', m1.id, m1.quiz.map((x) => x.answer));
  assert.equal(right.passed, true);
  await completeLesson(store, NET, 'ana', m2.lessons[0].id);

  await assert.rejects(submitAssignment(store, NET, 'ana', m1.id, 'short'), /a little more/);
  await submitAssignment(store, NET, 'ana', m1.id, 'My practice: fractional CFO for healthcare clinics, 4 clients at $5,000 a month, advisory and fractional models.');
  let academy = await loadAcademy(store, NET);
  assert.equal(academy.queue.length, 1);
  await assert.rejects(reviewAssignment(store, NET, 'ana', m1.id, false, '', ADMIN), /Add a note/);
  await reviewAssignment(store, NET, 'ana', m1.id, true, 'Clear niche', ADMIN);
  academy = await loadAcademy(store, NET);
  const view = memberAcademy(academy, 'ana');
  assert.equal(view.done, 1);
  assert.equal(view.phase, 'startup');
  assert.equal(view.readyFor, null);
  assert.ok(!('answer' in view.modules[0].quiz[0]), 'answers never reach the page');
  assert.equal(view.modules.find((m) => m.track === 'role')!.unlocked, false, 'role tracks open after phase 2');

  await setVideo(store, NET, m1.lessons[0].id, 'https://youtu.be/abc123', ADMIN);
  await assert.rejects(setVideo(store, NET, m1.lessons[0].id, 'javascript:alert(1)', ADMIN), /https link/);
  const admin = adminAcademy(await loadAcademy(store, NET), (await loadNetwork(store, NET)).members);
  assert.equal(admin.totals.withVideo, 223, 'the 25 core modules and the 33 lessons each of Fractional CTO, CAIO, CEO, COO, CMO and CRO start with their clone-hosted videos');
  assert.equal(admin.lessons.find((l) => l.id === m1.lessons[0].id)!.video, 'https://youtu.be/abc123', 'an admin link wins over the default');
  await setVideo(store, NET, m1.lessons[0].id, '', ADMIN);
  const cleared = adminAcademy(await loadAcademy(store, NET), (await loadNetwork(store, NET)).members);
  assert.equal(cleared.totals.withVideo, 222, 'removing a video removes the default too');
  assert.equal(admin.queue.length, 0);
  assert.equal(scoreQuiz(m1, []).passed, false);
});

test('the personal agent drafts from the CxO\'s notes within the daily cap; nothing is sent', async () => {
  const store = new MemoryStore();
  await seed(store, [['ana', 'practitioner']]);
  await savePracticeProfile(store, NET, 'ana', { primaryRole: 'cto', niche: 'B2B SaaS' });
  await saveSettings(store, NET, { aiDailyCap: 2 }, ADMIN);
  const model = new FakeModel();
  let practice = await loadPractice(store, NET);
  const d = await agentDraft(model, store, NET, 'ana', practice, 'practice', 'my practice', 'roadmap');
  assert.match(d.title, /30\/60\/90/);
  assert.ok(!d.text.includes('**'), 'markdown stripped');
  assert.equal(model.calls[0].tier, 'worker');
  assert.match(String(model.calls[0].system), /Fractional CTO/);
  assert.match(String(model.calls[0].system), /never send anything/);
  await coachChat(model, store, NET, 'ana', practice, CORE_MODULES[0].id, [{ role: 'user', text: 'Quiz me' }]);
  assert.match(String(model.calls[1].system), /Sunil Kattikar/);
  await assert.rejects(coachChat(model, store, NET, 'ana', practice, CORE_MODULES[0].id, [{ role: 'user', text: 'Again' }]), /today's 2 AI answers/);
  await assert.rejects(agentDraft(model, store, NET, 'ana', practice, 'practice', 'x', 'nonsense'), /Pick what to draft/);
  assert.throws(() => checkTurns([{ role: 'assistant', text: 'hi' }]), /could not be read/);
  practice = await loadPractice(store, NET);
  assert.equal(practice.settings.aiDailyCap, 2);
});
