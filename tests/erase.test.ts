import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MemoryStore } from '../core/store.js';
import { addNeed, eraseNeed, loadEstates } from '../core/estates.js';
import { loadCrm } from '../core/crm.js';
import { PII_KEYS, blankPii } from '../core/erase.js';

const H = 'home', A = 'admin@sixxab.ai';
const ask = { role: 'buyer', want: '2 BHK in Wakad under 1 cr', name: 'Asha Patil', phone: '+91 9800000000', email: 'asha@example.in', consent: true };

test('erasing an Estates request removes the person from every event and from the CRM', async () => {
  const s = new MemoryStore();
  const other = await addNeed(s, H, { ...ask, name: 'Ravi Kumar', phone: '9811111111', email: 'ravi@example.in' });
  const n = await addNeed(s, H, ask);
  assert.equal((await loadCrm(s, H)).contacts.length, 2);
  await assert.rejects(eraseNeed(s, H, n.id, ''), /named person/);
  assert.ok(await eraseNeed(s, H, n.id, A) >= 3, 'the request, its CRM lead and the lead event are blanked');
  const all = JSON.stringify(s.auditLog);
  for (const x of ['Asha', '9800000000', 'asha@example.in']) assert.ok(!all.includes(x), `${x} is gone`);
  assert.match(all, /Ravi Kumar/, 'nobody else is touched');
  const crm = await loadCrm(s, H);
  assert.deepEqual(crm.contacts.map((c) => c.name), ['Ravi Kumar']);
  const e = await loadEstates(s, H), mine = e.needs.find((x) => x.id === n.id)!;
  assert.equal(mine.withdrawn, true); assert.notEqual(mine.name, 'Asha Patil'); assert.equal(mine.phone, '');
  assert.equal(e.needs.find((x) => x.id === other.id)!.name, 'Ravi Kumar');
  assert.equal(await eraseNeed(s, H, n.id, A), 0, 'a second erase finds nothing left');
});

test('the code and the database blank the same keys', () => {
  const sql = fs.readFileSync('supabase/migrations/0005_sixxab_erase_person.sql', 'utf8');
  const list = sql.match(/array\[([^\]]+)\]/)![1].replace(/'/g, '').split(',').map((x) => x.trim());
  assert.deepEqual(list, PII_KEYS);
  assert.deepEqual(blankPii({ contact: { id: 'c', name: 'A', phone: '1', niche: 'x' }, summary: 'Note on A', list: [{ note: 'hi' }] }),
    { contact: { id: 'c', name: 'Erased person', phone: '', niche: 'x' }, summary: 'Personal details erased', list: [{ note: '' }] });
});
