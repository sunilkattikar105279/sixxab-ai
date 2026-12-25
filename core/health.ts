// SIXXAB Health rules: country packs, the advert checker, the agent team, the work queue and the money sums.
// No page code here, so the same file can run on the server, where the gates must live.
export type Can = 'yes' | 'ask' | 'no';
export type StreamId = 'supply' | 'desk' | 'promo' | 'travel' | 'partner' | 'referral';
export interface Country { id: string; n: string; cur: string; loc: string; file: string; data: string; old: string; wave: number; sos: string; can: Record<StreamId, Can>; src: string[]; rule: string }
export type Gates = Record<string, boolean | undefined>;
export interface Problem { sev: 'stop'; word: string; say: string; ref: string }
export interface AdContext { c?: string; reg?: string; ai?: unknown }
export interface PostFacts { goal: string; name: string; city: string; services: string; hours: string; address: string; phone: string; doctor?: string; qual?: string; reg?: string; fee?: string; topic?: string; note?: string }
export interface HealthAgent { id: string; team: string; name: string; does: string; never: string; level: 1 | 2 | 3; ask: string }
export interface Quote { s: string; price: number; tax: number; warranty: number; days: number; service: string }
export interface Records {
  enquiries: { id: string; need: string; city: string; hours: number; stage: string }[];
  rfqs: { id: string; what: string; stage: string; quotes: Quote[] }[];
  posts: { id: string; title: string; text: string; status: string; c?: string; reg?: string }[];
  leads: { id: string; name: string; stage: string }[];
  gates: Record<string, Gates | undefined>;
}
export interface Job { agent: string; when: 0 | 1 | 2; text: string; to: string }
export interface Assumptions { clinics: number; deskPrice: number; promoShare: number; promoPrice: number; spend: number; capture: number; pct: number; trips: number; tripFee: number; partnerPct: number }

// Each country: what we may charge for, where facts come from, and what must be true before launch.
export const SRC: Record<string, [string, string]> = {
  nmc: ['NMC advertising guidelines, 6 Oct 2026', 'https://medicaldialogues.in/pdf_upload/2026/10/07/nmc-guidelines-on-ethical-advertising-and-public-communication-478642.pdf'],
  oig: ['US OIG Advisory Opinion 26-15', 'https://oig.hhs.gov/documents/advisory-opinions/11724/AO-26-15.pdf'],
  gmc: ['GMC conflicts of interest guidance', 'https://www.gmc-uk.org/professional-standards/the-professional-standards/identifying-and-managing-conflicts-of-interest/identifying-and-managing-conflicts-of-interest'],
  on: ['Ontario Regulation 856/93', 'https://www.ontario.ca/laws/regulation/930856'],
  ae: ['UAE health advertising service', 'https://mohap.gov.ae/en/services/license-of-healthcare-advertisement-for-a-licensed-healthcare-institution-in-the-uae'],
  tele: ['Telemedicine guidelines summary', 'https://echai.ventures/startingup/sector-health/what-do-india-s-telemedicine-practice-guidelines-allow-a-health-startup-to-do'],
  mvt: ['NABH travel facilitator programme', 'https://nabh.co/medical-value-travel-facilitator-mvtf'],
};
// Status: yes = open, ask = a local lawyer must confirm first, no = barred.
export const COUNTRIES: Country[] = [
  { id: 'in', n: 'India', cur: '₹', loc: 'en-IN', file: 'in', data: 'National Hospital Directory, data.gov.in', old: 'Published 2017. Phone before you travel.', wave: 1, sos: 'Call 112 or 108 in an emergency',
    can: { referral: 'no', desk: 'ask', supply: 'yes', promo: 'ask', travel: 'ask', partner: 'yes' }, src: ['nmc', 'tele', 'mvt'],
    rule: 'Doctors may not pay or receive commissions, referral fees or lead-generation fees. Payment to a platform may not be tied to individual patients, and doctor rankings may not be sold.' },
  { id: 'us', n: 'United States', cur: '$', loc: 'en-US', file: 'us', data: 'CMS Hospital General Information', old: 'Public copy of the CMS file, October 2026 edition.', wave: 2, sos: 'Call 911 in an emergency',
    can: { referral: 'no', desk: 'ask', supply: 'ask', promo: 'ask', travel: 'ask', partner: 'ask' }, src: ['oig'],
    rule: 'Paying for referrals of federal health programme patients is a crime. In 2026 the inspector general warned that even a subscription can break the law when it buys priority access to patients.' },
  { id: 'ca', n: 'Canada', cur: 'C$', loc: 'en-CA', file: 'ca', data: 'Statistics Canada, Open Database of Healthcare Facilities', old: 'Includes nursing homes and clinics.', wave: 2, sos: 'Call 911 in an emergency',
    can: { referral: 'no', desk: 'ask', supply: 'ask', promo: 'ask', travel: 'ask', partner: 'ask' }, src: ['on'],
    rule: 'Rules differ by province. In Ontario, sharing fees with someone who referred a patient, or taking a commission for a referral, is professional misconduct.' },
  { id: 'af', n: 'Africa', cur: '$', loc: 'en-US', file: 'af', data: 'KEMRI-Wellcome Trust, Maina and others 2019', old: 'Public and non-profit hospitals only, 2019.', wave: 3, sos: 'Call your local emergency number',
    can: { referral: 'ask', desk: 'ask', supply: 'ask', promo: 'ask', travel: 'ask', partner: 'ask' }, src: [],
    rule: 'Sub-Saharan Africa is many countries, not one. We have not checked local law in any of them yet, so nothing is sold there until a local lawyer signs off.' },
  { id: 'gb', n: 'United Kingdom', cur: '£', loc: 'en-GB', file: '', data: 'To load: NHS and CQC registers', old: '', wave: 3, sos: 'Call 999 in an emergency',
    can: { referral: 'no', desk: 'ask', supply: 'ask', promo: 'ask', travel: 'ask', partner: 'ask' }, src: ['gmc'],
    rule: 'Doctors must not ask for or accept any fee, gift or incentive that may affect, or be seen to affect, how they treat or refer patients.' },
  { id: 'ae', n: 'United Arab Emirates', cur: 'AED ', loc: 'en-AE', file: '', data: 'To load: licensed facility lists', old: '', wave: 3, sos: 'Call 998 for an ambulance',
    can: { referral: 'ask', desk: 'ask', supply: 'ask', promo: 'no', travel: 'ask', partner: 'ask' }, src: ['ae'],
    rule: 'A health advert needs a licence from the health ministry before it runs. Publishing without one carries a fine, so promotion stays off here until a licence number is saved.' },
];
export const country = (id?: string): Country => COUNTRIES.find((c) => c.id === id) ?? COUNTRIES[0];
export const STREAMS: [StreamId, string, string][] = [
  ['supply', 'Supplies marketplace', 'The supplier pays 5 to 10% on equipment, consumables, furniture and services sold to a hospital. No medicines at launch.'],
  ['desk', 'Clinic desk', 'A flat monthly price for the profile, enquiries, follow-up and quotes. Never priced per patient.'],
  ['promo', 'Promotion service', 'A flat monthly price for checked, factual posts. No pay-per-lead and no paid ranking.'],
  ['travel', 'Travel care', 'A fixed service fee, shown up front and paid by the visiting patient. Nothing from the hospital.'],
  ['partner', 'Country partners', 'A local partner sells the desk and keeps a share of the software price.'],
  ['referral', 'Commission on treatment', 'A cut of a consultation, test, surgery or admission.'],
];

// Launch gates. All must be true for a country before anything goes live there.
export const GATES: [string, string][] = [['law', 'Local lawyer signed off the fee model'], ['privacy', 'Privacy notice and consent wording approved'], ['grievance', 'A named person handles complaints'], ['data', 'Facility list loaded and spot-checked'], ['ads', 'Advert rules loaded and tested'], ['pay', 'Payment account and tax registration ready']];
export const gateOpen = (g?: Gates): boolean => GATES.every(([k]) => g?.[k] === true);

// Advert checker. sev: stop = cannot be approved, fix = add something.
const R = (id: string, re: RegExp, say: string, ref: string) => ({ id, re, say, ref });
export const AD_RULES = [
  R('best', /\b(?:the\s+)?(?:best|no\.?\s?1|number one|top[- ]?(?:rated|most)?|leading|most trusted|unmatched|world[- ]class|finest)\b|सर्वोत्तम|सर्वश्रेष्ठ|नंबर १/i, 'Remove the superlative. State a fact instead, such as a service or timing.', '8.1 (iii), (ix)'),
  R('cure', /100\s?%|\b(?:guarantee[ds]?|permanent(?:ly)? cured?|sure cure|pain[- ]?free|painless|risk[- ]?free|no side effects?|success rate)\b|हमखास|गारंटी|खात्रीशीर/i, 'Remove the promise of a result.', '8.1 (iii), 8.3 (ii)'),
  R('offer', /\b(?:discount|\d+\s?% off|offer|coupon|cashback|limited[- ]time|hurry|free (?:surgery|consultation|check-?up|test)|refer (?:a|and)|gift)\b|सवलत|छूट|ऑफर/i, 'Remove the offer. You may state your normal charges.', '8.1 (x)'),
  R('story', /\b(?:testimonials?|patient (?:story|stories|says|review)|happy patients?|before (?:and|&) after|\d\s?stars?|5[- ]star|rated \d)\b/i, 'Remove patient stories, ratings and before-and-after images. Consent does not make them allowed.', '8.1 (ii), (v), 6.2'),
  R('fear', /\b(?:before it'?s too late|don'?t wait|silent killer|act now|last chance)\b/i, 'Remove the pressure. Say who the service is for and when to call.', '8.1 (i)'),
  R('fee', /\b(?:commission|referral (?:fee|bonus)|earn (?:per|for each) patient|per (?:lead|patient) (?:fee|payment))\b/i, 'Remove payment for referrals.', '8.1 (vii), (viii)'),
];
export function checkAd(text: unknown, o: AdContext = {}): Problem[] {
  const t = String(text ?? ''), out: Problem[] = [];
  for (const r of AD_RULES) { const m = t.match(r.re); if (m) out.push({ sev: 'stop', word: m[0], say: r.say, ref: r.ref }); }
  if (/\bdr\.?\s+[a-z]|डॉ/i.test(t) && !o.reg) out.push({ sev: 'stop', word: 'Doctor named', say: 'Add the doctor’s qualification and registration number.', ref: '3.2' });
  if (o.ai && !/AI-generated|एआय|एआई/i.test(t)) out.push({ sev: 'stop', word: 'AI text', say: 'Add the line “AI-generated”.', ref: '7.2' });
  if (country(o.c).can.promo === 'no') out.push({ sev: 'stop', word: 'Licence', say: `${country(o.c).n} needs an advert licence first.`, ref: 'Local rule' });
  return out;
}

// Posts are built from facts the clinic typed, not invented by AI.
const L: Record<string, Record<'open' | 'svc' | 'at' | 'hrs' | 'call' | 'doc' | 'fee' | 'aware' | 'see', string>> = {
  en: { open: 'is now open', svc: 'Services', at: 'Address', hrs: 'Hours', call: 'Phone', doc: 'Doctor', fee: 'Consultation fee', aware: 'Health information', see: 'For general information only. See a doctor about your own health.' },
  mr: { open: 'आता सुरू झाले आहे', svc: 'सेवा', at: 'पत्ता', hrs: 'वेळ', call: 'फोन', doc: 'डॉक्टर', fee: 'तपासणी शुल्क', aware: 'आरोग्य माहिती', see: 'फक्त सर्वसाधारण माहितीसाठी. स्वतःच्या आरोग्यासाठी डॉक्टरांना भेटा.' },
  hi: { open: 'अब खुल गया है', svc: 'सेवाएँ', at: 'पता', hrs: 'समय', call: 'फ़ोन', doc: 'डॉक्टर', fee: 'परामर्श शुल्क', aware: 'स्वास्थ्य जानकारी', see: 'केवल सामान्य जानकारी के लिए। अपनी सेहत के लिए डॉक्टर से मिलें।' },
};
export const GOALS: Record<string, string> = { open: 'We have opened', svc: 'Our services', hrs: 'Hours and fees', aware: 'Health information' };
export function writePosts(f: PostFacts, lang = 'en'): Record<string, string> {
  const l = L[lang] ?? L.en, doc = f.doctor ? `${l.doc}: ${[f.doctor, f.qual, f.reg && `Reg. ${f.reg}`].filter(Boolean).join(', ')}` : '';
  const head = f.goal === 'open' ? `${f.name} ${l.open}` : f.goal === 'aware' ? `${l.aware}: ${f.topic}` : f.name;
  const body = f.goal === 'aware' ? [f.note, l.see] : [`${l.svc}: ${f.services}`, f.goal === 'hrs' && f.fee && `${l.fee}: ${f.fee}`];
  const foot = [`${l.hrs}: ${f.hours}`, `${l.at}: ${f.address}`, `${l.call}: ${f.phone}`], j = (x: (string | false | undefined)[]) => x.filter(Boolean).join('\n');
  return { 'Google profile': j([head + '.', ...body, doc, ...foot]), WhatsApp: j([`*${head}*`, '', ...body, doc, '', ...foot]), Instagram: j([head, '', ...body, doc, ...foot, '', f.goal === 'aware' ? '#health' : `#${String(f.city).replace(/\W/g, '')}`]), 'Reel script, 30 seconds': j([`0 to 5 s. Show the front door. Say: “${head}.”`, `5 to 20 s. Show the rooms and equipment, no patients. Say: “${body.filter(Boolean).join(' ')}”`, `20 to 30 s. Show the sign. Say: “${foot[0]}. ${foot[2]}.”`, doc && `On-screen text: ${doc}`]) };
}

// The agent team. level: 1 drafts and waits, 2 acts after a person approves, 3 acts alone and logs.
const a = (id: string, team: string, name: string, does: string, never: string, level: 1 | 2 | 3, ask: string): HealthAgent => ({ id, team, name, does, never, level, ask });
export const TEAMS: Record<string, string> = { run: 'Runs the day', care: 'Helps patients', grow: 'Grows providers', supply: 'Moves supplies', trust: 'Keeps it safe' };
export const AGENTS = [
  a('director', 'run', 'Desk Director', 'Ranks every open job and hands it to the right agent.', 'Approve its own work', 3, 'Write today’s plan for a three-person launch team in the chosen country: five jobs, who does each, and what needs the owner.'),
  a('money', 'run', 'Fee and Ledger Agent', 'Works out supplier commission, invoices and partner shares.', 'Move money or charge for a patient', 1, 'Write a one-page fee statement template for a supplier commission on a hospital equipment order.'),
  a('learn', 'run', 'Learning Agent', 'Turns corrected drafts into tests and proposes better prompts.', 'Change a live prompt without a person', 1, 'List ten test cases that would prove an advert checker for clinics works.'),
  a('front', 'care', 'Front Desk Agent', 'Reads what service, place and language a person wants, and drafts the reply.', 'Discuss symptoms, diagnose or give medical advice', 2, 'Write a first reply in English, Hindi and Marathi to someone looking for a children’s hospital near them. Ask at most two questions and no health details.'),
  a('match', 'care', 'Match Agent', 'Lists providers by service, distance and freshness, and shows why.', 'Rank by payment', 3, 'Explain to a patient, in five plain lines, how our search results are ordered and what we never take money for.'),
  a('book', 'care', 'Appointment Agent', 'Asks the clinic for a time, confirms and reminds.', 'Say why the visit was booked in a reminder', 2, 'Write a booking confirmation and a day-before reminder that reveal nothing about a person’s health.'),
  a('travel', 'care', 'Travel Care Agent', 'Prepares estimates, visa letters and stay options for visiting patients.', 'Take a hospital’s commission', 1, 'Make a checklist for a patient flying in for planned surgery: documents, estimate, visa letter, stay, follow-up at home.'),
  a('find', 'grow', 'Discovery Agent', 'Loads open registers, removes duplicates and flags stale records.', 'Collect patient lists or private numbers', 3, 'Write a data quality checklist for a public hospital register before it is loaded into a directory.'),
  a('outreach', 'grow', 'Partner Agent', 'Drafts one personal approach per hospital and plans the follow-up.', 'Send a mass message', 1, 'Draft a first email to a 30-bed private hospital offering a free profile and supplies quotes. No promises about patient numbers.'),
  a('promo', 'grow', 'Promotion Agent', 'Builds posts from facts the clinic gave.', 'Invent a claim, a rating or a patient story', 1, 'Write three factual health-awareness post ideas for a bone and joint clinic, each with one sentence on what it must not claim.'),
  a('source', 'supply', 'Sourcing Agent', 'Finds suppliers for a request and checks licence and service cover.', 'Recommend a medicine or implant for a patient', 2, 'Write a request for quotation for a 5-para patient monitor for a 20-bed hospital: specification, warranty, service, delivery, documents.'),
  a('quote', 'supply', 'Quote Agent', 'Puts quotes side by side: price, tax, warranty, service and delivery.', 'Hide our commission', 2, 'Make a scorecard to compare three quotes for an ultrasound machine on total five-year cost.'),
  a('comply', 'trust', 'Compliance Agent', 'Checks every post, fee and listing against the country pack and can stop it.', 'Be overruled by another agent', 3, 'List what a clinic must show on a social media post that names a doctor in the chosen country, and mark anything you are unsure of.'),
  a('privacy', 'trust', 'Privacy Agent', 'Keeps consent records, hides withdrawn people and logs who looked.', 'Copy health data to another country', 3, 'Draft a short consent notice for a person asking us to contact clinics on their behalf.'),
];

// Work queue: rules only, no AI cost. Newest facts in, ranked jobs out.
export function workQueue(s: Records): Job[] {
  const q: Job[] = [], add = (agent: string, when: Job['when'], text: string, to: string) => q.push({ agent, when, text, to });
  for (const e of s.enquiries) if (e.stage === 'new') add('front', e.hours > 1 ? 0 : 1, `Reply to an enquiry for ${e.need.toLowerCase()} in ${e.city}, waiting ${e.hours} h`, 'hospital');
  for (const r of s.rfqs) { if (r.stage === 'open' && !r.quotes.length) add('source', 0, `Find suppliers for ${r.what}`, 'supplier'); if (r.stage === 'open' && r.quotes.length > 1) add('quote', 1, `Compare ${r.quotes.length} quotes for ${r.what}`, 'hospital'); if (r.stage === 'ordered') add('money', 1, `Invoice the commission on ${r.what}`, 'admin'); }
  for (const p of s.posts) if (p.status === 'waiting') { const bad = checkAd(p.text, p).length; add('comply', bad ? 0 : 1, bad ? `Send back “${p.title}”: ${bad} problem${bad > 1 ? 's' : ''}` : `Approve “${p.title}”`, 'admin'); }
  for (const l of s.leads) if (l.stage === 'found') add('outreach', 2, `Approach ${l.name}`, 'partner');
  for (const c of COUNTRIES) if (c.wave < 3 && !gateOpen(s.gates[c.id])) add('comply', 2, `Finish launch checks for ${c.n}`, 'countries');
  return q.sort((x, y) => x.when - y.when);
}

// Money: the platform's month. Every input is the user's own assumption.
export const commission = (value: number, pct: number): number => Math.round(value * Math.min(10, Math.max(0, pct)) / 100);
export function monthly(i: Assumptions) {
  const desk = i.clinics * i.deskPrice, promo = i.clinics * i.promoShare / 100 * i.promoPrice, supply = commission(i.clinics * i.spend * i.capture / 100, i.pct), travel = i.trips * i.tripFee, gross = desk + promo + supply + travel;
  const partner = (desk + promo) * i.partnerPct / 100; return { desk, promo, supply, travel, partner, net: gross - partner };
}
