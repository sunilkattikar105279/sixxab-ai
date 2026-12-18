// CxO Signal Matcher: public company signals in, ranked member matches proposed, and nothing reaches the CRM, Practice or
// anyone else until an admin turns the matcher on and presses Approve or Add as prospect.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { loadCrm } from '../core/crm.js';
import { loadNetwork, saveMember, setMemberStatus, type Certification } from '../core/network.js';
import { loadPractice } from '../core/practice.js';
import {
  addOutplacementProspect, addSignal, adminSignals, approveMatch, guessModel, guessRegion, guessRole, importSignals, loadSignals, parseSignalCsv,
  saveSignalSettings, setSignalStatus, skipMatch,
} from '../core/talent-signals.js';
import { getAgent } from '../core/agents.js';

const NET = 'org-network';
const ADMIN = 'owner@sixxab.ai';

async function seed(store: MemoryStore, people: [string, Certification, string[]?][]) {
  for (const [id, cert, industries] of people) {
    await saveMember(store, NET, id, `${id}@example.com`, { name: id, seniority: 'cxo', skills: ['ai-strategy'], industries: industries ?? ['professional-services'], hoursPerWeek: 30, country: 'US', timeZone: 'America/Chicago' });
    await setMemberStatus(store, NET, id, { status: 'active', certification: cert }, ADMIN);
  }
}

const view = async (store: MemoryStore) => adminSignals(await loadSignals(store, NET), await loadNetwork(store, NET), await loadPractice(store, NET));

test('titles map to leadership seats only, with the engagement model and region read from the post', () => {
  assert.equal(guessRole('Fractional CTO'), 'cto');
  assert.equal(guessRole('VP of Engineering'), 'cto');
  assert.equal(guessRole('Vice President of Sales'), 'cro');
  assert.equal(guessRole('Interim Chief Financial Officer'), 'cfo');
  assert.equal(guessRole('Head of AI'), 'caio');
  assert.equal(guessRole('Head of People'), 'chro');
  assert.equal(guessRole('Vice President, Customer Success'), 'cco');
  assert.equal(guessRole('Front Desk Coordinator'), '');
  assert.equal(guessRole('Dental Assistant'), '');
  assert.equal(guessModel('Fractional CMO (10 hours a week)'), 'fractional');
  assert.equal(guessModel('Interim COO'), 'interim');
  assert.equal(guessModel('Chief Technology Officer'), 'full-time');
  assert.equal(guessRegion('', 'Pune, Maharashtra'), 'IN');
  assert.equal(guessRegion('', 'Dallas, TX'), 'US');
  assert.equal(guessRegion('India', ''), 'IN');
});

test('the importer keeps company columns only and never reads people columns', () => {
  const p = parseSignalCsv('Company,Title,Location,Contact Name,Email,LinkedIn\nAcme,Fractional CFO,"Austin, TX",Jane Doe,jane@acme.com,https://linkedin.com/in/jane\n');
  assert.deepEqual(p.ignoredColumns, ['Contact Name', 'Email', 'LinkedIn']);
  assert.equal(p.rows[0].company, 'Acme');
  assert.equal(JSON.stringify(p.rows).includes('jane'), false);
  assert.throws(() => parseSignalCsv('Title\nCTO'), /Company column/);
});

test('hiring import skips non-leadership titles and duplicates; layoffs import with headcount and date', async () => {
  const store = new MemoryStore();
  const r = await importSignals(store, NET, 'hiring', 'company,title,location,url\nAcme Robotics,Fractional CTO,"Austin, TX",https://acme.example/careers/cto\nSmile Dental,Front Desk Coordinator,"Plano, TX",\nAcme Robotics,Fractional CTO,"Austin, TX",\n', ADMIN);
  assert.equal(r.added, 1);
  assert.equal(r.duplicates, 1);
  assert.equal(r.skipped.length, 1);
  assert.match(r.skipped[0].reason, /not a leadership seat/);
  const again = await importSignals(store, NET, 'hiring', 'company,title\nAcme Robotics,Fractional CTO\n', ADMIN);
  assert.equal(again.added, 0);
  const l = await importSignals(store, NET, 'layoff', 'date\tcompany\tcity\tcounty\theadcount\n2026-11-20\tBig Retail Co\tGrapevine\tTarrant\t1,250\n', ADMIN);
  assert.equal(l.added, 1);
  const s = await loadSignals(store, NET);
  const lay = s.signals.find((x) => x.kind === 'layoff')!;
  assert.equal(lay.headcount, 1250);
  assert.equal(lay.date, '2026-11-20');
  assert.equal(s.signals.find((x) => x.kind === 'hiring')!.region, 'US');
});

test('the matcher is off by default: no proposals, and Approve and Add as prospect are refused', async () => {
  const store = new MemoryStore();
  await seed(store, [['alex', 'practitioner']]);
  const sig = await addSignal(store, NET, 'hiring', { company: 'Acme Robotics', title: 'Fractional CTO', location: 'Austin, TX' }, ADMIN);
  const lay = await addSignal(store, NET, 'layoff', { company: 'Big Retail Co', headcount: 300, date: '2026-11-20' }, ADMIN);
  const v = await view(store);
  assert.equal(v.settings.enabled, false);
  assert.equal(v.proposals.length, 0);
  await assert.rejects(() => approveMatch(store, NET, sig.id, 'alex', ADMIN), /off/);
  await assert.rejects(() => addOutplacementProspect(store, NET, lay.id, ADMIN), /off/);
  assert.equal((await loadCrm(store, NET)).contacts.length, 0);
  assert.equal((await loadPractice(store, NET)).needs.length, 0);
});

test('once on, it proposes eligible members for each hiring signal and Approve opens a CRM deal and a client need, no offer', async () => {
  const store = new MemoryStore();
  await seed(store, [['alex', 'practitioner'], ['sam', 'none'], ['rita', 'lead']]);
  const sig = await addSignal(store, NET, 'hiring', { company: 'Acme Robotics', title: 'Fractional CTO', location: 'Austin, TX', industry: 'manufacturing' }, ADMIN);
  await saveSignalSettings(store, NET, { enabled: true, minScore: 0 }, ADMIN);
  const v = await view(store);
  assert.equal(v.proposals.length, 1);
  const ids = v.proposals[0].candidates.map((c) => c.memberId);
  assert.ok(ids.includes('alex') && ids.includes('rita'));
  assert.equal(ids.includes('sam'), false, 'members below practitioner are not proposed');
  await skipMatch(store, NET, sig.id, 'rita', ADMIN);
  assert.equal((await view(store)).proposals[0].candidates.some((c) => c.memberId === 'rita'), false);
  await assert.rejects(() => approveMatch(store, NET, sig.id, 'sam', ADMIN), /can't take this seat/);
  const out = await approveMatch(store, NET, sig.id, 'alex', ADMIN);
  const crm = await loadCrm(store, NET);
  assert.equal(crm.contacts.length, 1);
  assert.equal(crm.contacts[0].id, out.dealId);
  assert.equal(crm.contacts[0].email, '');
  const practice = await loadPractice(store, NET);
  assert.equal(practice.needs.length, 1);
  assert.equal(practice.needs[0].role, 'cto');
  assert.equal(practice.needs[0].status, 'open');
  assert.equal(practice.needs[0].offeredTo, null, 'no offer goes out until the Offer press in Practice');
  assert.match(practice.needs[0].brief, /alex/);
  const after = await view(store);
  assert.equal(after.proposals.length, 0);
  assert.equal(after.metrics.approved, 1);
  await assert.rejects(() => approveMatch(store, NET, sig.id, 'alex', ADMIN), /already approved/);
});

test('a layoff signal becomes an outplacement prospect in the CRM only on the press; dismiss and reopen work', async () => {
  const store = new MemoryStore();
  const lay = await addSignal(store, NET, 'layoff', { company: 'Big Retail Co', headcount: 300, date: '2026-11-20', source: 'Texas WARN notices' }, ADMIN);
  const other = await addSignal(store, NET, 'layoff', { company: 'Old Telecom', headcount: 80, date: '2026-10-02' }, ADMIN);
  await saveSignalSettings(store, NET, { enabled: true }, ADMIN);
  await setSignalStatus(store, NET, other.id, 'dismissed', ADMIN);
  await setSignalStatus(store, NET, other.id, 'new', ADMIN);
  const { dealId } = await addOutplacementProspect(store, NET, lay.id, ADMIN);
  const c = (await loadCrm(store, NET)).contacts.find((x) => x.id === dealId)!;
  assert.match(c.notes, /outplacement/i);
  assert.equal(c.email, '');
  await assert.rejects(() => setSignalStatus(store, NET, lay.id, 'dismissed', ADMIN), /already in the CRM/);
  const v = await view(store);
  assert.equal(v.metrics.prospects, 1);
  assert.equal(v.layoffs[0].company, 'Big Retail Co');
});

test('the signal matcher has a role card in the agent team', () => {
  const a = getAgent('cxo-signal-matcher');
  assert.ok(a);
  assert.equal(a!.usesModel, false);
});
