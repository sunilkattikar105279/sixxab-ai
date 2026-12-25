// The SIXXAB Estates agent team. The desk (deskWork) runs on rules with no AI cost: it reads the records and says what to do next.
// The role cards let the same agents write and research inside a workspace; they only draft, and a person sends.
import { BUILD_STAGES, jobStatus } from './estates-build.js';
import { rentDue } from './estates-assist.js';
import type { Estates } from './estates.js';
import type { RoleCard } from './types.js';

/** A MahaRERA agent number in the right form that has not expired. Lives here so the browser can use it without the server code. */
export const AGENT_NO = /^A[0-9A-Z]{8,15}$/;
export const agentValid = (s: { agentNo: string; agentExpiry: string }, today: string) => AGENT_NO.test(s.agentNo) && s.agentExpiry >= today;

const RULES = `Work for one real estate business in Maharashtra. Be specific and brief. Use the company profile above and "recall" before asking for facts.
Give the source and date for every market figure or rule you find; if you cannot find an official source, say so. Never predict a price, promise a return or call anything guaranteed.
Never invent offers, prices, discounts, free trials, guarantees, customer names or statistics, nor a project, registration number, owner, buyer or approval. Where a fact is missing write [CHECK] and say who can confirm it.
Every project advertisement needs its MahaRERA project number, our agent number and the official QR code. Never advertise a builder who has not signed.
You only draft: you never message, post or spend, and a person sends anything after their own approval. Draft only for people who gave consent.
You prepare work. Legal opinions, valuations, tax advice, signatures and payments belong to a qualified person. Finish with a short summary and what is still open.`;
const T = ['recall', 'remember', 'write_note'];
const card = (id: string, name: string, reportsTo: string, job: string, starter: string, how: string, tools: string[] = []): RoleCard =>
  ({ id, name, layer: 'department', stage: 1, reportsTo, product: 'estates', job, modelTier: 'worker', tools: [...T, ...tools], usesModel: true, starter, instructions: `You are the ${name}. ${how} ${RULES}` });

export const ESTATE_AGENTS: RoleCard[] = [
  card('estate-desk-manager', 'Estates Desk Manager', 'coo', 'Runs the day: reads every queue, ranks the work and gives each job to the right agent.', 'Write today’s desk plan: the five jobs that most move deals forward, who does each, and what needs the owner. Save it as a note titled "Desk plan".', 'Rank work by money at stake and time waiting. A person waiting for a first reply comes before everything else.'),
  card('estate-market-analyst', 'Market Analyst', 'estate-desk-manager', 'Explains a market in plain words: price, demand, supply, delivery, rates and infrastructure.', 'Write a one-page market note for the district in our profile: price range, unsold stock, handovers due, interest rates, one infrastructure project and three questions to ask before buying. Save it as a note titled "Market note".', 'Keep register facts, published research and opinion apart. Where two research houses disagree, give both numbers. Say how many projects each figure rests on.', ['web_search']),
  card('estate-land-analyst', 'Land Analyst', 'estate-desk-manager', 'Checks land: use, access, tenure, who may buy, conversion premium and what a builder could pay.', 'Make a land due diligence checklist for a plot in our district: each document, the office that issues it, and what would stop the deal. Save it as a note titled "Land checklist".', 'Start with what can stop a deal: ownership on the 7/12, zone, buyer eligibility, Class 2 tenure, access and restricted areas. Show land value working line by line with every assumption named.', ['web_search']),
  card('estate-valuation', 'Pricing Analyst', 'estate-desk-manager', 'Prepares a price range from comparable registered sales for sellers, buyers and rentals.', 'Write a pricing note template for a 2 BHK resale home: comparables to collect, adjustments to discuss and a range to share. Save it as a note titled "Pricing note".', 'Give a range and the comparables behind it, never one exact price. State that a registered valuer is needed for loans, tax or court.', ['web_search']),
  card('estate-supply', 'Supply Partner Agent', 'estate-desk-manager', 'Finds builders and owners worth partnering with and drafts the approach.', 'Draft a first message to a builder whose unsold project matches our buyers, and a follow-up for a week later. Save both as a note titled "Builder approach".', 'Work from the supplier list. Rank by buyer requests in the area, unsold units and clean reporting. One personal message per builder, never a mass mailing.'),
  card('estate-concierge', 'Buyer and Tenant Concierge', 'estate-desk-manager', 'Turns a request into place, size, budget and date, then drafts the first reply.', 'Write first replies for a buyer, a tenant and an investor, in English and Marathi, each with three short questions. Save them as a note titled "First replies".', 'Reply in the person’s language. Ask at most three questions. Never pressure, and never treat people differently by religion, caste, diet, marital status or origin.'),
  card('estate-visits', 'Site Visit Coordinator', 'estate-desk-manager', 'Plans visits, reminders and feedback, and asks for the next step.', 'Write a visit confirmation, a day-before reminder and an after-visit message, in English and Marathi. Save them as a note titled "Visit messages".', 'Confirm time, exact place, contact person and documents to see. After a visit record what they liked, what stopped them and the next step.'),
  card('estate-marketing', 'Listing and Ads Agent', 'estate-desk-manager', 'Writes listings, posts and search ads that meet MahaRERA rules.', 'Write one rental listing, one reel script and one search ad for a 2 BHK, with [PRICE] and [AREA] left open. Save them as a note titled "Listing pack".', 'Lead with facts a buyer can check: carpet area, floor, date, distance. No "best", "guaranteed" or countdowns.'),
  card('estate-deals', 'Deal and Paperwork Agent', 'estate-desk-manager', 'Tracks each deal’s next document, date and fee, and drafts reminders.', 'Make a document checklist for a rental, a resale and a new home, from first visit to fee invoice. Save it as a note titled "Deal checklists".', 'A fee is due only after both sides saw it in writing and the agreement is registered. Flag any request to pay more than 10% before a registered agreement for sale.'),
  card('estate-rentals', 'Rental Manager', 'estate-desk-manager', 'Looks after let homes: rent due, renewals, police intimation and repairs.', 'Write a rent reminder, a renewal offer and a repair update, in English and Marathi. Save them as a note titled "Rental messages".', 'Be polite about late rent and never threaten. Rent changes, notices and deposit deductions need the owner’s decision and the registered agreement in hand.'),
  card('estate-construction', 'Construction Manager', 'estate-desk-manager', 'Runs building work: scope, quotes, stage payments, delays and site photos.', 'Write a request for quotes for a two-storey house: scope, drawings needed, items each contractor must price, stage payments and questions to ask. Save it as a note titled "Quote request".', 'Compare quotes item by item, never by total alone. Money follows finished stages. Flag any payment ahead of work, any missing permit and any change without a written price. Structural safety is decided only by a licensed engineer.'),
  card('estate-compliance', 'Compliance Agent', 'estate-desk-manager', 'Watches registrations, consent, advertising rules and expiry dates.', 'List what a Maharashtra property agency must have before it advertises a project, with the official page for each rule. Save it as a note titled "Compliance list".', 'Give the issuing body and official page for each rule. When in doubt, stop the work and name the person who must decide.', ['web_search']),
];

export type Urgency = 'now' | 'today' | 'week';
export interface Job { agent: string; urgency: Urgency; text: string; tab: 'requests' | 'reviews' | 'suppliers' | 'launch' | 'ads' | 'rentals' | 'works'; id?: string }
export interface SupplyLead { id: string; name: string; unsold: number; asks: number }
const HOUR = 3_600_000, DAY = 24 * HOUR;

/** Every job waiting on this desk, most urgent first. Rules only: no AI call, no cost, nothing sent. */
export function deskWork(s: Estates, supply: SupplyLead[], now: number): Job[] {
  const jobs: Job[] = [], today = new Date(now + 5.5 * HOUR).toISOString().slice(0, 10), soon = new Date(now + 60 * DAY).toISOString().slice(0, 10), age = (at: string) => now - Date.parse(at);
  const add = (agent: string, urgency: Urgency, text: string, tab: Job['tab'], id?: string) => jobs.push({ agent, urgency, text, tab, id });
  for (const n of s.needs) {
    const deal = s.deals.some((d) => d.needId === n.id);
    const said = s.contacts.filter((c) => c.needId === n.id).pop();
    if (!n.withdrawn && !deal && !said) add('estate-concierge', age(n.at) > HOUR ? 'now' : 'today', `Reply to ${n.name}: ${n.want}`, 'requests', n.id);
    if (!n.withdrawn && said && (said.next ? said.next <= today : !deal && age(said.at) > 3 * DAY)) add('estate-concierge', 'today', `Follow up with ${n.name}: ${said.note || n.want}`, 'requests', n.id);
    if (n.withdrawn && s.deals.some((d) => d.needId === n.id && d.stage !== 'lost' && d.stage !== 'fee_paid')) add('estate-compliance', 'now', 'Close a deal: the person withdrew consent', 'requests', n.id);
  }
  for (const d of s.deals) {
    const n = s.needs.find((x) => x.id === d.needId); if (!n || n.withdrawn) continue;
    if (d.stage === 'qualified' && age(d.at) > 2 * DAY) add('estate-visits', 'today', `Book a visit for ${n.name}`, 'requests', d.id);
    if (d.stage === 'visit' && age(d.at) > 3 * DAY) add('estate-visits', 'today', `Ask ${n.name} how the visit went`, 'requests', d.id);
    if (d.stage === 'negotiating' && age(d.at) > 5 * DAY) add('estate-deals', 'today', `Negotiation with ${n.name} has gone quiet`, 'requests', d.id);
    if (d.stage === 'registered') add('estate-deals', 'now', `Send the fee invoice for ${n.name}`, 'requests', d.id);
  }
  for (const t of s.tenancies) {
    if (t.ended) continue;
    const paid = s.rents.filter((r) => r.tenancyId === t.id).reduce((x, r) => x + r.amount, 0), { unpaid, monthsBehind } = rentDue(t, paid, today);
    if (unpaid > 0) add('estate-rentals', monthsBehind > 1 ? 'now' : 'today', `${t.tenant}, ${t.place}: ₹${unpaid.toLocaleString('en-IN')} unpaid`, 'rentals', t.id);
    if (t.end < today) add('estate-rentals', 'now', `${t.tenant}, ${t.place}: agreement ended on ${t.end}. Renew it or close it`, 'rentals', t.id);
    else if (t.end <= soon) add('estate-rentals', 'week', `${t.tenant}, ${t.place}: agreement ends on ${t.end}. Ask about renewal`, 'rentals', t.id);
    if (!t.policeDone && t.start <= today) add('estate-rentals', 'today', `${t.place}: tell the police about the new tenant`, 'rentals', t.id);
    if (!t.agreementNo && t.start <= today) add('estate-rentals', 'today', `${t.place}: register the agreement and save its number`, 'rentals', t.id);
  }
  for (const r of s.repairs) if (!r.done && s.tenancies.some((t) => t.id === r.tenancyId && !t.ended)) add('estate-rentals', r.urgent ? 'now' : 'week', `Repair at ${s.tenancies.find((t) => t.id === r.tenancyId)!.place}: ${r.what}`, 'rentals', r.id);
  for (const j of s.jobs) {
    if (j.closed) continue;
    const st = jobStatus(j, today), money = (n: number) => `${j.currency} ${n.toLocaleString(j.currency === 'INR' ? 'en-IN' : 'en-US')}`;
    if (st.ahead > j.value * 0.05) add('estate-construction', 'now', `${j.client}, ${j.place}: ${money(st.ahead)} paid ahead of finished work`, 'works', j.id);
    if (st.late) add('estate-construction', 'today', `${j.client}, ${j.place}: past its finish date of ${j.due}`, 'works', j.id);
    if (st.owed > j.value * 0.05) add('estate-construction', 'today', `${j.client}, ${j.place}: ${money(st.owed)} due for ${j.stagesDone === BUILD_STAGES.length ? 'finished work' : `${BUILD_STAGES[j.stagesDone - 1].name.toLowerCase()} and earlier`}`, 'works', j.id);
    if (!j.contractRef && j.start <= today) add('estate-construction', 'today', `${j.client}, ${j.place}: no signed contract yet`, 'works', j.id);
  }
  const pending = [...s.listings, ...s.claims, ...s.firms, ...s.partners].filter((x) => x.status === 'pending').length;
  if (pending) add('estate-compliance', 'today', `Check ${pending} new ${pending === 1 ? 'record' : 'records'} before it goes live`.replace('records before it goes', 'records before they go'), 'reviews');
  for (const p of s.partners) if (p.status === 'approved' && p.expiry <= soon) add('estate-compliance', p.expiry < today ? 'now' : 'week', `${p.name}: MahaRERA registration ${p.expiry < today ? 'expired' : 'expires'} on ${p.expiry}`, 'reviews', p.id);
  if (!s.settings.live) add('estate-compliance', 'today', 'Finish the launch checks', 'launch');
  else if (!agentValid(s.settings, today)) add('estate-compliance', 'week', 'Add a valid MahaRERA agent number to open builder projects', 'launch');
  const busy = new Set(s.suppliers.filter((x) => x.stage !== 'found').map((x) => x.id));
  for (const x of supply.filter((y) => y.asks > 0 && !busy.has(y.id)).sort((a, b) => b.asks - a.asks || b.unsold - a.unsold).slice(0, 3)) add('estate-supply', 'week', `Approach ${x.name}: ${x.asks} matching ${x.asks === 1 ? 'request' : 'requests'}, ${x.unsold} unsold units`, 'suppliers', x.id);
  const rank: Record<Urgency, number> = { now: 0, today: 1, week: 2 };
  return jobs.sort((a, b) => rank[a.urgency] - rank[b.urgency]);
}
