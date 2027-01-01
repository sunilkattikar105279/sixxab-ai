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
import { postLocal } from '../server/routes/local.js';
// @ts-expect-error plain JS build helper
import { LANGS, buildLocal } from '../scripts/build-local.mjs';

const store = new MemoryStore(), kit = new SectorMemoryStore(), dist = fs.mkdtempSync(path.join(os.tmpdir(), 'local-e2e-')), shots = process.argv[2]; await buildLocal(dist);
const H = Object.fromEntries(JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers.find((h: any) => h.source === '/(.*)').headers.map((h: any) => [h.key, h.value]));
const TYPE: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8' };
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
    if (q.method === 'GET') return out(200, viewLocal(await loadLocal(store, 'h'), who));
    try { return out(200, await postLocal({ store, kit, home: 'h', who }, JSON.parse(b))); } catch (e) { return out((e as any).status ?? 500, { error: (e as Error).message }); }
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

for (const l of LANGS) for (const id of ['', 'press', 'haatbhar', 'water', 'waste', 'homewatch', 'career', 'frontdesk', 'office', 'factory', 'energy', 'maker', 'care']) { const g = await open(['/local', id, l === 'en' ? '' : l].filter(Boolean).join('/')); await look(g, `page-${id || 'home'}-${l}`); if (id !== 'care' && id) assert.ok(await g.isHidden('[data-open]'), 'shut form'); await g.context().close(); }
const water = await open('/local/water'); assert.equal(await water.innerText('#out'), '₹2,34,000'); await water.fill('#n-tankers', '10'); assert.equal(await water.innerText('#out'), '₹3,90,000');
await water.click('summary'); await water.click('.langs a[lang=mr]'); await water.waitForURL(/\/local\/water\/mr/); assert.match(await water.innerText('h1'), /टँकर/);

const boss = await open('/local/desk', 'boss', 1280); await boss.click('[data-id=board]'); await boss.click('[data-a=open][data-id=water]'); await said(boss, /Saved/);
const early = await open('/local/water'); await early.waitForTimeout(300); assert.ok(await early.isHidden('[data-open]'), 'one switch is not enough');
for (const k of ['law', 'privacy', 'grievance', 'data', 'ads', 'pay']) { assert.ok(await boss.isDisabled('[data-a=india]')); await boss.click(`#k-${k}`); await boss.waitForFunction((x) => (document.querySelector(`#k-${x}`) as HTMLInputElement)?.checked, k); await boss.waitForTimeout(80); }
await boss.click('[data-a=india]'); await boss.waitForSelector('[data-a=india][data-id=false]'); await look(boss, 'desk-checks');
await early.reload(); await early.waitForSelector('[data-open]:not([hidden])'); await early.waitForTimeout(2600); await early.fill('#a-name', 'Asha <img src=x>'); await early.fill('#a-phone', '+919800000001'); await early.click('form .btn'); assert.match(await early.innerText('.msg'), /tick the box/); await early.check('#a-ok'); await early.click('form .btn'); await early.waitForFunction(() => /\S/.test(document.querySelector('.msg')!.textContent!), null, { timeout: 5000 }); assert.match(await early.innerText('.msg'), /Thank you/); await look(early, 'form-sent');

const guest = await open('/local/desk'); await look(guest, 'desk-guest'); assert.equal(await guest.locator('nav').count(), 0);
const asha = await open('/local/desk', 'asha'); await asha.waitForSelector('.svc'); await asha.click('[data-id=press]'); assert.match(await asha.innerText('main'), /not open yet/); await asha.click('[data-id=water]'); await asha.fill('#f-size', '240'); await asha.fill('#f-name', 'Asha Patil'); await asha.fill('#f-phone', '+919800000001'); await asha.check('#f-ok'); await asha.click('form .pri'); await said(asha, /Sent/); await look(asha, 'desk-jobs');
const ravi = await open('/local/desk', 'ravi'); await ravi.click('[data-id=work]'); await ravi.fill('#f-people', '4'); await ravi.fill('#f-name', 'Ravi'); await ravi.fill('#f-phone', '+919800000002'); await ravi.check('#f-ok'); await ravi.click('form .pri'); await said(ravi, /Sent/);
await boss.reload(); await boss.click('[data-id=board]'); await boss.click('[data-a=approved]'); await said(boss, /Saved/); await boss.click('[data-a=stage]'); await boss.waitForSelector('[id^=q-]'); await boss.fill('[id^=q-]', '6000'); await boss.click('[data-a=stage]'); await boss.waitForFunction(() => document.querySelector('.now')?.textContent === 'Quote sent'); await boss.selectOption('[data-assign]', { index: 1 }); await boss.waitForTimeout(300); await look(boss, 'desk-board'); await boss.click('[data-a=stage]'); await boss.waitForFunction(() => document.querySelectorAll('.now')[0]?.textContent === 'Running');
await ravi.reload(); await ravi.click('[data-id=work]'); await ravi.click('[data-a=finish]'); await said(ravi, /Saved/); await look(ravi, 'desk-work');
await asha.reload(); await asha.selectOption('#lang', 'mr'); await asha.click('[data-id=jobs]'); assert.match(await asha.innerText('.now'), /पूर्ण/); assert.ok(!(await asha.innerText('main')).includes('Ravi')); await look(asha, 'desk-jobs-mr');
await boss.reload(); await boss.click('[data-id=board]'); assert.match(await boss.innerText('main'), /Asha <img src=x>/, 'names are shown as text'); assert.equal(await boss.locator('main img').count(), 0); await look(boss, 'desk-people');
for (let n = await boss.locator('[data-a=erase]').count(); n > 0; n = await boss.locator('[data-a=erase]').count()) { await boss.locator('[data-a=erase]').first().click(); await boss.getByText('Tap again to erase').click(); await boss.waitForFunction((x) => document.querySelectorAll('[data-a=erase]').length < x, n); }
assert.doesNotMatch(await boss.innerText('main'), /Asha|98000/); assert.ok(kit.rows.every((r) => !r.name && !r.phone));
assert.deepEqual(errors, []); await browser.close(); server.close(); fs.rmSync(dist, { recursive: true }); console.log('SIXXAB Local walk passed');
