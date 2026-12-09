// Academy lab: every module works on the learner's real-life profile, puts named sixxab.ai agents to work (with a seat
// agent for every one of the 17 seats), and every learner, the Head of Coaching included, gets a tracker per module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { loadNetwork, saveMember, setMemberStatus } from '../core/network.js';
import { FRACTIONAL_ROLES } from '../core/practice.js';
import { ALL_MODULES, CORE_MODULES, ROLE_MODULES, adminAcademy, completeLesson, learnerTracker, loadAcademy, moduleStatus, takeQuiz } from '../core/academy.js';
import { HEAD_OF_COACHING_EXAMPLE, LAB_AGENT_PROMPTS, labAgentCards, learnerProfile, loadLab, moduleAgents, saveAnswer, saveLearnerProfile, seatAgent } from '../core/academy-lab.js';
import { parseScenario } from '../core/academy-lab-ai.js';
import { getAgent } from '../core/agents.js';

const NET = 'org-network';
const ADMIN = 'owner@sixxab.ai';

test('every module puts real sixxab.ai agents to work and ends with the pre-check; every seat has its agent', () => {
  for (const r of FRACTIONAL_ROLES) {
    const sa = seatAgent(r.id);
    assert.ok(sa && getAgent(sa), `${r.id} has a seat agent`);
  }
  for (const id of ['seat-cio', 'seat-cdo', 'seat-caio', 'seat-cco', 'seat-scm', 'seat-esg']) {
    if (FRACTIONAL_ROLES.some((r) => `seat-${r.id}` === id)) assert.ok(getAgent(id) && LAB_AGENT_PROMPTS[id], id);
  }
  for (const m of ALL_MODULES) {
    const ids = moduleAgents(m, 'cto');
    assert.ok(ids.length >= 2 && ids.length <= 7, m.id);
    assert.equal(ids.at(-1), 'academy-precheck', `${m.id} ends with the pre-check`);
    for (const id of ids) assert.ok(getAgent(id), `${m.id}: ${id} exists`);
  }
  const cards = labAgentCards();
  assert.ok(Object.values(cards).filter((c) => c.isNew).length >= 10, 'the new Academy agents show as new');
});

test('scenario quizzes parse from the model and bad questions are dropped', () => {
  const raw = 'Here you go:\n```json\n[{"q":"Your first client call?","options":["Pitch","Listen","Quote"],"answer":1,"why":"Diagnose first."},{"q":"bad","options":["one"],"answer":3,"why":""}]\n```';
  const qs = parseScenario(raw);
  assert.equal(qs.length, 1);
  assert.equal(qs[0].answer, 1);
  assert.throws(() => parseScenario('not json'), /could not be built/);
});

test('the Head of Coaching starts from the worked example; a member starts from their own record; saves win', async () => {
  const store = new MemoryStore();
  let lab = await loadLab(store, NET);
  const hoc = learnerProfile(lab, ADMIN, null, null, true);
  assert.equal(hoc.name, HEAD_OF_COACHING_EXAMPLE.name);
  assert.equal(hoc.saved, false);
  assert.doesNotMatch(JSON.stringify(HEAD_OF_COACHING_EXAMPLE), /laid off|layoff|@|\+1/i, 'no layoff, email or phone in the example');
  await saveMember(store, NET, 'ana', 'ana@example.com', { name: 'Ana', seniority: 'cxo', skills: ['ai-strategy'], industries: ['healthcare'], hoursPerWeek: 20, country: 'US', timeZone: 'America/Chicago' });
  const net = await loadNetwork(store, NET);
  const ana = learnerProfile(lab, 'ana', net.members[0], null, false);
  assert.equal(ana.name, 'Ana');
  assert.equal(ana.industries, 'healthcare');
  await assert.rejects(saveLearnerProfile(store, NET, 'ana', { career: 'short' }), /career/);
  await assert.rejects(saveLearnerProfile(store, NET, 'ana', { career: 'x'.repeat(50), targetSeat: 'pope' }), /seat/);
  await saveLearnerProfile(store, NET, 'ana', { name: 'Ana R', career: 'Twenty years running clinic operations and digital programs in US healthcare.', targetSeat: 'coo', years: 20 });
  await saveAnswer(store, NET, 'ana', CORE_MODULES[0].lessons[0].id, 'My niche is clinics.');
  await assert.rejects(saveAnswer(store, NET, 'ana', 'nope', 'x'), /not found/);
  lab = await loadLab(store, NET);
  const saved = learnerProfile(lab, 'ana', net.members[0], null, false);
  assert.equal(saved.saved, true);
  assert.equal(saved.targetSeat, 'coo');
  assert.equal(lab.answers.ana[CORE_MODULES[0].lessons[0].id], 'My niche is clinics.');
});

test('the admin can take every module without a membership and is tracked; a stranger is refused', async () => {
  const store = new MemoryStore();
  const m = ROLE_MODULES.find((x) => x.role === 'cfo')!;
  await assert.rejects(completeLesson(store, NET, 'stranger', m.lessons[0].id), /Apply/);
  await assert.rejects(completeLesson(store, NET, 'stranger', m.lessons[0].id, false), /Apply/);
  for (const l of m.lessons) await completeLesson(store, NET, ADMIN, l.id, true);
  const quiz = await takeQuiz(store, NET, ADMIN, m.id, m.quiz.map((q) => q.answer), true);
  assert.equal(quiz.passed, true);
  const academy = await loadAcademy(store, NET);
  const p = academy.progress[ADMIN][m.id];
  assert.ok(p.startedAt && p.lastAt);
  assert.equal(moduleStatus(m, p), 'quiz_passed');
  assert.equal(moduleStatus(m, undefined), 'not_started');

  const t = learnerTracker(academy, ADMIN, 'Sunil', 'head_of_coaching', { [CORE_MODULES[0].lessons[0].id]: 'draft' });
  assert.equal(t.counts.quiz_passed, 1);
  assert.equal(t.counts.in_progress, 1, 'a saved exercise answer starts a module');
  assert.equal(t.counts.not_started, ALL_MODULES.length - 2);
  assert.ok(t.roles.some((r) => r.role === 'cfo'));

  await saveMember(store, NET, 'ana', 'ana@example.com', { name: 'Ana', seniority: 'cxo', skills: ['ai-strategy'], industries: ['healthcare'], hoursPerWeek: 20, country: 'US', timeZone: 'America/Chicago' });
  await setMemberStatus(store, NET, 'ana', { status: 'active', certification: 'none' }, ADMIN);
  const admin = adminAcademy(academy, (await loadNetwork(store, NET)).members, {}, { [ADMIN]: 'Sunil' });
  const me = admin.tracker.find((x) => x.userId === ADMIN)!;
  assert.equal(me.kind, 'head_of_coaching');
  assert.equal(me.name, 'Sunil');
  assert.ok(admin.tracker.some((x) => x.userId === 'ana' && x.kind === 'member'), 'every active member has a tracker row, started or not');
});
