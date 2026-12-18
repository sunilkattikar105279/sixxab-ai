// SIXXAB Brands supplier directory: every brand category has public listings with a real page link, nothing is
// shown as verified or recommended, the dashboard's category names resolve, and the Supplier Scout gets the rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { DEFAULT_TASK_TYPES } from '../core/policy.js';
import { createTask, runTask } from '../core/runtime.js';
import { saveBrandStart } from '../core/brandstart.js';
import {
  INDUSTRIES, SHARED_SERVICE_IDS, SOURCE_LABEL, SUPPLIER_CATEGORIES, SUPPLIER_DISCLAIMER, SUPPLIER_KINDS, SUPPLIER_LISTINGS,
  findSupplierCategory, isTraderOnly, sharedServiceSuppliers, supplierCounts, supplierDirectoryForPrompt, suppliersFor,
} from '../core/suppliers.js';
import type { ModelClient, ModelRequest, ModelResponse } from '../core/types.js';

const CAT_IDS = new Set(SUPPLIER_CATEGORIES.map((c) => c.id));

test('categories are unique, belong to a known industry, and every one has at least four listings', () => {
  assert.equal(CAT_IDS.size, SUPPLIER_CATEGORIES.length);
  const counts = supplierCounts();
  for (const c of SUPPLIER_CATEGORIES) {
    assert.ok(INDUSTRIES.includes(c.industry), c.id);
    assert.ok(counts[c.id] >= 4, `${c.id} has ${counts[c.id]} listings`);
  }
  for (const id of SHARED_SERVICE_IDS) assert.ok(CAT_IDS.has(id));
});

test('every listing has a unique id, known categories and kinds, a location and an https page we read', () => {
  assert.ok(SUPPLIER_LISTINGS.length >= 150);
  assert.equal(new Set(SUPPLIER_LISTINGS.map((l) => l.id)).size, SUPPLIER_LISTINGS.length);
  for (const l of SUPPLIER_LISTINGS) {
    assert.match(l.id, /^[a-z0-9-]+$/, l.id);
    assert.ok(l.categories.length && l.categories.every((c) => CAT_IDS.has(c)), `${l.id} categories`);
    assert.ok(l.kinds.length && l.kinds.every((k) => SUPPLIER_KINDS.includes(k)), `${l.id} kinds`);
    assert.ok(l.city || l.state, `${l.id} has a place`);
    assert.match(l.url, /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/?[^\s"'<>]*$/i, `${l.id} url`);
    assert.ok(l.source in SOURCE_LABEL, `${l.id} source`);
    assert.ok(['page-read', 'unverified'].includes(l.check), `${l.id} check`);
    assert.match(l.checkedOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(l.makes.length > 15, `${l.id} says what it makes`);
  }
});

test('no contact details and no claim that SIXXAB checked or recommends a supplier', () => {
  for (const l of SUPPLIER_LISTINGS) {
    const text = `${l.name} ${l.makes} ${l.listedMinOrder ?? ''} ${l.note ?? ''}`;
    assert.doesNotMatch(text, /[\w.+-]+@[\w-]+\.[\w.]+/, `${l.id} has an email`);
    assert.doesNotMatch(text, /(\+91[\s-]?)?\b[6-9]\d{9}\b/, `${l.id} has a phone number`);
    assert.doesNotMatch(`${l.makes}`, /\b(verified|recommended|trusted|best)\b/i, `${l.id} makes line`);
  }
  assert.match(SUPPLIER_DISCLAIMER, /has not checked/);
  assert.match(SUPPLIER_DISCLAIMER, /does not recommend/);
});

test('brands page and founder dashboard names resolve to categories', () => {
  const names = ['Farm honey', 'Jaggery', 'Millets', 'Cold-pressed oils', 'A2 ghee', 'Pickles and papad', 'Snacks', 'Coffee', 'Tea', 'Spices', 'Ayurveda', 'Perfume', 'Skincare', 'Haircare', 'Men\u2019s grooming', 'Personal care', 'Candles', 'Home fragrance', 'Home care', 'Footwear', 'Apparel', 'Ethnic wear', 'Jewellery', 'Bags',
    'Clothing', 'Cosmetics', 'Bags & Leather', 'Eyewear', 'Jewelry', 'Athleisure', 'Beverages', 'Pet Care', 'Home Decor', 'Chocolates', 'Body Care', 'Supplements'];
  for (const n of names) assert.ok(findSupplierCategory(n), n);
  assert.equal(findSupplierCategory('Bags & Leather')!.id, 'bags');
  assert.equal(findSupplierCategory('Body Care')!.id, 'personal-care');
  assert.equal(findSupplierCategory("Men's grooming")!.id, 'mens-grooming');
  assert.equal(findSupplierCategory('rockets'), null);
  assert.deepEqual(suppliersFor('rockets'), []);
});

test('lookups filter by kind, state and text, and list makers before traders', () => {
  const all = suppliersFor('Jewelry');
  assert.ok(all.length >= 4);
  const firstTrader = all.findIndex(isTraderOnly);
  if (firstTrader >= 0) assert.ok(all.slice(firstTrader).every(isTraderOnly), 'traders come last');
  for (const l of suppliersFor('perfume', { kind: 'private-label' })) assert.ok(l.kinds.includes('private-label'));
  for (const l of suppliersFor('skincare', { state: 'himachal pradesh' })) assert.equal(l.state, 'Himachal Pradesh');
  assert.ok(suppliersFor('perfume', { search: 'kannauj' }).length >= 1);
  assert.ok(sharedServiceSuppliers().length >= 15);
});

test('the Supplier Scout prompt block frames rows as public listings to re-check', () => {
  const block = supplierDirectoryForPrompt('Perfume');
  assert.match(block, /public listings, not makers SIXXAB has checked or recommends/);
  assert.match(block, /re-check each page/);
  assert.match(block, /Packaging, labels and testing/);
  assert.ok(block.includes(suppliersFor('perfume')[0].url));
  assert.equal(supplierDirectoryForPrompt('rockets'), '');
  assert.equal(supplierDirectoryForPrompt(undefined), '');
});

class Capture implements ModelClient {
  systems: string[] = [];
  async complete(req: ModelRequest): Promise<ModelResponse> {
    this.systems.push(req.system);
    return { content: [{ type: 'text', text: 'Done.' }], stopReason: 'end_turn', model: 'claude-sonnet-5-5' };
  }
}

test('the Supplier Scout sees the listings for the brand category; other agents do not', async () => {
  const store = new MemoryStore({ orgId: 'org-s', taskTypes: DEFAULT_TASK_TYPES });
  await saveBrandStart(store, 'org-s', { category: 'Footwear', markets: 'India' }, 'me');
  const scout = new Capture();
  const t1 = await createTask(store, 'org-s', 'supplier-scout', 'Make a maker shortlist');
  await runTask({ store, model: scout, integrations: { dispatch: async () => 'ok' } }, t1.id);
  assert.match(scout.systems[0], /SIXXAB public supplier listings for Footwear/);
  assert.ok(scout.systems[0].includes(suppliersFor('footwear')[0].name));

  const other = new Capture();
  const t2 = await createTask(store, 'org-s', 'sample-qc', 'Write the spec sheet');
  await runTask({ store, model: other, integrations: { dispatch: async () => 'ok' } }, t2.id);
  assert.doesNotMatch(other.systems[0], /SIXXAB public supplier listings/);
});
