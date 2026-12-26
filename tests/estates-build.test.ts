import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BUILD_STAGES, buildCost, jobStatus, materials, shareDone } from '../core/estates-build.js';
import { CONSENT_BUILD, addNeed, loadEstates, publicView, reviewRecord, saveDeal, withdrawNeed } from '../core/estates.js';
import { addFirm, saveJob } from '../core/estates-ops.js';
import { deskWork } from '../core/estates-agents.js';
import { MemoryStore } from '../core/store.js';

const TODAY = '2026-12-25', json = (f: string) => JSON.parse(readFileSync(new URL(`../content/estates/${f}`, import.meta.url), 'utf8'));
const FIRM = { name: 'Asha Constructions', kind: 'contractor', cities: 'Pune', licence: 'GST-1', web: 'asha.in', phone: '9800000001' };
const JOB = { client: 'Meera', phone: '9800000002', place: 'Plot 12, Baner', what: 'A new house', value: 5_000_000, start: '2026-12-01', due: '2027-12-01' };

test('cost, stages and materials add up', () => {
  assert.equal(BUILD_STAGES.reduce((n, s) => n + s.share, 0), 100);
  assert.deepEqual([shareDone(0), shareDone(2), shareDone(6), shareDone(9)], [0, 49, 100, 100]);
  const c = buildCost([2000, 3000], 1000, 'standard');
  assert.deepEqual([c.low, c.high, Math.round(c.withExtras[0]), c.withExtras[1]], [2_000_000, 3_000_000, 2_300_000, 3_750_000]);
  assert.ok(buildCost([2000, 3000], 1000, 'luxury').low > c.low);
  assert.deepEqual(materials(1000), { cementBags: [400, 500], steelKg: [3500, 4500] });
});

test('every rate has a source and a city we list', () => {
  const r = json('build-rates.json'), cities = json('cities.json') as { n: string; t: number }[];
  for (const k of ['india', 'world']) {
    assert.match(r[k].url, /^https:/); assert.ok(r[k].src);
    for (const n of Object.keys(r[k].c)) assert.equal(cities.find((c) => c.n === n)?.t === 4, k === 'world', n);
  }
  for (const [lo, hi] of Object.values(r.india.c) as [number, number][]) assert.ok(lo > 0 && hi > lo);
});

test('a job shows money ahead of work, work ahead of money, and lateness', () => {
  const j = { value: 1000, paid: 400, stagesDone: 1, due: '2026-12-01', closed: false };
  assert.deepEqual(jobStatus(j, TODAY), { earned: 160, ahead: 240, owed: 0, late: true });
  assert.deepEqual(jobStatus({ ...j, paid: 100, stagesDone: 2, due: '2027-01-01' }, TODAY), { earned: 490, ahead: 0, owed: 390, late: false });
});

test('a building request carries its own consent and never becomes a property deal', async () => {
  const s = new MemoryStore(), n = await addNeed(s, 'h', { role: 'build', want: 'A new house in Dubai, 2,000 sq ft', name: 'Meera', phone: '+971 501234567', consent: true });
  assert.equal(n.consentText, CONSENT_BUILD);
  await assert.rejects(saveDeal(s, 'h', { needId: n.id, kind: 'project', refId: 'P1' }, 'a', TODAY), /construction job/);
  await saveJob(s, 'h', { ...JOB, needId: n.id }, 'a');
  await withdrawNeed(s, 'h', n.id);
  const [j] = (await loadEstates(s, 'h')).jobs;
  assert.deepEqual([j.client, j.phone, j.closed], ['Withdrawn', '', true]);
});

test('a firm is public only after approval, without its phone or licence', async () => {
  const s = new MemoryStore(), who = { userId: 'u', label: 'u@x.in' };
  await addFirm(s, 'h', who, FIRM);
  await assert.rejects(addFirm(s, 'h', who, FIRM), /already/);
  await assert.rejects(addFirm(s, 'h', who, { ...FIRM, name: 'Other Firm', kind: 'bank' }));
  let e = await loadEstates(s, 'h');
  assert.equal(e.firms[0].web, 'https://asha.in');
  assert.equal(publicView(e, TODAY).firms.length, 0);
  await reviewRecord(s, 'h', 'firm', e.firms[0].id, 'approved', 'a', TODAY);
  e = await loadEstates(s, 'h');
  assert.deepEqual(Object.keys(publicView(e, TODAY).firms[0]).sort(), ['cities', 'id', 'kind', 'name']);
  await addFirm(s, 'h', who, { ...FIRM, name: 'Bad Link Works', web: 'javascript:alert(1)' });
  assert.equal((await loadEstates(s, 'h')).firms[1].web, '');
});

test('no stage or payment before a signed contract, and the desk flags trouble', async () => {
  const s = new MemoryStore();
  await assert.rejects(saveJob(s, 'h', { ...JOB, paid: 100 }, 'a'), /signed contract/);
  await assert.rejects(saveJob(s, 'h', { ...JOB, due: '2026-01-01' }, 'a'), /after the start/);
  await saveJob(s, 'h', JOB, 'a');
  let e = await loadEstates(s, 'h');
  assert.ok(deskWork(e, [], Date.parse(TODAY)).some((w) => /no signed contract/.test(w.text)));
  await saveJob(s, 'h', { id: e.jobs[0].id, firm: 'Asha Constructions', contractRef: 'C-1' }, 'a');
  await saveJob(s, 'h', { id: e.jobs[0].id, stagesDone: 1, paid: 2_000_000 }, 'a');
  e = await loadEstates(s, 'h');
  assert.deepEqual([e.jobs.length, e.jobs[0].client, e.jobs[0].stagesDone], [1, 'Meera', 1]);
  const w = deskWork(e, [], Date.parse(TODAY)).find((x) => x.agent === 'estate-construction')!;
  assert.deepEqual([w.urgency, w.tab], ['now', 'works']); assert.match(w.text, /12,00,000 paid ahead/);
});

test('before launch, search engines may list only pages that name no project', () => {
  const site = json('site.json'); if (site.public) return;
  const at = (f: string) => readFileSync(new URL(`../dist/${f}`, import.meta.url), 'utf8'), names = (json('projects.json') as { r: string }[]).map((p) => p.r), titles = (json('projects.json') as { d: string }[]).map((p) => p.d);
  for (const f of site.open) { const h = at(`estates/${f}.html`); assert.doesNotMatch(h, /noindex/); assert.ok(!names.some((r) => h.includes(r)), f); if (f !== 'dream-home') { const body = h.split('<main')[1].split('</main')[0]; for (const p of titles) assert.ok(!body.includes(`>${p}<`), `${f}: ${p}`); assert.doesNotMatch(body, /NaN|undefined/); } }
  for (const f of ['index', 'pune', 'terms']) assert.match(at(`estates/${f}.html`), /noindex/);
  assert.equal((at('estates-sitemap.xml').match(/<loc>/g) ?? []).length, site.open.length);
  assert.match(at('robots.txt'), /estates-sitemap\.xml/);
});
