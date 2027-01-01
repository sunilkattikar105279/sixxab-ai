// SIXXAB Local: the sums on its pages, the portal's rules, the route with its launch gates, and the built pages in every language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AREAS, BUSINESSES, business, calculate, checkAd } from '../core/local.js';
import { LocalError, actLocal, checkRequest, loadLocal, saveRequest, viewLocal, type LocalWho } from '../core/local-desk.js';
import { MemoryStore } from '../core/store.js';
// @ts-expect-error plain JS build helper
import { FULL, LANGS, buildLocal, problems, words } from '../scripts/build-local.mjs';

const HOME = 'home', owner: LocalWho = { userId: 'o', label: 'owner', admin: true }, asha: LocalWho = { userId: 'asha-0001', label: 'asha@example.com', admin: false }, ravi: LocalWho = { userId: 'ravi-0001', label: 'ravi@example.com', admin: false };
const job = { action: 'job', biz: 'water', area: 'Wakad', size: 240, slot: 'Morning' };
const ask = async (s: MemoryStore, who: LocalWho, b: Record<string, unknown>) => saveRequest(s, HOME, who, b.action as 'job' | 'partner', checkRequest(await loadLocal(s, HOME), who, b), 'contact-1');
const refuses = (p: Promise<unknown>, re: RegExp, status?: number) => assert.rejects(p, (e: LocalError) => { assert.ok(e instanceof LocalError); assert.match(e.message, re); if (status) assert.equal(e.status, status); return true; });

test('each calculator gives the sum we checked by hand', () => {
  const sum = (id: string, v: Record<string, unknown> = {}) => calculate(business(id)!, v);
  assert.equal(sum('press', { pieces: 40 }), 600); assert.equal(sum('press', { pieces: 35 }), 630);
  assert.equal(sum('water', { tankers: 6, rate: 1300 }), 234_000);
  assert.equal(sum('homsaya'), 5_799, '2 hours, 26 days, ₹100, and our ₹599'); assert.equal(sum('homsaya', { hours: 1, days: 26, pay: 10 }), 2_419, 'pay never drops below ₹70 an hour');
  assert.equal(sum('homewatch', { rent: 30_000 }), 18_000); assert.equal(sum('homewatch', { rent: 9_000 }), 0, 'never a negative saving');
  assert.equal(sum('career', { hours: 7 }), 7); assert.equal(sum('frontdesk', { missed: 5, booked: 20, bill: 800 }), 20_800);
  assert.equal(sum('office', { flats: 200 }), 50); assert.equal(sum('factory', { quotes: 40, minutes: 45 }), 30);
  assert.equal(sum('energy', { kw: 50, homes: 200 }), 900_000); assert.equal(sum('energy', { kw: 1000, homes: 5000 }), 9_000_000, 'capped at 500 kW'); assert.equal(sum('energy', { kw: 50, homes: 10 }), 540_000, 'capped at 3 kW a home');
  assert.equal(sum('maker', { weeks: 4 }), 2_500); assert.equal(sum('care'), null);
});
test('the waste check follows the three limits, and any one is enough', () => {
  const waste = (area: number, water: number, kg: number) => calculate(business('waste')!, { area, water, waste: kg });
  assert.equal(waste(19_999, 39_999, 99), 0); assert.equal(waste(20_000, 0, 0), 1); assert.equal(waste(500, 40_000, 0), 1); assert.equal(waste(500, 0, 100), 1);
});
test('typed rubbish falls back to the example and out-of-range numbers are held to the range', () => {
  assert.equal(calculate(business('water')!, { tankers: '', rate: 'abc' }), 6 * 1300 * 30); assert.equal(calculate(business('office')!, { flats: -5 }), 1000);
});
test('our own adverts cannot promise jobs, savings or approval', () => {
  for (const x of ['Guaranteed placement in 60 days', 'The best ironing in Wakad', 'PCMC approved partner', 'Cures back pain']) assert.ok(checkAd(x).length, x);
  assert.deepEqual(checkAd('Pickup at your gate. ₹15 a piece on a monthly plan.'), []);
});

test('nothing can be asked for until a service is open, and care can never open here', async () => {
  const s = new MemoryStore();
  await refuses(ask(s, asha, job), /not open yet/, 409);
  await refuses(actLocal(s, HOME, asha, { action: 'open', biz: 'water', open: true }), /cannot do that/, 403);
  await refuses(actLocal(s, HOME, owner, { action: 'open', biz: 'care', open: true }), /licensed partner/, 409);
  await actLocal(s, HOME, owner, { action: 'open', biz: 'water', open: true }); await ask(s, asha, job);
  await actLocal(s, HOME, owner, { action: 'open', biz: 'water', open: false }); await refuses(ask(s, asha, job), /not open yet/);
  await refuses(actLocal(s, HOME, owner, { action: 'constructor' }), /cannot do that/, 403);
});
test('home help stays locked, for customers and partners, until the code is changed on legal advice', async () => {
  const s = new MemoryStore();
  await refuses(actLocal(s, HOME, owner, { action: 'open', biz: 'homsaya', open: true }), /placement agency registration/, 409);
  await refuses(ask(s, asha, { ...job, biz: 'homsaya', size: 2 }), /placement agency registration/, 409);
  await refuses(ask(s, ravi, { action: 'partner', biz: 'homsaya', area: 'Wakad', people: 4 }), /placement agency registration/, 409);
});
test('Homsaya says the same in each full language and makes no promise we cannot keep', () => {
  const brand = JSON.parse(fs.readFileSync('content/local/homsaya.json', 'utf8')); assert.deepEqual(Object.keys(brand), FULL);
  for (const l of FULL) {
    const t = brand[l]; assert.deepEqual([t.kinds[1].length, t.home[1].length, t.helper[1].length, t.ask[1].length], [4, 4, 4, 4], l);
    assert.match(t.helper[1][1], /₹70/); assert.deepEqual(checkAd(JSON.stringify(t)), []);
  }
});
test('maker lab takes requests from parents only', async () => {
  const s = new MemoryStore(); await actLocal(s, HOME, owner, { action: 'open', biz: 'maker', open: true });
  await refuses(ask(s, asha, { ...job, biz: 'maker', size: 1 }), /parent or guardian/); await ask(s, asha, { ...job, biz: 'maker', size: 1, parent: true });
});
test('a job moves one step at a time, needs a quote and an approved partner, and only that partner finishes it', async () => {
  const s = new MemoryStore(), act = (who: LocalWho, b: Record<string, unknown>) => actLocal(s, HOME, who, b), state = () => loadLocal(s, HOME);
  await act(owner, { action: 'open', biz: 'water', open: true }); await ask(s, asha, job); await ask(s, ravi, { action: 'partner', biz: 'water', area: 'Wakad', people: 4 });
  await refuses(ask(s, ravi, { action: 'partner', biz: 'water', area: 'Wakad', people: 4 }), /already offered/);
  const id = (await state()).jobs[0].id, partnerId = (await state()).partners[0].id;
  await refuses(act(owner, { action: 'stage', id, stage: 'active' }), /next step is: visit/); await act(owner, { action: 'stage', id, stage: 'visit' });
  await refuses(act(owner, { action: 'stage', id, stage: 'quoted' }), /quoted amount/); await act(owner, { action: 'stage', id, stage: 'quoted', quote: 6000 });
  await refuses(act(owner, { action: 'stage', id, stage: 'active' }), /approved partner to do the work/); await refuses(act(owner, { action: 'assign', id, partnerId }), /approved partner/);
  await act(owner, { action: 'partner_review', id: partnerId, status: 'approved' }); await act(owner, { action: 'assign', id, partnerId });
  await refuses(act(ravi, { action: 'finish', id }), /running job/); await act(owner, { action: 'stage', id, stage: 'active' });
  await refuses(act(asha, { action: 'finish', id }), /not found/, 404); await refuses(act(ravi, { action: 'stop', id }), /not found/, 404);
  await act(ravi, { action: 'finish', id }); assert.equal((await state()).jobs[0].stage, 'done'); await refuses(act(asha, { action: 'stop', id }), /already closed/);
});
test('a stopped job cannot be brought back by a late change, and a declined partner cannot start work', async () => {
  const s = new MemoryStore(), act = (b: Record<string, unknown>) => actLocal(s, HOME, owner, b); await act({ action: 'open', biz: 'water', open: true }); await ask(s, asha, job); await ask(s, ravi, { action: 'partner', biz: 'water', area: 'Wakad', people: 4 });
  const { jobs: [j], partners: [p] } = await loadLocal(s, HOME); await act({ action: 'partner_review', id: p.id, status: 'approved' }); await act({ action: 'assign', id: j.id, partnerId: p.id }); await act({ action: 'stage', id: j.id, stage: 'visit' }); await act({ action: 'stage', id: j.id, stage: 'quoted', quote: 100 });
  await act({ action: 'partner_review', id: p.id, status: 'declined' }); await refuses(act({ action: 'stage', id: j.id, stage: 'active' }), /approved partner/);
  await actLocal(s, HOME, asha, { action: 'stop', id: j.id }); await s.audit({ id: 'late', orgId: HOME, at: new Date().toISOString(), actor: 'owner', action: 'local.stage', taskId: null, detail: { id: j.id, stage: 'active' } });
  assert.equal((await loadLocal(s, HOME)).jobs[0].stage, 'stopped');
});
test('people see only their own records and the log holds no contact details', async () => {
  const s = new MemoryStore(); await actLocal(s, HOME, owner, { action: 'open', biz: 'water', open: true }); await ask(s, asha, { ...job, name: 'Asha Patil', phone: '+919800000000' });
  const state = await loadLocal(s, HOME), mine = viewLocal(state, asha);
  assert.equal(mine.jobs.length, 1); assert.equal(mine.board, null); assert.ok(!('ref' in mine.jobs[0])); assert.equal(viewLocal(state, ravi).jobs.length, 0); assert.equal(viewLocal(state, null).jobs.length, 0); assert.equal(viewLocal(state, owner).board!.jobs.length, 1);
  assert.doesNotMatch(JSON.stringify(await s.listAuditByActions(HOME, ['local.job'])), /Patil|98000|example\.com/);
});
test('one person cannot flood the desk', async () => {
  const s = new MemoryStore(); await actLocal(s, HOME, owner, { action: 'open', biz: 'water', open: true });
  for (let i = 0; i < 10; i++) await ask(s, asha, job); await refuses(ask(s, asha, job), /tomorrow/, 429);
  for (const bad of [{ size: 0 }, { size: '' }, { size: 2.5 }, { area: 'Mars' }, { slot: 'Now' }, { biz: 'nope' }]) await refuses(ask(s, ravi, { ...job, ...bad }), /./, 400);
});

test('every language has the same words, and full pages match their calculators', () => {
  const en = words('en');
  for (const l of LANGS) {
    const w = words(l);
    assert.deepEqual(Object.keys(w.biz), BUSINESSES.map((b) => b.id), l);
    for (const k of ['hubh', 'hubs', 'how', 's1', 's2', 's3', 'form', 'name', 'phone', 'area', 'send', 'soon', 'thanks', 'all', 'draft']) assert.ok(w.ui[k], `${l} ${k}`);
    for (const b of BUSINESSES) {
      const t = w.biz[b.id]; assert.ok(t.h && t.s, `${l} ${b.id}`);
      const prices = (x: string) => (x.match(/₹[\d,]+/g) ?? []).join(); assert.equal(prices(t.h + t.s), prices(en.biz[b.id].h + en.biz[b.id].s), `${l} ${b.id} shows the same price as English`);
      if (!FULL.includes(l)) continue;
      assert.equal(t.o.length, 3); assert.equal(t.c?.length ?? 0, b.calculator ? b.calculator.fields.length + 2 : 0, `${l} ${b.id} calculator labels`);
    }
    assert.deepEqual(Object.keys(w.ui), Object.keys(FULL.includes(l) ? en.ui : w.ui));
  }
});
test('the build writes 195 pages out of search, with no inline script and no other site\'s claims', async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'local-')); assert.equal(await buildLocal(dist), 195);
  for (const l of LANGS) for (const id of ['', ...BUSINESSES.map((b) => b.id)]) {
    const html = fs.readFileSync(path.join(dist, 'local', id, l === 'en' ? '' : l, 'index.html'), 'utf8');
    assert.match(html, /name="robots" content="noindex"/); assert.match(html, new RegExp(`<html lang="${l}"`)); assert.doesNotMatch(html, /<script(?![^>]*src=)/); assert.doesNotMatch(html, /undefined|\bNaN\b/, `${l} ${id}`);
    if (id === 'care' || id === 'homsaya') assert.doesNotMatch(html, /<form/, `${id} collects nothing`);
    for (const [, href] of html.matchAll(/href="(\/local[^"#]*)"/g)) { const f = path.join(dist, href.split("?")[0]); assert.ok([f, `${f}.html`, path.join(f, 'index.html')].some((x) => fs.existsSync(x) && fs.statSync(x).isFile()), `${href} exists`); }
  }
  for (const l of FULL) {
    const html = fs.readFileSync(path.join(dist, 'local', 'problems', l === 'en' ? '' : l, 'index.html'), 'utf8');
    assert.match(html, /name="robots" content="noindex"/); assert.doesNotMatch(html, /<form|undefined/, 'the problems page collects nothing');
    assert.equal(html.match(/<article/g)?.length, 8); assert.equal(html.match(/class="src" href="https:/g)?.length, 8, 'every problem names its source');
    assert.equal(html.match(/hreflang=/g)?.length, FULL.length, 'only languages that have the page');
    for (const [, href] of html.matchAll(/href="(\/local\/[^"#.]*)"/g)) assert.ok(['', '.html', '/index.html'].some((x) => fs.existsSync(path.join(dist, href + x))), `${href} exists`);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(dist, 'local', 'desk.js'), 'utf8'), /sample-customer/, 'sample people stay out of the live portal');
  assert.ok(AREAS.length > 10); fs.rmSync(dist, { recursive: true });
});
test('each Pune problem says the same in every full language and keeps the advert rules', () => {
  const ids = Object.keys(problems.sources);
  for (const l of FULL) {
    const t = problems.text[l]; assert.deepEqual(Object.keys(t.items), ids, l); assert.deepEqual(Object.keys(t), Object.keys(problems.text.en));
    for (const id of ids) { const words = t.items[id].join(' '); assert.equal(t.items[id].length, 4); assert.deepEqual(checkAd(words), []); assert.deepEqual((words.match(/[\d,.]*\d/g) ?? []).sort(), (problems.text.en.items[id].join(' ').match(/[\d,.]*\d/g) ?? []).sort(), `${l} ${id} has the same figures`); }
  }
  assert.deepEqual(Object.keys(problems.photos).sort(), [...ids].sort(), 'every problem has a photo');
  for (const [url, , alt] of Object.values(problems.photos) as [string, string, string[]][]) { assert.match(url, /^https:\/\/images\.unsplash\.com\/photo-[\w-]+$/); assert.equal(alt.filter(Boolean).length, 3); }
  for (const l of FULL) { const { ai } = problems.text[l]; assert.deepEqual(Object.keys(ai.items).sort(), [...ids].sort(), l); for (const w of Object.values(ai.items) as string[]) assert.deepEqual(checkAd(w), []); assert.ok(ai.note, 'says the photos are stock pictures and nothing is open'); }
  for (const id of Object.values(problems.services)) if (id) assert.ok(BUSINESSES.some((b) => b.id === id && !b.closed), `${id} is a service`);
});
test('the region migration adds one closed region and turns the guard back on', () => {
  const sql = fs.readFileSync('supabase/migrations/0009_sixxab_local_region.sql', 'utf8');
  assert.match(sql, /disable trigger[\s\S]*values \('local', 'in'\)[\s\S]*enable trigger[\s\S]*commit;/); assert.doesNotMatch(sql, /\btrue\b/);
});
