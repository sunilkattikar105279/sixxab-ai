// SIXXAB Energy: the sums on the page and the lines we do not cross. What all six platforms share is in tests/supply.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CALC, homeSubsidy } from '../core/energy.js';
import { type Calc } from '../core/supply-kit.js';

const out = (c: Calc, v: Record<string, number>): Record<string, number | null> => Object.fromEntries(c.run(v).map((r) => [r.id, r.value]));

test('solar payback, system size and the published home subsidy', () => {
  const r = out(CALC, { units: 360, tariff: 9, costkw: 60_000 });
  assert.deepEqual([r.kw, r.cost, r.save, r.subsidy], [3, 180_000, 38_880, 78_000]);
  assert.ok(Math.abs(r.years! - 180_000 / 38_880) < 1e-9);
  assert.deepEqual([1, 2, 3, 10].map(homeSubsidy), [30_000, 60_000, 78_000, 78_000]);
});
test('a small bill never saves more than the units used', () => { assert.equal(out(CALC, { units: 60, tariff: 10, costkw: 60_000 }).save, 7_200); });
