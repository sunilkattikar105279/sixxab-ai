// SIXXAB Tech rules: country packs, brief builder, proposal scoring, bench matching, claim checker, agents, queue and money sums.
// No page code here: the browser app and the server (core/tech-store.ts) share this file.
export type Can = 'yes' | 'ask' | 'no';
export interface Pack { id: string; n: string; cur: string; loc: string; match: string; wave: number; can: Record<string, Can>; src: string[]; rule: string }
export interface Quote { price: number; tax: number; weeks: number; proof: number; care: number; s?: string; own?: boolean; gap?: string; id?: string }
export interface Agent { id: string; team: string; name: string; does: string; never: string; level: number; ask: string }
export interface Job { agent: string; when: number; text: string; to: string }
export interface BriefForm { need: string; who: string; kind: number; months: number; pct: number; gov: boolean; people: Record<string, number> }
export interface QueueState {
  projects: { title: string; stage: string; gov?: boolean; proposals: unknown[]; miles?: { n: string; state: string; late: number }[] }[];
  bench: { consent: boolean; skill: string; city: string }[]; posts: { title: string; text: string; status: string }[]; leads: { name: string; stage: string }[]; gates: Record<string, Record<string, boolean>>;
}
export const SRC: Record<string, [string, string]> = {
  kick: ['US Code, title 41, chapter 87 (kickbacks)', 'https://www.govinfo.gov/content/pkg/USCODE-2016-title41/html/USCODE-2016-title41-subtitleIV-chap87.htm'],
  far: ['US contract clause on contingent fees', 'https://govinfo.gov/content/pkg/CFR-2013-title48-vol2/pdf/CFR-2013-title48-vol2-sec52-203-7.pdf'],
  tds: ['Grant Thornton on section 194O', 'https://www.grantthornton.in/en/insights/blogs/gst-and-tds-web-on-e-commerce-transactions'],
  tcs: ['Taxmann on GST collection at source', 'https://www.taxmann.com/post/blog/what-is-tcs-tax-collected-at-source-under-gst/'],
  uae: ['UAE labour ministry on employment agencies', 'https://mohre.gov.ae/en/media-center/news/24/2/2022/human-resources-and-emiratisation-regulating-the-work-of-labour-agencies-through-the-labour-market-l'],
};
// can: yes = we found no rule against it, ask = a local lawyer or accountant confirms first, no = we will not do it.
export const COUNTRIES: Pack[] = [
  { id: 'in', n: 'India', cur: '₹', loc: 'en-IN', match: 'India', wave: 1, can: { project: 'yes', desk: 'yes', promo: 'yes', software: 'yes', bench: 'ask', partner: 'yes', gov: 'no', rank: 'no' }, src: ['tds', 'tcs'],
    rule: 'A platform that helps sell services online can have to deduct income tax from the seller, and to collect GST when it takes the customer’s money. So at launch the customer pays the IT company directly and we invoice only our fee. An accountant must confirm the tax treatment first.' },
  { id: 'us', n: 'United States', cur: '$', loc: 'en-US', match: 'United States', wave: 1, can: { project: 'ask', desk: 'yes', promo: 'yes', software: 'ask', bench: 'ask', partner: 'ask', gov: 'no', rank: 'no' }, src: ['kick', 'far'],
    rule: 'Private work is open once a lawyer approves the contract. Federal work is different: a commission paid to win a government contract or subcontract can be an illegal kickback, so no success fee applies to it here.' },
  { id: 'ae', n: 'United Arab Emirates', cur: 'AED ', loc: 'en-AE', match: 'United Arab Emirates', wave: 2, can: { project: 'ask', desk: 'ask', promo: 'ask', software: 'ask', bench: 'no', partner: 'ask', gov: 'no', rank: 'no' }, src: ['uae'],
    rule: 'Supplying workers to another company needs a labour ministry licence. The bench stays closed here until SIXXAB or its partner holds one.' },
  { id: 'gb', n: 'United Kingdom', cur: '£', loc: 'en-GB', match: 'United Kingdom', wave: 2, can: { project: 'ask', desk: 'ask', promo: 'ask', software: 'ask', bench: 'ask', partner: 'ask', gov: 'no', rank: 'no' }, src: [], rule: 'We have not checked local law yet. Contractor tax status and agency rules need advice before the bench opens.' },
  { id: 'ca', n: 'Canada', cur: 'C$', loc: 'en-CA', match: 'Canada', wave: 2, can: { project: 'ask', desk: 'ask', promo: 'ask', software: 'ask', bench: 'ask', partner: 'ask', gov: 'no', rank: 'no' }, src: [], rule: 'We have not checked local law yet. Agency licensing and privacy rules differ by province.' },
  { id: 'eu', n: 'European Union', cur: '€', loc: 'en-IE', match: '', wave: 3, can: { project: 'ask', desk: 'ask', promo: 'ask', software: 'ask', bench: 'ask', partner: 'ask', gov: 'no', rank: 'no' }, src: [], rule: 'We have not checked local law yet. Each member country has its own labour rules, and engineer profiles are personal data.' },
];
export const country = (id: string): Pack => COUNTRIES.find((c) => c.id === id) ?? COUNTRIES[0];
export const STREAMS = [
  ['project', 'Project fee', 'The IT company pays 5 to 10% of each milestone after the customer has paid it. The customer sees the rate.'],
  ['desk', 'Company desk', 'A monthly price for the profile, briefs, proposals and follow-up.'],
  ['promo', 'Promotion service', 'A monthly price for case studies, posts and campaigns that pass the claim checks.'],
  ['software', 'Software sales', 'A share from the software company when a customer buys through us.'],
  ['bench', 'Bench engineers', 'A margin on each month an idle engineer works for another company. Shown to both companies.'],
  ['partner', 'Country partners', 'A local partner sells the desk and keeps a share of the software price.'],
  ['gov', 'Success fee on government work', 'A commission for helping someone win a public contract.'],
  ['rank', 'Paid ranking', 'Money to appear higher in results or match scores.'],
];
export const GATES = [['law', 'Local lawyer approved the fee and contracts'], ['tax', 'Accountant approved invoices, GST or sales tax'], ['privacy', 'Privacy notice and profile consent approved'], ['data', 'Company list loaded and spot-checked'], ['ten', 'Ten checked IT companies signed'], ['pay', 'Bank and invoicing ready']];
export const gateOpen = (g?: Record<string, boolean>): boolean => GATES.every(([k]) => g?.[k] === true);

export const KINDS = ['Custom software and apps', 'Cloud and platforms', 'AI and automation', 'Data and analytics', 'Cybersecurity', 'ERP and CRM', 'Testing and quality', 'Support and managed IT', 'Engineering and chips', 'Business process services', 'Finance and payments software', 'Sales and marketing software', 'HR and hiring software', 'Developer tools'];
const HINT: [number, RegExp][] = [[4, /secur|hack|ransom|audit|vapt|soc ?2|iso ?27001|firewall/], [5, /\berp\b|\bcrm\b|\bsap\b|salesforce|odoo|tally|dynamics|oracle/], [2, /\bai\b|chatbot|agent|automat|machine learning|\bllm\b|voice bot|copilot/], [3, /dashboard|analytic|report|data ware|\bbi\b|power bi|\bdata\b/], [1, /cloud|\baws\b|azure|gcp|migrat|kubernetes|devops|server|hosting/], [6, /test|\bqa\b|quality/], [7, /support|helpdesk|help desk|managed|maint|laptop|network/], [8, /embedded|firmware|chip|vlsi|iot|automotive/], [9, /back office|bpo|call cent|data entry/], [0, /app|website|portal|software|mobile|web/]];
export const detect = (t: string): number => HINT.find(([, r]) => r.test(String(t).toLowerCase()))?.[0] ?? 0;

// Starting assumptions for a month of one person's time in India, in rupees. They are not market data; the page lets people change them.
export const ROLES: Record<string, [string, number]> = { lead: ['Project lead', 260000], arch: ['Architect', 350000], senior: ['Senior engineer', 220000], eng: ['Engineer', 130000], design: ['Designer', 140000], test: ['Tester', 110000], data: ['Data or AI engineer', 230000], sec: ['Security analyst', 200000], sup: ['Support engineer', 80000] };
const TEAM: Record<string, number>[] = [{ lead: 1, senior: 1, eng: 2, design: 1, test: 1 }, { arch: 1, senior: 2, sup: 1 }, { lead: 1, data: 2, eng: 1, test: 1 }, { lead: 1, data: 2, eng: 1 }, { lead: 1, sec: 2 }, { lead: 1, arch: 1, senior: 2, test: 1 }, { lead: 1, test: 3 }, { lead: 1, sup: 3 }, { arch: 1, senior: 2, test: 1 }, { lead: 1, sup: 4 }, { lead: 1, senior: 2, eng: 2, test: 1 }, { lead: 1, senior: 1, eng: 2, design: 1 }, { lead: 1, senior: 1, eng: 2, design: 1 }, { arch: 1, senior: 2, eng: 1 }];
export const team = (k: number): Record<string, number> => ({ ...(TEAM[k] ?? TEAM[0]) });
export function estimate(people: Record<string, number>, months: number, rates: Record<string, number> = {}) { const base = Object.entries(people).reduce((a, [r, n]) => a + Math.max(0, n) * (rates[r] ?? ROLES[r][1]), 0) * Math.max(0, months); return { base, low: base * 0.85, high: base * 1.25 }; }
const DONE = ['The agreed screens work on a phone and a computer, and your staff have used them for a week.', 'Everything runs in your own cloud account, with a tested backup and a monthly cost report.', 'It answers a test set of 50 real questions, and a person can take over at any time.', 'Three named people use the reports weekly and the numbers match your books.', 'Every serious finding is fixed and tested again.', 'One full month closes in the new system without the old one.', 'All critical journeys run as automatic tests before each release.', 'Every ticket gets a first reply within the agreed time for a full month.', 'The prototype passes the agreed bench tests, and you hold the source files.', 'Two weeks of work meet the agreed accuracy rate.'];
export function brief(f: BriefForm): string { const k = KINDS[f.kind], ppl = Object.entries(f.people).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${ROLES[r][0].toLowerCase()}${n > 1 ? 's' : ''}`).join(', ');
  return [`${k} for ${f.who || 'our business'}`, `What we need: ${f.need || '[describe the problem in one or two sentences]'}`, `Done means: ${DONE[f.kind] ?? DONE[0]}`, `Likely team: ${ppl}, for about ${f.months} months.`, 'Please quote: total price before tax, price per milestone, start date, named team lead, and support after launch.', 'Please show: one similar project with a customer we may call.', 'Our terms: we own the code and data. Payment follows accepted milestones. No subcontracting without our written yes.', f.gov ? 'This is public sector work. No success fee or commission applies.' : `SIXXAB’s fee is ${f.pct}% of each paid milestone. The IT company pays it, and you see it here.`].join('\n\n'); }

// Proposal score out of 100. Payment to SIXXAB and "our own team" play no part.
export const priceOf = (p: Quote): number => p.price * (1 + p.tax / 100);
export function rankProposals<T extends Quote>(list: T[], w = { price: 3, speed: 2, proof: 3, care: 2 }): { p: T; i: number; score: number }[] { if (!list.length) return []; const lo = Math.min(...list.map(priceOf)), fast = Math.min(...list.map((p) => p.weeks)), pr = Math.max(1, ...list.map((p) => p.proof)), ca = Math.max(1, ...list.map((p) => p.care)), sum = w.price + w.speed + w.proof + w.care || 1;
  return list.map((p, i) => ({ p, i, score: Math.round(100 * (w.price * lo / priceOf(p) + w.speed * fast / p.weeks + w.proof * p.proof / pr + w.care * p.care / ca) / sum) })).sort((a, b) => b.score - a.score); }
export const matchBench = <T extends { consent: boolean; booked?: boolean; skill: string; rate: number; years: number; free: number }>(L: T[], f: { skill?: string; max?: number; years?: number }): T[] => L.filter((x) => x.consent && !x.booked && (!f.skill || x.skill === f.skill) && x.rate <= (f.max || Infinity) && x.years >= (f.years || 0)).sort((a, b) => a.free - b.free || a.rate - b.rate);

const R = (re: RegExp, say: string) => ({ re, say });
export const AD_RULES = [
  R(/\b(?:best|no\.?\s?1|number one|leading|top[- ]rated|world[- ]class|most trusted|unmatched)\b|सर्वोत्तम|सर्वश्रेष्ठ|नंबर १/i, 'Replace the superlative with a fact a customer can check.'),
  R(/100\s?%|\b(?:guarantee[ds]?|zero downtime|unhackable|fully secure|never fails?|bug[- ]?free)\b|हमखास|गारंटी/i, 'No one can promise this for software. State the service level you put in the contract.'),
  R(/\b(?:\d+\s?x (?:faster|roi|growth)|(?:cut|save[sd]?|reduce[sd]?) (?:costs? )?(?:by )?\d+\s?%)/i, 'Name the project, the measure and the dates, or remove the number.'),
  R(/\b(?:trusted by|our clients include|fortune 500)\b/i, 'Name a customer only with written permission.'),
  R(/\b(?:certified|official|gold|premier) partner\b/i, 'Add the vendor’s name and a link to its partner listing.'),
  R(/\b(?:replace (?:your|all) (?:staff|team|employees)|fire your)\b/i, 'Say which task the tool does, not whose job it ends.'),
  R(/\b(?:commission|kickback|finder'?s fee|cashback) (?:for|to) (?:the )?(?:buyer|manager|cto|cio|officer|it head)/i, 'Never offer money to a person who chooses the supplier.'),
];
export const checkAd = (t: unknown): { word: string; say: string }[] => AD_RULES.flatMap((r) => { const m = String(t ?? '').match(r.re); return m ? [{ word: m[0], say: r.say }] : []; });
const L: Record<string, Record<string, string>> = { en: { p: 'The problem', d: 'What we built', r: 'Result', c: 'Talk to us', j: 'Services' }, mr: { p: 'अडचण', d: 'आम्ही काय तयार केले', r: 'परिणाम', c: 'संपर्क', j: 'सेवा' }, hi: { p: 'समस्या', d: 'हमने क्या बनाया', r: 'परिणाम', c: 'संपर्क करें', j: 'सेवाएँ' } };
export function writePosts(f: Record<string, string>, lang = 'en'): Record<string, string> { const l = L[lang] ?? L.en, j = (a: string[]) => a.filter(Boolean).join('\n'), core = [`${l.p}: ${f.problem}`, `${l.d}: ${f.did}`, `${l.r}: ${f.result}`], foot = `${l.c}: ${f.contact}`;
  return { LinkedIn: j([f.title, '', ...core, '', foot]), 'Google profile': j([`${f.name}, ${f.city}.`, `${l.j}: ${f.services}`, foot]), WhatsApp: j([`*${f.title}*`, '', ...core, '', foot]), 'Case study page': j([f.title, '', l.p, f.problem, '', l.d, f.did, '', l.r, f.result, '', `${f.name}, ${f.city}`, foot]), 'Reel script, 30 seconds': j([`0 to 5 s. Show the problem on screen. Say: “${f.problem}”`, `5 to 20 s. Record the real product. Say: “${f.did}”`, `20 to 27 s. Show one number. Say: “${f.result}”`, `27 to 30 s. Show the name. Say: “${f.name}, ${f.city}.”`]) }; }

const a = (id: string, team: string, name: string, does: string, never: string, level: number, ask: string): Agent => ({ id, team, name, does, never, level, ask });
export const TEAMS: Record<string, string> = { run: 'Runs the day', buy: 'Helps customers', sell: 'Grows IT companies', people: 'Moves the bench', trust: 'Keeps it honest' };
export const AGENTS = [
  a('director', 'run', 'Desk Director', 'Ranks every open job and hands it to the right agent.', 'Approve its own work', 3, 'Plan today for a three-person launch team: five jobs, who does each, and what needs the owner.'),
  a('ledger', 'run', 'Fee and Ledger Agent', 'Works out the fee on each paid milestone and prepares the invoice.', 'Hold or move a customer’s money', 1, 'Write a one-page fee statement template for a 7% fee on a paid software milestone.'),
  a('learn', 'run', 'Learning Agent', 'Turns corrected drafts into tests and proposes better prompts.', 'Change a live prompt without a person', 1, 'List ten test cases that would prove a proposal comparison tool is fair.'),
  a('brief', 'buy', 'Brief Agent', 'Turns a plain-words problem into a brief that IT companies can price.', 'Name a preferred supplier in the brief', 2, 'A 40-person furniture maker in Pune takes orders on WhatsApp and loses some. Write a one-page brief for the software they need.'),
  a('match', 'buy', 'Match Agent', 'Shortlists companies by service, place and proof, and shows why.', 'Rank by payment', 3, 'Explain in five plain lines how a shortlist is made and what we never take money for.'),
  a('compare', 'buy', 'Proposal Agent', 'Puts proposals side by side and lists what each one leaves out.', 'Choose the winner', 2, 'List the 12 questions a non-technical owner should ask three software companies before signing.'),
  a('deliver', 'buy', 'Delivery Agent', 'Watches milestones and warns both sides before a date slips.', 'Accept a milestone for the customer', 2, 'Write a calm message to both sides about a milestone that is five days late, with three ways forward.'),
  a('find', 'sell', 'Discovery Agent', 'Loads open company lists, removes repeats and flags old records.', 'Collect private phone numbers', 3, 'Write a quality checklist for a list of IT companies before it goes into a directory.'),
  a('outreach', 'sell', 'Partner Agent', 'Drafts one personal approach per company and plans the follow-up.', 'Send a mass message', 1, 'Draft a first email inviting a 60-person IT company in Ahmedabad to list and receive briefs. Promise no amount of work.'),
  a('promo', 'sell', 'Promotion Agent', 'Builds case studies and posts from facts the company gave.', 'Invent a result, a logo or a review', 1, 'Give three post ideas for a cloud migration company, each with the proof it needs.'),
  a('bid', 'sell', 'Bid Agent', 'Reads a brief, says bid or skip, and drafts the proposal.', 'Commit to a price or a date', 1, 'Draft a proposal outline for moving 12 servers of a hospital billing system to the cloud. Mark missing facts.'),
  a('bench', 'people', 'Bench Agent', 'Matches idle engineers to open roles by skill, date and rate.', 'Show a person who has not said yes', 2, 'Write a short anonymous profile format for an engineer on the bench: what to show and what to hide.'),
  a('onboard', 'people', 'Contract Agent', 'Prepares work orders, access lists and handover checklists.', 'Sign anything', 1, 'Make a first-week checklist for an engineer joining another company’s project for three months.'),
  a('verify', 'trust', 'Verification Agent', 'Checks registration, references and certificates before a company can bid.', 'Accept a screenshot as proof', 2, 'List the checks for an Indian private limited IT company before it may bid, and where each is checked.'),
  a('comply', 'trust', 'Compliance Agent', 'Checks fees, posts and deals against the country pack and can stop them.', 'Be overruled by another agent', 3, 'List the warning signs that a deal is public sector work where no success fee may apply.'),
  a('privacy', 'trust', 'Privacy Agent', 'Keeps consent records and shows each side only what it needs.', 'Share a customer’s brief with a company that was not invited', 3, 'Draft a short consent notice for an engineer whose employer wants to list them on the bench.'),
];
export function workQueue(s: QueueState): Job[] { const q: Job[] = [], add = (agent: string, when: number, text: string, to: string) => q.push({ agent, when, text, to });
  for (const p of s.projects) { if (p.stage === 'open' && !p.proposals.length) add('match', 0, `Shortlist companies for “${p.title}”`, 'company'); if (p.stage === 'open' && p.proposals.length > 1) add('compare', 1, `Compare ${p.proposals.length} proposals for “${p.title}”`, 'buyer'); if (p.stage === 'live') for (const m of p.miles ?? []) { if (m.state === 'paid' && !p.gov) add('ledger', 0, `Invoice the fee on “${m.n}”, ${p.title}`, 'admin'); if (m.state === 'doing' && m.late > 0) add('deliver', 0, `“${m.n}” is ${m.late} days late, ${p.title}`, 'buyer'); } }
  for (const b of s.bench) if (!b.consent) add('privacy', 1, `Get consent before showing the ${b.skill} engineer in ${b.city}`, 'company');
  for (const p of s.posts) if (p.status === 'waiting') { const n = checkAd(p.text).length; add('comply', n ? 0 : 1, n ? `Send back “${p.title}”: ${n} problem${n > 1 ? 's' : ''}` : `Approve “${p.title}”`, 'admin'); }
  for (const l of s.leads) if (l.stage === 'found') add('outreach', 2, `Approach ${l.name}`, 'partner');
  for (const c of COUNTRIES) if (c.wave === 1 && !gateOpen(s.gates[c.id])) add('comply', 2, `Finish launch checks for ${c.n}`, 'countries');
  return q.sort((x, y) => x.when - y.when); }

export const fee = (value: number, pct: number, gov?: boolean): number => gov ? 0 : Math.round(value * Math.min(10, Math.max(0, pct)) / 100);
export function monthly(i: Record<string, number>) { const project = fee(i.paid * i.value, i.pct), bench = i.seats * i.rate * i.margin / 100, desk = i.firms * i.deskPrice, promo = i.firms * i.promoShare / 100 * i.promoPrice, software = i.licences * i.licPct / 100, partner = (desk + promo) * i.partnerPct / 100; return { project, bench, desk, promo, software, partner, net: project + bench + desk + promo + software - partner }; }
export function addLeads(text: unknown, have: { name: string }[]) { const seen = new Set(have.map((l) => l.name.toLowerCase())), out: { name: string; city: string }[] = []; let skipped = 0; for (const r of String(text).split(/\r?\n/)) { const [name, city = ''] = r.split(/[,;\t]/).map((x) => x.trim().slice(0, 80)); if (!name) continue; if (seen.has(name.toLowerCase())) { skipped++; continue; } seen.add(name.toLowerCase()); out.push({ name, city }); } return { out: out.slice(0, 500), skipped }; }
