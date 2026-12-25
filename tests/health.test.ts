import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AGENTS, COUNTRIES, GATES, GOALS, STREAMS, TEAMS, checkAd, commission, gateOpen, monthly, workQueue, writePosts } from '../core/health.js';

const facts = { goal: 'open', name: 'Asha Clinic', city: 'Sangli', services: 'X-ray, plaster', hours: '9 am to 7 pm', address: 'Main Road', phone: '555 0142', doctor: 'Dr. A', qual: 'MS', reg: '9', topic: 'Bones', note: 'Walk daily.', fee: '₹400' };

test('nobody can be paid for a patient in any country we have checked', () => {
  for (const c of COUNTRIES) assert.notEqual(c.can.referral, 'yes', c.n);
  for (const id of ['in', 'us', 'ca', 'gb']) assert.equal(COUNTRIES.find((c) => c.id === id)?.can.referral, 'no');
  for (const c of COUNTRIES) for (const [s] of STREAMS) assert.ok(['yes', 'ask', 'no'].includes(c.can[s]));
});

test('the advert checker stops claims, offers, patient stories, unlabelled AI text and a doctor with no registration number', () => {
  for (const x of ['Best doctor in Pune', '50% off', 'Guaranteed results', 'Read our patient stories', 'before and after photos', 'Dr. Patil is here', 'Earn commission today']) assert.ok(checkAd(x, { c: 'in' }).length, x);
  assert.ok(checkAd('We are open', { c: 'in', ai: true }).length);
  assert.ok(checkAd('We are open', { c: 'ae' }).length, 'the UAE needs a licence first');
  assert.deepEqual(checkAd('Dr. Patil, MS, Reg. 9. Open 9 am to 7 pm', { c: 'in', reg: '9' }), []);
});

test('posts built from facts pass the checker in every language', () => {
  for (const lang of ['en', 'mr', 'hi']) for (const goal of Object.keys(GOALS)) for (const t of Object.values(writePosts({ ...facts, goal }, lang))) assert.deepEqual(checkAd(t, { c: 'in', reg: '9' }), [], t);
});

test('a country opens only when every launch check is done, and commission never passes 10%', () => {
  const all = Object.fromEntries(GATES.map(([k]) => [k, true]));
  assert.equal(gateOpen(all), true);
  for (const [k] of GATES) assert.equal(gateOpen({ ...all, [k]: false }), false, k);
  assert.equal(gateOpen(undefined), false);
  assert.equal(commission(100_000, 50), 10_000);
  assert.equal(commission(100_000, -5), 0);
  assert.equal(monthly({ clinics: 100, deskPrice: 2999, promoShare: 20, promoPrice: 7999, spend: 300000, capture: 10, pct: 7, trips: 5, tripFee: 15000, partnerPct: 20 }).net, 652904);
});

test('the work queue puts a waiting person first and names real agents', () => {
  const q = workQueue({ enquiries: [{ id: 'e', need: 'Eye', city: 'Sangli', hours: 3, stage: 'new' }], rfqs: [], posts: [{ id: 'p', title: 'Offer', text: '20% off', status: 'waiting' }], leads: [{ id: 'l', name: 'X', stage: 'found' }], gates: {} });
  assert.equal(q[0].agent, 'front');
  for (const j of q) assert.ok(AGENTS.some((a) => a.id === j.agent));
  for (const a of AGENTS) assert.ok(TEAMS[a.team] && a.never);
});

test('Health stays closed: only a closed page and an empty sign-in page are published, and sample records can never go public', async () => {
  const { healthMode } = await import('../scripts/' + 'build-health.mjs');
  assert.equal(healthMode({ public: false }), 'closed');
  assert.throws(() => healthMode({ public: true, liveRecords: false }), /sample records/);
  if (!JSON.parse(fs.readFileSync('content/health/site.json', 'utf8')).public) assert.deepEqual(fs.readdirSync('dist/health', { recursive: true }).map(String).sort(), ['desk', 'desk/app.js', 'desk/index.html', 'index.html']);
});

test('listings hold a name, a place and no phone numbers', () => {
  for (const f of ['in', 'us', 'ca', 'af']) {
    const a = JSON.parse(fs.readFileSync(`content/health/${f}.json`, 'utf8'));
    assert.ok(a.length > 4000, f);
    for (const x of a) { assert.ok(x[0] && x[2]); assert.doesNotMatch(JSON.stringify(x), /(?<![0-9])(?:\+?91[- ]?)?[6-9][0-9]{9}(?![0-9])/); }
  }
});
