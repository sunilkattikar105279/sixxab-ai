// Search fixes wave 2: search-led pages, Service data, Brands category pages and the shared SIXXAB family graph.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SEARCH_PAGES, SERVICES } from '../src/landing/search-pages.js';
import { FAMILY, familyGraph } from '../src/landing/entity.js';
import { BRAND_CATEGORIES } from '../scripts/build-brand-categories.mjs';
import { HOME_FAQ } from '../src/landing/faq.js';

test('search-led pages have unique paths, titles under 80 characters and descriptions under 200', () => {
  assert.equal(new Set(SEARCH_PAGES.map((p) => p.path)).size, SEARCH_PAGES.length);
  for (const p of SEARCH_PAGES) {
    assert.ok(p.title.length <= 80, p.title);
    assert.ok(p.desc.length <= 200, p.desc);
    assert.ok(p.faq.length >= 4);
  }
});

test('search-led pages quote only the prices the home page states', () => {
  const homePrices = HOME_FAQ.map(([, a]) => a).join(' ');
  for (const p of SEARCH_PAGES) {
    const text = JSON.stringify(p);
    for (const price of text.match(/\$[\d,]+/g) ?? []) {
      if (price === '$10M') continue;
      assert.ok(homePrices.includes(price), `${price} on ${p.path} is not on the home page`);
    }
  }
});

test('only the offers with set prices carry Service offers', () => {
  const priced = SERVICES.filter((s) => s.offers).map((s) => s.name);
  assert.deepEqual(priced, ['AI executive team for your business', 'AI marketing agency']);
  for (const s of SERVICES) assert.equal(s.provider['@id'], 'https://sixxab.ai/#org');
});

test('every SIXXAB brand has one name, description and the shared logo in the family graph', () => {
  const g = JSON.parse(familyGraph().replace(/^<script[^>]*>|<\/script>$/g, ''));
  const orgs = g['@graph'].filter((n: { '@type': string }) => n['@type'] !== 'Person');
  assert.equal(orgs.length, Object.keys(FAMILY.orgs).length);
  for (const o of orgs) {
    assert.equal(o.logo, FAMILY.logo);
    assert.ok(o.description && o.name.startsWith('SIXXAB'));
    assert.equal(o.founder['@id'], 'https://sunilkattikar.com/#person');
  }
});

test('Brands category pages cover honey, spices, skincare and home care', () => {
  assert.deepEqual(BRAND_CATEGORIES.map((c) => c.slug), ['honey', 'spices', 'skincare', 'home-care']);
  for (const c of BRAND_CATEGORIES) assert.ok(c.title.startsWith('How to start a ') && c.title.endsWith(' in India'));
});
