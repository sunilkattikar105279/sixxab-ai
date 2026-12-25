import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HOME_FAQ } from '../src/landing/faq.js';

test('home FAQ: every entry is a question with a plain answer, and prices match the pricing section', () => {
  assert.ok(HOME_FAQ.length >= 6);
  for (const [q, a] of HOME_FAQ) {
    assert.ok(q.endsWith('?'), q);
    assert.ok(a.length > 40 && a.length < 320, q);
  }
  const logic = fs.readFileSync('src/landing/logic.js', 'utf8');
  const cost = HOME_FAQ.find(([q]) => /cost/i.test(q))[1];
  for (const price of cost.match(/\$[\d,]+/g)) assert.ok(logic.includes(`'${price}'`), `${price} not in pricing`);
  assert.ok(!HOME_FAQ.some(([, a]) => /guarantee|#1|first place/i.test(a)), 'no promises');
});

test('home FAQ is on the page and written as FAQPage data by the build', () => {
  assert.ok(fs.readFileSync('src/landing/Landing.tsx', 'utf8').includes('v.faq'));
  assert.ok(fs.readFileSync('design/Landing.dc.html', 'utf8').includes('{{faq}}'));
  const build = fs.readFileSync('scripts/build.mjs', 'utf8');
  assert.ok(build.includes("'@type': 'FAQPage'"));
  assert.ok(build.includes("name: 'SIXXAB Brands'"));
});
