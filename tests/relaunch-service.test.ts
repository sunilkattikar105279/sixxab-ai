// SIXXAB Relaunch: the audit-and-relaunch service for existing businesses. Its page stays noindex until launch and
// promises no ranking; its agent drafts only; its business line works in the CRM, one-click ads and one-click outreach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { businessLineOf, BUSINESS_LINES } from '../core/business-line.ts';
import { AGENTS } from '../core/agents.ts';
import { presetFor } from '../core/oneclick.ts';
import { outreachPreset } from '../core/oneclick-outreach.ts';

const html = fs.readFileSync('content/relaunch.html', 'utf8');

test('relaunch page books a call and shows the packages in dollars and rupees', () => {
  assert.match(html, /href="\/appointments\/book"/);
  for (const name of ['Business Audit', 'Relaunch Sprint', 'Grow after relaunch']) assert.ok(html.includes(name), name);
  assert.ok(html.includes('$299') && html.includes('₹9,999') && html.includes('$1,499'));
});

test('relaunch page promises no ranking and claims no results', () => {
  assert.doesNotMatch(html, /guaranteed|we guarantee|#1 on google|page one guaranteed|clients saw|case study/i);
  assert.match(html, /Nobody can honestly promise a ranking/);
});

test('SIXXAB Relaunch is a business line, with Relaunch and SEO as aliases', () => {
  assert.ok((BUSINESS_LINES as readonly string[]).includes('SIXXAB Relaunch'));
  assert.equal(businessLineOf('SIXXAB Relaunch: Plumbing contractor'), 'SIXXAB Relaunch');
  assert.equal(businessLineOf('Relaunch: Dental clinic'), 'SIXXAB Relaunch');
  assert.equal(businessLineOf('SEO: Law firm'), 'SIXXAB Relaunch');
});

test('one-click ads and outreach both have a SIXXAB Relaunch preset that lands on /relaunch', () => {
  assert.equal(presetFor('SIXXAB Relaunch').landing, 'https://sixxab.ai/relaunch');
  assert.equal(outreachPreset('SIXXAB Relaunch').landing, 'https://sixxab.ai/relaunch');
  assert.match(presetFor('SIXXAB Relaunch').avoid, /no ranking guarantees/i);
});

test('the Business Audit and Relaunch agent drafts only: no tool that sends, posts or spends', () => {
  const a = AGENTS.find((x) => x.id === 'relaunch-auditor');
  assert.ok(a, 'agent exists');
  assert.equal(a!.reportsTo, 'cmo');
  for (const t of a!.tools) assert.ok(['recall', 'web_search', 'write_note'].includes(t), t);
  assert.match(a!.instructions, /You never change a website/);
  assert.match(a!.instructions, /80%/);
});

test('the relaunch page and agent name the search terms the service works on', () => {
  for (const t of ['SEO', 'GEO', 'AEO', 'E-E-A-T', 'Local SEO', 'Entity SEO', 'CRO']) assert.ok(html.includes(`<dt>${t}</dt>`), t);
  const a = AGENTS.find((x) => x.id === 'relaunch-auditor')!;
  for (const t of ['GEO', 'AEO', 'local SEO', 'E-E-A-T', 'entity SEO', 'CRO', 'video SEO']) assert.ok(a.instructions.includes(t), t);
});

test('the audit agent scores SEO, GEO and AEO out of 10 and checks the whole site before calling anything missing', () => {
  const a = AGENTS.find((x) => x.id === 'relaunch-auditor')!;
  assert.match(a.instructions, /Score SEO, GEO and AEO each from 1 to 10/);
  assert.match(a.instructions, /never call something missing until you have checked the whole site/);
  assert.match(a.instructions, /PageSpeed Insights/);
  assert.match(html, /SEO, GEO and AEO scores out of 10/);
});
