import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FACTORS, LAND_CHECKS, analyse, conversionPremium, emi, estimate, landValue, landVerdict, loanFor, read, type Project } from '../core/estates-market.js';
import { ESTATE_AGENTS, deskWork } from '../core/estates-agents.js';
import { AGENTS } from '../core/agents.js';
import { MemoryStore } from '../core/store.js';
import { addNeed, loadEstates, saveDeal, withdrawNeed } from '../core/estates.js';
import { act, resolveDesk, view, type Caller } from '../server/routes/estates.js';

const P = JSON.parse(fs.readFileSync('content/estates/projects.json', 'utf8')) as Project[];
const AS = '2026-12-24', q = (s: string) => new URLSearchParams(s);
const near = (a: number, b: number, e = 1) => assert.ok(Math.abs(a - b) <= e, `${a} is not near ${b}`);
const mk = (x: Partial<Project>): Project => ({ r: 'P', i: '1', n: 'N', d: 'D', D: 'Pune', t: 'Haveli', y: 'R', u: 100, s: 50, p: 10000, m: 0, x: 0, e: '2029-01-01', g: '2026-01-01', ...x });

test('analysis weights by units, leaves new launches out of the sold share, and hides thin samples', () => {
  const five = Array.from({ length: 5 }, (_, i) => mk({ i: String(i), p: 8000 + i * 1000 }));
  const m = analyse([...five, mk({ g: '2026-12-01', s: 0, u: 900, p: null })], {}, AS);
  assert.equal(m.soldPct, 50);
  assert.equal(m.unsold, 1150);
  assert.deepEqual(m.price, { median: 10000, low: 9000, high: 11000, n: 5 });
  assert.equal(analyse(five.slice(1), {}, AS).price, null);
  assert.equal(read(analyse(five.slice(1), {}, AS), m).balance, 'Not enough data');
});

test('real data: every type gives a reading, and the state compared with itself is balanced', () => {
  for (const type of ['R', 'M', 'C', 'P'] as const) {
    const s = analyse(P, { type }, AS);
    assert.ok(s.price && s.soldPct !== null && s.soldPct >= 0 && s.soldPct <= 100, type);
    assert.equal(read(s, s).balance, 'Balanced');
  }
});

test('estimate prefers the locality and falls back to the wider area', () => {
  assert.equal(estimate(P, { district: 'Pune', type: 'R', place: 'Wakad' }, 700)!.level, 'locality');
  assert.equal(estimate(P, { district: 'Pune', type: 'R', place: 'Nowhere' }, 700)!.level, 'wider area');
  assert.equal(estimate(P, { district: 'Pune', type: 'R' }, 0), null);
});

test('loan, land and conversion sums', () => {
  near(emi(5_000_000, 8.5, 20), 43391);
  near(loanFor(emi(5_000_000, 8.5, 20), 8.5, 20), 5_000_000);
  const v = landValue({ areaSqm: 1000, fsi: 1, efficiency: 100, salePsf: 10000, buildPsf: 3000, otherPct: 10, marginPct: 20 });
  near(v.land, 10763.9 * 4000, 5); near(v.perSqm, 43056, 1);
  assert.deepEqual([conversionPremium(1000, 5000), conversionPremium(2000, 5000), conversionPremium(5000, 5000)], [5000, 25000, 125000]);
  assert.equal(landVerdict([]).verdict, 'Do not pay yet');
  assert.match(landVerdict(LAND_CHECKS.map((c) => c.id)).verdict, /final sign-off/);
  assert.equal(new Set(FACTORS.map((f) => f.id)).size, FACTORS.length);
});

test('the agent team joins the platform and reports to someone real', () => {
  const ids = new Set(AGENTS.map((a) => a.id));
  assert.equal(ids.size, AGENTS.length);
  for (const a of ESTATE_AGENTS) { assert.ok(ids.has(a.id) && ids.has(a.reportsTo!), a.id); assert.match(a.instructions, /approval/); }
});

test('the desk puts a waiting person first, then the invoice, and closes withdrawn consent', async () => {
  const s = new MemoryStore();
  const n = await addNeed(s, 'h', { role: 'buyer', want: '2 BHK in Wakad', name: 'Asha', phone: '9800000000', consent: true });
  let e = await loadEstates(s, 'h');
  assert.equal(deskWork(e, [], Date.now()).find((j) => j.agent === 'estate-concierge')!.urgency, 'today');
  const w = deskWork(e, [{ id: '9', name: 'X', unsold: 5, asks: 1 }, { id: '8', name: 'Y', unsold: 50, asks: 0 }], Date.now() + 2 * 3_600_000);
  assert.deepEqual([w[0].agent, w[0].urgency], ['estate-concierge', 'now']);
  assert.equal(w.filter((j) => j.agent === 'estate-supply').length, 1);
  await saveDeal(s, 'h', { needId: n.id, kind: 'project', refId: 'P51800028936' }, 'a', AS);
  await withdrawNeed(s, 'h', n.id);
  e = await loadEstates(s, 'h');
  assert.match(deskWork(e, [], Date.now())[0].text, /withdrew consent/);
});

test('an agency desk opens only when switched on, stays private, and ends with its plan', async () => {
  const s = new MemoryStore(), R = 'root';
  const boss: Caller = { userId: 'a', orgId: R, label: 'admin@x', admin: true }, ag: Caller = { userId: 'g', orgId: 'org-g', label: 'g@x', admin: false }, other: Caller = { userId: 'z', orgId: 'org-z', label: 'z@x', admin: false };
  await act(s, R, ag, { action: 'agency', name: 'Ravi Homes', city: 'Pune', team: 6, phone: '9800000002' });
  await assert.rejects(resolveDesk(s, R, ag, q('desk=agency'), AS), /not open/);
  await assert.rejects(act(s, R, ag, { action: 'agency', name: 'Ravi Two', city: 'Pune', phone: '9800000002' }), /already asked/);
  await assert.rejects(act(s, R, ag, { action: 'agency_review', id: 'x', status: 'approved' }), /admins only/i);
  const id = (await loadEstates(s, R)).agencies[0].id;
  await assert.rejects(act(s, R, boss, { action: 'agency_review', id, status: 'approved', plan: 'pilot', until: '2020-01-01' }, undefined, AS), /runs to/);
  await act(s, R, boss, { action: 'agency_review', id, status: 'approved', plan: 'pilot', until: '2027-01-31' }, undefined, AS);
  const desk = await resolveDesk(s, R, ag, q('desk=agency'), AS), pub = await resolveDesk(s, R, null, q('agency=ravi-homes'), AS);
  assert.deepEqual([desk.home, desk.admin, pub.home, pub.admin], ['org-g', true, 'org-g', false]);
  await act(s, R, null, { action: 'need', role: 'buyer', want: '2 BHK in Baner', name: 'Asha', phone: '9800000000', consent: true }, pub, AS);
  assert.equal((await view(s, R, ag, desk, AS)).all!.needs.length, 1);
  assert.equal((await view(s, R, boss, undefined, AS)).all!.needs.length, 0);
  assert.equal((await view(s, R, null, pub, AS)).all, null);
  await assert.rejects(resolveDesk(s, R, other, q('desk=agency'), AS), /not open/);
  await assert.rejects(act(s, R, other, { action: 'settings' }, pub, AS), /Admins only/);
  await assert.rejects(act(s, R, { ...boss, orgId: 'org-g' }, { action: 'agency_review', id, status: 'declined' }, desk, AS), /admins only/i);
  await assert.rejects(resolveDesk(s, R, null, q('agency=ravi-homes'), '2027-02-01'), /not open/);
});
