// Browser walk through SIXXAB Local: node --import tsx tests/local-e2e.ts [screenshot folder]
// Serves the built pages under the production headers, with the real /api/local rules on stores in memory. A fake session names the person.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { MemoryStore } from '../core/store.js';
import { SectorMemoryStore, adminView, checkRegionChange, eraseContact, publicStatus } from '../core/sector-kit.js';
import { loadLocal, viewLocal, type LocalWho } from '../core/local-desk.js';
import { payReady } from '../core/pay-page.js';
import { postLocal } from '../server/routes/local.js';
import { allBills, postFlow, seenFlow } from '../server/routes/flow.js';
// @ts-expect-error plain JS build helper
import { LANGS, buildLocal } from '../scripts/build-local.mjs';

const store = new MemoryStore(), kit = new SectorMemoryStore(), dist = fs.mkdtempSync(path.join(os.tmpdir(), 'local-e2e-')), shots = process.argv[2]; await buildLocal(dist);
// Razorpay is played by this object: it opens one page per order and says 'paid' once the test says so.
const env = { RAZORPAY_KEY_ID: 'rzp_test_abcdefghijkl', RAZORPAY_KEY_SECRET: 's'.repeat(24), RAZORPAY_WEBHOOK_SECRET: 'w'.repeat(24) }; let link: any;
const razorpay = (async (u: string, i: RequestInit = {}) => { if (i.method === 'POST' || i.body) link = { ...JSON.parse(String(i.body)), id: 'plink_1', short_url: 'https://rzp.io/i/test', status: 'created' }; return new Response(JSON.stringify(link)); }) as typeof fetch;
const H = Object.fromEntries(JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers.find((h: any) => h.source === '/(.*)').headers.map((h: any) => [h.key, h.value]));
const TYPE: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const person = (r: http.IncomingMessage): LocalWho | null => { const t = /^Bearer (\w+)/.exec(r.headers.authorization ?? '')?.[1]; return t ? { userId: t, label: `${t}@example.com`, admin: t === 'boss' } : null; };
const server = http.createServer(async (q, r) => {
  const u = new URL(q.url!, 'http://x'), send = (c: number, t: string, b: string | Buffer) => { r.writeHead(c, { ...H, 'content-type': t }); r.end(b); }, out = (c: number, b: unknown) => send(c, 'application/json', JSON.stringify(b));
  if (u.pathname === '/api/config') return out(200, { supabaseUrl: null, supabaseAnonKey: null });
  if (u.pathname === '/api/sector') {
    let raw = ''; for await (const c of q) raw += c; const who = person(q);
    if (q.method === 'GET' && !u.searchParams.has('admin')) return out(200, await publicStatus(kit, 'local'));
    if (!who?.admin) return out(403, { error: 'Only SIXXAB admins can do that' });
    if (q.method === 'GET') return out(200, await adminView(kit, 'local'));
    const b = JSON.parse(raw), [cur] = await kit.regions('local');
    try { if (b.action === 'erase') await eraseContact(kit, 'local', b.id, who.label, async () => 1); else await kit.setRegion('local', 'in', checkRegionChange(b, cur), who.label); return out(200, { ok: true }); } catch (e) { return out((e as any).status ?? 500, { error: (e as Error).message }); }
  }
  if (u.pathname === '/api/local') {
    let b = ''; for await (const c of q) b += c; const who = person(q);
    if (q.method === 'GET') return out(200, viewLocal(await loadLocal(store, 'h'), who, payReady(env, await kit.regions('local'))));
    try { return out(200, await postLocal({ store, kit, home: 'h', who, env, origin: base, fetchImpl: razorpay }, JSON.parse(b))); } catch (e) { return out((e as any).status ?? 500, { error: (e as Error).message }); }
  }
  if (u.pathname === '/api/flow') {
    let b = ''; for await (const c of q) b += c; const who = person(q); if (!who) return out(401, { error: 'Please sign in again' });
    const model = { async complete() { return { content: [{ type: 'text' as const, text: 'Hello [NAME], thank you for asking.' }], stopReason: 'end_turn' }; } }, org = who.admin ? undefined : `org-${who.userId}`, live = (await kit.regions('local')).some((r) => r.open);
    const deps = { store, home: 'h', label: who.label, org, live, runtime: async () => ({ store, model, integrations: {} as never }) };
    try { return out(200, q.method === 'GET' ? (u.searchParams.get('bills') === 'all' ? await allBills(deps) : await seenFlow(deps)) : await postFlow(deps, JSON.parse(b))); } catch (e) { return out((e as any).status ?? 500, { error: (e as Error).message }); }
  }
  const f = ['', '.html', '/index.html'].map((x) => `${dist}${u.pathname}${x}`).find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
  return f ? send(200, TYPE[path.extname(f)] ?? 'text/plain', fs.readFileSync(f)) : send(404, 'text/plain', '');
}).listen(0);
const base = `http://localhost:${(server.address() as { port: number }).port}`, errors: string[] = [], browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
async function open(url: string, who = '', width = 390) {
  const c = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
  if (who) await c.addInitScript((t) => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: t, refreshToken: 'x', expiresAt: Date.now() + 9e9, user: { id: t, email: `${t}@example.com` } })), who);
  const g = await c.newPage(); g.on('pageerror', (e) => errors.push(e.message)); g.on('console', (m) => { if (/Content Security|Refused/.test(m.text())) errors.push(m.text()); });
  await g.route(/googleapis|gstatic/, (r) => r.abort()); await g.goto(base + url); return g;
}
type Page = Awaited<ReturnType<typeof open>>;
const look = async (g: Page, n: string) => { await g.waitForTimeout(150); const wide = await g.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(wide <= 0, `${n} is ${wide}px too wide`); if (shots) { fs.mkdirSync(shots, { recursive: true }); await g.screenshot({ path: `${shots}/${n}.png`, fullPage: true }); } };
const said = (g: Page, re: RegExp) => g.waitForFunction((s) => new RegExp(s).test(document.querySelector('#toast')!.textContent!), re.source, { timeout: 5000 });

for (const l of LANGS) for (const id of ['', 'press', 'homsaya', 'water', 'waste', 'homewatch', 'career', 'frontdesk', 'office', 'factory', 'energy', 'maker', 'care']) { const g = await open(['/local', id, l === 'en' ? '' : l].filter(Boolean).join('/')); await look(g, `page-${id || 'home'}-${l}`); if (id !== 'care' && id) assert.ok(await g.isHidden('[data-open]'), 'shut form'); await g.context().close(); }
const water = await open('/local/water'); assert.equal(await water.innerText('#out'), '₹2,34,000'); await water.fill('#n-tankers', '10'); assert.equal(await water.innerText('#out'), '₹3,90,000');
await water.click('summary'); await water.click('.langs a[lang=mr]'); await water.waitForURL(/\/local\/water\/mr/); assert.match(await water.innerText('h1'), /टँकर/);

const boss = await open('/local/desk', 'boss', 1280); await boss.click('[data-id=board]'); await boss.click('[data-a=open][data-id=water]'); await said(boss, /Saved/);
const early = await open('/local/water'); await early.waitForTimeout(300); assert.ok(await early.isHidden('[data-open]'), 'one switch is not enough');
for (const k of ['law', 'privacy', 'grievance', 'data', 'ads', 'pay']) { assert.ok(await boss.isDisabled('[data-a=india]')); await boss.click(`#k-${k}`); await boss.waitForFunction((x) => (document.querySelector(`#k-${x}`) as HTMLInputElement)?.checked, k); await boss.waitForTimeout(80); }
await boss.click('[data-a=india]'); await boss.waitForSelector('[data-a=india][data-id=false]'); await look(boss, 'desk-checks');
await early.reload(); await early.waitForSelector('[data-open]:not([hidden])'); await early.waitForTimeout(2600); await early.fill('#a-name', 'Asha <img src=x>'); await early.fill('#a-phone', '+919800000001'); await early.click('form .btn'); assert.match(await early.innerText('.msg'), /tick the box/); await early.check('#a-ok'); await early.click('form .btn'); await early.waitForFunction(() => /\S/.test(document.querySelector('.msg')!.textContent!), null, { timeout: 5000 }); assert.match(await early.innerText('.msg'), /Thank you/); await look(early, 'form-sent');

// Every service's own portal: the catalogue shows before it opens, and an order is paid for only after it is confirmed.
for (const l of ['', '/hi', '/mr']) for (const id of ['press', 'homsaya', 'water', 'waste', 'homewatch', 'career', 'frontdesk', 'office', 'factory', 'energy', 'maker', 'care']) { const g = await open(`/local/${id}/shop${l}`); await g.waitForSelector('.item'); await g.locator('.item .pri').first().click(); await g.waitForSelector('.bar'); await g.waitForTimeout(150); assert.equal(await g.innerText('#toast'), '', 'a visitor browses without being asked to sign in'); await look(g, `shop-${id}${l.replace('/', '-')}`); if (id === 'water') { await g.click('[data-a=checkout]'); await g.waitForSelector('#l-email'); } if (id !== 'water') assert.equal(await g.locator('[data-a=checkout]').count(), 0, `${id} is shut`); await g.context().close(); }
const meera = await open('/local/water/shop', 'meera'); await meera.waitForSelector('[data-a=more][data-id=log]'); await meera.click('[data-a=more][data-id=log]'); await meera.fill('[data-q=log]', '240'); await meera.press('[data-q=log]', 'Tab'); await meera.waitForFunction(() => /6,000/.test(document.querySelector('.bar')!.textContent!)); await meera.click('[data-a=checkout]');
await meera.fill('#f-name', 'Meera'); await meera.fill('#f-phone', '+919800000003'); await meera.check('#f-ok'); await look(meera, 'shop-checkout'); await meera.click('form .pri'); await said(meera, /Order sent/); assert.equal(await meera.locator('[data-a=pay]').count(), 0, 'nothing to pay before it is confirmed');
await boss.reload(); await boss.click('[data-id=board]'); assert.match(await boss.innerText('main'), /240 × Tanker and tank log/); await boss.click('[data-a=stage]'); await boss.waitForSelector('[id^=q-]'); assert.equal(await boss.inputValue('[id^=q-]'), '6000'); await boss.click('[data-a=stage]'); await boss.waitForFunction(() => document.querySelector('.now')?.textContent === 'Quote sent');
await meera.reload(); await meera.click('[data-id=orders]'); await look(meera, 'shop-pay'); await meera.route(/rzp\.io/, (r) => r.fulfill({ contentType: 'text/html', body: 'Razorpay' })); await meera.click('[data-a=pay]'); await meera.waitForURL(/rzp\.io/); link = { ...link, status: 'paid', amount_paid: link.amount };
await meera.goto(link.callback_url); await meera.waitForSelector('.paid'); assert.match(await meera.innerText('.paid'), /Test payment.*6,000/); await said(meera, /Test payment/); assert.doesNotMatch(meera.url(), /order=/); await look(meera, 'shop-paid');
await meera.click('[data-a=stop]'); await meera.click('[data-a=stop]'); await meera.waitForFunction(() => /Refund being arranged/.test(document.querySelector('#shop')!.textContent!));
await boss.reload(); await boss.click('[data-id=board]'); await boss.fill('[id^=r-]', 'rfnd_abcdefgh'); await look(boss, 'desk-refund'); await boss.click('[data-a=refunded]'); await said(boss, /Saved/);

const guest = await open('/local/desk'); await look(guest, 'desk-guest'); assert.equal(await guest.locator('nav').count(), 0);
const asha = await open('/local/desk', 'asha'); await asha.waitForSelector('.svc'); await asha.click('[data-id=press]'); assert.match(await asha.innerText('main'), /not open yet/); await asha.click('[data-id=water]'); await asha.fill('#f-size', '240'); await asha.fill('#f-name', 'Asha Patil'); await asha.fill('#f-phone', '+919800000001'); await asha.check('#f-ok'); await asha.click('form .pri'); await said(asha, /Sent/); await look(asha, 'desk-jobs');
const ravi = await open('/local/desk', 'ravi'); await ravi.click('[data-id=work]'); await ravi.fill('#f-people', '4'); await ravi.fill('#f-name', 'Ravi'); await ravi.fill('#f-phone', '+919800000002'); await ravi.check('#f-ok'); await ravi.click('form .pri'); await said(ravi, /Sent/);
await boss.reload(); await boss.click('[data-id=board]'); await boss.click('[data-a=approved]'); await said(boss, /Saved/); await boss.click('[data-a=stage]'); await boss.waitForSelector('[id^=q-]'); await boss.fill('[id^=q-]', '6000'); await boss.click('[data-a=stage]'); await boss.waitForFunction(() => document.querySelector('.now')?.textContent === 'Quote sent'); await boss.selectOption('[data-assign]', { index: 1 }); await boss.waitForTimeout(300); await look(boss, 'desk-board'); await boss.click('[data-a=stage]'); await boss.waitForFunction(() => document.querySelectorAll('.now')[0]?.textContent === 'Running');
await ravi.reload(); await ravi.click('[data-id=work]'); await ravi.click('[data-a=finish]'); await said(ravi, /Saved/); await look(ravi, 'desk-work');
await asha.reload(); await asha.selectOption('#lang', 'mr'); await asha.click('[data-id=jobs]'); assert.match(await asha.innerText('.now'), /पूर्ण/); assert.ok(!(await asha.innerText('main')).includes('Ravi')); await look(asha, 'desk-jobs-mr');
await boss.reload(); await boss.click('[data-id=board]'); assert.match(await boss.innerText('main'), /Asha <img src=x>/, 'names are shown as text'); assert.equal(await boss.locator('main img').count(), 0); await look(boss, 'desk-people');
for (let n = await boss.locator('[data-a=erase]').count(); n > 0; n = await boss.locator('[data-a=erase]').count()) { await boss.locator('[data-a=erase]').first().click(); await boss.getByText('Tap again to erase').click(); await boss.waitForFunction((x) => document.querySelectorAll('[data-a=erase]').length < x, n); }
assert.doesNotMatch(await boss.innerText('main'), /Asha|98000/); assert.ok(kit.rows.every((r) => !r.name && !r.phone));
// The app: a visitor sees prices, a customer sees only their own orders, and the owner takes a practice case through all seven steps.
for (const l of ['en', 'hi', 'mr']) { const g = await open('/local/app'); await g.waitForSelector('.svc a'); await g.selectOption('#lang', l); await look(g, `app-home-${l}`); assert.equal(await g.locator('.svc a').count(), 12); assert.equal(await g.locator('#nav [data-id=cases]').count(), 0); await g.click('#nav [data-id=orders]'); await g.waitForSelector('#l-email'); await g.context().close(); }
const mapp = await open('/local/app', 'meera'); await mapp.waitForSelector('.svc a'); await mapp.click('#nav [data-id=orders]'); await mapp.waitForSelector('.it'); assert.equal(await mapp.locator('#nav [data-id=ai]').count(), 0, 'a customer has no owner screens'); await look(mapp, 'app-orders');
const bapp = await open('/local/app', 'boss'); await bapp.waitForSelector('[data-f=practice]'); await look(bapp, 'app-cases-start'); await bapp.click('[data-f=practice] button'); await bapp.waitForSelector('[data-a=prepare]');
for (const s of ['Enquiry', 'Visit or call', 'Quote', 'Payment', 'Do the work', 'Feedback', 'Next service']) {
  await bapp.waitForFunction((x) => [...document.querySelectorAll('.it h3')].some((h) => h.textContent!.endsWith(x)), s); await bapp.click('[data-a=prepare]'); await bapp.waitForSelector('.draft');
  if (s === 'Do the work') { await bapp.click('[data-a=approve]'); await said(bapp, /Tick every proof/); for (const x of await bapp.locator('[data-proof]').all()) await x.check(); await look(bapp, 'app-proof'); }
  await bapp.click('[data-a=approve]');
}
await bapp.waitForFunction(() => /Front Desk[^]*Finished/.test(document.querySelector('main')!.textContent!)); await bapp.click('#nav [data-id=ai]'); await bapp.click('[data-id="all:off"]'); await bapp.click('[data-id="all:off"]'); await bapp.waitForSelector('[data-id="all:on"]'); await look(bapp, 'app-ai');
await bapp.click('#nav [data-id=cases]'); await bapp.click('[data-f=practice] button'); await bapp.waitForFunction(() => /All agents are stopped/.test(document.querySelector('main')!.textContent!)); assert.equal(await bapp.locator('[data-a=prepare]').count(), 0);
// A salon owner joins, is let in by SIXXAB, sets a price list and serves a customer. The money is ticked by hand, and nobody else sees it.
await bapp.click('#nav [data-id=ai]'); await bapp.click('[data-id="all:on"]'); await said(bapp, /Saved/);
const salon = await open('/local/app', 'salma'); await salon.waitForSelector('.svc a'); await salon.click('#nav [data-id=cases]'); await look(salon, 'app-join'); await salon.selectOption('#j-pack', 'own-salon'); await salon.click('[data-f=join] button'); await salon.waitForSelector('[data-f=items]'); await look(salon, 'app-wait'); assert.equal(await salon.locator('[data-f=mine]').count(), 0);
await bapp.reload(); await bapp.waitForSelector('[data-a=pilot]'); await look(bapp, 'app-members'); await bapp.click('[data-a=pilot]'); await said(bapp, /Saved/); await salon.reload(); await salon.waitForSelector('[data-f=mine]');
await salon.locator('[data-item]').last().fill('Bridal <b>make-up</b>'); await salon.locator('[data-price]').last().fill('15000'); await salon.click('[data-f=items] button'); await said(salon, /Saved/); await salon.selectOption('#m-item', { index: 2 }); await salon.click('button[value=sample]'); await salon.waitForSelector('[data-a=prepare]'); assert.match(await salon.innerText('.it'), /#1, 1 × Bridal <b>make-up<\/b>/);
for (let i = 0; i < 3; i++) { await salon.waitForFunction((n) => document.querySelector('.it h3')!.textContent!.includes(`${n}/7`), i + 1); await salon.click('[data-a=self]'); }
await salon.waitForFunction(() => document.querySelector('.it h3')!.textContent!.includes('4/7')); await salon.click('[data-a=self]'); await said(salon, /payment has arrived/); await salon.check('[data-proof]'); await look(salon, 'app-biz'); await salon.click('[data-a=self]'); await salon.waitForFunction(() => document.querySelector('.it h3')!.textContent!.includes('5/7'));
// The salon bills a real customer: GST set up, a typed price, a part payment, the printed page with the customer's name kept off the server.
await salon.click('#nav [data-id=bills]'); await salon.waitForSelector('[data-f=tax]'); await salon.selectOption('[name=status]', 'regular'); await salon.fill('[name=prefix]', 'sal'); await salon.selectOption('[name=days]', '7'); await salon.click('[data-f=tax] button'); await said(salon, /Saved/); await salon.click('#nav [data-id=cases]');
for (const [i, code] of [[0, '9997'], [1, '9997']] as const) { await salon.locator('[data-hsn]').nth(i).fill(code); await salon.locator('[data-rate]').nth(i).selectOption('5'); } await salon.click('[data-f=items] button'); await said(salon, /Saved/); await salon.click('button[value=real]'); await salon.waitForFunction(() => /#2,/.test(document.querySelector('main')!.textContent!));
const two = salon.locator('.it', { hasText: '#2, 1 × Haircut' }); for (let i = 1; i < 4; i++) { await two.getByText(`Step ${i}/7`).waitFor(); await two.locator('[data-a=self]').click(); } await two.getByText('Step 4/7').waitFor();
await salon.click('#nav [data-id=bills]'); const ready = salon.locator('[data-f=bill]', { hasText: '#2' }); await ready.locator('[name=b2b]').check(); await look(salon, 'app-money-ready'); await ready.locator('button').click(); await salon.waitForSelector('[data-bill]'); assert.match(await salon.innerText('[data-bill]'), /SAL\/\d{4}\/0001[^]*₹300[^]*Still due: ₹300/);
assert.match((await salon.getAttribute('[data-bill] a.btn', 'href'))!, /^https:\/\/wa\.me\/\?text=Hello.*300/); await salon.click('[data-bill] summary'); await salon.fill('[data-f=paid] [name=amount]', '100.50'); await salon.click('[data-f=paid] button'); await salon.waitForFunction(() => /Still due: ₹199.50/.test(document.querySelector('[data-bill]')!.textContent!)); await look(salon, 'app-money');
const sent: string[] = []; salon.on('request', (r) => sent.push(r.postData() ?? '')); await salon.evaluate(() => { (window as any).print = () => { document.body.dataset.printed = document.title; }; }); await salon.click('[data-a=paper]'); await salon.click('[data-f=print] button'); await said(salon, /business name and address/);
await salon.fill('[data-seller=name]', 'Salma Salon'); await salon.fill('[data-seller=address]', 'Shop 4, Wakad\nPune 411057'); await salon.fill('[data-seller=gstin]', '27aapfu0939f1zv'); await salon.fill('[data-buyer=name]', 'Asha <img src=x> Traders'); await salon.fill('[data-buyer=address]', 'Hinjewadi, Pune 411057'); await salon.click('[data-f=print] button'); await said(salon, /customer’s GSTIN/); await salon.fill('[data-buyer=gstin]', '27AAPFU0939F1ZV'); await salon.click('[data-f=print] button');
await salon.waitForFunction(() => /^SAL-\d{4}-0001$/.test(document.body.dataset.printed ?? '')); const page = await salon.innerText('.sheet'); assert.match(page, /Tax invoice[^]*Salma Salon[^]*27AAPFU0939F1ZV[^]*Maharashtra \(27\)[^]*Asha <img src=x> Traders[^]*9997[^]*285\.71[^]*7\.14[^]*₹300\.00[^]*Still due[^]*199\.50/); assert.equal(await salon.locator('.sheet img').count(), 0); await look(salon, 'app-paper');
await salon.emulateMedia({ media: 'print' }); assert.ok(await salon.isHidden('#nav')); assert.ok(await salon.isHidden('[data-f=print]')); if (shots) await salon.pdf({ path: `${shots}/invoice.pdf`, preferCSSPageSize: true }).catch(() => {}); await salon.emulateMedia({ media: 'screen' });
assert.doesNotMatch(sent.join() + JSON.stringify(store.auditLog), /Asha <img src=x> Traders|27AAPFU|Salma Salon/, 'names and GSTINs never leave the phone'); assert.doesNotMatch(await salon.evaluate(() => JSON.stringify({ ...localStorage })), /Traders/); await salon.click('[data-a=unpaper]');
{ const [file] = await Promise.all([salon.waitForEvent('download'), salon.click('[data-a=csv]')]); assert.match(fs.readFileSync((await file.path())!, 'utf8'), /Tax invoice,SAL\/\d{4}\/0001.*285\.71,7\.14,7\.14,0\.00,300\.00,100\.50,199\.50/); }
await salon.click('[data-bill] summary'); await salon.click('[data-a=credit]'); await salon.click('[data-a=credit]'); await salon.waitForFunction(() => /Cancelled by CN\//.test(document.querySelector('[data-bill]')!.textContent!)); for (const l of ['hi', 'mr']) { await salon.selectOption('#lang', l); await look(salon, `app-money-${l}`); } await salon.selectOption('#lang', 'en'); assert.match(await salon.evaluate(() => Object.keys(localStorage).join()), /homsaya-seller-salma/);
await mapp.reload(); await mapp.click('#nav [data-id=cases]'); await mapp.waitForSelector('[data-f=join]'); assert.doesNotMatch(await mapp.innerText('main'), /Bridal/); await bapp.reload(); await bapp.waitForSelector('[data-a=pilot]'); assert.doesNotMatch(await bapp.innerText('main'), /Bridal|salma/, 'SIXXAB sees only the code');
// Without a connection the installed app still opens, and says so instead of showing old orders.
{ const c = await browser.newContext({ viewport: { width: 390, height: 844 } }), g = await c.newPage(); await g.goto(`${base}/local/app`); await g.evaluate(async () => { await navigator.serviceWorker.register('/local/app-sw.js', { scope: '/local/' }); await navigator.serviceWorker.ready; }); await g.waitForTimeout(400); await g.reload(); await c.setOffline(true); await g.goto(`${base}/local/app`); await g.waitForFunction(() => /You are offline/.test(document.body.textContent!)); const kept = await g.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat()); assert.ok(kept.length && kept.every((p) => !p.startsWith('/api/')), 'nothing personal is kept'); await c.close(); }

{ const s = await open('/local/desk', 'salma'); await s.evaluate(() => localStorage.setItem('homsaya-seller-salma', '{}')); await s.click('[data-a=out]'); await s.waitForSelector('#l-email'); assert.doesNotMatch(await s.evaluate(() => Object.keys(localStorage).join()), /homsaya-seller/, 'signing out clears the phone'); }
assert.deepEqual(errors, []); await browser.close(); server.close(); fs.rmSync(dist, { recursive: true }); console.log('Homsaya walk passed');
