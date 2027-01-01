// /api/local end to end in memory: the launch checks, consent, the CRM lead and the erasable contact row all apply.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, LIMITS, SIGNED_IN_LIMITS, SectorMemoryStore, adminView, eraseContact } from '../core/sector-kit.js';
import { MemoryStore } from '../core/store.js';
import { loadLocal, type LocalWho } from '../core/local-desk.js';
import { postLocal } from '../server/routes/local.js';

const owner: LocalWho = { userId: 'o', label: 'owner@example.com', admin: true }, asha: LocalWho = { userId: 'asha-1', label: 'asha@example.com', admin: false };
const person = { name: 'Asha Patil', phone: '+919800000001', lang: 'mr', consent: true, ms: 9000 };
async function setup(regionOpen: boolean) {
  const store = new MemoryStore(), kit = new SectorMemoryStore(), home = 'home';
  if (regionOpen) await kit.setRegion('local', 'in', { checks: Object.fromEntries(CHECKS.map((c) => [c, true])) as never, open: true }, 'owner');
  const post = (who: LocalWho | null, b: Record<string, unknown>) => postLocal({ store, home, kit, who }, b);
  await post(owner, { action: 'open', biz: 'press', open: true });
  return { store, kit, home, post };
}
const fails = (p: Promise<unknown>, status: number, re: RegExp) => assert.rejects(p, (e: { status: number; message: string }) => { assert.equal(e.status, status, e.message); assert.match(e.message, re); return true; });

test('an open service still takes nobody until the India launch checks are done', async () => {
  const x = await setup(false);
  await fails(x.post(null, { action: 'enquiry', biz: 'press', area: 'Wakad', ...person }), 409, /not open here yet/);
  await fails(x.post(asha, { action: 'job', biz: 'press', area: 'Wakad', size: 40, slot: 'Evening', ...person }), 409, /not open here yet/);
  assert.equal((await loadLocal(x.store, x.home)).jobs.length, 0, 'no job is left behind');
});
test('a landing page request needs consent, saves one erasable contact and makes one CRM lead', async () => {
  const x = await setup(true), ask = { action: 'enquiry', biz: 'press', area: 'Wakad', ...person };
  await fails(x.post(null, { ...ask, consent: false }), 400, /consent/); await fails(x.post(null, { ...ask, biz: 'water' }), 409, /not open yet/); await fails(x.post(null, { ...ask, biz: 'care' }), 409, /licensed partner/);
  await x.post(null, ask);
  const rows = await x.kit.contacts('local', 10); assert.equal(rows.length, 1); assert.equal(rows[0].need, 'Homsaya Press, Wakad'); assert.ok(rows[0].crm_contact_id, 'linked to the CRM');
});
test('a portal job keeps only the contact row id, and strangers cannot act', async () => {
  const x = await setup(true); await x.post(asha, { action: 'job', biz: 'press', area: 'Wakad', size: 40, slot: 'Evening', ...person });
  const [job] = (await loadLocal(x.store, x.home)).jobs, [row] = await x.kit.contacts('local', 10); assert.equal(job.ref, row.id);
  await fails(x.post(null, { action: 'stop', id: job.id }), 401, /sign in/); await fails(x.post(asha, { action: 'stage', id: job.id, stage: 'visit' }), 403, /cannot/);
});
test('a stranger cannot skip the parent rule by claiming to be a partner', async () => {
  const x = await setup(true); await x.post(owner, { action: 'open', biz: 'maker', open: true });
  await fails(x.post(null, { action: 'enquiry', role: 'partner', biz: 'maker', area: 'Wakad', ...person }), 400, /parent or guardian/);
  await x.post(null, { action: 'enquiry', biz: 'maker', area: 'Wakad', parent: true, ...person }); assert.match((await x.kit.contacts('local'))[0].need!, /parent or guardian/, 'the record says a parent asked');
});
test('erasing one request erases every copy of that person and names the CRM lead to clear', async () => {
  const x = await setup(true), ask = { action: 'enquiry', biz: 'press', area: 'Wakad', ...person };
  await x.post(null, ask); await x.post(null, { ...ask, area: 'Ravet' }); await x.post(null, { ...ask, name: 'Ravi Shah', phone: '+919800000009' });
  const mine = (await x.kit.contacts('local')).filter((r) => r.name === 'Asha Patil'), out = await eraseContact(x.kit, 'local', mine[0].id, 'owner@example.com', async (crm) => { assert.equal(crm, mine[0].crm_contact_id); return 1; });
  assert.deepEqual(out, { rows: 2, crm: 1 }); assert.deepEqual((await x.kit.contacts('local')).map((r) => r.name).filter(Boolean), ['Ravi Shah']);
  await assert.rejects(eraseContact(x.kit, 'agri', mine[0].id, 'owner@example.com', async () => 0), /not found/);
});
test('bots are thanked and ignored, and junk from strangers cannot lock out a signed-in customer', async () => {
  const x = await setup(true), ask = { action: 'enquiry', biz: 'press', area: 'Wakad', ...person };
  await x.post(null, { ...ask, website: 'http://spam' }); assert.equal((await x.kit.contacts('local')).length, 0); await fails(x.post(null, { ...ask, ms: 200 }), 429, /quick/); await fails(x.post(null, { ...ask, ms: undefined }), 429, /quick/);
  for (let i = 0; i < LIMITS.perHour; i++) await x.post(null, ask); await fails(x.post(null, ask), 429, /many requests/);
  await x.post(asha, { action: 'job', biz: 'press', area: 'Wakad', size: 40, slot: 'Evening', ...person });
});
test('signing in does not lift the limit on page requests, and signed-in jobs have a ceiling of their own', async () => {
  const x = await setup(true), ask = { action: 'enquiry', biz: 'press', area: 'Wakad', ...person };
  for (let i = 0; i < LIMITS.perHour; i++) await x.post(asha, ask); await fails(x.post(asha, ask), 429, /many requests/);
  for (let i = LIMITS.perHour; i < SIGNED_IN_LIMITS.perHour; i++) await x.post({ ...asha, userId: `u-${i}` }, { action: 'job', biz: 'press', area: 'Wakad', size: 40, slot: 'Evening', ...person });
  await fails(x.post(asha, { action: 'job', biz: 'press', area: 'Wakad', size: 40, slot: 'Evening', ...person }), 429, /many requests/);
});
test('when the CRM cannot erase, nothing is half-erased and the owner can try again', async () => {
  const x = await setup(true); await x.post(null, { action: 'enquiry', biz: 'press', area: 'Wakad', ...person }); const [row] = await x.kit.contacts('local');
  await assert.rejects(eraseContact(x.kit, 'local', row.id, 'owner@example.com', async () => { throw new Error('CRM down'); }), /CRM down/); assert.equal((await x.kit.contacts('local'))[0].name, 'Asha Patil');
  assert.deepEqual(await eraseContact(x.kit, 'local', row.id, 'owner@example.com', async () => 1), { rows: 1, crm: 1 });
});
test('if a job cannot be saved, the person is still on the list, where they can be erased', async () => {
  const x = await setup(true), audit = x.store.audit.bind(x.store);
  x.store.audit = async (e) => { if (e.action === 'local.job') throw new Error('database down'); return audit(e); };
  await assert.rejects(x.post(asha, { action: 'job', biz: 'press', area: 'Wakad', size: 40, slot: 'Evening', ...person }), /database down/); const v = await adminView(x.kit, 'local'); assert.equal(v.contacts.length, 1); assert.ok(v.contacts[0].crm_contact_id);
});
test('the owner can page back to the oldest person', async () => {
  const x = await setup(true); for (let i = 0; i < 205; i++) await x.kit.addContact({ sector: 'local', region: 'in', sample: false, role: 'customer', name: `Person ${i}`, phone: '+919800000001', email: '', need: 'Water Desk', lang: 'en', source: 'site' });
  const a = await adminView(x.kit, 'local'), b = await adminView(x.kit, 'local', 200); assert.deepEqual([a.contacts.length, a.more, b.contacts.length, b.more, b.contacts.at(-1)!.name], [200, true, 5, false, 'Person 0']);
});
