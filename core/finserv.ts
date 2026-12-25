// SIXXAB Finserv rules: country packs, loan sums, the advert checker, the agent team, the work queue and the money sums.
// No page code here, so the same file can run on the server, where the gates must live.

export type Access = 'yes' | 'lic' | 'ask' | 'no';
export type Stream = 'desk' | 'vendor' | 'promo' | 'loan' | 'cover' | 'borrower' | 'leads';
export type Team = 'run' | 'people' | 'grow' | 'supply' | 'trust';
export type Goal = 'loan' | 'cover' | 'know';
export type Gates = Record<string, boolean | undefined>;
export interface Country { id: string; n: string; cur: string; loc: string; wave: number; src: SourceId[]; can: Record<Stream, Access>; rule: string }
export interface Offer { s: string; rate: number; fee: number; other: number }
export interface PricedOffer extends Offer { fees: number; pay: number; total: number; cost: number; apr: number }
export type SortKey = 'apr' | 'pay' | 'cost';
export interface AdContext { kind?: string; firm?: string; reg?: string; ai?: boolean }
export interface AdIssue { word: string; say: string; ref: string }
export interface PostFacts { goal: Goal; name: string; product: string; firm: string; rate: string; apr: string; fee: string; facts: string; reg: string; address: string; phone: string; hours: string }
export interface Agent { id: string; team: Team; name: string; does: string; never: string; level: 1 | 2 | 3; ask: string }
export interface Job { agent: string; when: number; text: string; to: string }
export interface Records {
  enquiries: { need: string; city: string; hours: number; stage: string }[];
  files: { who: string; missing: string[]; days: number }[];
  policies: { who: string; kind: string; days: number }[];
  rfqs: { what: string; stage: string; quotes: unknown[] }[];
  posts: ({ title: string; text: string; status: string } & AdContext)[];
  leads: { name: string; stage: string }[];
  gates: Record<string, Gates | undefined>;
}
export interface Plan { advisers: number; adviserPrice: number; banks: number; bankPrice: number; promos: number; promoPrice: number; vendorSales: number; vendorPct: number; partnerPct: number; loans: number; loanPct: number; premium: number; coverPct: number }
type SourceId = 'rbi' | 'conduct' | 's41' | 'lead' | 'broker' | 'paper' | 'cfpb' | 'uae' | 'sg';

export const SRC: Record<SourceId, [string, string]> = {
  rbi: ['RBI Digital Lending Directions, 2025', 'https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12848'],
  conduct: ['RBI sales conduct rules, June 2026 (law firm note)', 'https://vinodkothari.com/wp-content/uploads/2026/06/From-Consent-to-Compensation_-RBIs-Draft-Directions-for-REs-on-Sales-Practices.pdf'],
  s41: ['Insurance Act 1938, section 41', 'https://future.indiankanoon.org/doc/1332998'],
  lead: ['IRDAI order on paid leads from unlicensed firms', 'https://taxguru.in/?p=777597'],
  broker: ['IRDAI broker rules, 2026 (summary)', 'https://policyiq.in/blog/insurance-broking/irdai-2026-rules-for-insurance-brokers/'],
  paper: ['IRDAI distribution paper, September 2026 (law firm note)', 'https://www.khaitanco.com/sites/default/files/2026-09/Insurance_IRDA_Distribution%20Reforms_29%20September%202026_ergo.pdf'],
  cfpb: ['US Regulation X, 1024.14', 'https://www.consumerfinance.gov/rules-policy/regulations/1024/14/'],
  uae: ['UAE government guide to insurance', 'https://u.ae/en/information-and-services/finance-and-investment/insurance'],
  sg: ['Singapore insurance distribution guide', 'https://resourcehub.bakermckenzie.com/en/resources/asia-pacific-insurance/asia-pacific/singapore/topics/guide-for-insurance-sales-advisory-and-distribution'],
};

// yes = open, lic = needs a licence or a signed agreement first, ask = a local lawyer must confirm, no = barred.
export const COUNTRIES: Country[] = [
  { id: 'in', n: 'India', cur: '₹', loc: 'en-IN', wave: 1, src: ['rbi', 'conduct', 's41', 'lead', 'broker', 'paper'],
    can: { desk: 'yes', vendor: 'yes', promo: 'ask', loan: 'lic', cover: 'lic', borrower: 'no', leads: 'no' },
    rule: 'The bank or NBFC pays the platform. The platform may not charge the borrower or touch loan money, and must show every matching offer the same way. Insurance may be sold only by someone registered with IRDAI, and no part of the commission may go back to the buyer.' },
  { id: 'us', n: 'United States', cur: '$', loc: 'en-US', wave: 2, src: ['cfpb'],
    can: { desk: 'yes', vendor: 'yes', promo: 'ask', loan: 'ask', cover: 'lic', borrower: 'ask', leads: 'ask' },
    rule: 'Referral fees on home loans covered by the federal settlement law are barred. Insurance is licensed state by state. Other loans need a state-by-state check.' },
  { id: 'ae', n: 'United Arab Emirates', cur: 'AED ', loc: 'en-AE', wave: 2, src: ['uae'],
    can: { desk: 'yes', vendor: 'ask', promo: 'ask', loan: 'ask', cover: 'lic', borrower: 'ask', leads: 'ask' },
    rule: 'The central bank registers insurance comparison websites. They work through a licensed broker and may not deal with the customer directly.' },
  { id: 'sg', n: 'Singapore', cur: 'S$', loc: 'en-SG', wave: 3, src: ['sg'],
    can: { desk: 'yes', vendor: 'ask', promo: 'ask', loan: 'ask', cover: 'lic', borrower: 'ask', leads: 'ask' },
    rule: 'Anyone who sells or advises on life products needs a financial adviser licence or an exemption from the regulator. Brokers register separately.' },
  { id: 'gb', n: 'United Kingdom', cur: '£', loc: 'en-GB', wave: 3, src: [],
    can: { desk: 'yes', vendor: 'ask', promo: 'ask', loan: 'ask', cover: 'ask', borrower: 'ask', leads: 'ask' },
    rule: 'Not checked against a source yet. Expect to need authorisation from the Financial Conduct Authority before introducing anyone to a lender or an insurer.' },
];
export const country = (id: string): Country => COUNTRIES.find((c) => c.id === id) ?? COUNTRIES[0]!;
export const STREAMS: [Stream, string, string][] = [
  ['desk', 'Software desks', 'A flat monthly price for advisers, branches and co-operative banks. Never priced per customer.'],
  ['vendor', 'Vendor marketplace', 'The vendor pays 5 to 10% on software, security audits, machines and services sold to a bank.'],
  ['promo', 'Checked marketing', 'A flat monthly price for factual posts that the bank or insurer approves.'],
  ['loan', 'Loan introductions', 'The bank or NBFC pays an agreed fee when a loan is disbursed, under a signed agreement.'],
  ['cover', 'Insurance commission', 'The insurer pays commission to a registered intermediary.'],
  ['leads', 'Selling insurance leads', 'A fee for each name passed on, without being registered.'],
  ['borrower', 'Charging the borrower', 'A fee from the person taking the loan.'],
];
export const GATES: [string, string][] = [['law', 'Local lawyer signed off the fee model'], ['entity', 'Right company, licence or agreement in place'], ['privacy', 'Consent wording approved and data kept in the country'], ['grievance', 'A named complaints officer is shown on the site'], ['offers', 'Every offer shows lender, yearly cost and fact sheet'], ['pay', 'Payment account and tax registration ready']];
export const gateOpen = (g?: Gates): boolean => GATES.every(([k]) => g?.[k] === true);

// ---------- Loans ----------
export function emi(p: number, rate: number, months: number): number { const r = rate / 1200; return r === 0 ? p / months : p * r / (1 - (1 + r) ** -months); }
/** Yearly cost with the fees counted: the rate at which the payments repay the money actually received. */
export function apr(p: number, rate: number, months: number, fees = 0): number {
  const pay = emi(p, rate, months), got = p - fees; if (!(got > 0) || !(months > 0)) return NaN;
  let lo = 0, hi = 1; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2, pv = m === 0 ? pay * months : pay * (1 - (1 + m) ** -months) / m; if (pv > got) lo = m; else hi = m; }
  return (lo + hi) / 2 * 1200;
}
export function offer(o: Offer, p: number, months: number): PricedOffer { const fees = p * o.fee / 100 + o.other, pay = emi(p, o.rate, months); return { ...o, fees, pay, total: pay * months + fees, cost: pay * months - p + fees, apr: apr(p, o.rate, months, fees) }; }
export const SORTS: Record<SortKey, string> = { apr: 'Yearly cost, lowest first', pay: 'Monthly payment, lowest first', cost: 'Total cost, lowest first' };
/** Order depends only on the published measure, then on the name. Money paid to us is not an input. */
export const rank = (offers: Offer[], p: number, months: number, by: SortKey = 'apr'): PricedOffer[] => offers.map((o) => offer(o, p, months)).sort((a, b) => a[by] - b[by] || a.s.localeCompare(b.s));

// ---------- Advert checker ----------
const R = (id: string, re: RegExp, say: string, ref: string) => ({ id, re, say, ref });
export const AD_RULES = [
  R('sure', /\b(?:guaranteed? (?:approval|loan|returns?|sanction)|100\s?% (?:approval|safe|sanction|claim)|instant approval|approval guaranteed|no rejection|pre-?approved for (?:all|everyone))\b|हमखास|गारंटी|खात्रीशीर/i, 'Remove the promise. Only the lender or insurer decides.', 'RBI conduct rules'),
  R('nocheck', /\b(?:no (?:cibil|credit check|documents?|kyc|income proof)|without (?:cibil|documents?|kyc|income proof)|bad credit ok)\b/i, 'Remove this. A lender must check identity and the ability to repay.', 'House rule'),
  R('best', /\b(?:(?:the )?best|lowest|cheapest|no\.?\s?1|number one|most trusted|top[- ]rated)\b|सर्वोत्तम|सर्वात कमी|सबसे सस्ता|नंबर १/i, 'Remove the comparison, or show the measure and the date it was checked.', 'RBI lending rules 6(iv)'),
  R('rebate', /\b(?:cash ?back|rebate|gift|discount on premium|\d+\s?% off (?:on )?premium|commission (?:back|sharing)|share (?:my|our) commission|first premium free)\b|कमिशन परत/i, 'Remove the inducement. Giving back premium or commission can bring a fine of up to ₹10 lakh.', 'Insurance Act, section 41'),
  R('rush', /\b(?:hurry|last chance|act now|today only|ends tonight|only \d+ left|don'?t miss)\b|घाई करा|जल्दी करें/i, 'Remove the pressure.', 'RBI conduct rules'),
  R('tie', /\b(?:insurance (?:is )?(?:compulsory|mandatory|required) (?:for|with) (?:the |your |a )?loan|loan only with (?:insurance|policy)|must buy (?:a )?(?:policy|insurance))\b/i, 'Remove the tie. A loan may not be made to depend on buying cover.', 'RBI conduct rules'),
  R('safe', /\b(?:risk[- ]?free|zero risk|double your money|tax[- ]?free (?:returns?|income)|assured returns?)\b/i, 'Remove the claim about safety, tax or returns.', 'House rule'),
  R('secret', /(?<!\b(?:not|never|don['’]t)\s)\b(?:send|share|whatsapp|dm)\b[^.\n]{0,30}\b(?:aadhaa?r|pan(?: card)?|otp|cvv|pin|password)\b/i, 'Never ask for identity numbers or codes in an advert or a message.', 'House rule'),
];
export function checkAd(text: string, o: AdContext = {}): AdIssue[] {
  const t = String(text ?? ''), out: AdIssue[] = [], add = (word: string, say: string, ref: string) => out.push({ word, say, ref });
  for (const r of AD_RULES) { const m = t.match(r.re); if (m) add(m[0], r.say, r.ref); }
  if (o.kind !== 'cover' && /\d(?:\.\d+)?\s?%/.test(t) && !/\b(?:APR|yearly cost)\b|वार्षिक खर्च|सालाना लागत/i.test(t)) add('Rate shown', 'Show the yearly cost with fees (APR) beside any rate.', 'RBI lending rules 6(iii)');
  if (o.kind === 'loan' && !o.firm) add('Lender missing', 'Name the bank or NBFC that lends the money.', 'RBI lending rules 6(iii)');
  if (o.kind === 'cover' && !o.reg) add('Registration missing', 'Add the seller’s IRDAI registration number. Without one, this post may not go out.', 'IRDAI registration');
  if (o.ai && !/AI-generated|एआय|एआई/i.test(t)) add('AI text', 'Add the line “AI-generated”.', 'House rule');
  return out;
}
const L: Record<string, Record<'by' | 'cov' | 'rate' | 'apr' | 'fee' | 'ask' | 'read' | 'reg' | 'at' | 'call' | 'hrs' | 'know', string>> = {
  en: { by: 'Lender', cov: 'Insurer', rate: 'Interest', apr: 'Yearly cost with fees (APR)', fee: 'Fees', ask: 'Ask for the Key Facts Statement before you sign.', read: 'Read the policy wording before you buy.', reg: 'IRDAI registration', at: 'Address', call: 'Phone', hrs: 'Hours', know: 'Good to know' },
  mr: { by: 'कर्ज देणारी संस्था', cov: 'विमा कंपनी', rate: 'व्याज', apr: 'शुल्कासह वार्षिक खर्च (APR)', fee: 'शुल्क', ask: 'सही करण्यापूर्वी मुख्य तथ्य पत्रक (KFS) मागा.', read: 'घेण्यापूर्वी पॉलिसीच्या अटी वाचा.', reg: 'IRDAI नोंदणी', at: 'पत्ता', call: 'फोन', hrs: 'वेळ', know: 'माहिती असू द्या' },
  hi: { by: 'ऋण देने वाली संस्था', cov: 'बीमा कंपनी', rate: 'ब्याज', apr: 'शुल्क सहित सालाना लागत (APR)', fee: 'शुल्क', ask: 'हस्ताक्षर से पहले मुख्य तथ्य पत्र (KFS) माँगें।', read: 'खरीदने से पहले पॉलिसी की शर्तें पढ़ें।', reg: 'IRDAI पंजीकरण', at: 'पता', call: 'फ़ोन', hrs: 'समय', know: 'जानने योग्य बात' },
};
export const GOALS: Record<Goal, string> = { loan: 'A loan', cover: 'An insurance product', know: 'Know your rights' };
/** Posts are built from facts the business typed, not invented by AI. */
export function writePosts(f: PostFacts, lang = 'en'): Record<string, string> {
  const l = L[lang] ?? L.en!, j = (x: string[]) => x.filter(Boolean).join('\n');
  const body = f.goal === 'loan' ? [`${l.by}: ${f.firm}`, `${l.rate}: ${f.rate}`, `${l.apr}: ${f.apr}`, `${l.fee}: ${f.fee}`, l.ask] : f.goal === 'cover' ? [`${l.cov}: ${f.firm}`, f.facts, f.reg && `${l.reg}: ${f.reg}`, l.read] : [f.facts];
  const head = f.goal === 'know' ? `${l.know}: ${f.product}` : f.product, foot = [`${f.name}`, `${l.at}: ${f.address}`, `${l.call}: ${f.phone}`, `${l.hrs}: ${f.hours}`];
  return { WhatsApp: j([`*${head}*`, '', ...body, '', ...foot]), Instagram: j([head, '', ...body, '', ...foot]), 'Branch notice': j([head, ...body, ...foot]), 'Reel script, 30 seconds': j([`0 to 5 s. Show the front door. Say: “${head}.”`, `5 to 20 s. Show each fact as text. Say: “${body.filter(Boolean).join(' ')}”`, `20 to 30 s. Show the sign. Say: “${foot[0]}. ${foot[2]}.”`]) };
}

// ---------- Agents ----------
const a = (id: string, team: Team, name: string, does: string, never: string, level: 1 | 2 | 3, ask: string): Agent => ({ id, team, name, does, never, level, ask });
export const TEAMS: Record<Team, string> = { run: 'Runs the day', people: 'Helps customers', grow: 'Grows advisers and banks', supply: 'Moves vendor deals', trust: 'Keeps it safe' };
export const AGENTS: Agent[] = [
  a('director', 'run', 'Desk Director', 'Ranks every open job and hands it to the right agent.', 'Approve its own work', 3, 'Write today’s plan for a three-person launch team: five jobs, who does each, and what needs the owner.'),
  a('money', 'run', 'Fee and Ledger Agent', 'Works out vendor commission, lender invoices and partner shares.', 'Move money or invoice a borrower', 1, 'Write a one-page fee statement for a vendor who sold a security audit to a co-operative bank.'),
  a('learn', 'run', 'Learning Agent', 'Turns corrected drafts into tests and proposes better prompts.', 'Change a live prompt without a person', 1, 'List ten test cases that would prove a loan advert checker works.'),
  a('front', 'people', 'Front Desk Agent', 'Asks what a person needs, in which town and language, and drafts the reply.', 'Ask for Aadhaar, PAN, OTP or account numbers', 2, 'Write a first reply in English, Hindi and Marathi to someone asking for a loan to buy a tractor. Ask at most two questions.'),
  a('compare', 'people', 'Offer Agent', 'Puts every matching offer side by side with its yearly cost.', 'Hide an offer or rank by who pays us', 3, 'Explain in five plain lines how our loan offers are ordered and who pays us.'),
  a('papers', 'people', 'Paperwork Agent', 'Lists what a file still needs and drafts the reminder.', 'Store identity documents outside the lender’s own system', 2, 'Make a document checklist for a small shop owner asking for a ₹5 lakh working capital loan.'),
  a('renew', 'people', 'Renewal and Claims Agent', 'Reminds people of renewal dates and prepares a claim file.', 'Advise which policy to buy', 2, 'Write a claim preparation checklist for a family after a planned hospital stay under a health policy.'),
  a('find', 'grow', 'Discovery Agent', 'Loads public registers, removes duplicates and flags old records.', 'Collect private phone numbers', 3, 'Write a data quality checklist for a public list of bank branches before it goes into a directory.'),
  a('outreach', 'grow', 'Partner Agent', 'Drafts one personal approach per bank or adviser and plans the follow-up.', 'Send a mass message', 1, 'Draft a first email to the chief executive of a small urban co-operative bank in Sangli, offering a 30-day trial of the branch desk.'),
  a('promo', 'grow', 'Marketing Agent', 'Builds posts from facts the bank or insurer gave.', 'Invent a rate, a review or an approval promise', 1, 'Write three short posts that teach people how to read a loan’s Key Facts Statement.'),
  a('source', 'supply', 'Sourcing Agent', 'Finds vendors for a request and checks certificates and references.', 'Pick the winner', 2, 'Write a request for quotation for a yearly cyber security audit of a 12-branch co-operative bank.'),
  a('quote', 'supply', 'Quote Agent', 'Puts vendor quotes side by side over three years.', 'Hide our commission', 2, 'Make a scorecard to compare three core banking proposals for a small co-operative bank.'),
  a('comply', 'trust', 'Compliance Agent', 'Checks every post, fee and offer against the country pack and can stop it.', 'Be overruled by another agent', 3, 'List what a loan post must show in the chosen country, and mark anything you are unsure of.'),
  a('privacy', 'trust', 'Consent Agent', 'Keeps consent records, hides withdrawn people and logs who looked.', 'Send personal data out of the country', 3, 'Draft a short consent notice for a person asking us to pass their loan request to named banks.'),
  a('fraud', 'trust', 'Fraud Watch Agent', 'Spots fake lenders, copied adverts and unusual requests.', 'Accuse anyone without a person’s review', 2, 'Write a one-page guide for customers on spotting a fake loan app or a fake insurance caller.'),
];

export function workQueue(s: Records): Job[] {
  const q: Job[] = [], add = (agent: string, when: number, text: string, to: string) => q.push({ agent, when, text, to });
  for (const e of s.enquiries) if (e.stage === 'new') add('front', e.hours > 1 ? 0 : 1, `Reply to a request for ${e.need.toLowerCase()} in ${e.city}, waiting ${e.hours} h`, 'adviser');
  for (const f of s.files) if (f.missing.length) add('papers', f.days > 3 ? 0 : 1, `Ask ${f.who} for ${f.missing.length} missing paper${f.missing.length > 1 ? 's' : ''}`, 'adviser');
  for (const p of s.policies) if (p.days <= 30) add('renew', p.days <= 7 ? 0 : 1, `Remind ${p.who}: ${p.kind.toLowerCase()} renews in ${p.days} days`, 'adviser');
  for (const r of s.rfqs) { if (r.stage === 'open' && !r.quotes.length) add('source', 0, `Find vendors for ${r.what}`, 'vendor'); if (r.stage === 'open' && r.quotes.length > 1) add('quote', 1, `Compare ${r.quotes.length} quotes for ${r.what}`, 'bank'); if (r.stage === 'ordered') add('money', 1, `Invoice the commission on ${r.what}`, 'admin'); }
  for (const p of s.posts) if (p.status === 'waiting') { const b = checkAd(p.text, p).length; add('comply', b ? 0 : 1, b ? `Send back “${p.title}”: ${b} problem${b > 1 ? 's' : ''}` : `Approve “${p.title}”`, 'admin'); }
  for (const l of s.leads) if (l.stage === 'found') add('outreach', 2, `Approach ${l.name}`, 'partner');
  if (!gateOpen(s.gates.in)) add('comply', 2, 'Finish launch checks for India', 'countries');
  return q.sort((x, y) => x.when - y.when);
}

// ---------- Money. Every input is the owner's own assumption ----------
export const commission = (value: number, pct: number): number => Math.round(value * Math.min(10, Math.max(0, pct)) / 100);
export function monthly(i: Plan, open: { loan?: boolean; cover?: boolean } = {}) {
  const adviser = i.advisers * i.adviserPrice, bank = i.banks * i.bankPrice, promo = i.promos * i.promoPrice, vendor = commission(i.vendorSales, i.vendorPct);
  const loan = open.loan ? i.loans * i.loanPct / 100 : 0, cover = open.cover ? i.premium * i.coverPct / 100 : 0;
  const partner = (adviser + bank + promo) * i.partnerPct / 100;
  return { adviser, bank, promo, vendor, loan, cover, partner, net: adviser + bank + promo + vendor + loan + cover - partner };
}
