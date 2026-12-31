// Backed by SIXXAB (working name): the application a founder sends from the Get backed tab, and what admins see.
// Nothing here spends money, messages anyone or promises an investment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MemoryStore } from '../core/store.js';
import { recordBrandMilestone } from '../core/brandstart.js';
import { BACKED_ACTION, backedApplications, checkBackedApplication, loadBackedApplication, saveBackedApplication } from '../core/brandbacked.js';

const good = {
  brandName: 'Satara Gold Honey', founderName: 'Asha Patil', city: 'Satara, Maharashtra', category: 'Farm honey', stage: 'buyers',
  product: 'Raw forest honey from a farmer group, 500 g jars.', costPrice: '180', sellPrice: '₹ 449', sales: '62 orders, 14 repeat buyers',
  useOfMoney: 'The next 300 kg batch and lab tests.', licences: 'FSSAI registration', links: '', consent: true,
};

test('backed: a complete application is cleaned and kept', () => {
  const a = checkBackedApplication({ ...good, product: '  Raw   honey\u0007 jars ' });
  assert.equal(a.product, 'Raw honey jars');
  assert.equal(a.costPrice, 180);
  assert.equal(a.sellPrice, 449);
  assert.equal(a.stage, 'buyers');
});

test('backed: consent, required fields, stage and prices are checked in plain words', () => {
  assert.throws(() => checkBackedApplication({ ...good, consent: false }), /Tick the box/);
  assert.throws(() => checkBackedApplication({ ...good, consent: 'yes' }), /Tick the box/);
  assert.throws(() => checkBackedApplication({ ...good, brandName: '  ' }), /Brand name is needed/);
  assert.throws(() => checkBackedApplication({ ...good, useOfMoney: '' }), /What the money is for is needed/);
  assert.throws(() => checkBackedApplication({ ...good, stage: 'unicorn' }), /Pick where your brand is today/);
  assert.throws(() => checkBackedApplication({ ...good, costPrice: 'lots' }), /Cost per unit should be a number/);
  assert.throws(() => checkBackedApplication(null), /Fill in the application/);
  const blank = checkBackedApplication({ ...good, costPrice: '', sellPrice: null, sales: undefined });
  assert.equal(blank.costPrice, null);
  assert.equal(blank.sellPrice, null);
  assert.equal(blank.sales, '');
  assert.equal(checkBackedApplication({ ...good, product: 'x'.repeat(900) }).product.length, 400);
});

test('backed: saved to the founder\'s own business with the progress they marked, newest one counts', async () => {
  const store = new MemoryStore();
  await recordBrandMilestone(store, 'org-a', 'first-sale', 'asha@example.com');
  await recordBrandMilestone(store, 'org-a', 'repeat-orders', 'asha@example.com');
  const first = await saveBackedApplication(store, 'org-a', good, 'asha@example.com');
  assert.deepEqual(first.snapshot.milestones, ['first-sale', 'repeat-orders']);
  assert.equal((await loadBackedApplication(store, 'org-a'))?.brandName, 'Satara Gold Honey');
  assert.equal(await loadBackedApplication(store, 'org-b'), null);
  await new Promise((r) => setTimeout(r, 5));
  await saveBackedApplication(store, 'org-a', { ...good, brandName: 'Satara Honey Co' }, 'asha@example.com');
  assert.equal((await loadBackedApplication(store, 'org-a'))?.brandName, 'Satara Honey Co');
  const events = await store.listAuditByActions('org-a', [BACKED_ACTION]);
  assert.equal(events.length, 2);
  assert.equal(events[0].detail.consent, true);
});

test('backed: admins see each business\'s latest application, newest first; nothing else is created', async () => {
  const store = new MemoryStore();
  await saveBackedApplication(store, 'org-a', good, 'a@example.com');
  await new Promise((r) => setTimeout(r, 5));
  await saveBackedApplication(store, 'org-b', { ...good, brandName: 'Kolhapur Jaggery', stage: 'product' }, 'b@example.com');
  const list = await backedApplications(store, ['org-a', 'org-b', 'org-c']);
  assert.deepEqual(list.map((a) => [a.orgId, a.brandName]), [['org-b', 'Kolhapur Jaggery'], ['org-a', 'Satara Gold Honey']]);
  assert.equal((await store.listAuditByActions('org-a', ['brands.milestone'])).length, 0);
});

test('backed page: kept out of search, discloses ownership, promises no returns and names no amounts', () => {
  const html = fs.readFileSync('content/brands/backed/index.html', 'utf8');
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /owns SIXXAB AI and invests his own money/);
  assert.match(html, /not a promise of investment, quality or returns/);
  assert.match(html, /does not offer anyone a chance to invest/);
  assert.doesNotMatch(html, /₹\s?\d|\$\s?\d|lakh|crore|guaranteed|returns? of \d/i);
  assert.doesNotMatch(html, /<script>(?!<\/script>)/, 'no inline scripts (the site CSP allows only files)');
  for (const net of ['wa', 'fb', 'li', 'x', 'tg', 'copy']) assert.match(html, new RegExp(`data-net="${net}"`));
  const js = fs.readFileSync('content/brands/backed/backed.js', 'utf8');
  assert.match(js, /https:\/\/brands\.sixxab\.ai\/brands\/backed/);
  for (const host of ['wa.me', 'facebook.com/sharer', 'x.com/intent/tweet', 'linkedin.com/sharing', 't.me/share']) assert.ok(js.includes(host), host);
});
