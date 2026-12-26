import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readDeal } from '../core/estates-deal.js';
import type { Project } from '../core/estates-market.js';

const NOW = '2026-12-24', base: Project = { r: 'R1', i: '1', n: 'Demo', d: 'X', t: 'Haveli', D: 'Pune', y: 'R', u: 100, s: 40, p: 10000, m: 0, x: 0, g: '2024-12-24', e: '2028-12-24' };
const peers = Array.from({ length: 12 }, (_, k): Project => ({ ...base, r: `P${k}`, i: `b${k}` })), ask = { work: 50, quote: 10_000_000, rent: 25_000 };
const deal = (o: Partial<Project>, a: Partial<typeof ask | { work: null }> = {}) => { const p = { ...base, ...o }; return readDeal(p, [p, ...peers], NOW, { ...ask, ...a }); };

test('work done is compared with time used', () => {
  const d = deal({}); assert.deepEqual([d.timeUsed, d.behind, d.power, d.late], [50, 0, 'Little', false]);
  const b = deal({}, { work: 30 }); assert.equal(b.power, 'Some'); assert.match(b.reasons[0], /50% of the time is used, but 30% of the work is done/); assert.match(b.asks[0], /interest for every month of delay/);
  assert.match(deal({}, { work: 80 }).reasons.join(), /ahead of time/);
});
test('a project far behind or past its date is a warning, not a bargain', () => {
  assert.equal(deal({}, { work: 15 }).late, true); assert.equal(deal({ e: '2026-10-01' }, { work: 90 }).late, true); assert.equal(deal({ e: '2026-10-01' }, { work: 100 }).late, false);
});
test('unsold, nearly finished and dear projects give more reasons; a sold-out one gives few', () => {
  assert.equal(deal({ p: 14000 }, { work: 85 }).power, 'Strong'); assert.match(deal({ s: 5 }).reasons.join(), /5% sold, against 40%/);
  const s = deal({ s: 95 }, { work: 30 }); assert.equal(s.power, 'Little'); assert.match(s.asks.join(), /Parking/); assert.doesNotMatch(s.script, /95% sold/);
});
test('the first ask uses rent for the wait, and drops it when it makes no sense', () => {
  const d = deal({}); assert.equal(d.rentWait, 25_000 * d.monthsLeft); assert.match(d.script, /pay rent for about 25 more months/);
  assert.match(deal({}, { rent: 500_000 }).script, /best price/); assert.match(deal({}, { work: null }).reasons.join(), /Add the work done/);
});
test('odd input and other states never break it', () => {
  const P = JSON.parse(readFileSync(new URL('../content/estates/projects.json', import.meta.url), 'utf8')) as Project[];
  for (const p of [...P.slice(0, 200), { ...base, S: 'KA' }, { ...base, g: null, e: null }]) for (const work of [null, -5, 0, 60, 900]) assert.doesNotMatch(JSON.stringify(readDeal(p, P, NOW, { work, quote: 0, rent: 0 })), /NaN|undefined|Infinity/);
});
