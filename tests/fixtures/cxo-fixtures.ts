// Builds the CxO Network payloads the browser checks use, from the real network module, so the fixtures match what
// /api/network returns. Regenerate after changing core/network.ts or core/consulting.ts: node --import tsx tests/fixtures/cxo-fixtures.ts
import fs from 'node:fs';
import { MemoryStore } from '../../core/store.js';
import {
  CERTIFICATIONS, CREDIT_KINDS, MATCH_WEIGHTS, MONTHLY_CREDIT_CAP, NETWORK_INDUSTRIES, NETWORK_SKILLS, POOL_SHARES, ROLES, ROLE_LABEL, SENIORITIES, SENIORITY_LABEL, TAKE_RATES,
  createRequest, decideMatch, grantCredits, loadNetwork, memberView, preparePayout, replyToOffer, requestVenture, saveMember, sendOffers, setMemberStatus, setRequestStatus,
} from '../../core/network.js';
import { LEAD_VOCAB, adminDesk, assignLead, loadNetworkAndDesk, memberLeads, openLead, leadDraftFromDeal, submitMemberLead } from '../../core/consulting.js';
import { loadCrm, upsertContact } from '../../core/crm.js';

const NET = 'org-network';
const ADMIN = 'owner@example.com';
const vocab = {
  skills: NETWORK_SKILLS, industries: NETWORK_INDUSTRIES, seniorities: SENIORITIES.map((id) => ({ id, label: SENIORITY_LABEL[id] })),
  roles: ROLES.map((id) => ({ id, label: ROLE_LABEL[id] })), certifications: CERTIFICATIONS, creditKinds: CREDIT_KINDS,
  takeRates: TAKE_RATES, poolShares: POOL_SHARES, weights: MATCH_WEIGHTS, monthlyCreditCap: MONTHLY_CREDIT_CAP, leads: LEAD_VOCAB,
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

net = await loadNetwork(store, NET);
const { desk } = await loadNetworkAndDesk(store, NET);
const crm = await loadCrm(store, NET);
const dir = new URL('./', import.meta.url);
const write = (name: string, value: unknown) => fs.writeFileSync(new URL(name, dir), `${JSON.stringify(value, null, 2)}\n`);
write('cxo-member.json', { open: true, admin: false, vocab, me: memberView(net, 'u1'), leads: memberLeads(net, desk, 'u1') });
write('cxo-new.json', { open: true, admin: false, vocab, me: memberView(net, 'nobody'), leads: null });
write('cxo-admin.json', { open: true, admin: true, vocab, network: net, draft: null, desk: adminDesk(net, desk, crm), inrPerUsd: 85 });
console.log('members', net.members.length, 'requests', net.requests.map((r) => r.status).join(','), 'payouts', net.payouts.map((p) => p.status).join(','), 'u1 offers', memberView(net, 'u1').offers.map((o) => o.status).join(','), 'leads', desk.leads.map((l) => `${l.client}:${l.status}`).join(','));
