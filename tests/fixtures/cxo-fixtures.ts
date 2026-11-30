// Builds the CxO Network payloads the browser checks use, from the real network module, so the fixtures match what
// /api/network returns. Regenerate after changing core/network.ts: node --import tsx tests/fixtures/cxo-fixtures.ts
import fs from 'node:fs';
import { MemoryStore } from '../../core/store.js';
import {
  CERTIFICATIONS, CREDIT_KINDS, MATCH_WEIGHTS, MONTHLY_CREDIT_CAP, NETWORK_INDUSTRIES, NETWORK_SKILLS, POOL_SHARES, ROLES, ROLE_LABEL, SENIORITIES, SENIORITY_LABEL, TAKE_RATES,
  createRequest, decideMatch, grantCredits, loadNetwork, memberView, preparePayout, replyToOffer, saveMember, sendOffers, setMemberStatus, setRequestStatus,
} from '../../core/network.js';

const NET = 'org-network';
const ADMIN = 'owner@example.com';
const vocab = {
  skills: NETWORK_SKILLS, industries: NETWORK_INDUSTRIES, seniorities: SENIORITIES.map((id) => ({ id, label: SENIORITY_LABEL[id] })),
  roles: ROLES.map((id) => ({ id, label: ROLE_LABEL[id] })), certifications: CERTIFICATIONS, creditKinds: CREDIT_KINDS,
  takeRates: TAKE_RATES, poolShares: POOL_SHARES, weights: MATCH_WEIGHTS, monthlyCreditCap: MONTHLY_CREDIT_CAP,
};

const store = new MemoryStore();
const people: [string, string, string, string][] = [
  ['u1', 'Asha Rao', 'cxo', 'US'], ['m2', 'Ben Ortiz', 'senior', 'US'], ['m3', 'Chitra Nair', 'associate', 'IN'], ['m4', 'Dev Mehta', 'associate', 'IN'],
];
for (const [id, name, seniority, country] of people) {
  await saveMember(store, NET, id, `${id}@example.com`, { name, seniority, skills: ['ai-strategy', 'automation', 'crm'], industries: ['healthcare'], hoursPerWeek: 25, hourlyRateUsd: 40, country, payoutCurrency: country === 'IN' ? 'INR' : 'USD' });
  await setMemberStatus(store, NET, id, { status: 'active', certification: 'foundation' }, ADMIN);
}
await saveMember(store, NET, 'm5', 'm5@example.com', { name: 'Elena Park', seniority: 'specialist', skills: ['automation'], industries: ['retail'], hoursPerWeek: 10 });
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

net = await loadNetwork(store, NET);
const dir = new URL('./', import.meta.url);
const write = (name: string, value: unknown) => fs.writeFileSync(new URL(name, dir), `${JSON.stringify(value, null, 2)}\n`);
write('cxo-member.json', { open: true, admin: false, vocab, me: memberView(net, 'u1') });
write('cxo-new.json', { open: true, admin: false, vocab, me: memberView(net, 'nobody') });
write('cxo-admin.json', { open: true, admin: true, vocab, network: net, draft: null, inrPerUsd: 85 });
console.log('members', net.members.length, 'requests', net.requests.map((r) => r.status).join(','), 'payouts', net.payouts.map((p) => p.status).join(','), 'u1 offers', memberView(net, 'u1').offers.map((o) => o.status).join(','));
