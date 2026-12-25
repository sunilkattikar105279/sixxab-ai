// SIXXAB Campus: the gates the server holds.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAMPUS_GATES } from '../core/campus.js';
import { actCampus, campusAlert, loadCampus, viewCampus, type CampusWho } from '../core/campus-store.js';
import { CHECKS, SectorMemoryStore } from '../core/sector-kit.js';
import { MemoryStore } from '../core/store.js';

const HOME = 'home', who = (id: string, admin = false): CampusWho => ({ userId: id, orgId: `o-${id}`, label: `${id}@example.com`, admin });
const boss = who('boss', true), asha = who('asha'), college = who('college'), other = who('other');
const all = Object.fromEntries([...CAMPUS_GATES.map(([k]) => k), ...CHECKS].map((k) => [k, true]));
const REQ = { who: 'student', from: 'IN', country: 'GB', deal: 'intl', want: 'MSc data science, September start', inst: 'Sample University', consent: true };
const COLLEGE = { name: 'Sample University', kind: 'University or college', country: 'GB', web: 'https://sample.example.com', proof: 'https://regulator.example.org/sample', need: 'MSc applications' };
async function setup(open = true) {
  const s = new MemoryStore(), kit = new SectorMemoryStore(), act = (w: CampusWho | null, action: string, x: object = {}) => actCampus(s, HOME, kit, w!, { action, ...x }), see = async (w: CampusWho | null) => viewCampus(await loadCampus(s, HOME, kit), w);
  if (open) await act(boss, 'settings', { gates: all, cleared: [] });
  return { s, kit, act, see };
}
async function shared() {
  const x = await setup();
  await x.act(college, 'partner', COLLEGE);
  const p = (await x.see(boss)).partners[0]!;
  await x.act(boss, 'partner_review', { id: p.id, status: 'approved', checked: true });
  await x.act(asha, 'request', REQ);
  const r = (await x.see(asha)).requests[0]!;
  return { ...x, p, r };
}

test('nothing is accepted until every launch check is done, and only SIXXAB can do them', async () => {
  const { act, see } = await setup(false);
  await assert.rejects(act(asha, 'request', REQ), /not open/);
  await assert.rejects(act(college, 'partner', COLLEGE), /not open/);
  await assert.rejects(act(asha, 'settings', { gates: all }), /cannot do that/);
  await act(boss, 'settings', { gates: { ...all, law: false } });
  assert.equal((await see(null)).open, false);
  await act(boss, 'settings', { gates: { ...all, parent: false } });
  assert.equal((await see(null)).open, false);
  await act(boss, 'settings', { gates: all });
  assert.equal((await see(null)).open, true);
});

test('a person under 18 cannot send a request, and a school place needs a parent', async () => {
  const { act } = await setup();
  await assert.rejects(act(asha, 'request', { ...REQ, who: 'minor' }), /parent/);
  await assert.rejects(act(asha, 'request', { ...REQ, deal: 'school' }), /parent/);
  await act(asha, 'request', { ...REQ, who: 'parent', deal: 'school' });
});

test('a request needs consent and carries no phone number or email', async () => {
  const { act } = await setup();
  await assert.rejects(act(asha, 'request', { ...REQ, consent: false }), /agree/);
  await assert.rejects(act(asha, 'request', { ...REQ, want: 'MBA, call me on 98765 43210' }), /phone number/);
  await assert.rejects(act(asha, 'request', { ...REQ, country: 'nowhere' }), /country/);
  await assert.rejects(act(asha, 'request', { ...REQ, deal: 'constructor' }), /which fits/i);
});

test('visitors and strangers see nobody else’s records', async () => {
  const { see } = await shared();
  const guest = await see(null), stranger = await see(other), staff = await see(boss);
  assert.deepEqual([guest.requests.length, guest.partners.length, stranger.requests.length, stranger.partners.length], [0, 0, 0, 0]);
  assert.equal(staff.requests[0]!.contact, 'asha@example.com');
  assert.doesNotMatch(JSON.stringify([guest, stranger]), /@example\.com.*asha|asha@/);
});

test('an institution sees a student only after SIXXAB passes the request on and the student has agreed to that institution', async () => {
  const { act, see, p, r } = await shared();
  assert.equal((await see(college)).students.length, 0);
  await assert.rejects(act(college, 'offer', { id: r.id, partnerId: p.id }), /cannot do that/);
  await act(boss, 'offer', { id: r.id, partnerId: p.id });
  assert.equal((await see(college)).students[0]!.contact, 'asha@example.com', 'the student named this institution in the request');

  await act(other, 'partner', { ...COLLEGE, name: 'Different College' });
  const q = (await see(boss)).partners.find((x) => x.name === 'Different College')!;
  await act(boss, 'partner_review', { id: q.id, status: 'approved', checked: true });
  await act(boss, 'offer', { id: r.id, partnerId: q.id });
  assert.equal((await see(other)).students.length, 0, 'not named, so the student is asked first');
  await assert.rejects(act(college, 'agree', { id: r.id, partnerId: q.id }), /not found/);
  await act(asha, 'agree', { id: r.id, partnerId: q.id });
  assert.equal((await see(other)).students.length, 1);
});

test('a withdrawn request disappears from every other view at once', async () => {
  const { act, see, p, r } = await shared();
  await act(boss, 'offer', { id: r.id, partnerId: p.id });
  await act(asha, 'withdraw', { id: r.id });
  assert.equal((await see(college)).students.length, 0);
  assert.equal((await see(boss)).requests.length, 0);
  await assert.rejects(act(boss, 'stage', { id: r.id, stage: 'contacted' }), /not found/);
});

test('an institution is approved only after its recognition is checked, and losing approval hides students', async () => {
  const { act, see, p, r } = await shared();
  await act(other, 'partner', { ...COLLEGE, name: 'New College' });
  const q = (await see(boss)).partners.find((x) => x.name === 'New College')!;
  await assert.rejects(act(boss, 'partner_review', { id: q.id, status: 'approved' }), /recognition/);
  await assert.rejects(act(boss, 'offer', { id: r.id, partnerId: q.id }), /approved/);
  await assert.rejects(act(college, 'partner', COLLEGE), /already/);
  await assert.rejects(act(who('z'), 'partner', { ...COLLEGE, proof: 'trust me' }), /https/);
  await act(boss, 'offer', { id: r.id, partnerId: p.id });
  await act(boss, 'partner_review', { id: p.id, status: 'declined' });
  assert.equal((await see(college)).students.length, 0);
});

test('a success fee needs an allowed route, a lawyer’s clearance, an enrolled student and a rate of 10% or less', async () => {
  const { act, see, p, r } = await shared(), bill = { id: r.id, partnerId: p.id, tuition: 2000000, pct: 7 };
  await act(boss, 'offer', { id: r.id, partnerId: p.id });
  await assert.rejects(act(boss, 'fee', bill), /enrolled/);
  await act(boss, 'stage', { id: r.id, stage: 'enrolled' });
  await assert.rejects(act(boss, 'fee', bill), /lawyer/);
  await act(boss, 'settings', { gates: all, cleared: ['GB:intl', 'US:home', 'FR:intl'] });
  assert.deepEqual((await see(boss)).cleared, ['GB:intl'], 'a banned or unread route cannot be cleared');
  await assert.rejects(act(boss, 'fee', { ...bill, pct: 11 }), /fee/);
  await act(boss, 'fee', bill);
  assert.equal((await see(boss)).requests[0]!.fee, 140000);
  await assert.rejects(act(boss, 'fee', bill), /already/);
});

test('a banned route never carries a fee', async () => {
  const { act, see, p } = await shared();
  await act(boss, 'settings', { gates: all, cleared: ['GB:intl'] });
  await act(asha, 'request', { ...REQ, country: 'US', deal: 'home' });
  const r = (await see(asha)).requests.find((x) => x.country === 'US')!;
  await act(boss, 'offer', { id: r.id, partnerId: p.id });
  await act(boss, 'stage', { id: r.id, stage: 'enrolled' });
  await assert.rejects(act(boss, 'fee', { id: r.id, partnerId: p.id, tuition: 1000, pct: 5 }), /fee/);
});

test('one person cannot flood the desk', async () => {
  const { act } = await setup();
  for (let i = 0; i < 10; i++) await act(asha, 'request', REQ);
  await assert.rejects(act(asha, 'request', REQ), /tomorrow/);
});

test('no email and nothing a person wrote reaches the permanent log', async () => {
  const { s, act } = await shared();
  await act(who('fund'), 'interest', { want: 'Schools in Pune', ticket: '₹5 crore' });
  const log = JSON.stringify(s.auditLog);
  for (const secret of ['asha@example.com', 'college@example.com', 'fund@example.com', 'MSc data science', 'MSc applications', 'Schools in Pune']) assert.ok(!log.includes(secret), secret);
});

test('withdrawing blanks the details for good, and a recorded fee stays without them', async () => {
  const { kit, act, see, p, r } = await shared();
  await act(boss, 'settings', { gates: all, cleared: ['GB:intl'] });
  await act(boss, 'offer', { id: r.id, partnerId: p.id });
  await act(boss, 'stage', { id: r.id, stage: 'enrolled' });
  await act(boss, 'fee', { id: r.id, partnerId: p.id, tuition: 1000, pct: 5 });
  await act(asha, 'withdraw', { id: r.id });
  assert.ok(!JSON.stringify(kit.rows).includes('asha@example.com') && !JSON.stringify(kit.logs).includes('asha@'));
  const left = (await see(boss)).requests[0]!;
  assert.deepEqual([left.erased, left.contact, left.want, left.fee], [true, '', '', 50]);
  assert.equal((await see(asha)).requests.length, 0);
});

test('a person can erase everything, and only SIXXAB can erase someone else', async () => {
  const { kit, act, see, p, r } = await shared();
  await assert.rejects(act(other, 'withdraw', { id: r.id }), /not found/);
  await assert.rejects(act(other, 'erase', { id: r.id }), /cannot do that/);
  await act(college, 'erase_me');
  assert.equal((await see(college)).partners.length, 0);
  await assert.rejects(act(boss, 'offer', { id: r.id, partnerId: p.id }), /approved/);
  await act(boss, 'erase', { id: r.id });
  assert.ok(kit.rows.every((x) => x.email === null));
});

test('if the details cannot be erased, nothing says they were', async () => {
  const { kit, act, see, r } = await shared();
  kit.erase = async () => { throw new Error('database down'); };
  await assert.rejects(act(asha, 'withdraw', { id: r.id }), /database down/);
  assert.equal((await see(asha)).requests.length, 1);
});

test('the alert goes to SIXXAB only, says nothing personal, and stops after 20 a day', async () => {
  const { s, kit, act } = await setup(), desk = async () => (await loadCampus(s, HOME, kit)).c;
  await act(asha, 'request', REQ);
  const mail = campusAlert('request', await desk(), ['boss@example.com'], 'https://sixxab.ai/campus#desk')!;
  assert.deepEqual(mail.to, ['boss@example.com']);
  assert.doesNotMatch(mail.text + mail.subject, /asha|MSc|Sample University/);
  assert.equal(campusAlert('withdraw', await desk(), ['boss@example.com'], 'x'), null);
  assert.equal(campusAlert('constructor', await desk(), ['boss@example.com'], 'x'), null);
  assert.equal(campusAlert('request', await desk(), [], 'x'), null);
  for (let i = 0; i < 20; i++) await act(who(`p${i}`), 'request', REQ);
  assert.equal(campusAlert('request', await desk(), ['boss@example.com'], 'x'), null);
});
