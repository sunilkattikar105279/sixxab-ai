import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOR, NEEDS, SERVES } from '../core/household.js';
import { BUSINESSES } from '../core/local.js';
import { LOCAL_EVENTS, saveWant, viewWants } from '../core/local-desk.js';
import { SMB_KINDS } from '../core/smb-packs.js';
import { MemoryStore } from '../core/store.js';

const ann = { userId: 'user-ann', label: 'ann@x.in', admin: false }, bob = { userId: 'user-bob', label: 'bob@x.in', admin: false }, boss = { userId: 'user-boss', label: 'boss@x.in', admin: true };
const refused = (status: number, re: RegExp) => (e: any) => e.status === status && re.test(e.message);

test('every service and every kind of local business has a place in the household app', () => {
  for (const b of BUSINESSES) assert.ok(SERVES[b.id].length, b.id);
  for (const k of SMB_KINDS) assert.ok(NEEDS.some((n) => n.kind === k.id), k.id);
  for (const w of FOR) assert.ok(NEEDS.some((n) => n.who.includes(w)) && BUSINESSES.some((b) => SERVES[b.id].includes(w)) || w === 'city', w);
  assert.equal(new Set(NEEDS.map((n) => n.id)).size, NEEDS.length);
});

test('asking counts one person once, however many times at once, and names no account', async () => {
  const s = new MemoryStore(), want = (who: typeof ann, need: string, area = 'Wakad') => saveWant(s, 'home', who, { need, area });
  await Promise.all(Array.from({ length: 30 }, () => want(ann, 'tuition'))); await want(bob, 'tuition'); await want(bob, 'repair', 'Ravet');
  assert.deepEqual(await viewWants(s, 'home', boss), { wants: [], demand: [{ need: 'tuition', area: 'Wakad', people: 2 }, { need: 'repair', area: 'Ravet', people: 1 }] });
  assert.deepEqual(await viewWants(s, 'home', ann), { wants: [{ need: 'tuition', area: 'Wakad' }], demand: null });
  assert.deepEqual(await viewWants(s, 'home', null), { wants: [], demand: null });
  const rows = await s.listAuditByActions('home', ['local.want']); assert.equal(rows.length, 3);
  assert.doesNotMatch(JSON.stringify(rows), /user-|@x\.in/); assert.ok(!(LOCAL_EVENTS as readonly string[]).includes('local.want'), 'wishes are never read with orders and payments');
});

test('a need outside the list or a wrong area is refused', async () => {
  const s = new MemoryStore(), want = (x: object) => saveWant(s, 'home', ann, { need: 'repair', area: 'Wakad', ...x });
  await assert.rejects(want({ need: '__proto__' }), refused(400, /Pick a service/)); await assert.rejects(want({ area: 'Mars' }), refused(400, /area/));
});
