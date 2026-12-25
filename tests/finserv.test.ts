import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AGENTS, COUNTRIES, GATES, GOALS, STREAMS, TEAMS, apr, checkAd, commission, country, emi, gateOpen, monthly, offer, rank, workQueue, writePosts, type Goal, type Plan } from '../core/finserv.js';

const facts = { name: 'Asha Advisers', product: 'Business loan', firm: 'Sample Bank', rate: '10% a year', apr: '11%', fee: '1%', facts: 'Covers hospital stays from 24 hours.', reg: '9', address: 'Main Road', phone: '555 0142', hours: '10 to 6' };
const plan: Plan = { advisers: 100, adviserPrice: 1999, banks: 5, bankPrice: 14999, promos: 15, promoPrice: 7999, vendorSales: 2_000_000, vendorPct: 7, partnerPct: 20, loans: 10_000_000, loanPct: 1, premium: 500_000, coverPct: 10 };

test('in India the borrower never pays, insurance leads are never sold, and loan and cover income need a licence or agreement', () => {
  const c = country('in').can;
  assert.equal(c.borrower, 'no'); assert.equal(c.leads, 'no'); assert.equal(c.loan, 'lic'); assert.equal(c.cover, 'lic');
  for (const x of COUNTRIES) { assert.notEqual(x.can.cover, 'yes', x.n); for (const [s] of STREAMS) assert.ok(['yes', 'lic', 'ask', 'no'].includes(x.can[s])); }
});

test('the yearly cost counts the fees', () => {
  assert.ok(Math.abs(emi(100_000, 12, 12) - 8884.88) < 0.01);
  assert.ok(Math.abs(apr(100_000, 12, 12) - 12) < 1e-6);
  const o = offer({ s: 'A', rate: 10.5, fee: 2, other: 5900 }, 500_000, 36);
  let worth = 0; for (let i = 1; i <= 36; i += 1) worth += o.pay / (1 + o.apr / 1200) ** i;
  assert.ok(Math.abs(worth - (500_000 - o.fees)) < 0.01, 'payments at the yearly cost repay the money received');
  assert.ok(Number.isNaN(apr(1000, 10, 12, 1000)), 'fees that swallow the loan have no yearly cost');
});

test('offers are ordered by the chosen measure and never by who pays us', () => {
  const paid = { s: 'Pays us', rate: 12, fee: 0, other: 0, commission: 99 }, cheap = { s: 'Cheap', rate: 11, fee: 0, other: 0 };
  assert.deepEqual(rank([paid, cheap], 100_000, 12).map((o) => o.s), ['Cheap', 'Pays us']);
});

test('the advert checker stops promises, rebates, tied sales, bare rates and missing names', () => {
  for (const x of ['Guaranteed approval', 'No CIBIL', 'Lowest rate', 'Cashback on premium', 'Hurry', 'Insurance compulsory for loan', 'Risk-free', 'WhatsApp your PAN card', 'Only 9.9%']) assert.ok(checkAd(x, { kind: 'know' }).length, x);
  assert.ok(checkAd('We are open', { kind: 'loan' }).length, 'a loan post names the lender');
  assert.ok(checkAd('We are open', { kind: 'cover' }).length, 'an insurance post needs a registration number');
  assert.ok(checkAd('We are open', { ai: true }).length);
  assert.deepEqual(checkAd('Please do not send Aadhaar, PAN or any OTP.', { kind: 'know' }), [], 'a warning is not a request');
  assert.ok(checkAd('Send your OTP now', { kind: 'know' }).length);
});

test('posts built from facts pass the checker in every language', () => {
  for (const lang of ['en', 'mr', 'hi']) for (const goal of Object.keys(GOALS) as Goal[]) for (const t of Object.values(writePosts({ ...facts, goal }, lang))) assert.deepEqual(checkAd(t, { kind: goal, firm: facts.firm, reg: facts.reg }), [], t);
});

test('a country opens only when every launch check is done', () => {
  const all = Object.fromEntries(GATES.map(([k]) => [k, true]));
  assert.equal(gateOpen(all), true); assert.equal(gateOpen(undefined), false);
  for (const [k] of GATES) assert.equal(gateOpen({ ...all, [k]: false }), false, k);
});

test('vendor commission stops at 10%, and loan and cover income stay at zero until allowed', () => {
  assert.equal(commission(100_000, 50), 10_000); assert.equal(commission(100_000, -5), 0);
  const m = monthly(plan); assert.equal(m.loan, 0); assert.equal(m.cover, 0); assert.equal(Math.round(m.net), 455_904);
  assert.equal(monthly(plan, { loan: true, cover: true }).loan, 100_000); assert.equal(monthly(plan, { loan: true, cover: true }).cover, 50_000);
});

test('the work queue puts a waiting person first and names real agents', () => {
  const q = workQueue({ enquiries: [{ need: 'Home loan', city: 'Sangli', hours: 3, stage: 'new' }], files: [{ who: 'C', missing: ['ID'], days: 1 }], policies: [{ who: 'F', kind: 'Motor insurance', days: 5 }], rfqs: [{ what: 'Audit', stage: 'open', quotes: [] }], posts: [{ title: 'Offer', text: 'Hurry', status: 'waiting' }], leads: [{ name: 'X', stage: 'found' }], gates: {} });
  assert.equal(q[0]?.agent, 'front');
  for (const j of q) assert.ok(AGENTS.some((a) => a.id === j.agent), j.agent);
  for (const a of AGENTS) assert.ok(TEAMS[a.team] && a.never);
});

test('Finserv stays closed: only a closed page and an empty sign-in page are published, and sample records can never go public', async () => {
  const { finservMode } = await import('../scripts/' + 'build-finserv.mjs');
  assert.equal(finservMode({ public: false }), 'closed');
  assert.throws(() => finservMode({ public: true, liveRecords: false }), /sample records/);
  if (!JSON.parse(fs.readFileSync('content/finserv/site.json', 'utf8')).public) assert.deepEqual(fs.readdirSync('dist/finserv', { recursive: true }).map(String).sort(), ['desk', 'desk/app.js', 'desk/index.html', 'index.html']);
});

test('the bank list has a name, code and kind for every bank', () => {
  const a = JSON.parse(fs.readFileSync('content/finserv/banks.json', 'utf8')) as [string, string, string, number, number][];
  assert.ok(a.length > 1400); assert.equal(new Set(a.map((b) => b[1])).size, a.length);
  for (const b of a) assert.ok(b[0] && /^[A-Z0-9]{4}$/.test(b[1]) && b[2], b[0]);
});
