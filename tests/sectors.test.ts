// The SIXXAB platform standard (core/sectors.ts): every sector platform follows the same process. This test fails the
// build when a sector skips a step that must be done now, so a new platform follows the standard from its first commit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BUSINESS_LINES, businessLineOf } from '../core/business-line.js';
import { LINE_PRESETS } from '../core/oneclick.js';
import { OUTREACH_PRESETS } from '../core/oneclick-outreach.js';
import { PROPERTIES, propertyOf } from '../core/pulse.js';
import { REQUIRED_NOW, SECTORS, SIX_S, STANDARD, sectorOf, sectorOfAction, sixSFor, standardProgress } from '../core/sectors.js';
import { STAGES } from '../core/journey.js';
// @ts-expect-error plain JS build helper
import { CLOSED_TEXT, closedPage } from '../scripts/sector-closed.mjs';

test('the standard has fourteen steps and every sector records each one', () => {
  assert.equal(STANDARD.length, 14);
  assert.equal(new Set(SECTORS.map((s) => s.id)).size, SECTORS.length, 'ids are unique');
  for (const s of SECTORS) {
    assert.deepEqual(Object.keys(s.steps).sort(), STANDARD.map((x) => x.id).sort(), s.id);
    for (const [step, st] of Object.entries(s.steps)) if (st.state !== 'done') assert.ok(st.note && st.note.length > 10, `${s.id} ${step} says why it is not done`);
    for (const step of REQUIRED_NOW) assert.equal(s.steps[step].state, 'done', `${s.id} must have ${step} done`);
  }
});

test('every sector has its CRM line, ads and outreach presets pointing at its own page, and a live dashboard card', () => {
  const sectorProperty = PROPERTIES.find((p) => p.id === 'sectors')!;
  for (const s of SECTORS) {
    assert.ok((BUSINESS_LINES as readonly string[]).includes(s.line), `${s.line} is a CRM line`);
    assert.equal(businessLineOf(`${s.line}: anything`), s.line);
    assert.equal(sectorOf(s.line)?.id, s.id);
    const ad = LINE_PRESETS.find((p) => p.line === s.line);
    const out = OUTREACH_PRESETS.find((p) => p.line === s.line);
    assert.ok(ad && out, `${s.line} has ads and outreach presets`);
    assert.equal(new URL(ad!.landing).pathname, s.path, `${s.line} ads land on its own page`);
    assert.equal(new URL(out!.landing).pathname, s.path, `${s.line} outreach links to its own page`);
    assert.match(ad!.voice, /One founder, ten jobs poster frame/, `${s.line} ads use the poster frame`);
    assert.match(ad!.avoid, /no red arrows/, `${s.line} ads carry no red arrow`);
    assert.ok((sectorProperty.lines as readonly string[]).includes(s.line), `${s.line} counts on the live dashboard`);
    for (const p of s.events) { assert.equal(sectorOfAction(`${p}x`)?.id, s.id); assert.equal(propertyOf(`${p}x`), 'sectors'); }
  }
});

test('every sector has its doc, rules, app, content and tests in the repo', () => {
  for (const s of SECTORS) {
    for (const f of [`docs/${s.id}.md`, `core/${s.id}.ts`, `src/entries/${s.id}.js`, `content/${s.id}`, `tests/${s.id}.test.ts`]) assert.ok(fs.existsSync(f), `${s.id}: ${f}`);
  }
});

test('every closed sector publishes the same "opening soon" early access page in English, Hindi and Marathi, out of search', () => {
  for (const s of SECTORS.filter((x) => x.stage === 'closed')) {
    assert.ok(CLOSED_TEXT[s.id], `${s.id} has closed page text`);
    const html: string = closedPage(s.id);
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.match(html, new RegExp(`${s.name} is opening soon`));
    assert.match(html, /lang="hi"[\s\S]*जल्द शुरू हो रहा है/);
    assert.match(html, /lang="mr"[\s\S]*लवकरच सुरू होत आहे/);
    // Dec 31 (owner's "Add early access"): the only way in is a free sixxab.ai account; the platform itself stays shut.
    assert.match(html, new RegExp(`href="https://sixxab\\.ai/login\\?from=${s.id}"`), `${s.id} links to the early access sign-up`);
    assert.doesNotMatch(html, /not open yet/);
    assert.doesNotMatch(html, /<script|<form/i, 'a closed page runs nothing and collects nothing');
    assert.match(fs.readFileSync(`scripts/build-${s.id}.mjs`, 'utf8'), new RegExp(`closedPage\\('${s.id}'\\)`), `${s.id} build uses the shared page`);
  }
  assert.match(closedPage('health'), /112/, 'the health page gives the emergency number');
});

test('progress counts done steps and lists the open ones with their notes', () => {
  const e = standardProgress(SECTORS.find((s) => s.id === 'estates')!);
  assert.equal(e.total, 14);
  assert.equal(e.done + e.open.length, 14);
  assert.ok(e.open.every((o) => o.note));
});

test('the 6S stages match the SIXXAB journey, and every sector says what it gives at each stage', () => {
  assert.deepEqual(SIX_S.map((x) => [x.key, x.name, x.level]), STAGES.map((x) => [x.key, x.name, x.level]));
  for (const s of SECTORS) {
    assert.ok(s.climbers.length > 5, `${s.id} names who climbs the stages`);
    for (const x of SIX_S) assert.ok((s.sixS[x.key] ?? '').length > 10, `${s.id} ${x.key}`);
  }
  assert.equal(sixSFor(0).key, 'startup');
  assert.equal(sixSFor(9_999).key, 'startup');
  assert.equal(sixSFor(10_000).key, 'struggle');
  assert.equal(sixSFor(250_000).key, 'success');
  assert.equal(sixSFor(10_000_000).key, 'sixxab');
  assert.equal(sixSFor(Number.NaN).key, 'startup');
});
