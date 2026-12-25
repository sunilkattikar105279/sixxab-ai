import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { addClaim, addListing, addNeed, addPartner, feeOf, loadEstates, memberView, publicView, reviewRecord, saveDeal, saveSettings, saveSupplier, withdrawNeed } from '../core/estates.js';
import { loadCrm } from '../core/crm.js';

const H = 'home', T = '2026-12-24', A = 'admin@x.com';
const ask = (x = {}) => ({ role: 'buyer', want: '2 BHK in Wakad under 1 cr', name: 'Asha', phone: '+91 9800000000', consent: true, ...x });
const owner = { userId: 'u1', label: 'owner@x.com' };
const live = { agentNo: 'A51800012345', agentExpiry: '2030-01-01', legal: true, privacy: true, live: true };
const homeInput = { kind: 'rent', title: '2 BHK, 6th floor', place: 'Kothrud, Pune', price: 32000, phone: '9800000001', owner: true };

test('a request needs consent and a contact, reaches the CRM, and disappears from view when withdrawn', async () => {
  const s = new MemoryStore();
  await assert.rejects(addNeed(s, H, ask({ consent: false })), /consent/);
  await assert.rejects(addNeed(s, H, ask({ phone: '12' })), /mobile number/);
  await assert.rejects(addNeed(s, H, ask({ phone: '' })), /mobile number or an email/);
  const n = await addNeed(s, H, ask());
  assert.equal((await loadCrm(s, H)).contacts[0].name, 'Asha');
  await withdrawNeed(s, H, n.id);
  const after = (await loadEstates(s, H)).needs[0];
  assert.deepEqual([after.withdrawn, after.phone, after.name], [true, '', 'Withdrawn']);
  await assert.rejects(withdrawNeed(s, H, 'nope'), /not found/);
});

test('requests are capped per hour', async () => {
  const s = new MemoryStore();
  for (let i = 0; i < 40; i++) await addNeed(s, H, ask({ phone: `98000000${10 + i}` }));
  await assert.rejects(addNeed(s, H, ask()), /many requests/);
});

test('going live needs the lawyer check and privacy notice; projects also need a valid agent number', async () => {
  const s = new MemoryStore();
  await assert.rejects(saveSettings(s, H, { live: true }, A), /lawyer/);
  await saveSettings(s, H, { ...live, agentNo: '', agentExpiry: '' }, A);
  assert.deepEqual(publicView(await loadEstates(s, H), T).open, { homes: true, projects: false });
  await saveSettings(s, H, live, A);
  assert.deepEqual(publicView(await loadEstates(s, H), T).open, { homes: true, projects: true });
  assert.equal(publicView(await loadEstates(s, H), '2031-01-01').open.projects, false);
});

test('a home is public only after review and never shows the owner', async () => {
  const s = new MemoryStore();
  await saveSettings(s, H, live, A);
  await assert.rejects(addListing(s, H, owner, { ...homeInput, kind: 'sale' }), /completed/);
  const l = await addListing(s, H, owner, homeInput);
  assert.equal(publicView(await loadEstates(s, H), T).listings.length, 0);
  await reviewRecord(s, H, 'listing', l.id, 'approved', A, T);
  const pub = publicView(await loadEstates(s, H), T);
  assert.equal(pub.listings.length, 1);
  assert.doesNotMatch(JSON.stringify(pub), /9800000001|owner@x|u1/);
});

test('a rental deal passes each gate in turn', async () => {
  const s = new MemoryStore();
  const n = await addNeed(s, H, ask({ role: 'renter' }));
  const l = await addListing(s, H, owner, homeInput);
  const base = { needId: n.id, kind: 'rent', refId: l.id };
  await assert.rejects(saveDeal(s, H, base, A, T), /approved home/);
  await reviewRecord(s, H, 'listing', l.id, 'approved', A, T);
  const d = await saveDeal(s, H, base, A, T);
  await assert.rejects(saveDeal(s, H, { id: d.id, stage: 'visit' }, A, T), /live/);
  await saveSettings(s, H, { ...live, agentNo: '', agentExpiry: '' }, A);
  await saveDeal(s, H, { id: d.id, stage: 'visit' }, A, T);
  await assert.rejects(saveDeal(s, H, { id: d.id, stage: 'fee_paid' }, A, T), /fee/);
  await saveDeal(s, H, { id: d.id, stage: 'negotiating', value: 384000, feePercent: 8, feeDisclosed: true }, A, T);
  await assert.rejects(saveDeal(s, H, { id: d.id, stage: 'registered' }, A, T), /agreement number/);
  await saveDeal(s, H, { id: d.id, stage: 'registered', agreementNo: 'PUN-1/2027' }, A, T);
  await withdrawNeed(s, H, n.id);
  await assert.rejects(saveDeal(s, H, { id: d.id, stage: 'fee_paid' }, A, T), /withdrew/);
  assert.deepEqual(feeOf({ value: 384000, feePercent: 8 }, true), { fee: 30720, gst: 5530 });
});

test('a builder deal needs our agent registration, a signed builder and a valid partner', async () => {
  const s = new MemoryStore();
  const n = await addNeed(s, H, ask());
  const d = await saveDeal(s, H, { needId: n.id, kind: 'project', refId: 'P51800028936', supplierId: '9' }, A, T);
  await saveSettings(s, H, { ...live, agentNo: '', agentExpiry: '' }, A);
  await assert.rejects(saveDeal(s, H, { id: d.id, stage: 'visit' }, A, T), /agent registration/);
  await saveSettings(s, H, live, A);
  await assert.rejects(saveDeal(s, H, { id: d.id, stage: 'visit' }, A, T), /fee agreement/);
  await assert.rejects(saveSupplier(s, H, { id: '9', stage: 'partner' }, A), /signed fee agreement/);
  assert.deepEqual(publicView(await loadEstates(s, H), T).partners, []);
  await saveSupplier(s, H, { id: '9', stage: 'partner', feePercent: 3, agreementRef: 'SE-001' }, A);
  assert.deepEqual(publicView(await loadEstates(s, H), T).partners, [{ id: '9', name: '', city: '' }], 'the public sees who signed, never the fee or its reference');
  await saveDeal(s, H, { id: d.id, stage: 'visit' }, A, T);
  await assert.rejects(addPartner(s, H, owner, { name: 'Ravi', agentNo: 'A51800099999', expiry: '2020-01-01', districts: 'Pune', phone: '9800000002' }, T), /expired/);
  await addPartner(s, H, owner, { name: 'Ravi', agentNo: 'A51800099999', expiry: '2029-01-01', districts: 'Pune', phone: '9800000002' }, T);
  const p = (await loadEstates(s, H)).partners[0];
  await assert.rejects(saveDeal(s, H, { id: d.id, partnerId: p.id }, A, T), /valid, approved/);
  await reviewRecord(s, H, 'partner', p.id, 'approved', A, T);
  await saveDeal(s, H, { id: d.id, partnerId: p.id }, A, T);
  assert.equal(memberView(await loadEstates(s, H), 'u1', T).partnerDeals[0].phone, '+91 9800000000');
});

test('a builder sees its own deals only after its claim is approved, without the buyer contact', async () => {
  const s = new MemoryStore();
  const n = await addNeed(s, H, ask());
  await saveDeal(s, H, { needId: n.id, kind: 'project', refId: 'P51800028936', supplierId: '9' }, A, T);
  await addClaim(s, H, { userId: 'b', label: 'b@x.com' }, { reraId: 'p51800028936', company: 'X Developers', role: 'Sales head', phone: '9800000003' });
  assert.equal(memberView(await loadEstates(s, H), 'b', T).builderDeals.length, 0);
  await reviewRecord(s, H, 'claim', (await loadEstates(s, H)).claims[0].id, 'approved', A, T);
  const v = memberView(await loadEstates(s, H), 'b', T);
  assert.equal(v.builderDeals.length, 1);
  assert.doesNotMatch(JSON.stringify(v.builderDeals), /Asha|9800000000/);
});

test('SIXXAB Estates stays closed until the six shared Maharashtra launch checks are ticked', async () => {
  const s = new MemoryStore();
  await assert.rejects(saveSettings(s, H, live, A, false), /six Maharashtra launch checks/);
  await saveSettings(s, H, live, A, true);
  const e = await loadEstates(s, H);
  e.settings.region = false; // the checks were unticked after going live
  assert.deepEqual(publicView(e, T).open, { homes: false, projects: false });
  e.settings.region = true;
  assert.deepEqual(publicView(e, T).open, { homes: true, projects: true });
});

test('the Estates route reads the shared Maharashtra gate and shows it to admins', async () => {
  const { setRegionLookup, view } = await import('../server/routes/estates.js');
  const s = new MemoryStore(), admin = { userId: 'a', orgId: H, label: A, admin: true };
  await saveSettings(s, H, live, A, true);
  const checks = { law: true, privacy: true, grievance: true, data: true, ads: true, pay: false };
  setRegionLookup(async () => ({ sector: 'estates', region: 'in-mh', open: false, checks, changedBy: A, changedAt: null }));
  const closed = await view(s, H, admin, undefined, T) as { open: { homes: boolean }; mh: { open: boolean; checks: unknown } };
  assert.equal(closed.open.homes, false); assert.equal(closed.mh.open, false); assert.deepEqual(closed.mh.checks, checks);
  setRegionLookup(async () => { throw new Error('database down'); });
  assert.equal((await view(s, H, null, undefined, T)).open.homes, false, 'an unreachable database reads as closed');
  setRegionLookup(async () => ({ sector: 'estates', region: 'in-mh', open: true, checks: { ...checks, pay: true }, changedBy: A, changedAt: null }));
  assert.equal((await view(s, H, null, undefined, T)).open.homes, true);
  assert.equal('mh' in (await view(s, H, null, undefined, T)), false, 'only admins see the checks');
});
