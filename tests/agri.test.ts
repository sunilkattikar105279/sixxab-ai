import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AGENTS, GATES, GOALS, PACKS, STREAMS, TEAMS, checkAd, commission, gateOpen, match, monthly, packOf, roadKm, sellPlan, workQueue, writePosts, type District, type MarketQuote, type PostFacts } from '../core/agri.js';

const read = (f: string) => JSON.parse(fs.readFileSync(`content/agri/${f}.json`, 'utf8'));
const facts: PostFacts = { goal: 'lot', name: 'Sample Farmer Group', crop: 'Turmeric', grade: 'Finger, polished', qty: 180, when: 'January', products: 'Jaggery', hours: '9 am to 6 pm', place: 'Miraj', phone: '555 0142' };

test('no state lets us take a cut from a farmer, and a fee on produce stays shut until a lawyer agrees', () => {
  for (const p of PACKS) {
    assert.equal(p.can.farmer, 'no', p.n);
    assert.notEqual(p.can.trade, 'yes', p.n);
    for (const [s] of STREAMS) assert.ok(['yes', 'ask', 'no'].includes(p.can[s]), `${p.n} ${s}`);
  }
  assert.equal(packOf('Maharashtra').id, 'mh');
  assert.equal(packOf('Bihar').id, 'xx', 'an unread state falls back to the strict pack');
});

test('the best market is the one that leaves the most after transport, not the dearest one', () => {
  const home: District = ['Home', 0, 0, 0], far: District = ['Far', 0, 60, 0], lost: District = ['Lost', 0, null, null];
  const q = (m: string, d: District, price: number, age = 0): MarketQuote => ({ m, d, price, lo: price, hi: price, age, kinds: [] });
  const all = [q('near', home, 2000), q('far', far, 2100), q('old', home, 9000, 4), q('unplaced', lost, 9000)];
  const out = sellPlan(all, home, { qty: 100, rate: 40, other: 60, max: 0 });
  assert.deepEqual(out.map((x) => x.m), ['near', 'far'], 'old and unplaced prices are left out');
  assert.equal(out[0].net, 2000 - 15 * 40 / 100 - 60);
  assert.equal(roadKm(home, far), 395);
  assert.equal(sellPlan(all, home, { qty: 101, rate: 40, other: 0, max: 100 })[0].cost, 15 * 40 * 2 / 101, 'a second truck is paid for');
  assert.ok(Number.isFinite(sellPlan(all, home, { qty: 0, rate: 40, other: 0, max: 0 })[0].net));
});

test('a match gives its reasons and never crosses crops', () => {
  const need = { crop: 'Onion', qty: 100, pay: 2000, days: 5 };
  assert.equal(match(need, { crop: 'Tomato', qty: 100, ask: 1, days: 1 }, 10), null);
  const good = match(need, { crop: 'Onion', qty: 100, ask: 1900, days: 3 }, 0), poor = match(need, { crop: 'Onion', qty: 50, ask: 2500, days: 9 }, 900);
  assert.equal(good?.pts, 100);
  assert.ok(good && poor && poor.pts < good.pts && poor.bad.length === 3);
});

test('the advert checker stops promises, unproved organic claims, protected names and pesticide offers', () => {
  for (const x of ['Best onions', 'Double your income', 'Residue free grapes', 'Cures diabetes', 'Organic jaggery', 'सेंद्रिय हळद', 'Alphonso mango', 'Insecticide sale']) assert.ok(checkAd(x).length, x);
  assert.deepEqual(checkAd('Organic jaggery', { cert: 'NPOP 1' }), []);
  assert.deepEqual(checkAd('Alphonso mango', { gi: 'AU 1' }), []);
});

test('posts built from facts pass the checker in every language', () => {
  for (const lang of ['en', 'mr', 'hi']) for (const goal of Object.keys(GOALS)) for (const t of Object.values(writePosts({ ...facts, goal }, lang))) assert.deepEqual(checkAd(t), [], t);
});

test('a state opens only when every launch check is done, and commission never passes 10%', () => {
  const all = Object.fromEntries(GATES.map(([k]) => [k, true]));
  assert.equal(gateOpen(all), true);
  for (const [k] of GATES) assert.equal(gateOpen({ ...all, [k]: false }), false, k);
  assert.equal(gateOpen(undefined), false);
  assert.equal(commission(100_000, 50), 10_000);
  assert.equal(commission(100_000, -5), 0);
  const m = monthly({ groups: 10, deskPrice: 1000, buyers: 2, buyerPrice: 5000, promoShare: 50, promoPrice: 2000, spend: 100_000, capture: 10, pct: 6, store: 100_000, partnerPct: 20 });
  assert.deepEqual(m, { desk: 20_000, promo: 10_000, supply: 6000, store: 6000, partner: 6000, net: 36_000 });
});

test('the work queue names real agents and asks for a missing buyer licence at once', () => {
  const q = workQueue({ lots: [], needs: [{ id: 'n', crop: 'Onion', qty: 5, pay: 1, days: 1, by: 'X', lic: false, stage: 'open' }], rfqs: [], posts: [{ id: 'p', title: 'Offer', text: 'Best', status: 'waiting' }], leads: [], stores: [], gates: {} });
  assert.match(q[0].text, /licence/);
  for (const j of q) assert.ok(AGENTS.some((a) => a.id === j.agent));
  for (const a of AGENTS) assert.ok(TEAMS[a.team] && a.never);
});

test('Agri stays closed: no app or prices are published, and samples or a price snapshot can never go public', async () => {
  const { agriMode } = await import('../scripts/' + 'build-agri.mjs');
  assert.equal(agriMode({ public: false }), 'closed');
  assert.throws(() => agriMode({ public: true, livePrices: true }), /sample records/);
  assert.throws(() => agriMode({ public: true, liveRecords: true }), /price snapshot/);
  assert.equal(agriMode({ public: true, liveRecords: true, livePrices: true }), 'open');
  if (!read('site').public) assert.deepEqual(fs.readdirSync('dist/agri').sort(), ['desk-data.json', 'desk.html', 'desk.js', 'index.html', 'lang-hi.json', 'lang-mr.json', 'lang.js'], 'the desk is there, the sample app and the price snapshot are not');
});

test('the market files agree with each other and hold no phone numbers', () => {
  const meta = read('meta'), D = read('districts'), K = read('crops'), P = read('prices'), W = read('storage');
  assert.deepEqual([P.length, K.length], [meta.prices, meta.crops]);
  for (const d of D) assert.ok(meta.states[d[1]] && d[2] != null, d[0]);
  for (const p of P) assert.ok(D[p[0]] && K[p[2]] && p[5] <= p[7] && p[7] <= p[6] && p[7] > 0, String(p));
  assert.ok(W.length > 500);
  for (const w of W) assert.doesNotMatch(String(w[0]), /(?<![0-9])[6-9][0-9]{9}(?![0-9])|^(?:mrs?|smt|shri)\b/i);
});
