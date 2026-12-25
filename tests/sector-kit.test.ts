// The shared sector back end (core/sector-kit.ts): closed regions take samples only, opening needs all six checks,
// real enquiries land in the CRM in the sector's own line, and erasing blanks a person's details.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, ROLES, SectorError, SectorMemoryStore, adminView, checkEnquiry, checkRegionChange, consentText, enquiryNiche, publicStatus, takeEnquiry } from '../core/sector-kit.js';
import { SECTORS } from '../core/sectors.js';
import { MemoryStore } from '../core/store.js';
import { loadCrm } from '../core/crm.js';
import { businessLineOf } from '../core/business-line.js';
import { AGENTS, runnableAgents } from '../core/agents.js';

const base = { sector: 'agri', region: 'in-mh', role: 'buyer', name: 'Asha Patil', phone: '98220 12345', need: '20 tonnes of onion a month', consent: true };
const allChecks = Object.fromEntries(CHECKS.map((c) => [c, true]));

test('every sector has roles and a consent line in English, Hindi and Marathi', () => {
  for (const s of SECTORS) {
    assert.ok(ROLES[s.id]?.length, s.id);
    for (const l of ['en', 'hi', 'mr'] as const) assert.ok(consentText(s.name, l).includes(s.name), `${s.id} ${l}`);
  }
});

test('an enquiry needs a known platform, place, role, name, a way to reach them, a need and consent', () => {
  assert.equal(checkEnquiry(base).sector, 'agri');
  for (const [k, v, msg] of [['sector', 'moon', /platform/], ['region', 'x', /where/], ['role', 'king', /who you are/], ['name', 'A', /name/], ['need', 'hi', /what you need/], ['consent', false, /consent/], ['phone', 'call me', /phone/]] as const) {
    assert.throws(() => checkEnquiry({ ...base, [k]: v }), msg, k);
  }
  assert.throws(() => checkEnquiry({ ...base, phone: '' }), /phone number or an email/);
  assert.equal(enquiryNiche({ sector: 'agri', role: 'farmer_group' }), 'SIXXAB Agri: farmer group enquiry');
  assert.equal(businessLineOf(enquiryNiche({ sector: 'tech', role: 'customer' })), 'SIXXAB Tech');
});

test('a closed region refuses real people but takes samples, which never reach the CRM', async () => {
  const kit = new SectorMemoryStore(), crm = new MemoryStore();
  await assert.rejects(takeEnquiry(kit, { store: crm, home: 'home' }, base), (e: unknown) => e instanceof SectorError && e.status === 409 && /not open here yet/.test(e.message));
  const r = await takeEnquiry(kit, { store: crm, home: 'home' }, { ...base, sample: true });
  assert.equal(r.sample, true);
  assert.equal(r.crm, false);
  assert.equal((await loadCrm(crm, 'home')).contacts.length, 0);
});

test('opening needs all six launch checks; then a real enquiry lands in the CRM in its own line', async () => {
  const kit = new SectorMemoryStore(), crm = new MemoryStore();
  const cur = (await kit.regions('agri')).find((r) => r.region === 'in-mh')!;
  assert.throws(() => checkRegionChange({ open: true, checks: { law: true } }, cur), /six launch checks/);
  await kit.setRegion('agri', 'in-mh', checkRegionChange({ open: true, checks: allChecks }, cur), 'admin@sixxab.ai');
  const r = await takeEnquiry(kit, { store: crm, home: 'home' }, base);
  assert.equal(r.crm, true);
  const lead = (await loadCrm(crm, 'home')).contacts[0];
  assert.equal(businessLineOf(lead.niche), 'SIXXAB Agri');
  assert.equal(kit.rows[0].crm_contact_id, lead.id);
  assert.ok(kit.logs.every((l) => !/Asha|98220/.test(JSON.stringify(l))), 'the log holds no personal details');
});

test('erasing blanks every detail and is logged by who did it', async () => {
  const kit = new SectorMemoryStore();
  const { id } = await takeEnquiry(kit, { store: new MemoryStore(), home: null }, { ...base, sample: true });
  await assert.rejects(kit.erase(id, ''), /named person/);
  await kit.erase(id, 'admin@sixxab.ai');
  const row = kit.rows.find((x) => x.id === id)!;
  assert.deepEqual([row.name, row.phone, row.email, row.need], [null, null, null, null]);
  assert.ok(row.erased_at);
  assert.ok(kit.logs.some((l) => l.action === 'erase' && l.actor === 'admin@sixxab.ai' && l.ref === id));
});

test('limits stop a flood of enquiries', async () => {
  const kit = new SectorMemoryStore();
  for (let i = 0; i < 30; i++) await takeEnquiry(kit, { store: new MemoryStore(), home: null }, { ...base, sample: true });
  await assert.rejects(takeEnquiry(kit, { store: new MemoryStore(), home: null }, { ...base, sample: true }), /many requests/);
});

test('the public status shows places and consent, never contacts; admins see the checks', async () => {
  const kit = new SectorMemoryStore();
  await takeEnquiry(kit, { store: new MemoryStore(), home: null }, { ...base, sample: true });
  const pub = await publicStatus(kit, 'agri');
  assert.deepEqual(pub.regions.map((r) => r.region).sort(), ['in-ka', 'in-mh']);
  assert.ok(!JSON.stringify(pub).includes('Asha'));
  const adm = await adminView(kit, 'agri');
  assert.equal(adm.contacts.length, 1);
  await assert.rejects(publicStatus(kit, 'moon'), /platform/);
});

test('sector agent teams are in the platform, draft only, and stay off the founder planner', () => {
  const desk = AGENTS.filter((a) => ['tech', 'health', 'agri', 'finserv', 'bazaar', 'campus'].includes(a.product ?? ''));
  assert.ok(desk.length >= 60);
  for (const a of desk) {
    assert.deepEqual(a.tools, ['recall', 'remember', 'write_note'], a.id);
    assert.match(a.instructions, /You only draft/);
  }
  assert.match(desk.find((a) => a.id === 'health-front')!.instructions, /never ask for, store or repeat symptoms/i);
  assert.ok(!runnableAgents().some((a) => desk.includes(a)));
});
