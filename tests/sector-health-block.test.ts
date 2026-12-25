import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, SectorMemoryStore, checkRegionChange, takeEnquiry, type Region } from '../core/sector-kit.js';
import type { Store } from '../core/store.js';

const all = Object.fromEntries(CHECKS.map((c) => [c, true]));
const ask = { region: 'in', name: 'Asha Patil', phone: '555 0142', need: 'A cancer hospital', consent: true };
const crm = { store: {} as Store, home: null };

test('Health cannot be opened in the shared back end, even with all six checks done', async () => {
  const kit = new SectorMemoryStore(), cur = (await kit.regions('health'))[0];
  assert.throws(() => checkRegionChange({ checks: all, open: true }, cur), /its own desk/);
  await assert.rejects(kit.setRegion('health', 'in', { checks: all as Region['checks'], open: true }, 'boss@x.com'), /its own desk/);
  assert.equal(checkRegionChange({ checks: { law: true } }, cur).checks.law, true, 'its checks can still be noted');
});

test('Health takes no enquiry there, not even one marked as a sample, and nothing is saved', async () => {
  const kit = new SectorMemoryStore();
  for (const sample of [true, false]) for (const role of ['clinic', 'hospital', 'supplier']) await assert.rejects(takeEnquiry(kit, crm, { ...ask, sector: 'health', role, sample }), /its own desk/);
  assert.deepEqual([kit.rows, kit.logs], [[], []]);
});

test('the other platforms still open and take enquiries', async () => {
  const kit = new SectorMemoryStore(), cur = (await kit.regions('agri'))[0];
  assert.equal(checkRegionChange({ checks: all, open: true }, cur).open, true);
  assert.equal((await takeEnquiry(kit, crm, { ...ask, sector: 'agri', region: cur.region, role: 'farmer', need: 'Seeds for one acre', sample: true })).sample, true);
});
