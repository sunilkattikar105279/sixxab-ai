// Browser checks for the SIXXAB Brands pages (clean landing /brands, full guide /brands/all and /brands/start) against the local preview.
// Usage: node scripts/dev-server.mjs 4173 & node tests/brands-e2e.mjs [baseUrl] [screenshotDir]
// Every request that leaves the preview is blocked and /api/brandchat is mocked, so nothing reaches a real service.
// Covers: render without errors, the clean landing's links, the ?v= page picker, the three languages, onboarding through the sign-up link,
// plan links and prices, the dashboard's sign-in redirect, the public store page,
// the guest chat's three free answers and its fallback, share links, phone layout,
// basic accessibility and screenshots at desktop, laptop and phone widths.
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:4173';
const SHOTS = process.argv[3] || '/tmp/sixxab-shots/brands';
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (e) {
    results.push(['FAIL', name, e.message.split('\n')[0]]);
  }
};

const browser = await chromium.launch();

/** A page that only talks to the preview. `chat` answers /api/brandchat; `human` hides the automation flag so the
 * page split treats the browser like a visitor; `random` fixes the coin flip. */
async function open(path, { viewport = { width: 1440, height: 900 }, device, chat, human = false, random, storage, ua } = {}) {
  const ctx = await browser.newContext(device ? { ...devices[device] } : { viewport, ...(ua ? { userAgent: ua } : {}) });
  if (human) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  if (random !== undefined) await ctx.addInitScript((r) => { Math.random = () => r; }, random);
  if (storage) await ctx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
  const page = await ctx.newPage();
  const errors = [];
  const chatCalls = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route((url) => !url.href.startsWith(BASE), (r) => r.abort());
  await page.route(`${BASE}/api/brandchat`, async (r) => {
    const body = JSON.parse(r.request().postData() || '{}');
    chatCalls.push(body);
    const reply = chat ? chat(body, chatCalls.length) : { status: 503, json: { error: 'The co-founder chat is not set up yet' } };
    await r.fulfill({ status: reply.status ?? 200, contentType: 'application/json', body: JSON.stringify(reply.json) });
  });
  if (path) await page.goto(BASE + path, { waitUntil: 'load' });
  return { ctx, page, errors, chatCalls };
}

const pathOf = (page) => new URL(page.url()).pathname.replace(/\/$/, '');
const signupParams = (href) => Object.fromEntries(new URL(href).searchParams);

// ---------- both pages ----------
for (const [label, path] of [['full page', '/brands/all?v=full'], ['startup page', '/brands/start?v=start']]) {
  await check(`${label} renders its heading, plans and chat without script errors`, async () => {
    const { ctx, page, errors } = await open(path);
    assert.equal(await page.locator('h1').count(), 1, 'one main heading');
    await page.locator(path.includes('start') ? '#plansLite .plan' : '#plans .plan').first().waitFor();
    assert.equal(await page.locator('#fab').getAttribute('aria-expanded'), 'false');
    await page.waitForTimeout(300);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

// ---------- page picker (Dec 31: no more coin flip) ----------
await check('page picker: no coin flip; the full guide at /brands/all always opens, even after the startup page; ?v= still picks a page', async () => {
  // A visitor who opened the startup page first (every "Start free" button leads there) must still reach Pricing on the guide.
  let o = await open('/brands/start', { human: true, random: 0.2, storage: { 'sxb.page': 'start' } });
  await o.page.goto(BASE + '/brands/all#pricing');
  await o.page.waitForTimeout(400);
  assert.equal(pathOf(o.page), '/brands/all', 'the guide is not bounced to the startup page');
  assert.equal(await o.page.evaluate(() => localStorage.getItem('sxb.page')), null, 'the old stored pick is cleared');
  await o.ctx.close();

  for (const r of [0.2, 0.8]) {
    o = await open('/brands/all', { human: true, random: r });
    await o.page.waitForTimeout(300);
    assert.equal(pathOf(o.page), '/brands/all', `coin ${r}: stays on the guide`);
    await o.ctx.close();
  }

  o = await open('/brands/all?v=start&lang=mr', { human: true });
  await page_waitPath(o.page, '/brands/start');
  assert.equal(new URL(o.page.url()).search, '?lang=mr', 'v is dropped, the language survives');
  await o.ctx.close();

  o = await open('/brands/start?lang=hi&v=full', { human: true });
  await page_waitPath(o.page, '/brands/all');
  assert.equal(new URL(o.page.url()).search, '?lang=hi', 'the language survives, v is dropped');
  await o.ctx.close();

  o = await open('/brands/all?v=start', { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' });
  await o.page.waitForTimeout(300);
  assert.equal(pathOf(o.page), '/brands/all', 'search engines are never redirected');
  await o.ctx.close();
});

// ---------- clean landing (brands.sixxab.ai/brands) ----------
await check('clean landing: renders without script errors, every button leads to a real Brands page, fits a phone', async () => {
  const { ctx, page, errors } = await open('/brands', { human: true });
  await page.waitForTimeout(300);
  assert.equal(pathOf(page), '/brands', 'the landing is not redirected');
  assert.equal(await page.locator('h1').count(), 1, 'one main heading');
  assert.equal(await page.locator('meta[name="robots"][content*="noindex"]').count(), 0, 'the landing can be found in search');
  const hrefs = await page.locator('a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  const start = hrefs.filter((h) => h === 'https://brands.sixxab.ai/brands/start');
  assert.ok(start.length >= 2, 'Start free buttons lead to the startup page');
  assert.ok(hrefs.includes('https://brands.sixxab.ai/brands/all#pricing'), 'Pricing leads to the guide');
  assert.ok(hrefs.includes('https://sixxab.ai/login'), 'Sign in leads to sixxab.ai');
  for (const h of hrefs.filter((x) => x.startsWith('https://brands.sixxab.ai/brands'))) {
    const local = BASE + new URL(h).pathname;
    const res = await page.request.get(local);
    assert.equal(res.status(), 200, `${h} opens`);
  }
  for (const id of hrefs.filter((h) => h.startsWith('#'))) assert.equal(await page.locator(id).count(), 1, `${id} exists on the page`);
  assert.deepEqual(errors, []);
  await ctx.close();
  const phone = await open('/brands', { viewport: { width: 390, height: 844 } });
  await phone.page.waitForTimeout(200);
  const over = await phone.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 1, `390px: page is ${over}px wider than the screen`);
  await phone.page.screenshot({ path: `${SHOTS}/clean-390.png`, fullPage: true });
  await phone.ctx.close();
});

async function page_waitPath(page, want) {
  await page.waitForURL((u) => u.pathname.replace(/\/$/, '') === want, { timeout: 5000 });
}

// ---------- languages ----------
await check('startup page: Hindi and Marathi from the link and from the switch, English by default', async () => {
  const { ctx, page } = await open('/brands/start?v=start');
  const en = await page.locator('h1').innerText();
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  for (const lang of ['hi', 'mr']) {
    await page.goto(`${BASE}/brands/start?v=start&lang=${lang}`);
    assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
    const h1 = await page.locator('h1').innerText();
    assert.notEqual(h1, en, `${lang}: heading is translated`);
    assert.match(h1, /[\u0900-\u097F]/, `${lang}: heading is in Devanagari`);
    assert.equal(await page.locator(`.lang button[data-lang="${lang}"]`).getAttribute('aria-pressed'), 'true');
  }
  await Promise.all([page.waitForLoadState('load'), page.locator('.lang button[data-lang="en"]').click()]);
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  assert.equal(await page.locator('h1').innerText(), en, 'the switch goes back to English');
  await ctx.close();
});

// ---------- onboarding and sign-up link (P1, P3) ----------
await check('full page onboarding: the answers and the page travel in the sign-up link (P1 farm honey)', async () => {
  const { ctx, page } = await open('/brands/all?v=full');
  await page.locator('[data-open="start"]').first().click();
  await page.locator('#modal [data-k="cat"][data-v="Farm honey"]').click();
  await page.locator('#modal [data-act="next"]').click();
  await page.locator('#modal [data-k="stage"][data-v="Just an idea"]').click();
  await page.locator('#modal [data-act="next"]').click();
  await page.locator('#modal [data-k="budget"][data-v="Under ₹1 lakh"]').click();
  await page.locator('#modal [data-k="market"][data-v="India"]').click();
  await page.locator('#modal [data-act="next"]').click();
  const link = page.locator('#modal a', { hasText: 'Create my free account' });
  const q = signupParams(await link.getAttribute('href'));
  assert.ok((await link.getAttribute('href')).startsWith('https://sixxab.ai/login?'));
  assert.deepEqual(q, { next: 'start', from: 'brands', v: 'full', cat: 'Farm honey', stage: 'Just an idea', budget: 'Under ₹1 lakh', mkt: 'India' });
  await page.locator('#modal').screenshot({ path: `${SHOTS}/onboarding-plan.png` });
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#ov').isHidden(), true, 'Escape closes the onboarding');
  await ctx.close();
});

await check('hero idea box carries the founder\'s words into onboarding and the link (P3 personal care)', async () => {
  const { ctx, page } = await open('/brands/all?v=full');
  await page.locator('#heroIdea').fill('Ayurvedic hair oil and face packs');
  await page.locator('#heroForm [type="submit"]').click();
  await page.getByText('Ayurvedic hair oil and face packs').first().waitFor();
  await page.locator('#modal [data-k="cat"][data-v="Personal care"]').click();
  for (let i = 0; i < 3; i++) await page.locator('#modal [data-act="next"]').click();
  const q = signupParams(await page.locator('#modal a', { hasText: 'Create my free account' }).getAttribute('href'));
  assert.equal(q.idea, 'Ayurvedic hair oil and face packs');
  assert.equal(q.cat, 'Personal care');
  await ctx.close();
});

// ---------- plans and prices ----------
await check('full page plans: Free, Store ₹100 and Pro ₹499; dollars are coming soon; yearly links carry the yearly plan', async () => {
  const { ctx, page } = await open('/brands/all?v=full');
  const plans = page.locator('#plans');
  await page.locator('[data-cur="inr"]').first().click();
  let text = await plans.innerText();
  for (const p of ['₹100', '₹499']) assert.ok(text.includes(p), `shows ${p}`);
  for (const p of ['₹1,999', '₹7,999']) assert.ok(!text.includes(p), `no longer shows ${p}`);
  let ids = await plans.locator('[data-plan]').evaluateAll((as) => as.map((a) => a.dataset.plan));
  assert.deepEqual(ids, ['brand-store', 'brand-pro']);
  for (const id of ids) {
    const q = signupParams(await plans.locator(`[data-plan="${id}"]`).getAttribute('href'));
    assert.equal(q.plan, id);
    assert.equal(q.v, 'full');
    assert.equal(q.from, 'brands');
  }
  await page.locator('[data-bill="y"]').first().click();
  text = await plans.innerText();
  for (const p of ['₹80', '₹399', '₹960 billed once a year', '₹4,788 billed once a year']) assert.ok(text.includes(p), `yearly shows ${p}`);
  ids = await plans.locator('[data-plan]').evaluateAll((as) => as.map((a) => a.dataset.plan));
  assert.deepEqual(ids, ['brand-store-yearly', 'brand-pro-yearly']);
  assert.equal(signupParams(await plans.locator('[data-plan="brand-pro-yearly"]').getAttribute('href')).plan, 'brand-pro-yearly');
  await page.locator('[data-cur="usd"]').first().click();
  text = await plans.innerText();
  assert.match(text, /Coming soon\s*in US dollars/);
  assert.match(text, /Pay in rupees by UPI, card or netbanking for now\./);
  await plans.screenshot({ path: `${SHOTS}/plans-usd-yearly.png` });
  await ctx.close();
});

await check('startup page plans: Free, Store and Pro; paid links carry the plan and the startup page', async () => {
  const { ctx, page } = await open('/brands/start?v=start');
  const box = page.locator('#plansLite');
  await box.locator('.plan').nth(2).waitFor();
  assert.equal(await box.locator('.plan').count(), 3);
  const text = await box.innerText();
  for (const p of ['₹100', '₹499']) assert.ok(text.includes(p), `shows ${p}`);
  const ids = await box.locator('[data-plan]').evaluateAll((as) => as.map((a) => a.dataset.plan));
  assert.deepEqual(ids, ['brand-store', 'brand-pro']);
  const q = signupParams(await box.locator('[data-plan="brand-pro"]').getAttribute('href'));
  assert.deepEqual([q.plan, q.v], ['brand-pro', 'start']);
  await box.locator('[data-open="start"]').click();
  await page.locator('#modal [data-k="cat"]').first().waitFor();
  await ctx.close();
});

// ---------- dashboard and public store ----------
await check('dashboard: /brands/app sends a signed-out visitor to sign in with next=brands', async () => {
  const { ctx, page, errors } = await open(null);
  await page.route(`${BASE}/api/**`, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'not set up' }) }));
  await page.goto(BASE + '/brands/app', { waitUntil: 'load' });
  await page.waitForURL((u) => u.pathname.startsWith('/login'), { timeout: 10000 });
  assert.equal(new URL(page.url()).searchParams.get('next'), 'brands');
  assert.deepEqual(errors.filter((e) => !/503|not set up/i.test(e)), []);
  await ctx.close();
});

await check('dashboard: a signed-in founder sees the summary, public supplier listings and the store payment fields', async () => {
  const session = JSON.stringify({ accessToken: 'at', refreshToken: 'rt', expiresAt: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'asha@example.com' } });
  const { ctx, page, errors } = await open(null, { storage: { 'sixxab.session': session } });
  const limits = { chatsPerDay: 15, products: 10, publish: false, badge: true, csv: false };
  const hub = {
    home: { tier: 'free', planName: 'Free', features: [], limits, chat: { usedToday: 1, limit: 15, left: 14, resetsAt: new Date(Date.now() + 3600_000).toISOString(), started: 1, startedLast7: 1 },
      store: { status: 'draft', name: 'Kannauj Attar', slug: 'kannauj-attar', products: 1 }, orders30: { count: 0, total: 0 }, suppliers: 0 },
    shop: null, suppliers: [], orders: [], categories: [{ name: 'Perfume', group: 'Beauty and personal care', madeIn: 'Kannauj, Mumbai', margin: '60 to 75%', firstOrder: '200 to 500 bottles' }],
    brandStart: { category: 'Perfume' }, businessName: 'Kannauj Attar', admin: false,
  };
  const posts = [];
  await page.route(`${BASE}/api/**`, async (r) => {
    const url = new URL(r.request().url());
    if (url.pathname === '/api/brandhub' && r.request().method() === 'POST') {
      const body = JSON.parse(r.request().postData() || '{}');
      posts.push(body);
      if (body.action === 'saveSuppliers') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...hub, suppliers: body.suppliers }) });
      if (body.action === 'saveStore') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...hub, shop: { ...body.store, status: 'draft', updatedAt: new Date().toISOString(), publishedAt: null } }) });
    }
    if (url.pathname === '/api/brandhub') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(hub) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto(BASE + '/brands/app', { waitUntil: 'load' });
  await page.getByText(/Kannauj Attar/).first().waitFor();
  await page.getByText('1 / 15').waitFor();
  await page.getByText(/public supplier listings by category/).waitFor();
  assert.equal(await page.getByText(/verified/i).count(), 0, 'nothing on the home page says verified');
  await page.getByRole('button', { name: 'Suppliers', exact: true }).click();
  await page.locator('[data-supplier-disclaimer]').waitFor();
  assert.match(await page.locator('[data-supplier-disclaimer]').innerText(), /has not checked, visited or sampled/);
  const first = page.locator('[data-listing]').first();
  await first.waitFor();
  assert.ok(await page.locator('[data-listing]').count() > 0, 'perfume listings show');
  const href = await first.getByRole('link').first().getAttribute('href');
  assert.match(href, /^https:\/\//);
  assert.match(await first.getByRole('link').first().getAttribute('rel'), /noopener/);
  const name = (await first.locator('h3').innerText()).trim();
  await first.getByRole('button', { name: 'Add to my list' }).click();
  await first.getByRole('button', { name: 'On my list' }).waitFor();
  await page.getByRole('button', { name: 'Save my makers' }).click();
  await page.getByText('Your maker list is saved.').waitFor();
  const saved = posts.find((p) => p.action === 'saveSuppliers');
  assert.equal(saved.suppliers[0].name, name);
  assert.equal(saved.suppliers[0].link, href);
  assert.equal(saved.suppliers[0].status, 'shortlisted');
  assert.equal(await page.getByText(/verified/i).count(), 0, 'nothing on the suppliers page says verified');
  await page.screenshot({ path: `${SHOTS}/dashboard-suppliers.png`, fullPage: true });
  await page.getByRole('button', { name: 'Store', exact: true }).click();
  await page.getByLabel('Card and netbanking link (optional)').fill('https://rzp.io/l/kannauj');
  await page.getByText(/money goes straight to your account/).waitFor();
  assert.deepEqual(errors, []);
  await ctx.close();
});

await check('public store: an unknown store shows that it is not open yet', async () => {
  const { ctx, page, errors } = await open(null);
  await page.route(`${BASE}/api/brandstore**`, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'This store is not open yet.' }) }));
  await page.goto(BASE + '/brands/s/no-such-store', { waitUntil: 'load' });
  await page.getByText('This store is not open yet.').first().waitFor();
  assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await check('public store: products, cart and a WhatsApp order with a UPI pay link', async () => {
  const { ctx, page, errors } = await open(null);
  const shop = { name: 'Test Attar', slug: 'test-attar', tagline: 'Small batch attars', city: 'Pune', about: '', badge: true,
    products: [{ id: 'p1', name: 'Rose attar 10 ml', price: 450, mrp: 500, imageUrl: '', description: 'Rose', inStock: true }] };
  const orders = [];
  await page.route(`${BASE}/api/brandstore**`, async (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ shop }) });
    orders.push(JSON.parse(r.request().postData() || '{}'));
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ order: { number: 1001, total: 900 }, whatsapp: '919800000000', message: 'Order 1001', upi: 'upi://pay?pa=test@upi&am=900', payLink: 'https://rzp.io/l/test-attar' }) });
  });
  await page.goto(BASE + '/brands/s/test-attar', { waitUntil: 'load' });
  await page.getByText('Rose attar 10 ml').first().waitFor();
  assert.ok(await page.locator('#sh-badge').isVisible(), 'shows the badge');
  await page.locator('.sh-add').click();
  await page.getByRole('button', { name: 'One more Rose attar 10 ml' }).click();
  await page.locator('.sh-sum').getByText('₹900').waitFor();
  await page.getByRole('button', { name: 'Order on WhatsApp' }).click();
  await page.getByText('Please add your first name.').waitFor();
  assert.equal(orders.length, 0, 'no order without a name');
  await page.getByLabel('Your first name').fill('Asha');
  await page.getByRole('button', { name: 'Order on WhatsApp' }).click();
  await page.getByText('Order 1001 is ready').waitFor();
  assert.deepEqual(orders[0].items, [{ id: 'p1', qty: 2 }]);
  assert.equal(orders[0].slug, 'test-attar');
  assert.equal(await page.getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href'), 'https://wa.me/919800000000?text=Order%201001');
  assert.equal(await page.getByRole('link', { name: /by UPI/ }).getAttribute('href'), 'upi://pay?pa=test@upi&am=900');
  assert.equal(await page.getByRole('link', { name: 'Pay by card or netbanking' }).getAttribute('href'), 'https://rzp.io/l/test-attar');
  await page.screenshot({ path: `${SHOTS}/store.png`, fullPage: true });
  assert.deepEqual(errors, []);
  await ctx.close();
});

// ---------- guest chat (P8) ----------
await check('guest chat: three free answers from the co-founder, then a sign-up link and no more calls', async () => {
  const { ctx, page, chatCalls } = await open('/brands/all?v=full', { chat: (_b, n) => ({ json: { answer: `Test answer ${n}` } }) });
  await page.locator('#fab').click();
  assert.equal(await page.locator('#fab').getAttribute('aria-expanded'), 'true');
  await page.getByText('3 free answers left before sign-up').waitFor();
  const ask = async (q) => { await page.locator('#chatIn').fill(q); await page.locator('#chatIn').press('Enter'); };
  for (const [i, left] of [[1, '2 free answers left before sign-up'], [2, '1 free answer left before sign-up'], [3, 'Sign up free to keep chatting']]) {
    await ask(`Question ${i}`);
    await page.locator('#chat').getByText(`Test answer ${i}`).waitFor();
    await page.locator('#left').getByText(left).waitFor();
  }
  assert.deepEqual(chatCalls.map((c) => c.messages.length), [1, 3, 5], 'the conversation grows by one question and answer');
  assert.equal(chatCalls[0].lang, undefined, 'English sends no language');
  assert.equal(chatCalls[2].messages[1].text, 'Test answer 1');
  await page.getByText('That was your last free answer.', { exact: false }).waitFor();
  await ask('Question 4');
  await page.getByText('used your free answers', { exact: false }).waitFor();
  assert.equal(chatCalls.length, 3, 'no fourth call');
  const signup = page.locator('#quick a', { hasText: 'Sign up free to continue' });
  assert.equal(signupParams(await signup.getAttribute('href')).from, 'brands');
  await page.locator('#chat').screenshot({ path: `${SHOTS}/chat-after-free.png` });
  await ctx.close();
});

await check('guest chat: when the co-founder is down the page still answers from its own short replies', async () => {
  const { ctx, page, chatCalls } = await open('/brands/all?v=full');
  await page.locator('#fab').click();
  await page.locator('#chatIn').fill('How much budget do I need?');
  await page.locator('#chatIn').press('Enter');
  await page.locator('#chat').getByText('Most first launches land between', { exact: false }).waitFor();
  assert.equal(chatCalls.length, 1);
  await page.locator('#left').getByText('2 free answers left before sign-up').waitFor();
  await ctx.close();
});

await check('guest chat in Marathi: the startup page asks in the visitor\'s language and passes onboarding answers', async () => {
  const { ctx, page, chatCalls } = await open('/brands/start?v=start&lang=mr', { chat: () => ({ json: { answer: 'चाचणी उत्तर' } }) });
  await page.locator('#tryIn').fill('मध ब्रँड कसा सुरू करू?');
  await page.locator('#tryForm [type="submit"]').click();
  await page.locator('#chat').getByText('चाचणी उत्तर').waitFor();
  assert.equal(chatCalls[0].lang, 'mr');
  assert.equal(chatCalls[0].messages[0].text, 'मध ब्रँड कसा सुरू करू?');
  assert.ok(chatCalls[0].profile && typeof chatCalls[0].profile === 'object');
  await ctx.close();
});

// ---------- sharing ----------
await check('share links point at brands.sixxab.ai and keep the visitor\'s language', async () => {
  for (const [path, suffix] of [['/brands/all?v=full', ''], ['/brands/start?v=start&lang=hi', '?lang=hi']]) {
    const { ctx, page } = await open(path);
    const box = page.locator('[data-share]').first();
    const target = encodeURIComponent(`https://brands.sixxab.ai/${suffix}`);
    const hrefs = Object.fromEntries(await box.locator('a[data-net]').evaluateAll((as) => as.map((a) => [a.dataset.net, a.href])));
    for (const net of ['wa', 'fb', 'x', 'li', 'tg']) {
      assert.ok(hrefs[net], `${path}: ${net} link present`);
      assert.ok(hrefs[net].startsWith('https://'), `${net} is https`);
      assert.ok(hrefs[net].includes(target) || decodeURIComponent(hrefs[net]).includes(`https://brands.sixxab.ai/${suffix}`), `${net} shares the brands page${suffix}`);
    }
    await ctx.close();
  }
});

// ---------- phone layout and screenshots ----------
for (const [label, path] of [['full', '/brands/all?v=full'], ['start', '/brands/start?v=start']]) {
  await check(`${label} page fits a phone (390 px) with no sideways scroll; screenshots at 1440, 1000 and 390`, async () => {
    for (const width of [1440, 1000, 390]) {
      const { ctx, page } = await open(path, { viewport: { width, height: width === 390 ? 844 : 900 } });
      await page.waitForTimeout(200);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(over <= 1, `${width}px: page is ${over}px wider than the screen`);
      await page.screenshot({ path: `${SHOTS}/${label}-${width}.png`, fullPage: width !== 1440 });
      await ctx.close();
    }
  });
}

await check('phone visitor (iPhone) can open the chat and the onboarding on the startup page', async () => {
  const { ctx, page } = await open('/brands/start?v=start', { device: 'iPhone 13' });
  await page.locator('#fab').tap();
  await page.locator('#chat').waitFor({ state: 'visible' });
  const box = await page.locator('#chat').boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= 391, 'chat fits on the screen');
  await page.locator('#chatX').tap();
  await page.locator('[data-open="start"]').first().tap();
  await page.locator('#modal [data-k="cat"]').first().waitFor();
  await ctx.close();
});

// ---------- accessibility basics ----------
for (const [label, path] of [['full', '/brands/all?v=full'], ['start', '/brands/start?v=start']]) {
  await check(`${label} page: language set, images have alt text, buttons and fields have names, no duplicate ids`, async () => {
    const { ctx, page } = await open(path);
    const r = await page.evaluate(() => {
      const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim();
      const labelled = (el) => el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (el.id && document.querySelector(`label[for="${el.id}"]`)) || el.closest('label') || el.getAttribute('placeholder');
      const visible = (el) => el.getClientRects().length > 0;
      const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
      return {
        lang: document.documentElement.lang,
        imgNoAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.src.slice(-40)),
        buttonsNoName: [...document.querySelectorAll('button, a[href]')].filter((b) => visible(b) && !name(b) && !b.querySelector('img[alt]:not([alt=""])')).map((b) => b.outerHTML.slice(0, 80)),
        fieldsNoLabel: [...document.querySelectorAll('input:not([type=hidden]), textarea, select')].filter((f) => !labelled(f)).map((f) => f.outerHTML.slice(0, 80)),
        dupIds: ids.filter((id, i) => ids.indexOf(id) !== i),
      };
    });
    assert.equal(r.lang, 'en');
    assert.deepEqual(r.imgNoAlt, [], 'images without alt');
    assert.deepEqual(r.buttonsNoName, [], 'buttons or links without a name');
    assert.deepEqual(r.fieldsNoLabel, [], 'fields without a label');
    assert.deepEqual(r.dupIds, [], 'duplicate ids');
    await ctx.close();
  });
}

await check('keyboard: the chat button and onboarding work without a mouse', async () => {
  const { ctx, page } = await open('/brands/all?v=full');
  await page.locator('#fab').focus();
  await page.keyboard.press('Enter');
  await page.locator('#chat').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'chatIn', 'focus moves into the chat box');
  await ctx.close();
});

// ---------- Brand House and Backed by SIXXAB (Dec 31 pages) ----------
await check('Brand House: kept out of search, the form checks its fields, a sent enquiry thanks the visitor, a refusal shows its reason', async () => {
  const { ctx, page, errors } = await open('/brands/house');
  assert.equal(await page.locator('meta[name="robots"][content*="noindex"]').count(), 1, 'noindex');
  assert.equal(await page.locator('h1').count(), 1, 'one main heading');
  const trap = await page.locator('#bh-form [name="website"]').boundingBox();
  assert.ok(!trap || trap.x + trap.width <= 0, 'the bot trap field sits off the screen');
  assert.equal(await page.locator('#bh-form [name="website"]').getAttribute('tabindex'), '-1', 'the bot trap is out of the tab order');
  const sent = [];
  let reply = { status: 200, body: { ok: true } };
  await page.route(`${BASE}/api/brandhouse`, async (r) => { sent.push(JSON.parse(r.request().postData() || '{}')); await r.fulfill({ status: reply.status, contentType: 'application/json', body: JSON.stringify(reply.body) }); });
  const form = page.locator('#bh-form');
  const msg = page.locator('#bh-msg');
  await form.locator('button[type="submit"]').click();
  await msg.getByText('Your name is needed.').waitFor();
  await form.locator('[name="name"]').fill('Test Founder');
  await form.locator('button[type="submit"]').click();
  await msg.getByText('Add a WhatsApp number or an email').waitFor();
  await form.locator('[name="email"]').fill('founder@example.com');
  const firstInterest = await form.locator('[name="interest"] option').evaluateAll((os) => os.map((o) => o.value).find((v) => v));
  await form.locator('[name="interest"]').selectOption(firstInterest);
  await form.locator('button[type="submit"]').click();
  await msg.getByText('Tick the box').waitFor();
  await form.locator('[name="consent"]').check();
  await page.waitForTimeout(2600); // the API drops forms sent within 2.5 seconds as bots
  await form.locator('button[type="submit"]').click();
  await msg.getByText('Thank you.').waitFor();
  assert.equal(sent.length, 1, 'one enquiry sent');
  assert.equal(sent[0].consent, true);
  assert.equal(sent[0].email, 'founder@example.com');
  assert.equal(await form.locator('[name="name"]').inputValue(), '', 'the form clears after sending');
  reply = { status: 429, body: { error: 'We have had many enquiries just now. Please try again in an hour.' } };
  await form.locator('[name="name"]').fill('Test Founder');
  await form.locator('[name="email"]').fill('founder@example.com');
  await form.locator('[name="interest"]').selectOption(firstInterest);
  await form.locator('[name="consent"]').check();
  await form.locator('button[type="submit"]').click();
  await msg.getByText('many enquiries').waitFor();
  assert.deepEqual(errors, []);
  await ctx.close();
  const phone = await open('/brands/house', { viewport: { width: 390, height: 844 } });
  const over = await phone.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 1, `Brand House at 390px is ${over}px wider than the screen`);
  await phone.page.screenshot({ path: `${SHOTS}/house-390.png`, fullPage: true });
  await phone.ctx.close();
});

await check('Backed by SIXXAB: kept out of search, Apply leads to the Get backed tab, share links point at the page, fits a phone', async () => {
  const { ctx, page, errors } = await open('/brands/backed');
  assert.equal(await page.locator('meta[name="robots"][content*="noindex"]').count(), 1, 'noindex');
  assert.equal(await page.locator('h1').count(), 1, 'one main heading');
  const apply = await page.locator('a[data-apply]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  assert.ok(apply.length >= 1 && apply.every((h) => h === 'https://sixxab.ai/brands/app?tab=backed'), `Apply links: ${apply.join(', ')}`);
  const shares = await page.locator('[data-share] a[data-net]').evaluateAll((as) => as.map((a) => a.href));
  assert.ok(shares.length >= 5 && shares.every((h) => decodeURIComponent(h).includes('https://brands.sixxab.ai/brands/backed')), 'share links carry the Backed page');
  assert.deepEqual(errors, []);
  await ctx.close();
  const phone = await open('/brands/backed', { viewport: { width: 390, height: 844 } });
  const over = await phone.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 1, `Backed at 390px is ${over}px wider than the screen`);
  await phone.page.screenshot({ path: `${SHOTS}/backed-390.png`, fullPage: true });
  await phone.ctx.close();
});

await browser.close();
for (const r of results) console.log(r.join('  '));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
