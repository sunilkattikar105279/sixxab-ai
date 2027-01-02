// Browser walk through the six supply platforms: node --import tsx tests/supply-e2e.ts [screenshot folder] [photo folder]
// Landing page and calculator in three languages on a phone and a desktop, the catalogue, and the owner's desk, with the real /api/sector
// and /api/shop rules on stores in memory. tests/sector-e2e.ts walks a whole order and payment; the code is the same for these six.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { MemoryStore } from '../core/store.js';
import { CHECKS, SectorMemoryStore, adminView, checkRegionChange, eraseContact, publicStatus, takeEnquiry } from '../core/sector-kit.js';
import { postShop, shopState, type ShopDeps } from '../server/routes/shop.js';
// @ts-expect-error plain JS build helper
import { SUPPLY, buildSupply } from '../scripts/build-supply.mjs';

const store = new MemoryStore(), kit = new SectorMemoryStore(), dist = fs.mkdtempSync(path.join(os.tmpdir(), 'supply-e2e-')), [, , shots, photos] = process.argv; await buildSupply(dist);
const H = Object.fromEntries(JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers.find((h: any) => h.source === '/(.*)').headers.map((h: any) => [h.key, h.value]));
const TYPE: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
const server = http.createServer(async (q, r) => {
  const u = new URL(q.url!, 'http://x'), send = (c: number, t: string, b: string | Buffer) => { r.writeHead(c, { ...H, 'content-type': t }); r.end(b); }, out = (c: number, b: unknown) => send(c, 'application/json', JSON.stringify(b));
  const t = /^Bearer (\w+)/.exec(q.headers.authorization ?? '')?.[1], who = t ? { userId: t, label: `${t}@example.com`, admin: t === 'boss' } : null, s = u.searchParams.get('s') ?? ''; let raw = ''; for await (const c of q) raw += c;
  try {
    if (u.pathname === '/api/config') return out(200, { supabaseUrl: null, supabaseAnonKey: null });
    if (u.pathname === '/api/shop') { const d: ShopDeps = { store, kit, home: 'h', who, sector: s, env: {}, origin: base }; return out(200, q.method === 'GET' ? await shopState(d) : await postShop(d, JSON.parse(raw))); }
    if (u.pathname === '/api/sector') {
      if (q.method === 'GET' && u.searchParams.get('admin') !== '1') return out(200, await publicStatus(kit, s));
      if (!who?.admin) return out(403, { error: 'Only SIXXAB admins can do that' });
      if (q.method === 'GET') return out(200, await adminView(kit, s, Number(u.searchParams.get('skip')) || 0));
      const b = JSON.parse(raw); if (b.action === 'erase') return out(200, await eraseContact(kit, b.s, b.id, who.label, async () => 1));
      const cur = (await kit.regions(b.s)).find((x) => x.region === b.region)!; return out(200, await kit.setRegion(b.s, b.region, checkRegionChange(b, cur), who.label));
    }
  } catch (e) { return out((e as any).status ?? 500, { error: (e as Error).message }); }
  const f = ['', '.html', '/index.html'].map((x) => `${dist}${u.pathname}${x}`).find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
  return f ? send(200, TYPE[path.extname(f)] ?? 'text/plain', fs.readFileSync(f)) : send(404, 'text/plain', '');
}).listen(0);
const base = `http://localhost:${(server.address() as { port: number }).port}`, errors: string[] = [], browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
async function open(url: string, who = '', width = 390) {
  const c = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
  if (who) await c.addInitScript((t) => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: t, refreshToken: 'x', expiresAt: Date.now() + 9e9, user: { id: t, email: `${t}@example.com` } })), who);
  const g = await c.newPage(); g.on('pageerror', (e) => errors.push(`${url} ${e.message}`)); g.on('console', (m) => { if (/Content Security|Refused/.test(m.text())) errors.push(m.text()); });
  await g.route(/googleapis|gstatic/, (r) => r.abort());
  await g.route(/unsplash/, (r) => { const f = photos && path.join(photos, `${/photo-(\d+)/.exec(r.request().url())?.[1]}.jpg`); return f && fs.existsSync(f) ? r.fulfill({ path: f }) : r.abort(); });
  await g.goto(base + url); return g;
}
type Page = Awaited<ReturnType<typeof open>>;
async function look(g: Page, n: string) {
  await g.waitForTimeout(120);
  const wide = await g.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(wide <= 0, `${n} is ${wide}px too wide`);
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await g.screenshot({ path: path.join(shots, `${n}.png`), fullPage: true }); }
}
const said = (g: Page, re: RegExp) => g.waitForFunction((s) => new RegExp(s).test(document.querySelector('#toast')!.textContent!), re.source, { timeout: 5000 });

for (const id of SUPPLY as string[]) {
  for (const l of ['', '/hi', '/mr']) for (const w of [390, 1280]) {
    const g = await open(`/${id}${l}`, '', w); await look(g, `${id}${l.replace('/', '-')}-${w}`);
    for (const h of await g.locator(`a[href^="/"]`).evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).pathname))) if (!/^\/(login|privacy|terms)/.test(h)) assert.equal((await g.request.get(base + h)).status(), 200, h);
    const before = await g.innerText('.calc dl'), first = g.locator('.calc input').first(); await first.fill(String(Number(await first.inputValue()) * 3)); assert.notEqual(await g.innerText('.calc dl'), before, `${id} recalculates`);
    await first.fill('-5'); await first.blur(); assert.ok(Number(await first.inputValue()) >= 0);
    await g.locator('a[href*="/shop"]:visible').first().click(); await g.waitForSelector('.item'); assert.equal(await g.locator('.item').count(), 6); if (!l) await look(g, `${id}-shop-${w}`); await g.context().close();
  }
  const guest = await open(`/${id}/desk`); await guest.waitForSelector('input[name=email]'); if (id === 'energy') await look(guest, 'desk-signin'); await guest.context().close();
  const asha = await open(`/${id}/desk`, 'asha'); await asha.waitForSelector('text=Only SIXXAB admins'); await asha.context().close();
}
// The owner's desk: sample contact, six checks, open in two taps, erase in two taps, advert check.
await takeEnquiry(kit, { store, home: null }, { sector: 'energy', region: 'in', role: 'home', name: 'Sample Person', phone: '+919800000001', need: 'Solar on a roof', sample: true, consent: true });
for (const w of [390, 1280]) { const g = await open('/energy/desk', 'boss', w); await g.waitForSelector('.checks'); await look(g, `desk-${w}`); await g.context().close(); }
const boss = await open('/energy/desk', 'boss', 1280); await boss.waitForSelector('.checks'); assert.equal(await boss.locator('[data-a=open]').isDisabled(), true);
for (const c of CHECKS) { await boss.locator(`[data-check=${c}]`).check(); await said(boss, /Saved/); await boss.waitForSelector('.checks'); await boss.evaluate(() => { document.querySelector('#toast')!.textContent = ''; }); }
await boss.click('[data-a=open]'); assert.equal((await kit.regions('energy'))[0].open, false, 'the first tap only asks'); await boss.click('[data-a=open]'); await said(boss, /Open/); assert.equal((await kit.regions('energy'))[0].open, true);
assert.equal((await kit.regions('labs'))[0].open, false, 'the others stay closed');
await boss.click('[data-a=erase]'); await boss.click('[data-a=erase]'); await said(boss, /Erased/); assert.ok(!(await boss.innerText('.people')).includes('Sample Person'));
await boss.fill('textarea', 'Free solar, guaranteed'); await boss.click('form[data-f=ad] button'); assert.equal(await boss.locator('#ad li').count(), 2);
// Older enquiries stay reachable, so the oldest person can still be erased.
for (let i = 0; i < 205; i++) await kit.addContact({ sector: 'labs', region: 'in', sample: true, role: 'lab', name: `Sample ${i}`, phone: '+919800000001', email: '', need: 'Two quotes', lang: 'en', source: 'test' }, 'sample');
const labs = await open('/labs/desk', 'boss', 1280); await labs.waitForSelector('.people'); assert.equal(await labs.locator('.people li').count(), 200); await labs.click('[data-a=older]'); await labs.waitForFunction(() => document.querySelectorAll('.people li').length === 205); assert.equal(await labs.locator('[data-a=older]').count(), 0);
assert.deepEqual(errors, []); await browser.close(); server.close(); console.log('The six supply platforms: pages, calculators, catalogues and desk all work');
