import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { lakh, toolPages } from '../core/estates-tool-pages.js';

const json = (f: string) => JSON.parse(readFileSync(new URL(`../content/estates/${f}`, import.meta.url), 'utf8'));
const pages = toolPages(json('build-rates.json')), get = (f: string) => pages.find((p) => p.file === f)!.main;

test('every tool page is listed for search, has one heading and clean text', () => {
  const site = json('site.json');
  for (const p of pages) { assert.ok(site.open.includes(p.file), p.file); assert.equal(p.main.match(/<h1>/g)?.length, 1); assert.ok(p.title.length < 90 && p.desc.length < 170, p.file); assert.doesNotMatch(p.main, /NaN|undefined|Infinity/); }
});
test('worked examples match the rules', () => {
  assert.match(get('when-to-pay-the-builder'), /Plinth finished<\/b><\/td><td[^>]*>45%<\/td><td[^>]*>₹45 lakh/);
  assert.match(get('rent-agreement-cost'), /₹710<\/td><td[^>]*>₹1,710/); // 0.25% of (2,75,000 + 9,167)
  assert.match(get('rent-or-buy'), /₹56,250 a month<\/td><td[^>]*>Renting, by ₹31,250/);
  assert.match(get('house-construction-cost'), /Pune<\/b><\/td><td[^>]*>2,310 to 2,835<\/td><td[^>]*>₹34\.\d lakh to ₹42\.5 lakh/);
  assert.equal(lakh(1e7), '₹1 crore'); assert.equal(lakh(150000), '₹1.5 lakh');
});
