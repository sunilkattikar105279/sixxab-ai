// The CRM's business-line filter: each lead's niche starts with its SIXXAB line, older prefixes map to the same lines,
// and a lead with no line prefix shows under Other. Counts stay right on a board of thousands of leads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_LINES, BUSINESS_LINES, OTHER_LINE, PLANNED_SECTOR_LINES, businessLineCounts, businessLineOf, inBusinessLine } from '../core/business-line.js';

test('reads the line from the niche prefix', () => {
  assert.equal(businessLineOf('SIXXAB Money: Financial coaching'), 'SIXXAB Money');
  assert.equal(businessLineOf('SIXXAB Brands: skincare and beauty'), 'SIXXAB Brands');
  assert.equal(businessLineOf('SIXXAB School: tutoring and test prep'), 'SIXXAB School');
  assert.equal(businessLineOf('SIXXAB AI: Hiring a dental front office'), 'SIXXAB AI');
  assert.equal(businessLineOf('SIXXAB CxO: New management consulting services'), 'SIXXAB CxO');
  assert.equal(businessLineOf('SIXXAB Library: career coaching'), 'SIXXAB Library');
  assert.equal(businessLineOf('SIXXAB Automation: Roofing contractor'), 'SIXXAB Automation');
  assert.equal(businessLineOf('AI automation: dental clinic'), 'SIXXAB Automation');
  assert.equal(businessLineOf('Sunil Kattikar: executive coach'), 'Sunil Kattikar');
  assert.equal(businessLineOf('sunilkattikar.com: author'), 'Sunil Kattikar');
});

test('older prefixes and odd spacing or case land in the right line', () => {
  assert.equal(businessLineOf('AI agency: Dental'), 'SIXXAB AI');
  assert.equal(businessLineOf('CxO Network: Small consultancy'), 'SIXXAB CxO');
  assert.equal(businessLineOf('  sixxab   cxo : x'), 'SIXXAB CxO');
  assert.equal(businessLineOf('SIXXAB MONEY:Wealth'), 'SIXXAB Money');
});

test('each sector platform has its own line, and the short names mean the same', () => {
  assert.equal(businessLineOf('SIXXAB Estates: construction request'), 'SIXXAB Estates');
  assert.equal(businessLineOf('Estates: builder'), 'SIXXAB Estates');
  assert.equal(businessLineOf('SIXXAB Tech: software agency'), 'SIXXAB Tech');
  assert.equal(businessLineOf('SIXXAB Health: hospital supplier'), 'SIXXAB Health');
  assert.equal(businessLineOf('campus: college'), 'SIXXAB Campus');
  assert.equal(businessLineOf('Tech: SaaS'), OTHER_LINE, 'a bare "Tech" is too common to mean the platform');
  assert.equal(businessLineOf('Health: clinic'), OTHER_LINE, 'a bare "Health" is too common to mean the platform');
});

test('SIXXAB Workforce AI and SIXXAB Local have their own lines', () => {
  assert.equal(businessLineOf('SIXXAB Workforce: Home health agency'), 'SIXXAB Workforce');
  assert.equal(businessLineOf('Workforce AI: staffing firm'), 'SIXXAB Workforce');
  assert.equal(businessLineOf('Autonomous Org: distributor'), 'SIXXAB Workforce');
  assert.equal(businessLineOf('Workforce: staffing agency'), OTHER_LINE, 'a bare "Workforce" is too common to mean the service');
  assert.equal(businessLineOf('SIXXAB Local: housing society'), 'SIXXAB Local');
  assert.equal(businessLineOf('Local: housing society'), 'SIXXAB Local');
});

test('a lead with no line prefix is Other', () => {
  for (const n of ['Roofing', 'Med spa', '', null, undefined, ': no prefix', 'Dental: implants', 'SIXXAB Moneyish: x']) {
    assert.equal(businessLineOf(n), OTHER_LINE, String(n));
  }
});

test('filters and counts a large board', () => {
  const contacts = [
    ...Array.from({ length: 500 }, (_, i) => ({ niche: `SIXXAB Money: firm ${i}` })),
    ...Array.from({ length: 500 }, () => ({ niche: 'AI agency: Dental' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'SIXXAB Brands: food' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'SIXXAB School: tutoring' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'CxO Network: consultancy' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Library: career coaching' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Sunil Kattikar: executive coach' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'AI automation: roofing contractor' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Relaunch: plumbing contractor' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'SIXXAB Estates: buyer request' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Modernization: regional distributor' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Workforce AI: home health agency' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Backed by SIXXAB: honey brand' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Money Algo: trading learners' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'SIXXAB Tech: IT services firm' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'SIXXAB Health: clinic' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Agri: farmer producer organisation' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'SIXXAB Finserv: cooperative bank' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Bazaar: wholesaler' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'SIXXAB Campus: coaching centre' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'SIXXAB Local: housing society' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'SIXXAB Energy: solar installer' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Labs: diagnostic laboratory' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Frieght: freight broker' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'SIXXAB Skills: training company' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Kitchen: restaurant group' })),
    ...Array.from({ length: 500 }, () => ({ niche: 'Junctions: engineering firm' })),
    ...Array.from({ length: 136 }, () => ({ niche: 'Roofing' })),
  ];
  const counts = businessLineCounts(contacts);
  assert.deepEqual(counts.map((r) => r.line), [...BUSINESS_LINES, OTHER_LINE]);
  assert.ok(counts.filter((r) => r.line !== OTHER_LINE).every((r) => r.count === 500));
  assert.equal(counts.at(-1)!.count, 136);
  assert.equal(contacts.filter((c) => inBusinessLine(c, 'SIXXAB CxO')).length, 500);
  assert.equal(contacts.filter((c) => inBusinessLine(c, OTHER_LINE)).length, 136);
  assert.equal(contacts.filter((c) => inBusinessLine(c, ALL_LINES)).length, contacts.length);
});

test('Other is left out of the counts when every lead has a line', () => {
  assert.deepEqual(businessLineCounts([{ niche: 'SIXXAB AI: x' }]).map((r) => r.line), [...BUSINESS_LINES]);
});

test('the six sector projects without a platform page yet are masters too, with the owner\'s spellings', () => {
  for (const l of PLANNED_SECTOR_LINES) assert.ok((BUSINESS_LINES as readonly string[]).includes(l), l);
  assert.equal(businessLineOf('Estate: homebuilder'), 'SIXXAB Estates');
  assert.equal(businessLineOf('Bazzar: importer'), 'SIXXAB Bazaar');
  assert.equal(businessLineOf('Kitchen: ghost kitchen'), 'SIXXAB Kitchens');
  assert.equal(businessLineOf('sixxab junctions: EPC firm'), 'SIXXAB Junction');
  assert.equal(businessLineOf('SIXXAB Freight: 3PL'), 'SIXXAB Freight');
  assert.equal(businessLineOf('SIXXAB Energy: EV charging'), 'SIXXAB Energy');
});

test('SIXXAB Investing has its own line, and its working name Backed by SIXXAB means the same', () => {
  assert.equal(businessLineOf('SIXXAB Investing: Honey brand'), 'SIXXAB Investing');
  assert.equal(businessLineOf('Backed by SIXXAB: Spice brand'), 'SIXXAB Investing');
  assert.equal(businessLineOf('Investing: Skincare brand'), 'SIXXAB Investing');
});

test('SIXXAB Money Algo leads map to their own line', () => {
  for (const n of ['SIXXAB Money Algo: Trading learners group', 'Money Algo: Option traders', 'Algo: Nifty traders']) assert.equal(businessLineOf(n), 'SIXXAB Money Algo', n);
  assert.equal(businessLineOf('SIXXAB Money: Budget learners'), 'SIXXAB Money');
});
