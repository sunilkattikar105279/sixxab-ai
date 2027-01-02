// What SIXXAB Energy, Labs, Freight, Skills, Kitchens and Junction share: words, catalogue, launch gates, sign-in and the built pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENTS as ALL_AGENTS, runnableAgents } from '../core/agents.js';
import { portalFor } from '../core/helpdesk.js';
import { SECTOR_SHOPS } from '../core/sector-catalog.js';
import { CHECKS, SectorMemoryStore, takeEnquiry } from '../core/sector-kit.js';
import { SECTORS } from '../core/sectors.js';
import { MemoryStore } from '../core/store.js';
import { readFields, showResult, type Calc, type Rule, type SupplyAgent } from '../core/supply-kit.js';
import { postShop, shopState, type ShopDeps } from '../server/routes/shop.js';
import { earlyAccessFor } from '../src/lib/auth.js';
// @ts-expect-error plain JS build helper
import { SUPPLY, buildSupply, supplyMode } from '../scripts/build-supply.mjs';

type L = Record<string, any>;
const LANGS = ['en', 'hi', 'mr'], json = (f: string): L => JSON.parse(fs.readFileSync(f, 'utf8'));
const rulesOf = (id: string) => import(`../core/${id}.js`) as Promise<{ CALC: Calc; RULES: Rule[]; AGENTS: SupplyAgent[]; checkAd: (t: string) => [string, string][] }>;
const shape = (v: unknown): unknown => (Array.isArray(v) ? v.map(shape) : typeof v === 'string' ? Boolean(v.trim()) : Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, shape(x)])));
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap(texts) : typeof v === 'string' ? [v] : Object.values(v as object).flatMap(texts));

test('the six are registered as sector platforms with a catalogue, help facts and early access', () => {
  for (const id of SUPPLY as string[]) {
    const s = SECTORS.find((x) => x.id === id)!; assert.ok(s, id); assert.equal(s.stage, 'demo'); assert.equal(s.path, `/${id}`);
    assert.equal(SECTOR_SHOPS[id].items.length, 6); assert.equal(earlyAccessFor(`?from=${id}`)?.name, s.name); assert.equal(portalFor('sixxab.ai', `/${id}/shop`).id, id, `${id} has help facts`);
  }
});
test('the Labs help chat follows the health rules, so symptoms and results are not passed on', () => { assert.equal(portalFor('sixxab.ai', '/labs').health, true); });
test('the words are complete in three languages, name every sum, and pass their own advert check', async () => {
  const common = json('content/supply/common.json');
  for (const l of LANGS) assert.deepEqual(shape(common[l]), shape(common.en), l);
  for (const id of SUPPLY as string[]) {
    const w = json(`content/${id}/landing.json`), { CALC, checkAd } = await rulesOf(id);
    for (const l of LANGS) {
      assert.deepEqual(shape(w[l]), shape(w.en), `${id} ${l}`);
      assert.deepEqual(Object.keys(w[l].in), CALC.fields.map((f) => f.id)); assert.deepEqual(Object.keys(w[l].out), CALC.run(readFields(CALC, {})).map((r) => r.id));
      for (const k of ['title', 'h', 'lead', 'why', 'find', 'plans', 'end']) for (const t of texts(w[l][k])) assert.deepEqual(checkAd(t), [], `${id} ${l}: ${t}`);
    }
    for (const i of SECTOR_SHOPS[id].items) for (const t of [...i.name, ...i.about]) assert.deepEqual(checkAd(t), [], `${id} ${i.id}: ${t}`);
  }
});
test('odd entries in a calculator fall back or stay inside the limits', async () => {
  for (const id of SUPPLY as string[]) {
    const { CALC } = await rulesOf(id), f = CALC.fields[0];
    assert.equal(readFields(CALC, { [f.id]: '' })[f.id], f.value); assert.equal(readFields(CALC, { [f.id]: 'abc' })[f.id], f.value);
    assert.equal(readFields(CALC, { [f.id]: -1e12 })[f.id], f.min); assert.equal(readFields(CALC, { [f.id]: 1e15 })[f.id], f.max);
    for (const edge of ['min', 'max'] as const) for (const r of CALC.run(Object.fromEntries(CALC.fields.map((x) => [x.id, x[edge]])))) assert.ok(r.value === null || Number.isFinite(r.value), `${id} ${r.id} at ${edge}`);
  }
});
test('answers read as money, time or “not at these numbers”', () => {
  const w = { none: 'No', years: 'years', months: 'months' };
  assert.deepEqual([showResult({ id: 'a', kind: 'inr', value: 180_000 }, w), showResult({ id: 'a', kind: 'inr', value: -1_234.5 }, w), showResult({ id: 'a', kind: 'inr', value: 4.706 }, w), showResult({ id: 'a', kind: 'years', value: 4.63 }, w), showResult({ id: 'a', kind: 'months', value: 8.1 }, w), showResult({ id: 'a', kind: 'months', value: null }, w)],
    ['₹1,80,000', '−₹1,235', '₹4.71', '4.6 years', '9 months', 'No']);
});
test('each rules pack names what is open and what is never done, and the agents only draft', async () => {
  const planner = new Set(runnableAgents().map((a) => a.id));
  for (const id of SUPPLY as string[]) {
    const { RULES, AGENTS, checkAd } = await rulesOf(id);
    for (const level of ['ok', 'licence', 'lawyer', 'never']) assert.ok(RULES.some((r) => r.level === level), `${id} ${level}`);
    assert.ok(RULES.every((r) => r.what && r.why && (!r.src || r.src.startsWith('https://'))));
    assert.ok(checkAd('The best in Pune, guaranteed. Hurry!').length >= 3, id); assert.ok(checkAd('सर्वोत्तम सेवा, हमखास').length >= 2, id);
    for (const a of AGENTS) { const card = ALL_AGENTS.find((x) => x.id === `${id}-${a.id}`)!; assert.ok(card, a.id); assert.deepEqual(card.tools, ['recall', 'remember', 'write_note']); assert.ok(!planner.has(card.id)); }
  }
});
test('orders and enquiries stay shut until all six launch checks are done and the owner opens orders', async () => {
  const person = { name: 'Asha Patil', phone: '+919800000001', lang: 'en', consent: true }, asha = { userId: 'asha-1', label: 'asha@example.com', admin: false }, owner = { userId: 'o', label: 'owner@example.com', admin: true };
  for (const id of SUPPLY as string[]) {
    const store = new MemoryStore(), kit = new SectorMemoryStore(), shop = SECTOR_SHOPS[id], d = (who: ShopDeps['who']): ShopDeps => ({ store, kit, home: 'h', who, sector: id, env: {}, origin: 'https://sixxab.ai' });
    const order = { action: 'order', role: shop.roles[0].id, lines: [{ id: shop.items[0].id, qty: 2 }], ...person };
    await assert.rejects(postShop(d(asha), order), (e: L) => e.status === 409);
    await assert.rejects(takeEnquiry(kit, { store, home: 'h' }, { sector: id, region: 'in', role: shop.roles[0].id, need: 'Two quotes please', ...person }), (e: L) => e.status === 409);
    await postShop(d(owner), { action: 'open', open: true });
    await assert.rejects(postShop(d(asha), order), (e: L) => e.status === 409, `${id}: one switch is not enough`);
    await kit.setRegion(id, 'in', { checks: Object.fromEntries(CHECKS.map((c) => [c, true])) as never, open: true }, 'owner');
    const { state } = await postShop(d(asha), order) as L; assert.equal(state.orders.length, 1);
    assert.equal((await shopState(d(null)) as L).orders?.length ?? 0, 0, 'signed out sees no orders');
    const lead = (await store.listAudit('h')).find((e) => JSON.stringify(e.detail).includes(`SIXXAB ${id[0].toUpperCase()}${id.slice(1)}:`)); assert.ok(lead, `${id} lead lands in its own line`);
  }
});
test('the migration adds exactly the six, closed', () => {
  const sql = fs.readFileSync('supabase/migrations/0010_sixxab_supply_regions.sql', 'utf8');
  assert.deepEqual([...sql.matchAll(/\('(\w+)', 'in'\)/g)].map((m) => m[1]), SUPPLY); assert.doesNotMatch(sql, /true|open\b.*=/);
});
test('the pages are built in three languages, out of search, with one sign-in and the same sums as core/', async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'supply-')); await buildSupply(dist);
  for (const id of SUPPLY as string[]) {
    const { CALC } = await rulesOf(id), words = { ...json('content/supply/common.json').en, ...json(`content/${id}/landing.json`).en };
    for (const f of ['index', 'hi', 'mr', 'shop/index', 'shop/hi', 'shop/mr', 'desk']) {
      const html = fs.readFileSync(path.join(dist, id, `${f}.html`), 'utf8');
      assert.match(html, /name="robots" content="noindex"/, `${id} ${f}`); assert.doesNotMatch(html, /undefined|\{n\}|\[object/, `${id} ${f}`); assert.doesNotMatch(html, /<script(?! type="module" src=)/);
      if (f !== 'desk') assert.match(html, new RegExp(`href="/login\\?from=${id}"`));
    }
    const html = fs.readFileSync(path.join(dist, id, 'index.html'), 'utf8');
    assert.match(html, new RegExp(`SIXXAB ${id} is opening soon`, 'i')); assert.equal(html.match(/<figcaption>/g)?.length, 3);
    for (const r of CALC.run(readFields(CALC, {}))) assert.ok(html.includes(`data-out="${r.id}">${showResult(r, { none: words.calcnone, years: words.years, months: words.months })}<`), `${id} ${r.id}`);
  }
  assert.throws(() => supplyMode({ public: true, liveRecords: false }), /cannot go public/); assert.equal(supplyMode({ public: true, liveRecords: true }), 'open');
});
