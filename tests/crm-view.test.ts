// The CRM tab gets one page of the CRM, never every contact: with thousands of imported leads the whole CRM ran past
// the 4.5 MB a hosted function may answer with, so imports and the tab failed. These tests build a 20,000-lead CRM
// from the same kind of rows the prospect files hold and check the page stays small and its counts stay whole.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { DEFAULT_TASK_TYPES } from '../core/policy.js';
import { computeCrm, importContacts, loadCrm, setDealStage } from '../core/crm.js';
import { contactPage, crmPage, crmPageWithin, DEFAULT_CARDS, LIST_PAGE, MAX_VIEW_BYTES, parseCrmQuery, researchMatches, trimActions } from '../core/crm-view.js';
import { BUSINESS_LINES } from '../core/business-line.js';
import type { AuditEvent } from '../core/types.js';

const ORG = '00000000-0000-0000-0000-000000000001';
const LINE_PREFIX = ['AI agency', 'SIXXAB Money', 'SIXXAB Brands', 'SIXXAB School', 'CxO Network'];
const LONG = 'They answer the phone late, lose leads after hours and have no follow-up. '.repeat(6);

/** A lead the way the prospect import files carry it: a niche with its line, and paragraphs of research. */
function lead(i: number, at: string): AuditEvent {
  const line = LINE_PREFIX[i % 5];
  return {
    id: `ev${i}`, orgId: ORG, at, actor: 'owner', action: 'crm.contact', taskId: null,
    detail: {
      summary: `Contact imported: Business ${i}`,
      contact: {
        id: `lead-${String(i).padStart(6, '0')}`, name: `Business ${i}`, company: `Business ${i}`, email: '', phone: '', source: 'other', value: 0, nextStep: '', notes: '',
        rank: (i % 500) + 1, niche: `${line}: Trade ${i % 37}`, city: 'Dallas, TX', website: `business${i}.example.com`, size: '5 to 20 staff', title: '', dealTier: 'Medium', ease: 'Medium',
        whyFit: LONG, pitch: 'CMO and Ads agents', sourceDetail: 'Public business listing', checkFirst: 'Confirm the owner before outreach',
        painPoints: LONG, offer: LONG.slice(0, 300), angle: LONG.slice(0, 300), research: LONG, address: '',
      },
    },
  };
}
const bigCrm = (n: number) => {
  const t0 = Date.parse('2026-12-19T08:00:00Z');
  return computeCrm(Array.from({ length: n }, (_, i) => lead(i, new Date(t0 + i).toISOString())), t0 + n + 1000);
};

test('a 20,000-lead CRM answers with a page well under the hosting limit, with every count whole', () => {
  const crm = bigCrm(20_000);
  const whole = JSON.stringify(crm).length;
  assert.ok(whole > 20_000_000, `the whole CRM is ${whole} bytes, far past 4.5 MB`);
  const t0 = Date.now();
  const v = crmPageWithin(crm, {});
  const size = JSON.stringify(v).length;
  assert.ok(size < MAX_VIEW_BYTES, `the page is ${size} bytes`);
  assert.ok(Date.now() - t0 < 5000, 'built in seconds');
  assert.equal(v.total, 20_000);
  assert.equal(v.counts.all, 20_000);
  assert.equal(v.board.find((b) => b.stage === 'lead')!.count, 20_000);
  assert.equal(v.board.find((b) => b.stage === 'lead')!.cards.length, DEFAULT_CARDS);
  assert.equal(v.list.rows.length, LIST_PAGE);
  assert.equal(v.list.pages, 400);
  assert.ok(v.list.rows.every((c) => c.history.length === 0), 'rows leave the history to the customer page');
  assert.equal(v.actionTotal, crm.nextActions.length, 'every next action is counted');
  assert.ok(v.nextActions.length < 200, 'but only the first of each stage are sent');
  assert.equal(v.issueCount, crm.issues.length);
  assert.ok(v.issues.length <= 20);
  assert.deepEqual(v.lines.map((l) => l.count), [4000, 4000, 4000, 4000, 4000, ...Array(BUSINESS_LINES.length - 5).fill(0)], 'the library, founder, automation, relaunch, modernize, workforce and sector lines have no leads in this board');
  assert.equal(v.impact.researched, 0);
});

test('the page follows the business line, the Contacts filter, the page number and the search', () => {
  const crm = bigCrm(2_000);
  const money = crmPage(crm, { line: 'SIXXAB Money', show: 'all', page: 3 });
  assert.equal(money.counts.all, 400);
  assert.equal(money.board.find((b) => b.stage === 'lead')!.count, 400);
  assert.ok(money.board.flatMap((b) => b.cards).every((c) => c.niche.startsWith('SIXXAB Money')));
  assert.equal(money.list.page, 3);
  assert.equal(money.list.total, 400);
  assert.ok(money.list.rows.every((c) => c.niche.startsWith('SIXXAB Money')));
  const cxo = crmPage(crm, { line: 'SIXXAB CxO' });
  assert.equal(cxo.counts.all, 400, '"CxO Network:" leads are in SIXXAB CxO');
  const found = crmPage(crm, { show: 'all', q: 'business 1234' });
  assert.deepEqual(found.list.rows.map((c) => c.name), ['Business 1234']);
  const past = crmPage(crm, { show: 'all', page: 999 });
  assert.equal(past.list.page, past.list.pages, 'a page past the end shows the last one');
  const won = crmPage(crm, { show: 'won' });
  assert.equal(won.list.total, 0);
  assert.equal(crmPage(crm, { cards: 60 }).board.find((b) => b.stage === 'lead')!.cards.length, 60, 'Show more asks for more cards');
});

test('the query string is read safely', () => {
  const q = parseCrmQuery(new URLSearchParams('line=SIXXAB%20Brands&show=qualified&page=2&cards=50&q=%20roof%20'));
  assert.deepEqual(q, { line: 'SIXXAB Brands', show: 'qualified', page: 2, cards: 50, q: 'roof' });
  const bad = parseCrmQuery(new URLSearchParams('line=Nope&show=drop&page=-4&cards=99999&q=' + 'x'.repeat(200)));
  assert.equal(bad.line, 'all');
  assert.equal(bad.show, 'open');
  assert.equal(bad.page, 1);
  assert.equal(bad.cards, 200);
  assert.equal(bad.q.length, 80);
  for (const l of BUSINESS_LINES) assert.equal(parseCrmQuery(new URLSearchParams({ line: l })).line, l);
});

test('a page of very large records shrinks to fit rather than failing', () => {
  const crm = bigCrm(600);
  const huge = 'x'.repeat(40_000);
  crm.contacts = crm.contacts.map((c) => ({ ...c, research: huge }));
  const v = crmPageWithin(crm, { cards: 200, show: 'all' });
  assert.ok(JSON.stringify(v).length < MAX_VIEW_BYTES);
  assert.ok(v.view.cards < 200);
});

test('next actions: the first of each stage are kept, every one is counted', () => {
  const a = (stage: 'research' | 'qualify', i: number) => ({ key: `${stage}${i}`, rule: 'research', stage, kind: 'agent', title: '', why: '', priority: 1, due: '' }) as never;
  const { kept, byStage } = trimActions([...Array.from({ length: 40 }, (_, i) => a('research', i)), a('qualify', 0)], 15);
  assert.equal(kept.length, 16);
  assert.equal(byStage.research, 40);
  assert.equal(byStage.qualify, 1);
});

test('the customer page gets its contact in full, history included', async () => {
  const store = new MemoryStore({ orgId: ORG, taskTypes: DEFAULT_TASK_TYPES });
  await importContacts(store, ORG, 'Business,Niche\nAcme Roofing,SIXXAB AI: Roofing', 'owner');
  const id = (await loadCrm(store, ORG)).contacts[0].id;
  await setDealStage(store, ORG, id, 'contacted', 'owner');
  const one = contactPage(await loadCrm(store, ORG), id)!;
  assert.equal(one.contact.company || one.contact.name, 'Acme Roofing');
  assert.ok(one.contact.history.length >= 2);
  assert.equal(contactPage(await loadCrm(store, ORG), 'missing'), null);
});

test('research reports are matched on the server, with only the customers each report can go on', () => {
  const crm = bigCrm(5_000);
  const m = researchMatches(crm.contacts, [{ company: 'Business 42', website: 'https://business42.example.com/' }, { company: 'Nobody Here At All' }]);
  assert.equal(m.items[0].autoId, 'lead-000042');
  assert.equal(m.items[0].autoBy, 'website');
  assert.ok(m.items[0].options.includes('lead-000042'));
  assert.ok(m.items[0].options.length <= 25);
  assert.equal(m.items[1].autoId, '');
  assert.ok(m.contacts.length <= 50, 'never every contact');
});
