// Browser walk through SIXXAB Campus's real forms: node --import tsx tests/campus-e2e.ts [screenshot folder]
// Serves dist/ under the production headers with /api/campus on an in-memory store. A fake session names the person.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { chromium, type Page } from 'playwright';
import { CampusError, actCampus, loadCampus, viewCampus, type CampusWho } from '../core/campus-store.js';
import { SectorMemoryStore } from '../core/sector-kit.js';
import { MemoryStore } from '../core/store.js';

const store = new MemoryStore(), kit = new SectorMemoryStore(), shots = process.argv[2], errors: string[] = [];
const H = Object.fromEntries(JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers.find((h: any) => h.source === '/(.*)').headers.map((h: any) => [h.key, h.value]));
const person = (r: http.IncomingMessage): CampusWho | null => { const t = /^Bearer (\w+)/.exec(r.headers.authorization ?? '')?.[1]; return t ? { userId: t, orgId: t, label: `${t}@example.com`, admin: t === 'boss' } : null; };
const TYPE: Record<string, string> = { js: 'text/javascript', json: 'application/json', png: 'image/png' };
const server = http.createServer(async (q, r) => {
  const p = new URL(q.url!, 'http://x').pathname, send = (c: number, t: string, b: string | Buffer) => { r.writeHead(c, { ...H, 'content-type': t }); r.end(b); };
  if (p === '/api/config') return send(200, 'application/json', '{"supabaseUrl":null,"supabaseAnonKey":null}');
  if (p === '/api/campus') {
    const who = person(q); let b = ''; for await (const c of q) b += c;
    try { if (q.method === 'POST') { if (!who) return send(401, 'application/json', '{"error":"Please sign in"}'); await actCampus(store, 'h', kit, who, JSON.parse(b)); } } catch (e) { if (e instanceof CampusError) return send(400, 'application/json', JSON.stringify({ error: e.message })); throw e; }
    const v = viewCampus(await loadCampus(store, 'h', kit), who); return send(200, 'application/json', JSON.stringify(q.method === 'POST' ? { ok: true, state: v } : v));
  }
  const f = ['', '.html', '/index.html'].map((x) => `dist${p}${x}`).find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
  return f ? send(200, TYPE[f.split('.').pop()!] ?? 'text/html; charset=utf-8', fs.readFileSync(f)) : send(404, 'text/plain', '');
}).listen(0);
const base = `http://localhost:${(server.address() as { port: number }).port}`;
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
async function as(name: string, width = 1280): Promise<Page> {
  const c = await browser.newContext({ viewport: { width, height: 900 } }); await c.route(/fonts\.g/, (r) => r.abort());
  if (name) await c.addInitScript((n) => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: n, refreshToken: 'r', expiresAt: 4e9, user: { id: n } })), name);
  const g = await c.newPage(); g.on('pageerror', (e) => errors.push(`${name}: ${e}`)); g.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_FAILED|400/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  return g;
}
const go = async (g: Page, h: string) => { await Promise.all([g.waitForResponse(/api\/campus/), g.goto(`${base}/campus?${Math.random()}#${h}`)]); await g.waitForSelector('#nav a'); await g.waitForTimeout(250); assert.ok(await g.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${h} fits`); };
const toast = async (g: Page, re: RegExp) => { await g.waitForFunction((s) => new RegExp(s).test(document.querySelector('#toast')!.textContent!), re.source, { timeout: 5000 }); };
const shot = async (g: Page, n: string) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await g.screenshot({ path: `${shots}/${n}.png`, fullPage: true }); } };
const ask = async (g: Page, find: string) => { await go(g, 'home'); await g.fill('#q', find); await g.click('.ask .pri'); await g.click('[data-a=ask] >> nth=0'); };

// Closed: the form is a demo and nothing reaches the server.
const guest = await as('', 390);
await ask(guest, 'universities in germany'); assert.match(await guest.innerText('#dlg'), /Demo: this form does not reach/);
await guest.fill('#l-name', 'T'); await guest.fill('#l-contact', 'x'); await guest.fill('#l-want', 'MSc'); await guest.check('#l-ok'); await guest.click('#dlg .pri'); await toast(guest, /nothing was sent/);
assert.equal((await loadCampus(store, 'h', kit)).c.requests.length, 0);
await go(guest, 'desk'); assert.match(await guest.innerText('main'), /not open yet/); await shot(guest, 'closed-desk-phone');

// SIXXAB finishes the launch checks and clears one fee route.
const boss = await as('boss'); await go(boss, 'desk');
for (const b of await boss.locator('[data-f=gates] input[name^=g-]').all()) await b.check();
await boss.check('[value="GB:intl"]'); await boss.click('[data-f=gates] .pri'); await toast(boss, /Saved/); assert.match(await boss.innerText('main'), /The forms are open/);

// Open, not signed in: the answer is kept and the person is asked to sign in.
await ask(guest, 'universities in germany'); assert.equal(await guest.locator('#l-contact').count(), 0); await guest.fill('#l-want', 'MSc physics'); await guest.check('#l-ok');
await guest.selectOption('#l-who', 'minor'); await guest.click('#dlg .pri'); await toast(guest, /parent or guardian/); await guest.selectOption('#l-who', 'student'); await guest.click('#dlg .pri'); await toast(guest, /Sign in to send/);
await guest.waitForSelector('#s-email'); assert.match(await guest.innerText('main'), /MSc physics/); await shot(guest, 'sign-in-phone');

// Two institutions join and are checked.
const uni = 'University of Oxford';
for (const [n, name] of [['oxf', uni], ['alt', 'Another College']] as const) {
  const g = await as(n); await go(g, 'partners'); await g.fill('#w-name', name); await g.selectOption('#w-country', 'GB'); await g.fill('#w-web', 'https://uni.example.com'); await g.fill('#w-proof', 'https://regulator.example.org/uni'); await g.fill('#w-need', 'MSc applications'); await g.click('[data-f=partner] button'); await toast(g, /check recognition/);
}
await go(boss, 'desk');
for (let left = 2; left; left--) { const f = boss.locator('[data-f=review]:has([value=approved])').first(); if (left === 2) { await f.locator('[value=approved]').click(); await toast(boss, /recognition/); } await f.locator('[name=seen]').check(); await f.locator('[value=approved]').click(); await boss.waitForFunction((n) => document.querySelectorAll('[data-f=review] [value=approved]').length === n, left - 1); }

// A student asks about one; SIXXAB passes it on and suggests the other.
const asha = await as('asha', 390); await ask(asha, 'oxford in uk'); const asked = await asha.innerText('#dlg h2'); await asha.fill('#l-want', 'MSc data science, September'); await asha.selectOption('#l-deal', 'intl'); await asha.check('#l-ok'); await asha.click('#dlg .pri'); await toast(asha, /We reply by email/); await asha.waitForSelector('[data-a=withdraw]');
await go(boss, 'desk'); assert.match(await boss.innerText('main'), /asha@example\.com/);
for (const label of [uni, 'Another College']) { await boss.selectOption('[data-f=offer] select', { label }); await boss.click('[data-f=offer] button'); await boss.waitForFunction((n) => document.querySelector('[data-real]')!.closest('article')!.textContent!.includes(`${n}: `), label); }
await shot(boss, 'admin-desk');
const alt = await as('alt'); await go(alt, 'desk'); assert.doesNotMatch(await alt.innerText('main'), /asha/);
await go(asha, 'desk'); await shot(asha, 'student-desk-phone'); for (let n = await asha.locator('[data-a=agree]').count(); n; n--) { await asha.click('[data-a=agree] >> nth=0'); await asha.waitForFunction((k) => document.querySelectorAll('[data-a=agree]').length === k, n - 1); }
await go(alt, 'desk'); assert.match(await alt.innerText('main'), /asha@example\.com/);

// Enrolled in a cleared route: a fee can be recorded once.
await go(boss, 'desk'); await boss.selectOption('[data-real]', 'enrolled'); await boss.waitForSelector('[data-f=fee]'); await boss.fill('[name=tuition]', '20000'); await boss.click('[data-f=fee] button'); await toast(boss, /Fee recorded/); assert.match(await boss.innerText('main'), /Fee recorded: 1,400/);

// Withdrawn: gone for everyone.
await go(asha, 'desk'); await asha.click('[data-a=withdraw]'); await asha.click('[data-a=withdraw2]'); await toast(asha, /Withdrawn and erased/); assert.ok(!JSON.stringify([store.auditLog, kit.rows]).includes('asha@')); await go(alt, 'desk'); assert.doesNotMatch(await alt.innerText('main'), /asha/);
await go(boss, 'desk'); assert.match(await boss.innerText('main'), /Details erased[\s\S]*kept for the accounts/); await shot(boss, 'admin-after');
await go(alt, 'desk'); await alt.click('[data-a=erase]'); await alt.click('[data-a=erase2]'); await toast(alt, /Erased/); assert.ok(!JSON.stringify(kit.rows).includes('alt@'));
for (const v of ['home', 'find', 'market', 'promote', 'agents', 'partners', 'me', 'desk']) await go(asha, v);
assert.deepEqual(errors, []); console.log(`SIXXAB Campus: every step passed (${asked})`); await browser.close(); server.close();
