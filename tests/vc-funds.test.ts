// Fundraising guide: the SIXXAB fund list (39 funds, each with a checked website or none), its filters (generalist
// funds in every sector, global funds in every region), adding a fund to the investor pipeline without opening
// outreach (the 506(b) guard), the founder and partner process, and the static /fundraising page (no inline script,
// escaped, safe external links, no round terms, noindex and out of the sitemap).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MemoryStore } from '../core/store.js';
import { loadRaise, setRound, upsertInvestor } from '../core/raise.js';
import { RAISE_STEPS } from '../core/raise-steps.js';
import {
  FUND_REGIONS, FUND_SECTORS, FUND_STAGES, VC_FUNDS, filterFunds, fundToInvestor, matchesFund, sortedFunds, type Fund,
} from '../core/vc-funds.js';
import { FOUNDER_FLOW, LANE_KEY, PARTNER_FLOW, PARTNER_PRINCIPLES } from '../core/raise-process.js';
import { FUNDRAISING_DESC, FUNDRAISING_PATH, FUNDRAISING_TITLE, filterCss, renderFundraisingPage } from '../src/fundraising-page.js';

const ORG = 'org-fr';
const byId = (id: string) => VC_FUNDS.find((f) => f.id === id) as Fund;

test('the fund list has all 39 funds, unique ids and names, and only known stages, sectors and regions', () => {
  assert.equal(VC_FUNDS.length, 39);
  assert.equal(new Set(VC_FUNDS.map((f) => f.id)).size, 39);
  assert.equal(new Set(VC_FUNDS.map((f) => f.name.toLowerCase())).size, 39);
  for (const f of VC_FUNDS) {
    assert.match(f.id, /^[a-z0-9-]+$/, f.id);
    assert.ok(f.stages.length > 0 && f.stages.every((s) => FUND_STAGES.includes(s)), `${f.id} stages`);
    assert.ok(f.sectors.length > 0 && f.sectors.every((s) => FUND_SECTORS.includes(s)), `${f.id} sectors`);
    assert.ok(f.regions.length > 0 && f.regions.every((r) => FUND_REGIONS.includes(r)), `${f.id} regions`);
    assert.ok(f.focus.length > 10, `${f.id} has a focus line`);
    assert.ok(['matches', 'differs', 'unverified'].includes(f.listed.verdict), `${f.id} verdict`);
  }
});

test('every website is a plain https address, and a fund with no website says how it was checked', () => {
  for (const f of VC_FUNDS) {
    if (f.website === null) {
      assert.equal(f.source, 'directories', `${f.id} without a site cannot be checked on its own site`);
      assert.ok(f.caution, `${f.id} without a site carries a check-first note`);
      continue;
    }
    const u = new URL(f.website);
    assert.equal(u.protocol, 'https:', f.id);
    assert.equal(u.search, '', `${f.id} has no query`);
    assert.equal(u.hash, '', `${f.id} has no fragment`);
    assert.equal(u.username + u.password, '', `${f.id} has no credentials`);
  }
});

test('filters: generalist funds show under every sector, global funds under every region, check-first funds can be hidden', () => {
  const generalist = VC_FUNDS.find((f) => f.sectors.includes('generalist'))!;
  const global = VC_FUNDS.find((f) => f.regions.includes('global'))!;
  assert.ok(generalist && global);
  for (const sector of FUND_SECTORS) assert.ok(matchesFund(generalist, { sector }), `generalist in ${sector}`);
  for (const region of FUND_REGIONS) assert.ok(matchesFund(global, { region }), `global in ${region}`);

  const seedAi = filterFunds({ stage: 'seed', sector: 'ai' });
  assert.ok(seedAi.length > 0);
  for (const f of seedAi) {
    assert.ok(f.stages.includes('seed'));
    assert.ok(f.sectors.includes('ai') || f.sectors.includes('generalist'));
  }
  assert.equal(filterFunds({}).length, 39);
  const clean = filterFunds({ hideCaution: true });
  assert.ok(clean.length < 39 && clean.every((f) => !f.caution));
});

test('the list sorts by name with check-first funds last', () => {
  const s = sortedFunds();
  const firstCaution = s.findIndex((f) => f.caution);
  assert.ok(firstCaution > 0);
  assert.ok(s.slice(firstCaution).every((f) => f.caution), 'no clean fund after the first check-first fund');
  const clean = s.slice(0, firstCaution).map((f) => f.name.toLowerCase());
  assert.deepEqual(clean, [...clean].sort((a, b) => a.localeCompare(b)));
});

test('a fund added to the pipeline is a VC target with no relationship, so 506(b) keeps outreach blocked', async () => {
  const s = new MemoryStore();
  await setRound(s, ORG, { name: 'Pre-seed', instrument: 'safe-post', exemption: '506b', target: 500_000, cap: 6_000_000 }, 'founder');
  const f = byId('conviction');
  const input = fundToInvestor(f);
  assert.equal(input.type, 'vc');
  assert.equal((input as Record<string, unknown>).relationship, undefined, 'no relationship is invented');
  assert.equal((input as Record<string, unknown>).email, undefined, 'no address is invented');
  assert.ok(input.notes.length <= 2000 && input.notes.includes(f.website!));

  const added = await upsertInvestor(s, ORG, input, 'founder');
  let inv = (await loadRaise(s, ORG)).investors.find((i) => i.id === added.id)!;
  assert.equal(inv.stage, 'target');
  assert.equal(inv.canEmail, false);

  // Even with an email address added later, outreach stays blocked until the founder records how they know the fund.
  await upsertInvestor(s, ORG, { ...input, id: added.id, email: 'partner@example.com' }, 'founder');
  inv = (await loadRaise(s, ORG)).investors.find((i) => i.id === added.id)!;
  assert.equal(inv.canEmail, false);
  assert.ok(inv.warnings.some((w) => /506\(b\)/.test(w)));
  await upsertInvestor(s, ORG, { ...input, id: added.id, email: 'partner@example.com', relationship: 'Intro from a portfolio founder' }, 'founder');
  inv = (await loadRaise(s, ORG)).investors.find((i) => i.id === added.id)!;
  assert.equal(inv.canEmail, true);
});

test('a check-first fund carries its caution into the pipeline notes', () => {
  const f = VC_FUNDS.find((x) => x.caution)!;
  assert.match(fundToInvestor(f).notes, /Check first:/);
});

test('the founder and partner flows cover the whole raise and point at real workspace steps', () => {
  const ids = FOUNDER_FLOW.map((s) => s.id);
  for (const want of ['ready', 'materials', 'targets', 'outreach', 'meetings', 'term-sheet', 'diligence', 'close']) assert.ok(ids.includes(want), want);
  const stepIds = new Set(RAISE_STEPS.map((s) => s.id));
  for (const s of [...FOUNDER_FLOW, ...PARTNER_FLOW]) {
    for (const w of s.workspace ?? []) assert.ok(stepIds.has(w), `${s.id} points at workspace step ${w}`);
    for (const l of s.lanes) assert.ok(LANE_KEY[l], `${s.id} lane ${l}`);
    assert.ok(s.does.length > 0 && s.output.length > 0, s.id);
  }
  assert.ok(PARTNER_FLOW.length >= 6);
  assert.ok(PARTNER_PRINCIPLES.some((p) => /not a broker-dealer/.test(p)));
  assert.ok(PARTNER_PRINCIPLES.some((p) => /fee tied to the amount/.test(p)));
});

test('the /fundraising page lists every fund, needs no inline script, and opens fund sites safely', () => {
  const html = renderFundraisingPage({ sxPath: 'M0,0 L1,1 Z' });
  assert.equal(FUNDRAISING_PATH, '/fundraising');
  assert.ok(FUNDRAISING_TITLE.includes('Fundraising') && FUNDRAISING_DESC.length < 200);
  assert.doesNotMatch(html, /<script/i, 'CSP allows no inline script');
  assert.doesNotMatch(html, /\son[a-z]+=/i, 'no inline event handlers');
  assert.equal((html.match(/<li class="fund"/g) ?? []).length, 39);
  for (const f of VC_FUNDS) {
    const name = f.name.replace(/&/g, '&amp;');
    assert.ok(html.includes(name), `${f.id} on the page`);
    if (f.website) assert.ok(html.includes(`href="${f.website}"`), `${f.id} links its site`);
  }
  for (const a of html.match(/<a [^>]*target="_blank"[^>]*>/g) ?? []) assert.match(a, /rel="noopener noreferrer( nofollow)?"/, a);
  for (const id of ['process', 'partners', 'funds', 'fund-list', 'fund-count', 'fund-none', 'hide-caution']) assert.ok(html.includes(`id="${id}"`), id);
  for (const p of PARTNER_PRINCIPLES) assert.ok(html.includes(p.replace(/&/g, '&amp;')), 'partner principle shown');
  assert.ok(html.includes('href="/app?tab=raise"'), 'links into the Fundraising tab');
});

test('the page states no round terms and makes no offer (506(b): no general solicitation)', () => {
  // Fund check sizes are about the funds; everything else on the page must say nothing about a SIXXAB round.
  const html = renderFundraisingPage({ sxPath: 'M0 Z' }).replace(/<style[\s\S]*?<\/style>/, '');
  const text = html.replace(/<ul class="funds"[\s\S]*?<\/ul>/, '').replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(text, /\$\s?\d/, 'no dollar amounts outside the fund cards');
  assert.doesNotMatch(text, /valuation cap|post-money|pre-money|we are raising|invest in sixxab/i);
});

test('filter CSS hides only cards outside the chosen option, and keeps generalist and global funds', () => {
  const css = filterCss();
  for (const s of FUND_STAGES) assert.ok(css.includes(`#st-${s}:checked`), s);
  assert.match(css, /#sc-ai:checked\) \.fund:not\(\[data-sector~="ai"\]\):not\(\[data-sector~="generalist"\]\)/);
  assert.match(css, /#rg-us:checked\) \.fund:not\(\[data-region~="us"\]\):not\(\[data-region~="global"\]\)/);
  assert.ok(css.includes('#hide-caution:checked'));
});

test('the build writes /fundraising with noindex and its own script, and keeps it out of the sitemap', () => {
  const build = fs.readFileSync('scripts/build.mjs', 'utf8');
  assert.match(build, /fundraising: 'src\/entries\/fundraising\.ts'/);
  const line = build.split('\n').find((l) => l.includes("'fundraising.html'"));
  assert.ok(line && line.includes('noindex') && line.includes("asset('src/entries/fundraising.ts')"));
  const sitemap = build.split('\n').find((l) => l.includes("'sitemap.xml'"))!;
  assert.doesNotMatch(sitemap, /fundraising/);
  const entry = fs.readFileSync('src/entries/fundraising.ts', 'utf8');
  assert.doesNotMatch(entry, /innerHTML|eval\(|fetch\(/, 'the page script only counts cards');
});
