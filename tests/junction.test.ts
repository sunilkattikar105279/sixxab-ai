// SIXXAB Junction: the sums on the page and the lines we do not cross. What all six platforms share is in tests/supply.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CALC, PLANS } from '../core/junction.js';
import { type Calc } from '../core/supply-kit.js';

const out = (c: Calc, v: Record<string, number>): Record<string, number | null> => Object.fromEntries(c.run(v).map((r) => [r.id, r.value]));

test('the whole plan adds every part and the reserve', () => {
  const r = out(CALC, { space: 100, equipment: 200, energy: 300, transport: 200, people: 200, spare: 10 });
  assert.deepEqual([r.parts, r.spare, r.total], [1_000, 100, 1_100]);
});
test('every plan names real SIXXAB platforms and has its words', () => {
  const words = JSON.parse(fs.readFileSync('content/junction/landing.json', 'utf8'));
  for (const l of ['en', 'hi', 'mr']) assert.equal(words[l].find.length, PLANS.length);
  for (const p of PLANS) for (const s of p.to) assert.ok(fs.existsSync(`content/${s}/landing.json`), s);
});
