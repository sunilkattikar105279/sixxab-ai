// Role courses: each full course is mapped to the seat's responsibilities and the six SIXXAB phases, keeps the old module
// ids so progress survives, opens in order after the Foundation work, and gives the AI coach its key ideas and rubric.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { FRACTIONAL_ROLES, PRACTICE_PHASES, loadPractice } from '../core/practice.js';
import { ACADEMY_VOCAB, CORE_MODULES, ROLE_MODULES, moduleById, unlocked, videoOutline, type ModuleProgress } from '../core/academy.js';
import { ROLE_COURSES, courseOverview } from '../core/role-courses.js';
import { coachSystem } from '../core/practice-ai.js';

const PHASE_ORDER = PRACTICE_PHASES.map((p) => p.id);
const passed = (): ModuleProgress => ({ lessonsDone: [], quizScore: 1, quizPassed: true, assignment: 'none', assignmentText: '', note: '', submittedAt: null });

test('CTO and CMO have full courses; every course is mapped to the seat and the six phases', () => {
  for (const id of ['cto', 'cmo']) assert.ok(ROLE_COURSES.some((c) => c.role === id), id);
  for (const c of ROLE_COURSES) {
    assert.ok(FRACTIONAL_ROLES.some((r) => r.id === c.role), c.role);
    assert.ok(c.outcomes.length >= 8 && c.responsibilities.length >= 6, c.role);
    const ids = c.modules.map((m) => m.id);
    for (const keep of ['playbook', 'plan', 'case']) assert.ok(ids.includes(`role-${c.role}-${keep}`), `${c.role} keeps role-${c.role}-${keep}`);
    assert.deepEqual([...new Set(c.modules.map((m) => m.phase))], PHASE_ORDER, `${c.role} walks the six phases in order`);
    for (const r of c.responsibilities) assert.ok(c.modules.some((m) => !m.capstone && m.covers.includes(r.id)), `${c.role}: ${r.id} is taught`);
    const cap = c.modules[c.modules.length - 1];
    assert.ok(cap.capstone && cap.phase === 'sixxab' && cap.quiz.length >= 6, `${c.role} ends with the capstone and final exam`);
    assert.deepEqual([...cap.covers].sort(), c.responsibilities.map((r) => r.id).sort(), 'the capstone covers every responsibility');
    for (const m of c.modules) {
      assert.ok(m.covers.every((x) => c.responsibilities.some((r) => r.id === x)), m.id);
      assert.equal(m.lessons.length, 3, m.id);
      assert.ok(m.rubric.length >= 3 && m.quiz.length >= 4 && m.assignment.length > 40, m.id);
      for (const l of m.lessons) assert.ok(l.ideas.length >= 3 && l.steps.length >= 3 && l.exercise && l.minutes > 0, `${m.id}: ${l.title}`);
      for (const q of m.quiz) assert.ok(q.options.length === 3 && q.answer >= 0 && q.answer < 3 && new Set(q.options).size === 3, `${m.id}: ${q.q}`);
    }
    const positions = new Set(c.modules.flatMap((m) => m.quiz.map((q) => q.answer)));
    assert.equal(positions.size, 3, 'right answers are spread over all positions');
    const o = courseOverview(c);
    assert.equal(o.modules, 11);
    assert.equal(o.lessons, 33);
    assert.ok(o.minutes > 300 && o.responsibilities.every((r) => r.modules.length > 0));
  }
  assert.deepEqual(ACADEMY_VOCAB.courses.map((c) => c.role), ROLE_COURSES.map((c) => c.role));
});

test('role modules come from the course where one exists, and stay three short modules elsewhere', () => {
  for (const r of FRACTIONAL_ROLES) {
    const mods = ROLE_MODULES.filter((m) => m.role === r.id);
    const c = ROLE_COURSES.find((x) => x.role === r.id);
    assert.equal(mods.length, c ? c.modules.length : 3, r.id);
    assert.ok(mods.every((m) => m.track === 'role'), r.id);
  }
  const m = moduleById('role-cto-architecture')!;
  assert.equal(m.phase, 'success');
  assert.deepEqual(m.responsibilities, ['architecture', 'cost']);
  assert.ok(m.rubric!.length >= 3 && m.lessons[0].ideas!.length >= 3);
  assert.ok(videoOutline(m.lessons[0]).some((s) => s.startsWith('Teach: ')), 'video outlines carry the key ideas');
  const short = FRACTIONAL_ROLES.find((r) => !ROLE_COURSES.some((c) => c.role === r.id));
  if (short) assert.equal(moduleById(`role-${short.id}-playbook`)!.phase, 'role', 'short tracks are unchanged');
});

test('a course opens after the Foundation work, then module by module', () => {
  const foundation: Record<string, ModuleProgress> = Object.fromEntries(CORE_MODULES.filter((m) => m.phase === 'startup' || m.phase === 'struggle').map((m) => [m.id, passed()]));
  const cto = ROLE_MODULES.filter((m) => m.role === 'cto');
  assert.equal(unlocked(cto[0], {}), false, 'nothing before phase 2');
  assert.equal(unlocked(cto[0], foundation), true);
  assert.equal(unlocked(cto[1], foundation), false, 'module 2 waits for module 1');
  assert.equal(unlocked(cto[1], { ...foundation, [cto[0].id]: passed() }), true);
  assert.equal(unlocked(cto[10], { ...foundation, [cto[0].id]: passed() }), false, 'the capstone waits for the course');
  const short = FRACTIONAL_ROLES.find((r) => !ROLE_COURSES.some((c) => c.role === r.id));
  if (short) assert.equal(unlocked(ROLE_MODULES.find((m) => m.id === `role-${short.id}-case`)!, foundation), true, 'short tracks open together');
});

test('the AI coach sees the key ideas and what the Head of Coaching checks', async () => {
  const practice = await loadPractice(new MemoryStore(), 'org-network');
  const text = coachSystem(practice, 'ana', moduleById('role-cmo-demand'), 'Sunil');
  assert.match(text, /Key ideas: Pick channels/);
  assert.match(text, /The Head of Coaching checks: Channels are chosen/);
});

test('admins who are not members get a read-only Academy preview with every module open', async () => {
  const { computeAcademy, memberAcademy, previewAcademy } = await import('../core/academy.js');
  const state = computeAcademy([]);
  const member = memberAcademy(state, 'admin-1');
  const preview = previewAcademy(state, 'admin-1');
  assert.equal(member.preview, undefined, 'members get no preview flag');
  assert.ok(member.modules.some((m) => !m.unlocked), 'a new member starts with locked modules');
  assert.equal(preview.preview, true);
  assert.equal(preview.modules.length, member.modules.length);
  assert.ok(preview.modules.every((m) => m.unlocked), 'every module is open to read in the preview');
  assert.equal(preview.modules.filter((m) => m.track === 'role').length, ROLE_COURSES.length * 11, 'all 17 courses are in the preview');
});
