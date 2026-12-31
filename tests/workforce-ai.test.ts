// SIXXAB Workforce AI model: task classes, guardrail floors, business case and people options.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, startFunction, functionResult, businessCase, peopleOptions, roleResult, FUNCTIONS, oneTimeCost, valueShareFee, systemsRoute } from '../content/workforce/model.js';

test('repeatable, low-risk work is autonomous; judgment-heavy work stays with people', () => {
  assert.equal(classify({ v: 5, r: 5, d: 5, m: 1, j: 1, x: 1 }), 'autonomous');
  assert.equal(classify({ v: 2, r: 2, d: 4, m: 4, j: 5, x: 5 }), 'human-only');
  assert.equal(classify({ v: 2, r: 2, d: 3, m: 3, j: 5, x: 5 }), 'human-led');
});

test('customer or money exposure keeps a task at approval level', () => {
  assert.equal(classify({ v: 5, r: 5, d: 5, m: 1, j: 1, x: 4 }), 'assisted');
});

test('a floor keeps hiring, payments and access at or above its class', () => {
  assert.equal(classify({ v: 5, r: 5, d: 5, m: 1, j: 1, x: 1 }, 'human-only'), 'human-only');
  const hr = startFunction('hr');
  const decide = hr.roles.flatMap((r) => r.tasks).find((t) => t.name.startsWith('Hiring and termination'));
  assert.equal(decide?.cls, 'human-only');
  const fin = startFunction('finance');
  assert.equal(fin.roles[0].tasks.find((t) => t.name.startsWith('Approve and release payments'))?.cls, 'human-only');
});

test('every template role has task shares that add up to 100', () => {
  for (const f of FUNCTIONS) for (const r of f.roles) assert.equal(r.tasks.reduce((a, t) => a + t.share, 0), 100, `${f.key}/${r.name}`);
});

test('capacity freed follows the class factors', () => {
  const r = roleResult({ name: 'x', fte: 2, cost: 50000, tasks: [{ name: 'a', share: 50, cls: 'autonomous', s: {} }, { name: 'b', share: 50, cls: 'human-only', s: {} }] });
  assert.equal(r.share, 0.4);
  assert.equal(r.fteFreed, 0.8);
  assert.equal(r.valueFreed, 40000);
});

test('business case: payback, run cost and one-time cost', () => {
  const bc = businessCase(['support', 'finance', 'sales', 'hr'].map(startFunction), { staff: 80, realize: 0.6 });
  assert.equal(bc.run, 4 * 3500 * 12);
  assert.deepEqual(oneTimeCost(4, 80), { assess: 6000, build: 42000, total: 48000 });
  assert.equal(bc.shareRealized, Math.round(bc.valueFreed * 0.6 * 0.15));
  assert.equal(bc.year1Realized, Math.round(bc.valueFreed * 0.6 - bc.run - 48000 - bc.valueFreed * 0.6 * 0.15));
  assert.ok(bc.valueFreed > 0 && bc.valueFreed < bc.cost);
  assert.ok(bc.payback !== null && bc.payback > 3);
  assert.equal(bc.year2, Math.round(bc.valueFreed - bc.run));
  assert.equal(businessCase([], {}).run, 0);
});

test('value share is 15% and a one-function pilot stops at $25,000 in total', () => {
  assert.equal(valueShareFee(100000, 3), 15000);
  assert.equal(oneTimeCost(1, 20).build, 9000);
  assert.equal(valueShareFee(1000000, 1), 16000);
  assert.equal(valueShareFee(50000, 1), 7500);
});

test('people options start with elevate and only mention reductions with legal advice', () => {
  const big = peopleOptions({ share: 0.6, fte: 6 } as never);
  assert.match(big[0], /^Elevate/);
  assert.match(big.at(-1)!, /lawyer/);
  assert.ok(!peopleOptions({ share: 0.3, fte: 6 } as never).some((o) => o.startsWith('Reduce')));
});

test('systems that agents cannot reach route to modernization first', () => {
  assert.equal(systemsRoute('paper'), 'modernize');
  assert.equal(systemsRoute('apis'), 'ready');
});

test('function results carry a task mix that sums to one', () => {
  const f = functionResult(startFunction('support'));
  const sum = Object.values(f.mix).reduce((a: number, b) => a + (b as number), 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
});

test('built pages: every picture exists, pages stay out of search, and the people-decision rule is stated', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { buildWorkforce } = await import('../scripts/build-workforce.mjs');
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-'));
  assert.equal(buildWorkforce(dist), 3);
  for (const page of ['index.html', 'check.html', 'portal.html']) {
    const html = fs.readFileSync(path.join(dist, 'workforce', page), 'utf8');
    assert.match(html, /<meta name="robots" content="noindex">/);
    for (const [, src] of html.matchAll(/(?:src|href)="(\/workforce\/img\/[^"]+)"/g)) assert.ok(fs.existsSync(path.join(dist, src)), `${page}: missing ${src}`);
    for (const [, set] of html.matchAll(/srcset="([^"]+)"/g)) for (const part of set.split(',')) assert.ok(fs.existsSync(path.join(dist, part.trim().split(' ')[0])), `${page}: missing ${part}`);
    for (const img of html.match(/<img [^>]+>/g) ?? []) assert.match(img, /alt="/, `${page}: picture without alt text`);
  }
  const index = fs.readFileSync(path.join(dist, 'workforce', 'index.html'), 'utf8');
  assert.match(index, /never make or recommend employment decisions/);
  assert.match(index, /href="\/modernize"/);
  fs.rmSync(dist, { recursive: true, force: true });
});
