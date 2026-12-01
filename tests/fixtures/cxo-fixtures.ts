// Builds the CxO Network payloads the browser checks use, from the real network module, so the fixtures match what
// /api/network returns. Regenerate after changing core/network.ts, consulting.ts, engine.ts or league.ts: node --import tsx tests/fixtures/cxo-fixtures.ts
import fs from 'node:fs';
import { MemoryStore } from '../../core/store.js';
import {
  CERTIFICATIONS, CREDIT_KINDS, MATCH_WEIGHTS, MONTHLY_CREDIT_CAP, NETWORK_INDUSTRIES, NETWORK_SKILLS, POOL_SHARES, ROLES, ROLE_LABEL, SENIORITIES, SENIORITY_LABEL, TAKE_RATES,
  createRequest, decideMatch, grantCredits, loadNetwork, recordResume, memberView, preparePayout, replyToOffer, requestVenture, saveMember, sendOffers, setMemberStatus, setRequestStatus,
} from '../../core/network.js';
import { LEAD_VOCAB, adminDesk, assignLead, loadNetworkAndDesk, memberLeads, openLead, leadDraftFromDeal, replyToLead, submitMemberLead, updateLead } from '../../core/consulting.js';
import {
  ENGINE_VOCAB, buildProposal, clientProposal, countersignProposal, deliverMilestone, engineDesk, invoiceMilestone, memberWork, prepareMilestonePayout,
  recordMilestonePayment, reviewMilestone, sendProposal, signProposal, submitAssessment,
} from '../../core/engine.js';
import { LEAGUE_VOCAB, adminLeague, enrollSchool, fileAppeal, listAgent, loadEverything, memberLeague, publishCase, requestPlan } from '../../core/league.js';
import { loadCrm, upsertContact } from '../../core/crm.js';

const NET = 'org-network';
const ADMIN = 'owner@example.com';
const vocab = {
  skills: NETWORK_SKILLS, industries: NETWORK_INDUSTRIES, seniorities: SENIORITIES.map((id) => ({ id, label: SENIORITY_LABEL[id] })),
  roles: ROLES.map((id) => ({ id, label: ROLE_LABEL[id] })), certifications: CERTIFICATIONS, creditKinds: CREDIT_KINDS,
  takeRates: TAKE_RATES, poolShares: POOL_SHARES, weights: MATCH_WEIGHTS, monthlyCreditCap: MONTHLY_CREDIT_CAP, leads: LEAD_VOCAB,
  engine: ENGINE_VOCAB, league: LEAGUE_VOCAB,
};

const store = new MemoryStore();
const people: [string, string, string, string][] = [
  ['u1', 'Asha Rao', 'cxo', 'US'], ['m2', 'Ben Ortiz', 'senior', 'US'], ['m3', 'Chitra Nair', 'associate', 'IN'], ['m4', 'Dev Mehta', 'associate', 'IN'],
];
// Where applicants came from (the share link's channel) and who wants to be a partner.
const refs: Record<string, { source: string; medium: string; campaign: string; page: string }> = {
  m2: { source: 'linkedin', medium: 'social', campaign: 'cxo_pilot', page: 'partners' },
  m3: { source: 'whatsapp', medium: 'share', campaign: 'cxo_pilot', page: 'apply' },
  m5: { source: 'linkedin', medium: 'social', campaign: 'cxo_pilot', page: 'apply' },
};
for (const [id, name, seniority, country] of people) {
  await saveMember(store, NET, id, `${id}@example.com`, { name, seniority, skills: ['ai-strategy', 'automation', 'crm'], industries: ['healthcare'], hoursPerWeek: 25, hourlyRateUsd: 40, country, payoutCurrency: country === 'IN' ? 'INR' : 'USD', partnerInterest: id === 'm2' }, refs[id]);
  await setMemberStatus(store, NET, id, { status: 'active', certification: 'foundation' }, ADMIN);
}
await recordResume(store, NET, 'm5', { path: 'm5/resume.pdf', name: 'Elena Park resume.pdf', size: 182000, type: 'application/pdf' });
await saveMember(store, NET, 'm5', 'm5@example.com', { name: 'Elena Park', seniority: 'specialist', skills: ['automation'], industries: ['retail'], hoursPerWeek: 10, partnerInterest: true }, refs.m5);
await grantCredits(store, NET, 'u1', 50, 'certification', 'Foundation certificate', ADMIN, '2026-11-20T12:00:00Z');

const roles = [{ role: 'lead', count: 1, hoursPerWeek: 10 }, { role: 'specialist', count: 1, hoursPerWeek: 15 }, { role: 'associate', count: 2, hoursPerWeek: 20 }] as const;
// One engagement delivered with a payout waiting for approval.
const done = await createRequest(store, NET, { title: 'Patient intake automation', brief: 'Automate intake forms and reminders.', client: 'Northwind Dental', skills: ['automation'], industry: 'healthcare', budgetUsd: 4000, weeks: 3, roles: [...roles] }, ADMIN);
let net = await loadNetwork(store, NET);
const doneMatch = net.matches.find((m) => m.requestId === done.id)!;
await decideMatch(store, NET, doneMatch.id, { approve: true }, ADMIN);
await sendOffers(store, NET, doneMatch.id, ADMIN);
net = await loadNetwork(store, NET);
for (const o of net.offers.filter((x) => x.requestId === done.id)) await replyToOffer(store, NET, o.memberId, o.id, true);
await setRequestStatus(store, NET, done.id, 'active', ADMIN);
await setRequestStatus(store, NET, done.id, 'delivered', ADMIN);
await preparePayout(store, NET, done.id, ADMIN, 85);
// One new engagement with offers out to the members.
const open = await createRequest(store, NET, { title: 'AI front desk rollout', brief: 'Roll out a 24/7 AI receptionist and CRM.', client: 'Lakeview Clinic', skills: ['ai-strategy', 'automation'], industry: 'healthcare', budgetUsd: 5000, weeks: 4, roles: [...roles] }, ADMIN);
net = await loadNetwork(store, NET);
const openMatch = net.matches.find((m) => m.requestId === open.id)!;
await decideMatch(store, NET, openMatch.id, { approve: true }, ADMIN);
await sendOffers(store, NET, openMatch.id, ADMIN);
// A third request whose proposed team waits for a person.
await createRequest(store, NET, { title: 'Sales agent pilot', brief: 'Qualify inbound leads with an AI agent.', client: 'Harbor Fitness', skills: ['crm'], industry: 'healthcare', budgetUsd: 3000, weeks: 2, roles: [{ role: 'lead', count: 1, hoursPerWeek: 8 }] }, ADMIN);

// Ben asks to run his own business on sixxab.ai (he delivered the intake project), waiting for a person.
await requestVenture(store, NET, 'm2', { businessName: 'Ortiz AI Studio', summary: 'AI automation for dental and clinic front offices in Texas.', acceptTerms: true });

// Consulting leads: two deals from sixxab.ai channels, one opened and offered to Asha, one still in the CRM queue, and a
// client Ben brought in himself.
await setMemberStatus(store, NET, 'u1', { certification: 'practitioner' }, ADMIN);
await upsertContact(store, NET, { name: 'Maria Lopez', company: 'Corner Bakery', email: 'maria@example.com', phone: '+1 214 555 0100', source: 'whatsapp', value: 6000, niche: 'Retail bakery', painPoints: 'Orders come in by WhatsApp and phone and get lost.', address: 'Dallas, TX' }, ADMIN);
await upsertContact(store, NET, { name: 'Sam Lee', company: 'Lone Star Law', email: 'sam@example.com', source: 'phone', value: 20000, niche: 'Legal', painPoints: 'Wants an AI intake line for new clients.', address: 'Austin, TX' }, ADMIN);
const bakery = (await loadCrm(store, NET)).contacts.find((c) => c.company === 'Corner Bakery')!;
const bakeryLead = await openLead(store, NET, { ...leadDraftFromDeal(bakery), industry: 'retail' }, ADMIN);
await assignLead(store, NET, bakeryLead.id, { memberId: 'u1' }, ADMIN);
await submitMemberLead(store, NET, 'm2', { client: 'Pune Bakers', contact: 'Anil', contactEmail: 'anil@example.com', budgetUsd: 4000, industry: 'retail', region: 'IN', objective: 'cost', summary: 'Wants to cut ordering waste across two shops.' });

// The growth engine: Asha runs Oak Plumbing, writes the assessment, the client signs the balanced option with the Run
// retainer, a person countersigns, the team is staffed and the first milestone is billed (manually), delivered, signed off
// and paid out. A walk-in assessment waits for its proposal.
const AREAS = {
  business: 'A plumbing company with three crews in Dallas, growing by referrals.',
  technology: 'A booking system, Google Workspace and a phone line with voicemail.',
  spending: 'About $1,000 a month on software and a part-time answering service.',
  process: 'Dispatchers call back missed calls the next morning by hand.',
  people: 'Two dispatchers, open to new tools if training is short.',
};
const oak = await openLead(store, NET, { client: 'Oak Plumbing', contact: 'Jane Oak', contactEmail: 'oak@example.com', channel: 'website', objective: 'automation', summary: 'Missed calls after hours.', budgetUsd: 8000, industry: 'home-services', region: 'US' }, ADMIN);
await assignLead(store, NET, oak.id, { memberId: 'u1' }, ADMIN);
await replyToLead(store, NET, 'u1', oak.id, true, '');
await updateLead(store, NET, 'u1', oak.id, 'contacted', '');
const oakA = await submitAssessment(store, NET, { leadId: oak.id, areas: AREAS, goal: 'Answer every call, day and night.', numbers: { manualHoursPerWeek: 40, hourlyCost: 35, monthlyToolSpend: 1000, teamSize: 8, sites: 3 } }, 'u1', 'u1');
const oakP = await buildProposal(store, NET, oakA.id, ADMIN, 85);
await sendProposal(store, NET, oakP.id, ADMIN);
await signProposal(store, NET, oakP.token, { optionId: 'balanced', retainer: true, name: 'Jane Oak', title: 'Owner', email: 'oak@example.com', agree: true });
const { requestId: oakReq, milestones: oakMs } = await countersignProposal(store, NET, oakP.id, ADMIN);
net = await loadNetwork(store, NET);
const oakMatch = net.matches.find((m) => m.requestId === oakReq);
if (oakMatch) {
  await decideMatch(store, NET, oakMatch.id, { approve: true }, ADMIN);
  await sendOffers(store, NET, oakMatch.id, ADMIN);
  net = await loadNetwork(store, NET);
  for (const o of net.offers.filter((x) => x.requestId === oakReq)) await replyToOffer(store, NET, o.memberId, o.id, true);
}
await invoiceMilestone(store, NET, oakMs[0].id, 'manual', ADMIN, { env: {}, origin: 'https://cxo.sixxab.com' });
await recordMilestonePayment(store, NET, oakMs[0].id, 'WIRE-1001', ADMIN);
await deliverMilestone(store, NET, oakMs[0].id, 'Call flows mapped and approved.', ADMIN, null);
await reviewMilestone(store, NET, oakMs[0].id, { accept: true, note: 'Clean hand-off', overrunPct: 0 }, ADMIN);
await prepareMilestonePayout(store, NET, oakMs[0].id, ADMIN, 85);
await submitAssessment(store, NET, { client: 'Nashik Store', contact: 'Priya', region: 'IN', industry: 'retail', objective: 'cost', areas: AREAS, numbers: { manualHoursPerWeek: 30, hourlyCost: 500, monthlyToolSpend: 20_000, teamSize: 6, sites: 1 } }, ADMIN, null);
// The league and school: Asha asks for a plan, appeals a rating, lists an agent and enrols in the Lead track; a case is published.
await requestPlan(store, NET, 'u1', 'Faster first drafts for proposals');
await fileAppeal(store, NET, 'u1', 'Rating on the intake project', 'The client rated the wrong milestone.');
await listAgent(store, NET, 'u1', { name: 'Dental intake checker', summary: 'Checks new-patient forms for missing insurance details before the visit.' });
await enrollSchool(store, NET, 'u1', 'lead', 20);
await publishCase(store, NET, { requestId: done.id, title: 'Intake forms without the back-and-forth', problem: 'A clinic lost hours a week chasing incomplete intake forms.', approach: 'An agent checks each form and asks the patient for what is missing.', result: 'Forms arrive complete before the visit.', authorId: 'm2', clientAgreed: true }, ADMIN);

net = await loadNetwork(store, NET);
const { desk } = await loadNetworkAndDesk(store, NET);
const all = await loadEverything(store, NET);
const crm = await loadCrm(store, NET);
const dir = new URL('./', import.meta.url);
const write = (name: string, value: unknown) => fs.writeFileSync(new URL(name, dir), `${JSON.stringify(value, null, 2)}\n`);
write('cxo-member.json', { open: true, admin: false, vocab, me: memberView(net, 'u1'), leads: memberLeads(net, desk, 'u1'), work: memberWork(net, desk, all.engine, 'u1'), league: memberLeague(all, 'u1') });
write('cxo-new.json', { open: true, admin: false, vocab, me: memberView(net, 'nobody'), leads: null, work: null, league: null });
write('cxo-admin.json', { open: true, admin: true, vocab, network: net, draft: null, desk: adminDesk(net, desk, crm), inrPerUsd: 85, engine: engineDesk(net, desk, all.engine, {}), league: adminLeague(all), alerts: { applicationEmail: false } });
write('cxo-proposal.json', { proposal: clientProposal(all.engine, oakP.token) });
console.log('members', net.members.length, 'requests', net.requests.map((r) => r.status).join(','), 'payouts', net.payouts.map((p) => p.status).join(','), 'u1 offers', memberView(net, 'u1').offers.map((o) => o.status).join(','), 'leads', desk.leads.map((l) => `${l.client}:${l.status}`).join(','));
