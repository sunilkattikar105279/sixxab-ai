import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENTS, HOUSE, MODELS, SRC, checkAd, deskWork, duties, feeCheck, landed, lateDays, match, reorder } from '../core/bazaar.js';
import { readSearch } from '../core/bazaar-search.js';
import type { Model, Partner, Rec } from '../core/bazaar.js';

// The landing page, the catalogue and the sign-in page for the pilot's desks. No listings, no sample app.
const CLOSED_FILES = ['desk', 'desk/app.js', 'desk/index.html', 'hi.html', 'index.html', 'mr.html', 'shop', 'shop.js', 'shop/hi.html', 'shop/index.html', 'shop/mr.html', 'site.css'].map((f) => path.normalize(f)).sort();
const partner = (o: Partial<Partner>): Partner => ({ t: 'partner', id: 'p', at: 0, name: 'P', kind: 'Wholesaler', sells: true, group: 'Food', city: 'Pune', state: 'Maharashtra', stage: 'partner', checked: false, fee: 0, ...o });

test('a company with foreign investment is stopped from selling its own stock to consumers, and only that case is stopped', () => {
  for (const model of Object.keys(MODELS) as Model[]) for (const foreign of [true, false]) for (const consumer of [true, false])
    assert.equal(duties(model, { foreign, consumer }).some((d) => d.level === 'stop'), model === 'stock' && foreign && consumer, `${model} ${foreign} ${consumer}`);
  assert.ok(duties('collect').some((d) => /GST at source/.test(d.what)));
  assert.ok(!duties('intro').some((d) => /GST at source/.test(d.what)));
});

test('the fee test turns down a fee the seller cannot carry', () => {
  const r = feeCheck({ order: 50_000, margin: 8, costs: 3, pct: 5 });
  assert.deepEqual([r.fee, r.left, r.ok], [2500, 0, 'no']);
  assert.equal(feeCheck({ order: 50_000, margin: 8, costs: 3, pct: 1 }).ok, 'yes');
  assert.equal(feeCheck({ order: 50_000, margin: 8, costs: 3, pct: 2 }).ok, 'check');
  assert.equal(feeCheck({ order: 50_000, margin: 0, costs: 0, pct: 1 }).ok, 'no');
  assert.equal(feeCheck({ order: 50_000, margin: 5, costs: 6, pct: 0 }).safe, 0);
});

test('landed cost counts freight, waste, tax that cannot be claimed and credit days', () => {
  const base = { price: 100, gst: 0, freight: 0, days: 0, waste: 0 };
  assert.equal(landed(base, { qty: 10 }), 100);
  assert.equal(landed({ ...base, freight: 50 }, { qty: 10 }), 105);
  assert.equal(landed({ ...base, waste: 50 }, { qty: 10 }), 200);
  assert.equal(landed({ ...base, gst: 5 }, { qty: 10 }), 100);
  assert.equal(landed({ ...base, gst: 5 }, { qty: 10, claim: false }), 105);
  assert.ok(landed({ ...base, days: 30 }, { qty: 10 }) < 100);
  assert.ok(Number.isFinite(landed({ ...base, waste: 100 }, { qty: 0 })));
});

test('reorder advice covers delivery, 14 days and 3 spare days in full packs, and stays quiet with enough stock', () => {
  assert.deepEqual(reorder({ stock: 18, daily: 6, lead: 2, pack: 10 }), { days: 3, now: true, qty: 100 });
  assert.equal(reorder({ stock: 420, daily: 35, lead: 2, pack: 120 }).qty, 0);
  assert.equal(reorder({ stock: 5, daily: 0, lead: 2 }).now, false);
  assert.equal(reorder({ stock: 1, daily: 5, lead: 0, pack: 0 }).qty, 84, 'a blank pack size counts as single units');
});

test('matching keeps to the category and prefers distance, then checked papers', () => {
  const need = { group: 'Food', city: 'Sangli', state: 'Maharashtra' };
  const got = match(need, [partner({ id: 'far', state: 'Punjab' }), partner({ id: 'near', city: 'sangli ' }), partner({ id: 'checked', checked: true }), partner({ id: 'other', group: 'Toys' }), partner({ id: 'no', stage: 'not now' }), partner({ id: 'shop', sells: false })]);
  assert.deepEqual(got.map((x) => x.p.id), ['checked', 'near', 'far']);
});

test('the advert checker stops risky claims and lets a plain dated offer through', () => {
  for (const x of ['100% pure atta', 'Lowest price in Pune', '80% off', 'Hurry, last chance', 'Boosts immunity', 'FSSAI approved', 'Guaranteed profit for dealers', 'Free gift', '100% off', 'First copy shoes']) assert.ok(checkAd(x).length, x);
  assert.deepEqual(checkAd('10% off on bills above ₹2,000. Until 31 January.'), []);
  assert.deepEqual(checkAd('Sugar free biscuits and gluten-free atta'), []);
});

test('the work queue finds the urgent jobs and names real agents', () => {
  const now = Date.parse('2026-12-25T06:00:00Z'), today = '2026-12-25';
  const recs: Rec[] = [
    { t: 'need', id: 'n', at: now, name: 'Shop', group: 'Toys', want: 'Tops', qty: 5, unit: 'pieces', city: 'Pune', state: 'Maharashtra', by: '2027-01-02', stage: 'new' },
    { t: 'stock', id: 's', at: now, name: 'Tea', unit: 'packs', stock: 1, daily: 1, lead: 2 },
    { t: 'due', id: 'd', at: now, name: 'C', amount: 1000, due: '2026-12-24', limit: 5000 },
    { t: 'camp', id: 'c', at: now, name: 'Offer', status: 'draft', budget: 1, spent: 0, leads: 0, cap: 1 },
    partner({ id: 'f', stage: 'found' }),
  ];
  const q = deskWork(recs, now, today);
  assert.deepEqual(q.map((j) => [j.agent, j.when]), [['scout', 0], ['stock', 0], ['credit', 1], ['comply', 1], ['verify', 2]]);
  assert.match(q.map((j) => j.text).join('|'), /Stock lasts 1 day\|C is 1 day late on ₹1,000/);
  for (const j of q) assert.ok(AGENTS.some((a) => a.id === j.agent));
  assert.equal(lateDays('2027-01-01', today), -7);
  assert.match(HOUSE, /You only draft/);
});

test('Bazaar stays closed: no app or listings are published, and sample records can never go public', async () => {
  const { bazaarMode, buildBazaar } = await import('../scripts/' + 'build-bazaar.mjs');
  assert.equal(bazaarMode({ public: false }), 'closed');
  assert.equal(bazaarMode({ public: 'false', liveRecords: 'false' }), 'closed');
  assert.throws(() => bazaarMode({ public: true, liveRecords: false }), /sample records/);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bazaar-'));
  if (await buildBazaar(tmp) === 'closed') assert.deepEqual(fs.readdirSync(path.join(tmp, 'bazaar'), { recursive: true }).sort(), CLOSED_FILES);
  fs.rmSync(tmp, { recursive: true });
  if (!JSON.parse(fs.readFileSync('content/bazaar/site.json', 'utf8')).public) assert.deepEqual(fs.readdirSync('dist/bazaar', { recursive: true }).sort(), CLOSED_FILES);
});

test('listings match their totals, point at real categories and hold no phone numbers', () => {
  const read = (f: string) => JSON.parse(fs.readFileSync(`content/bazaar/${f}.json`, 'utf8'));
  const meta = read('meta'), brands = read('brands'), markets = read('markets');
  assert.deepEqual([brands.length, markets.length], [meta.brands, meta.markets]);
  assert.equal(meta.groups.reduce((n: number, g: [string, number]) => n + g[1], 0), brands.length);
  for (const b of brands) assert.ok(b[0] && meta.kinds[b[1]] && b[2]);
  for (const m of markets) assert.ok(m[0] && m[2] && m[3].every((c: number) => meta.crops[c]));
  assert.doesNotMatch(JSON.stringify([brands, markets]), /(?<![0-9])(?:\+?91[- ]?)?[6-9][0-9]{9}(?![0-9])/);
  for (const u of Object.values(SRC)) assert.match(u, /^https:\/\//);
});

test('a follow-up is timed from the last stage change, and a request marked quoted without quotes still has a job', () => {
  const now = Date.parse('2026-12-25T06:00:00Z'), day = 864e5, p = partner({ stage: 'contacted', at: now - 9 * day });
  assert.equal(deskWork([p], now, '2026-12-25').length, 1);
  assert.equal(deskWork([{ ...p, since: now }], now, '2026-12-25').length, 0);
  assert.equal(deskWork([{ t: 'need', id: 'n', at: now, name: 'S', group: 'Toys', want: 'Tops', qty: 1, unit: 'kg', city: 'P', state: 'M', by: '2027-01-02', stage: 'quoted' }], now, '2026-12-25').length, 1);
});

test('plain searches become the right filters', () => {
  const places = { states: ['Maharashtra', 'Punjab'], countries: [['IN', 'India'], ['DE', 'Germany']] as [string, string][] };
  const s = (t: string) => { const { kind, g, c, s: state, crop, left } = readSearch(t, places); return [kind, g, c, state, crop, left.join(' ')]; };
  assert.deepEqual(s('Toor dal in Maharashtra'), ['market', '', '', 'Maharashtra', '0', '']);
  assert.deepEqual(s('Wheat in Punjab India'), ['market', '', '', 'Punjab', '10', '']);
  assert.deepEqual(s('Clothing brands in India'), ['brand', '1', 'IN', '', '', 'clothes']);
  assert.deepEqual(s('Germany'), ['all', '', 'DE', '', '', '']);
  for (const x of ['best price', 'corner', 'Burdwan']) assert.equal(s(x)[4], '', x);
  assert.equal(s('best price mobile phones')[0], 'brand');
  const started = Date.now();
  readSearch('shop'.repeat(20_000), places);
  assert.ok(Date.now() - started < 500, 'very long text must not freeze the page');
});
