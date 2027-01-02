// The Business OS: plan ladder and the 14-day free trial, the Free AI Business Audit (and its safe fetching),
// reviews, agent-written pages, industry editions and the unified inbox.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { activatePlan, computeAccess, loadAccess, OS_PLANS, PlanError, startTrial, TRIAL_DAYS } from '../core/os-plans.js';
import { AuditUrlError, fetchSite, isPrivateAddress, missedCallLoss, normalizeSite, readSignals, scoreAudit, auditSummary } from '../core/os-audit.js';
import { addReview, draftReply, loadReviews, recordRequest, requestMessage, requestsDue, saveReviewSettings, showReview } from '../core/os-reviews.js';
import { findPublished, loadPages, renderPage, savePage, setPageStatus } from '../core/os-pages.js';
import { applyEdition, EDITIONS } from '../core/os-editions.js';
import { loadFrontDesk } from '../core/frontdesk.js';
import { buildInbox } from '../core/os-inbox.js';
import { addNewContact, loadCrm, setDealStage } from '../core/crm.js';
import { openTicket, loadSupport } from '../core/support.js';

const ORG = 'aaaaaaaa-0000-4000-8000-000000000001', OTHER = 'bbbbbbbb-0000-4000-8000-000000000002', DAY = 86_400_000;

test('the plan ladder has a free tier, three self-serve plans with a 14-day trial, and the three contract plans', () => {
  assert.deepEqual(OS_PLANS.map((p) => p.id), ['free', 'employee', 'team', 'partner', 'founder', 'growth', 'enterprise']);
  assert.deepEqual(OS_PLANS.filter((p) => p.trialDays === TRIAL_DAYS).map((p) => p.id), ['employee', 'team', 'partner']);
  assert.equal(TRIAL_DAYS, 14);
  assert.deepEqual(OS_PLANS.filter((p) => p.contractMonths === 12).map((p) => p.usd), [5_000, 20_000, 50_000]);
  assert.deepEqual(OS_PLANS.filter((p) => p.selfServe).map((p) => [p.usd, p.inr]), [[0, 0], [297, 9_999], [997, 29_999], [497, 14_999]]);
});

test('a business gets one 14-day free trial, then drops back to Free OS unless a paid plan is switched on', async () => {
  const s = new MemoryStore(), t0 = Date.parse('2027-01-02T06:00:00Z');
  assert.equal((await loadAccess(s, ORG, t0)).status, 'free');
  await assert.rejects(startTrial(s, ORG, 'free', 'me', t0), PlanError);
  await assert.rejects(startTrial(s, ORG, 'growth', 'me', t0), PlanError);
  const a = await startTrial(s, ORG, 'employee', 'me', t0);
  assert.equal(a.status, 'trial'); assert.equal(a.plan.id, 'employee'); assert.equal(a.daysLeft, 14);
  assert.ok(a.modules.includes('reviews') && a.modules.includes('inbox'));
  await assert.rejects(startTrial(s, ORG, 'team', 'me', t0 + DAY), /already used/);
  assert.equal((await loadAccess(s, ORG, t0 + 13.5 * DAY)).daysLeft, 1);
  const ended = await loadAccess(s, ORG, t0 + 14 * DAY);
  assert.equal(ended.status, 'trial-ended'); assert.equal(ended.plan.id, 'free'); assert.ok(!ended.modules.includes('reviews'));
  const paid = await activatePlan(s, ORG, 'employee', 'INR', true, 'admin');
  assert.equal(paid.status, 'active');
  const bill = s.auditLog.filter((e) => e.action === 'billing.plan').at(-1)!;
  assert.deepEqual([bill.detail.name, bill.detail.monthlyFee, bill.detail.currency], ['AI Employee', 9_999, 'INR']);
  await assert.rejects(activatePlan(s, ORG, 'growth', 'INR', true, 'admin'), /rupee price/);
});

test('two trial starts at the same moment still make one trial', async () => {
  const s = new MemoryStore();
  const r = await Promise.allSettled([startTrial(s, ORG, 'employee', 'a'), startTrial(s, ORG, 'team', 'b')]);
  assert.equal(s.auditLog.filter((e) => e.action === 'os.trial').length, 1);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length >= 1, true);
  assert.equal(computeAccess(s.auditLog).status, 'trial');
});

test('the missed-call calculator uses the visitor\'s numbers and shows its assumptions', () => {
  const l = missedCallLoss({ callsPerWeek: 40, avgJobValue: 500 });
  assert.equal(l.missedShare, 0.25); assert.equal(l.bookShare, 0.35);
  assert.equal(l.missedPerMonth, 43); assert.equal(l.lostPerMonth, Math.round(40 * 4.33 * 0.25 * 0.35 * 500)); assert.equal(l.lostPerYear, l.lostPerMonth * 12);
  assert.equal(missedCallLoss({ callsPerWeek: -5, avgJobValue: 100 }).lostPerMonth, 0);
});

test('only public web addresses can be audited', () => {
  assert.equal(normalizeSite('acmehvac.com').toString(), 'https://acmehvac.com/');
  for (const bad of ['', 'localhost', 'http://127.0.0.1', 'http://10.0.0.5/', 'http://[::1]/', 'ftp://x.com', 'http://x.com:8080', 'http://user:pw@x.com', 'http://intranet.corp', 'http://2130706433', 'http://metadata.internal'])
    assert.throws(() => normalizeSite(bad), AuditUrlError, bad);
  for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.20.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ['8.8.8.8', '104.16.1.1', '2606:4700::1111']) assert.ok(!isPrivateAddress(ip), ip);
});

test('the audit fetch refuses a site that resolves or redirects to a private address', async () => {
  const page = '<html><title>Acme HVAC Dallas</title></html>';
  const ok = async () => new Response(page, { status: 200 });
  const resolvePublic = async () => ['93.184.216.34'];
  const site = await fetchSite(normalizeSite('acme.com'), resolvePublic, ok as typeof fetch);
  assert.equal(site.html, page); assert.equal(site.https, true);
  await assert.rejects(fetchSite(normalizeSite('evil.com'), async () => ['10.0.0.1'], ok as typeof fetch), /public address/);
  const redirect = async (u: string) => (u.includes('evil') ? new Response('', { status: 302, headers: { location: 'http://127.0.0.1/admin' } }) : new Response(page));
  await assert.rejects(fetchSite(normalizeSite('evil.com'), resolvePublic, redirect as typeof fetch), /public address/);
  const loop = async () => new Response('', { status: 301, headers: { location: 'https://acme.com/again' } });
  await assert.rejects(fetchSite(normalizeSite('acme.com'), resolvePublic, loop as typeof fetch), /too many/);
});

test('the audit scores only what the page shows and puts dollars only on the visitor\'s own numbers', () => {
  const html = `<html><head><title>Acme Heating and Air, Dallas TX</title><meta name="viewport" content="width=device-width">
  <meta name="description" content="Acme Heating and Air fixes furnaces and air conditioners across Dallas with same-day service and upfront prices.">
  <script type="application/ld+json">{"@type":"HVACBusiness","name":"Acme"}</script><script src="https://www.googletagmanager.com/gtag/js"></script></head>
  <body><h1>Dallas HVAC</h1><a href="tel:+12145550100">Call</a><form></form><p>Read our reviews</p></body></html>`;
  const s = readSignals({ https: true, ms: 900, bytes: html.length, status: 200, html });
  assert.ok(s.localSchema && s.phoneLink && s.form && s.googleTag && s.title && s.description && s.viewport && s.h1);
  assert.ok(!s.booking && !s.chat && !s.metaPixel && !s.faqSchema);
  const bare = scoreAudit('acme.com', s, null);
  assert.ok(bare.areas.every((a) => a.monthlyGap === null) && bare.calls === null);
  assert.equal(bare.areas.find((a) => a.key === 'seo')!.score, 10);
  assert.equal(bare.top.length, 3);
  const r = scoreAudit('acme.com', s, { callsPerWeek: 40, avgJobValue: 500 });
  const gaps = r.areas.filter((a) => a.monthlyGap !== null);
  assert.deepEqual(gaps.map((a) => a.key), ['capture', 'speed']);
  assert.equal(gaps.reduce((n, a) => n + (a.monthlyGap ?? 0), 0), r.calls!.lostPerMonth);
  assert.ok(r.score > 0 && r.score < 100 && /[ABCDF]/.test(r.grade));
  assert.match(auditSummary(r), /Free AI Business Audit for acme\.com/);
});

test('reviews are logged from a real source, shown by choice, and replies and requests stay drafts', async () => {
  const s = new MemoryStore();
  await assert.rejects(saveReviewSettings(s, ORG, { reviewUrl: 'javascript:alert(1)' }, 'me'), /https/);
  await assert.rejects(saveReviewSettings(s, ORG, { ask: 'Please review us' }, 'me'), /\{link\}/);
  await saveReviewSettings(s, ORG, { reviewUrl: 'https://g.page/r/acme/review' }, 'me');
  await assert.rejects(addReview(s, ORG, { source: 'made-up', rating: 5, author: 'A' }, 'me'), /where/);
  await assert.rejects(addReview(s, ORG, { source: 'google', rating: 6, author: 'A' }, 'me'), /1 to 5/);
  const id = await addReview(s, ORG, { source: 'google', rating: 5, author: 'Maria Lopez Garcia', text: 'Fast and fair', on: '2026-12-30' }, 'me');
  await addReview(s, ORG, { source: 'yelp', rating: 2, author: 'Sam', text: 'Late' }, 'me');
  await showReview(s, ORG, id, true, 'me');
  const st = await loadReviews(s, ORG);
  assert.equal(st.count, 2); assert.equal(st.average, 3.5); assert.deepEqual(st.shown.map((r) => r.author), ['Maria L.']);
  assert.match(draftReply({ author: 'Sam', rating: 2 }, 'Acme'), /sorry/i);
  assert.doesNotMatch(draftReply({ author: 'Sam', rating: 1 }, 'Smile Dental', true), /treatment|visit|patient/i);
  assert.equal(requestMessage(st.settings, 'Acme', 'Jo Smith'), 'Hi Jo, thank you for choosing Acme. If we did a good job, would you leave us a quick review? It helps other people find us: https://g.page/r/acme/review');
  const cid = await addNewContact(s, ORG, { name: 'Jo Smith', phone: '+12145550101', source: 'phone' }, 'me', 'new');
  await setDealStage(s, ORG, cid, 'won', 'me');
  const due = requestsDue((await loadCrm(s, ORG)).contacts, st);
  assert.deepEqual(due.map((c) => c.id), [cid]);
  await assert.rejects(recordRequest(s, ORG, due[0], 'hi', 'email', false, 'me'), /no email/);
  await recordRequest(s, ORG, due[0], 'hi', 'whatsapp', false, 'me');
  assert.deepEqual(requestsDue((await loadCrm(s, ORG)).contacts, await loadReviews(s, ORG)), []);
  assert.equal((await loadReviews(s, ORG)).requests[0].sent, false);
});

test('pages respect the plan allowance, own their address, and render with no scripts that run', async () => {
  const s = new MemoryStore();
  const page = { slug: 'acme-dallas', title: 'Acme HVAC', sections: [{ kind: 'hero', heading: 'Fixed <b>right</b>', body: 'We answer 24/7' }, { kind: 'faq', heading: 'FAQ', items: [{ title: 'Emergencies?', text: 'Yes </script><script>alert(1)</script>' }] }, { kind: 'reviews', heading: '' }] };
  const p = await savePage(s, ORG, page, 'me', 1);
  await assert.rejects(savePage(s, ORG, { ...page, slug: 'second' }, 'me', 1), /includes 1 page/);
  await assert.rejects(savePage(s, ORG, { ...page, slug: 'api' }, 'me', 5), /address/);
  assert.equal(await findPublished(s, 'acme-dallas'), null, 'drafts are not public');
  await setPageStatus(s, ORG, p.id, true, 'me');
  await assert.rejects(savePage(s, OTHER, page, 'x', 5), /taken/);
  const found = await findPublished(s, 'acme-dallas');
  assert.equal(found?.orgId, ORG);
  const html = renderPage(found!.page, { business: 'Acme & Sons', phone: '+1 214 555 0100', bookingUrl: 'javascript:alert(1)', reviews: [] }, 'https://sixxab.ai/w/acme-dallas');
  assert.match(html, /Fixed &lt;b&gt;right&lt;\/b&gt;/); assert.match(html, /Acme &amp; Sons/); assert.match(html, /href="tel:\+12145550100"/);
  assert.doesNotMatch(html, /javascript:/); assert.doesNotMatch(html, /<script>alert/);
  assert.equal((html.match(/<script/g) ?? []).length, 1, 'only the JSON-LD block');
  assert.match(html, /"@type":"FAQPage"/); assert.doesNotMatch(html, /What customers say/, 'an empty review section is left out');
  await setPageStatus(s, ORG, p.id, false, 'me');
  assert.equal(await findPublished(s, 'acme-dallas'), null);
  assert.equal((await loadPages(s, ORG))[0].status, 'draft');
});

test('an edition sets up the front desk and drafts a page, within the plan\'s edition allowance', async () => {
  const s = new MemoryStore();
  assert.deepEqual(EDITIONS.map((e) => e.id), ['hvac', 'dental', 'realestate', 'd2c', 'itservices']);
  assert.ok(EDITIONS.find((e) => e.id === 'dental')!.healthcare);
  await assert.rejects(applyEdition(s, ORG, 'hvac', 'Acme', 'Dallas', 'me', 0), /free 14-day trial/);
  const r = await applyEdition(s, ORG, 'hvac', 'Acme', 'Dallas', 'me', 1);
  assert.equal(r.pageDraft.slug, 'acme-dallas'); assert.match(r.pageDraft.title, /Dallas/);
  assert.equal((await loadFrontDesk(s, ORG)).settings.vertical, 'hvac');
  await assert.rejects(applyEdition(s, ORG, 'dental', 'Acme', 'Dallas', 'me', 1), /includes 1 edition/);
  await applyEdition(s, ORG, 'hvac', 'Acme', 'Dallas', 'me', 1);
  const dental = EDITIONS.find((e) => e.id === 'dental')!;
  const words = JSON.stringify(dental.scripts) + dental.reviewAsk;
  assert.doesNotMatch(words, /diagnos|symptom|treatment plan|prescri/i);
});

test('the unified inbox puts unanswered enquiries first, across every channel and support', async () => {
  const s = new MemoryStore();
  await addNewContact(s, ORG, { name: 'Caller', phone: '+12145550102', source: 'phone' }, 'Inbound', 'call');
  const wa = await addNewContact(s, ORG, { name: 'WhatsApper', phone: '+12145550103', source: 'whatsapp' }, 'Inbound', 'wa');
  await addNewContact(s, ORG, { name: 'Outbound prospect', source: 'apollo' }, 'me', 'x');
  await setDealStage(s, ORG, wa, 'contacted', 'me');
  await openTicket(s, ORG, { subject: 'Invoice question', customer: 'Lee', contact: 'lee@x.com', message: 'Hi' }, 'me');
  const inbox = buildInbox((await loadCrm(s, ORG)).contacts, (await loadSupport(s, ORG)).tickets, Date.now() + 5 * 60_000);
  assert.deepEqual(inbox.threads.map((t) => t.name).sort(), ['Caller', 'Lee', 'WhatsApper']);
  assert.equal(inbox.needsReply, 2);
  assert.ok(inbox.threads[0].needsReply && inbox.threads[1].needsReply && !inbox.threads[2].needsReply);
  assert.deepEqual(inbox.byChannel, { call: 1, whatsapp: 1, support: 1 });
  assert.ok((inbox.slowest ?? 0) >= 5);
});

// ---------- Routes ----------
import { osAction, osState } from '../server/routes/os.js';
import { runAudit } from '../server/routes/audit.js';
import { showSite } from '../server/routes/site.js';

const noAdmin = () => { throw Object.assign(new Error('Admins only'), { status: 403 }); };

test('the Business OS route gates features by plan and starts the trial', async () => {
  const s = new MemoryStore(), origin = 'https://sixxab.ai';
  const free = await osState(s, ORG, origin);
  assert.equal(free.access.status, 'free'); assert.equal(free.inbox, null); assert.equal(free.links.audit, 'https://sixxab.ai/audit');
  await assert.rejects(osAction(s, ORG, 'me', { action: 'review.add', review: { source: 'google', rating: 5, author: 'A' } }, origin, noAdmin), /free 14-day trial/);
  await assert.rejects(osAction(s, ORG, 'me', { action: 'plan', orgId: '00000000-0000-4000-8000-000000000000', plan: 'team' }, origin, noAdmin), /Admins only/);
  await osAction(s, ORG, 'me', { action: 'trial', plan: 'employee' }, origin, noAdmin);
  const r = await osAction(s, ORG, 'me', { action: 'edition', edition: 'hvac' }, origin, noAdmin) as { page: { slug: string } | null };
  assert.ok(r.page, 'the edition drafts a page');
  const st = await osState(s, ORG, origin);
  assert.equal(st.access.status, 'trial'); assert.ok(st.inbox); assert.deepEqual(st.applied, ['hvac']);
  assert.equal(st.pages[0].url, `https://sixxab.ai/w/${r.page!.slug}`);
  assert.ok(!('page' in st.editions[0]), 'page builders are not sent to the browser');
});

test('the audit page scores a site, refuses private addresses and saves the lead only with consent', async () => {
  const s = new MemoryStore(), now = Date.now();
  const html = '<html><head><title>Acme Heating and Air Dallas</title></head><body><a href="tel:1">Call</a></body></html>';
  const deps = { resolve: async () => ['93.184.216.34'], fetchImpl: (async () => new Response(html)) as typeof fetch, store: () => s, homeOrg: async () => ORG, now };
  const post = (fields: Record<string, string>, ip: string) => new Request('https://sixxab.ai/audit', { method: 'POST', headers: { 'x-forwarded-for': ip }, body: new URLSearchParams({ t: String(now - 5_000), ...fields }).toString() });
  const res = await runAudit(post({ site: 'acmehvac.com', calls: '40', job: '500' }, '1.1.1.1'), deps);
  const page = await res.text();
  assert.equal(res.status, 200); assert.match(page, /acmehvac\.com/); assert.match(page, /14-day free trial/); assert.match(page, /missed calls a month/);
  assert.equal(s.auditLog.length, 0, 'no consent, nothing saved');
  await runAudit(post({ site: 'acmehvac.com', email: 'owner@acmehvac.com', name: 'Ana Ruiz', consent: 'yes' }, '1.1.1.2'), deps);
  const lead = (await loadCrm(s, ORG)).contacts[0];
  assert.equal(lead.email, 'owner@acmehvac.com'); assert.equal(lead.sourceDetail, 'Free AI Business Audit'); assert.match(lead.research, /\/100/);
  const bad = await runAudit(post({ site: 'http://169.254.169.254/latest' }, '1.1.1.3'), deps);
  assert.equal(bad.status, 400); assert.match(await bad.text(), /public address/);
  const fast = await runAudit(new Request('https://sixxab.ai/audit', { method: 'POST', body: new URLSearchParams({ site: 'a.com', t: String(now) }).toString() }), deps);
  assert.match(await fast.text(), /press the button again/);
});

test('a published page is served at /w/<slug> with the reviews the owner chose', async () => {
  const s = new MemoryStore();
  await osAction(s, ORG, 'me', { action: 'trial', plan: 'team' }, 'https://sixxab.ai', noAdmin);
  const { page } = await osAction(s, ORG, 'me', { action: 'page.save', page: { slug: 'smile-dental', title: 'Smile Dental', sections: [{ kind: 'hero', heading: 'Hi', body: 'Welcome' }, { kind: 'reviews', heading: 'Patients say' }] } }, 'https://sixxab.ai', noAdmin) as { page: { id: string } };
  const { id } = await osAction(s, ORG, 'me', { action: 'review.add', review: { source: 'google', rating: 5, author: 'Rita K', text: 'Lovely team' } }, 'https://sixxab.ai', noAdmin) as { id: string };
  await osAction(s, ORG, 'me', { action: 'review.show', id, show: true }, 'https://sixxab.ai', noAdmin);
  const get = () => showSite(new Request('https://sixxab.ai/api/platform?route=site&slug=smile-dental'), s);
  assert.equal((await get()).status, 404, 'not until published');
  await osAction(s, ORG, 'me', { action: 'page.publish', id: page.id, on: true }, 'https://sixxab.ai', noAdmin);
  const res = await get();
  const body = await res.text();
  assert.equal(res.status, 200); assert.match(body, /Lovely team/); assert.match(body, /Rita K\./); assert.match(body, /href="https:\/\/sixxab\.ai\/l\//, 'the page links to the lead form');
});

// ---------- Security fixes from review ----------
test('IPv6 counts as public only in global unicast; every mapped or special form is refused', () => {
  for (const ip of ['::ffff:7f00:1', '::ffff:a9fe:a9fe', '::127.0.0.1', '0:0:0:0:0:0:0:1', 'fec0::1', '2002:7f00:1::', '::ffff:0:10.0.0.1', '64:ff9b::a00:1', '2001:db8::1', '2001:0:1::1', 'fe80::1%eth0', 'not-an-ip', '300.1.1.1'])
    assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ['2606:4700:4700::1111', '2a00:1450:4001::200e', '1.1.1.1']) assert.ok(!isPrivateAddress(ip), ip);
});

test('a hostile page cannot slow the audit down (linear reading)', () => {
  for (const chunk of ['<meta name="description" ', '<script', '<a href="', '<title', 'application/ld+json>', '<style ']) {
    const html = chunk.repeat(Math.floor(600_000 / chunk.length));
    const t0 = performance.now();
    readSignals({ https: true, ms: 1, bytes: html.length, status: 200, html });
    assert.ok(performance.now() - t0 < 1_500, `${chunk.trim()} took too long`);
  }
});

test('nobody can take over another business\'s page address, not even by writing memory', async () => {
  const s = new MemoryStore();
  const page = { slug: 'victim-plumbing', title: 'Victim Plumbing', sections: [{ kind: 'hero', heading: 'Hi', body: 'x' }] };
  const v = await savePage(s, ORG, page, 'owner', 5);
  await setPageStatus(s, ORG, v.id, true, 'owner', 5);
  // The attacker's agent writes the old claim text into memory, then saves and publishes the same address.
  await s.remember({ id: 'm1', orgId: OTHER, kind: 'note', text: 'os.page.slug:victim-plumbing', agentId: 'x', at: '2099-01-01T00:00:00Z' });
  await assert.rejects(savePage(s, OTHER, page, 'attacker', 5), /taken/);
  assert.equal((await findPublished(s, 'victim-plumbing'))?.orgId, ORG);
  await assert.rejects(savePage(s, ORG, { ...page, id: v.id, slug: 'renamed-live' }, 'owner', 5), /Take the page down/);
});

test('a free account can hold only a few page addresses', async () => {
  const s = new MemoryStore();
  let p = await savePage(s, ORG, { slug: 'addr-0', title: 'T', sections: [{ kind: 'hero', heading: 'H', body: 'b' }] }, 'me', 1);
  for (let i = 0; i < 4; i++) {
    await setPageStatus(s, ORG, p.id, true, 'me', 1);
    await setPageStatus(s, ORG, p.id, false, 'me', 1);
    p = await savePage(s, ORG, { id: p.id, slug: `addr-${i + 1}`, title: 'T' }, 'me', 1);
  }
  await assert.rejects(setPageStatus(s, ORG, p.id, true, 'me', 1), /all your page addresses/);
  await setPageStatus(s, ORG, (await savePage(s, ORG, { id: p.id, slug: 'addr-0', title: 'T' }, 'me', 1)).id, true, 'me', 1);
});

test('the audit saves one lead per email and site a day, marked unverified', async () => {
  const s = new MemoryStore(), now = Date.now();
  const deps = { resolve: async () => ['93.184.216.34'], fetchImpl: (async () => new Response('<title>Acme Heating Dallas</title>')) as typeof fetch, store: () => s, homeOrg: async () => ORG, now };
  const post = (ip: string) => new Request('https://sixxab.ai/audit', { method: 'POST', headers: { 'x-forwarded-for': ip }, body: new URLSearchParams({ t: String(now - 5_000), site: 'acme.com', email: 'a@acme.com', consent: 'yes' }).toString() });
  await runAudit(post('2.2.2.1'), deps); await runAudit(post('2.2.2.2'), deps);
  const leads = (await loadCrm(s, ORG)).contacts;
  assert.equal(leads.length, 1); assert.match(leads[0].checkFirst, /not verified/);
});

test('the live audit fetch refuses to connect to a private address even when asked directly', async () => {
  const { pinnedFetch } = await import('../server/routes/audit.js');
  await assert.rejects(pinnedFetch('http://localhost:9/'), /public address/);
});

// ---------- Fixes from code review ----------
import { recordNote } from '../core/crm.js';

test('edits to a live page stay a draft until the owner publishes them again', async () => {
  const s = new MemoryStore();
  const p = await savePage(s, ORG, { slug: 'live-page', title: 'Version one', sections: [{ kind: 'hero', heading: 'One', body: 'b' }] }, 'me', 5);
  await setPageStatus(s, ORG, p.id, true, 'me', 5);
  await savePage(s, ORG, { id: p.id, slug: 'live-page', title: 'Half-written', sections: [{ kind: 'hero', heading: 'TODO', body: 'b' }] }, 'me', 5);
  assert.equal((await findPublished(s, 'live-page'))!.page.title, 'Version one');
  assert.equal((await loadPages(s, ORG))[0].changed, true);
  await setPageStatus(s, ORG, p.id, true, 'me', 5);
  assert.equal((await findPublished(s, 'live-page'))!.page.title, 'Half-written');
  assert.equal((await loadPages(s, ORG))[0].changed, false);
});

test('someone who writes again after an answer is waiting in the inbox again, even as a customer', async () => {
  const s = new MemoryStore();
  const id = await addNewContact(s, ORG, { name: 'Repeat', phone: '+12145550199', source: 'phone' }, 'Inbound', 'call');
  await setDealStage(s, ORG, id, 'won', 'me');
  let inbox = buildInbox((await loadCrm(s, ORG)).contacts, []);
  assert.equal(inbox.threads.length, 0, 'an answered customer is not in the inbox');
  await new Promise((r) => setTimeout(r, 5));
  await recordNote(s, ORG, id, 'note', 'Asked again through the phone line.', 'Inbound');
  inbox = buildInbox((await loadCrm(s, ORG)).contacts, []);
  assert.equal(inbox.needsReply, 1); assert.equal(inbox.threads[0].name, 'Repeat');
});

test('switching a plan off stops invoices at the old fee', async () => {
  const s = new MemoryStore();
  await activatePlan(s, ORG, 'team', 'USD', true, 'admin');
  await activatePlan(s, ORG, 'team', 'USD', false, 'admin');
  const last = s.auditLog.filter((e) => e.action === 'billing.plan').at(-1)!;
  assert.equal(last.detail.monthlyFee, 0);
  assert.equal((await loadAccess(s, ORG)).plan.id, 'free');
});

test('the landing page audit box (GET /audit?site=) runs the audit at once and saves nothing', async () => {
  const { quickAudit } = await import('../server/routes/audit.js');
  const s = new MemoryStore();
  const deps = { resolve: async () => ['93.184.216.34'], fetchImpl: (async () => new Response('<title>Acme Heating and Air</title>')) as typeof fetch, store: () => s, homeOrg: async () => ORG };
  const page = await (await quickAudit(new Request('https://sixxab.ai/audit?site=acmehvac.com', { headers: { 'x-forwarded-for': '7.7.7.7' } }), deps)).text();
  assert.match(page, /Grade [ABCDF]/); assert.match(page, /acmehvac\.com/);
  assert.equal(s.auditLog.length, 0);
  assert.match(await (await quickAudit(new Request('https://sixxab.ai/audit'), deps)).text(), /Run my free audit/);
  assert.match(await (await quickAudit(new Request('https://sixxab.ai/audit?site=http://10.0.0.1'), deps)).text(), /public address/);
});
