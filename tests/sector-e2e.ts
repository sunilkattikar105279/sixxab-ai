// Browser walk through a sector website (SIXXAB Bazaar): node --import tsx tests/sector-e2e.ts [screenshot folder]
// The built pages with the real /api/shop rules on stores in memory. Razorpay is played by an object and a fake session names the person.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { MemoryStore } from '../core/store.js';
import { CHECKS, SectorMemoryStore, eraseContact, publicStatus } from '../core/sector-kit.js';
import { postShop, shopState, type ShopDeps } from '../server/routes/shop.js';
// @ts-expect-error plain JS build helper
import { buildBazaar } from '../scripts/build-bazaar.mjs';

const store = new MemoryStore(), kit = new SectorMemoryStore(), dist = fs.mkdtempSync(path.join(os.tmpdir(), 'sector-e2e-')), shots = process.argv[2]; await buildBazaar(dist);
const env = { RAZORPAY_KEY_ID: 'rzp_test_abcdefghijkl', RAZORPAY_KEY_SECRET: 's'.repeat(24), RAZORPAY_WEBHOOK_SECRET: 'w'.repeat(24) }; let link: any;
const razorpay = (async (_u: string, i: RequestInit = {}) => { if (i.body) link = { ...JSON.parse(String(i.body)), id: 'plink_1', short_url: 'https://rzp.io/i/test', status: 'created' }; return new Response(JSON.stringify(link)); }) as typeof fetch;
const H = Object.fromEntries(JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers.find((h: any) => h.source === '/(.*)').headers.map((h: any) => [h.key, h.value])), TYPE: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8' };
const server = http.createServer(async (q, r) => {
  const u = new URL(q.url!, 'http://x'), send = (c: number, t: string, b: string | Buffer) => { r.writeHead(c, { ...H, 'content-type': t }); r.end(b); }, out = (c: number, b: unknown) => send(c, 'application/json', JSON.stringify(b));
  const t = /^Bearer (\w+)/.exec(q.headers.authorization ?? '')?.[1], who = t ? { userId: t, label: `${t}@example.com`, admin: t === 'boss' } : null; let raw = ''; for await (const c of q) raw += c;
  const d: ShopDeps = { store, kit, home: 'h', who, sector: 'bazaar', env, origin: base, fetchImpl: razorpay };
  try {
    if (u.pathname === '/api/config') return out(200, { supabaseUrl: null, supabaseAnonKey: null });
    if (u.pathname === '/api/sector') return q.method === 'GET' ? out(200, await publicStatus(kit, 'bazaar')) : out(200, { ok: true, ...(await eraseContact(kit, 'bazaar', JSON.parse(raw).id, who!.label, async () => 1)) });
    if (u.pathname === '/api/shop') return out(200, q.method === 'GET' ? await shopState(d) : await postShop(d, JSON.parse(raw)));
  } catch (e) { return out((e as any).status ?? 500, { error: (e as Error).message }); }
  const f = ['', '.html', '/index.html'].map((x) => `${dist}${u.pathname}${x}`).find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
  return f ? send(200, TYPE[path.extname(f)] ?? 'text/plain', fs.readFileSync(f)) : send(404, 'text/plain', '');
}).listen(0);
const base = `http://localhost:${(server.address() as { port: number }).port}`, errors: string[] = [], browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
async function open(url: string, who = '', width = 390) {
  const c = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
  if (who) await c.addInitScript((t) => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: t, refreshToken: 'x', expiresAt: Date.now() + 9e9, user: { id: t, email: `${t}@example.com` } })), who);
  const g = await c.newPage(); g.on('pageerror', (e) => errors.push(e.message)); g.on('console', (m) => { if (/Content Security|Refused/.test(m.text())) errors.push(m.text()); });
  await g.route(/googleapis|gstatic|unsplash/, (r) => r.abort()); await g.goto(base + url); return g;
}
type Page = Awaited<ReturnType<typeof open>>;
const look = async (g: Page, n: string) => { await g.waitForTimeout(150); const wide = await g.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(wide <= 0, `${n} is ${wide}px too wide`); if (shots) { fs.mkdirSync(shots, { recursive: true }); await g.screenshot({ path: `${shots}/${n}.png`, fullPage: true }); } };
const said = (g: Page, re: RegExp) => g.waitForFunction((s) => new RegExp(s).test(document.querySelector('#toast')!.textContent!), re.source, { timeout: 5000 });

for (const l of ['', '/hi', '/mr']) for (const w of [390, 1280]) {
  const g = await open(`/bazaar${l}`, '', w); await look(g, `land${l.replace('/', '-')}-${w}`); assert.equal(await g.locator('form').count(), 0);
  for (const h of await g.locator('a[href^="/bazaar"]').evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).pathname))) assert.equal((await g.request.get(base + h)).status(), 200, h);
  await g.locator('a[href*="/shop"]').first().click(); await g.waitForSelector('.item'); await g.locator('.item .pri').first().click(); await g.waitForSelector('.bar'); assert.equal(await g.innerText('#toast'), ''); assert.equal(await g.locator('[data-a=checkout]').count(), 0, 'shut'); await look(g, `shop${l.replace('/', '-')}-${w}`); await g.context().close();
}
const boss = await open('/bazaar/shop', 'boss', 1280); await boss.click('[data-id=board]'); await boss.click('[data-a=switch]'); await said(boss, /Saved/);
const early = await open('/bazaar/shop', 'asha'); await early.locator('.item .pri').first().click(); assert.equal(await early.locator('[data-a=checkout]').count(), 0, 'one switch is not enough'); await early.context().close();
await kit.setRegion('bazaar', 'in', { checks: Object.fromEntries(CHECKS.map((c) => [c, true])) as never, open: true }, 'owner');
const asha = await open('/bazaar/shop', 'asha'); await asha.click('[data-a=more][data-id=shop-desk]'); await asha.fill('[data-q=shop-desk]', '3'); await asha.press('[data-q=shop-desk]', 'Tab'); await asha.waitForFunction(() => /1,497/.test(document.querySelector('.bar')!.textContent!)); await asha.click('[data-a=checkout]');
await asha.fill('#f-name', 'Asha <img src=x>'); await asha.fill('#f-phone', '+919800000001'); await asha.check('#f-ok'); await look(asha, 'checkout'); await asha.click('form .pri'); await said(asha, /Order sent/); assert.equal(await asha.locator('[data-a=pay]').count(), 0);
await boss.reload(); await boss.click('[data-id=board]'); assert.match(await boss.innerText('#shop'), /Asha <img src=x> \+919800000001/); assert.equal(await boss.inputValue('[id^=q-]'), '1497'); await look(boss, 'board'); await boss.click('[data-a=step]'); await said(boss, /Saved/);
await asha.reload(); await asha.click('[data-id=orders]'); await asha.route(/rzp\.io/, (r) => r.fulfill({ contentType: 'text/html', body: 'Razorpay' })); await asha.click('[data-a=pay]'); await asha.waitForURL(/rzp\.io/); link = { ...link, status: 'paid', amount_paid: link.amount }; await asha.goto(link.callback_url); await asha.waitForSelector('.paid'); assert.match(await asha.innerText('.paid'), /Test payment.*1,497/); await look(asha, 'paid');
await asha.click('[data-a=stop]'); await asha.click('[data-a=stop]'); await asha.waitForFunction(() => /Refund being arranged/.test(document.querySelector('#shop')!.textContent!));
await boss.reload(); await boss.click('[data-id=board]'); await boss.fill('[id^=r-]', 'rfnd_abcdefgh'); await boss.click('[data-a=refunded]'); await boss.waitForFunction(() => /Refunded/.test(document.querySelector('#shop')!.textContent!));
await boss.click('[data-a=erase]'); await boss.click('[data-a=erase]'); await boss.waitForFunction(() => /Contact details erased/.test(document.querySelector('#shop')!.textContent!)); assert.doesNotMatch(await boss.innerText('#shop'), /Asha|98000/);
assert.deepEqual(errors, []); await browser.close(); server.close(); fs.rmSync(dist, { recursive: true }); console.log('Sector walk passed');
