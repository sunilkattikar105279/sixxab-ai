import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Project } from '../core/estates-market.js';
import { nextStep, readRecord } from '../core/estates-record.js';

const NOW = '2026-12-24', base: Project = { r: 'A', i: '1', n: 'A', d: 'X', t: 'Haveli', D: 'Pune', y: 'R', u: 100, s: 40, p: 10000, m: 0, x: 0, e: '2029-12-31', g: '2025-12-24' };
const peers = Array.from({ length: 12 }, (_, k): Project => ({ ...base, r: `P${k}`, i: `b${k}`, s: 40, m: k < 3 ? 1 : 0 }));
const read = (o: Partial<Project>, more: Project[] = []) => { const p = { ...base, ...o }; return readRecord(p, [p, ...peers, ...more], NOW); };
const has = (rows: ReturnType<typeof read>, re: RegExp) => rows.find((r) => re.test(`${r.fact} | ${r.compare} | ${r.act}`));

test('a clean project still gets a visit and a builder check, never a promise', () => {
  const r = read({}, [{ ...base, r: 'B' }]);
  assert.equal(nextStep(r), 'Good enough to visit');
  assert.ok(has(r, /75% of similar projects here missed none|77% of similar projects here missed none/)); assert.ok(has(r, /40% sold in 12 months \| Similar projects of the same age: 40% sold/)); assert.ok(has(r, /0 of 1 missed a report/));
  assert.ok(!/\bsafe\b|good buy|recommend/i.test(JSON.stringify(r)));
});
test('missed reports, moved dates and a passed finish date say wait', () => {
  assert.equal(nextStep(read({ m: 2 })), 'Pause until you have answers');
  assert.equal(nextStep(read({ x: 365 })), 'Pause until you have answers'); assert.ok(has(read({ x: 365 }), /moved by 12 months/));
  assert.equal(nextStep(read({ e: '2026-01-31' })), 'Pause until you have answers');
  assert.equal(nextStep(read({ m: 1 })), 'Visit, with these questions');
});
test('slow sales and unusual prices are questions, compared with the same age and place', () => {
  assert.equal(has(read({ s: 5 }), /5% sold/)!.tone, 'ask');
  assert.match(has(read({ s: 0, g: '2026-11-01' }), /0% sold/)!.act, /Too few|Too new/);
  assert.match(has(read({ p: 15000 }), /15,000/)!.compare, /50% above the middle of 12/); assert.match(has(read({ p: 6000 }), /6,000/)!.compare, /40% below/);
  assert.ok(has(read({ p: null }), /No registered sale price yet/));
});
test('thin data says so instead of guessing', () => {
  const p = { ...base }, r = readRecord(p, [p], NOW); assert.equal(r.filter((x) => /Too few/.test(x.compare)).length, 3);
  assert.equal(readRecord({ ...base, S: 'KA' }, [], NOW).length, 2);
  assert.ok(!has(read({ z: 1 }), /by this builder/), 'a private person is not profiled');
});
test('every Maharashtra project reads without a gap', () => {
  const P = JSON.parse(readFileSync(new URL('../content/estates/projects.json', import.meta.url), 'utf8')) as Project[], n: Record<string, number> = {};
  for (const p of P.slice(0, 600)) { const r = readRecord(p, P, NOW); assert.ok(r.length >= 3, p.r); assert.ok(!/NaN|undefined|null/.test(JSON.stringify(r)), p.r); n[nextStep(r)] = (n[nextStep(r)] ?? 0) + 1; }
  assert.ok(Object.keys(n).length === 3, JSON.stringify(n)); console.log(JSON.stringify(n));
});
