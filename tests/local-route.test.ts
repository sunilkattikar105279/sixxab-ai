// /api/local end to end in memory: the launch checks, consent, the CRM lead and the erasable contact row all apply.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, SectorMemoryStore } from '../core/sector-kit.js';
import { MemoryStore } from '../core/store.js';
import { loadLocal, type LocalWho } from '../core/local-desk.js';
import { postLocal } from '../server/routes/local.js';

const owner: LocalWho = { userId: 'o', label: 'owner@example.com', admin: true }, asha: LocalWho = { userId: 'asha-1', label: 'asha@example.com', admin: false };
const person = { name: 'Asha Patil', phone: '+919800000001', lang: 'mr', consent: true };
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
  const rows = await x.kit.contacts('local', 10); assert.equal(rows.length, 1); assert.equal(rows[0].need, 'Kadak Press, Wakad'); assert.ok(rows[0].crm_contact_id, 'linked to the CRM');
});
test('a portal job keeps only the contact row id, and strangers cannot act', async () => {
  const x = await setup(true); await x.post(asha, { action: 'job', biz: 'press', area: 'Wakad', size: 40, slot: 'Evening', ...person });
  const [job] = (await loadLocal(x.store, x.home)).jobs, [row] = await x.kit.contacts('local', 10); assert.equal(job.ref, row.id);
  await fails(x.post(null, { action: 'stop', id: job.id }), 401, /sign in/); await fails(x.post(asha, { action: 'stage', id: job.id, stage: 'visit' }), 403, /cannot/);
});
