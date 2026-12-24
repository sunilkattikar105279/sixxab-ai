// Browser check of SIXXAB Estates against the real route code on an in-memory store (no database, no network).
// Usage: node --import tsx tests/estates-e2e.ts [screenshot-dir]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import { MemoryStore } from '../core/store.js';
import { act, view, type Caller } from '../server/routes/estates.js';

const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });
const csp = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers[0].headers.find((h: { key: string }) => h.key === 'Content-Security-Policy').value;
const store = new MemoryStore();
const USERS: Record<string, Caller> = { admin: { userId: 'a', label: 'admin@example.com', admin: true }, owner: { userId: 'o', label: 'owner@example.com', admin: false } };
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer(async (req, res) => {
  const p = new URL(req.url!, 'http://x').pathname;
  if (p === '/api/config') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
  if (p === '/api/estates') {
    const who = USERS[(req.headers.authorization ?? '').replace('Bearer ', '')] ?? null;
    try {
      let out: unknown;
      if (req.method === 'GET') out = await view(store, 'home', who);
      else { let b = ''; for await (const c of req) b += c; out = { ...(await act(store, 'home', who, JSON.parse(b))), ...(who ? { state: await view(store, 'home', who) } : {}) }; }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(out));
    } catch (e) { res.writeHead((e as { status?: number }).status ?? 500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: (e as Error).message })); }
    return;
  }
  const f = [p, `${p}.html`, `${p}/index.html`].map((x) => path.join('dist', x)).find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
  if (!f) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'content-security-policy': csp }).end(fs.readFileSync(f));
}).listen(0);
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const browser = await chromium.launch();
const errors: string[] = [];
async function open(who: string | null, width = 1200, scheme: 'light' | 'dark' = 'light') {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
  if (who) await ctx.addInitScript((w) => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: w, refreshToken: 'r', expiresAt: 4e9, user: { id: w } })), who);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${base}/estates`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pub');
  return page;
}
const nav = async (p: Page, h: string) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(120); };
const shot = async (p: Page, n: string) => { if (shots) await p.screenshot({ path: path.join(shots, `${n}.png`) }); };
const tab = async (p: Page, name: string) => { await p.getByRole('button', { name, exact: true }).click(); await p.waitForTimeout(80); };
const fill = async (p: Page, form: string, v: Record<string, string>, checks: string[] = []) => {
  const f = p.locator(form).first();
  for (const [k, x] of Object.entries(v)) { const el = f.locator(`[name=${k}]`); if ((await el.evaluate((e) => e.tagName)) === 'SELECT') await el.selectOption(x); else await el.fill(x); }
  for (const c of checks) await f.locator(`[name=${c}]`).check();
  await f.locator('button:not([type=button])').last().click(); await p.waitForTimeout(250);
};
const toast = (p: Page) => p.locator('#toast').innerText();
let n = 0; const ok = (m: string) => console.log(`ok ${++n} - ${m}`);

const guest = await open(null); await shot(guest, 'home');
await guest.fill('#ask', '2 BHK in Wakad under 1 cr'); await guest.press('#ask', 'Enter'); await guest.waitForTimeout(200);
assert.ok(await guest.locator('article.card').count() > 5); await shot(guest, 'match'); ok('search returns matches');
await guest.locator('[data-a=visit]').first().click();
assert.match(await guest.locator('#dlg').innerText(), /open once our MahaRERA agent registration/); await shot(guest, 'dialog');
await guest.locator('[data-a=close]').click();
await nav(guest, 'homes');
await fill(guest, 'form[data-f=need]', { want: '2 BHK in Kothrud, up to 35,000', name: 'Asha <b>', phone: '+91 9800000000' }, ['consent']);
assert.match(await guest.locator('h1').innerText(), /received/); await shot(guest, 'thanks'); ok('a guest can post a need');
await nav(guest, 'me'); assert.ok(await guest.locator('form[data-f=email]').count()); ok('the dashboard asks for sign-in');
await guest.locator('[data-a=lang]').click(); await nav(guest, 'home'); assert.match(await guest.locator('h1').innerText(), /सांगा/); await shot(guest, 'marathi'); ok('Marathi switch');

const owner = await open('owner'); await nav(owner, 'me');
assert.equal(await owner.getByRole('button', { name: 'Launch checks' }).count(), 0);
await tab(owner, 'Home owner'); await fill(owner, 'form[data-f=listing]', { kind: 'rent', title: '2 BHK, 6th floor', place: 'Kothrud, Pune', price: '32000', phone: '9800000001' }, ['owner']);
assert.match(await owner.locator('#main').innerText(), /Being checked/); await shot(owner, 'owner');
await tab(owner, 'Channel partner'); await fill(owner, 'form[data-f=partner]', { name: 'Ravi Homes', agentNo: 'A51800099999', expiry: '2029-01-01', districts: 'Pune', phone: '9800000002' });
await tab(owner, 'Builder'); await fill(owner, 'form[data-f=claim]', { reraId: 'P51800028936', company: 'X Developers', role: 'Sales head', phone: '9800000003' }); ok('owner, partner and builder forms');

const admin = await open('admin'); await nav(admin, 'me'); await shot(admin, 'admin-today');
await tab(admin, 'Reviews'); await shot(admin, 'admin-reviews');
for (let i = 0; i < 3; i++) { await admin.locator('[data-a=review][data-s=approved]').first().click(); await admin.waitForTimeout(200); }
await tab(admin, 'Requests and deals'); await shot(admin, 'admin-requests');
const opt = await admin.locator('form[data-f=newdeal] option[value^="rent|"]').first().getAttribute('value');
await fill(admin, 'form[data-f=newdeal]', { ref: opt! });
await fill(admin, 'form[data-f=deal]', { stage: 'visit' }); assert.match(await toast(admin), /open once Estates is live/); ok('a visit is refused before launch');
await tab(admin, 'Launch checks'); await fill(admin, 'form[data-f=settings]', {}, ['live']); assert.match(await toast(admin), /lawyer/);
await fill(admin, 'form[data-f=settings]', {}, ['legal', 'privacy', 'live']); assert.match(await admin.locator('#main').innerText(), /Rent and resale: open. Builder projects: closed/); await shot(admin, 'admin-launch'); ok('launch checks open rentals only');
await tab(admin, 'Requests and deals');
await fill(admin, 'form[data-f=deal]', { stage: 'registered', value: '384000', feePercent: '8', agreementNo: 'PUN-1' }, ['feeDisclosed']); await shot(admin, 'admin-deal');
await fill(admin, 'form[data-f=deal]', { stage: 'fee_paid' }); await tab(admin, 'Admin: today'); assert.match(await admin.locator('.kpi').innerText(), /30,720/); await shot(admin, 'admin-paid'); ok('a rental deal runs to fee paid');
await tab(admin, 'Suppliers'); await admin.locator('[data-a=stage]').first().selectOption('partner'); await fill(admin, '#dlg form', { feePercent: '3', agreementRef: 'SE-001' });
assert.match(await admin.locator('.bar').nth(5).innerText(), /Partner[\s\S]*1/); await shot(admin, 'admin-suppliers'); ok('a supplier becomes a partner only with a signed fee');
await tab(admin, 'One-click ads'); assert.equal(await admin.locator('[data-a=copy]:enabled').count(), 0); ok('ads stay draft without an agent number');
await guest.reload(); await guest.waitForSelector('.pub'); await nav(guest, 'homes'); assert.match(await guest.locator('#main').innerText(), /6th floor/); assert.doesNotMatch(await guest.content(), /9800000001/); await shot(guest, 'homes'); ok('the approved home is public without the phone');
for (const [w, sc] of [[390, 'dark'], [720, 'light']] as const) {
  const p = await open('admin', w, sc);
  for (const h of ['home', 'match', 'homes', 'buyer', 'investor', 'builders', 'partners', 'me']) { await nav(p, h); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(over <= 0, `${h} is ${over}px too wide at ${w}`); if (w === 390) await shot(p, `m-${h}`); }
  for (const b of await p.locator('.tabs button').allInnerTexts()) { await tab(p, b); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${b} too wide at ${w}`); }
  await p.goto(`${base}/estates/pune`); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'city page too wide'); await shot(p, `city-${w}`);
}
ok('every page fits a phone and a narrow window');
assert.deepEqual(errors, []); ok('no script or policy errors');
await browser.close(); server.close();
