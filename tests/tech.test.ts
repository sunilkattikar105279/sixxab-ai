// SIXXAB Tech: the rules, and the gates the server holds.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { AGENTS, COUNTRIES, GATES, KINDS, STREAMS, TEAMS, checkAd, detect, estimate, fee, matchBench, rankProposals, team, workQueue, writePosts } from '../core/tech.js';
import { actTech, loadTech, viewTech, type TechWho } from '../core/tech-store.js';
import { MemoryStore } from '../core/store.js';

const T = '2026-12-25', HOME = 'home', who = (id: string, admin = false): TechWho => ({ userId: id, orgId: `o-${id}`, label: `${id}@example.com`, admin });
const boss = who('boss', true), buyer = who('buyer'), a = who('a'), b = who('b'), all = Object.fromEntries(GATES.map(([k]) => [k, true]));
const setup = async () => { const s = new MemoryStore(); const act = (w: TechWho, action: string, x: object = {}) => actTech(s, HOME, w, { action, ...x }, T), see = async (w: TechWho | null) => viewTech(await loadTech(s, HOME), w, T); return { act, see, s }; };
const company = (n: string) => ({ name: `${n} Software`, c: 'in', city: 'Pune', web: `${n}.example.com`, regNo: 'U72200PN2020', reference: 'Stock app for a parts dealer', kinds: [0] });
const BRIEF = { c: 'in', kind: 0, need: 'We lose orders that arrive on WhatsApp every day.', who: 'A furniture maker', city: 'Pune' };
const BID = { price: 1000000, tax: 18, weeks: 9, proof: 3, care: 3, gap: 'Data import' };
async function running() {
  const x = await setup();
  await x.act(boss, 'settings', { c: 'in', gates: all, cleared: [] });
  for (const w of [a, b]) { await x.act(w, 'company', company(w.userId)); const c = (await x.see(boss)).companies.find((y) => y.by === w.label)!; await x.act(boss, 'company_review', { id: c.id, status: 'approved', checkedReg: true, checkedRef: true }); }
  await x.act(buyer, 'brief', BRIEF);
  const id = (await x.see(buyer)).projects[0].id, ids = (await x.see(boss)).companies.map((c) => c.id);
  return { ...x, id, ids };
}

test('nobody pays to rank higher or pays a success fee on government work, in any country', () => {
  for (const c of COUNTRIES) { assert.equal(c.can.rank, 'no'); assert.equal(c.can.gov, 'no'); for (const [k] of STREAMS) assert.ok(['yes', 'ask', 'no'].includes(c.can[k])); }
  assert.equal(fee(100000, 50), 10000); assert.equal(fee(100000, -5), 0); assert.equal(fee(100000, 7, true), 0);
});

test('plain words pick a service, and the estimate follows the team', () => {
  assert.equal(KINDS[detect('move our servers to AWS')], 'Cloud and platforms'); assert.equal(KINDS[detect('someone hacked us')], 'Cybersecurity'); assert.equal(KINDS[detect('hello')], 'Custom software and apps');
  const e = estimate({ eng: 2 }, 3, { eng: 100000 }); assert.deepEqual([e.base, Math.round(e.low), Math.round(e.high)], [600000, 510000, 750000]);
  for (let k = 0; k < KINDS.length; k++) assert.ok(estimate(team(k), 1).base > 0);
});

test('a SIXXAB team gets no help in the score, and a hidden engineer is never matched', () => {
  const q = { price: 100, tax: 0, weeks: 4, proof: 2, care: 2 }, [x, y] = rankProposals([{ ...q, own: true }, { ...q, own: false }]); assert.equal(x.score, y.score);
  const e = { skill: 'Java', rate: 10, years: 5, free: 0 }; assert.equal(matchBench([{ ...e, consent: false }, { ...e, consent: true, booked: true }], {}).length, 0);
});

test('the claim checker stops promises and passes posts built from facts', () => {
  for (const x of ['Best team in Pune', '100% secure', 'Zero downtime', '10x ROI', 'Trusted by banks', 'Gold partner', 'We pay a commission to the CTO']) assert.ok(checkAd(x).length, x);
  const f = { title: 'Stock counted in an hour', name: 'A', city: 'Pune', services: 'Apps', problem: 'Slow counts.', did: 'A scanning app.', result: 'One hour, over eight weeks.', contact: 'a@example.com' };
  for (const l of ['en', 'mr', 'hi']) for (const t of Object.values(writePosts(f, l))) assert.deepEqual(checkAd(t), []);
});

test('the queue names real agents', () => {
  for (const x of AGENTS) assert.ok(TEAMS[x.team] && x.never);
  for (const j of workQueue({ projects: [{ title: 'X', stage: 'live', proposals: [], miles: [{ n: 'M', state: 'paid', late: 0 }] }], bench: [{ consent: false, skill: 'Java', city: 'Pune' }], posts: [{ title: 'P', text: 'best', status: 'waiting' }], leads: [{ name: 'L', stage: 'found' }], gates: {} })) assert.ok(AGENTS.some((x) => x.id === j.agent));
});

test('a country stays closed until every launch check is done, and only SIXXAB can do them', async () => {
  const { act, see } = await setup();
  await assert.rejects(act(buyer, 'brief', BRIEF), /not open/); await assert.rejects(act(a, 'company', company('a')), /not open/);
  await assert.rejects(act(buyer, 'settings', { c: 'in', gates: all }), /cannot do that/); await assert.rejects(act(boss, 'constructor'), /cannot do that/);
  await act(boss, 'settings', { c: 'in', gates: { ...all, law: false } }); await assert.rejects(act(buyer, 'brief', BRIEF), /not open/);
  await act(boss, 'settings', { c: 'in', gates: all, cleared: ['gov', 'rank', 'bench'] }); await act(buyer, 'brief', BRIEF);
  const open = (await see(null)).open; assert.ok(open.in.includes('project') && open.in.includes('bench')); assert.ok(!open.in.includes('gov') && !open.in.includes('rank')); assert.deepEqual(open.us, []);
});

test('a company is approved only after its registration and reference are checked', async () => {
  const { act, see } = await setup(); await act(boss, 'settings', { c: 'in', gates: all }); await act(a, 'company', company('a')); const { id } = (await see(boss)).companies[0];
  await assert.rejects(act(boss, 'company_review', { id, status: 'approved', checkedReg: true }), /reference/); await assert.rejects(act(a, 'company_review', { id, status: 'approved', checkedReg: true, checkedRef: true }), /cannot/);
  await assert.rejects(act(a, 'company', company('a')), /already/);
});

test('a brief cannot carry a password or contact details', async () => {
  const { act } = await running();
  for (const x of ['the admin password is hunter22', 'call me on +91 98000 00001', 'write to me@example.com']) await assert.rejects(act(buyer, 'brief', { ...BRIEF, need: `We need a new website and ${x}` }), /Take out/);
  await assert.rejects(act(buyer, 'brief', { ...BRIEF, city: 'Pune 98000 00001' }), /Take out/);
});

test('only invited companies bid, and rivals and the customer’s name stay hidden', async () => {
  const { act, see, id, ids } = await running();
  await assert.rejects(act(a, 'proposal', { id, ...BID }), /not found/); assert.equal((await see(a)).projects.length, 0);
  await act(boss, 'brief_review', { id, status: 'open', invited: ids, pct: 8 }); await act(a, 'proposal', { id, ...BID }); await act(b, 'proposal', { id, ...BID, price: 900000 });
  const v = JSON.stringify((await see(a)).projects); assert.doesNotMatch(v, /900000|buyer@example|furniture maker|b Software/); assert.match(v, /1000000/);
  assert.equal((await see(buyer)).projects[0].proposals.length, 2); assert.equal((await see(who('stranger'))).projects.length, 0); assert.equal((await see(null)).projects.length, 0);
  await assert.rejects(act(boss, 'brief_review', { id, status: 'open', invited: [] }), /Invite/); await act(boss, 'brief_review', { id, status: 'open', invited: ids, pct: 10 }); assert.equal((await see(a)).projects[0].pct, 8);
});

test('a fee is invoiced only after the customer has paid, and milestones move in order', async () => {
  const { act, see, id, ids } = await running(); await act(boss, 'brief_review', { id, status: 'open', invited: ids, pct: 8 }); await act(a, 'proposal', { id, ...BID }); await act(b, 'proposal', { id, ...BID });
  const pid = (await see(buyer)).projects[0].proposals[0].id; await assert.rejects(act(a, 'choose', { id, proposalId: pid }), /not found/); await act(buyer, 'choose', { id, proposalId: pid });
  await assert.rejects(act(buyer, 'choose', { id, proposalId: pid }), /already/); await assert.rejects(act(b, 'proposal', { id, ...BID }), /closed/);
  const p = (await see(buyer)).projects[0]; assert.equal(p.miles.reduce((n, m) => n + m.v, 0), BID.price); assert.equal(p.proposals[0].contact, a.label);
  assert.equal((await see(a)).projects[0].contact, buyer.label); assert.equal((await see(b)).projects.length, 0, 'the company not chosen loses the brief');
  await assert.rejects(act(boss, 'invoice', { id, index: 0 }), /not paid/); await assert.rejects(act(buyer, 'accept', { id, index: 1, paid: true }), /not waiting/); await assert.rejects(act(buyer, 'accept', { id, index: 0 }), /Confirm/);
  for (const index of [0, 1, 2]) { await act(buyer, 'accept', { id, index, paid: true }); await act(boss, 'invoice', { id, index }); } assert.equal((await see(buyer)).projects[0].stage, 'done');
});

test('government work never carries a fee, even if SIXXAB marks it later', async () => {
  const { act, see, id, ids } = await running(); await act(boss, 'brief_review', { id, status: 'open', invited: ids, gov: true, pct: 8 }); await act(a, 'proposal', { id, ...BID });
  const p = (await see(buyer)).projects[0]; assert.equal(p.pct, 0); await act(buyer, 'choose', { id, proposalId: p.proposals[0].id }); await act(buyer, 'accept', { id, index: 0, paid: true }); await assert.rejects(act(boss, 'invoice', { id, index: 0 }), /No fee/);
});

test('the bench needs clearance and consent, and hides the employer', async () => {
  const { act, see } = await running(), e = { skill: 'Java', years: 5, city: 'Pune', rate: 150000, from: '2027-01-05', consent: true };
  await assert.rejects(act(a, 'bench', e), /not open/); await act(boss, 'settings', { c: 'in', gates: all, cleared: ['bench'] }); await assert.rejects(act(a, 'bench', { ...e, consent: false }), /agree/); await act(a, 'bench', e);
  const seen = (await see(b)).bench[0]; assert.equal(seen.free, 11); assert.equal(seen.lender, ''); assert.equal((await see(buyer)).bench.length, 0);
  await assert.rejects(act(a, 'bench_ask', { id: seen.id }), /not found/); await act(b, 'bench_ask', { id: seen.id }); assert.equal((await see(boss)).bench[0].lender, 'a Software');
});

test('a post that fails the claim check is refused', async () => {
  const { act, see } = await running(); await assert.rejects(act(a, 'post', { title: 'X', text: 'We are the best team in all of Pune' }), /best/);
  await act(a, 'post', { title: 'X', text: 'We built a stock app for a parts dealer.' }); const { id } = (await see(boss)).posts[0]; await assert.rejects(act(a, 'post_review', { id, status: 'approved' }), /cannot/); await act(boss, 'post_review', { id, status: 'approved' }); assert.equal((await see(a)).posts[0].status, 'approved');
});

test('the public page stays closed, the desk stays out of search, and the list holds no contact details', () => {
  if (!JSON.parse(fs.readFileSync('content/tech/site.json', 'utf8')).public) assert.match(fs.readFileSync('dist/tech/index.html', 'utf8'), /not open yet/);
  const desk = fs.readFileSync('dist/tech/desk.html', 'utf8'); assert.match(desk, /noindex/); assert.match(desk, /data-mode="live"/);
  const raw = fs.readFileSync('content/tech/companies.json', 'utf8'); assert.ok(JSON.parse(raw).length > 2000); assert.doesNotMatch(raw, /[a-z0-9._-]+@[a-z0-9-]+\.[a-z]{2,}|\+?\d[\d -]{9,}\d/i);
});
