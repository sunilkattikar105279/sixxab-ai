import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GATES } from '../core/health.js';
import { act, desksFor, firstReply, view, withdraw, type Who } from '../core/health-desk.js';
import { HealthRestStore, type HealthStore, type Row } from '../core/health-store.js';
import { checkAd } from '../core/health.js';
import { healthStore, sharedDatabase } from '../server/routes/care.js';
import { freshStore } from './health-stores.js';

const boss: Who = { email: 'boss@x.com', admin: true }, nurse: Who = { email: 'nurse@x.com', admin: false }, seller: Who = { email: 'seller@x.com', admin: false }, rival: Who = { email: 'rival@x.com', admin: false }, stranger: Who = { email: 'z@x.com', admin: false };
type V = { desk: Row; requests: Row[]; rfqs: (Row & { quotes: Row[] })[]; posts: Row[]; admin: Record<string, Row[]> | null };
const see = async (s: HealthStore, w: Who, desk?: string) => (await view(s, w, desk)) as unknown as V;
async function setUp(sample = true) {
  const s = freshStore();
  if (!sample) { for (const [k] of GATES) await act(s, boss, { action: 'check', country: 'in', check: k, on: true }); await act(s, boss, { action: 'open', country: 'in', on: true }); }
  const add = (kind: string, name: string, emails: string) => act(s, boss, { action: 'desk_add', kind, name, city: 'Sangli', country: 'in', emails, sample });
  await add('hospital', 'Test clinic', 'Nurse@x.com'); await add('supplier', 'Supplier One', 'seller@x.com'); await add('supplier', 'Supplier Two', 'rival@x.com');
  const desk = async (w: Who) => (await desksFor(s, w))[0].id;
  return { s, clinic: await desk(nurse), one: await desk(seller), two: await desk(rival) };
}

test('while a country is closed nothing real can be stored: typed names are replaced and real desks are refused', async () => {
  const { s, clinic } = await setUp();
  await act(s, nurse, { action: 'sample_request', desk: clinic, need: 'Eye', lang: 'Marathi', name: 'Real Name', phone: '+91 98000 00001' });
  const r = (await see(s, nurse)).requests[0], { contact } = (await act(s, nurse, { action: 'contact', desk: clinic, id: r.id })) as { contact: Row };
  assert.match(String(contact.name), /^Sample person/); assert.equal(contact.phone, '555 0100');
  await assert.rejects(act(s, boss, { action: 'desk_add', kind: 'hospital', name: 'Real', city: 'Pune', country: 'in', emails: 'a@x.com', sample: false }), /not open yet/);
  await assert.rejects(act(s, boss, { action: 'samples' }), /already/);
});

test('a country opens only with all six checks, and only a SIXXAB admin can do it', { skip: process.env.HEALTH_TEST_DB ? false : 'this rule lives in Postgres' }, async () => {
  const { s } = await setUp();
  await assert.rejects(act(s, boss, { action: 'open', country: 'in', on: true }), /six launch checks/);
});

test('people reach only their own desk, and admins only sample desks', async () => {
  const { s, clinic, one } = await setUp();
  for (const w of [seller, stranger]) await assert.rejects(act(s, w, { action: 'sample_request', desk: clinic, need: 'Eye', lang: 'Hindi' }), /not open to you/);
  for (const a of ['samples', 'desk_add', 'check', 'open', 'invoice', 'desk_close']) await assert.rejects(act(s, nurse, { action: a }), /admins only/);
  assert.equal((await see(s, stranger)).desk, null); assert.equal((await see(s, nurse)).admin, null);
  assert.equal((await see(s, stranger, clinic)).desk, null, 'asking for a desk by id does not open it');
  await act(s, nurse, { action: 'sample_request', desk: clinic, need: 'Eye', lang: 'Hindi' });
  const r = (await see(s, nurse)).requests[0];
  await assert.rejects(act(s, seller, { action: 'contact', desk: one, id: r.id }), /not open to you/);
  const real = await setUp(false);
  assert.deepEqual(await desksFor(real.s, boss), []);
  await assert.rejects(act(real.s, boss, { action: 'draft', desk: real.clinic, id: r.id }), /not open to you/);
  await act(real.s, boss, { action: 'member_add', id: real.clinic, email: boss.email });
  assert.deepEqual(await desksFor(real.s, boss), [], 'an admin cannot add themselves to a real desk');
  await assert.rejects(act(real.s, nurse, { action: 'sample_request', desk: real.clinic, need: 'Eye', lang: 'Hindi' }), /Only a sample desk/);
  for (const a of ['constructor', 'toString', '', undefined]) await assert.rejects(act(s, boss, { action: a }), /Unknown action/);
});

test('the list never shows a name or phone, every look is logged, and the log holds neither', async () => {
  const { s, clinic } = await setUp();
  await act(s, nurse, { action: 'sample_request', desk: clinic, need: 'Eye', lang: 'Hindi' });
  const v = await see(s, nurse);
  assert.doesNotMatch(JSON.stringify(v), /555 0100|contact_id|Sample person/);
  await act(s, nurse, { action: 'contact', desk: clinic, id: v.requests[0].id });
  const log = (await see(s, boss)).admin!.log;
  assert.ok(log.some((l) => l.action === 'contact_viewed' && l.actor === 'nurse@x.com'));
  assert.doesNotMatch(JSON.stringify(log), /555 0100|Sample person/);
});

test('a reply counts only after a person approves the exact words, and erasing takes everything', async () => {
  const { s, clinic } = await setUp();
  await act(s, nurse, { action: 'sample_request', desk: clinic, need: 'Eye', lang: 'Marathi' });
  const id = (await see(s, nurse)).requests[0].id;
  await assert.rejects(act(s, nurse, { action: 'booked', desk: clinic, id }), /Reload/);
  await act(s, nurse, { action: 'draft', desk: clinic, id });
  const draft = String((await see(s, nurse)).requests[0].draft);
  assert.match(draft, /112 किंवा 108/); assert.doesNotMatch(draft, /emergency|Call/i);
  await assert.rejects(act(s, nurse, { action: 'draft', desk: clinic, id, text: 'Typed by hand, call 112' }), /standard reply/);
  await assert.rejects(act(s, nurse, { action: 'approve_reply', desk: clinic, id, text: 'Come on Monday' }), /emergency number/);
  await assert.rejects(act(s, nurse, { action: 'approve_reply', desk: clinic, id, text: 'Other words, call 112' }), /exactly the reply/);
  await act(s, nurse, { action: 'approve_reply', desk: clinic, id, text: draft });
  await assert.rejects(act(s, nurse, { action: 'draft', desk: clinic, id }), /Reload/);
  await act(s, nurse, { action: 'booked', desk: clinic, id });
  await act(s, nurse, { action: 'erase', desk: clinic, id });
  const r = (await see(s, nurse)).requests[0];
  assert.deepEqual([r.stage, r.draft, r.need, r.lang], ['withdrawn', null, 'Erased', '']);
  await assert.rejects(act(s, nurse, { action: 'contact', desk: clinic, id }), /withdrew/);
  for (const lang of ['English', 'Hindi', 'Marathi']) assert.match(firstReply(lang, 'Sangli', 'in'), /112.*108/);
});

test('suppliers see one price each, the winner learns the buyer, and the fee is 7% of the price', async () => {
  const { s, clinic, one, two } = await setUp();
  await act(s, nurse, { action: 'rfq', desk: clinic, cat: 0, what: 'Two monitors', pct: 0 });
  const id = (await see(s, seller)).rfqs[0].id;
  await act(s, seller, { action: 'quote', desk: one, id, price: '1000.50', tax: 5, warranty: 2, days: 7 });
  await act(s, rival, { action: 'quote', desk: two, id, price: 900, tax: 5, warranty: 1, days: 9 });
  await assert.rejects(act(s, seller, { action: 'quote', desk: one, id, price: 5, tax: 5, warranty: 2, days: 7 }), /already sent/);
  await assert.rejects(act(s, seller, { action: 'quote', desk: one, id, price: 'NaN', tax: 5, warranty: 2, days: 7 }), /Price/);
  let v = await see(s, seller);
  assert.equal(v.rfqs[0].quotes.length, 1); assert.equal(v.rfqs[0].buyer, 'A hospital'); assert.doesNotMatch(JSON.stringify(v), /Test clinic|Supplier Two|"price":900\b/);
  const win = (await see(s, nurse)).rfqs[0].quotes.find((q) => q.supplier === 'Supplier One')!;
  assert.equal((await see(s, nurse)).rfqs[0].pct, 7);
  await act(s, nurse, { action: 'order', desk: clinic, id, quote: win.id });
  await assert.rejects(act(s, nurse, { action: 'order', desk: clinic, id, quote: win.id }), /Reload/);
  v = await see(s, seller); assert.deepEqual([v.rfqs[0].buyer, v.rfqs[0].fee, v.rfqs[0].lost], ['Test clinic', 70.04, false]);
  v = await see(s, rival); assert.deepEqual([v.rfqs[0].buyer, v.rfqs[0].fee, v.rfqs[0].win, v.rfqs[0].lost], ['A hospital', null, null, true]);
  await act(s, boss, { action: 'invoice', id });
  assert.equal((await see(s, nurse)).rfqs[0].stage, 'invoiced');
});

test('a post with a barred claim cannot be approved', async () => {
  const { s, clinic } = await setUp();
  await act(s, nurse, { action: 'post', desk: clinic, title: 'Best clinic', text: 'Open 9 am to 5 pm' });
  await act(s, nurse, { action: 'post', desk: clinic, title: 'Good', text: 'Open 9 am to 7 pm' });
  const p = (await see(s, nurse)).posts, bad = p.find((x) => x.title === 'Best clinic')!, good = p.find((x) => x.title === 'Good')!;
  await assert.rejects(act(s, nurse, { action: 'decide_post', desk: clinic, id: bad.id, approve: true }), /Fix the problems/);
  await act(s, nurse, { action: 'decide_post', desk: clinic, id: bad.id, approve: false });
  await act(s, nurse, { action: 'decide_post', desk: clinic, id: good.id, approve: true });
  assert.equal((await see(s, nurse)).posts.find((x) => x.title === 'Good')!.status, 'approved');
  assert.ok(checkAd('100% cure', { c: 'in' }).length);
});

test('a person can erase themselves with their own code, however it is typed, and a wrong code says so', async () => {
  const { s, clinic } = await setUp();
  const { code } = (await act(s, nurse, { action: 'sample_request', desk: clinic, need: 'Cancer', lang: 'Hindi' })) as { code: string };
  await assert.rejects(withdraw(s, { code: crypto.randomUUID() }), /found nothing/);
  await assert.rejects(withdraw(s, {}), /Not found/);
  await withdraw(s, { code: ` ${code.toUpperCase()} ` });
  assert.doesNotMatch(JSON.stringify((await see(s, nurse)).requests), /Cancer|Hindi/);
  await assert.rejects(withdraw(s, { code }), /found nothing/);
});

test('someone removed from a desk loses it at once, and closing a desk erases its people', async () => {
  const { s, clinic } = await setUp();
  await act(s, nurse, { action: 'sample_request', desk: clinic, need: 'Eye', lang: 'Hindi' });
  await act(s, boss, { action: 'member_remove', id: clinic, email: 'nurse@x.com' });
  assert.equal((await see(s, nurse)).desk, null);
  await assert.rejects(act(s, boss, { action: 'member_remove', id: clinic, email: 'nurse@x.com' }), /Reload/);
  await act(s, boss, { action: 'member_add', id: clinic, email: 'Nurse@x.com' });
  assert.equal((await see(s, nurse)).requests.length, 1);
  await act(s, boss, { action: 'desk_close', id: clinic });
  assert.equal((await see(s, nurse)).desk, null);
  assert.ok((await s.list('contacts', {})).every((c) => c.name === null && c.phone === null));
});

test('the main database is for samples only, a half-set one is refused, and database errors never repeat a person’s details', async () => {
  const main = { SUPABASE_URL: 'https://a.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' }, apart = { ...main, HEALTH_SUPABASE_URL: 'https://b.supabase.co', HEALTH_SUPABASE_SERVICE_ROLE_KEY: 'h' };
  assert.throws(() => healthStore({}), /not set up/);
  assert.ok(healthStore(main)); assert.ok(healthStore(apart));
  assert.throws(() => healthStore({ ...main, HEALTH_SUPABASE_URL: 'https://b.supabase.co' }), /Set both/);
  assert.throws(() => healthStore({ ...main, HEALTH_SUPABASE_SERVICE_ROLE_KEY: 'h' }), /Set both/);
  assert.deepEqual([main, { ...main, HEALTH_SUPABASE_URL: 'a.supabase.co/' }, apart].map(sharedDatabase), [true, true, false]);
  const failing = (code: string) => new HealthRestStore('http://x', 'k', async () => new Response(JSON.stringify({ code, message: 'Failing row contains (Asha, 98000)' }), { status: 400 }));
  for (const code of ['23514', '23505', 'XX000']) await assert.rejects(failing(code).list('contacts', {}), (e: Error) => !/Asha/.test(e.message));
  await assert.rejects(failing('x').change('contacts', {}, {}), /needs a filter/);
  await assert.rejects(failing('x').list('contacts', { 'id=eq.1&x': 'y' }), /Bad column/);
  assert.match(fs.readFileSync('vercel.json', 'utf8'), /\|care[|)]/);
});
