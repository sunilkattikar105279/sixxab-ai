// The eight doors and the free AI Skill Check: every door has copy in English, Hindi and Marathi, the check points each
// situation to its door, under-18s only ever get Young Explorers with no score, and the door a member picks is kept on
// their profile (Young Explorers never is).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOORS, DOOR_IDS, LANGS, MEMBER_DOOR_IDS, applicantsByDoor, skillCheck, type SkillAnswers } from '../core/doors.js';
import { MemoryStore } from '../core/store.js';
import { cleanProfile, loadNetwork, saveMember } from '../core/network.js';

const base: SkillAnswers = { age: '25-34', situation: 'working', place: 'metro', ai: 'weekly', hours: '10-20', delivered: 'some', area: 'tech' };

test('every door has its copy in English, Hindi and Marathi', () => {
  assert.deepEqual(DOORS.map((d) => d.id), DOOR_IDS);
  for (const d of DOORS) for (const k of ['who', 'problem', 'gets', 'price'] as const) for (const l of LANGS) assert.ok(d[k][l].length > 5, `${d.id}.${k}.${l}`);
  assert.ok(!MEMBER_DOOR_IDS.includes('explorers' as never));
});

test('the skill check points each situation to its door', () => {
  assert.equal(skillCheck({ ...base, situation: 'studying', age: '18-24' }).door, 'launchpad');
  assert.equal(skillCheck({ ...base, situation: 'laidoff', age: '35-49' }).door, 'comeback');
  assert.equal(skillCheck({ ...base, situation: 'laidoff', age: '18-24' }).door, 'launchpad');
  assert.equal(skillCheck({ ...base, situation: 'break' }).door, 'returnship');
  assert.equal(skillCheck({ ...base, situation: 'retired', age: '60+' }).door, 'wisdom');
  assert.equal(skillCheck({ ...base, situation: 'freelance' }).door, 'guild');
  assert.equal(skillCheck({ ...base, situation: 'business' }).door, 'builders');
  assert.equal(skillCheck({ ...base, place: 'town' }).alsoDoor, 'bharat');
});

test('the score counts AI use, hours and delivered work, never age', () => {
  const a = skillCheck({ ...base, age: '25-34' });
  const b = skillCheck({ ...base, age: '50-59' });
  assert.equal(a.score, b.score);
  assert.equal(skillCheck({ ...base, ai: 'build', hours: '20+', delivered: 'many' }).score, 100);
  assert.equal(skillCheck({ ...base, ai: 'never', hours: 'lt5', delivered: 'none' }).score, 5);
  assert.equal(skillCheck({ ...base, ai: 'never' }).next.length, 3);
  for (const n of skillCheck({ ...base, ai: 'never' }).next) for (const l of LANGS) assert.ok(n[l].length > 5);
});

test('under-18s only get Young Explorers, with no score and nothing else', () => {
  const r = skillCheck({ ...base, age: 'under18', situation: 'business', place: 'town' });
  assert.deepEqual(r, { score: 0, door: 'explorers', alsoDoor: null, next: [] });
});

test('the profile keeps a member door, the career pause and the skill score, and never Young Explorers', async () => {
  assert.equal(cleanProfile({ door: 'explorers' }).door, '');
  assert.equal(cleanProfile({ door: 'nonsense' }).door, '');
  assert.equal(cleanProfile({ skillScore: 250 }).skillScore, 100);
  assert.equal(cleanProfile({}).skillScore, null);
  const store = new MemoryStore();
  await saveMember(store, 'org', 'm1', 'a@example.com', { name: 'Asha', skills: ['automation'], door: 'returnship', careerPause: true, skillScore: 55 });
  const m = (await loadNetwork(store, 'org')).members[0];
  assert.equal(m.door, 'returnship');
  assert.equal(m.careerPause, true);
  assert.equal(m.skillScore, 55);
  assert.deepEqual(applicantsByDoor([m, { door: '' }, { door: 'returnship' }]), [{ door: 'returnship', count: 2 }, { door: 'none', count: 1 }]);
});
