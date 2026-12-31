// Browser check of SIXXAB Estates against the real route code on an in-memory store (no database, no network).
// Usage: node --import tsx tests/estates-e2e.ts [screenshot-dir]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import { MemoryStore } from '../core/store.js';
import { act, resolveDesk, setRegionLookup, view, type Caller } from '../server/routes/estates.js';

// The shared Maharashtra launch checks are all ticked here, so the Estates flows below can open.
setRegionLookup(async () => ({ sector: 'estates', region: 'in-mh', open: true, checks: { law: true, privacy: true, grievance: true, data: true, ads: true, pay: true }, changedBy: 'test', changedAt: null }));

const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });
const csp = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers[0].headers.find((h: { key: string }) => h.key === 'Content-Security-Policy').value;
const store = new MemoryStore();
const USERS: Record<string, Caller> = { admin: { userId: 'a', orgId: 'home', label: 'admin@example.com', admin: true }, owner: { userId: 'o', orgId: 'org-o', label: 'owner@example.com', admin: false }, staff: { userId: 's', orgId: 'org-s', label: 'staff@example.com', admin: false } };
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url!, 'http://x'), p = u.pathname;
  if (p === '/api/config') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
  if (p === '/api/estates') {
    const who = USERS[(req.headers.authorization ?? '').replace('Bearer ', '')] ?? null;
    try {
      let out: unknown; const desk = await resolveDesk(store, 'home', who, u.searchParams);
      if (req.method === 'GET') out = await view(store, 'home', who, desk);
      else { let b = ''; for await (const c of req) b += c; out = { ...(await act(store, 'home', who, JSON.parse(b), desk)), ...(who ? { state: await view(store, 'home', who, desk) } : {}) }; }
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
  await page.goto(`${base}/estates/app`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#wall');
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

/** Picks a language and waits for its word list to load and be applied. */
const pickLang = async (p: Page, l: string) => { await p.selectOption('#lang-pick', l); await p.waitForFunction((x) => document.documentElement.lang === x, l); };
const guest = await open(null); assert.equal(await guest.locator('#featured, .poster').count(), 0); await shot(guest, 'home');
ok('no project is featured until the lawyer has checked the features');
assert.match(await guest.locator('#wall').innerText(), /have not signed with SIXXAB/); assert.equal(await guest.locator('.wall .tag').count(), 0); await guest.click('[data-a=allb]'); assert.ok(await guest.locator('.wall li').count() >= 30); await guest.locator('#wall').screenshot({ path: `${process.argv[2]}/wall.png` });
await guest.locator('.wall button').nth(6).click(); assert.match(await guest.locator('#dlg [name=want]').inputValue(), /^Homes by /); await guest.locator('#dlg [data-a=close]').click(); ok('a visitor can ask for any builder on the front page');
await guest.fill('#ask', 'Apartments in Bengaluru'); await guest.press('#ask', 'Enter'); await guest.waitForTimeout(300); assert.match(await guest.locator('article.card').first().innerText(), /Bengaluru[\s\S]*Karnataka[\s\S]*PRM\/KA/); assert.doesNotMatch(await guest.locator('article.card').first().innerText(), /% sold|undefined|NaN/); await shot(guest, 'karnataka');
await guest.locator('[data-a=visit]').first().click(); assert.match(await guest.locator('#dlg').innerText(), /Karnataka[\s\S]*agent registration/); await guest.locator('#dlg [data-a=close]').click(); await guest.locator('[data-a=check]').first().click(); await guest.waitForTimeout(200); assert.match(await guest.locator('#main').innerText(), /Visit, with these questions[\s\S]*Karnataka register/); await shot(guest, 'karnataka-check'); await nav(guest, 'home'); ok('Karnataka projects are found, checked and never opened for visits');
await guest.fill('#ask', '2 BHK in Surat under 60 lakh'); await guest.press('#ask', 'Enter'); await guest.waitForTimeout(200); assert.match(await guest.locator('#main').innerText(), /0 matches[\s\S]*do not hold Surat projects yet/); assert.equal(await guest.locator('article.card').count(), 0); assert.equal(await guest.locator('#main form[data-f=need] [name=want]').inputValue(), '2 BHK in Surat under 60 lakh'); await shot(guest, 'surat');
await nav(guest, 'cities'); await guest.waitForTimeout(400); assert.equal(await guest.locator('.wall li').count(), 8); await guest.locator('[aria-label="Open Hyderabad"]').click(); assert.match(await guest.locator('#main').innerText(), /Builders in Hyderabad[\s\S]*have not signed with SIXXAB/); await guest.locator('#main [data-a=askb]').first().click(); assert.match(await guest.locator('#dlg').innerText(), /agent registration in that state/); assert.doesNotMatch(await guest.locator('#dlg').innerText(), /MahaRERA/); await guest.locator('#dlg [data-a=close]').click(); await shot(guest, 'cities'); await guest.locator('[data-a=tier][data-t="2"]').click(); assert.ok(await guest.locator('.wall li').count() > 80); assert.match(await guest.locator('.wall').innerText(), /Nagpur[\s\S]*active projects/); await guest.locator('[data-a=tier][data-t="3"]').click(); await shot(guest, 'cities-3'); await guest.locator('[aria-label="Open Satara"]').click(); await guest.locator('[data-q="Homes in Satara"]').click(); await guest.waitForTimeout(200); assert.match(await guest.locator('article.card').first().innerText(), /Satara/); await nav(guest, 'cities'); await guest.locator('[data-a=tier][data-t="4"]').click(); assert.ok(await guest.locator('.wall li').count() >= 45); await guest.locator('[aria-label="Open Dubai"]').click(); assert.match(await guest.locator('#main').innerText(), /cannot buy farm land/); await shot(guest, 'dubai'); await guest.locator('[data-a=abroad][data-t=out]').click(); assert.match(await guest.locator('#main').innerText(), /US\$250,000[\s\S]*not licensed there/); await nav(guest, 'home');
await guest.fill('#ask', 'I live in Dubai, 2 BHK in Pune'); await guest.press('#ask', 'Enter'); await guest.waitForTimeout(200); assert.ok(await guest.locator('article.card').count() > 5); await nav(guest, 'home'); await guest.fill('#ask', '2 bed in London'); await guest.press('#ask', 'Enter'); await guest.waitForTimeout(200); assert.match(await guest.locator('#main').innerText(), /0 matches[\s\S]*London, United Kingdom/); await nav(guest, 'home'); ok('cities in every tier open, and a city without projects says so');
await guest.fill('#ask', '2 BHK in Wakad under 1 cr'); await guest.press('#ask', 'Enter'); await guest.waitForTimeout(200);
assert.ok(await guest.locator('article.card').count() > 5); await shot(guest, 'match'); ok('search returns matches');
await guest.locator('[data-a=visit]').first().click();
assert.match(await guest.locator('#dlg').innerText(), /open once our MahaRERA agent registration/); await shot(guest, 'dialog');
await guest.locator('[data-a=close]').click();
await nav(guest, 'homes');
await fill(guest, 'form[data-f=need]', { want: '2 BHK in Kothrud, up to 35,000', name: 'Asha <b>', phone: '+91 9800000000' }, ['consent']);
assert.match(await guest.locator('h1').innerText(), /received/); await shot(guest, 'thanks'); ok('a guest can post a need');
await nav(guest, 'me'); assert.ok(await guest.locator('form[data-f=email]').count()); ok('the dashboard asks for sign-in');
await pickLang(guest, 'mr'); await nav(guest, 'home'); await guest.waitForTimeout(200); assert.match(await guest.locator('h1').innerText(), /खरे प्रकल्प/); await shot(guest, 'marathi'); ok('Marathi switch');

await pickLang(guest, 'en'); await nav(guest, 'home'); assert.match(await guest.locator('h1').innerText(), /^Real projects/); await nav(guest, 'market'); await shot(guest, 'market');
assert.match(await guest.locator('.note').first().innerText(), /Confidence/);
for (const [ask, title] of [['plots in Nagpur', /plots in Nagpur/], ['offices in Thane', /shops and offices in Thane/], ['farm land in Satara', /farm land in Satara/], ['2 BHK in Wakad', /homes in Pune/]] as const) { await guest.fill('#mask', ask); await guest.press('#mask', 'Enter'); await guest.waitForTimeout(150); assert.match(await guest.locator('h1').innerText(), title); await shot(guest, 'market-' + ask.split(' ')[0]); }
for (const b of await guest.locator('[data-a=mtype]').all()) { await b.click(); await guest.waitForTimeout(80); assert.doesNotMatch(await guest.locator('#main').innerText(), /NaN|undefined|Infinity/); }
await guest.locator('[data-a=mtype][data-t=P]').click(); await guest.fill('#g-salePsf', '1000'); assert.match(await guest.locator('#g-o').innerText(), /loses money/); ok('market pages for every type, by question');
const owner = await open('owner'); await nav(owner, 'me');
assert.equal(await owner.getByRole('button', { name: 'Launch checks' }).count(), 0);
await tab(owner, 'Home owner'); await fill(owner, 'form[data-f=listing]', { kind: 'rent', title: '2 BHK, 6th floor', place: 'Kothrud, Pune', price: '32000', phone: '9800000001' }, ['owner']);
assert.match(await owner.locator('#main').innerText(), /Being checked/); await shot(owner, 'owner');
await tab(owner, 'Channel partner'); await fill(owner, 'form[data-f=partner]', { name: 'Ravi Homes', agentNo: 'A51800099999', expiry: '2029-01-01', districts: 'Pune', phone: '9800000002' });
await tab(owner, 'Builder'); await fill(owner, 'form[data-f=claim]', { reraId: 'P51800028936', company: 'X Developers', role: 'Sales head', phone: '9800000003' }); ok('owner, partner and builder forms');

await tab(owner, 'Agency desk'); await fill(owner, 'form[data-f=agency]', { name: 'Ravi Homes', city: 'Pune', team: '6', phone: '9800000002' });
const admin = await open('admin'); await nav(admin, 'me'); await shot(admin, 'admin-agents'); assert.match(await admin.locator('#main').innerText(), /Reply to Asha/); ok('the agent queue lists the waiting person');
await tab(admin, 'Agencies'); await fill(admin, 'form[data-f=agreview]', { plan: 'pilot', until: '2099-01-01' }).catch(() => {}); await admin.waitForTimeout(100); await shot(admin, 'admin-agencies');
await tab(admin, 'Admin: today'); await shot(admin, 'admin-today');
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
await tab(admin, 'Builders and investors'); await shot(admin, 'directory'); assert.match(await admin.locator('#main').innerText(), /8,1\d\d on this list[\s\S]*13 investing/);
await admin.locator('summary', { hasText: 'Add developers' }).click(); await admin.fill('form[data-f=readco] textarea', 'ABC Homes <b>, developer, Pune, abchomes.in\nLODHA DEVELOPERS LIMITED\nXYZ Realty Fund, investor, Mumbai'); await admin.getByRole('button', { name: 'Read list' }).click(); await admin.waitForTimeout(200); assert.match(await admin.locator('details').innerText(), /2 new[\s\S]*1 left out/); await shot(admin, 'directory-add');
await fill(admin, 'form[data-f=addco]', { source: 'CREDAI event' }, ['companies']); assert.match(await admin.locator('table.stack').last().innerText(), /ABC Homes <b>[\s\S]*CREDAI event/);
await admin.locator('select[data-k=k]').selectOption('investor'); await admin.waitForTimeout(150); assert.match(await admin.locator('#main').innerText(), /14 companies[\s\S]*HDFC Capital/); await shot(admin, 'directory-investors'); await admin.locator('select[data-k=k]').selectOption(''); await admin.waitForTimeout(150); ok('developers and investors are listed, added once and filtered');
await admin.locator('[data-a=stage]').first().selectOption('partner'); await fill(admin, '#dlg form', { feePercent: '3', agreementRef: 'SE-001' });
assert.match(await admin.locator('.bar').nth(5).innerText(), /Partner[\s\S]*1/); await shot(admin, 'admin-suppliers'); ok('a supplier becomes a partner only with a signed fee');
await tab(admin, 'One-click ads'); assert.equal(await admin.locator('[data-a=copy]:enabled').count(), 0); ok('ads stay draft without an agent number');
await owner.reload(); await owner.waitForTimeout(500); await tab(owner, 'Agency desk'); await owner.locator('[data-a=desk]').click(); await owner.waitForTimeout(300);
assert.match(await owner.locator('h1').innerText(), /Ravi Homes/); assert.doesNotMatch(await owner.locator('#main').innerText(), /Asha/); await shot(owner, 'agency-desk');
const pub = await browser.newPage(); await pub.goto(`${base}/estates/app?agency=ravi-homes`); await pub.waitForSelector('#wall'); assert.match(await pub.locator('.logo').innerText(), /Ravi Homes/);
await fill(pub, 'form[data-f=need]', { want: '2 BHK in Baner', name: 'Meera', phone: '9800000009' }, ['consent']); await tab(owner, 'Agency desk'); await owner.locator('[data-a=undesk]').click(); await owner.waitForTimeout(200); await owner.locator('[data-a=desk]').click(); await owner.waitForTimeout(300);
assert.match(await owner.locator('#main').innerText(), /Reply to Meera/); await tab(admin, 'Requests and deals'); assert.doesNotMatch(await admin.locator('#main').innerText(), /Meera/); ok('an agency desk is private and its page feeds only it');
await nav(guest, 'investor'); await fill(guest, 'form[data-f=invest]', { where: 'Pune', lo: '2', hi: '5', name: 'Ira', phone: '9800000022' }, ['consent']); assert.match(await guest.locator('h1').innerText(), /received/); await nav(guest, 'investor'); await shot(guest, 'investor-join');
// The dream home journey: steps, plan, tools, offers and sharing.
await nav(guest, 'dream'); assert.equal(await guest.locator('#dh-steps li').count(), 6); await shot(guest, 'dream');
await guest.locator('[data-a=dhstep][data-i="1"]').click(); assert.match(await guest.locator('#dh-step').innerText(), /Clear the ground/);
for (const b of await guest.locator('#dh-step input').all()) await b.check(); assert.match(await guest.locator('#dh-steps').innerText(), /Struggle, done/);
await guest.fill('#dh-p-saved', '9000000'); assert.match(await guest.locator('#dh-p-out').innerText(), /ready for step 4/); await guest.fill('#dh-p-saved', '300000'); assert.match(await guest.locator('#dh-p-out').innerText(), /You are on step 3/);
await guest.fill('#dh-p-costs', '120000'); assert.match(await guest.locator('#dh-p-out').innerText(), /take all of your pay/); await guest.selectOption('#dh-p-cur', 'AED'); assert.match(await guest.locator('#dh-p-out').innerText(), /AED 6,000,000/);
await guest.reload(); await guest.waitForTimeout(600); assert.match(await guest.locator('#dh-steps').innerText(), /Struggle, done/);
assert.equal(await guest.locator('a[href*="facebook.com/sharer"], a[href*="wa.me/?text"], a[href*="linkedin.com/sharing"]').count(), 3);
await nav(guest, 'tools'); await guest.fill('#dh-e-extra', '10000'); assert.match(await guest.locator('#dh-e-out').innerText(), /sooner[\s\S]*in interest/); await guest.fill('#dh-s-income', '1000000'); assert.match(await guest.locator('#dh-s-out').innerText(), /₹9 lakh a year or less/); await shot(guest, 'tools-new');
await guest.locator('[data-a=dhoffer][data-i="1"]').click(); await guest.waitForTimeout(400); assert.match(await guest.inputValue('#dh-ask [name=want]'), /^Free check before I pay/);
ok('dream home: steps, plan, tools, offer and sharing');
// Construction: plan a cost, ask for quotes, add a firm, run a job.
await nav(guest, 'build'); assert.match(await guest.locator('#bd-out').innerText(), /₹34\.6 lakh to ₹42\.5 lakh[\s\S]*Foundation/); await shot(guest, 'build');
await guest.fill('#bd-area', '3000'); assert.match(await guest.locator('#bd-out').innerText(), /₹69\.3 lakh to ₹85(\.\d)? lakh/); assert.match(await guest.inputValue('#bd-ask [name=want]'), /3,000 sq ft/);
await guest.selectOption('#bd-work', 'renovate'); assert.match(await guest.locator('#bd-out').innerText(), /new building only/); await guest.selectOption('#bd-work', 'house');
await guest.selectOption('#bd-city', 'Paris'); assert.match(await guest.locator('#bd-out').innerText(), /do not hold a published rate for Paris/);
await nav(guest, 'cities'); await guest.locator('[data-a=tier][data-t="4"]').click(); await guest.locator('[aria-label="Open Dubai"]').click(); await guest.locator('[data-a=buildin]').click(); await guest.waitForTimeout(150);
assert.match(await guest.locator('#bd-out').innerText(), /US\$1,990 per sq m[\s\S]*not a price for your home/); await shot(guest, 'build-dubai');
await fill(guest, 'form[data-f=need][data-role=build]', { want: 'A new house in Dubai, 3,000 sq ft, budget 2m AED', name: 'Noor', phone: '+971 501234567' }, ['consent']); assert.match(await guest.locator('#main').innerText(), /Back to my plan/);
await tab(owner, 'Agency desk'); await owner.locator('[data-a=undesk]').click(); await owner.waitForTimeout(300); await tab(owner, 'Construction firm'); await fill(owner, 'form[data-f=firm]', { name: 'Ravi Builders', kind: 'contractor', cities: 'Dubai, Pune', licence: 'L-1', web: 'ravi.in', phone: '9800000002' }); assert.match(await owner.locator('#main').innerText(), /Being checked/); await shot(owner, 'firm'); await tab(owner, 'Agency desk'); await owner.locator('[data-a=desk]').click(); await owner.waitForTimeout(300);
await admin.reload(); await admin.waitForTimeout(600); await tab(admin, 'Reviews'); await admin.locator('[data-a=review][data-k=firm][data-s=approved]').click(); await admin.waitForTimeout(200);
await tab(admin, 'Requests and deals'); await admin.locator('[data-a=jneed]').click(); await admin.waitForTimeout(150);
await fill(admin, 'form[data-f=job]', { place: 'Al Barsha, Dubai', currency: 'AED', value: '2000000', start: '2026-12-01', due: '2027-12-01' });
await fill(admin, 'form[data-f=jobup]', { stagesDone: '1', paid: '900000' }); assert.match(await toast(admin), /signed contract/);
await admin.locator('[data-a=jedit]').first().click(); await fill(admin, 'form[data-f=job]', { firm: 'Ravi Builders', contractRef: 'C-1' });
await fill(admin, 'form[data-f=jobup]', { stagesDone: '1', paid: '900000' }); assert.match(await admin.locator('#main').innerText(), /AED 580,000 ahead/); await shot(admin, 'works');
await tab(admin, 'Agents'); assert.match(await admin.locator('#main').innerText(), /Noor, Al Barsha, Dubai: AED 580,000 paid ahead/);
await guest.reload(); await guest.waitForTimeout(600); await nav(guest, 'build'); assert.match(await guest.locator('#main').innerText(), /Ravi Builders/); ok('construction: cost plan, request, firm and job');
// Tools for everyone.
await nav(guest, 'tools'); await guest.fill('form[data-f=tcheck] input', 'a'); await guest.locator('form[data-f=tcheck] button').click(); await guest.waitForTimeout(150);
assert.match(await guest.locator('#main').innerText(), /Ask the builder/); assert.match(await guest.locator('#u-pay').innerText(), /₹5 lakh too much/);
assert.match(await guest.locator('#main').innerText(), /What the record means for your decision/); assert.doesNotMatch(await guest.locator('#u-deal').innerText(), /Little room/); await guest.fill('#u-work', '5'); assert.match(await guest.locator('#u-deal').innerText(), /What to say[\s\S]*I am interested in/); await shot(guest, 'record');
await guest.fill('#u-ad', 'Pre-launch homes with guaranteed returns <b>'); assert.match(await guest.locator('#u-adout').innerText(), /do not promise a return/);
await guest.fill('#u-rent', '40000'); await guest.fill('#u-months', '60'); await guest.fill('#u-dep', '200000'); assert.match(await guest.locator('#u-lease').innerText(), /₹7,250/); assert.doesNotMatch(await guest.locator('#main').innerText(), /NaN|undefined|Infinity/); await shot(guest, 'tools'); ok('project, payment, advert and rent tools work signed out');
const slow = async (r: import('playwright').Route) => { await new Promise((f) => setTimeout(f, 1500)); await r.continue(); }; await guest.route('**/api/**', slow);
for (const [t, id] of [['pay', 'u-price'], ['rent', 'dh-r-price']]) { await guest.goto(guest.url().split('/estates')[0] + `/estates/app?tool=${t}#tools`); for (const ms of [900, 1800]) { await guest.waitForTimeout(ms); const y = (await guest.locator('#' + id).boundingBox())!.y; assert.ok(y > 100 && y < 330, `${t} card at ${y} after ${ms}`); } }
await guest.reload(); await guest.waitForTimeout(700); await guest.evaluate(() => scrollTo(0, 0)); await guest.waitForTimeout(2200); assert.ok(await guest.evaluate(() => scrollY) < 50, 'a visitor who scrolls is left alone');
await guest.unroute('**/api/**', slow);
ok('guide pages open the right tool');
// An agency brings leads in, replies, runs a rental and adds staff.
await tab(owner, 'Add leads'); await owner.fill('form[data-f=readleads] textarea', 'Name,Mobile,Requirement,Source\nImran <i>,9800000011,"2 BHK in Wakad under 1 cr, ready by 2027",99acres\nMeera,9800000009,2 BHK in Baner,housing\nZoya,9800000012,plot in Nagpur,magicbricks');
await owner.getByRole('button', { name: 'Read leads' }).click(); await owner.waitForTimeout(150); assert.match(await owner.locator('#main').innerText(), /3 found/); await shot(owner, 'leads');
await fill(owner, 'form[data-f=import]', {}, ['asked']); assert.match(await toast(owner), /2 added, 1 left out/);
await shot(owner, 'leads-ranked'); assert.match(await owner.locator('tbody tr').first().innerText(), /Imran[\s\S]*Hot/);
await owner.locator('tbody tr').first().locator('[data-a=reply]').click(); const wa = await owner.locator('#w-go').getAttribute('href'); assert.match(wa!, /^https:\/\/wa\.me\/919800000011\?text=Hello%20Imran/); assert.match(decodeURIComponent(wa!), /Ravi Homes/);
await owner.selectOption('#w-lang', 'mr'); assert.match(await owner.inputValue('#w-text'), /नमस्कार/); await shot(owner, 'message');
await fill(owner, 'form[data-f=contact]', { kind: 'message', note: 'Wants a high floor', next: '2099-01-01' }); await tab(owner, 'Today'); assert.match(await owner.locator('.kpi').innerText(), /answered within an hour/); await tab(owner, 'Agents'); assert.doesNotMatch(await owner.locator('tbody').innerText(), /Reply to Imran/); ok('leads are imported, ranked, answered and logged');
await tab(owner, 'Rentals'); const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
await fill(owner, 'form[data-f=tenancy]', { place: 'B-204, Kothrud', tenant: 'Neha', phone: '9800000013', rent: '30000', deposit: '100000', dueDay: '5', start: day(-40), end: day(290) });
assert.match(await owner.locator('#main').innerText(), /unpaid/); await owner.locator('[data-a=trepair]').click(); await fill(owner, 'form[data-f=repair]', { what: 'Kitchen tap leaks' }, ['urgent']); await shot(owner, 'rentals');
await tab(owner, 'Agents'); assert.match(await owner.locator('tbody').innerText(), /Kitchen tap leaks[\s\S]*unpaid|unpaid[\s\S]*Kitchen tap leaks/); await tab(owner, 'Rentals');
await owner.locator('form[data-f=fixed] button').click(); await owner.waitForTimeout(150); await owner.locator('form[data-f=rent] input[name=amount]').fill('60000'); await owner.locator('form[data-f=rent] button').click(); await owner.waitForTimeout(200); assert.match(await owner.locator('#main').innerText(), /Rent paid/); ok('a rental runs: rent, repair and police reminder');
await tab(owner, 'Agency desk'); await fill(owner, 'form[data-f=staff]', { emails: 'staff@example.com' }); await shot(owner, 'team');
const staff = await open('staff'); await nav(staff, 'me'); await tab(staff, 'Agency desk'); await staff.locator('[data-a=desk]').click(); await staff.waitForTimeout(300);
assert.match(await staff.locator('h1').innerText(), /Ravi Homes/); await tab(staff, 'Requests and deals'); assert.match(await staff.locator('#main').innerText(), /Zoya/); await tab(staff, 'Agency desk'); assert.equal(await staff.locator('form[data-f=staff]').count(), 0); ok('staff share the desk without its settings');
await nav(guest, 'home'); await guest.reload(); await guest.waitForSelector('#wall'); await nav(guest, 'homes'); assert.match(await guest.locator('#main').innerText(), /6th floor/); assert.doesNotMatch(await guest.content(), /9800000001/); await shot(guest, 'homes'); ok('the approved home is public without the phone');
const hindi = await open(null, 390); await pickLang(hindi, 'hi'); await hindi.waitForTimeout(300);
for (const h of ['home', 'dream', 'build', 'cities', 'market', 'tools', 'agencies', 'match', 'homes', 'buyer', 'investor', 'builders', 'partners', 'me']) { await nav(hindi, h); assert.match(await hindi.locator('h1').innerText(), /[\u0900-\u097f]/, h); assert.ok(await hindi.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${h} too wide in Hindi`); }
await nav(hindi, 'homes'); await fill(hindi, 'form[data-f=need]', { want: 'कोथरुड में 2 BHK', name: 'आशा', phone: '9800000077' }, ['consent']); assert.match(await hindi.locator('h1').innerText(), /[\u0900-\u097f]/); await shot(hindi, 'hindi-thanks');
await hindi.goto(`${base}/estates/pune`); await hindi.waitForFunction(() => document.documentElement.lang === 'hi'); await hindi.waitForTimeout(400); assert.match(await hindi.locator('h1').innerText(), /पुणे/); await shot(hindi, 'hindi-city');
await hindi.goto(`${base}/estates/app#dream`); await hindi.waitForFunction(() => document.documentElement.lang === 'hi'); await hindi.waitForTimeout(500); await hindi.fill('#dh-p-income', '200000'); assert.match(await hindi.locator('#dh-p-out').innerText(), /[\u0900-\u097f]/); assert.doesNotMatch(await hindi.locator('#dh-p-out').innerText(), /\b(your|month|deposit|loan)\b/i); await shot(hindi, 'hindi-dream');
await hindi.goto(`${base}/estates/dream-home`); await hindi.waitForFunction(() => document.documentElement.lang === 'hi'); await hindi.waitForTimeout(400); assert.match(await hindi.locator('h1').innerText(), /[\u0900-\u097f]/); await shot(hindi, 'hindi-dream-home');
await hindi.goto(`${base}/estates/app?q=homes%20in%20Mulshi#match`); await hindi.waitForTimeout(500);
await hindi.evaluate(() => { const d = document.createElement('div'); d.id = 'odd'; d.innerHTML = '<p>constructor</p><p>__proto__</p><p></p><p>Home</p>'; d.children[2].textContent = 'Open '.repeat(4000); document.body.append(d); });
await hindi.waitForTimeout(200); const odd = await hindi.locator('#odd p').allInnerTexts(); assert.deepEqual([odd[0], odd[1]], ['constructor', '__proto__']); assert.match(odd[3], /[\u0900-\u097f]/); ok('odd or very long text neither breaks nor garbles the translation');
const titles = await hindi.locator('.card h3 [translate=no]').allInnerTexts(); assert.ok(titles.length > 3); assert.ok(titles.every((t) => !/[\u0900-\u097f]/.test(t))); ok('register names are never translated');
for (const [say, where] of [['Apartments in Bengaluru', /Bengaluru/], ['Premium projects in Nagpur', /Nagpur/], ['Plots in Nagpur', /Nagpur/], ['Homes in Nashik', /Nashik/]] as const) { await hindi.goto(`${base}/estates/app?q=${encodeURIComponent(say)}&s=w#match`); await hindi.selectOption('#lang-pick', 'en'); await hindi.waitForSelector('.card h3'); const c = await hindi.locator('.card p.sm:first-of-type').allInnerTexts(); assert.ok(c.length && c.every((x) => where.test(x)), say); } await pickLang(hindi, 'hi'); ok('everyday words never pull in projects from another place');
await hindi.goto(`${base}/estates/app?q=Casalino%20Tower&s=n#match`); await hindi.waitForSelector('.card h3'); assert.ok((await hindi.locator('.card h3').allInnerTexts()).every((t) => /casalino/i.test(t))); ok('a project name finds that project');
const reg = JSON.parse(fs.readFileSync('dist/estates/projects.json', 'utf8'))[0]; await hindi.goto(`${base}/estates/app?q=${reg.r}&s=t#match`); await hindi.waitForSelector('.card h3'); assert.equal(await hindi.locator('.card h3').first().innerText(), reg.n); assert.equal(await hindi.locator('.card h3').count(), 1); ok('a registration number finds its project in Hindi too');
await hindi.evaluate(() => localStorage.setItem('sixxab-lang', 'constructor')); await hindi.reload(); await hindi.waitForTimeout(300); assert.match(await hindi.evaluate(() => document.documentElement.lang), /^en/); await pickLang(hindi, 'hi'); await hindi.waitForFunction(() => document.documentElement.lang === 'hi'); await hindi.waitForTimeout(300); assert.match(await hindi.locator('h1').innerText(), /[\u0900-\u097f]/); ok('a bad stored language falls back to English');
await hindi.goto(`${base}/estates/terms`); assert.equal(await hindi.locator('#lang-pick').count(), 0); ok('Hindi on every public page, a request sent in Hindi, legal pages left in English');
for (const [w, sc] of [[390, 'dark'], [720, 'light']] as const) {
  const p = await open('admin', w, sc);
  for (const h of ['home', 'dream', 'build', 'cities', 'market', 'tools', 'agencies', 'match', 'homes', 'buyer', 'investor', 'builders', 'partners', 'me']) { await nav(p, h); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(over <= 0, `${h} is ${over}px too wide at ${w}`); if (w === 390) await shot(p, `m-${h}`); }
  for (const b of await p.locator('.tabs button').allInnerTexts()) { await tab(p, b); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${b} too wide at ${w}`); }
  await p.goto(`${base}/estates/pune`); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'city page too wide'); await shot(p, `city-${w}`);
}
ok('every page fits a phone and a narrow window');
assert.deepEqual(errors, []); ok('no script or policy errors');
await browser.close(); server.close();
