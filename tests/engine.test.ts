// Growth engine phases 2 and 3: the paid assessment, three priced options, the client's pick-and-sign page, a person's
// countersignature, milestone billing in test mode only, delivery with QA and client review, and payouts per milestone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { decideMatch, loadNetwork, memberView, networkGate, replyToOffer, saveMember, sendOffers, setMemberStatus, NETWORK_GATES } from '../core/network.js';
import { assignLead, openLead, replyToLead, updateLead } from '../core/consulting.js';
import {
  ASSESSMENT_FEE, billingSetup, buildOptions, buildProposal, checkMilestonePayment, clientProposal, clientReview, countersignProposal, declineProposal,
  deliverMilestone, engineDesk, invoiceMilestone, loadEngine, memberWork, planMilestones, prepareEngagementPayout, prepareMilestonePayout, recommendOption,
  recordMilestonePayment, recordOutcome, reviewMilestone, saveProposal, sendProposal, setAssessmentFee, signProposal, startRetainerMonth, submitAssessment,
  withdrawProposal, type Proposal,
} from '../core/engine.js';

const NET = 'org-network';
const ADMIN = 'owner@sixxab.ai';
const NOW = Date.now();
const MIN = 60_000;

async function seed(store: MemoryStore, people: [string, string][]) {
  for (const [id, seniority] of people) {
    await saveMember(store, NET, id, `${id}@example.com`, { name: id, seniority, skills: ['ai-strategy', 'automation'], industries: ['retail'], hoursPerWeek: 20, country: 'US', timeZone: 'America/Chicago' });
    await setMemberStatus(store, NET, id, { status: 'active', certification: 'practitioner' }, ADMIN);
  }
}

const AREAS = {
  business: 'Three dental clinics in Dallas growing new patients by word of mouth.',
  technology: 'A booking system, Google Workspace and a phone line with voicemail.',
  spending: 'About $1,000 a month on software and a part-time answering service.',
  process: 'Front desk staff call back missed calls the next morning by hand.',
  people: 'Two front desk staff, open to new tools if training is short.',
};

/** A lead the member ravi has accepted and contacted. */
async function runningLead(store: MemoryStore) {
  await seed(store, [['ravi', 'senior'], ['asha', 'emerging']]);
  const l = await openLead(store, NET, { client: 'Oak Dental', contact: 'Dr Oak', contactEmail: 'oak@example.com', channel: 'website', objective: 'automation', summary: 'Missed calls after hours.', budgetUsd: 8000, industry: 'retail', region: 'US' }, ADMIN, NOW);
  await assignLead(store, NET, l.id, { memberId: 'ravi' }, ADMIN, NOW);
  await replyToLead(store, NET, 'ravi', l.id, true, '', NOW + MIN);
  await updateLead(store, NET, 'ravi', l.id, 'contacted', '', NOW + 2 * MIN);
  return l;
}

test('options are priced from role hours and size, with saving, payback and a Run retainer; India pricing is 35% of the dollar price', () => {
  const numbers = { manualHoursPerWeek: 40, hourlyCost: 35, monthlyToolSpend: 1000, teamSize: 10, sites: 1 };
  const [lean, balanced, transform] = buildOptions({ currency: 'USD', numbers }, 85);
  assert.deepEqual([lean.price, balanced.price, transform.price], [4750, 12750, 33500]);
  assert.equal(lean.monthlySaving, 1919, '30% of 40 hours a week at $35, plus 10% of tool spend');
  assert.equal(lean.paybackMonths, 2.5);
  assert.equal(lean.retainerMonthly, 300, 'the retainer floor');
  assert.equal(balanced.retainerMonthly, 750, 'about 6% of the price a month');
  const inr = buildOptions({ currency: 'INR', numbers: { ...numbers, hourlyCost: 600, monthlyToolSpend: 50_000 } }, 85);
  assert.equal(inr[0].price, 140_000, '$4,725 × ₹85 × 0.35, rounded to ₹5,000');
  assert.equal(inr[0].retainerMonthly, 10_000, 'the rupee floor');
  const bigger = buildOptions({ currency: 'USD', numbers: { ...numbers, sites: 3, teamSize: 80 } }, 85);
  assert.ok(bigger[1].price > balanced.price, 'more sites and a bigger team cost more');
  assert.equal(recommendOption([lean, balanced, transform], 8000), 'lean', 'quickest payback within budget');
  assert.equal(recommendOption(buildOptions({ currency: 'USD', numbers: { ...numbers, manualHoursPerWeek: 0, monthlyToolSpend: 0 } }, 85), 0), 'balanced', 'no saving: Balanced');
});

test('milestones: 40/40/20, or 50/50 under $5,000; the paid fee comes off the first; outcome pricing moves 20% to an outcome share', () => {
  const p = { id: 'p', currency: 'USD', inrPerUsd: 85, feeCredit: 1500 } as Proposal;
  const opt = { id: 'balanced', label: 'Balanced', scope: '', weeks: 5, roles: [], price: 10_000, monthlySaving: 2000, paybackMonths: 5, retainerMonthly: 600 } as const;
  const std = planMilestones(p, { ...opt, roles: [] }, { outcome: false }, 'r', NOW);
  assert.deepEqual(std.map((m) => m.amount), [2500, 4000, 2000], '4,000 less the 1,500 fee, then 4,000 and 2,000');
  assert.match(std[0].note, /assessment fee/);
  const out = planMilestones(p, { ...opt, roles: [] }, { outcome: true }, 'r', NOW);
  assert.deepEqual(out.map((m) => [m.kind, m.amount]), [['project', 1700], ['project', 3200], ['project', 1600], ['outcome', 2000]]);
  const small = planMilestones({ ...p, feeCredit: 0 }, { ...opt, roles: [], price: 4000 }, { outcome: false }, 'r', NOW);
  assert.deepEqual(small.map((m) => m.amount), [2000, 2000]);
  const sum = (ms: { amount: number }[]) => ms.reduce((n, m) => n + m.amount, 0);
  assert.equal(sum(out) + 1500, 10_000, 'nothing lost to rounding');
});

test('from assessment to a countersigned project: the member writes it, the client picks and signs, a person countersigns', async () => {
  const store = new MemoryStore();
  const l = await runningLead(store);

  // Only the member running the lead (or a person at SIXXAB) writes the assessment.
  const input = { leadId: l.id, areas: AREAS, numbers: { manualHoursPerWeek: 40, hourlyCost: 35, monthlyToolSpend: 1000, teamSize: 8, sites: 3 }, goal: 'Answer every call, day and night.' };
  await assert.rejects(submitAssessment(store, NET, input, 'asha', 'asha', NOW + 3 * MIN), /lead you accepted/);
  await assert.rejects(submitAssessment(store, NET, { ...input, areas: { business: 'Too short' } }, 'ravi', 'ravi', NOW + 3 * MIN), /three of the five areas/);
  const a = await submitAssessment(store, NET, input, 'ravi', 'ravi', NOW + 3 * MIN);
  assert.equal(a.fee.amount, ASSESSMENT_FEE.USD);
  assert.equal(a.fee.status, 'quoted');
  assert.equal(a.runBy, 'ravi');
  let { net, desk, engine } = await loadEngine(store, NET, NOW + 4 * MIN);
  assert.equal(memberWork(net, desk, engine, 'ravi').assessments[0].assessment?.id, a.id);
  await setAssessmentFee(store, NET, a.id, 'paid', 'TEST-FEE-1', ADMIN, NOW + 4 * MIN);

  const draft = await buildProposal(store, NET, a.id, ADMIN, 85, NOW + 5 * MIN);
  assert.equal(draft.options.length, 3);
  assert.equal(draft.feeCredit, 1500, 'the paid fee is credited');
  assert.equal(draft.status, 'draft');
  assert.match(draft.token, /^[0-9a-f]{32}$/);
  await assert.rejects(buildProposal(store, NET, a.id, ADMIN, 85, NOW + 5 * MIN), /already has a proposal/);
  ({ engine } = await loadEngine(store, NET));
  assert.equal(clientProposal(engine, draft.token), null, 'the client sees nothing until a person shares it');

  await saveProposal(store, NET, draft.id, { options: [{ id: 'lean', price: 6000 }], recommended: 'lean' }, ADMIN, NOW + 6 * MIN);
  const link = await sendProposal(store, NET, draft.id, ADMIN, NOW + 7 * MIN);
  assert.equal(link, `/cxo/p/${draft.token}`);
  await assert.rejects(saveProposal(store, NET, draft.id, { options: [{ id: 'lean', price: 1 }] }, ADMIN), /Only a draft/);
  net = await loadNetwork(store, NET);
  assert.equal(net.decisions.network_proposal.at(-1)!.outcome, 'approved_with_edits', 'an edited proposal is an edit, not a clean approval');

  ({ engine } = await loadEngine(store, NET));
  const page = clientProposal(engine, draft.token)!;
  assert.equal(page.options.find((o) => o.id === 'lean')!.price, 6000);
  assert.ok(!JSON.stringify(page).includes('ravi'), 'the client page names no member');
  assert.ok(!JSON.stringify(page).includes('sourcedBy'), 'or where the lead came from');
  assert.ok(page.terms.length >= 5);

  await assert.rejects(signProposal(store, NET, 'f'.repeat(32), { optionId: 'lean' }), /not valid/);
  await assert.rejects(signProposal(store, NET, draft.token, { optionId: 'lean', name: 'Dr Oak', email: 'oak@example.com' }), /Tick the box/);
  await assert.rejects(signProposal(store, NET, draft.token, { optionId: 'lean', name: 'D', email: 'oak@example.com', agree: true }), /full name/);
  await signProposal(store, NET, draft.token, { optionId: 'lean', retainer: true, outcome: true, name: 'Dr Jane Oak', title: 'Owner', email: 'oak@example.com', agree: true }, NOW + 8 * MIN);
  await assert.rejects(declineProposal(store, NET, draft.token, 'changed our mind'), /no longer open/);

  const { requestId, milestones } = await countersignProposal(store, NET, draft.id, ADMIN, NOW + 9 * MIN);
  assert.deepEqual(milestones.map((m) => m.amount), [420, 1920, 960, 1200], '6,000 with 20% at risk, less the 1,500 fee');
  ({ net, desk, engine } = await loadEngine(store, NET, NOW + 10 * MIN));
  const req = net.requests.find((r) => r.id === requestId)!;
  assert.equal(req.budgetUsd, 6000);
  assert.equal(req.client, 'Oak Dental');
  assert.equal(desk.leads[0].status, 'converted', 'the lead became a project');
  assert.equal(engine.proposals[0].status, 'countersigned');
  assert.equal(net.decisions.network_contract.at(-1)!.outcome, 'approved');
  await assert.rejects(countersignProposal(store, NET, draft.id, ADMIN), /Already countersigned/);
  await assert.rejects(withdrawProposal(store, NET, draft.id, 'x', ADMIN), /already closed or countersigned/);
});

test('billing is test mode only: live keys are refused; a Stripe test checkout is created and checked; payouts follow accepted milestones', async () => {
  const store = new MemoryStore();
  const l = await runningLead(store);
  const a = await submitAssessment(store, NET, { leadId: l.id, areas: AREAS, numbers: { manualHoursPerWeek: 30, hourlyCost: 40, monthlyToolSpend: 500, teamSize: 5, sites: 1 } }, ADMIN, null, NOW + 3 * MIN);
  const p = await buildProposal(store, NET, a.id, ADMIN, 85, NOW + 4 * MIN);
  await sendProposal(store, NET, p.id, ADMIN, NOW + 5 * MIN);
  await signProposal(store, NET, p.token, { optionId: 'balanced', retainer: true, name: 'Dr Jane Oak', email: 'oak@example.com', agree: true }, NOW + 6 * MIN);
  const { requestId, milestones } = await countersignProposal(store, NET, p.id, ADMIN, NOW + 7 * MIN);
  const [m1, m2, m3] = milestones;

  // Staff it: ravi leads, asha is the associate.
  let net = await loadNetwork(store, NET);
  const match = net.matches.find((x) => x.requestId === requestId)!;
  await decideMatch(store, NET, match.id, { approve: true, team: [{ memberId: 'ravi', role: 'lead' }, { memberId: 'asha', role: 'associate' }] }, ADMIN);
  await sendOffers(store, NET, match.id, ADMIN);
  for (const id of ['ravi', 'asha']) await replyToOffer(store, NET, id, memberView(await loadNetwork(store, NET), id).offers[0].id, true);

  assert.match(billingSetup({}).note, /No test payment keys/);
  assert.match(billingSetup({ STRIPE_SECRET_KEY: 'sk_live_abc', PAYMENTS_LIVE: 'yes' }).note, /test mode only/);
  await assert.rejects(invoiceMilestone(store, NET, m1.id, 'stripe', ADMIN, { env: { STRIPE_SECRET_KEY: 'sk_live_abc', PAYMENTS_LIVE: 'yes' }, origin: 'https://sixxab.ai' }), /test mode only/);
  await assert.rejects(invoiceMilestone(store, NET, m1.id, 'razorpay', ADMIN, { env: { RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 's' }, origin: 'https://sixxab.ai' }), /rupee invoices/);

  const sent: { url: string; body: string }[] = [];
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), body: String(init?.body ?? '') });
    if (String(url).endsWith('/checkout/sessions')) return new Response(JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }), { status: 200 });
    return new Response(JSON.stringify({ payment_status: 'paid', livemode: false }), { status: 200 });
  }) as typeof fetch;
  const deps = { env: { STRIPE_SECRET_KEY: 'sk_test_abc' }, origin: 'https://sixxab.ai', fetchImpl: fakeFetch };
  const inv = await invoiceMilestone(store, NET, m1.id, 'stripe', ADMIN, deps, NOW + 8 * MIN);
  assert.equal(inv.invoice!.mode, 'test');
  const form = new URLSearchParams(sent[0].body);
  assert.equal(form.get('line_items[0][price_data][unit_amount]'), String(m1.amount * 100));
  assert.equal(form.get('line_items[0][price_data][currency]'), 'usd');
  assert.equal(form.get('success_url'), `https://sixxab.ai/cxo/p/${p.token}?paid=1`);
  net = await loadNetwork(store, NET);
  assert.equal(net.decisions.network_invoice.length, 1, 'each invoice is a person\'s approval at the money gate');
  assert.ok((NETWORK_GATES.find((g) => g.key === 'network_invoice')!.maxLevel ?? 0) <= 2, 'invoices never run on their own');
  assert.equal(networkGate(net, 'network_invoice').level, 2);

  let { engine } = await loadEngine(store, NET);
  assert.equal(clientProposal(engine, p.token)!.milestones[0].payUrl, 'https://checkout.stripe.com/c/pay/cs_test_1', 'the client pays from their page');
  assert.equal(await checkMilestonePayment(store, NET, m1.id, ADMIN, deps, NOW + 9 * MIN), true);
  await assert.rejects(recordMilestonePayment(store, NET, m2.id, 'BANK-1', ADMIN), /Send the invoice first/);
  await invoiceMilestone(store, NET, m2.id, 'manual', ADMIN, deps, NOW + 9 * MIN);
  await assert.rejects(recordMilestonePayment(store, NET, m2.id, 'x', ADMIN), /payment reference/);
  await recordMilestonePayment(store, NET, m2.id, 'ACH-20261201', ADMIN, NOW + 10 * MIN);

  // Delivery: only the engagement lead marks it delivered; the client reviews; a person signs it off.
  await assert.rejects(deliverMilestone(store, NET, m1.id, '', 'asha', 'asha'), /Only the engagement lead/);
  await deliverMilestone(store, NET, m1.id, 'Receptionist live on the main line', 'ravi', 'ravi', NOW + 11 * MIN);
  await assert.rejects(prepareMilestonePayout(store, NET, m1.id, ADMIN, 85), /paid and signed off/);
  await assert.rejects(clientReview(store, NET, p.token, m1.id, { accept: true }), /from 1 to 5/);
  await clientReview(store, NET, p.token, m1.id, { accept: true, score: 5, note: 'Great' }, NOW + 12 * MIN);
  await reviewMilestone(store, NET, m1.id, { accept: true, overrunPct: 0 }, ADMIN, NOW + 13 * MIN);
  const batch = await prepareMilestonePayout(store, NET, m1.id, ADMIN, 85, NOW + 14 * MIN);
  assert.equal(batch.milestoneId, m1.id);
  assert.equal(batch.lines.reduce((n, x) => n + x.cents, 0) + batch.takeCents, Math.round(m1.usd * 100), 'the split covers the milestone exactly');
  await assert.rejects(prepareMilestonePayout(store, NET, m1.id, ADMIN, 85), /already has a payout batch/);
  await assert.rejects(prepareEngagementPayout(store, NET, requestId, ADMIN, 85), /bills by milestone/);

  // A QA rework sends the second milestone back, then it passes.
  await deliverMilestone(store, NET, m2.id, '', ADMIN, null, NOW + 15 * MIN);
  await assert.rejects(reviewMilestone(store, NET, m2.id, { accept: false }, ADMIN), /needs rework/);
  await reviewMilestone(store, NET, m2.id, { accept: false, note: 'Booking sync misses Saturdays' }, ADMIN, NOW + 16 * MIN);
  ({ engine } = await loadEngine(store, NET));
  assert.equal(engine.milestones.find((m) => m.id === m2.id)!.work, 'rework');
  assert.equal(engine.milestones.find((m) => m.id === m2.id)!.reworks, 1);
  await assert.rejects(startRetainerMonth(store, NET, p.id, ADMIN), /after the final milestone/);
  await deliverMilestone(store, NET, m2.id, 'Saturdays fixed', 'ravi', 'ravi', NOW + 17 * MIN);
  await reviewMilestone(store, NET, m2.id, { accept: true }, ADMIN, NOW + 18 * MIN);
  await deliverMilestone(store, NET, m3.id, '', 'ravi', 'ravi', NOW + 19 * MIN);
  await reviewMilestone(store, NET, m3.id, { accept: true }, ADMIN, NOW + 20 * MIN);

  // The Run retainer: the pod keeps 30% of each month's fee.
  const month = await startRetainerMonth(store, NET, p.id, ADMIN, NOW + 21 * MIN);
  assert.equal(month.kind, 'retainer');
  await assert.rejects(startRetainerMonth(store, NET, p.id, ADMIN, NOW + 22 * MIN), /isn't signed off yet/);
  await invoiceMilestone(store, NET, month.id, 'manual', ADMIN, deps, NOW + 22 * MIN);
  await recordMilestonePayment(store, NET, month.id, 'ACH-RUN-1', ADMIN, NOW + 23 * MIN);
  await deliverMilestone(store, NET, month.id, '', 'ravi', 'ravi', NOW + 24 * MIN);
  await reviewMilestone(store, NET, month.id, { accept: true }, ADMIN, NOW + 25 * MIN);
  const run = await prepareMilestonePayout(store, NET, month.id, ADMIN, 85, NOW + 26 * MIN);
  assert.equal(run.lines.reduce((n, x) => n + x.cents, 0), Math.round(month.usd * 100 * 0.3), 'the pod keeps 30%');

  const all = await loadEngine(store, NET, NOW + 27 * MIN);
  net = all.net;
  const d = engineDesk(net, all.desk, all.engine, {});
  assert.equal(d.waiting.toPay, 1, 'm2 is paid and signed off with no batch yet');
  assert.equal(d.waiting.toCountersign, 0);
  assert.equal(memberView(net, 'ravi').earnings.lines[0].title.includes(':'), true, 'a member sees which milestone a payout was for');
});

test('outcome pricing: the outcome share is invoiced only when the saving is measured, and waived when it isn\'t', async () => {
  const store = new MemoryStore();
  const l = await runningLead(store);
  const a = await submitAssessment(store, NET, { leadId: l.id, areas: AREAS, numbers: { manualHoursPerWeek: 30, hourlyCost: 40, monthlyToolSpend: 0, teamSize: 5, sites: 1 } }, ADMIN, null, NOW);
  const p = await buildProposal(store, NET, a.id, ADMIN, 85, NOW);
  await sendProposal(store, NET, p.id, ADMIN, NOW);
  await signProposal(store, NET, p.token, { optionId: 'lean', outcome: true, name: 'Dr Jane Oak', email: 'oak@example.com', agree: true }, NOW);
  const { milestones } = await countersignProposal(store, NET, p.id, ADMIN, NOW);
  const outcome = milestones.find((m) => m.kind === 'outcome')!;
  const deps = { env: {}, origin: 'https://sixxab.ai' };
  await assert.rejects(invoiceMilestone(store, NET, outcome.id, 'manual', ADMIN, deps), /once the agreed saving is measured/);
  await assert.rejects(recordOutcome(store, NET, outcome.id, true, 'Measured in the call logs', ADMIN), /every project milestone is accepted/);
  for (const m of milestones.filter((x) => x.kind === 'project')) {
    await deliverMilestone(store, NET, m.id, '', ADMIN, null);
    await reviewMilestone(store, NET, m.id, { accept: true }, ADMIN);
  }
  await recordOutcome(store, NET, outcome.id, false, 'Missed calls fell 40%, short of the 60% agreed', ADMIN);
  const { engine } = await loadEngine(store, NET);
  assert.equal(engine.milestones.find((m) => m.id === outcome.id)!.payment, 'waived');
  await assert.rejects(invoiceMilestone(store, NET, outcome.id, 'manual', ADMIN, deps), /Nothing is due/);
});

test('rupee proposals bill through Razorpay test links; a declined proposal closes', async () => {
  const store = new MemoryStore();
  await seed(store, [['meera', 'senior']]);
  const a = await submitAssessment(store, NET, { client: 'Pune Clinic', region: 'IN', areas: AREAS, numbers: { manualHoursPerWeek: 40, hourlyCost: 500, monthlyToolSpend: 20_000, teamSize: 6, sites: 1 } }, ADMIN, null, NOW);
  assert.equal(a.currency, 'INR');
  assert.equal(a.fee.amount, 25_000);
  const p = await buildProposal(store, NET, a.id, ADMIN, 85, NOW);
  assert.ok(p.options.every((o) => o.price % 5000 === 0));
  await sendProposal(store, NET, p.id, ADMIN, NOW);
  await signProposal(store, NET, p.token, { optionId: 'lean', name: 'Dr Patil', email: 'patil@example.com', agree: true }, NOW);
  const { milestones } = await countersignProposal(store, NET, p.id, ADMIN, NOW);
  let body = '';
  const fakeFetch = (async (_url: string, init?: RequestInit) => {
    body = String(init?.body ?? '');
    return new Response(JSON.stringify({ id: 'plink_test_1', short_url: 'https://rzp.io/i/test1' }), { status: 200 });
  }) as typeof fetch;
  const inv = await invoiceMilestone(store, NET, milestones[0].id, 'razorpay', ADMIN, { env: { RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 's' }, origin: 'https://cxo.sixxab.com', fetchImpl: fakeFetch });
  assert.equal(inv.invoice!.url, 'https://rzp.io/i/test1');
  assert.equal(JSON.parse(body).currency, 'INR');
  assert.equal(JSON.parse(body).amount, milestones[0].amount * 100, 'paise');

  const a2 = await submitAssessment(store, NET, { client: 'Nashik Store', region: 'IN', areas: AREAS, numbers: { manualHoursPerWeek: 10, hourlyCost: 400, monthlyToolSpend: 0, teamSize: 4, sites: 1 }, chargeFee: false }, ADMIN, null, NOW);
  assert.equal(a2.fee.status, 'waived');
  // A person updates the walk-in in place by naming it; it doesn't make a second assessment.
  const a2b = await submitAssessment(store, NET, { client: 'Nashik Store', region: 'IN', assessmentId: a2.id, goal: 'Stock counts without spreadsheets', areas: AREAS, numbers: { manualHoursPerWeek: 12, hourlyCost: 400, monthlyToolSpend: 0, teamSize: 4, sites: 1 } }, ADMIN, null, NOW);
  assert.equal(a2b.id, a2.id);
  assert.equal(a2b.fee.status, 'waived');
  assert.equal((await loadEngine(store, NET)).engine.assessments.filter((x) => x.client === 'Nashik Store').length, 1);
  await assert.rejects(submitAssessment(store, NET, { client: 'Pune Clinic', region: 'IN', assessmentId: a.id, areas: AREAS, numbers: { manualHoursPerWeek: 1 } }, ADMIN, null, NOW), /already with the client/);
  const p2 = await buildProposal(store, NET, a2.id, ADMIN, 85, NOW);
  await sendProposal(store, NET, p2.id, ADMIN, NOW);
  await declineProposal(store, NET, p2.token, 'Not this year', NOW);
  const { engine } = await loadEngine(store, NET);
  assert.equal(engine.proposals.find((x) => x.id === p2.id)!.status, 'declined');
  assert.equal(clientProposal(engine, p2.token)!.status, 'declined');
});
