// SIXXAB Freight: the sums on the page and the lines we do not cross. What all six platforms share is in tests/supply.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CALC, RULES } from '../core/freight.js';
import { type Calc } from '../core/supply-kit.js';

const out = (c: Calc, v: Record<string, number>): Record<string, number | null> => Object.fromEntries(c.run(v).map((r) => [r.id, r.value]));

test('a route is compared with the published road and rail averages', () => {
  const r = out(CALC, { km: 1_000, tonnes: 10, trips: 4, paid: 40_000 });
  assert.deepEqual([Math.round(r.road!), Math.round(r.rail!), r.mine, Math.round(r.gap!)], [37_800, 19_600, 4, 8_800]);
});
test('a rate below the average shows as a minus', () => { assert.ok(out(CALC, { km: 1_000, tonnes: 10, trips: 1, paid: 30_000 }).gap! < 0); });
test('trip booking waits for a lawyer', () => { assert.ok(RULES.some((r) => r.level === 'lawyer' && /single trip/.test(r.what))); });
