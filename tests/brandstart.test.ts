// Brand start: the brands page onboarding answers carried through sign-up into the workspace.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandStartForPrompt, cleanBrandStart, loadBrandStart, profileFromBrandStart, saveBrandStart } from '../core/brandstart.js';
import { loadBusinessProfile, profileForPrompt, saveBusinessProfile } from '../core/profile.js';
import { MemoryStore } from '../core/store.js';

test('only the known answers are kept, as short single-line text', () => {
  const b = cleanBrandStart({ category: ' Perfume\nand attar ', stage: 'Just an idea', budget: '₹1 to 5 lakh', markets: 'India, Gulf', idea: 'x'.repeat(900), email: 'a@b.c', evil: '<script>' });
  assert.deepEqual(Object.keys(b!).sort(), ['budget', 'category', 'idea', 'markets', 'stage']);
  assert.equal(b!.category, 'Perfume and attar');
  assert.equal(b!.idea!.length, 300);
  assert.equal(cleanBrandStart({ category: '   ' }), null);
  assert.equal(cleanBrandStart('nope'), null);
  assert.equal(cleanBrandStart({ category: '<b>Shoes</b>' })!.category, 'b Shoes /b');
});

test('the answers map to profile fields', () => {
  assert.deepEqual(profileFromBrandStart({ category: 'Footwear', stage: 'Already selling', markets: 'US' }), {
    industry: 'Retail or e-commerce', businessStage: 'Paying customers', offer: 'Footwear', markets: 'US',
  });
  assert.equal(profileFromBrandStart({ category: 'Perfume', idea: 'Kannauj attar', markets: 'India' }).offer, 'Perfume: Kannauj attar');
  assert.equal(profileFromBrandStart({ markets: 'India, US' }).currency, 'INR');
});

test('saving keeps the answers for every agent and fills only empty profile fields', async () => {
  const store = new MemoryStore();
  const org = 'org1';
  const none = await saveBrandStart(store, org, { category: 'Perfume', stage: 'Just an idea', budget: '₹1 to 5 lakh', markets: 'India' }, 'me');
  assert.equal(none.profile, null, 'no profile is invented without a business name');
  assert.deepEqual(await loadBrandStart(store, org), { category: 'Perfume', stage: 'Just an idea', budget: '₹1 to 5 lakh', markets: 'India' });
  assert.match(await brandStartForPrompt(store, org), /Category: Perfume\nWhere they are: Just an idea\nLaunch budget: ₹1 to 5 lakh\nMarkets: India/);

  await saveBusinessProfile(store, org, { name: 'Gandh', offer: 'Attar', markets: 'Pune' }, 'me');
  const res = await saveBrandStart(store, org, { category: 'Perfume', stage: 'Just an idea', markets: 'India' }, 'me');
  assert.equal(res.profile!.offer, 'Attar', 'the owner\'s own answers win');
  assert.equal(res.profile!.markets, 'Pune');
  assert.equal(res.profile!.industry, 'Retail or e-commerce', 'empty fields are filled');
  assert.equal((await loadBusinessProfile(store, org))!.businessStage, 'Idea, not launched yet');
});

test('agents see the brand start in their prompt, with or without a profile', async () => {
  const store = new MemoryStore();
  await saveBrandStart(store, 'o', { category: 'Footwear' }, 'me');
  assert.match(await profileForPrompt(store, 'o'), /SIXXAB Brands page[\s\S]*Category: Footwear/);
  await saveBusinessProfile(store, 'o', { name: 'Kadam', offer: 'Kolhapuri chappals' }, 'me');
  const p = await profileForPrompt(store, 'o');
  assert.match(p, /Business name: Kadam/);
  assert.match(p, /Category: Footwear/);
});

test('the login page reads the answers only from a brands page link', async () => {
  const { brandStartFromSearch } = await import('../src/lib/brandstart.js');
  assert.deepEqual(brandStartFromSearch('?next=start&from=brands&cat=Perfume&stage=Just+an+idea&mkt=India%2C+Gulf&email=a%40b.c'), { category: 'Perfume', stage: 'Just an idea', markets: 'India, Gulf' });
  assert.equal(brandStartFromSearch('?next=start&cat=Perfume'), null, 'other links carry nothing');
  assert.equal(brandStartFromSearch('?from=brands'), null);
});
