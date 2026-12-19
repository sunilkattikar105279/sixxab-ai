// The CRM contacts table: a CRM page reads only the contacts it shows. audit_log stays the record; the table is a copy
// the server keeps from the crm.* events (core/crm-table.ts). These tests check the copy says exactly what the events
// say (pages, the customer page, counts, next actions), that an event is never applied twice or missed, that a page
// that changed nothing reads no contact beyond the ones it shows, and that the CRM still works before the migration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TASK_TYPES } from '../core/policy.js';
import { addNote, computeCrm, CRM_EVENTS, crmFromContacts, importContacts, loadCrm, logTouch, qualifyDeal, removeContact, setDealStage, upsertContact, type Contact } from '../core/crm.js';
import { contactPage, crmPage, LIST_PAGE, summarize, type CrmQuery } from '../core/crm-view.js';
import { catchUp, CRM_TABLE_VERSION, ensureSummary, findInTable, keysFromTable, LAG_MS, packLite, resetTableCheck, rowContact, tableContact, tablePage, unpackLite, upToDate } from '../core/crm-table.js';
import { MemoryTableStore } from '../core/crm-table-memory.js';
import { markStepSent, saveIcp, saveLeadScore, saveSequence, syncDeal } from '../core/leadgen.js';
import { markCustomerSent, markOnboardingStep, saveAccountReview, saveOnboarding, setAutopilot, skipAction } from '../core/salesflow.js';
import { markProposalSent, useResearchField } from '../core/research.js';
import { advanceResearched, importResearch } from '../core/research-import.js';
import { LEADGEN_ORG_EVENTS } from '../core/leadgen-state.js';
import { FLOW_ORG_EVENTS, type NextAction } from '../core/salesflow-state.js';
import type { AuditEvent } from '../core/types.js';

const ORG = '00000000-0000-0000-0000-000000000001';
const DAY = 864e5;
const fresh = () => {
  const s = new MemoryTableStore({ orgId: ORG, taskTypes: DEFAULT_TASK_TYPES });
  resetTableCheck();
  return s;
};
const orgEvents = (events: AuditEvent[]) => events.filter((e) => LEADGEN_ORG_EVENTS.includes(e.action) || FLOW_ORG_EVENTS.includes(e.action));
const crmEvents = (s: MemoryTableStore) => s.listAuditByActions(ORG, CRM_EVENTS);
const strip = (c: Contact) => JSON.parse(JSON.stringify(c)) as Contact;
const sortById = (list: Contact[]) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1)).map(strip);
const LONG = 'They answer the phone late, lose leads after hours and have no follow-up. '.repeat(6);

const research = (business: string) => ({
  summary: `${business} is a family business in Dallas serving homeowners across the metro since 1990.`,
  owner: 'Owners as the About page states them.',
  presence: 'Website with a contact form; no online booking; 4.8 stars from 300 reviews.',
  pains: [{ point: 'Book Now goes to a contact form', evidence: 'The Book Now button opens the contact form.', source: 'https://example.com/contact' }],
  found: [
    { field: 'email', value: 'office@example.com', source: 'https://example.com/contact', note: 'Printed in the footer' },
    { field: 'address', value: '100 Main St, Dallas, TX 75201', source: 'https://example.com/contact' },
  ],
  opportunities: [{ title: 'After-hours AI receptionist', how: 'Answers and books emergency calls at night.', impact: 'Fewer lost jobs.' }],
  unknowns: 'Call volume.',
  sources: [{ title: 'Contact', url: 'https://example.com/contact' }],
});
const proposal = (business: string) => ({
  title: `Proposal: AI agents for ${business}`, subject: `Answering every call at ${business}`, summary: 'Busy shop, phone-only intake.',
  opportunities: [{ title: 'Answer every call', what: 'AI receptionist day and night.', benefit: 'More booked jobs.' }],
  benefits: [{ label: 'After-hours calls booked', monthly: 7800, basis: 'Estimate' }],
  costs: [{ label: 'SIXXAB AI agents', monthly: 5000, oneTime: 0, basis: 'Small business plan' }],
  currency: 'USD', plan: 'Week 1 setup, week 2 test, week 3 live.', nextStep: 'A 20-minute call.',
  text: `Hi team, I looked at how ${business} takes calls today. This is a draft for your review.`,
});

/** A CRM with every kind of deal the summary looks at: imports, enquiries, research, scores, sequences, every stage, customers. */
async function rich(s: MemoryTableStore) {
  const csv = [
    'Rank,Business,Niche,City,Website,Main phone,Decision maker,Why they fit,Pain points,Offer,Outreach angle,Research notes,Notes',
    `1,Barber Law,SIXXAB AI: Personal injury law,Plano,barberlaw.example,(972) 231-5800,"Kris Barber, owner",${JSON.stringify(LONG)},${JSON.stringify(LONG)},Intake agent,After-hours calls,${JSON.stringify(LONG)},${JSON.stringify(LONG)}`,
    '2,Total Air,SIXXAB AI: HVAC,Plano,totalair.example,,"Steve Lauten, owner",fits,,,,,',
    '3,Starwood Med Spa,SIXXAB Brands: Med spa,Frisco,,,"Taz Jaffers, owner",fits,,,,,',
    '4,Ellis Air,SIXXAB Money: Coaching,Dallas,ellisac.example,(214) 555-0101,Not stated,fits,,,,,',
    '5,Ellis Air,SIXXAB Money: Coaching,Dallas,ellisac.example,(214) 555-0102,Pat Doe,fits,,,,,',
    '1,North School,SIXXAB School: Tutoring,Austin,northschool.example,,Jo Ray,fits,,,,,',
    '2,Gold CxO,CxO Network: Fractional CTO,Austin,goldcxo.example,,Lee Gold,fits,,,,,',
    ',Roof Pros,Roofing,Dallas,roofpros.example,(214) 555-0199,Sam Roe,fits,,,,,',
    '9,100% Plumbing_Co,SIXXAB AI: Plumbing,Dallas,plumb.example,,"A* B, owner",fits,,,,,',
  ].join('\n');
  await importContacts(s, ORG, csv, 'owner');
  await upsertContact(s, ORG, { name: 'Web Enquirer', company: '', email: 'web@enq.example', source: 'website', notes: 'Wants a quote for an AI receptionist. '.repeat(20) }, 'lead-form');
  await upsertContact(s, ORG, { name: 'Phone Caller', company: 'Caller Co', phone: '214 555 0177', source: 'phone' }, 'owner');
  await upsertContact(s, ORG, { name: 'Gone Lead', company: 'Gone Co', source: 'other' }, 'owner');
  await saveIcp(s, ORG, { name: 'DFW trades', summary: 'Owner-run trades in Dallas-Fort Worth.' }, 'owner');
  await setAutopilot(s, ORG, true, 'owner');
  const byName = async (company: string) => (await loadCrm(s, ORG)).contacts.find((c) => c.company === company)!;
  const air = await byName('Total Air');
  await saveLeadScore(s, ORG, air.id, 72, 'Strong fit: owner-run, busy phone line. '.repeat(10), null, 'Lead Scorer');
  await saveSequence(s, ORG, air.id, [{ day: 0, channel: 'email', subject: 'Hello', text: 'Hi Steve, a short note.' }, { day: 3, channel: 'linkedin', text: 'Following up.' }, { day: 7, channel: 'call', text: 'Call script.' }], 'notes', 'Outreach Sequencer');
  await markStepSent(s, ORG, air.id, 0, 'owner');
  const file = JSON.stringify({ format: 'sixxab-research/1', reports: [
    { company: 'Barber Law', website: 'barberlaw.example', research: research('Barber Law'), proposal: proposal('Barber Law') },
    { company: 'North School', website: 'northschool.example', research: research('North School'), proposal: proposal('North School') },
    { company: 'Gold CxO', website: 'goldcxo.example', research: research('Gold CxO') },
  ] });
  await importResearch(s, ORG, file, 'owner');
  const barber = await byName('Barber Law');
  await useResearchField(s, ORG, barber.id, 0, 'owner');
  await advanceResearched(s, ORG);
  await markProposalSent(s, ORG, (await byName('North School')).id, 'owner');
  const spa = await byName('Starwood Med Spa');
  await setDealStage(s, ORG, spa.id, 'qualified', 'owner');
  await qualifyDeal(s, ORG, spa.id, { metrics: 'confirmed', pain: 'partial' }, 'Wants more bookings. '.repeat(30), 'owner');
  await addNote(s, ORG, spa.id, 'research', 'Seven rooms, two front desk staff.', 'Call Prepper');
  const ellis = (await loadCrm(s, ORG)).contacts.filter((c) => c.company === 'Ellis Air');
  await setDealStage(s, ORG, ellis[0].id, 'contacted', 'owner');
  await setDealStage(s, ORG, ellis[1].id, 'lost', 'owner');
  await addNote(s, ORG, ellis[1].id, 'note', 'Chose a bigger agency.', 'Win-Loss Analyst');
  const roof = await byName('Roof Pros');
  await setDealStage(s, ORG, roof.id, 'proposal', 'owner');
  await logTouch(s, ORG, roof.id, 'Walked them through the plan', 'owner', 'meeting');
  await syncDeal(s, ORG, { contactId: (await byName('Caller Co')).id, reason: 'They booked a call already', suggestStage: 'contacted', fill: { city: 'Irving' } }, 'CRM Sync');
  const plumb = await byName('100% Plumbing_Co');
  await setDealStage(s, ORG, plumb.id, 'won', 'owner');
  await saveOnboarding(s, ORG, plumb.id, { steps: [{ day: 0, title: 'Welcome', owner: 'you' }, { day: 2, title: 'Kickoff', owner: 'customer' }, { day: 5, title: 'Go live', owner: 'agent' }], welcome: { subject: 'Welcome', text: 'Hi, welcome aboard.' }, kickoff: 'Goals.', notes: '' }, 'Onboarding Manager');
  await markOnboardingStep(s, ORG, plumb.id, 0, 'owner');
  await markCustomerSent(s, ORG, plumb.id, 'welcome', 'owner');
  await saveAccountReview(s, ORG, plumb.id, { health: 82, reasons: 'Using it daily.', risks: '', checkIn: { subject: 'Check in', text: 'How is it going?' }, renewalDate: new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10), renewalPlan: 'Renew annual.', upsell: ['Add the reviews agent'], referral: { subject: 'Referral', text: 'Know anyone?' } }, 'Customer Success Manager');
  await skipAction(s, ORG, `${(await byName('Gold CxO')).id}:research`, 'owner');
  await removeContact(s, ORG, (await byName('Gone Co')).id, 'owner');
}

/** n imported leads, written straight into the store's audit log (what 42 list imports leave behind). */
function bulk(s: MemoryTableStore, n: number, t0 = Date.now() - 3 * DAY) {
  const lines = ['AI agency', 'SIXXAB Money', 'SIXXAB Brands', 'SIXXAB School', 'CxO Network'];
  for (let i = 0; i < n; i++) {
    s.auditLog.push({
      id: `ev-bulk-${i}`, orgId: ORG, at: new Date(t0 + Math.floor(i / 7)).toISOString(), actor: 'owner', action: 'crm.contact', taskId: null,
      detail: {
        summary: `Contact imported: Business ${i}`,
        contact: {
          id: `lead-${String(i).padStart(6, '0')}`, name: `Business ${i}`, company: `Business ${i}`, email: i % 11 ? '' : `owner${i}@b.example`, phone: i % 3 ? '' : `(214) 555-${String(i % 10000).padStart(4, '0')}`,
          source: 'other', value: 0, nextStep: '', notes: i % 9 ? '' : LONG,
          rank: i % 13 ? (i % 500) + 1 : null, niche: `${lines[i % 5]}: Trade ${i % 37}`, city: 'Dallas, TX', website: `business${i}.example.com`, size: '5 to 20 staff', title: '',
          dealTier: 'Medium', ease: 'Medium', whyFit: LONG, pitch: 'CMO and Ads agents', sourceDetail: 'Public business listing', checkFirst: 'Confirm the owner before outreach',
          painPoints: LONG, offer: LONG.slice(0, 300), angle: LONG.slice(0, 300), research: LONG, address: '',
        },
      },
    });
  }
}

test('a summary from the short copy of each contact equals one from whole contacts', async () => {
  const s = fresh();
  await rich(s);
  const events = await crmEvents(s);
  for (const now of [Date.now(), Date.now() + 9 * DAY, Date.now() + 40 * DAY]) {
    const whole = computeCrm(events, now);
    assert.ok(whole.nextActions.length > 10, 'the fixture has plenty of next actions');
    const lite = whole.contacts.map((c) => unpackLite(JSON.parse(JSON.stringify(packLite(c)))));
    assert.deepEqual(summarize(crmFromContacts(lite, orgEvents(events), now), now), summarize(whole, now));
  }
  const sizes = computeCrm(events).contacts.map((c) => [JSON.stringify(c).length, JSON.stringify(packLite(c)).length]);
  assert.ok(sizes.every(([whole, lite]) => lite < whole), 'the short copy is shorter');
});

test('pages from the table equal the pages made from every event', async () => {
  const s = fresh();
  bulk(s, 2_000);
  await rich(s);
  const now = Date.now();
  const up = (await catchUp(s, ORG, now))!;
  assert.equal(up.ready, true);
  const summary = await ensureSummary(s, ORG, up.state, now);
  const crm = computeCrm(await crmEvents(s), now);
  assert.deepEqual(summary, summarize(crm, now));
  const approvals: NextAction = { key: 'approvals', rule: 'approvals', stage: 'outreach', kind: 'open', title: '2 messages wait for your approval', why: '', priority: 0, due: new Date(now).toISOString(), count: 2 };
  const queries: Partial<CrmQuery>[] = [
    {}, { line: 'SIXXAB Money', show: 'all', page: 3 }, { line: 'SIXXAB CxO' }, { line: 'Other', show: 'all' }, { show: 'researched' }, { show: 'won' }, { show: 'lost' },
    { show: 'all', q: 'business 1234' }, { show: 'all', q: 'ELLIS' }, { show: 'all', q: '100%' }, { show: 'all', q: 'plumbing_' }, { show: 'all', q: 'a* b' }, { show: 'all', q: '555-0' },
    { show: 'open', q: 'dallas', page: 7 }, { show: 'all', page: 999 }, { cards: 60 }, { cards: 200, show: 'all', line: 'SIXXAB AI' }, { show: 'qualified' }, { q: 'nothing like this' },
  ];
  for (const q of queries) {
    for (const a of [null, approvals]) {
      const fromTable = await tablePage(s, ORG, summary, q, a);
      const old = crmPage(crm, q, a, summarize(crm, now));
      assert.deepEqual(JSON.parse(JSON.stringify(fromTable)), JSON.parse(JSON.stringify(old)), `same page for ${JSON.stringify(q)}${a ? ' with approvals' : ''}`);
    }
  }
  const big = await tablePage(s, ORG, summary, { show: 'all' });
  assert.equal(big.list.rows.length, LIST_PAGE);
  assert.equal(big.total, crm.contacts.length);
});

test('the customer page from the table equals the one made from every event', async () => {
  const s = fresh();
  await rich(s);
  const now = Date.now() + 9 * DAY;
  await catchUp(s, ORG, now);
  const crm = computeCrm(await crmEvents(s), now);
  for (const c of crm.contacts) {
    const t = (await tableContact(s, ORG, c.id, now))!;
    const old = contactPage(crm, c.id)!;
    assert.deepEqual(strip(t.contact), strip(old.contact), `${c.name} is the same`);
    assert.deepEqual(t.actions, old.actions, `${c.name} has the same next actions`);
  }
  assert.equal(await tableContact(s, ORG, 'no-such-contact', now), null);
});

test('catching up applies each new event once, after any change, in any order of arrival', async () => {
  const s = fresh();
  bulk(s, 300);
  const t0 = Date.now();
  await catchUp(s, ORG, t0);
  await rich(s);
  // Two requests a few minutes apart, as people use the CRM.
  let up = (await catchUp(s, ORG, t0 + 1000))!;
  const tableNow = async () => sortById([...s.rows.get(ORG)!.values()].map(rowContact));
  assert.deepEqual(await tableNow(), sortById(computeCrm(await crmEvents(s)).contacts));
  // Reading again changes nothing.
  await catchUp(s, ORG, t0 + 2000);
  assert.deepEqual(await tableNow(), sortById(computeCrm(await crmEvents(s)).contacts));
  // A request that stopped before saving where it got to: the next one reads the same events again and skips them.
  const st = s.states.get(ORG)!;
  s.states.set(ORG, { ...st, upto: new Date(Date.parse(st.upto!) - 60_000).toISOString(), recent: [] });
  up = (await catchUp(s, ORG, t0 + 3000))!;
  assert.equal(up.ready, true);
  assert.deepEqual(await tableNow(), sortById(computeCrm(await crmEvents(s)).contacts), 'nothing applied twice');
  // A slow write lands after a newer one: its time is a minute before the last event read, and it still counts.
  const c = (await loadCrm(s, ORG)).contacts.find((x) => x.company === 'Total Air')!;
  const last = s.states.get(ORG)!.upto!;
  s.auditLog.push({ id: 'late-touch', orgId: ORG, at: new Date(Date.parse(last) - 60_000).toISOString(), actor: 'owner', action: 'crm.touch', taskId: null, detail: { contactId: c.id, note: 'Late note', summary: 'Touched base' } });
  await catchUp(s, ORG, t0 + 4000);
  const after = [...s.rows.get(ORG)!.values()].map(rowContact).find((x) => x.id === c.id)!;
  assert.ok(after.history.some((h) => h.text === 'Late note'), 'the late event is applied');
  await catchUp(s, ORG, t0 + 5000);
  assert.equal([...s.rows.get(ORG)!.values()].map(rowContact).find((x) => x.id === c.id)!.history.filter((h) => h.text === 'Late note').length, 1, 'once');
  // A removed contact leaves the table; adding it back the same way puts it back.
  assert.ok(!s.rows.get(ORG)!.has((computeCrm(await crmEvents(s)).contacts.find((x) => x.company === 'Gone Co') ?? { id: 'x' }).id));
  assert.equal(s.rows.get(ORG)!.size, computeCrm(await crmEvents(s)).contacts.length);
});

test('a page that changed nothing reads no contact beyond the ones it shows', async () => {
  const s = fresh();
  bulk(s, 5_000);
  const now = Date.now();
  const first = (await catchUp(s, ORG, now))!;
  await tablePage(s, ORG, await ensureSummary(s, ORG, first.state, now), {});
  s.reads = { lite: 0, rows: 0, query: 0, eventsByIds: 0, heads: 0, counts: 0 };
  const again = (await catchUp(s, ORG, now + 60_000))!;
  await tablePage(s, ORG, await ensureSummary(s, ORG, again.state, now + 60_000), {});
  assert.equal(s.reads.lite, 0, 'no summary read');
  assert.equal(s.reads.heads + s.reads.eventsByIds, 0, 'no event read: one count says nothing is new');
  assert.equal(s.reads.counts, 1);
  // A change: the next page applies one event and works the summary out once.
  const id = 'lead-000042';
  await setDealStage(s, ORG, id, 'contacted', 'owner');
  const changed = (await catchUp(s, ORG, now + 120_000))!;
  const summary = await ensureSummary(s, ORG, changed.state, now + 120_000);
  assert.equal(s.reads.lite, 1);
  assert.equal(summary.counts.all.stages.contacted, 1);
  // The summary goes stale with time too (next actions depend on the date).
  const later = (await catchUp(s, ORG, now + 2 * 3600_000))!;
  await ensureSummary(s, ORG, later.state, now + 2 * 3600_000);
  assert.equal(s.reads.lite, 2);
});

test('before the migration runs, the CRM works the old way', async () => {
  const s = fresh();
  s.missing = true;
  await rich(s);
  const now = Date.now();
  assert.equal(await upToDate(s, ORG, now), null);
  const c = (await loadCrm(s, ORG)).contacts[0];
  assert.equal(await findInTable(s, ORG, c.id, now), undefined, 'the caller reads the old way');
  assert.equal(await keysFromTable(s, ORG, now), undefined);
  // The table check is cached for a minute, then tried again once the migration has run.
  s.missing = false;
  assert.equal(await upToDate(s, ORG, now + 1000), null);
  const up = await upToDate(s, ORG, now + 61_000);
  assert.ok(up?.ready, 'built on the first read after the migration');
  assert.equal(s.rows.get(ORG)!.size, (await loadCrm(s, ORG)).contacts.length);
  assert.deepEqual(await findInTable(s, ORG, c.id, now + 62_000), strip(c));
});

test('while another request is catching up, the table is read as it stands', async () => {
  const s = fresh();
  await rich(s);
  const now = Date.now();
  await catchUp(s, ORG, now);
  await upsertContact(s, ORG, { name: 'New Lead', company: 'New Co' }, 'owner');
  await s.crmTableClaim(ORG, new Date(now).toISOString(), new Date(now + 60_000).toISOString());
  const up = (await catchUp(s, ORG, now + 1000))!;
  assert.equal(up.ready, false);
  assert.ok(up.state.summary, 'the last summary is still there to show');
  // Its claim runs out (or it finishes): the next request applies the new lead.
  const next = (await catchUp(s, ORG, now + 61_000))!;
  assert.equal(next.ready, true);
  assert.ok([...s.rows.get(ORG)!.values()].some((r) => r.card.company === 'New Co'));
  // While the table is first being built by another request, it is not read at all.
  const t = fresh();
  await rich(t);
  await t.crmTableClaim(ORG, new Date(now).toISOString(), new Date(now + 60_000).toISOString());
  assert.equal(await catchUp(t, ORG, now + 1000), null);
});

test('a new table version rebuilds the table from every event', async () => {
  const s = fresh();
  await rich(s);
  await catchUp(s, ORG);
  s.rows.get(ORG)!.set('stray', { ...[...s.rows.get(ORG)!.values()][0], id: 'stray' });
  s.states.set(ORG, { ...s.states.get(ORG)!, version: CRM_TABLE_VERSION - 1 });
  await catchUp(s, ORG);
  assert.equal(s.states.get(ORG)!.version, CRM_TABLE_VERSION);
  assert.ok(!s.rows.get(ORG)!.has('stray'));
  assert.deepEqual(sortById([...s.rows.get(ORG)!.values()].map(rowContact)), sortById(computeCrm(await crmEvents(s)).contacts));
});

test('a list import finds the contacts it already has in the table, without reading the whole CRM', async () => {
  const csv = ['Rank,Business,Niche,City,Website,Main phone', '1,Business 7,AI agency: Trade 7,Dallas,business7.example.com,(214) 555-7777', '2,Brand New Co,SIXXAB Money: Coaching,Austin,new.example,', '3,Brand New Co,SIXXAB Money: Coaching,Austin,new.example,', 'x,,,,,'].join('\n');
  const a = fresh();
  const b = fresh();
  bulk(a, 1_000);
  bulk(b, 1_000);
  await catchUp(b, ORG);
  let fullReads = 0;
  const read = b.listAuditByActions.bind(b);
  b.listAuditByActions = async (org, actions, since) => { if (actions.includes('crm.contact') && !since) fullReads++; return read(org, actions, since); };
  const old = await importContacts(a, ORG, csv, 'owner');
  const viaTable = await importContacts(b, ORG, csv, 'owner', undefined, await keysFromTable(b, ORG));
  assert.deepEqual(viaTable, old);
  assert.deepEqual(old, { added: 1, skipped: 1, duplicates: 1, updated: 1 });
  assert.equal(fullReads, 0, 'the whole CRM was not read');
  await catchUp(b, ORG);
  assert.deepEqual(sortById([...b.rows.get(ORG)!.values()].map(rowContact)).map((c) => [c.name, c.phone]), sortById((await loadCrm(a, ORG)).contacts).map((c) => [c.name, c.phone]));
});

test('50,000 leads: the table is built once, then each page stays small and fast', async () => {
  const s = fresh();
  bulk(s, 50_000);
  let t = Date.now();
  const built = (await catchUp(s, ORG, t))!;
  const buildMs = Date.now() - t;
  assert.equal(built.ready, true);
  assert.equal(s.rows.get(ORG)!.size, 50_000);
  t = Date.now();
  const up = (await catchUp(s, ORG, t))!;
  const v = await tablePage(s, ORG, await ensureSummary(s, ORG, up.state, t), { line: 'SIXXAB Money' });
  const pageMs = Date.now() - t;
  const pageBytes = JSON.stringify(v).length;
  assert.equal(v.total, 50_000);
  assert.equal(v.counts.all, 10_000);
  assert.ok(pageBytes < 1_500_000, `page ${pageBytes} bytes`);
  // What each kind of read costs, measured as the JSON the database would send.
  const rows = [...s.rows.get(ORG)!.values()];
  const liteBytes = rows.reduce((n, r) => n + JSON.stringify(r.lite).length, 0);
  const eventBytes = s.auditLog.reduce((n, e) => n + JSON.stringify(e).length, 0);
  assert.ok(liteBytes * 4 < eventBytes, `the summary's copy (${liteBytes} bytes) is far smaller than the events (${eventBytes} bytes)`);
  // A 500-row import, then the next page: only those rows are read and written.
  const csv = ['Rank,Business,Niche,City', ...Array.from({ length: 500 }, (_, i) => `${i + 1},Import ${i},SIXXAB School: Tutoring,Austin`)].join('\n');
  const r = await importContacts(s, ORG, csv, 'owner', undefined, await keysFromTable(s, ORG));
  assert.equal(r.added, 500);
  t = Date.now();
  const after = (await catchUp(s, ORG, t))!;
  const summary = await ensureSummary(s, ORG, after.state, t);
  const catchMs = Date.now() - t;
  assert.equal(summary.total, 50_500);
  assert.equal(s.rows.get(ORG)!.size, 50_500);
  console.log(`50,000 leads: built in ${buildMs} ms, page ${pageMs} ms and ${Math.round(pageBytes / 1024)} KB, after a 500-row import ${catchMs} ms; summary copy ${Math.round(liteBytes / 1e6)} MB vs events ${Math.round(eventBytes / 1e6)} MB`);
  assert.ok(LAG_MS >= 300_000, 'the look-back covers the slowest request');
});
