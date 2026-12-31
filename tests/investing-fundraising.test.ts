// SIXXAB Investing through the Fundraising tab: rupee rounds with Indian instruments and checks, deal tags on
// investors, Indian consumer and food funds, and an offer the reviewer drafts, shows on purpose and the founder accepts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { importInvestors, loadRaise, raiseForPrompt, setInvestorStage, setRound, upsertInvestor, INDIA_PRIVATE_LIMIT } from '../core/raise.js';
import { acceptBackedOffer, BACKED_INVESTOR_NAME, loadBackedOffer, saveBackedApplication, saveBackedOffer, shareBackedOffer, backedApplications } from '../core/brandbacked.js';
import { indiaConsumerFunds, VC_FUNDS } from '../core/vc-funds.js';

const ORG = 'org-brand';
const app = {
  brandName: 'Satara Gold Honey', founderName: 'Asha Patil', city: 'Satara', category: 'Farm honey', stage: 'buyers',
  product: 'Raw forest honey.', costPrice: '180', sellPrice: '449', sales: '62 orders', useOfMoney: 'Next batch.', licences: 'FSSAI', links: '', consent: true,
};

test('rupee round: Indian instruments only, private placement, rupee amounts and India checks for agents', async () => {
  const s = new MemoryStore();
  await assert.rejects(setRound(s, ORG, { name: 'Seed', currency: 'INR', instrument: 'safe-post', exemption: '506b', target: 500000 }, 'f'), /rupee round/);
  await assert.rejects(setRound(s, ORG, { name: 'Seed', currency: 'USD', instrument: 'ccps', exemption: '506b', target: 500000 }, 'f'), /US dollar round/);
  const r = await setRound(s, ORG, { name: 'Seed', currency: 'INR', instrument: 'ccps', exemption: '506b', target: 2_500_000, preMoney: 22_500_000 }, 'f');
  assert.equal(r.round?.currency, 'INR');
  assert.equal(r.round?.exemption, 'in-private', 'a rupee round is always a private placement');
  assert.equal(r.totals.postMoney, 25_000_000, 'CCPS is priced on a pre-money valuation');
  const a = await upsertInvestor(s, ORG, { name: 'Ravi', type: 'angel', email: 'ravi@example.com', relationship: 'TiE Pune', foreign: true, deal: 'Satara Gold Honey' }, 'f');
  await setInvestorStage(s, ORG, a.id, 'committed', 'f', 1_000_000);
  const st = await loadRaise(s, ORG);
  assert.equal(st.totals.dilutionPct, 4.26, '₹10L on ₹2.25Cr pre-money');
  const inv = st.investors[0];
  assert.equal(inv.deal, 'Satara Gold Honey');
  assert.ok(inv.warnings.some((w) => /FEMA/.test(w)), 'money from outside India is flagged');
  const p = raiseForPrompt(st);
  assert.match(p, /₹25,00,000 INR/);
  assert.match(p, /private placement/);
  assert.match(p, new RegExp(`at most ${INDIA_PRIVATE_LIMIT} people`));
  assert.doesNotMatch(p, /\$/);
});

test('rupee round: no outreach to strangers, and a warning past 200 people offered', async () => {
  const s = new MemoryStore();
  await setRound(s, ORG, { name: 'Seed', currency: 'INR', instrument: 'ccd', exemption: 'in-private', target: 1_000_000, cap: 20_000_000 }, 'f');
  const cold = await upsertInvestor(s, ORG, { name: 'Cold', type: 'vc', email: 'cold@example.com' }, 'f');
  let st = await loadRaise(s, ORG);
  assert.equal(st.investors.find((i) => i.id === cold.id)?.canEmail, false);
  assert.deepEqual(st.warnings, []);
  const csv = Array.from({ length: 200 }, (_, i) => `P${i},,p${i}@example.com,angel,known,Deal A`).join('\n');
  await importInvestors(s, ORG, csv, 'f');
  st = await loadRaise(s, ORG);
  assert.equal(st.investors.filter((i) => i.deal === 'Deal A').length, 200, 'CSV carries the deal tag');
  for (const i of st.investors.slice(0, 201)) await setInvestorStage(s, ORG, i.id, 'contacted', 'f');
  st = await loadRaise(s, ORG);
  assert.ok(st.warnings.some((w) => /201 people have been offered/.test(w)));
});

test('US rounds keep working as before', async () => {
  const s = new MemoryStore();
  const r = await setRound(s, ORG, { name: 'Pre-seed', instrument: 'safe-post', exemption: '506b', target: 100_000, cap: 2_000_000 }, 'f');
  assert.equal(r.round?.currency, 'USD');
  assert.match(raiseForPrompt(r), /\$100,000 USD as a post-money SAFE/);
});

test('fund list: Indian consumer and food funds, each with a source', () => {
  const list = indiaConsumerFunds();
  for (const id of ['sauce-vc', 'dsg-consumer-partners', 'rukam-capital', 'omnivore', 'fireside-ventures']) assert.ok(list.some((f) => f.id === id), id);
  assert.ok(list.every((f) => f.regions.includes('india')));
  assert.equal(new Set(VC_FUNDS.map((f) => f.id)).size, VC_FUNDS.length, 'ids are unique');
});

test('offer: drafted by the reviewer, hidden until shown, accepted into the founder\'s own Fundraising tab', async () => {
  const s = new MemoryStore();
  await assert.rejects(saveBackedOffer(s, ORG, { instrument: 'ccps', amount: 500000 }, 'admin'), /has not applied/);
  await saveBackedApplication(s, ORG, app, 'founder');
  await assert.rejects(saveBackedOffer(s, ORG, { instrument: 'shares', amount: 500000 }, 'admin'), /how you invest/);
  await assert.rejects(saveBackedOffer(s, ORG, { instrument: 'ccps', amount: '' }, 'admin'), /amount is needed/);
  await assert.rejects(saveBackedOffer(s, ORG, { instrument: 'ccps', amount: 5_000_000_000 }, 'admin'), /too large/);
  await saveBackedOffer(s, ORG, { instrument: 'ccps', amount: '5,00,000', valuation: '₹2,00,00,000', note: 'For the next batch.' }, 'admin');
  let o = await loadBackedOffer(s, ORG);
  assert.equal(o?.amount, 500000);
  assert.equal(o?.sharedAt, null, 'a draft is not shown');
  await assert.rejects(acceptBackedOffer(s, ORG, 'founder'), /no offer to accept/);
  await shareBackedOffer(s, ORG, 'admin');
  o = await loadBackedOffer(s, ORG);
  assert.ok(o?.sharedAt);
  // Changing the terms hides them again until the reviewer shows them again.
  await saveBackedOffer(s, ORG, { instrument: 'ccps', amount: 600000, valuation: 20_000_000 }, 'admin');
  assert.equal((await loadBackedOffer(s, ORG))?.sharedAt, null);
  await shareBackedOffer(s, ORG, 'admin');
  await acceptBackedOffer(s, ORG, 'founder');
  const r = await loadRaise(s, ORG);
  assert.equal(r.round?.currency, 'INR');
  assert.equal(r.round?.instrument, 'ccps');
  assert.equal(r.round?.preMoney, 20_000_000);
  const me = r.investors.find((i) => i.name === BACKED_INVESTOR_NAME);
  assert.equal(me?.stage, 'committed');
  assert.equal(me?.amount, 600000);
  assert.equal(me?.deal, 'Satara Gold Honey');
  // Accepting twice adds nothing; changing accepted terms is refused.
  await acceptBackedOffer(s, ORG, 'founder');
  assert.equal((await loadRaise(s, ORG)).investors.filter((i) => i.name === BACKED_INVESTOR_NAME).length, 1);
  await assert.rejects(saveBackedOffer(s, ORG, { instrument: 'ccd', amount: 1 }, 'admin'), /already accepted/);
  const rows = await backedApplications(s, [ORG]);
  assert.ok(rows[0].offer?.acceptedAt);
});

test('offer: an existing round is kept; only SIXXAB Investing is added', async () => {
  const s = new MemoryStore();
  await saveBackedApplication(s, ORG, app, 'founder');
  await setRound(s, ORG, { name: 'Seed', currency: 'INR', instrument: 'ccd', exemption: 'in-private', target: 3_000_000, cap: 30_000_000 }, 'founder');
  await saveBackedOffer(s, ORG, { instrument: 'ccps', amount: 500000 }, 'admin');
  await shareBackedOffer(s, ORG, 'admin');
  await acceptBackedOffer(s, ORG, 'founder');
  const r = await loadRaise(s, ORG);
  assert.equal(r.round?.target, 3_000_000);
  assert.equal(r.round?.instrument, 'ccd');
  assert.equal(r.totals.committed, 500000);
});
