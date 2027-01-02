// Browser end-to-end checks against the local preview (node scripts/dev-server.mjs 4173).
// Usage: node tests/e2e.mjs [baseUrl] [screenshotDir]
// Supabase and the API are mocked at the network layer so the UI flows can be checked without real services.
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:4173';
const SHOTS = process.argv[3] || '/tmp/sixxab-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (e) {
    results.push(['FAIL', name, e.message.split('\n')[0]]);
    // On a failure, print the whole error and what each open page showed, and keep a screenshot, so CI logs say why.
    console.log(`--- ${name}\n${e.message.split('\n').slice(0, 25).join('\n')}`);
    const slug = name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40);
    let n = 0;
    for (const ctx of browser.contexts()) {
      for (const page of ctx.pages()) {
        n += 1;
        const text = await page.locator('body').innerText({ timeout: 2000 }).catch(() => '');
        console.log(`page ${n}: ${page.url()}\n${text.slice(0, 1500)}`);
        await page.screenshot({ path: `${SHOTS}/FAIL-${slug}-${n}.png`, fullPage: true }).catch(() => {});
      }
      await ctx.close().catch(() => {});
    }
  }
};

const browser = await chromium.launch();

// ---------- landing ----------
await check('landing renders, hydrates without errors, and its controls work', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/cloudfront\.net|fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().innerText(), /Every customer answered\.\s+Every deal followed up\.\s+Your business, run by AI\.\s+You approve every move\./);
  assert.equal(await page.locator('header video').count(), 0, 'hero background is a still image');
  await page.screenshot({ path: `${SHOTS}/landing-hero.png` });
  // The hero leads to the free trial and the free audit; the stage buttons lead to sign-in; the page talks about businesses
  assert.equal(await page.getByRole('link', { name: 'Start free 14-day trial' }).first().getAttribute('href'), '/login?next=trial');
  assert.equal(await page.getByRole('link', { name: 'Get your free AI audit' }).first().getAttribute('href'), '/audit');
  // Contact: every channel tile, and the chat tile opens Zabby
  await page.locator('#contact').scrollIntoViewIfNeeded();
  for (const name of ['Chat with us now', 'Email', 'Book a strategy call', 'Instagram', 'LinkedIn', 'YouTube']) await page.locator('#contact').getByText(name, { exact: true }).first().waitFor();
  assert.equal(await page.locator('#contact form[action="/audit"] input[name="site"]').count(), 1);
  assert.equal(await page.getByRole('link', { name: /Start my business/ }).first().getAttribute('href'), '/login?next=start');
  assert.equal(await page.getByRole('link', { name: /Run my business/ }).first().getAttribute('href'), '/login?next=run');
  assert.ok(!/\bcompan(y|ies)\b/i.test(await page.locator('body').innerText()), 'no "company" left on the page');
  // Investor relations link
  assert.equal(await page.getByRole('link', { name: 'Investors' }).first().getAttribute('href'), '/investors');
  // Pricing
  await page.getByText('$20,000').first().waitFor();
  // Links
  assert.equal(await page.getByRole('link', { name: 'Log in' }).first().getAttribute('href'), '/login');
  await page.locator('#pricing').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/landing-pricing.png` });
  await page.locator('#begin').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/landing-booking.png` });
  assert.deepEqual(errors, []);
  await ctx.close();
});

await check('investor page tells the story without offering terms', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.route(/cloudfront\.net|fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(BASE + '/investors', { waitUntil: 'networkidle' });
  const text = await page.locator('body').innerText();
  assert.match(text, /The autonomous business platform for founders/);
  assert.match(text, /not an offer to sell/);
  assert.ok(!/valuation|pre-money|\$100,000|equity|invest now/i.test(text), 'no round terms on a public page');
  assert.match(await page.getByRole('link', { name: 'Request the deck' }).last().getAttribute('href'), /^mailto:/);
  const overflow = await page.setViewportSize({ width: 390, height: 844 }).then(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
  assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
  await ctx.close();
});

await check('landing works on a phone, menu opens', async () => {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  await page.route(/cloudfront\.net|fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
  await page.screenshot({ path: `${SHOTS}/phone-hero.png` });
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Partners' }).last().waitFor();
  await page.screenshot({ path: `${SHOTS}/phone-menu.png` });
  await ctx.close();
});

// ---------- login + app with mocked services ----------
const MOCK = 'https://mock-project.supabase.co';
const PULSE = JSON.parse(fs.readFileSync(new URL('./fixtures/pulse.json', import.meta.url), 'utf8'));
// A plan card by its own heading: "Everything in Growth" on the Agency card also contains the word Growth.
// The CRM and Marketing tabs fold their panels; open one the way an owner would, by its title, unless it is open.
const openFold = async (page, id) => {
  const fold = page.locator(`#${id}`);
  if (!(await fold.evaluate((el) => el.open))) await fold.locator(':scope > summary').click();
};

// GET /api/crm answers with one page of the CRM (core/crm-view.ts). The mocks build that page from a contact list the same
// way: counts over every contact, the board's first cards per stage, one page of the Contacts list.
const CRM_STAGES = ['lead', 'contacted', 'qualified', 'proposal', 'won', 'lost'];
const CRM_LINES = ['SIXXAB AI', 'SIXXAB Money', 'SIXXAB Brands', 'SIXXAB School', 'SIXXAB CxO'];
const LINE_ALIAS = { 'ai agency': 'SIXXAB AI', 'cxo network': 'SIXXAB CxO', ...Object.fromEntries(CRM_LINES.map((l) => [l.toLowerCase(), l])) };
const lineOf = (niche) => { const s = String(niche ?? ''); const i = s.indexOf(':'); return i < 1 ? 'Other' : LINE_ALIAS[s.slice(0, i).trim().replace(/\s+/g, ' ').toLowerCase()] ?? 'Other'; };
function crmPageMock(base, url) {
  const p = new URL(url).searchParams;
  const all = base.contacts ?? [];
  const line = p.get('line') || 'all';
  const show = p.get('show') || 'open';
  const cards = Number(p.get('cards') || 25);
  const q = (p.get('q') || '').toLowerCase();
  const inLine = line === 'all' ? all : all.filter((c) => lineOf(c.niche) === line);
  const isOpen = (c) => !['won', 'lost'].includes(c.stage);
  const listed = inLine.filter((c) => (show === 'open' ? isOpen(c) : show === 'all' ? true : show === 'researched' ? !!c.researchReport : c.stage === show)).filter((c) => !q || `${c.name} ${c.company ?? ''}`.toLowerCase().includes(q));
  const pages = Math.max(1, Math.ceil(listed.length / 50));
  const page = Math.min(Number(p.get('page') || 1), pages);
  const stages = Object.fromEntries(CRM_STAGES.map((s) => [s, inLine.filter((c) => c.stage === s).length]));
  const lineCounts = CRM_LINES.map((l) => ({ line: l, count: all.filter((c) => lineOf(c.niche) === l).length }));
  const other = all.filter((c) => lineOf(c.niche) === 'Other').length;
  const totals0 = { leads30: 0, open: 0, won: 0, wonValue: 0, lost: 0, winRate: null };
  const { contacts: _drop, ...rest } = base;
  return {
    flowOrg: { skipped: {} }, flowCounts: {}, nextActions: [], icps: [], prospectBatches: [], issues: [], ...rest,
    total: all.length, lines: other ? [...lineCounts, { line: 'Other', count: other }] : lineCounts,
    view: { line, show, page, cards, q },
    counts: { open: inLine.filter(isOpen).length, all: inLine.length, researched: inLine.filter((c) => c.researchReport).length, stages },
    board: CRM_STAGES.map((s) => { const l = inLine.filter((c) => c.stage === s); return { stage: s, count: l.length, cards: l.slice(0, cards) }; }),
    list: { rows: listed.slice((page - 1) * 50, page * 50), total: listed.length, page, pages },
    related: [], actionTotal: (base.nextActions ?? []).length, actionsByStage: {}, issueCount: 0,
    impact: { researched: 0, imported: 0, detailsCopied: 0, proposals: 0, scored: 0, workNow: 0, waiting: 0, agentRunsSaved: 0 },
    origin: { inbound: totals0, outbound: totals0, inboundBySource: [] },
    reviewGoal: all.some(isOpen) ? 'Run the weekly pipeline review.' : '',
    picks: { unscored: [], toSequence: [] },
  };
}
const planCard = (page, name, extra = '') => page.locator(`.mk-plan${extra}`).filter({ has: page.getByRole('heading', { name, exact: true }) });
async function mockServices(ctx, state) {
  await ctx.route(/cloudfront\.net|fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.route('**/api/config', (r) => r.fulfill({ json: { supabaseUrl: MOCK, supabaseAnonKey: 'anon', bookingUrl: 'https://calendar.app.google/test', contactEmail: 'x@y.z' } }));
  await ctx.route(`${MOCK}/auth/v1/**`, async (r) => {
    const url = r.request().url();
    const body = r.request().postDataJSON?.() ?? {};
    if (url.includes('/otp')) { state.otp.push(body); return r.fulfill({ json: {} }); }
    if (url.includes('/verify')) {
      if (body.token !== '123456') return r.fulfill({ status: 403, json: { msg: 'Token has expired or is invalid' } });
      return r.fulfill({ json: { access_token: 'at', refresh_token: 'rt', expires_in: 3600, user: { id: 'u1', email: body.email, phone: body.phone } } });
    }
    if (url.includes('/logout')) return r.fulfill({ status: 204, body: '' });
    return r.fulfill({ json: { id: 'u1', email: 'founder@acme.com' } });
  });
  await ctx.route('**/api/briefing', (r) => r.fulfill({ json: { briefing: { summary: '2 actions done, 1 waiting on you.', shipped: ['Save note: Launch plan'], needsYou: ['Approve: Post on linkedin'], learned: [] } } }));
  await ctx.route('**/api/approvals', async (r) => {
    if (r.request().method() === 'POST') { state.decisions.push(r.request().postDataJSON()); state.pending = []; return r.fulfill({ json: { task: {}, nextApproval: null, promotion: null } }); }
    return r.fulfill({ json: { approvals: state.pending } });
  });
  await ctx.route('**/api/agents', async (r) => {
    if (r.request().method() === 'POST') {
      const body = r.request().postDataJSON();
      if (body.goal) return r.fulfill({ json: { parentId: 'p1', steps: [{ taskId: 't1', agentId: 'strategy-coach', goal: 'Write launch plan', status: 'planned' }, { taskId: 't2', agentId: 'social-poster', goal: 'Announce', status: 'planned' }] } });
      state.ran = [...(state.ran ?? []), body.taskId];
      return r.fulfill({ json: body.taskId === 't1' ? { status: 'done', output: 'Plan saved.', queued: 0 } : { status: 'done', output: 'Post queued.', queued: 1 } });
    }
    return r.fulfill({ json: { agents: [{ id: 'cmo', name: 'CMO agent', layer: 'cxo', job: 'Owns marketing' }], taskTypes: [{ key: 'publish_post', label: 'Publish a social post', level: 2, maxLevel: 3 }], progress: [{ taskType: 'publish_post', level: 2, maxLevel: 3, streak: 12, needed: 15, proposal: null }], cost: { last30Days: { costUsd: 0.42, tasks: 6, avgPerTaskUsd: 0.07, inputTokens: 120000, outputTokens: 18000 }, byAgent: [{ agentId: 'social-poster', costUsd: 0.3, tasks: 4 }] }, tasks: state.leftover ?? [] } });
  });
  await ctx.route('**/api/me', (r) => r.fulfill({ json: { label: 'x', admin: Boolean(state.admin) } }));
  await ctx.route('**/api/governance', async (r) => {
    if (!state.admin) return r.fulfill({ status: 403, json: { error: 'Admins only' } });
    if (r.request().method() === 'POST') {
      const b = r.request().postDataJSON(); (state.govPosts = state.govPosts ?? []).push(b);
      return r.fulfill({ json: b.action === 'review' ? { taskId: 'rv1', status: 'done', output: 'CFO review: Radhakrishna Ortho margin is thin.' } : { fixedCosts: b.fixedCosts } });
    }
    const governance = {
      generatedAt: new Date().toISOString(),
      agents: [
        { id: 'audit-log', name: 'Audit Log', group: 'Always on', layer: 'core', job: 'Every action', runs: 0, lastRunAt: null, proven: true, evidence: '120 actions recorded', proofGoal: null },
        { id: 'ceo', name: 'CEO agent', group: 'S1 Startup', layer: 'cxo', job: 'Weekly review', runs: 0, lastRunAt: null, proven: false, evidence: 'No finished task yet', proofGoal: 'Proof run. Weekly review.' },
      ],
      status: { overall: 'amber', checks: [{ key: 'model', label: 'AI model', state: 'green', detail: 'Configured' }, { key: 'failures', label: 'Failed actions, last 24 hours', state: 'amber', detail: '1 failed' }] },
      journey: { businesses: 2, byStage: { startup: 2, struggle: 0, scale: 0, success: 0, significance: 0, sixxab: 0 }, onboarded: 1, stepsDone: 4, stepsTotal: 42, pendingApprovals: 1, oldestApprovalHours: 5,
        businessesList: [{ orgId: 'o1', name: 'SIXXAB AI', stage: 'startup', onboarded: true, stepsDone: 4, pending: 1 }, { orgId: 'o2', name: 'Radhakrishna Ortho', stage: 'startup', onboarded: false, stepsDone: 0, pending: 0 }] },
      workflows: { tasks7d: { done: 5 }, delivered7d: 2, failed7d: 1 },
      integrations: [{ tool: 'reply_comment', sent: 1, recorded: 0, failed: 1, lastError: 'LinkedIn reply failed: Bad request' }],
      data: { counts: { orgs: 2, tasks: 30 } },
      security: { healthcareBusinesses: 1, controls: [{ key: 'rls', label: 'Row-level security on workspace tables', ok: true, detail: '9 tables' }], recentChanges: [] },
      code: { files: 52, lines: 5285, tests: 72, e2e: 9, apiRoutes: 15 }, pipeline: { env: 'production', sha: 'abcdef1234', message: 'feat: governance' },
      cost: { modelUsd30d: 1.25, fixedMonthlyUsd: 80, totalMonthlyUsd: 81.25, fixedCosts: { Vercel: 20 }, inrPerUsd: 85,
        byBusiness: [{ orgId: 'o2', name: 'Radhakrishna Ortho', plan: { name: 'Pilot', monthlyFee: 8500, currency: 'INR' }, modelUsd: 0.25, fixedUsd: 16, costUsd: 16.25, revenueUsd: 100, marginUsd: 83.75 }] },
    };
    return r.fulfill({ json: { governance, reviewers: [{ id: 'cto', title: 'Architecture review' }, { id: 'cfo', title: 'Tech cost review' }] } });
  });
  await ctx.route('**/api/billing', async (r) => {
    if (!state.admin) return r.fulfill({ status: 403, json: { error: 'Admins only' } });
    state.billing = state.billing ?? { plan: null, invoices: [] };
    if (r.request().method() === 'POST') {
      const b = r.request().postDataJSON(); (state.billPosts = state.billPosts ?? []).push(b);
      if (b.action === 'plan') state.billing.plan = { name: b.name, monthlyFee: Number(b.monthlyFee), currency: b.currency };
      if (b.action === 'draft') state.billing.invoices = [{ id: 'i1', number: 'SIX-202611-ORTHO1', period: b.period, currency: 'INR', lines: [{ description: 'Pilot plan', amount: 8500 }], total: 8500, status: 'draft', createdAt: new Date().toISOString(), sentAt: null, paidAt: null }];
      if (b.action === 'status') state.billing.invoices[0].status = b.status;
      return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({ json: { businesses: [{ orgId: 'o2', name: 'Radhakrishna Ortho', location: 'Tasgaon', plan: state.billing.plan, invoices: state.billing.invoices }] } });
  });
  await ctx.route('**/api/admin', async (r) => {
    if (!state.admin) return r.fulfill({ status: 403, json: { error: 'Admins only' } });
    if (r.request().method() === 'POST') { (state.adminPosts = state.adminPosts ?? []).push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); }
    return r.fulfill({ json: { orgs: state.admin } });
  });
  // The live dashboard: built from the 42 prospect import files with nothing else recorded (tests/fixtures/pulse.json).
  await ctx.route('**/api/pulse', (r) => {
    if (!state.admin) return r.fulfill({ status: 403, json: { error: 'Admins only' } });
    state.pulseCalls = (state.pulseCalls ?? 0) + 1;
    return r.fulfill({ json: state.pulse ?? PULSE });
  });
  await ctx.route('**/api/feedback', async (r) => { (state.feedback = state.feedback ?? []).push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); });
  await ctx.route('**/api/journey', async (r) => {
    const onboarded = Boolean(state.profile);
    state.journeyDone = state.journeyDone ?? [];
    if (r.request().method() === 'POST') {
      const b = r.request().postDataJSON();
      (state.journeyPosts = state.journeyPosts ?? []).push(b);
      if (b.action === 'complete') state.journeyDone.push(b.step);
      if (b.action === 'revenue') state.revenue = [{ month: b.month, amount: Number(b.amount), currency: 'INR' }];
    }
    const step = (id, title, agentId, hard) => {
      const done = id === 'onboard' ? onboarded : state.journeyDone.includes(id);
      const blocked = hard && !(hard === 'onboard' ? onboarded : state.journeyDone.includes(hard));
      return { id, stage: 'Start', title, summary: `${title} summary`, agentId, agents: 'Agent', ownerDecides: 'You decide', output: 'Output', goal: `${title} goal`,
        status: done ? 'done' : blocked ? 'blocked' : 'ready', blockedBy: blocked ? [hard === 'onboard' ? 'Onboard' : 'Diagnose'] : [], warnings: id === 'diagnose' && !state.revenue ? ['Record last month\u2019s revenue'] : [], doneAt: done ? new Date().toISOString() : null };
    };
    const journey = {
      stage: { key: 'struggle', name: 'Struggle', head: 'Start', level: '$10K', opensAt: 'a $10K month', summary: '$10K months, building to $50K', live: true },
      nextGate: 'Next gate: the Scale level.',
      stages: [{ key: 'startup', name: 'Startup', head: 'Start', level: '$0', opensAt: 'Day one', summary: '', live: true }, { key: 'struggle', name: 'Struggle', head: 'Start', level: '$10K', opensAt: 'a $10K month', summary: '', live: true }, { key: 'scale', name: 'Scale', head: 'Scale', level: '$50K', opensAt: 'a $50K month', summary: '', live: true }],
      steps: [step('onboard', 'Onboard', null, null), step('diagnose', 'Diagnose', 'health-check', 'onboard'), step('restart', 'Restart', 'niche-offer', 'diagnose')],
      revenue: { currency: 'INR', months: state.revenue ?? [], bestRecentMonthUsd: state.revenue ? 5294 : 0, last12Usd: state.revenue ? 5294 : 0, inrPerUsd: 85 },
      milestones: [{ key: 'profile_saved', title: 'Business profile saved', reachedAt: onboarded ? new Date().toISOString() : null }, { key: 'first_customer', title: 'First paying customer', reachedAt: null }],
    };
    return r.fulfill({ json: { journey } });
  });
  await ctx.route('**/api/profile', async (r) => {
    const sections = [
      { title: 'Basics', fields: [{ key: 'name', label: 'Business name', kind: 'text', required: true }, { key: 'industry', label: 'Industry', kind: 'choice', options: ['Healthcare: hospital or clinic', 'Technology or software'] }] },
      { title: 'Offer', fields: [{ key: 'offer', label: 'What you sell', kind: 'long', required: true }, { key: 'revenueMonthly', label: 'Revenue last month', kind: 'number' }] },
    ];
    const completeness = () => ({ percent: state.profile ? 75 : 0, missing: state.profile ? ['Revenue last month'] : ['Business name'] });
    if (r.request().method() === 'POST') { state.profile = r.request().postDataJSON(); return r.fulfill({ json: { profile: state.profile, completeness: completeness() } }); }
    return r.fulfill({ json: { profile: state.profile ?? null, sections, completeness: completeness() } });
  });
  await ctx.route('**/api/activity', (r) => r.fulfill({ json: { events: [{ id: 'e1', at: new Date().toISOString(), actor: 'social-poster', action: 'approval.requested', detail: { summary: 'Post on linkedin' } }, { id: 'e2', at: new Date().toISOString(), actor: 'social-poster', action: 'tool.executed', detail: { tool: 'publish_post', summary: 'Post on linkedin', result: 'Posted on LinkedIn: https://www.linkedin.com/feed/update/urn:li:share:1' } }] } }));
}

await check('email sign-in: wrong code is refused, right code opens the workspace', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const state = { otp: [], decisions: [], pending: [] };
  await mockServices(ctx, state);
  const page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.screenshot({ path: `${SHOTS}/login-email.png` });
  await page.getByLabel('Email', { exact: true }).fill('not-an-email');
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByText('Enter a valid email address.').waitFor();
  await page.getByLabel('Email', { exact: true }).fill('Founder@Acme.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Sign-in code').waitFor();
  assert.equal(state.otp[0].email, 'founder@acme.com');
  await page.getByLabel('Sign-in code').fill('000000');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText(/wrong or has expired/).waitFor();
  await page.getByLabel('Sign-in code').fill('123456');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/app');
  await page.getByText('Your steps').waitFor();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByText('What should your business get done?').waitFor();
  await page.screenshot({ path: `${SHOTS}/app-today.png` });
  await ctx.close();
});

await check('mobile sign-in sends an E.164 number by SMS', async () => {
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  const state = { otp: [], decisions: [], pending: [] };
  await mockServices(ctx, state);
  const page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.getByRole('tab', { name: 'Mobile' }).click();
  await page.getByLabel('Country code').selectOption({ label: 'India +91' });
  await page.getByLabel('Mobile number').fill('086000 20434');
  await page.screenshot({ path: `${SHOTS}/login-mobile-phone.png` });
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Sign-in code').waitFor();
  assert.equal(state.otp[0].phone, '+918600020434');
  await page.getByLabel('Sign-in code').fill('123456');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/app');
  await ctx.close();
});

await check('workspace: run a goal, edit and approve, see agents and activity', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const state = { otp: [], decisions: [], pending: [{ id: 'a1', orgId: 'o', taskId: 't', kind: 'approve', taskType: 'publish_post', summary: 'Post on linkedin: "We are live"', proposed: { network: 'linkedin', text: 'We are live' }, status: 'pending', createdAt: new Date().toISOString() }] };
  await mockServices(ctx, state);
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'founder@acme.com' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/app');
  await page.getByText('Start your business on SIXXAB').waitFor();
  await page.getByLabel(/Business name/).fill('SIXXAB AI');
  await page.getByLabel('Industry').selectOption('Technology or software');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel(/What you sell/).fill('AI agents that run your business');
  await page.getByRole('button', { name: 'Save profile' }).click();
  assert.equal(state.profile.name, 'SIXXAB AI');
  assert.equal(state.profile.industry, 'Technology or software');
  // Journey: onboarding done unlocks Diagnose; Restart stays blocked until Diagnose is done
  await page.getByText('Milestone reached:').waitFor();
  await page.getByText('Finish first: Diagnose').waitFor();
  await page.getByText('Record last month\u2019s revenue').waitFor();
  await page.screenshot({ path: `${SHOTS}/app-journey.png`, fullPage: true });
  await page.getByRole('button', { name: 'Mark done' }).first().click();
  await page.getByText('Finish first: Diagnose').waitFor({ state: 'detached' });
  assert.deepEqual(state.journeyPosts.at(-1), { action: 'complete', step: 'diagnose' });
  await page.getByLabel(/Revenue \(INR\)/).fill('450000');
  await page.getByRole('button', { name: 'Save revenue' }).click();
  await page.getByText('₹4,50,000').waitFor();
  await page.getByText('(at ₹85 per $)').waitFor();
  assert.equal(state.journeyPosts.at(-1).action, 'revenue');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByText('About your business').waitFor();
  await page.getByText('Profile 75% complete').waitFor();
  await page.getByLabel('Goal').fill('Plan our launch week');
  await page.getByRole('button', { name: 'Hand it to the agents' }).click();
  await page.getByText('Plan saved.').waitFor();
  await page.getByText('Post queued.').waitFor();
  assert.deepEqual(state.ran, ['t1', 't2'], 'each step runs as its own request, in order');
  // Feedback on a result goes back to the agent
  await page.getByRole('button', { name: 'Needs work' }).first().click();
  await page.getByPlaceholder('What should change next time?').fill('Shorter, and mention Tasgaon');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByText('Thanks. The agent will use this next time.').waitFor();
  assert.deepEqual(state.feedback[0], { taskId: 't1', rating: 'down', reason: 'Shorter, and mention Tasgaon' });
  await page.getByRole('button', { name: /Review 1 item waiting for your yes/ }).waitFor();
  await page.getByRole('button', { name: /^Approvals/ }).click();
  await page.getByLabel('text').fill('We are live! Book a call at sixxab.ai');
  await page.getByRole('button', { name: 'Approve with my edits' }).click();
  await page.getByText('All clear').waitFor();
  assert.equal(state.decisions[0].approved, true);
  assert.equal(state.decisions[0].edited.text, 'We are live! Book a call at sixxab.ai');
  await page.getByRole('button', { name: 'Agents' }).click();
  await page.getByText('12 of 15 approvals with no edits').waitFor();
  await page.getByRole('heading', { name: 'Cost' }).waitFor();
  await page.getByText('$0.420').waitFor();
  assert.equal(await page.getByText('Businesses and workflows').count(), 0, 'admin panel hidden for non-admins');
  assert.equal(await page.getByRole('button', { name: 'Governance' }).count(), 0, 'Governance tab hidden for non-admins');
  await page.getByText('L2 Approve').waitFor();
  await page.screenshot({ path: `${SHOTS}/app-agents.png` });
  await page.getByRole('button', { name: 'Activity' }).click();
  await page.getByText(/approval requested/).waitFor();
  const receipt = page.getByRole('link', { name: 'https://www.linkedin.com/feed/update/urn:li:share:1' });
  await receipt.waitFor();
  if ((await receipt.getAttribute('rel')) !== 'noopener noreferrer') throw new Error('receipt link must open safely in a new tab');
  await ctx.close();
});

await check('planned steps that never ran can be continued from the Today tab', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const now = Date.now();
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'SIXXAB AI', offer: 'Agents' }, leftover: [
    { id: 't2', agentId: 'social-poster', goal: 'Announce', status: 'planned', createdAt: new Date(now + 1000).toISOString() },
    { id: 't1', agentId: 'strategy-coach', goal: 'Write launch plan', status: 'planned', createdAt: new Date(now).toISOString() },
    { id: 'p', agentId: 'founder-orchestrator', goal: 'Launch', status: 'running', createdAt: new Date(now - 1000).toISOString() },
  ] };
  await mockServices(ctx, state);
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'founder@acme.com' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/app');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByText("2 planned steps from an earlier goal haven't run yet.").waitFor();
  state.leftover = [];
  await page.getByRole('button', { name: 'Run all 2 now' }).click();
  await page.getByText('Post queued.').waitFor();
  assert.deepEqual(state.ran, ['t1', 't2'], 'oldest step first');
  await ctx.close();
});

await check('a sign-in link works only in the browser that asked for it', async () => {
  const LINK = '/app?go=cxo#access_token=at&refresh_token=rt&expires_in=3600';
  const stranger = await browser.newContext();
  await mockServices(stranger, { otp: [], decisions: [], pending: [] });
  await stranger.route('**/auth/v1/user', (r) => r.fulfill({ json: { id: 'u1', email: 'me@x.com' } }));
  const p1 = await stranger.newPage();
  await p1.goto(BASE + LINK);
  await p1.waitForURL('**/login?next=cxo');
  await p1.getByText('Sign-in links only work in the browser that asked for them').waitFor();
  assert.equal(await p1.evaluate(() => localStorage.getItem('sixxab.session')), null);
  await p1.getByLabel('Email', { exact: true }).fill('Me@x.com');
  await p1.getByRole('button', { name: 'Send code' }).click();
  await p1.getByText('We emailed a sign-in code').waitFor();
  const p2 = await stranger.newPage(); // the link from that email, opened in a new tab
  await p2.goto(BASE + LINK);
  await p2.waitForURL((u) => u.pathname === '/cxo');
  assert.equal(await p2.evaluate(() => JSON.parse(localStorage.getItem('sixxab.session')).user.email), 'me@x.com');
  await stranger.close();
});

await check('signed-out visitor is sent from /app to /login', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.route(/fonts\./, (r) => r.abort());
  await page.goto(BASE + '/app');
  await page.waitForURL('**/login');
  await ctx.close();
});

await check('Live dashboard: admins see every property with four color-coded trackers, the journey per property, and honest gaps', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  // One failing post and a waiting approval on top of the import-file fixture, so the red and amber signs show too.
  const pulse = structuredClone(PULSE);
  const plat = pulse.properties.find((p) => p.id === 'platform');
  plat.signs.business = { state: 'bad', value: '1 post out this week', detail: '1 post failed. 0 posts scheduled, 0 lead forms this week.' };
  plat.signs.workflow = { state: 'warn', value: '2 approvals waiting', detail: '0 agent tasks done today, 0 running.' };
  pulse.workflows.approvalsPending = 2;
  pulse.feed = [{ at: pulse.generatedAt, tracker: 'business', property: 'platform', text: 'The LinkedIn post did not go out: token expired' }];
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'SIXXAB AI', offer: 'Agents' }, admin: [], pulse };
  await mockServices(ctx, state);
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'sunil.kattikar@gmail.com' } })));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/app?tab=live');
  await page.getByRole('heading', { name: 'Live business dashboard' }).waitFor();
  const props = page.locator('.pl-prop');
  assert.equal(await props.count(), 5, 'five properties');
  for (const site of ['sixxab.ai', 'brands.sixxab.ai', 'money.sixxab.com', 'school.sixxab.com', 'sunilkattikar.com']) await props.filter({ hasText: site }).first().waitFor();
  // Every property card has the four trackers, each with a sign that has a word, not color alone
  for (let i = 0; i < 5; i += 1) {
    const card = props.nth(i);
    for (const t of ['Customer', 'Business', 'Finance', 'Workflow']) assert.equal(await card.locator('.trk', { hasText: t }).count(), 1, `${t} tracker on card ${i}`);
    assert.equal(await card.locator('.sign').count(), 4);
  }
  const lib = props.filter({ hasText: 'sunilkattikar.com' });
  assert.equal(await lib.locator('.sign-none').count(), 4, 'the library has no data source on any tracker');
  assert.equal(await props.filter({ hasText: 'sixxab.ai' }).first().locator('.sign-bad', { hasText: 'Failing' }).count(), 1);
  assert.equal(await props.filter({ hasText: 'sixxab.ai' }).first().locator('.pl-signs li', { hasText: 'Workflow' }).locator('.sign-warn', { hasText: 'Needs you' }).count(), 1);
  assert.equal(await props.filter({ hasText: 'sixxab.ai' }).first().locator('.pl-signs li', { hasText: 'Finance' }).locator('.sign-warn').count(), 1, 'no payment provider connected yet, so finance waits on the owner');
  // Journey: all properties first, then one property's own funnel
  const prospects = page.locator('.pl-frow', { hasText: 'Prospects' }).locator('.pl-fval');
  assert.match(await prospects.innerText(), /^19,966/);
  await page.getByRole('group', { name: 'Property' }).getByRole('button', { name: 'money.sixxab.com' }).click();
  assert.match(await prospects.innerText(), /^4,895/);
  assert.equal(await page.locator('.pl-frow', { hasText: 'Paying' }).locator('.pl-fnone').count(), 1, 'Money has no payment source, so Paying says so');
  await page.getByText('The LinkedIn post did not go out: token expired').waitFor();
  await page.getByText('Where the numbers come from').waitFor();
  assert.ok(await page.locator('.src-none').count() >= 2, 'sources with no data are listed as such');
  assert.equal(await page.locator('.pl-multiple').count(), 4, 'new prospects per day for the four properties with CRM lines');
  await page.getByRole('button', { name: 'Refresh now' }).click();
  await page.waitForFunction(() => document.querySelector('.pl-live')?.textContent?.includes('Live'));
  assert.ok(state.pulseCalls >= 2, 'Refresh now asks again');
  await page.screenshot({ path: `${SHOTS}/live-dashboard.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${SHOTS}/live-dashboard-phone.png`, fullPage: true });
  assert.deepEqual(errors, []);
  await ctx.close();
  // Not an admin: no Live tab
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await mockServices(ctx2, { otp: [], decisions: [], pending: [], profile: { name: 'Acme' } });
  await ctx2.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'founder@acme.com' } })));
  const p2 = await ctx2.newPage();
  await p2.goto(BASE + '/app');
  await p2.getByRole('button', { name: 'Journey', exact: true }).waitFor();
  assert.equal(await p2.getByRole('button', { name: 'Live', exact: true }).count(), 0, 'Live tab hidden for non-admins');
  await ctx2.close();
});

await check('admin assigns each business its own n8n workflow', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'SIXXAB AI', offer: 'Agents' }, admin: [{ orgId: 'org-ortho-1234', name: 'Radhakrishna Ortho', path: null }] };
  await mockServices(ctx, state);
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'sunil.kattikar@gmail.com' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/app');
  await page.getByRole('button', { name: 'Agents', exact: true }).click();
  await page.getByText('Businesses and workflows').waitFor();
  await page.getByLabel('Workflow path for Radhakrishna Ortho').fill('ortho-tasgaon');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Saved').waitFor();
  assert.deepEqual(state.adminPosts[0], { orgId: 'org-ortho-1234', path: 'ortho-tasgaon' });
  // Governance: single pane, costs, CXO review
  await page.getByRole('button', { name: 'Governance', exact: true }).click();
  await page.getByText('Platform is running with warnings').waitFor();
  await page.getByText('1 of 2 agents proven live').waitFor();
  await page.getByRole('button', { name: 'Run proof for 1 agent' }).waitFor();
  await page.getByText('LinkedIn reply failed: Bad request').waitFor();
  await page.getByText('$83.75').waitFor();
  await page.getByLabel('Monthly cost for Vercel').fill('25');
  await page.getByRole('button', { name: 'Save costs' }).click();
  await page.getByText('Saved').waitFor();
  assert.deepEqual(state.govPosts[0], { action: 'costs', fixedCosts: { Vercel: 25 } });
  await page.getByRole('button', { name: 'CFO: Tech cost review' }).click();
  await page.getByText('CFO review: Radhakrishna Ortho margin is thin.').waitFor();
  await page.screenshot({ path: `${SHOTS}/app-governance.png`, fullPage: true });
  // Billing: plan, draft invoice, mark paid
  await page.getByRole('button', { name: 'Billing', exact: true }).click();
  await page.getByLabel('Plan name for Radhakrishna Ortho').fill('Pilot');
  await page.getByLabel('Monthly fee for Radhakrishna Ortho').fill('8500');
  await page.getByLabel('Currency for Radhakrishna Ortho').selectOption('INR');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await page.getByRole('button', { name: 'Draft invoice' }).click();
  await page.getByText('SIX-202611-ORTHO1').waitFor();
  await page.getByRole('button', { name: 'Mark paid' }).click();
  await page.getByText('paid', { exact: true }).waitFor();
  assert.deepEqual(state.billPosts.map((b) => b.action), ['plan', 'draft', 'status']);
  await page.screenshot({ path: `${SHOTS}/app-billing.png`, fullPage: true });
  await ctx.close();
});

await check('fundraising: set a priced round and a founding-member campaign', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'SIXXAB AI', offer: 'Agents' }, admin: [] };
  await mockServices(ctx, state);
  const posts = [];
  const step = (id, track, title, status) => ({ id, track, title, summary: `${title} summary`, agentId: 'cfo', owner: 'Founder', status, blockedBy: status === 'blocked' ? ['Round terms'] : [], goal: `Do ${title}` });
  const raise = {
    round: null, investors: [], campaign: null, pipeline: {},
    totals: { target: 0, committed: 0, funded: 0, preorders: 0, pctCommitted: 0, dilutionPct: null, postMoney: null },
    steps: [step('model', 'Prepare', 'Financial model and runway', 'ready'), step('list', 'Raise', 'Target investor list', 'blocked'), step('po-offer', 'Pre-orders', 'Founding-member offer', 'ready')],
  };
  await ctx.route('**/api/raise', async (route) => {
    if (route.request().method() === 'POST') {
      const b = JSON.parse(route.request().postData() || '{}');
      posts.push(b);
      if (b.action === 'round') Object.assign(raise, { round: { ...b.round, target: Number(b.round.target), preMoney: Number(b.round.preMoney) }, totals: { ...raise.totals, target: 100000, dilutionPct: 0, postMoney: 2000000 } });
      if (b.action === 'campaign') Object.assign(raise, { campaign: { ...b.campaign, goal: 50000, pledged: 0, backers: 0 } });
    }
    await route.fulfill({ json: { raise, sources: [{ id: 'csv', name: 'CSV import', kind: 'Investor lists', status: 'live', url: '', use: 'Paste lists.' }] } });
  });
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'founder@example.com' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/app');
  await page.getByRole('button', { name: 'Fundraising', exact: true }).click();
  await page.getByText('Plan your raise').waitFor();
  await page.getByLabel('Target (USD)').fill('100000');
  await page.getByLabel('Pre-money valuation (USD)').fill('1900000');
  await page.getByText('investors get 5%').waitFor();
  await page.getByRole('button', { name: 'Save round' }).click();
  await page.getByText('$2,000,000 post-money').first().waitFor();
  assert.equal(posts[0].round.instrument, 'priced');
  await page.getByLabel('Goal (USD)').fill('50000');
  await page.getByLabel('Tier name').fill('Founding member');
  await page.getByLabel('Tier 1 price').fill('1500');
  await page.getByLabel('What the backer gets').fill('3 months of the Founder plan');
  await page.getByRole('button', { name: 'Save campaign' }).click();
  await page.getByText('Founding members: Planning').waitFor();
  assert.deepEqual(posts[1].campaign.tiers, [{ name: 'Founding member', reward: '3 months of the Founder plan', price: '1500' }]);
  await page.screenshot({ path: `${SHOTS}/app-fundraising.png`, fullPage: true });
  await ctx.close();
});

await check('business tabs: add a CRM contact, open a support ticket, record income', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'SIXXAB AI', offer: 'Agents' }, admin: [] };
  await mockServices(ctx, state);
  const posts = { crm: [], support: [], accounts: [] };
  const crm = { contacts: [], pipeline: { lead: 0 }, totals: { open: 0, openValue: 0, won: 0, wonValue: 0, winRate: null, followUps: 0 }, followUpGoal: '' };
  const support = { tickets: [], totals: { open: 0, waiting: 0, resolved: 0, urgent: 0, medianHoursToResolve: null }, replyGoal: '' };
  const month = { month: '2026-11', income: 0, expenses: 0, profit: 0, margin: null };
  const accounts = { currency: 'USD', entries: [], months: [], thisMonth: month, expensesByCategory: [], reviewGoal: '' };
  await ctx.route(/\/api\/(crm|support|accounts)(\?.*)?$/, async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (route.request().method() === 'POST') {
      const b = JSON.parse(route.request().postData() || '{}');
      posts[name].push(b);
      if (name === 'crm' && b.action === 'contact') { crm.contacts.push({ id: 'c1', ...b.contact, value: Number(b.contact.value), stage: 'lead', lastTouch: null, createdAt: new Date().toISOString(), notes: '' }); crm.totals = { ...crm.totals, open: 1, openValue: Number(b.contact.value) }; }
      if (name === 'support') { support.tickets.push({ id: 't1', number: 1001, ...b.ticket, status: 'open', createdAt: new Date().toISOString(), notes: [{ at: new Date().toISOString(), by: b.ticket.customer, text: b.ticket.message }] }); support.totals = { ...support.totals, open: 1 }; }
      if (name === 'accounts') { Object.assign(accounts.thisMonth, { income: Number(b.entry.amount), profit: Number(b.entry.amount), margin: 100 }); }
    }
    if (name === 'crm' && route.request().method() === 'POST') return route.fulfill({ json: { ok: true } });
    await route.fulfill({ json: { [name]: name === 'crm' ? crmPageMock(crm, route.request().url()) : name === 'support' ? support : accounts, ...(name === 'crm' ? { apollo: true } : {}) } });
  });
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'founder@example.com' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/app');
  await page.getByRole('button', { name: 'CRM', exact: true }).click();
  await openFold(page, 'pipeline');
  await page.getByText('No open deal with an email has gone quiet for a week.').waitFor();
  await page.getByText('Find people in Apollo').waitFor();
  await openFold(page, 'apollo');
  await page.getByRole('button', { name: 'Search Apollo' }).waitFor();
  await openFold(page, 'contacts');
  const contacts = page.locator('#contacts');
  await contacts.locator('summary', { hasText: 'Add a contact' }).click();
  await contacts.getByLabel('Name', { exact: true }).fill('Asha Rao');
  await contacts.getByLabel('Email', { exact: true }).fill('asha@example.com');
  await contacts.getByLabel('Deal value').fill('5000');
  await contacts.getByRole('button', { name: 'Add contact' }).click();
  await page.getByText('$5,000 in play').waitFor();
  assert.equal(posts.crm[0].contact.name, 'Asha Rao');
  await page.locator('#pipeline summary', { hasText: 'Weekly pipeline review' }).click();
  await page.getByText('Run the weekly review').waitFor();
  await page.getByRole('button', { name: 'Sell' }).click();
  await page.getByText('0% · Early').waitFor();
  await page.getByLabel('Metrics for Asha Rao').selectOption('confirmed');
  await page.getByLabel('Identified pain for Asha Rao').selectOption('confirmed');
  await page.getByText('33% · Early').waitFor();
  await page.getByLabel('Call notes for Asha Rao').fill('Wants 30 more enquiries a month');
  await page.getByRole('button', { name: 'Save qualification' }).click();
  await page.getByRole('button', { name: 'Debrief my notes' }).waitFor();
  const q = posts.crm.find((p) => p.action === 'qualify');
  assert.equal(q.meddic.metrics, 'confirmed');
  assert.equal(q.callNotes, 'Wants 30 more enquiries a month');
  await page.screenshot({ path: `${SHOTS}/app-crm-deal.png`, fullPage: true });
  await page.getByRole('button', { name: 'Support', exact: true }).click();
  await page.getByLabel('Customer').fill('Meera');
  await page.getByLabel('Subject').fill('Opening hours');
  await page.getByLabel('Their message').fill('Are you open on Sunday?');
  await page.getByRole('button', { name: 'Open ticket' }).click();
  await page.getByText('#1001 Opening hours').waitFor();
  await page.getByRole('button', { name: 'Accounts', exact: true }).click();
  await page.getByLabel('Amount (USD)').fill('1200');
  await page.getByRole('button', { name: 'Record' }).click();
  await page.getByText('100% margin').waitFor();
  assert.equal(posts.accounts[0].entry.kind, 'income');
  await page.screenshot({ path: `${SHOTS}/app-accounts.png`, fullPage: true });
  await ctx.close();
});

await check('CRM board: the business-line filter shows one SIXXAB line at a time', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'SIXXAB AI', offer: 'Agents' }, admin: [] };
  await mockServices(ctx, state);
  const lead = (id, company, niche) => ({ id, name: company, company, niche, value: 0, stage: 'lead', lastTouch: null, createdAt: new Date().toISOString(), notes: '' });
  const contacts = [
    lead('m1', 'Oak Wealth', 'SIXXAB Money: Wealth management firm'),
    lead('m2', 'Pine Coaching', 'SIXXAB Money: Financial coaching'),
    lead('a1', 'Smile Dental', 'AI agency: Dental'),
    lead('x1', 'Fern Consulting', 'CxO Network: Small consultancy'),
    lead('o1', 'Old Roofing Co', 'Roofing'),
  ];
  const crm = { contacts, pipeline: { lead: 5 }, totals: { open: 5, openValue: 0, won: 0, wonValue: 0, winRate: null, followUps: 0 }, followUpGoal: '' };
  await ctx.route(/\/api\/crm(\?.*)?$/, (route) => route.fulfill({ json: { crm: crmPageMock(crm, route.request().url()) } }));
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'founder@example.com' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/app');
  await page.getByRole('button', { name: 'CRM', exact: true }).click();
  await openFold(page, 'board');
  const board = page.locator('#board');
  await board.getByRole('button', { name: 'Open Old Roofing Co' }).waitFor();
  assert.equal(await board.locator('.board-card').count(), 5);
  const pick = board.getByLabel('Business line');
  await pick.selectOption('SIXXAB Money');
  await board.getByText('SIXXAB Money · 2 open deals').waitFor();
  assert.equal(await board.locator('.board-card').count(), 2);
  assert.equal(await board.getByRole('button', { name: 'Open Smile Dental' }).count(), 0);
  await pick.selectOption('SIXXAB AI');
  await board.getByRole('button', { name: 'Open Smile Dental' }).waitFor();
  await board.getByRole('button', { name: 'Open Oak Wealth' }).waitFor({ state: 'detached' });
  assert.equal(await board.locator('.board-card').count(), 1);
  await pick.selectOption('Other');
  await board.getByRole('button', { name: 'Open Old Roofing Co' }).waitFor();
  await board.getByRole('button', { name: 'Open Smile Dental' }).waitFor({ state: 'detached' });
  assert.equal(await board.locator('.board-card').count(), 1);
  // The Contacts list follows the same pick.
  await openFold(page, 'contacts');
  await page.locator('#contacts').getByText('1 in Other').waitFor();
  await page.locator('#contacts').getByLabel('Business line').selectOption('all');
  await board.getByRole('button', { name: 'Open Smile Dental' }).waitFor();
  assert.equal(await board.locator('.board-card').count(), 5);
  const options = await pick.locator('option').allTextContents();
  assert.deepEqual(options, ['All lines (5)', 'SIXXAB AI (1)', 'SIXXAB Money (2)', 'SIXXAB Brands (0)', 'SIXXAB School (0)', 'SIXXAB CxO (1)', 'Other (1)']);
  await ctx.close();
});

await check('CRM with 2,000 leads: the board and Contacts list load in pages, search finds a lead, a customer opens in full', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'SIXXAB AI', offer: 'Agents' }, admin: [] };
  await mockServices(ctx, state);
  const lines = ['SIXXAB Money: Coaching', 'SIXXAB School: Tutoring', 'AI agency: Dental', 'SIXXAB Brands: Food'];
  const contacts = Array.from({ length: 2000 }, (_, i) => ({ id: `l${i}`, name: `Lead ${i}`, company: `Lead ${i}`, niche: lines[i % 4], value: 0, stage: 'lead', lastTouch: null, createdAt: new Date().toISOString(), notes: '', history: [] }));
  const crm = { contacts, pipeline: { lead: 2000 }, totals: { open: 2000, openValue: 0, won: 0, wonValue: 0, winRate: null, followUps: 0 }, followUpGoal: '' };
  const gets = [];
  await ctx.route(/\/api\/crm(\?.*)?$/, (route) => {
    const url = route.request().url();
    gets.push(url);
    const one = new URL(url).searchParams.get('contact');
    if (one) return route.fulfill({ json: { contact: { ...contacts.find((c) => c.id === one), history: [{ at: new Date().toISOString(), by: 'owner', kind: 'update', text: 'Imported from a list' }] }, actions: [] } });
    return route.fulfill({ json: { crm: crmPageMock(crm, url) } });
  });
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'founder@example.com' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/app');
  await page.getByRole('button', { name: 'CRM', exact: true }).click();
  await openFold(page, 'board');
  const board = page.locator('#board');
  await board.getByText('25 of 2,000').waitFor();
  assert.equal(await board.locator('.board-card').count(), 25);
  await board.getByRole('button', { name: 'Show 25 more in each column' }).click();
  await board.getByText('50 of 2,000').waitFor();
  assert.equal(await board.locator('.board-card').count(), 50);
  await board.getByLabel('Business line').selectOption('SIXXAB School');
  await board.getByText('25 of 500').waitFor();
  assert.ok(gets.some((u) => u.includes('line=SIXXAB+School')), 'the line is asked for from the server');
  await openFold(page, 'contacts');
  const list = page.locator('#contacts');
  await list.getByText('Page 1 of 10').waitFor();
  await list.getByRole('button', { name: 'Next' }).click();
  await list.getByText('Page 2 of 10').waitFor();
  await list.getByText('51 to 100 of 500').waitFor();
  await list.getByLabel('Business line').selectOption('all');
  await list.getByLabel('Search contacts').fill('Lead 1999');
  await list.getByRole('button', { name: 'Search' }).click();
  await list.getByRole('button', { name: 'Open record for Lead 1999' }).click();
  await page.getByText('Imported from a list').waitFor();
  assert.ok(gets.some((u) => u.includes('contact=l1999')), 'the customer page loads its contact in full');
  await ctx.close();
});

await check('marketing tab: save the assessment, open card checkout, record the payment on return, approve an ad, publish a post and share the lead form', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'Lone Star Dental' }, admin: [] };
  await mockServices(ctx, state);
  const view = JSON.parse(fs.readFileSync(new URL('./fixtures/marketing-view.json', import.meta.url), 'utf8'));
  const posts = [];
  await ctx.route(/\/api\/marketing$/, async (route) => {
    if (route.request().method() === 'POST') {
      const b = JSON.parse(route.request().postData() || '{}');
      posts.push(b);
      if (b.action === 'checkout') return route.fulfill({ json: { url: 'https://checkout.stripe.com/c/pay/cs_test_1' } });
      if (b.action === 'confirm') {
        view.marketing.subscription = { planId: 'growth', planName: 'Growth', provider: 'stripe', subscriptionId: 'sub_1', mode: 'test', status: 'active', startedAt: new Date().toISOString(), lastPaidAt: new Date().toISOString(), amount: 249, currency: 'USD' };
        view.marketing.payments = [{ provider: 'stripe', ref: b.ref, subscriptionId: 'sub_1', planId: 'growth', amount: 249, currency: 'USD', mode: 'test', kind: 'first', payer: '', at: new Date().toISOString() }];
        return route.fulfill({ json: { paid: true, ...view } });
      }
    }
    return route.fulfill({ json: view });
  });
  await ctx.route('https://checkout.stripe.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Stripe test checkout</h1>' }));
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'founder@example.com' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/app');
  await page.getByRole('button', { name: 'Marketing', exact: true }).click();
  await page.getByText('Cost per lead to stay under').waitFor();
  await page.getByText('$41', { exact: true }).waitFor();
  await openFold(page, 'mk-assess');
  await page.locator('#mk-assess').getByLabel('Industry').fill('Family dentist');
  await page.getByRole('button', { name: 'Save assessment' }).click();
  await page.getByText('Assessment saved.').waitFor();
  assert.equal(posts[0].action, 'save');
  assert.equal(posts[0].answers.industry, 'Family dentist');
  await page.screenshot({ path: `${SHOTS}/app-marketing.png`, fullPage: true });
  const growth = planCard(page, 'Growth');
  await growth.getByRole('button', { name: 'Card, Apple Pay or Google Pay' }).click();
  await page.getByText('Stripe test checkout').waitFor();
  assert.deepEqual({ action: posts[1].action, planId: posts[1].planId, provider: posts[1].provider }, { action: 'checkout', planId: 'growth', provider: 'stripe' });
  await page.goto(BASE + '/app?marketing=stripe&ref=cs_test_1');
  await page.getByText('Payment received. Your marketing plan is active and onboarding has started.').waitFor();
  assert.deepEqual(posts[2], { action: 'confirm', provider: 'stripe', ref: 'cs_test_1' });
  assert.equal(new URL(page.url()).search, '', 'the checkout reference is cleared from the address bar');
  // The Plans fold closes once a plan is active, depending on which load lands first, so open it before looking.
  await page.locator('#mk-plans').getByText(/Growth active/).waitFor();
  await openFold(page, 'mk-plans');
  await page.getByText('Active since').waitFor();
  const ad = page.locator('.mk-creative', { hasText: 'Smiles for the whole family' });
  await ad.getByText('ready for your yes').waitFor();
  const decided = page.waitForRequest((r) => r.url().endsWith('/api/marketing') && r.method() === 'POST');
  await ad.getByRole('button', { name: 'Approve' }).click();
  await decided;
  assert.deepEqual(posts.at(-1), { action: 'decide_creative', id: 'cr-1', decision: 'approved' });
  // A draft social post goes out only on the owner's Publish press, after the confirm dialog.
  const draft = page.locator('.mk-post', { hasText: 'Book a cleaning this week.' });
  await draft.getByText('draft, waiting for you').waitFor();
  page.once('dialog', (d) => d.accept());
  const published = page.waitForRequest((r) => r.url().endsWith('/api/marketing') && r.method() === 'POST');
  await draft.getByRole('button', { name: 'Publish now' }).click();
  await published;
  assert.deepEqual(posts.at(-1), { action: 'publish_draft', id: 'post-1' });
  await page.getByText('Published the Instagram post.').waitFor();
  // Results: enquiries from posts land in the CRM, and the lead form link says where it was shared.
  await page.getByText('Latest enquiries').waitFor();
  await page.locator('.mk-pays', { hasText: 'Ann Lee' }).waitFor();
  await page.locator('#mk-leadform summary').click();
  await page.locator('#mk-leadform').getByLabel("Where you'll share it").selectOption('site');
  await page.locator('#mk-leadform code', { hasText: '/l/Pyqcbns0ToqcDxorPE1ebwAbCdEfGhIj?s=site' }).waitFor();
  const turned = page.waitForRequest((r) => r.url().endsWith('/api/marketing') && r.method() === 'POST');
  await page.locator('#mk-leadform').getByRole('button', { name: 'Turn off' }).click();
  await turned;
  assert.deepEqual(posts.at(-1), { action: 'lead_form', change: 'off' });
  await ctx.close();
});

await check('marketing app: /marketing is the agency on its own; an Indian business sees rupee prices, pays on Razorpay and checks the payment', async () => {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'Radha Ortho' }, admin: [] };
  await mockServices(ctx, state);
  const view = JSON.parse(fs.readFileSync(new URL('./fixtures/marketing-view.json', import.meta.url), 'utf8'));
  view.marketing.currency = 'INR';
  view.payments.razorpay = { connected: true, mode: 'test', note: 'Razorpay test mode: no real money moves.' };
  const posts = [];
  await ctx.route(/\/api\/marketing$/, async (route) => {
    if (route.request().method() === 'POST') {
      const b = JSON.parse(route.request().postData() || '{}');
      posts.push(b);
      if (b.action === 'checkout') return route.fulfill({ json: { url: 'https://rzp.io/rzp/abc123' } });
      if (b.action === 'confirm') {
        view.pendingRazorpay = null;
        view.marketing.subscription = { planId: 'growth', planName: 'Growth', provider: 'razorpay', subscriptionId: b.ref, mode: 'test', status: 'active', startedAt: new Date().toISOString(), lastPaidAt: new Date().toISOString(), amount: 9999, currency: 'INR' };
        view.marketing.payments = [{ provider: 'razorpay', ref: b.ref, subscriptionId: b.ref, planId: 'growth', amount: 9999, currency: 'INR', mode: 'test', kind: 'first', payer: '', at: new Date().toISOString() }];
        return route.fulfill({ json: { paid: true, ...view } });
      }
    }
    return route.fulfill({ json: view });
  });
  await ctx.route('https://rzp.io/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Razorpay test page</h1>' }));
  // Signed out, the app sends the owner to sign in and back here.
  const out = await ctx.newPage();
  await out.goto(BASE + '/marketing');
  await out.waitForURL(/\/login\?next=marketing$/);
  await out.close();
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'owner@example.in' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/marketing');
  await page.getByText('Cost per lead to stay under').waitFor();
  assert.equal(await page.locator('link[rel="manifest"]').getAttribute('href'), '/marketing.webmanifest', 'installs as its own app');
  assert.equal(await page.getByRole('link', { name: 'Workspace' }).getAttribute('href'), '/app');
  assert.equal(await page.getByRole('button', { name: 'Marketing', exact: true }).count(), 0, 'no workspace tabs');
  const growth = planCard(page, 'Growth');
  await growth.getByText('₹9,999').waitFor();
  assert.equal(await growth.getByRole('button', { name: 'Card, Apple Pay or Google Pay' }).count(), 0, 'rupees first');
  await page.screenshot({ path: `${SHOTS}/marketing-app.png`, fullPage: true });
  await growth.getByRole('button', { name: 'UPI, card or netbanking' }).click();
  await page.getByText('Razorpay test page').waitFor();
  assert.deepEqual(posts[0], { action: 'checkout', planId: 'growth', provider: 'razorpay', app: 'marketing' });
  // Back in the app, the open Razorpay payment can be checked.
  view.pendingRazorpay = { ref: 'sub_TEST1234', planId: 'growth', at: new Date().toISOString() };
  await page.goto(BASE + '/marketing');
  await page.getByRole('button', { name: 'Check my payment' }).click();
  await page.getByText('Payment received. Your marketing plan is active and onboarding has started.').waitFor();
  assert.deepEqual(posts[1], { action: 'confirm', provider: 'razorpay', ref: 'sub_TEST1234' });
  await planCard(page, 'Growth', '.on').waitFor();
  // Dollars stay one tap away.
  await page.getByRole('button', { name: 'Pay in US dollars instead' }).click();
  await planCard(page, 'Starter').getByText('$79').waitFor();
  const trend = page.locator('.mk-trend li');
  assert.equal(await trend.count(), 8, 'eight weeks of leads');
  await ctx.close();
});

await check('CxO Network: welcome page signed out, apply, accept an offer, and the admin approves a team and a payout', async () => {
  const fixture = (name) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'Asha' }, admin: [] };
  await mockServices(ctx, state);
  // Signed out: the public page, with apply links that come back here after sign-in, and no talk of layoffs.
  const out = await ctx.newPage();
  await out.goto(BASE + '/cxo', { waitUntil: 'networkidle' });
  await out.getByRole('heading', { name: /Real leaders\. Real projects\./ }).waitFor();
  assert.equal(await out.getByRole('link', { name: 'Apply to join free' }).first().getAttribute('href'), 'https://cxo.sixxab.com/apply');
  // What the page promises must match what the platform pays (TAKE_RATES in core/network.ts).
  const rates = /TAKE_RATES[^{]*\{([^}]*)\}/.exec(fs.readFileSync(new URL('../core/network.ts', import.meta.url), 'utf8'))[1];
  const pct = (source) => `${Math.round(Number(new RegExp(`${source}: ([\\d.]+)`).exec(rates)[1]) * 100)}%`, body = (await out.locator('body').textContent()).replace(/\s+/g, ' ');
  assert.ok(body.includes(`${pct('sixxab')} on work SIXXAB sells, ${pct('partner')} when a partner brings the team and ${pct('member')} when a member brings the client.`), 'the page states the real split');
  assert.ok(!/layoff|laid off/i.test(await out.locator('body').innerText()), 'no mention of layoffs');
  assert.equal(await out.locator('meta[name="robots"]').getAttribute('content'), 'noindex', 'kept out of search until launch');
  const overflow = await out.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
  await out.screenshot({ path: `${SHOTS}/cxo-welcome.png`, fullPage: true });
  // cxo.sixxab.com/apply is served from /cxo/apply (vercel.json), and its button leads to a sign-in that comes back here.
  await out.goto(BASE + '/cxo/apply', { waitUntil: 'networkidle' });
  assert.equal(await out.getByRole('link', { name: 'Apply to join free' }).first().getAttribute('href'), '/login?next=cxo');
  await out.close();

  // Signed in as someone new: the application form, then their offer.
  let payload = fixture('cxo-new');
  const posts = [];
  await ctx.route(/\/api\/network$/, async (route) => {
    if (route.request().method() === 'POST') {
      const b = JSON.parse(route.request().postData() || '{}');
      posts.push(b);
      if (b.action === 'apply') { payload = fixture('cxo-member'); payload.me.member.status = 'applied'; }
      if (b.action === 'reply_offer') payload.me.offers = payload.me.offers.map((o) => (o.id === b.offerId ? { ...o, status: b.accept ? 'accepted' : 'declined' } : o));
    }
    return route.fulfill({ json: payload });
  });
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'asha@example.com' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/cxo');
  await page.getByRole('heading', { name: 'Join the CxO Network' }).waitFor();
  await page.getByLabel('Full name').fill('Asha Rao');
  await page.getByRole('button', { name: 'AI strategy' }).click();
  await page.getByRole('button', { name: 'Send my application' }).click();
  await page.getByText('A person at SIXXAB reviews every application').waitFor();
  assert.equal(posts[0].action, 'apply');
  assert.equal(posts[0].profile.name, 'Asha Rao');
  assert.deepEqual(posts[0].profile.skills, ['ai-strategy']);
  assert.ok(!('status' in posts[0].profile) && !('certification' in posts[0].profile), 'a member never sets their own status');
  const offer = page.locator('.sequence li', { hasText: 'AI front desk rollout' });
  await offer.getByText('Waiting for you').waitFor();
  assert.ok(!/client:/.test(await offer.innerText()), 'the client stays private until the work starts');
  await page.screenshot({ path: `${SHOTS}/cxo-offer.png`, fullPage: true });
  await offer.getByRole('button', { name: 'Accept' }).click();
  await offer.getByText('Accepted').waitFor();
  assert.deepEqual(posts[1], { action: 'reply_offer', offerId: payload.me.offers.find((o) => o.title === 'AI front desk rollout').id, accept: true });
  // Credits and Earnings sit together under SIXXAB Money.
  await page.getByRole('button', { name: 'SIXXAB Money', exact: true }).click();
  await page.getByRole('heading', { name: `${payload.league.money.credits} Credits` }).waitFor();
  await page.getByText('no cash value').waitFor();
  await page.getByRole('cell', { name: 'Patient intake automation', exact: true }).waitFor();
  await page.close();

  // An admin: the console shows what waits, and each approval is a person's click.
  const admin = fixture('cxo-admin');
  const adminPosts = [];
  await ctx.unroute(/\/api\/network$/);
  await ctx.route(/\/api\/network(\?.*)?$/, async (route) => {
    const url = route.request().url();
    if (route.request().method() === 'POST') { adminPosts.push(JSON.parse(route.request().postData() || '{}')); return route.fulfill({ json: admin }); }
    if (url.includes('view=admin')) return route.fulfill({ json: admin });
    return route.fulfill({ json: { ...fixture('cxo-new'), admin: true } });
  });
  const desk = await ctx.newPage();
  await desk.goto(BASE + '/cxo');
  await desk.getByRole('heading', { name: 'What waits for you' }).waitFor();
  const net = admin.network;
  await desk.getByText(`${net.matches.filter((m) => m.status === 'proposed').length} proposed teams to approve`).waitFor();
  await desk.getByText(`${net.payouts.filter((p) => p.status === 'prepared').length} payout batches to approve`).waitFor();
  await desk.screenshot({ path: `${SHOTS}/cxo-admin.png`, fullPage: true });
  await desk.getByRole('button', { name: `Requests (${net.requests.length})` }).click();
  const proposed = admin.network.matches.find((m) => m.status === 'proposed');
  const approved = desk.waitForRequest((r) => r.url().endsWith('/api/network') && r.method() === 'POST');
  await desk.getByRole('button', { name: 'Approve team' }).click();
  await approved;
  await desk.getByRole('button', { name: 'Payouts' }).click();
  const paidOut = desk.waitForRequest((r) => r.url().endsWith('/api/network') && r.method() === 'POST');
  // Approve the first prepared batch, found by its engagement's title (the fixture holds more than one).
  const batch = admin.network.payouts[0];
  const batchTitle = net.requests.find((r) => r.id === batch.requestId).title;
  await desk.locator('.sequence > li').filter({ has: desk.locator('strong', { hasText: new RegExp(`^${batchTitle}$`) }) }).getByRole('button', { name: 'Approve batch' }).click();
  await paidOut;
  await desk.getByRole('button', { name: 'Approval gates' }).click();
  const payoutRow = desk.locator('tr', { hasText: 'Approve a payout batch' });
  await payoutRow.waitFor();
  assert.equal(await payoutRow.getByRole('button', { name: 'Set L3' }).count(), 0, 'payouts can never run on their own');
  assert.deepEqual(adminPosts[0], { action: 'match_decision', matchId: proposed.id, approve: true });
  assert.deepEqual(adminPosts[1], { action: 'payout_decision', batchId: admin.network.payouts[0].id, approve: true });
  await ctx.close();
});

await check('Business OS: pricing shows the 14-day trial, the audit page opens, and the owner starts a trial and applies an edition', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const home = await ctx.newPage();
  await home.goto(BASE + '/');
  await home.locator('#pricing').getByText('Self-serve · 14-day free trial · month to month').waitFor();
  assert.equal(await home.locator('#pricing a', { hasText: 'Try free for 14 days' }).count(), 3);
  assert.equal(await home.locator('#pricing a[href="/audit"]').count(), 1);
  await home.goto(BASE + '/audit');
  await home.getByRole('heading', { name: 'Free AI Business Audit' }).waitFor();
  await home.getByLabel('Your website').waitFor();
  const state = { otp: [], decisions: [], pending: [], profile: { name: 'Acme HVAC', offer: 'HVAC' }, admin: [] };
  await mockServices(ctx, state);
  const plans = [
    { id: 'free', name: 'Free OS', who: 'Solo owners', usd: 0, inr: 0, selfServe: true, trialDays: 0, contractMonths: 0, features: ['CRM'] },
    { id: 'employee', name: 'AI Employee', who: 'Local businesses', usd: 297, inr: 9999, selfServe: true, trialDays: 14, contractMonths: 0, features: ['Receptionist'] },
    { id: 'growth', name: 'Growth', who: 'Mid-size', usd: 20000, inr: null, selfServe: false, trialDays: 0, contractMonths: 12, features: ['All'] },
  ];
  const free = { plan: plans[0], status: 'free', trialPlan: null, trialEndsAt: null, daysLeft: 0, trialUsed: false, modules: ['crm', 'audit', 'booking', 'pages'], limits: { pages: 1, editions: 0 } };
  const os = { access: free, plans, business: 'Acme HVAC', healthcare: false, inbox: null, reviews: { settings: { reviewUrl: '', ask: '' }, reviews: [], average: null, count: 0, drafts: {} }, reviewsDue: [], pages: [], applied: [], links: { booking: null, bookingBuiltIn: false, audit: BASE + '/audit' }, pay: { stripe: true, paypal: false, razorpay: true }, quotes: [], deals: [{ id: 'c1', name: 'Maria', company: 'Lopez Home' }],
    revenue: { months: ['2027-01', '2026-12'].map((m) => ({ outcomes: { month: m, leads: 4, answered: 3, answeredInTime: 3, missed: 1, medianReplyMinutes: 2, booked: 2, showed: 1, quotesSent: 1, quotesAccepted: 1, wonValue: 5100, currency: 'USD', reviews: 2, reviewAverage: 4.5, agentTasks: 6, aiCostUsd: 0.42, hoursSaved: 2.8 },
      kpis: [{ name: 'Enquiries answered in an hour', value: '75%', target: '95%+', status: 'watch' }], guarantee: { month: m, eligible: false, missed: [], credit: 0, credited: false } })),
      wallet: { balance: 20, spentThisMonth: 1.2, cap: null, byKind: {} }, plan: null, outcomeTerms: null, outcomeBills: [] },
    partner: { profile: null, code: null, joinUrl: null, sharePct: 20, clients: [], earnings: {}, starterLeft: 3, belongsTo: null },
    studio: [], workflows: [{ id: 'lead', name: 'Never miss a lead', status: 'setup', why: 'Connect a phone number', steps: [{ kind: 'trigger', label: 'Call comes in' }, { kind: 'agent', label: 'Front Desk answers', agent: 'front-desk' }, { kind: 'gate', label: 'You approve each reply' }, { kind: 'outcome', label: 'Booked appointment' }] }],
    editions: [{ id: 'hvac', name: 'HVAC and plumbing', trade: 'Contractors', healthcare: false, agents: [{ id: 'front-desk', does: 'Answers calls' }], kpis: [{ name: 'Calls answered', target: '95%' }], scripts: [] }] };
  const posts = [];
  await ctx.route(/\/api\/os(\?.*)?$/, async (route) => {
    if (route.request().method() === 'POST') {
      const b = JSON.parse(route.request().postData() || '{}');
      posts.push(b);
      if (b.action === 'trial') os.access = { ...free, plan: plans[1], status: 'trial', trialPlan: 'employee', trialEndsAt: new Date(Date.now() + 14 * 864e5).toISOString(), daysLeft: 14, trialUsed: true, modules: [...free.modules, 'inbox', 'reviews', 'editions'], limits: { pages: 5, editions: 1 } };
      if (b.action === 'trial') os.inbox = { threads: [{ id: 'c1', kind: 'lead', name: 'Maria', channelLabel: 'Phone call', preview: 'AC not cooling', lastAt: new Date().toISOString(), needsReply: true, waitingMinutes: 4, stage: 'lead' }], needsReply: 1, byChannel: { call: 1 }, slowest: 4 };
      if (b.action === 'edition') os.applied = ['hvac'];
      if (b.action === 'booking.create') os.links = { ...os.links, booking: BASE + '/q/abc', bookingBuiltIn: true };
      if (b.action === 'quote.create') os.quotes = [{ id: 'q1', customer: 'Maria, Lopez Home', title: b.quote.title, total: 5100, currency: 'USD', status: 'draft', url: BASE + '/quote/' + 'a'.repeat(32), validUntil: '2027-01-16', signedName: '' }];
      if (b.action === 'checkout') return route.fulfill({ status: 400, json: { error: 'Card payments aren\'t connected yet.' } });
      return route.fulfill({ json: { ok: true } });
    }
    await route.fulfill({ json: os });
  });
  await ctx.addInitScript(() => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'founder@example.com' } })));
  const page = await ctx.newPage();
  await page.goto(BASE + '/app?tab=os');
  await page.getByRole('heading', { name: 'You are on Free OS' }).waitFor();
  await page.getByText('Included in AI Employee and above.').first().waitFor();
  await page.getByRole('button', { name: 'Start 14-day free trial' }).click();
  await page.getByRole('heading', { name: 'AI Employee free trial · 14 days left' }).waitFor();
  await page.getByText('1 waiting for an answer').waitFor();
  await page.getByText('AC not cooling').waitFor();
  await page.getByRole('button', { name: 'Apply HVAC and plumbing' }).click();
  await page.getByText('Applied', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Triggers, agents and your approvals' }).waitFor();
  await page.getByText('Never miss a lead').first().waitFor();
  await page.getByText('Hours saved').first().waitFor();
  await page.getByRole('button', { name: 'Make my booking page' }).click();
  await page.getByText(BASE + '/q/abc').waitFor();
  const quotes = page.locator('section', { has: page.getByRole('heading', { name: 'Quotes' }) });
  await quotes.getByLabel('Deal').selectOption('c1');
  await quotes.getByLabel('Title').fill('AC replacement');
  await quotes.getByLabel('Lines, one per line as "Item | quantity | price"').fill('3-ton unit | 1 | 4200\nInstall | 2 | 450');
  await quotes.getByText('$5,100').waitFor();
  await quotes.getByRole('button', { name: 'Make quote link' }).click();
  await quotes.getByText('AC replacement').waitFor();
  await page.getByRole('button', { name: 'Pay by card' }).first().click();
  await page.getByText("Card payments aren't connected yet.").waitFor();
  assert.deepEqual(posts.map((p) => p.action), ['trial', 'edition', 'booking.create', 'quote.create', 'checkout']);
  assert.deepEqual(posts[3].quote.items, [{ name: '3-ton unit', qty: 1, price: 4200 }, { name: 'Install', qty: 2, price: 450 }]);
  assert.equal(posts[0].plan, 'employee');
  await page.screenshot({ path: `${SHOTS}/business-os.png`, fullPage: true });
  await ctx.close();
});

await browser.close();
for (const r of results) console.log(r.join('  '));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

