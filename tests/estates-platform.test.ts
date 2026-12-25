// The end-to-end parts of SIXXAB Estates: leads in, follow-up, checks, rentals and agency staff.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { checkAd, checkPayment, checkProject, companyKey, draft, leaseCost, readCompanies, readLeads, rentDue, rentReturn, replyStats, scoreNeed, waLink } from '../core/estates-assist.js';
import { deskWork } from '../core/estates-agents.js';
import { addClaim, addNeed, loadEstates, saveDeal, withdrawNeed } from '../core/estates.js';
import { MemoryStore } from '../core/store.js';
import type { Project } from '../core/estates-market.js';
import { act, resolveDesk, view, type Caller } from '../server/routes/estates.js';

const T = '2026-12-24', q = (s: string) => new URLSearchParams(s);
const P = JSON.parse(fs.readFileSync('content/estates/projects.json', 'utf8')) as Project[];

test('leads are read from a sheet, portal emails and a plain list', () => {
  const sheet = readLeads('Name,Mobile,Requirement,Budget,Source\n"Rao, Asha",+91 98000 00001,2 BHK in Baner,1.2 cr,99acres\nNo Phone,,flat,,\nAsha again,9800000001,x,,');
  assert.deepEqual(sheet.rows, [{ name: 'Rao, Asha', phone: '+91 98000 00001', email: '', want: '2 BHK in Baner, 1.2 cr', source: '99acres' }]);
  assert.equal(sheet.skipped, 2);
  const mail = readLeads('New lead from MagicBricks\nName: Meera Joshi\nMobile: 9800000002\nEmail: m@example.com\nRequirement: 3 BHK, Wakad\n\nHousing.com enquiry\nBuyer Name: Imran\nPhone: 09800000003\nMessage: Is it ready?');
  assert.deepEqual(mail.rows.map((r) => [r.name, r.source, r.want]), [['Meera Joshi', 'magicbricks', '3 BHK, Wakad'], ['Imran', 'housing', 'Is it ready?']]);
  const list = readLeads('Ravi Patil, 9800000004, shop in Thane\n9800000005 plot in Nagpur');
  assert.deepEqual(list.rows.map((r) => [r.name, r.want]), [['Ravi Patil', 'shop in Thane'], ['Name not given', 'plot in Nagpur']]);
  assert.deepEqual(readLeads('  '), { rows: [], skipped: 0 });
});

test('a score rests on the request alone, and the reply asks only for what is missing', () => {
  const now = Date.parse(`${T}T10:00:00Z`), at = `${T}T09:00:00Z`;
  const hot = scoreNeed({ want: '2 BHK in Wakad under 1 cr, ready by March 2027, loan approved', at, phone: '9' }, now), early = scoreNeed({ want: 'Something in Pune', at: '2026-11-01T00:00:00Z', phone: '' }, now);
  assert.equal(hot.label, 'Hot'); assert.deepEqual(hot.missing, []); assert.equal(early.label, 'Early'); assert.equal(early.missing.length, 3);
  const msg = draft('reply', 'en', { name: 'Asha Rao', from: 'Ravi Homes', want: '2 BHK in Wakad' });
  assert.match(msg, /^Hello Asha,/); assert.match(msg, /budget/); assert.doesNotMatch(msg, /What size/); assert.match(msg, /STOP/);
  assert.match(draft('reply', 'mr', { name: 'Name not given', from: 'X', want: 'घर' }), /^नमस्कार,/);
  assert.match(waLink('98000 00001', 'a&b'), /^https:\/\/wa\.me\/919800000001\?text=a%26b$/);
});

test('the advert check finds missing numbers, promises and unfair wording', () => {
  const p = P.find((x) => x.D === 'Pune')!, find = (r: string) => P.find((x) => x.r === r);
  const bad = checkAd('Pre-launch in Wakad! Guaranteed returns. Vegetarian only.', find).filter((c) => c.state === 'fix').map((c) => c.text).join(' ');
  assert.match(bad, /project number/); assert.match(bad, /return/); assert.match(bad, /before it is registered/); assert.match(bad, /faith/); assert.match(bad, /website/);
  const good = checkAd(`${p.n}. MahaRERA ${p.r}. Agent A51800012345. maharera.maharashtra.gov.in`, find);
  assert.equal(good.filter((c) => c.state === 'fix').length, 0); assert.ok(good.some((c) => c.state === 'look' && /QR/.test(c.text)));
  assert.ok(checkAd('MahaRERA P99999999999', find).some((c) => c.state === 'look' && /not in our list/.test(c.text)));
});

test('project, payment, rent and return checks give the right sums', () => {
  const base = { ...P[0], p: null, m: 0, x: 0, s: 50, e: '2030-01-01', g: '2026-10-01' };
  assert.equal(checkProject({ ...base, m: 3 }, P, T).verdict, 'Slow down');
  assert.equal(checkProject({ ...base, e: '2026-01-01' }, P, T).verdict, 'Slow down');
  assert.equal(checkProject(base, P, T).verdict, 'Ask before you visit');
  for (const p of P) assert.doesNotMatch(JSON.stringify(checkProject(p, P.slice(0, 200), T)), /NaN|undefined|Infinity/);
  assert.deepEqual(checkPayment(1e7, 5e5, 1e6, 0), { limit: 1e6, pct: 15, over: 5e5, upTo: 10 });
  assert.equal(checkPayment(1e7, 0, 3e6, 1).over, 0);
  // Worked example on Landeed: ₹40,000 for 60 months with a ₹2 lakh deposit is ₹6,000 + ₹250 + ₹1,000.
  assert.deepEqual(leaseCost(40000, 60, 200000), { duty: 6250, registration: 1000, total: 7250 });
  const r = rentReturn({ price: 1e7, rent: 30000, empty: 1, costs: 60000, loanRate: 8.5 });
  assert.equal(r.gross.toFixed(2), '3.60'); assert.equal(r.net.toFixed(2), '2.70'); assert.equal(r.gap.toFixed(2), '-5.80');
});

test('rent falls due by the month and never past the end of the agreement', () => {
  const t = { start: '2026-09-10', end: '2027-08-09', rent: 20000, dueDay: 5 };
  assert.equal(rentDue(t, 0, '2026-09-09').due, 0);
  assert.equal(rentDue(t, 0, '2026-09-12').due, 20000);
  assert.equal(rentDue(t, 0, '2026-10-04').due, 20000);
  assert.equal(rentDue(t, 0, '2026-10-05').due, 40000);
  assert.deepEqual(rentDue(t, 60000, T), { due: 80000, unpaid: 20000, monthsBehind: 1 });
  assert.equal(rentDue(t, 0, '2030-01-01').due, 240000 - 20000 * 1);
  assert.equal(rentDue({ ...t, dueDay: 31 }, 0, '2026-09-30').due, 20000);
});

const boss: Caller = { userId: 'a', orgId: 'root', label: 'admin@x.com', admin: true }, own: Caller = { userId: 'g', orgId: 'org-g', label: 'g@x.com', admin: false }, staff: Caller = { userId: 's', orgId: 'org-s', label: 'Staff@x.com', admin: false }, other: Caller = { userId: 'z', orgId: 'org-z', label: 'z@x.com', admin: false };
async function agency() {
  const s = new MemoryStore();
  await act(s, 'root', own, { action: 'agency', name: 'Ravi Homes', city: 'Pune', team: 6, phone: '9800000002' });
  const id = (await loadEstates(s, 'root')).agencies[0].id;
  await act(s, 'root', boss, { action: 'agency_review', id, status: 'approved', plan: 'solo', until: '2027-01-31' }, undefined, T);
  return { s, desk: await resolveDesk(s, 'root', own, q('desk=agency'), T) };
}

test('imported leads need a stated basis, skip repeats, and never bring back someone who withdrew', async () => {
  const { s, desk } = await agency(), rows = [{ name: 'Asha', phone: '9800000001', want: '2 BHK in Baner', source: '99acres' }, { name: 'Again', phone: '+91 98000 00001', want: '2 BHK in Baner', source: 'x' }, { name: 'Bad', phone: 'abc', want: 'plot in Nagpur' }];
  await assert.rejects(act(s, 'root', own, { action: 'import', rows }, desk, T), /asked/);
  assert.deepEqual(await act(s, 'root', own, { action: 'import', rows, asked: true }, desk, T), { ok: true, added: 1, skipped: 2 });
  const n = (await loadEstates(s, 'org-g')).needs[0];
  assert.equal(n.source, 'import-99acres'); assert.doesNotMatch(n.consentText, /I agree/);
  await withdrawNeed(s, 'org-g', n.id);
  assert.deepEqual(await act(s, 'root', own, { action: 'import', rows, asked: true }, desk, T), { ok: true, added: 0, skipped: 3 });
  await assert.rejects(act(s, 'root', own, { action: 'import', rows: Array(16).fill(rows[0]), asked: true }, desk, T), /15/);
  await assert.rejects(act(s, 'root', other, { action: 'import', rows, asked: true }, undefined, T), /Admins only/);
});

test('logging a contact clears the reply job, plans the next one and is wiped on withdrawal', async () => {
  const s = new MemoryStore(), n = await addNeed(s, 'root', { role: 'buyer', want: '2 BHK in Baner', name: 'Asha', phone: '9800000001', consent: true });
  await assert.rejects(act(s, 'root', boss, { action: 'contact', needId: 'nope', kind: 'message' }, undefined, T), /not found/);
  await act(s, 'root', boss, { action: 'contact', needId: n.id, kind: 'call', note: 'Prefers a high floor', next: '2026-12-26' }, undefined, T);
  let e = await loadEstates(s, 'root');
  assert.equal(replyStats(e.needs, e.contacts).withinHour, 100);
  const jobs = (day: string) => deskWork(e, [], Date.parse(`${day}T06:00:00Z`)).filter((j) => j.agent === 'estate-concierge');
  assert.equal(jobs('2026-12-25').length, 0); assert.match(jobs('2026-12-26')[0].text, /Follow up with Asha/);
  await withdrawNeed(s, 'root', n.id); e = await loadEstates(s, 'root');
  assert.doesNotMatch(JSON.stringify(e), /high floor|9800000001/);
  await assert.rejects(act(s, 'root', boss, { action: 'contact', needId: n.id, kind: 'call' }, undefined, T), /withdrew/);
});

test('rentals: rent, renewal, police intimation and repairs reach the queue', async () => {
  const { s, desk } = await agency(), base = { action: 'tenancy', place: 'Kothrud, Pune', tenant: 'Meera', phone: '9800000003', owner: 'Mr Joshi', rent: 30000, deposit: 100000, dueDay: 5, start: '2026-02-01', end: '2027-01-31', agreementNo: 'PUN-9' };
  await assert.rejects(act(s, 'root', own, { ...base, end: '2026-01-01' }, desk, T), /end date/);
  await assert.rejects(act(s, 'root', own, { ...base, end: '2032-01-01' }, desk, T), /60 months/);
  await act(s, 'root', own, base, desk, T);
  const t = (await loadEstates(s, 'org-g')).tenancies[0];
  await act(s, 'root', own, { action: 'rent', tenancyId: t.id, amount: 300000, ref: 'UPI 1' }, desk, T);
  await act(s, 'root', own, { action: 'repair', tenancyId: t.id, what: 'Water leak', urgent: true }, desk, T);
  let e = await loadEstates(s, 'org-g');
  const text = deskWork(e, [], Date.parse(`${T}T06:00:00Z`)).filter((j) => j.agent === 'estate-rentals').map((j) => j.text).join('\n');
  assert.match(text, /₹30,000 unpaid/); assert.match(text, /ends on 2027-01-31/); assert.match(text, /police/); assert.match(text, /Water leak/);
  await act(s, 'root', own, { action: 'repair', id: e.repairs[0].id, done: true, cost: 1500 }, desk, T);
  await act(s, 'root', own, { ...base, id: t.id, policeDone: true, ended: true }, desk, T);
  e = await loadEstates(s, 'org-g');
  assert.equal(e.tenancies.length, 1); assert.equal(e.repairs[0].cost, 1500); assert.equal(e.repairs[0].what, 'Water leak');
  await act(s, 'root', own, { action: 'rent', tenancyId: t.id, amount: 30000 }, desk, T);
  assert.equal(deskWork(await loadEstates(s, 'org-g'), [], Date.parse(`${T}T06:00:00Z`)).filter((j) => j.agent === 'estate-rentals').length, 0);
});

test('staff open only the desk they were added to, cannot change it, and lose it when removed', async () => {
  const { s, desk } = await agency();
  await assert.rejects(resolveDesk(s, 'root', staff, q('desk=agency'), T), /not open/);
  await assert.rejects(act(s, 'root', own, { action: 'staff', emails: ['a@x.com', 'b@x.com', 'c@x.com'] }, desk, T), /plan allows/);
  await act(s, 'root', own, { action: 'staff', emails: ['staff@x.com'] }, desk, T);
  const sd = await resolveDesk(s, 'root', staff, q('desk=agency'), T);
  assert.deepEqual([sd.home, sd.admin, sd.owner], ['org-g', true, false]);
  await act(s, 'root', staff, { action: 'tenancy', place: 'Baner, Pune', tenant: 'Ravi', phone: '9800000004', rent: 20000, deposit: 0, dueDay: 1, start: T, end: '2027-10-23' }, sd, T);
  await assert.rejects(act(s, 'root', staff, { action: 'staff', emails: ['z@x.com'] }, sd, T), /owner/);
  await assert.rejects(act(s, 'root', staff, { action: 'settings' }, sd, T), /owner/);
  const seen = await view(s, 'root', staff, sd, T);
  assert.equal(seen.me!.agency!.name, 'Ravi Homes'); assert.deepEqual(seen.me!.agency!.staff, []); assert.equal((await view(s, 'root', own, desk, T)).me!.agency!.staff[0], 'staff@x.com');
  assert.doesNotMatch(JSON.stringify(await view(s, 'root', other, undefined, T)), /staff@x|Baner/);
  await act(s, 'root', own, { action: 'staff', emails: [] }, desk, T);
  await assert.rejects(resolveDesk(s, 'root', staff, q('desk=agency'), T), /not open/);
});

test('companies are read from lines or a sheet, and the shipped list has no repeats or unsourced names', () => {
  const r = readCompanies('ABC Homes Pvt. Ltd., developer, Pune, abchomes.in\nabc homes\nXYZ Realty Fund, Mumbai, 9800000021\n12');
  assert.deepEqual(r.rows.map((x) => [x.name, x.kind, x.city, x.web, x.phone]), [['ABC Homes Pvt. Ltd.', 'developer', 'Pune', 'abchomes.in', ''], ['XYZ Realty Fund', 'investor', 'Mumbai', '', '9800000021']]);
  assert.equal(r.skipped, 2);
  assert.deepEqual(readCompanies('Company,Type,City\n"Shah, Mehta Builders",Builder,Nashik').rows.map((x) => [x.name, x.kind, x.city]), [['Shah, Mehta Builders', 'builder', 'Nashik']]);
  const list = JSON.parse(fs.readFileSync('content/estates/companies.json', 'utf8')) as { n: string; k: string; note: string; url: string }[], reg = new Set(P.map((p) => companyKey(p.d)));
  assert.equal(new Set(list.map((c) => companyKey(c.n))).size, list.length);
  for (const c of list) { assert.match(c.url, /^https:\/\//); assert.ok(c.note && ['developer', 'investor'].includes(c.k), c.n); assert.ok(!reg.has(companyKey(c.n)), `${c.n} is already on the register list`); }
});

test('a desk adds companies with their source, once each, and moves them through the pipeline', async () => {
  const { s, desk } = await agency(), rows = [{ name: 'ABC Homes', kind: 'developer', city: 'Pune', web: 'abchomes.in' }, { name: 'ABC Homes Pvt Ltd', kind: 'developer' }, { name: 'XYZ Fund', kind: 'investor', web: 'javascript:alert(1)' }];
  await assert.rejects(act(s, 'root', own, { action: 'companies', rows, companies: true }, desk, T), /where/);
  await assert.rejects(act(s, 'root', own, { action: 'companies', rows, source: 'My contacts' }, desk, T), /private people/);
  assert.deepEqual(await act(s, 'root', own, { action: 'companies', rows, source: 'My contacts', companies: true }, desk, T), { ok: true, added: 2, skipped: 1 });
  const e = await loadEstates(s, 'org-g');
  assert.deepEqual(e.companies.map((c) => c.web), ['https://abchomes.in', '']);
  await act(s, 'root', own, { action: 'supplier', id: e.companies[0].id, stage: 'contacted' }, desk, T);
  assert.equal((await loadEstates(s, 'org-g')).suppliers[0].id, e.companies[0].id);
  assert.equal((await loadEstates(s, 'root')).companies.length, 0);
  await assert.rejects(act(s, 'root', other, { action: 'companies', rows, source: 'x list', companies: true }, undefined, T), /Admins only/);
});

test('front-page features follow one rule, and each picture exists', () => {
  const f = JSON.parse(fs.readFileSync('content/estates/featured.json', 'utf8')) as { r: string; area: string; art: string }[], ps = f.map((x) => P.find((p) => p.r === x.r)!);
  const pune = P.filter((p) => p.D === 'Pune' && p.y === 'R' && p.p).map((p) => p.p!).sort((a, b) => a - b), top = pune[Math.floor(pune.length * 0.9)];
  assert.equal(f.length, 4); assert.equal(new Set(f.map((x) => x.area)).size, 4); assert.equal(new Set(ps.map((p) => p.i)).size, 4);
  for (const p of ps) assert.ok(p.D === 'Pune' && p.y === 'R' && p.u >= 100 && p.s >= 5 && p.s < 100 && !p.m && !p.x && !p.z && p.p! >= top, p.n);
  for (const x of f) for (const k of ['building', 'community', 'facilities']) assert.ok(fs.statSync(`content/estates/art/${x.art}-${k}.jpg`).size > 10_000, `${x.art} ${k}`);
  assert.match(fs.readFileSync('src/entries/estates.js', 'utf8'), /AI picture, not the actual project/);
});

test('Karnataka: register facts only, companies only, and no person named', async () => {
  const site = JSON.parse(fs.readFileSync('content/estates/site.json', 'utf8')), m = site.more[0];
  const ka = JSON.parse(fs.readFileSync(`content/estates/more/${m.file}.json`, 'utf8')) as (Project & { z: number })[], b = JSON.parse(fs.readFileSync(`content/estates/more/${m.file}-builders.json`, 'utf8')) as { i: string; n: string; c: number; a: number }[];
  assert.ok(ka.length > 2000 && b.length > 3000); assert.equal(new Set(ka.map((p) => p.r)).size, ka.length); assert.equal(new Set(b.map((x) => x.i)).size, b.length);
  const mh = new Set(P.map((p) => p.r));
  for (const p of ka) { assert.match(p.r, /^(?:TOR\/)?PRM\/KA\/RERA\//); assert.ok(!mh.has(p.r) && p.S === 'KA' && p.e! >= '2026-12-25' && /^\d{4}-\d\d-\d\d$/.test(p.e!), p.r); assert.ok(p.s === undefined && p.m === undefined && p.p === undefined, 'unknown sales are never written as zero'); if (p.z) assert.equal(p.d, 'Individual promoter'); }
  assert.doesNotMatch(JSON.stringify([ka, b]), /\w@\w+\.\w|\b[6-9]\d{9}\b|proprietor of/i);
  for (const k of ['source', 'licenceUrl', 'credit']) assert.ok(m[k], k);
  const c = checkProject(ka[0], ka, '2026-12-25'); assert.equal(c.verdict, 'Ask before you visit'); assert.doesNotMatch(c.good.join(), /missed|moved/);
});

test('a builder may claim a Karnataka project, but no deal opens there', async () => {
  const s = new MemoryStore(), who = { userId: 'u', label: 'b@example.com' }, reraId = 'PRM/KA/RERA/1251/309/PR/131126/009097';
  await addClaim(s, 'h', who, { reraId, company: 'Example Homes Limited', role: 'Sales head', phone: '9800000001' });
  await assert.rejects(addClaim(s, 'h', who, { reraId: 'PRM/XX/1', company: 'Example Homes Limited', role: 'Sales head', phone: '9800000001' }), /RERA project number/);
  const n = await addNeed(s, 'h', { role: 'buyer', want: '2 BHK in Yelahanka', name: 'Asha', phone: '9800000001', consent: true });
  await assert.rejects(saveDeal(s, 'h', { needId: n.id, kind: 'project', refId: reraId }, 'a', '2026-12-25'), /MahaRERA/);
});

test('cities: tiers are complete, names are unique and every listed builder is a company with a source', () => {
  const c = JSON.parse(fs.readFileSync('content/estates/cities.json', 'utf8')) as { n: string; st: string; t: number; a?: string[]; b?: string }[], b = JSON.parse(fs.readFileSync('content/estates/city-builders.json', 'utf8')) as Record<string, { url: string; src: string; n: string[] }>;
  const words = c.flatMap((x) => [x.n.toLowerCase(), ...(x.a ?? [])]);
  assert.equal(new Set(words).size, words.length); assert.equal(c.filter((x) => x.t === 1).length, 8); assert.ok(c.filter((x) => x.t === 2).length >= 85 && c.filter((x) => x.t === 3).length >= 60 && c.filter((x) => x.t === 4).length >= 45);
  for (const x of c) if (x.b) assert.ok(b[x.b], x.n);
  for (const [k, v] of Object.entries(b)) { assert.ok(c.some((x) => x.n === k || x.b === k), k); assert.match(v.url, /^https:\/\//); assert.ok(v.src && v.n.length); assert.equal(new Set(v.n.map(companyKey)).size, v.n.length, k); assert.doesNotMatch(v.n.join('|'), /\d{6}|@|individual/i); }
});
