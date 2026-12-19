// The AI Automation service page: noindex until launch, its links point at pages that exist, and it makes no
// income promise or client-result claim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync('content/automation.html', 'utf8');

test('automation page books a call and links to the CxO apply page', () => {
  assert.match(html, /href="\/appointments\/book"/);
  assert.match(html, /href="https:\/\/cxo\.sixxab\.com\/apply"/);
});

test('automation page shows the four packages with US and India prices', () => {
  for (const name of ['Automation Audit', 'Automation Sprint', 'Agent Build', 'Run and Improve']) assert.ok(html.includes(name), name);
  assert.ok(html.includes('$500') && html.includes('₹25,000'));
});

test('automation page makes no income promise or results claim', () => {
  assert.doesNotMatch(html, /guarantee|earn up to|\$\d+k a month|clients saved|case study/i);
  assert.match(html, /depends on the projects you accept/);
});

test('build keeps the automation page out of search', () => {
  const build = fs.readFileSync('scripts/build.mjs', 'utf8');
  assert.match(build, /automation\.html[\s\S]*?noindex/);
});
