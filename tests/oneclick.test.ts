import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUSINESS_LINES } from '../core/business-line.js';
import { briefGaps, cleanBrief, prefillBrief } from '../core/adbrief.js';
import { budgetSplit, clampBudget, LINE_PRESETS, maxCostPerLead, oneClickBrief, oneClickSummary, presetFor, startingBudget } from '../core/oneclick.js';

test('every business line has a one-click preset whose split adds up to 100', () => {
  assert.deepEqual(LINE_PRESETS.map((p) => p.line).sort(), [...BUSINESS_LINES].sort());
  for (const p of LINE_PRESETS) assert.equal(Object.values(p.split).reduce((s, n) => s + (n ?? 0), 0), 100, p.line);
});

test('budget split keeps every cent', () => {
  const rows = budgetSplit(30, presetFor('SIXXAB AI').split);
  assert.deepEqual(rows.map((r) => [r.platform, r.pct]), [['meta', 55], ['google', 30], ['linkedin', 15]]);
  assert.equal(rows.reduce((s, r) => s + Math.round(r.daily * 100), 0), 3000);
  const odd = budgetSplit(33.33, presetFor('SIXXAB School').split);
  assert.equal(odd.reduce((s, r) => s + Math.round(r.daily * 100), 0), 3333);
});

test('budget stays inside the brief limits', () => {
  assert.equal(clampBudget(0, 'USD'), 5);
  assert.equal(clampBudget(5000, 'USD'), 1000);
  assert.equal(clampBudget(10, 'INR'), 400);
  assert.equal(startingBudget(presetFor('SIXXAB Money'), 'INR'), 1200);
  assert.equal(maxCostPerLead(presetFor('SIXXAB Brands'), 'INR'), 400);
});

test('each preset makes a brief with no gaps that the brief rules accept', () => {
  for (const p of LINE_PRESETS) {
    for (const cur of ['USD', 'INR'] as const) {
      const b = cleanBrief(oneClickBrief(p.line, startingBudget(p, cur), undefined, cur), prefillBrief({} as never, cur));
      assert.deepEqual(briefGaps(b), [], `${p.line} ${cur}`);
      assert.equal(b.goal, p.goal);
      assert.equal(b.proof, '', 'one-click never invents proof');
    }
  }
});

test('the owner\'s goal wins and unknown lines are refused', () => {
  assert.equal(oneClickBrief('SIXXAB CxO', 20, 'calls', 'USD').goal, 'calls');
  assert.throws(() => oneClickBrief('Nope', 20, undefined, 'USD'), /Pick a business line/);
  assert.match(oneClickSummary('SIXXAB AI', 30, 'USD'), /Meta \(Instagram and Facebook\) 55%/);
});

test('sixxab.ai one-click ads ask for the poster frame and never a red arrow', () => {
  const p = presetFor('SIXXAB AI');
  assert.match(p.voice, /One founder, ten jobs poster frame/);
  assert.match(p.avoid, /no red arrows/);
});

test('each line sends its ads to its own site, CxO to cxo.sixxab.com and Money to money.sixxab.com', async () => {
  const { landingLink } = await import('../core/oneclick.js');
  assert.match(landingLink('SIXXAB CxO'), /^https:\/\/cxo\.sixxab\.com\/apply\?utm_source=meta&utm_medium=paid&utm_campaign=oneclick-cxo-network$/);
  assert.match(landingLink('SIXXAB Money', 'google'), /^https:\/\/money\.sixxab\.com\/join\?utm_source=google/);
  assert.match(String(oneClickBrief('SIXXAB CxO', 20, undefined, 'USD').voice), /send people to cxo\.sixxab\.com\/apply$/);
});
