// SIXXAB Kitchens: the sums on the page and the lines we do not cross. What all six platforms share is in tests/supply.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CALC } from '../core/kitchens.js';
import { type Calc } from '../core/supply-kit.js';

const out = (c: Calc, v: Record<string, number>): Record<string, number | null> => Object.fromEntries(c.run(v).map((r) => [r.id, r.value]));

test('profit on an order after food, app charges and packaging', () => {
  const r = out(CALC, { orders: 60, value: 320, food: 32, app: 26, pack: 18, fixed: 165_000 });
  assert.ok(Math.abs(r.per! - 116.4) < 1e-9); assert.equal(r.even, 48); assert.equal(Math.round(r.left!), 44_520);
});
test('an order that loses money has no break-even', () => { assert.equal(out(CALC, { orders: 60, value: 100, food: 60, app: 40, pack: 5, fixed: 1 }).even, null); });
