// A sign-in link may only sign someone in where they asked for it (src/lib/auth.ts). Runs the real browser code against a
// pretend browser: storage, address bar and Supabase's replies.
import test from 'node:test';
import assert from 'node:assert/strict';

type Bag = Map<string, string>;
const storage = (m: Bag) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
let copies = 0;
/** Opens a fresh page: its own copy of the module, sharing `disk` with other tabs of the same browser. */
async function openPage(disk: Bag, hash = '', blocked = false) {
  const bar = { hash, search: '', pathname: '/app', origin: 'https://sixxab.ai' };
  const no = () => { throw new Error('blocked'); };
  const g = globalThis as Record<string, unknown>, tab: Bag = new Map();
  Object.assign(g, {
    location: bar, history: { replaceState: () => { bar.hash = ''; } }, sessionStorage: storage(tab),
    localStorage: blocked ? { getItem: no, setItem: no, removeItem: no } : storage(disk),
    fetch: async (url: string, init?: RequestInit) => {
      if (url === '/api/config') return Response.json({ supabaseUrl: 'https://db.test', supabaseAnonKey: 'anon' });
      if (url.includes('/otp')) return Response.json({});
      const token = new Headers(init?.headers).get('authorization')?.slice(7) ?? '';
      return token.includes('@') ? Response.json({ id: `id-${token}`, email: token }) : Response.json({}, { status: 401 });
    },
  });
  return { auth: await import(`../src/lib/auth.ts?copy=${copies++}`) as typeof import('../src/lib/auth.js'), bar };
}
const link = (email: string) => `#access_token=${email}&refresh_token=r&expires_in=3600`;

test('a link opens the workspace in the browser that asked for it, once', async () => {
  const disk: Bag = new Map();
  await (await openPage(disk)).auth.sendEmailCode(' Me@X.com ');
  const { auth, bar } = await openPage(disk, link('me@x.com'));
  assert.equal((await auth.sessionFromRedirect())?.user.email, 'me@x.com');
  assert.equal(bar.hash, '', 'the token leaves the address bar');
  assert.equal(auth.linkWasRefused(), false);
  assert.equal(await (await openPage(new Map([...disk].filter(([k]) => k !== 'sixxab.session')), link('me@x.com'))).auth.sessionFromRedirect(), null, 'the request is used up');
});

test('a link nobody asked for in this browser signs no one in, and the sign-in page can say why', async () => {
  const disk: Bag = new Map(), { auth, bar } = await openPage(disk, link('sender@x.com'));
  assert.equal(await auth.sessionFromRedirect(), null);
  assert.equal(await auth.getSession(), null);
  assert.equal(bar.hash, '');
  assert.equal(disk.size, 0);
  assert.equal(auth.linkWasRefused(), true);
  assert.equal(auth.linkWasRefused(), false, 'said once');
});

test('a link for another account is refused while waiting for your own, and yours still works', async () => {
  const disk: Bag = new Map();
  await (await openPage(disk)).auth.sendEmailCode('me@x.com');
  assert.equal(await (await openPage(disk, link('sender@x.com'))).auth.sessionFromRedirect(), null);
  assert.equal((await (await openPage(disk, link('me@x.com'))).auth.sessionFromRedirect())?.user.email, 'me@x.com');
});

test('someone already signed in stays in their own account', async () => {
  const mine = { accessToken: 'me@x.com', refreshToken: 'r', expiresAt: 4e9, user: { id: 'me', email: 'me@x.com' } };
  const { auth } = await openPage(new Map([['sixxab.session', JSON.stringify(mine)]]), link('sender@x.com'));
  assert.equal(await auth.sessionFromRedirect(), null);
  assert.equal((await auth.getSession())?.user.email, 'me@x.com');
  assert.equal(auth.linkWasRefused(), false);
});

test('an old request, a broken one, a bad token and blocked storage all fail closed', async () => {
  const asked = (v: unknown) => new Map([['sixxab.asked', typeof v === 'string' ? v : JSON.stringify(v)]]);
  for (const v of [{ email: 'me@x.com', at: Date.now() - 25 * 36e5 }, { email: 'me@x.com', at: Date.now() + 36e5 }, '{', 'null', { at: Date.now() }]) {
    assert.equal(await (await openPage(asked(v), link('me@x.com'))).auth.sessionFromRedirect(), null, JSON.stringify(v));
  }
  const old = asked({ email: 'me@x.com', at: 1 });
  await (await openPage(old, link('me@x.com'))).auth.sessionFromRedirect();
  assert.equal(old.size, 0, 'an expired address is not kept');
  const left = asked({ email: 'me@x.com', at: Date.now() });
  await (await openPage(left)).auth.signOut();
  assert.equal(left.size, 0, 'signing out clears it too');
  assert.equal(await (await openPage(asked({ email: 'me@x.com', at: Date.now() }), link('nobody'))).auth.sessionFromRedirect(), null);
  const { auth } = await openPage(new Map(), link('me@x.com'), true);
  assert.equal(await auth.sessionFromRedirect(), null);
});

test('early access sign-ups from a closed sector page name that platform, and nothing else does', async () => {
  const { earlyAccessFor } = (await openPage(new Map())).auth;
  assert.deepEqual(earlyAccessFor('?from=bazaar'), { id: 'bazaar', name: 'SIXXAB Bazaar' });
  assert.deepEqual(earlyAccessFor('?from=health'), { id: 'health', name: 'SIXXAB Health' });
  assert.equal(earlyAccessFor('?from=brands'), null);
  assert.equal(earlyAccessFor('?from=constructor'), null);
  assert.equal(earlyAccessFor(''), null);
});
