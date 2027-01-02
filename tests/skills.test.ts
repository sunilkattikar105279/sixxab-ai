// SIXXAB Skills: the sums on the page and the lines we do not cross. What all six platforms share is in tests/supply.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CALC, checkAd } from '../core/skills.js';
import { type Calc } from '../core/supply-kit.js';

const out = (c: Calc, v: Record<string, number>): Record<string, number | null> => Object.fromEntries(c.run(v).map((r) => [r.id, r.value]));

test('a batch breaks even on whole learners', () => {
  const r = out(CALC, { seats: 25, fee: 6_000, trainer: 60_000, room: 25_000 });
  assert.deepEqual([r.even, r.each, r.left], [15, 3_400, 65_000]);
  assert.equal(out(CALC, { seats: 25, fee: 0, trainer: 1, room: 0 }).even, null);
});
test('job promises are caught in an advert', () => { assert.equal(checkAd('100% placement in our course').length, 2); });
