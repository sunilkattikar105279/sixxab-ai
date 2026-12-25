// Browser walk through SIXXAB Tech's real desk: node --import tsx tests/tech-e2e.ts [screenshot folder]
// Serves dist/ under the production headers with /api/tech on an in-memory store. A fake session names the person.
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { MemoryStore } from '../core/store.js';
import { TechError, actTech, loadTech, viewTech, type TechWho } from '../core/tech-store.js';

const today = () => new Date().toISOString().slice(0, 10), store = new MemoryStore(), shots = process.argv[2];
const H = Object.fromEntries(JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers.find((h: any) => h.source === '/(.*)').headers.map((h: any) => [h.key, h.value]));
const person = (r: http.IncomingMessage): TechWho | null => { const t = /^Bearer (\w+)/.exec(r.headers.authorization ?? '')?.[1]; return t ? { userId: t, orgId: t, label: `${t}@example.com`, admin: t === 'boss' } : null; };
const server = http.createServer(async (q, r) => {
  const p = new URL(q.url!, 'http://x').pathname, send = (c: number, t: string, b: string | Buffer) => { r.writeHead(c, { ...H, 'content-type': t }); r.end(b); };
  if (p === '/api/config') return send(200, 'application/json', '{"supabaseUrl":null,"supabaseAnonKey":null}');
  if (p === '/api/tech') {
    const who = person(q); let b = ''; for await (const c of q) b += c;
    try { if (q.method === 'POST') { if (!who) return send(401, 'application/json', '{"error":"Please sign in"}'); await actTech(store, 'h', who, JSON.parse(b), today()); } } catch (e) { if (e instanceof TechError) return send(400, 'application/json', JSON.stringify({ error: e.message })); throw e; }
    const v = viewTech(await loadTech(store, 'h'), who, today()); return send(200, 'application/json', JSON.stringify(q.method === 'POST' ? { ok: true, state: v } : v));
  }
  const f = ['', '.html', '/index.html'].map((x) => `dist${p}${x}`).find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
  return f ? send(200, f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8', fs.readFileSync(f)) : send(404, 'text/plain', '');
}).listen(0);
const base = `http://localhost:${(server.address() as { port: number }).port}`, errors: string[] = [];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
async function as(name: string, width = 1280) {
  const c = await browser.newContext({ viewport: { width, height: 900 } }); await c.route(/fonts\.g/, (r) => r.abort());
  if (name) await c.addInitScript((n) => localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: n, refreshToken: 'r', expiresAt: 4e9, user: { id: n } })), name);
  const g = await c.newPage(); g.on('pageerror', (e) => errors.push(`${name}: ${e}`)); g.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_FAILED|400/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await g.goto(`${base}/tech/desk`); await g.waitForSelector('.ask'); return g;
}
const go = async (g: Awaited<ReturnType<typeof as>>, h: string, role = '') => { await g.goto(`${base}/tech/desk?${Math.random()}#${h}`); await g.waitForSelector('#main h1'); await g.waitForTimeout(250); if (role) await g.click(`[data-a=role][data-id=${role}]`); };
const toast = async (g: Awaited<ReturnType<typeof as>>, re: RegExp) => { await g.waitForFunction((s) => new RegExp(s).test(document.querySelector('#toast')!.textContent!), re.source, { timeout: 5000 }); };
const shot = async (g: Awaited<ReturnType<typeof as>>, n: string) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await g.screenshot({ path: `${shots}/${n}.png`, fullPage: true }); } };

const guest = await as('', 390);
assert.match(await guest.innerText('main'), /Early look/); assert.equal(await guest.locator('#nav a:visible', { hasText: 'Agents' }).count(), 0);
for (const v of ['home', 'brief', 'find', 'projects', 'bench', 'promote', 'desk']) { await go(guest, v); assert.ok(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${v} fits a phone`); }
await guest.goto(`${base}/tech`); await guest.waitForSelector('.ask'); assert.match(await guest.innerText('main'), /Sending a brief opens once/); assert.equal(await guest.locator('meta[name=robots][content=noindex]').count(), 1);

const boss = await as('boss'); await go(boss, 'countries');
for (const k of ['law', 'tax', 'privacy', 'data', 'ten', 'pay']) { await boss.click(`#g-${k}`); await toast(boss, /Saved/); await boss.waitForFunction((x) => (document.querySelector(`#g-${x}`) as HTMLInputElement).checked, k); await boss.evaluate(() => { document.querySelector('#toast')!.textContent = ''; }); }
await boss.click('#k-bench'); await toast(boss, /Saved/); assert.match(await boss.innerText('main'), /Ready to open/);
for (const n of ['north', 'west']) {
  const g = await as(n); await go(g, 'desk', 'company'); await g.fill('#c-n', `${n} software`); await g.fill('#c-y', 'Pune'); await g.fill('#c-w', `${n}.example.com`); await g.fill('#c-r', 'U72200PN2020'); await g.fill('#c-p', 'A stock app for a parts dealer'); await g.check('[name=c-k] >> nth=0'); await g.click('[data-f=company] button'); await toast(g, /check each company/);
}
await go(boss, 'desk', 'admin'); await shot(boss, 'admin-companies');
for (const _ of [1, 2]) { const f = boss.locator('[data-f=coreview]').first(); await f.locator('[name=reg]').check(); await f.locator('[name=ref]').check(); const n = await boss.locator('[data-f=coreview]').count(); await f.locator('button[value=approved]').click(); await boss.waitForFunction((x) => document.querySelectorAll('[data-f=coreview]').length < x, n); }
const buyer = await as('buyer'); await buyer.fill('#h-q', 'We lose orders that arrive on WhatsApp every day'); await buyer.click('.ask button'); await buyer.fill('#b-city', 'Pune'); await buyer.click('[data-a=post]'); await toast(buyer, /Sent/); assert.match(await buyer.innerText('main'), /Being read by SIXXAB/);
await go(boss, 'desk', 'admin'); for (const i of [0, 1]) await boss.locator('[data-f=brreview] [name=inv]').nth(i).check(); await boss.click('[data-f=brreview] button[value=open]'); await toast(boss, /Invited/);
for (const [n, price] of [['north', '900000'], ['west', '700000']]) { const g = await as(n); await go(g, 'desk', 'company'); await g.click('[data-a=propose]'); await g.fill('#q-p', price); await g.fill('#q-w', '9'); await g.fill('#q-g', 'Data import'); await g.click('#dlg .pri'); await toast(g, /Proposal sent/); assert.doesNotMatch(await g.innerText('main'), /buyer@example/); }
await go(buyer, 'projects'); await shot(buyer, 'customer-proposals'); await buyer.click('[data-a=choose] >> nth=0'); await buyer.click('[data-a=choose2]'); await toast(buyer, /Chosen/); assert.match(await buyer.innerText('main'), /west@example\.com/);
await buyer.click('[data-a=accept]'); await buyer.click('[data-a=accept2]'); await toast(buyer, /accepted/);
await go(boss, 'desk', 'admin'); await boss.click('[data-a=invoice]'); await toast(boss, /invoiced/);
const west = await as('west'); await go(west, 'desk', 'company'); assert.match(await west.innerText('main'), /buyer@example\.com/); await shot(west, 'company-desk');
await west.fill('#e-s', 'Java'); await west.fill('#e-y', '5'); await west.fill('#e-c', 'Pune'); await west.fill('#e-r', '150000'); await west.fill('#e-f', '2027-02-01'); await west.check('#e-ok'); await west.click('[data-f=bench] button'); await toast(west, /Listed/);
const north = await as('north'); await go(north, 'bench'); await north.click('[data-a=ask]'); await toast(north, /Request sent/);
await go(north, 'promote'); await north.click('[data-a=badad]'); await north.click('[data-a=sendpost]'); await toast(north, /Fix 4/); await go(north, 'promote'); await north.click('[data-a=sendpost]'); await toast(north, /Sent for approval/);
await go(boss, 'desk', 'admin'); assert.match(await boss.innerText('main'), /Connect north software with west software/); await boss.click('[data-a=approve]'); await toast(boss, /Approved/); await go(boss, 'find'); await boss.click('[data-a=invite] >> nth=0'); await toast(boss, /No one was contacted/);
assert.deepEqual(errors, []); console.log('SIXXAB Tech: every step passed'); await browser.close(); server.close();
