import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUFFER_MONTHS, monthlyTotals, payPlan } from '../core/earnings.js';

const NOW = Date.parse('2026-12-19T12:00:00Z');

test('monthly totals cover the last six months, oldest first, and skip rejected payouts', () => {
  const months = monthlyTotals([
    { usd: 1200, status: 'paid', at: '2026-10-05T00:00:00Z' },
    { usd: 800, status: 'approved', at: '2026-12-02T00:00:00Z' },
    { usd: 500, status: 'rejected', at: '2026-12-03T00:00:00Z' },
    { usd: 999, status: 'paid', at: '2025-01-01T00:00:00Z' },
  ], NOW);
  assert.deepEqual(months.map((m) => m.month), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.equal(months.find((m) => m.month === '2026-10')!.paidUsd, 1200);
  assert.equal(months.find((m) => m.month === '2026-12')!.comingUsd, 800);
  assert.equal(months.reduce((n, m) => n + m.paidUsd + m.comingUsd, 0), 2000);
});

test('pay plan: tax first, steady pay rounded down to $50, the rest to a buffer of three months', () => {
  const months = monthlyTotals([
    { usd: 3000, status: 'paid', at: '2026-10-10T00:00:00Z' },
    { usd: 0, status: 'paid', at: '2026-11-10T00:00:00Z' },
    { usd: 3000, status: 'paid', at: '2026-12-10T00:00:00Z' },
  ], NOW);
  const plan = payPlan(months, 25);
  assert.equal(plan.monthsCounted, 3);
  assert.equal(plan.avgMonthlyUsd, 2000);
  assert.equal(plan.taxMonthlyUsd, 500);
  assert.equal(plan.steadyPayUsd, 1200);
  assert.equal(plan.toBufferUsd, 300);
  assert.equal(plan.bufferGoalUsd, 1200 * BUFFER_MONTHS);
});

test('pay plan is empty before the first payout and clamps the set-aside', () => {
  assert.equal(payPlan(monthlyTotals([], NOW), 10).monthsCounted, 0);
  assert.equal(payPlan(monthlyTotals([], NOW), 10).steadyPayUsd, 0);
  assert.equal(payPlan(monthlyTotals([{ usd: 1000, status: 'paid', at: '2026-12-01T00:00:00Z' }], NOW), 90).setAsidePct, 40);
});
