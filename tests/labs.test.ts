// SIXXAB Labs: the sums on the page and the lines we do not cross. What all six platforms share is in tests/supply.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CALC, RULES } from '../core/labs.js';
import { type Calc } from '../core/supply-kit.js';

const out = (c: Calc, v: Record<string, number>): Record<string, number | null> => Object.fromEntries(c.run(v).map((r) => [r.id, r.value]));

test('an analyser pays back from what is left after reagents and running costs', () => {
  const r = out(CALC, { price: 650_000, tests: 40, charge: 180, reagent: 70, running: 35_000 });
  assert.deepEqual([r.each, r.left], [110, 79_400]); assert.ok(Math.abs(r.months! - 650_000 / 79_400) < 1e-9);
});
test('an analyser that loses money never pays back', () => { const r = out(CALC, { price: 650_000, tests: 5, charge: 100, reagent: 70, running: 35_000 }); assert.ok(r.left! < 0); assert.equal(r.months, null); });
test('the rules keep patients, tests and referrals out', () => { assert.ok(RULES.filter((r) => r.level === 'never').some((r) => /patients, tests or referrals/.test(r.what))); });
