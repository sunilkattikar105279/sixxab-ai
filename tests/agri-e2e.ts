// Browser walk through the SIXXAB Agri price desk: node --import tsx tests/agri-e2e.ts [screenshot folder]
// Serves dist/ under the production headers with /api/agri on an in-memory store and the price snapshot. A fake session names the person.
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { MemoryStore } from '../core/store.js';
import { AgriError, actAgri, loadAgri, maySeePrices, viewAgri, type AgriWho } from '../core/agri-desk.js';
import type { MarketPrice } from '../core/agri-feed.js';

const store = new MemoryStore(), shots = process.argv[2], read = (f: string) => JSON.parse(fs.readFileSync(`content/agri/${f}.json`, 'utf8'));
const meta = read('meta'), D = read('districts'), K = read('crops'), P = read('prices');
const back = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const prices = async (crop: string): Promise<MarketPrice[]> => { const i = K.findIndex((k: any) => k.s === crop), m = new Map<string, MarketPrice>(); for (const p of P) if (p[2] === i) m.set(`${p[0]}|${p[1]}`, { st: meta.states[D[p[0]][1]], dist: D[p[0]][0], m: p[1], price: p[7], lo: p[5], hi: p[6], date: back(p[4]), kinds: [] }); return [...m.values()]; };
const H = Object.fromEntries(JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers.find((h: any) => h.source === '/(.*)').headers.map((h: any) => [h.key, h.value]));
const person = (r: http.IncomingMessage): AgriWho | null => { const t = /^Bearer (\w+)/.exec(r.headers.authorization ?? '')?.[1]; return t ? { userId: t, label: `${t}@example.com`, admin: t === 'boss' } : null; };
const server = http.createServer(async (q, r) => {
  const u = new URL(q.url!, 'http://x'), p = u.pathname, send = (c: number, t: string, b: string | Buffer) => { r.writeHead(c, { ...H, 'content-type': t }); r.end(b); }, out = (c: number, b: unknown) => send(c, 'application/json', JSON.stringify(b));
  if (p === '/api/config') return out(200, { supabaseUrl: null, supabaseAnonKey: null });
  if (p === '/api/agri') {
    const who = person(q), crop = u.searchParams.get('crop'); let b = ''; for await (const c of q) b += c;
    if (q.method === 'POST') { if (!who) return out(401, { error: 'Please sign in' }); try { await actAgri(store, 'h', who, JSON.parse(b), prices); } catch (e) { return out(e instanceof AgriError ? 400 : 500, { error: (e as Error).message }); } return out(200, { ok: true, state: viewAgri(await loadAgri(store, 'h'), who) }); }
    const d = await loadAgri(store, 'h'); if (crop === null) return out(200, viewAgri(d, who));
    return maySeePrices(d, who) ? out(200, { read: '', prices: await prices(crop) }) : out(403, { error: 'Prices open once your group is approved' });
  }
  const f = ['', '.html', '/index.html'].map((x) => `dist${p}${x}`).find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
  return f ? send(200, f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8', fs.readFileSync(f)) : send(404, 'text/plain', '');
}).listen(0);
const base = `http://localhost:${(server.address() as { port: number }).port}`, errors: string[] = [];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
async function as(name: string, lang = 'en', width = 390) {
  const c = await browser.newContext({ viewport: { width, height: 850 } }); await c.route(/fonts\.g/, (r) => r.abort());
  await c.addInitScript(([n, l]) => { localStorage.setItem('sixxab-lang', l); if (n) localStorage.setItem('sixxab.session', JSON.stringify({ accessToken: n, refreshToken: 'r', expiresAt: 4e9, user: { id: n } })); }, [name, lang]);
  const g = await c.newPage(); g.on('pageerror', (e) => errors.push(`${name}: ${e}`)); g.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_FAILED|400/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await g.goto(`${base}/agri/desk`); await g.waitForSelector('#main h1'); return g;
}
type Page = Awaited<ReturnType<typeof as>>;
const said = (g: Page, re: RegExp) => g.waitForFunction((s) => new RegExp(s).test(document.querySelector('#toast')!.textContent!), re.source, { timeout: 5000 });
const missing = new Set<string>();
const look = async (g: Page, n: string) => {
  await g.waitForTimeout(250); assert.ok(await g.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} fits a phone`);
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await g.screenshot({ path: `${shots}/${n}.png` }); }
  if (await g.evaluate(() => document.documentElement.lang !== 'en')) for (const t of await g.evaluate(() => { const w = document.createTreeWalker(document.body, 4), o: string[] = []; while (w.nextNode()) { const p = w.currentNode.parentElement!, t = w.currentNode.textContent!.trim(); if (/[A-Za-z]{3}/.test(t) && !p.closest('script,style,[translate=no],option,optgroup,.logo,.keep')) o.push(t); } return o; })) missing.add(t);
};
const guest = await as('', 'mr'); await look(guest, 'guest'); assert.equal(await guest.locator('#nav a').count(), 0);
await guest.goto(`${base}/agri`); assert.match(await guest.innerText('main'), /not open yet/i);
const asha = await as('asha', 'mr'); await look(asha, 'closed'); assert.equal(await asha.locator('form').count(), 0, 'nobody can join while the desk is closed');

const boss = await as('boss', 'en', 1280); await boss.click('#nav a[href="#admin"]');
for (const k of ['law', 'privacy', 'grievance', 'data']) { await boss.click(`#k-mh-${k}`); await said(boss, /Saved/); await boss.waitForFunction((x) => (document.querySelector(`#k-mh-${x}`) as HTMLInputElement).checked, k); await boss.evaluate(() => { document.querySelector('#toast')!.textContent = ''; }); }
assert.match(await boss.innerText('main'), /Open for the pilot/);
await asha.reload(); await asha.waitForSelector('[data-f=group]'); await look(asha, 'join');
await asha.fill('#g-name', 'Miraj <img src=x onerror=alert(1)> Growers'); await asha.fill('#g-town', 'Miraj'); await asha.fill('#g-n', '400'); await asha.check('#g-ok'); await asha.click('[data-f=group] .pri'); await asha.waitForFunction(() => !document.querySelector('form')); await look(asha, 'waiting');
await boss.reload(); await boss.click('[data-a=approve]'); await said(boss, /Approved/); assert.equal(await boss.locator('main img').count(), 0, 'names are shown as text'); await look(boss, 'admin');
await asha.reload(); await asha.waitForSelector('#res .keep'); await look(asha, 'compare');
await asha.click('#nav a[href="#lots"]'); await look(asha, 'lots-empty'); await asha.fill('#o-qty', '120'); await asha.fill('#o-grade', '45 mm'); await asha.fill('#o-ask', '2100'); await asha.click('[data-f=lot] .pri'); await asha.waitForSelector('[data-a=sold]'); await look(asha, 'lots');
await asha.click('[data-a=sold]'); await asha.waitForSelector('#dlg[open]'); await look(asha, 'sold'); await asha.selectOption('#d-m', (await asha.locator('#d-m option[value*="|Sangli|"]').first().getAttribute('value'))!); await asha.fill('#d-got', '2050'); await asha.click('[data-f=sale] .pri'); await asha.waitForFunction(() => !document.querySelector<HTMLDialogElement>('#dlg')!.open);
await asha.click('#nav a[href="#sales"]'); await look(asha, 'sales'); assert.match(await asha.innerText('.kpi'), /1 \/ 10/);
const other = await as('ravi'); assert.ok(!(await other.innerText('main')).includes('Miraj'), 'another person sees nothing of theirs');
await boss.goto(`${base}/agri/desk?x#admin`); await boss.waitForSelector('#k-mh-law'); await boss.click('#k-mh-law'); await said(boss, /Saved/);
await asha.reload(); await asha.waitForSelector('#main h1'); assert.equal(await asha.locator('#nav a').count(), 0, 'closing the state shuts the desk at once');
assert.deepEqual(errors, []);
if (missing.size) { console.log('Not translated:\n' + [...missing].join('\n')); if (process.env.STRICT) process.exitCode = 1; }
await browser.close(); server.close(); console.log('SIXXAB Agri desk walk passed');
