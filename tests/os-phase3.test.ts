// Business OS phase 3 (Partners): white-label brand, join codes, client workspaces, the 60-day starter kit, revenue
// share and branded public pages. Joining needs the business's own click; payouts are admin actions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { activatePlan, loadAccess, startTrial } from '../core/os-plans.js';
import { cleanProfile, codeOwner, earnings, joinPartner, leavePartner, loadPartner, partnerOf, recordPayout, savePartnerProfile, setShare, STARTER_SEATS } from '../core/os-partner.js';
import { handleStripeEvent } from '../core/payments.js';
import { osAction, osState } from '../server/routes/os.js';
import { showPartners } from '../server/routes/partners.js';
import { showSite } from '../server/routes/site.js';
import { afterSignInPath } from '../src/lib/auth.js';

const P = 'aaaaaaaa-0000-4000-8000-00000000000a';
const C = (n: number) => `cccccccc-0000-4000-8000-${String(n).padStart(12, '0')}`;
const noAdmin = () => { throw new Error('Admins only'); };
const brand = { brand: 'Dallas Growth Co', logoUrl: 'https://dallasgrowth.example/logo.png', color: '#1e3a8a', supportEmail: 'help@dallasgrowth.example', website: 'https://dallasgrowth.example', markupPct: 25, offer: ['employee', 'team'] };

test('partner mode needs the Partner plan, and the brand is checked', async () => {
  const s = new MemoryStore();
  await assert.rejects(savePartnerProfile(s, P, brand, 'me'), /Partner plan/);
  assert.throws(() => cleanProfile({ ...brand, logoUrl: 'javascript:alert(1)' }), /https/);
  assert.throws(() => cleanProfile({ ...brand, domain: 'not a domain' }), /domain/);
  assert.throws(() => cleanProfile({ ...brand, markupPct: 500 }), /markup/);
  assert.equal(cleanProfile({ ...brand, color: 'red' }).color, '#0f766e');
  await startTrial(s, P, 'partner', 'me');
  const st = await savePartnerProfile(s, P, brand, 'me');
  assert.match(st.code!, /^[A-Z0-9]{6,12}$/); assert.equal(await codeOwner(s, st.code!), P);
  const again = await savePartnerProfile(s, P, { ...brand, brand: 'Dallas Growth' }, 'me');
  assert.equal(again.code, st.code, 'the code stays the same');
});

test('a partner still on its trial gets clients but no 60-day seats, so free trials can\'t be farmed', async () => {
  const s = new MemoryStore();
  await startTrial(s, P, 'partner', 'me');
  const { code } = await savePartnerProfile(s, P, brand, 'me');
  const r = await joinPartner(s, C(1), code!, 'x', async () => { throw new Error('no starter trial for a trial partner'); });
  assert.equal(r.starter, false);
  assert.equal((await osState(s, P, 'https://sixxab.ai')).partner.starterLeft, 0);
  const lapsed = new MemoryStore();
  await activatePlan(lapsed, P, 'partner', 'USD', true, 'admin');
  const c2 = (await savePartnerProfile(lapsed, P, brand, 'me')).code!;
  await activatePlan(lapsed, P, 'partner', 'USD', false, 'admin');
  await assert.rejects(joinPartner(lapsed, C(2), c2, 'x', async () => undefined), /isn't active/);
});

test('clients join once by code; a paying partner\'s first 3 get a 60-day AI Team trial; the partner sees them and its share', async () => {
  const s = new MemoryStore();
  await activatePlan(s, P, 'partner', 'USD', true, 'admin');
  const { code } = await savePartnerProfile(s, P, brand, 'me');
  await startTrial(s, C(50), 'employee', 'x');
  const races = await Promise.allSettled([1, 2].map(() => joinPartner(s, C(50), code!, 'x', async () => undefined)));
  assert.equal(races.filter((x) => x.status === 'fulfilled').length, 1, 'two joins at once link once');
  await leavePartner(s, C(50), 'x');
  assert.equal(await partnerOf(s, C(50)), null);
  await assert.rejects(joinPartner(s, C(1), 'NOPE1234', 'x', async () => undefined), /isn't valid/);
  await assert.rejects(joinPartner(s, P, code!, 'x', async () => undefined), /own partner/);
  for (let i = 1; i <= STARTER_SEATS + 1; i++) {
    const r = await osAction(s, C(i), `owner${i}@x.com`, { action: 'partner.join', code }, 'https://sixxab.ai', noAdmin) as { starter: boolean };
    assert.equal(r.starter, i <= STARTER_SEATS, `client ${i}`);
  }
  const a = await loadAccess(s, C(1));
  assert.equal(a.plan.id, 'team'); assert.equal(a.daysLeft, 60);
  assert.equal((await loadAccess(s, C(4))).status, 'free', 'the fourth client starts its own 14-day trial');
  await assert.rejects(joinPartner(s, C(1), code!, 'x', async () => undefined), /already works with a partner/);
  assert.equal((await partnerOf(s, C(2)))?.profile?.brand, 'Dallas Growth Co');
  await handleStripeEvent(s, { type: 'checkout.session.completed', livemode: true, data: { object: { id: 'cs_live_1', status: 'complete', payment_status: 'paid', client_reference_id: C(4), metadata: { orgId: C(4), plan: 'os-employee' }, subscription: 'sub_c4', amount_total: 29_700, currency: 'usd', livemode: true } } } as never, [C(4)]);
  const st = await osState(s, P, 'https://sixxab.ai');
  assert.equal(st.partner.clients.length, 4, 'the client that left is not listed'); assert.equal(st.partner.starterLeft, 0);
  assert.deepEqual(st.partner.earnings, { USD: 59.4 });
  assert.equal(st.partner.joinUrl, `https://sixxab.ai/join/${code}`);
  assert.equal(st.partner.offer!.usage.sms, 0.025, 'usage shown with the partner markup');
  const client = await osState(s, C(2), 'https://sixxab.ai');
  assert.equal(client.partner.belongsTo?.brand, 'Dallas Growth Co');
  assert.equal(client.partner.profile, null);
});

test('revenue share and payouts are admin actions, each month paid once', async () => {
  const s = new MemoryStore();
  await assert.rejects(osAction(s, P, 'partner', { action: 'partner.payout', month: '2026-11', amount: 50 }, 'https://sixxab.ai', noAdmin), /Admins only/);
  await assert.rejects(setShare(s, P, 80, 'admin'), /0% to 50%/);
  await setShare(s, P, 30, 'admin');
  assert.equal((await loadPartner(s, P)).sharePct, 30);
  await assert.rejects(recordPayout(s, P, '2999-01', 59.4, 'USD', 'admin'), /after it ends/);
  await recordPayout(s, P, '2026-11', 59.4, 'USD', 'admin');
  await assert.rejects(recordPayout(s, P, '2026-11', 59.4, 'USD', 'admin'), /already paid out/);
  assert.deepEqual(earnings([{ paidThisMonth: 100, currency: 'USD' }] as never, 20, false), {}, 'a lapsed partner earns nothing');
  assert.deepEqual(earnings([{ paidThisMonth: 100, currency: 'USD' }, { paidThisMonth: 9_999, currency: 'INR' }, { paidThisMonth: 0, currency: 'USD' }] as never, 20), { USD: 20, INR: 1999.8 });
});

test('the partner program page, a branded join page, and pages of partner clients carry the partner brand', async () => {
  const s = new MemoryStore();
  const program = await (await showPartners(new Request('https://sixxab.ai/api/platform?route=partners'), s)).text();
  assert.match(program, /SIXXAB Partner Program/); assert.match(program, /3 clients get a 60-day AI Team trial/);
  await startTrial(s, P, 'partner', 'me');
  const { code } = await savePartnerProfile(s, P, { ...brand, brand: 'Dallas <Growth>' }, 'me');
  const join = await showPartners(new Request(`https://sixxab.ai/api/platform?route=partners&code=${code}`), s);
  const html = await join.text();
  assert.equal(join.status, 200); assert.match(html, /Dallas &lt;Growth&gt;/); assert.match(html, new RegExp(`/login\\?next=trial&partner=${code}`));
  assert.equal((await showPartners(new Request('https://sixxab.ai/api/platform?route=partners&code=ZZZZZZZZ'), s)).status, 404);
  assert.equal(afterSignInPath(`?next=trial&partner=${code}`), `/app?tab=os&partner=${code}`);
  assert.equal(afterSignInPath('?next=trial&partner=https://evil.example'), '/app?tab=os');
  await osAction(s, C(9), 'o@x.com', { action: 'partner.join', code }, 'https://sixxab.ai', noAdmin);
  const { page } = await osAction(s, C(9), 'o@x.com', { action: 'page.save', page: { slug: 'client-nine', title: 'Client Nine', sections: [{ kind: 'hero', heading: 'Hi', body: 'x' }] } }, 'https://sixxab.ai', noAdmin) as { page: { id: string } };
  await osAction(s, C(9), 'o@x.com', { action: 'page.publish', id: page.id, on: true }, 'https://sixxab.ai', noAdmin);
  const site = await (await showSite(new Request('https://sixxab.ai/api/platform?route=site&slug=client-nine'), s)).text();
  assert.match(site, /Built with <a href="https:\/\/dallasgrowth\.example\/">Dallas &lt;Growth&gt;<\/a>/);
});
