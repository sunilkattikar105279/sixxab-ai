import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GROUPS, MAX_OPEN, act, desksFor, view, type Who } from '../core/bazaar-desk.js';
import { BazaarRestStore, type BazaarStore, type Row } from '../core/bazaar-store.js';
import { GET, POST, bazaarStore } from '../server/routes/bazaar.js';
import { freshStore, openRegion } from './bazaar-stores.js';

const person = (n: string): Who => ({ email: `${n}@x.com`, admin: false });
const boss: Who = { email: 'boss@x.com', admin: true }, shop = person('shop'), other = person('other'), seller = person('seller'), rival = person('rival'), cloth = person('cloth'), stranger = person('stranger');
type Need = Row & { quotes: Row[] };
const see = async (s: BazaarStore, w: Who, desk?: string) => (await view(s, w, desk)) as unknown as { desk: Row | null; needs: Need[]; admin: Record<string, Row[]> | null };
const inDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

async function setUp(sample = true) {
  const s = freshStore();
  if (!sample) await openRegion(s);
  const add = (kind: string, name: string, who: Who, grp = 0) => act(s, boss, { action: 'desk_add', kind, name, city: 'Sangli', state: 'Maharashtra', grp, emails: who.email.toUpperCase(), sample });
  await add('shop', 'Test Kirana', shop); await add('shop', 'Second Shop', other); await add('wholesaler', 'Seller One', seller); await add('wholesaler', 'Seller Two', rival); await add('brand', 'Cloth Mill', cloth, 1);
  const d = async (w: Who) => (await desksFor(s, w))[0].id;
  const D = { shop: await d(shop), other: await d(other), seller: await d(seller), rival: await d(rival), cloth: await d(cloth) };
  const post = async (over: Row = {}) => { await act(s, shop, { action: 'need', desk: D.shop, want: 'Toor dal', qty: 500, unit: 'kg', by_date: inDays(6), ...over }); return String((await see(s, shop)).needs.find((n) => n.stage === 'open' && n.want === (over.want ?? 'Toor dal'))!.id); };
  const quote = (w: Who, desk: string, id: string, over: Row = {}) => act(s, w, { action: 'quote', desk, id, price: 118, gst: 5, freight: 0, days: 0, waste: 1, deliver_on: inDays(3), ...over });
  const quoteId = async (id: string, name: string) => (await see(s, shop)).needs.find((n) => n.id === id)!.quotes.find((q) => q.name === name)!.id;
  return { s, D, post, quote, quoteId };
}

test('while Bazaar is closed only sample desks can be added, and only by a SIXXAB admin', async () => {
  const { s } = await setUp();
  await assert.rejects(act(s, boss, { action: 'desk_add', kind: 'shop', name: 'Real', city: 'Pune', state: 'Maharashtra', grp: 0, emails: 'a@x.com', sample: false }), /not open yet/);
  for (const a of ['samples', 'desk_add', 'papers', 'desk_close', 'member_add', 'member_remove']) await assert.rejects(act(s, shop, { action: a }), /admins only/);
  for (const a of ['constructor', 'toString', '', undefined]) await assert.rejects(act(s, boss, { action: a }), /Unknown action/);
  assert.equal((await see(s, shop)).admin, null);
});

test('people reach only their own desk, and admins only sample desks', async () => {
  const { s, D, post } = await setUp(), id = await post();
  for (const w of [seller, other, stranger]) await assert.rejects(act(s, w, { action: 'need', desk: D.shop, want: 'Rice', qty: 1, unit: 'kg', by_date: inDays(3) }), /not open to you/);
  await assert.rejects(act(s, shop, { action: 'quote', desk: D.seller, id }), /not open to you/);
  await assert.rejects(act(s, seller, { action: 'need', desk: D.seller, want: 'Rice', qty: 1, unit: 'kg', by_date: inDays(3) }), /not open to you/, 'a seller desk cannot post a request');
  await assert.rejects(act(s, other, { action: 'cancel', desk: D.other, id }), /Reload/, 'another shop cannot cancel it');
  assert.equal((await see(s, stranger, D.shop)).desk, null); assert.equal((await see(s, other, D.shop)).desk!.id, D.other);
  assert.equal((await see(s, other)).needs.length, 0, 'another shop never sees it');
  const real = await setUp(false);
  assert.deepEqual(await desksFor(real.s, boss), []);
  await act(real.s, boss, { action: 'member_add', id: real.D.shop, email: boss.email });
  assert.deepEqual(await desksFor(real.s, boss), [], 'an admin cannot add themselves to a real desk');
});

test('a seller sees requests in their own trade and never a rival, a rival price, a buyer name or how many quoted', async () => {
  const { s, D, post, quote } = await setUp(), id = await post();
  assert.equal((await see(s, cloth)).needs.length, 0);
  await assert.rejects(quote(cloth, D.cloth, id), /no longer open/);
  await quote(seller, D.seller, id); await quote(rival, D.rival, id, { price: 99.5, freight: 777 });
  const v = await see(s, seller);
  assert.equal(v.needs[0].quotes.length, 1); assert.equal(v.needs[0].buyer, 'A shop');
  // \b777\b(?!Z): the rival's freight, but not a clock time that happens to end in .777Z
  assert.doesNotMatch(JSON.stringify(v), /Test Kirana|Seller Two|99\.5|\b777\b(?!Z)|shop@x|rival@x/);
  assert.ok(!('desk_id' in v.needs[0]) && !('win' in v.needs[0]));
  assert.deepEqual((await see(s, shop)).needs[0].quotes.map((q) => [q.name, q.price, q.freight]).sort(), [['Seller One', 118, 0], ['Seller Two', 99.5, 777]]);
});

test('an order needs the shop to choose, the chosen seller to confirm and the shop to receive', async () => {
  const { s, D, post, quote, quoteId } = await setUp(), id = await post();
  await quote(seller, D.seller, id); await quote(rival, D.rival, id);
  await assert.rejects(quote(seller, D.seller, id), /already sent/);
  await assert.rejects(act(s, seller, { action: 'confirm', desk: D.seller, id }), /Reload/, 'not chosen yet');
  const q = await quoteId(id, 'Seller One');
  await act(s, shop, { action: 'choose', desk: D.shop, id, quote: q });
  await assert.rejects(act(s, shop, { action: 'choose', desk: D.shop, id, quote: q }), /Reload/);
  let mine = (await see(s, seller)).needs[0], theirs = (await see(s, rival)).needs[0];
  assert.deepEqual([mine.stage, mine.won, mine.buyer], ['chosen', true, 'Test Kirana']);
  assert.deepEqual([theirs.stage, theirs.won, theirs.buyer], ['waiting', false, 'A shop'], 'nobody else learns a choice was made until it is confirmed');
  await assert.rejects(act(s, rival, { action: 'confirm', desk: D.rival, id }), /Reload/);
  await assert.rejects(act(s, shop, { action: 'received', desk: D.shop, id }), /Reload/);
  await act(s, seller, { action: 'confirm', desk: D.seller, id });
  await assert.rejects(act(s, shop, { action: 'cancel', desk: D.shop, id }), /Reload/, 'a confirmed order is not cancelled with a click');
  await act(s, shop, { action: 'received', desk: D.shop, id });
  mine = (await see(s, seller)).needs[0]; theirs = (await see(s, rival)).needs[0];
  assert.deepEqual([mine.stage, theirs.stage], ['delivered', 'lost'], 'the other seller never learns how it went');
  const log = (await see(s, boss)).admin!.log.map((l) => String(l.action));
  for (const a of ['need_posted', 'quote_sent', 'quote_chosen', 'order_confirmed', 'order_received']) assert.ok(log.includes(a), a);
});

test('a declined order opens again without the seller who declined, and a cancelled request stops', async () => {
  const { s, D, post, quote, quoteId } = await setUp(), id = await post();
  await quote(seller, D.seller, id); await quote(rival, D.rival, id);
  const q = await quoteId(id, 'Seller One');
  await act(s, shop, { action: 'choose', desk: D.shop, id, quote: q });
  await assert.rejects(act(s, rival, { action: 'decline', desk: D.rival, id }), /no order here/);
  const before = (await see(s, rival)).needs[0];
  await act(s, seller, { action: 'decline', desk: D.seller, id });
  assert.deepEqual((await see(s, rival)).needs[0], before, 'the other seller cannot tell that someone declined');
  assert.equal((await see(s, shop)).needs[0].stage, 'open'); assert.equal((await see(s, seller)).needs[0].declined, true);
  await assert.rejects(act(s, shop, { action: 'choose', desk: D.shop, id, quote: q }), /live quotes/);
  await act(s, shop, { action: 'choose', desk: D.shop, id, quote: await quoteId(id, 'Seller Two') });
  await act(s, shop, { action: 'cancel', desk: D.shop, id });
  await assert.rejects(act(s, rival, { action: 'confirm', desk: D.rival, id }), /Reload/);
  assert.equal((await see(s, rival)).needs[0].stage, 'cancelled');
});

test('a quote from another request cannot be chosen', async () => {
  const { s, D, post, quote, quoteId } = await setUp(), a = await post(), b = await post({ want: 'Sunflower oil' });
  await quote(seller, D.seller, a);
  await assert.rejects(act(s, shop, { action: 'choose', desk: D.shop, id: b, quote: await quoteId(a, 'Seller One') }), /live quotes/);
});

test('bad input is refused in plain words', async () => {
  const { s, D, post, quote } = await setUp(), id = await post();
  for (const over of [{ price: 0 }, { price: 'abc' }, { price: Infinity }, { price: -5 }, { gst: 41 }, { waste: 91 }, { days: 999 }, { deliver_on: '2026-02-31' }, { deliver_on: inDays(-9) }, { freight: null }]) await assert.rejects(quote(seller, D.seller, id, over), /use |pick a date/, JSON.stringify(over));
  for (const over of [{ qty: 0 }, { qty: '' }, { want: 'x' }, { want: 'Dal, call 98765 43210' }, { want: 'Dal a@b.com' }, { unit: 'bags' }, { by_date: 'soon' }, { grp: 99 }]) await assert.rejects(post(over), /use |pick a date|Choose a|Leave out/, JSON.stringify(over));
  await assert.rejects(act(s, shop, { action: 'cancel', desk: D.shop, id: "x' or 1=1" }), /Not found/);
  await assert.rejects(act(s, boss, { action: 'desk_add', kind: 'shop', name: 'N1', city: 'Pu', state: 'MH', grp: 0, emails: 'not-an-email' }), /valid emails/);
});

test('a real seller cannot quote until SIXXAB has checked their papers', async () => {
  const { s, D, post, quote } = await setUp(false), id = await post();
  await assert.rejects(quote(seller, D.seller, id), /papers/);
  await act(s, boss, { action: 'papers', id: D.seller, on: true });
  await quote(seller, D.seller, id);
  assert.equal((await see(s, shop)).needs[0].quotes[0].papers, true);
});

test('someone removed loses the desk at once, and closing a desk ends its open business', async () => {
  const { s, D, post, quote, quoteId } = await setUp(), id = await post();
  await act(s, boss, { action: 'member_remove', id: D.other, email: other.email });
  assert.equal((await see(s, other)).desk, null);
  await quote(seller, D.seller, id);
  await act(s, shop, { action: 'choose', desk: D.shop, id, quote: await quoteId(id, 'Seller One') });
  await act(s, boss, { action: 'desk_close', id: D.seller });
  assert.equal((await see(s, seller)).desk, null); assert.equal((await see(s, shop)).needs[0].stage, 'open');
  await act(s, boss, { action: 'desk_close', id: D.shop });
  await assert.rejects(quote(rival, D.rival, id), /no longer open/);
});

test('the log says who was given access, even when one of the emails was already there', async () => {
  const { s, D } = await setUp();
  await act(s, boss, { action: 'member_add', id: D.shop, email: `new@x.com, ${shop.email}` });
  const log = (await see(s, boss)).admin!.log;
  assert.equal(log.filter((l) => l.action === 'member_added' && l.about === 'new@x.com' && l.actor === boss.email).length, 1);
  await act(s, boss, { action: 'member_remove', id: D.shop, email: 'new@x.com' });
  assert.ok((await see(s, boss)).admin!.log.some((l) => l.action === 'member_removed' && l.about === 'new@x.com'));
  await assert.rejects(act(s, boss, { action: 'member_remove', id: D.shop, email: 'new@x.com' }), /not on this desk/);
  await act(s, boss, { action: 'desk_close', id: D.shop });
  await assert.rejects(act(s, boss, { action: 'member_add', id: D.shop, email: 'late@x.com' }), /closed/);
  await assert.rejects(act(s, boss, { action: 'member_add', id: D.other, email: 'a|b@x.com' }), /valid emails/);
});

test('an old order stays in view however many newer requests were cancelled', { skip: process.env.BAZAAR_TEST_DB ? 'slow against psql' : false }, async () => {
  const { s, D, post, quote, quoteId } = await setUp(), id = await post();
  await quote(seller, D.seller, id);
  await act(s, shop, { action: 'choose', desk: D.shop, id, quote: await quoteId(id, 'Seller One') });
  await act(s, seller, { action: 'confirm', desk: D.seller, id });
  for (let i = 0; i < 230; i++) await act(s, shop, { action: 'cancel', desk: D.shop, id: await post({ want: `Item ${i}` }) });
  assert.ok((await see(s, shop)).needs.some((n) => n.id === id && n.stage === 'ordered'));
  assert.ok((await see(s, seller)).needs.some((n) => n.id === id && n.won));
});

test('a quote from a seller who can no longer trade is not offered to the shop', async () => {
  const { s, D, post, quote } = await setUp(false), id = await post();
  await act(s, boss, { action: 'papers', id: D.seller, on: true }); await quote(seller, D.seller, id);
  await act(s, boss, { action: 'papers', id: D.seller, on: false });
  assert.equal((await see(s, shop)).needs[0].quotes.length, 0);
});

test('one shop cannot flood sellers with open requests', { skip: process.env.BAZAAR_TEST_DB ? 'slow against psql' : false }, async () => {
  const { post } = await setUp();
  for (let i = 0; i < MAX_OPEN; i++) await post({ want: `Item ${i}` });
  await assert.rejects(post({ want: 'One more' }), /open at once/);
});

test('the sample desks can be added once and hold a request with two quotes', async () => {
  const s = freshStore();
  await act(s, boss, { action: 'samples' });
  await assert.rejects(act(s, boss, { action: 'samples' }), /already there/);
  const kirana = (await desksFor(s, boss)).find((d) => d.name.includes('kirana'))!;
  assert.equal((await see(s, boss, kirana.id)).needs[0].quotes.length, 2);
});

test('the database client passes on our own refusals, hides everything else and never builds a loose filter', async () => {
  const store = (status: number, body: unknown) => new BazaarRestStore('https://db.test', 'k', (async () => new Response(JSON.stringify(body), { status })) as typeof fetch);
  await assert.rejects(store(400, { code: 'P0001', message: 'Rule words' }).add('needs', {}), /Rule words/);
  await assert.rejects(store(400, { code: '23502', message: 'secret row a@b.c' }).add('needs', {}), (e: Error) => /Bazaar database 400 23502/.test(e.message) && !/secret/.test(e.message));
  await assert.rejects(store(404, { code: 'PGRST205' }).list('desks', {}), /not set up yet/);
  let url = '';
  const spy = new BazaarRestStore('https://db.test', 'k', (async (u: string) => { url = String(u); return new Response('[]'); }) as unknown as typeof fetch);
  await spy.list('members', { email: 'a&desk_id=eq.1@x.com' }); assert.match(url, /email=eq\.a%26desk_id%3Deq\.1%40x\.com/);
  const asked: string[] = [], many = new BazaarRestStore('https://db.test', 'k', (async (u: string) => { asked.push(String(u)); return new Response(JSON.stringify([{ id: asked.length, created_at: `2026-01-0${asked.length}` }])); }) as unknown as typeof fetch);
  const rows = await many.list('needs', { id: Array.from({ length: 250 }, () => crypto.randomUUID()) }, { order: 'created_at.desc' });
  assert.equal(asked.length, 3); assert.ok(asked.every((u) => u.length < 6000)); assert.deepEqual(rows.map((r) => r.id), [3, 2, 1]);
  await assert.rejects(spy.change('needs', {}, { stage: 'cancelled' }), /needs a filter/);
  await assert.rejects(spy.list('needs', { 'id=eq.1&x': '1' }), /Bad column/);
});

test('the endpoint refuses anyone who is not signed in, and says when it is not set up', async () => {
  const keep = { u: process.env.SUPABASE_URL, k: process.env.SUPABASE_ANON_KEY, s: process.env.SUPABASE_SERVICE_ROLE_KEY }, was = globalThis.fetch;
  Object.assign(process.env, { SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' });
  globalThis.fetch = (async () => new Response('{}', { status: 401 })) as typeof fetch;
  try {
    assert.equal((await GET(new Request('https://sixxab.ai/api/bazaar'))).status, 401);
    assert.equal((await POST(new Request('https://sixxab.ai/api/bazaar', { method: 'POST', body: '{"action":"samples"}' }))).status, 401);
  } finally { globalThis.fetch = was; for (const [k, v] of [['SUPABASE_URL', keep.u], ['SUPABASE_ANON_KEY', keep.k], ['SUPABASE_SERVICE_ROLE_KEY', keep.s]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  assert.throws(() => bazaarStore({}), /not set up yet/);
});

test('the trades match the directory, and the route is wired', () => {
  assert.deepEqual(GROUPS, JSON.parse(fs.readFileSync('content/bazaar/meta.json', 'utf8')).groups.map((g: [string, number]) => g[0]));
  assert.match(fs.readFileSync('vercel.json', 'utf8'), /[|(]bazaar[|)]/);
});
