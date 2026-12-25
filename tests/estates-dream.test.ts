import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { bankLoan, payEarly, planHome, priceForLoan, rentOrBuy, saveOn, subsidyCheck } from '../core/estates-dream.js';

const at = (f: string) => new URL(`../content/estates/${f}`, import.meta.url);
const BASE = { india: true, income: 100_000, costs: 60_000, saved: 0, debt: 100_000, price: 3_000_000, extraPct: 7, rate: 8.5, years: 15 };

test('bank loan caps follow the RBI slabs, both ways', () => {
  assert.deepEqual([bankLoan(2e6), bankLoan(35e5), bankLoan(75e5), bankLoan(96e5), bankLoan(2e7)], [18e5, 3e6, 6e6, 75e5, 15e6]);
  for (const loan of [1e6, 3e6, 5e6, 75e5, 2e7]) assert.ok(Math.abs(bankLoan(priceForLoan(loan, true)) - loan) < 1);
  assert.equal(priceForLoan(800, false), 1000);
});

test('savings fill the steps in order and give the current step', () => {
  const a = planHome(BASE);
  assert.deepEqual([a.free, a.limit, a.step], [40_000, 25_000, 2]);
  assert.deepEqual([a.toGo.ground, a.toGo.fund], [160_000, 300_000]);
  assert.deepEqual([a.months!.ground, a.months!.fund], [4, 12]);
  assert.ok(a.payment <= a.limit + 1 && a.bankOnlyPayment > a.limit);
  assert.ok(Math.abs(a.deposit + a.loan - BASE.price) < 1 && a.buying === 210_000);
  assert.equal(planHome({ ...BASE, saved: 200_000 }).step, 3);
  assert.equal(planHome({ ...BASE, saved: 5_000_000 }).step, 4);
  const broke = planHome({ ...BASE, costs: 100_000 });
  assert.deepEqual([broke.step, broke.months], [1, null]);
});

test('extra payments shorten the loan, and impossible ones say nothing', () => {
  const a = payEarly(4e6, 8.5, 20, 5000)!;
  assert.equal(payEarly(4e6, 8.5, 20, 0)!.monthsSaved, 0);
  assert.ok(a.monthsSaved > 40 && a.monthsSaved < 70 && a.interestSaved > 1e6, JSON.stringify(a));
  assert.equal(payEarly(0, 8.5, 20, 0), null); assert.equal(payEarly(NaN, 8.5, 20, 0), null);
  assert.deepEqual([saveOn(100, 1, 0), Math.round(saveOn(100, 1, 12))], [1200, 1268]);
});

test('rent or buy counts interest, upkeep and the lost return on the deposit', () => {
  const r = rentOrBuy({ price: 1_200_000, deposit: 200_000, rate: 9, rent: 5000, upkeepPct: 1, savingsRate: 6 });
  assert.deepEqual([r.buy, r.gap], [9500, 4500]);
});

test('subsidy check names each limit that is missed', () => {
  const ok = { income: 9e5, price: 35e5, loan: 25e5, sqm: 120, owns: false, city: true };
  assert.deepEqual(subsidyCheck(ok), []);
  assert.equal(subsidyCheck({ income: 9e5 + 1, price: 36e5, loan: 26e5, sqm: 121, owns: true, city: false }).length, 6);
});

test('six steps, each with a picture, a gate and a coach question', () => {
  const d = JSON.parse(readFileSync(at('dream.json'), 'utf8'));
  assert.deepEqual(d.steps.map((s: { stage: string }) => s.stage), ['Startup', 'Struggle', 'Scale', 'Success', 'Significance', 'SIXXAB']);
  d.steps.forEach((s: { do: string[]; gate: string; ask: string; pic: string }, i: number) => { assert.equal(s.do.length, 3); assert.ok(s.gate && s.ask && s.pic); assert.ok(existsSync(at(`art/dream-${i + 1}.jpg`))); });
  for (const [, url] of d.follow) assert.match(url, /^https:\/\//);
});
