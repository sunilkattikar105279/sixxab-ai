import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { AGENTS, DEALS, checkAd, costPlan, deskWork, successFee } from '../core/campus.js';

test('a success fee is on only for the routes that were read and allowed', () => {
  const on = ['US', 'AU', 'GB', 'IN', 'FR', ''].flatMap((c) => Object.keys(DEALS).filter((d) => successFee(c, d).ok === 'yes').map((d) => `${c}:${d}`));
  assert.deepEqual(on, ['US:intl', 'AU:intl', 'GB:intl']);
  assert.equal(successFee('AU', 'transfer').ok, 'no');
  assert.equal(successFee('US', 'home').ok, 'no');
  assert.equal(successFee('IN', 'online').ok, 'no');
  for (const c of ['US', 'GB', 'IN']) for (const d of ['school', 'coach']) assert.equal(successFee(c, d).ok, 'no');
});

test('adverts: promises, false urgency and unproved claims are caught, plain facts pass', () => {
  assert.ok(checkAd('100% guaranteed admission').length);
  assert.ok(checkAd('Hurry, only 5 seats left').length);
  assert.ok(checkAd('UGC approved course').length);
  assert.ok(checkAd('Coaching for class 7', { kind: 'Coaching or tutoring' }).length);
  assert.ok(checkAd('Come and see us', { minors: true }).length);
  assert.deepEqual(checkAd('Parents: open day on 12 March. See the full fee first.', { minors: true }), []);
});

test('the desk ranks a waiting reply first and never bills a blocked route', () => {
  const now = Date.now(), lead = (o: object) => ({ id: 'x', t: 'lead', at: now - 9e6, name: 'A', want: 'MBA', country: 'AU', deal: 'transfer', ...o });
  const jobs = deskWork([lead({ id: '1', stage: 'enrolled' }), lead({ id: '2', stage: 'new' }), { id: 'p', t: 'partner', at: now, name: 'P', stage: 'found' }], now);
  assert.equal(jobs[0]!.id, '2');
  assert.ok(!jobs.some((j) => j.agent === 'money'));
  assert.ok(deskWork([lead({ id: '3', stage: 'enrolled', deal: 'intl' })], now).some((j) => j.agent === 'money'));
  assert.ok(jobs.every((j) => AGENTS.some((a) => a.id === j.agent)));
});

test('cost plan: no interest, no loan and a scholarship above the cost', () => {
  const b = { fee: 100, living: 0, years: 2, rise: 0, award: 0, loan: 50, rate: 0, term: 10 };
  assert.equal(costPlan(b).total, 200);
  assert.equal(costPlan(b).monthly.toFixed(4), (100 / 120).toFixed(4));
  assert.equal(costPlan({ ...b, loan: 0 }).monthly, 0);
  assert.equal(costPlan({ ...b, award: 500 }).total, 0);
});

test('the directory files agree with their index', () => {
  const read = (f: string) => JSON.parse(fs.readFileSync(`content/campus/${f}`, 'utf8')), m = read('meta.json');
  assert.equal(read('universities.json').length, m.world);
  let n = 0;
  for (const s of m.states) { const j = read(`in/${s.f}.json`); assert.equal(j.colleges.length, s.k); assert.ok(j.colleges.every((c: number[]) => j.districts[c[2]!] !== undefined && j.universities[c[3]!] !== undefined)); n += s.k; }
  assert.equal(n, m.india);
});

test('the page stays out of search and says that its forms do not send', () => {
  const html = fs.readFileSync('content/campus/index.html', 'utf8');
  assert.match(html, /name="robots" content="noindex"/);
  assert.match(html, /Forms do not send anything yet/);
  assert.doesNotMatch(html, /<script(?![^>]*src=)/); // the site's security policy blocks inline scripts
});
