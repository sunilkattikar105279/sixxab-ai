import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GATES, checkAd } from '../core/finserv.js';
import { LANGS, NEEDS, act, daysLeft, desksFor, firstReply, reminder, view, withdraw, type Who } from '../core/finserv-desk.js';
import { FinservRestStore, type FinservStore, type Row } from '../core/finserv-store.js';
import { finservStore, sharedDatabase } from '../server/routes/finserv.js';
import { freshStore } from './finserv-stores.js';

const REAL_DB = !!process.env.FINSERV_TEST_DB;
const boss: Who = { email: 'boss@x.com', admin: true }, asha: Who = { email: 'asha@x.com', admin: false }, ravi: Who = { email: 'ravi@x.com', admin: false }, stranger: Who = { email: 'z@x.com', admin: false };
type V = { desk: Row | null; needs: string[]; policies: string[]; requests: (Row & { papers: Row[] })[]; renewals: (Row & { days: number })[]; settled: Row[]; admin: Record<string, Row[]> | null };
const see = async (s: FinservStore, w: Who, desk?: string) => (await view(s, w, desk)) as unknown as V;

async function setUp(sample = true) {
  const s = freshStore();
  if (!sample) { for (const [k] of GATES) await act(s, boss, { action: 'check', check: k, on: true }); await act(s, boss, { action: 'open', on: true }); }
  await act(s, boss, { action: 'desk_add', name: 'Both', city: 'Sangli', loan_ref: 'L-1', irdai_reg: 'I-1', emails: 'Asha@x.com', sample });
  await act(s, boss, { action: 'desk_add', name: 'Loans only', city: 'Pune', loan_ref: 'L-2', emails: 'ravi@x.com', sample });
  const desk = async (w: Who) => (await desksFor(s, w))[0]!.id;
  return { s, both: await desk(asha), loans: await desk(ravi) };
}
async function withRequest(need = 'Business loan', lang = 'Marathi') {
  const x = await setUp();
  const { code } = (await act(x.s, asha, { action: 'sample_request', desk: x.both, need, lang })) as { code: string };
  return { ...x, code, r: (await see(x.s, asha)).requests[0]! };
}
const reply = async (s: FinservStore, desk: string, id: unknown) => { await act(s, asha, { action: 'draft', desk, id }); const t = (await see(s, asha)).requests.find((r) => r.id === id)!.draft; await act(s, asha, { action: 'approve_reply', desk, id, text: t }); };

test('typed names never reach the database: every person is a sample, and real desks are refused while India is closed', async () => {
  const { s, both } = await setUp();
  await act(s, asha, { action: 'sample_request', desk: both, need: 'Home loan', lang: 'Hindi', name: 'Real Name', phone: '+91 98000 00001' });
  const r = (await see(s, asha)).requests[0]!, { contact } = (await act(s, asha, { action: 'contact', desk: both, id: r.id })) as { contact: Row };
  assert.match(String(contact.name), /^Sample person/); assert.equal(contact.phone, '555 0100');
  await assert.rejects(act(s, boss, { action: 'desk_add', name: 'Real', city: 'Pune', loan_ref: 'L', emails: 'a@x.com', sample: false }), /not open yet/);
});

test('India opens only with all six checks', { skip: REAL_DB ? false : 'this rule lives in Postgres' }, async () => {
  const { s } = await setUp();
  await assert.rejects(act(s, boss, { action: 'open', on: true }), /six launch checks/);
});

test('a desk without an IRDAI registration cannot do insurance work, and one without a lender agreement cannot take loans', async () => {
  const { s, loans } = await setUp(), v = await see(s, ravi);
  assert.ok(v.needs.includes('Home loan')); assert.ok(!v.needs.includes('Health insurance')); assert.deepEqual(v.policies, []);
  await assert.rejects(act(s, ravi, { action: 'sample_request', desk: loans, need: 'Health insurance', lang: 'Hindi' }), /no IRDAI registration/);
  await assert.rejects(act(s, ravi, { action: 'sample_renewal', desk: loans, policy: 'Motor insurance', lang: 'Hindi', days: 5 }), /no IRDAI registration/);
  await act(s, boss, { action: 'desk_add', name: 'Cover only', city: 'Pune', irdai_reg: 'I-3', emails: 'c@x.com' });
  const c: Who = { email: 'c@x.com', admin: false }, d = (await desksFor(s, c))[0]!.id;
  await assert.rejects(act(s, c, { action: 'sample_request', desk: d, need: 'Gold loan', lang: 'Hindi' }), /no lender agreement/);
  await assert.rejects(act(s, boss, { action: 'desk_add', name: 'Neither', city: 'Pune', emails: 'd@x.com' }), /lender agreement/);
});

test('people reach only their own desk, admins only sample desks, and admin steps need an admin', async () => {
  const { s, both, loans, r } = await withRequest();
  for (const w of [ravi, stranger]) await assert.rejects(act(s, w, { action: 'contact', desk: both, id: r.id }), /not open to you/);
  await assert.rejects(act(s, ravi, { action: 'contact', desk: loans, id: r.id }), /Not found/);
  await assert.rejects(act(s, ravi, { action: 'paper', desk: loans, id: r.papers[0]!.id, ready: true }), /Not found/, 'a checklist line on another desk');
  for (const a of ['samples', 'desk_add', 'check', 'open', 'desk_close', 'member_add', 'member_remove']) await assert.rejects(act(s, asha, { action: a }), /admins only/);
  assert.equal((await see(s, stranger, both)).desk, null, 'asking for a desk by id does not open it');
  assert.equal((await see(s, asha)).admin, null);
  for (const a of ['constructor', 'toString', '', undefined]) await assert.rejects(act(s, boss, { action: a }), /Unknown action/);
  const real = await setUp(false);
  await act(real.s, boss, { action: 'member_add', id: real.both, email: boss.email });
  assert.deepEqual(await desksFor(real.s, boss), [], 'an admin cannot add themselves to a real desk');
  await assert.rejects(act(real.s, asha, { action: 'sample_request', desk: real.both, need: 'Home loan', lang: 'Hindi' }), /Only a sample desk/);
});

test('the list never shows a name or phone, every look is logged, and the log holds neither', async () => {
  const { s, both, r } = await withRequest();
  assert.doesNotMatch(JSON.stringify(await see(s, asha)), /555 0100|contact_id|Sample person/);
  await act(s, asha, { action: 'contact', desk: both, id: r.id });
  const log = JSON.stringify((await see(s, boss)).admin!.log);
  assert.match(log, /contact_viewed/); assert.doesNotMatch(log, /555 0100|Sample person/);
});

test('a reply goes out only as the exact words a person approved', async () => {
  const { s, both, r } = await withRequest();
  await assert.rejects(act(s, asha, { action: 'approve_reply', desk: both, id: r.id, text: 'Other words' }), /exactly the reply/);
  await assert.rejects(act(s, asha, { action: 'draft', desk: both, id: r.id, text: 'My own words' }), /standard message/);
  await reply(s, both, r.id);
  const done = (await see(s, asha)).requests[0]!;
  assert.equal(done.stage, 'replied'); assert.equal(done.approved_by, asha.email);
  await assert.rejects(act(s, asha, { action: 'draft', desk: both, id: r.id }), /changed while you were looking/);
});

test('a bank is recorded only after a reply and only when the person agreed to it', async () => {
  const { s, both, r } = await withRequest();
  await assert.rejects(act(s, asha, { action: 'pass', desk: both, id: r.id, to: 'Sample Bank', agreed: true }), /changed while/);
  await reply(s, both, r.id);
  await assert.rejects(act(s, asha, { action: 'pass', desk: both, id: r.id, to: 'Sample Bank' }), /Ask the person first/);
  await act(s, asha, { action: 'pass', desk: both, id: r.id, to: 'Sample Bank', agreed: true });
  const p = (await see(s, asha)).requests[0]!; assert.equal(p.stage, 'passed'); assert.equal(p.passed_to, 'Sample Bank'); assert.equal(p.agreed_by, asha.email);
  await act(s, asha, { action: 'done', desk: both, id: r.id });
  assert.equal((await see(s, asha)).requests[0]!.stage, 'done');
});

test('each request starts with its checklist, and ticking changes one line', async () => {
  const { s, both, r } = await withRequest('Education loan');
  assert.deepEqual(r.papers.map((p) => p.item).sort(), [...NEEDS['Education loan']!.papers].sort());
  await act(s, asha, { action: 'paper', desk: both, id: r.papers[0]!.id, ready: true });
  assert.equal((await see(s, asha)).requests[0]!.papers.filter((p) => p.ready).length, 1);
});

test('renewals count days in India, are reminded only after approval, and leave the list when settled', async () => {
  assert.equal(daysLeft('2027-01-01', '2026-12-25'), 7); assert.equal(daysLeft('2026-12-24', '2026-12-25'), -1);
  const { s, both } = await setUp();
  for (const days of ['', 'x', -1, 400, 1.5]) if (days !== '') await assert.rejects(act(s, asha, { action: 'sample_renewal', desk: both, policy: 'Motor insurance', lang: 'Hindi', days }), /0 to 366/);
  await act(s, asha, { action: 'sample_renewal', desk: both, policy: 'Motor insurance', lang: 'English', days: '5' });
  const n = (await see(s, asha)).renewals[0]!; assert.equal(n.days, 5);
  await assert.rejects(act(s, asha, { action: 'approve_reminder', desk: both, id: n.id, text: 'Pay me' }), /exactly the reminder/);
  await act(s, asha, { action: 'draft_reminder', desk: both, id: n.id });
  await act(s, asha, { action: 'approve_reminder', desk: both, id: n.id, text: (await see(s, asha)).renewals[0]!.draft });
  assert.equal((await see(s, asha)).renewals[0]!.stage, 'reminded');
  await act(s, asha, { action: 'renewal_end', desk: both, id: n.id, renewed: true });
  assert.equal((await see(s, asha)).renewals.length, 0);
});

test('a settled renewal stays findable, so the person on it can still be erased', async () => {
  const { s, both } = await setUp();
  await act(s, asha, { action: 'sample_renewal', desk: both, policy: 'Motor insurance', lang: 'English', days: 5 });
  await act(s, asha, { action: 'renewal_end', desk: both, id: (await see(s, asha)).renewals[0]!.id, renewed: false });
  const old = (await see(s, asha)).settled;
  assert.equal(old.length, 1); assert.equal(old[0]!.stage, 'lapsed'); assert.equal(old[0]!.contact_id, undefined);
  await act(s, asha, { action: 'erase', desk: both, list: 'renewals', id: old[0]!.id });
  assert.equal((await see(s, asha)).settled.length, 0);
  assert.ok((await s.list('contacts', {})).every((c) => c.name === null));
});

test('open work is never pushed off the list by closed work, and checklists load in small batches for open work only', async () => {
  const calls: { table: string; where: Record<string, string | string[]>; limit?: number }[] = [], desk = { id: 'd', sample: true, status: 'approved', loan_ref: 'L', irdai_reg: 'I' };
  const rows = (stage: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${stage}${i}`, stage }));
  const s = { list: async (table: string, where: Record<string, string | string[]>, o: { limit?: number } = {}) => {
    calls.push({ table, where, limit: o.limit });
    if (table === 'desks') return [desk];
    if (table === 'papers') return (where.request_id as string[]).map((r) => ({ id: `p-${r}`, request_id: r, item: 'x', ready: false }));
    if (table !== 'requests') return [];
    return [where.stage].flat().flatMap((st) => rows(String(st), st === 'new' ? 150 : st === 'replied' ? 180 : 3));
  } } as unknown as FinservStore;
  const v = await see(s, boss);
  const asked = calls.filter((c) => c.table === 'requests').map((c) => [c.where.stage].flat());
  assert.ok(asked.every((st) => !(st.includes('replied') && st.includes('done'))), 'open and closed work are separate lists');
  const papers = calls.filter((c) => c.table === 'papers');
  assert.ok(papers.length > 1); assert.ok(papers.every((c) => c.where.request_id!.length <= 100 && c.limit! <= 1000));
  assert.ok(!papers.flatMap((c) => c.where.request_id as string[]).some((x) => /done|withdrawn/.test(x)));
  assert.ok(v.requests.filter((r) => ['new', 'replied', 'passed'].includes(String(r.stage))).every((r) => r.papers.length === 1));
});

test('the standard messages pass the advert checker, never ask for identity numbers and warn against sending them', () => {
  for (const lang of LANGS) {
    for (const need of Object.keys(NEEDS)) { const t = firstReply(lang, need); assert.deepEqual(checkAd(t, { kind: 'know' }), [], t); assert.match(t, /OTP/); }
    const m = reminder(lang, '2027-01-09'); assert.deepEqual(checkAd(m, { kind: 'know' }), [], m); assert.match(m, /09\/01\/2027/);
  }
});

test('erasing removes the person, message, checklist and need, by the desk or by the person’s own code', async () => {
  const { s, both, code, r } = await withRequest();
  await act(s, asha, { action: 'sample_renewal', desk: both, policy: 'Health insurance', lang: 'Hindi', days: 3 });
  await act(s, asha, { action: 'erase', desk: both, list: 'renewals', id: (await see(s, asha)).renewals[0]!.id });
  assert.equal((await see(s, asha)).renewals.length, 0);
  await withdraw(s, { code: ` ${code.toUpperCase()} ` });
  const gone = (await see(s, asha)).requests[0]!;
  assert.equal(gone.stage, 'withdrawn'); assert.equal(gone.need, 'Erased'); assert.equal(gone.draft, null); assert.deepEqual(gone.papers, []);
  await assert.rejects(act(s, asha, { action: 'contact', desk: both, id: r.id }), /withdrew/);
  await assert.rejects(withdraw(s, { code }), /nothing for that code/); await assert.rejects(withdraw(s, { code: 'x' }), /Not found/);
});

test('closing a desk erases its people and ends access; a removed person loses access', async () => {
  const { s, both, loans } = await withRequest();
  await act(s, boss, { action: 'desk_close', id: both });
  assert.deepEqual(await desksFor(s, asha), []);
  assert.ok((await s.list('contacts', {})).every((c) => c.name === null && c.phone === null));
  await act(s, boss, { action: 'member_remove', id: loans, email: 'Ravi@x.com' });
  assert.deepEqual(await desksFor(s, ravi), []);
  await assert.rejects(act(s, boss, { action: 'member_remove', id: loans, email: 'ravi@x.com' }), /changed while/);
});

test('the sample desks load once and give each list something to try', async () => {
  const s = freshStore(); await act(s, boss, { action: 'samples' });
  const both = (await desksFor(s, boss)).find((d) => d.irdai_reg)!, v = await see(s, boss, both.id);
  assert.equal(v.requests.length, 3); assert.equal(v.renewals.length, 2);
  await assert.rejects(act(s, boss, { action: 'samples' }), /already/);
});

test('samples may use the main database, half a setup is refused, and only a separate database counts as ready for real people', () => {
  const main = { SUPABASE_URL: 'https://a.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' }, own = { FINSERV_SUPABASE_URL: 'https://b.supabase.co', FINSERV_SUPABASE_SERVICE_ROLE_KEY: 'k' };
  assert.throws(() => finservStore({}), /not set up/);
  for (const k of Object.keys(own) as (keyof typeof own)[]) assert.throws(() => finservStore({ ...main, [k]: own[k] }), /Set both/);
  assert.ok(finservStore(main)); assert.ok(finservStore({ ...main, ...own }));
  assert.equal(sharedDatabase(main), true); assert.equal(sharedDatabase({ ...main, ...own }), false);
  assert.equal(sharedDatabase({ ...main, ...own, FINSERV_SUPABASE_URL: 'a.supabase.co' }), true, 'the main project written another way');
  assert.match(fs.readFileSync('server/routes/finserv.ts', 'utf8'), /'open' && b\.on === true && who\.admin && sharedDatabase\(\)/);
});

test('a database refusal keeps our own words and hides everything else', async () => {
  const say = (status: number, body: string) => new FinservRestStore('http://x', 'k', async () => new Response(body, { status })).list('desks', {});
  await assert.rejects(say(400, '{"code":"P0001","message":"This desk is not open"}'), /This desk is not open/);
  for (const b of ['{"code":"XX000","message":"row (Real Name, 98000)"}', 'Real Name 98000']) await assert.rejects(say(500, b), (e: Error) => !/Real Name/.test(e.message));
});

test('the desk is reachable at /api/finserv, and its page carries no records', () => {
  assert.match(fs.readFileSync('vercel.json', 'utf8'), /[|(]finserv[|)]/);
  assert.match(fs.readFileSync('server/api/platform.ts', 'utf8'), /ROUTES[^\n]*\bfinserv\b/);
  assert.doesNotMatch(fs.readFileSync('dist/finserv/desk/index.html', 'utf8'), /Sample person|555 0100/);
  assert.match(fs.readFileSync('dist/finserv/desk/index.html', 'utf8'), /button\[hidden\]\{display:none\}/, 'Sign out stays hidden until someone signs in');
});
