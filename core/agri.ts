// SIXXAB Agri rules: state packs, the selling sums, matching, the advert checker, the agent team and the money sums.
// No page code here, so the same file can run on the server, where the gates must live.
export type Can = 'yes' | 'ask' | 'no';
export type StreamId = 'supply' | 'store' | 'desk' | 'promo' | 'trade' | 'input' | 'loan' | 'land' | 'farmer';
export type Gates = Record<string, boolean | undefined>;
export interface StatePack { id: string; n: string; src: string[]; can: Record<StreamId, Can>; rule: string }
/** Name, state index, x, y. The place is in map units (KM kilometres each); null when unknown. */
export type District = [string, number, number | null, number | null];
export interface MarketQuote { d: District; m: string; price: number; lo: number; hi: number; age: number; kinds: string[] }
export interface SellOptions { qty: number; rate: number; other: number; max: number }
export interface SellResult extends MarketQuote { km: number; cost: number; net: number }
export interface Lot { id: string; crop: string; qty: number; ask: number; days: number }
export interface Need { id: string; crop: string; qty: number; pay: number; days: number; by: string; lic: boolean; stage: string }
export interface Match { pts: number; why: string[]; bad: string[] }
export interface Problem { word: string; say: string; ref: string }
export interface AdContext { cert?: string; gi?: string }
export interface PostFacts { goal: string; name: string; crop: string; grade: string; qty: string | number; when: string; products: string; hours: string; place: string; phone: string; cert?: string }
export interface AgriAgent { id: string; team: string; name: string; does: string; never: string; level: 1 | 2 | 3; ask: string }
export interface Records {
  lots: Lot[]; needs: Need[];
  rfqs: { id: string; what: string; stage: string; quotes: unknown[] }[];
  posts: { id: string; title: string; text: string; status: string; cert?: string; gi?: string }[];
  leads: { id: string; name: string; stage: string }[];
  stores: { name: string; qty: number; stage: string }[];
  gates: Record<string, Gates | undefined>;
}
export interface Job { agent: string; when: 0 | 1 | 2; text: string; to: string }
export interface Assumptions { groups: number; deskPrice: number; buyers: number; buyerPrice: number; promoShare: number; promoPrice: number; spend: number; capture: number; pct: number; store: number; partnerPct: number }

export const SRC: Record<string, [string, string]> = {
  mh: ['Maharashtra farm marketing Act, text of March 2026', 'https://www.indiacode.nic.in/bitstream/123456789/15835/1/apmc_2026_updated.pdf'],
  ka: ['Karnataka farm marketing Act, section 78', 'https://future.indiankanoon.org/doc/186860050/'],
  pest: ['CropLife India on online pesticide sales', 'https://www.indianchemicalnews.com/policy/lite/croplife-india-sounds-alarm-on-unchecked-online-pesticide-sales-29034'],
  seed: ['Proposed Seed Act, September 2026', 'https://www.global-agriculture.com/india-region/india-moves-to-overhaul-seed-regulation-proposes-qr-traceability-and-stronger-penalties/'],
  rbi: ['Reserve Bank digital lending directions, paragraph 9', 'https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12848'],
  org: ['Food safety authority, organic food', 'https://fssai.gov.in/faqs/?p=3009'],
  lease: ['Maharashtra Agricultural Land Leasing Act', 'https://prsindia.org/files/bills_acts/acts_states/maharashtra/2023/Act28of2023MH.pdf'],
  land: ['Maharashtra tenancy Act, section 63', 'https://future.indiankanoon.org/doc/103576036/'],
};
// yes = no rule found against it, ask = a lawyer must confirm first, no = barred or against our own policy.
export const PACKS: StatePack[] = [
  { id: 'mh', n: 'Maharashtra', src: ['mh', 'lease', 'land'], can: { farmer: 'no', trade: 'ask', supply: 'yes', store: 'yes', desk: 'yes', promo: 'yes', input: 'ask', loan: 'ask', land: 'ask' },
    rule: 'Running an online trading platform needs a licence from the Director of Marketing. Without one the penalty is up to six months in jail, a fine of up to ₹1 lakh, or both. The market committee sets agents’ commission, and the buyer pays it. On a licensed platform the farmer must be paid the same day, or the next day at the latest.' },
  { id: 'ka', n: 'Karnataka', src: ['ka'], can: { farmer: 'no', trade: 'ask', supply: 'yes', store: 'yes', desk: 'yes', promo: 'yes', input: 'ask', loan: 'ask', land: 'ask' },
    rule: 'An agent may take commission only from the buyer. The cap is 2% of the price, or 5% for fruit, vegetables and flowers. We have not checked the platform licence rules here yet.' },
  { id: 'xx', n: 'Other states', src: [], can: { farmer: 'no', trade: 'ask', supply: 'yes', store: 'ask', desk: 'yes', promo: 'yes', input: 'ask', loan: 'ask', land: 'ask' },
    rule: 'Farm marketing is state law, so every state differs. Prices are shown for 28 states and territories, but we have not read the law in the others. No produce is traded there until a local lawyer signs off.' },
];
export const pack = (id?: string): StatePack => PACKS.find((p) => p.id === id) ?? PACKS[2];
const PACK_BY_STATE: Record<string, string> = { Maharashtra: 'mh', Karnataka: 'ka' };
export const packOf = (state: string): StatePack => pack(PACK_BY_STATE[state] ?? 'xx');
export const STREAMS: [StreamId, string, string][] = [
  ['supply', 'Equipment and services', 'The seller pays 5 to 10% on machines, drip, crates, tests, drone spraying and transport.'],
  ['store', 'Storage bookings', 'The warehouse pays a fee when a booking is kept.'],
  ['desk', 'Group desk and buyer desk', 'A flat monthly price for prices, lots, offers, records and messages.'],
  ['promo', 'Promotion', 'A flat monthly price for checked posts and product pages.'],
  ['trade', 'Fee on produce sold', 'A small fee from the buyer, within the state cap, once a platform licence is held.'],
  ['input', 'Seed, fertiliser, pesticide', 'Only through licensed dealers. Pesticides stay off at launch.'],
  ['loan', 'Loans and insurance', 'The lender pays. A lender’s partner may not charge the borrower separately.'],
  ['land', 'Farm land leases', 'A fixed fee for a written, registered lease. Sales go through SIXXAB Estates.'],
  ['farmer', 'Cut from the farmer', 'Any deduction from what a farmer is paid.'],
];
export const GATES: [string, string][] = [['law', 'Local lawyer signed off the fees'], ['licence', 'Trading platform licence held, or trading left off'], ['privacy', 'Privacy notice and consent approved in the local language'], ['grievance', 'A named person handles complaints'], ['data', 'Price feed loaded and spot-checked'], ['pay', 'Payment account and tax registration ready']];
export const gateOpen = (g?: Gates): boolean => GATES.every(([k]) => g?.[k] === true);

// Where to sell. Distance is a straight line between district centres plus 30% for roads.
export const KM = 5.07, SAME = 15, TRUCK = 100;
export function roadKm(a: District, b: District): number | null {
  if (a[2] == null || a[3] == null || b[2] == null || b[3] == null) return null;
  return a === b ? SAME : Math.max(SAME, Math.round(Math.hypot(a[2] - b[2], a[3] - b[3]) * KM * 1.3));
}
const MAX_AGE_DAYS = 3;
export function sellPlan(quotes: MarketQuote[], from: District, o: SellOptions): SellResult[] {
  const qty = Math.max(1, o.qty || 1), trips = Math.ceil(qty / TRUCK), out: SellResult[] = [];
  for (const q of quotes) {
    const km = roadKm(from, q.d);
    if (km == null || (o.max && km > o.max) || q.age > MAX_AGE_DAYS) continue;
    const cost = km * o.rate * trips / qty + o.other;
    out.push({ ...q, km, cost, net: q.price - cost });
  }
  return out.sort((a, b) => b.net - a.net);
}

// Match one buyer need with one lot. Every point has a reason the person can read. Money paid to us is not an input.
export function match(need: Pick<Need, 'crop' | 'qty' | 'pay' | 'days'>, lot: Omit<Lot, 'id'>, km: number | null): Match | null {
  if (need.crop !== lot.crop) return null;
  const why = ['Same crop'], bad: string[] = []; let pts = 40;
  if (lot.qty >= need.qty) { pts += 20; why.push(`Full quantity, ${lot.qty} quintals`); } else { pts += 20 * lot.qty / need.qty; bad.push(`Covers ${Math.round(lot.qty / need.qty * 100)}% of the quantity`); }
  if (need.pay >= lot.ask) { pts += 20; why.push('Buyer’s price meets the asking price'); } else { pts += Math.max(0, 20 - (lot.ask / need.pay - 1) * 200); bad.push(`Asking price is ₹${lot.ask - need.pay} a quintal higher`); }
  if (lot.days <= need.days) { pts += 10; why.push('Ready in time'); } else bad.push(`Ready ${lot.days - need.days} days late`);
  if (km != null) { pts += Math.max(0, 10 - km / 60); why.push(`About ${km} km by road`); }
  return { pts: Math.round(pts), why, bad };
}

// Advert checker.
const R = (re: RegExp, say: string, ref: string) => ({ re, say, ref });
export const AD_RULES = [
  R(/\b(?:best|no\.?\s?1|number one|finest|unmatched|world[- ]class)\b|सर्वोत्तम|सर्वश्रेष्ठ/i, 'Remove the superlative. State the grade, size or harvest date.', 'Our rule'),
  R(/\b(?:guarantee[ds]?|double your|assured (?:income|returns?|price)|sure profit|fixed profit)\b|हमखास|गारंटी|दुप्पट/i, 'Remove the promise about yield, price or income.', 'Our rule'),
  R(/\b(?:chemical|pesticide|residue|poison)[- ]free\b|विषमुक्त|रसायनमुक्त/i, 'Remove this, or attach a laboratory report and quote its number and date.', 'Our rule'),
  R(/\b(?:cures?|prevents? (?:cancer|diabetes)|treats?|heals?)\b/i, 'Remove the health claim. Food may not be sold as a treatment.', 'Our rule'),
  R(/\b(?:monocrotophos|insecticide|herbicide|weedicide|pesticide (?:sale|offer))\b/i, 'Remove the pesticide offer. These need a licensed dealer.', 'Pesticide rules'),
];
export const GI = /\b(?:alphonso|hapus|nagpur orange|nashik grapes?|sangli (?:turmeric|raisins?)|kolhapur jaggery|lasalgaon onion|solapur pomegranate|darjeeling|basmati)\b|हापूस/i;
export function checkAd(text: unknown, o: AdContext = {}): Problem[] {
  const t = String(text ?? ''), out: Problem[] = [];
  for (const r of AD_RULES) { const m = t.match(r.re); if (m) out.push({ word: m[0], say: r.say, ref: r.ref }); }
  const g = t.match(/\borganic\b|सेंद्रिय|जैविक/i); if (g && !o.cert) out.push({ word: g[0], say: 'Add the organic certificate number (NPOP or PGS-India), or remove the word.', ref: 'Organic food rules' });
  const n = t.match(GI); if (n && !o.gi) out.push({ word: n[0], say: 'This is a protected place name. Add the seller’s authorised user number, or name the variety only.', ref: 'Protected names' });
  return out;
}
const L: Record<string, Record<'have' | 'grade' | 'qty' | 'when' | 'at' | 'call' | 'cert' | 'q' | 'make' | 'hrs', string>> = {
  en: { have: 'Ready for sale', grade: 'Grade', qty: 'Quantity', when: 'Ready', at: 'Collect from', call: 'Phone', cert: 'Organic certificate', q: 'quintals', make: 'Our products', hrs: 'Hours' },
  mr: { have: 'विक्रीसाठी तयार', grade: 'प्रत', qty: 'प्रमाण', when: 'उपलब्ध', at: 'ठिकाण', call: 'फोन', cert: 'सेंद्रिय प्रमाणपत्र', q: 'क्विंटल', make: 'आमची उत्पादने', hrs: 'वेळ' },
  hi: { have: 'बिक्री के लिए तैयार', grade: 'ग्रेड', qty: 'मात्रा', when: 'उपलब्ध', at: 'स्थान', call: 'फ़ोन', cert: 'जैविक प्रमाणपत्र', q: 'क्विंटल', make: 'हमारे उत्पाद', hrs: 'समय' },
};
export const GOALS: Record<string, string> = { lot: 'A crop ready for sale', shop: 'Our business' };
export function writePosts(f: PostFacts, lang = 'en'): Record<string, string> {
  const l = L[lang] ?? L.en, j = (x: (string | null)[]) => x.filter((y) => y || y === '').join('\n');
  const head = f.goal === 'lot' ? `${l.have}: ${f.crop}` : f.name, body = f.goal === 'lot' ? [`${l.grade}: ${f.grade}`, `${l.qty}: ${f.qty} ${l.q}`, `${l.when}: ${f.when}`, f.name] : [`${l.make}: ${f.products}`, `${l.hrs}: ${f.hours}`];
  const cert = f.cert ? `${l.cert}: ${f.cert}` : null, foot = [`${l.at}: ${f.place}`, `${l.call}: ${f.phone}`];
  return { WhatsApp: j([`*${head}*`, '', ...body, cert, '', ...foot]), Instagram: j([head, '', ...body, cert, ...foot, '', `#${String(f.goal === 'lot' ? f.crop : f.name).replace(/[^\p{L}\p{N}]/gu, '')}`]), 'Buyer email': j([`Subject: ${head}`, '', ...body, cert, ...foot, '', 'A sample and photographs are available on request.']), 'Reel script, 30 seconds': j([`0 to 5 s. Show the crop in the field. Say: “${head}.”`, `5 to 20 s. Show grading and weighing. Say: “${body.join('. ')}.”`, `20 to 30 s. Show the loading point. Say: “${foot.join('. ')}.”`]) };
}

// The agent team. level: 1 drafts and waits, 2 acts after a person approves, 3 acts alone and logs.
const a = (id: string, team: string, name: string, does: string, never: string, level: 1 | 2 | 3, ask: string): AgriAgent => ({ id, team, name, does, never, level, ask });
export const TEAMS: Record<string, string> = { run: 'Runs the day', farm: 'Helps farmers sell', grow: 'Grows members', supply: 'Moves goods', trust: 'Keeps it safe' };
export const AGENTS = [
  a('director', 'run', 'Farm Desk Director', 'Ranks every open job and hands it to the right agent.', 'Approve its own work', 3, 'Write today’s plan for a three-person launch team in Sangli: five jobs, who does each, and what needs the owner.'),
  a('money', 'run', 'Fee and Ledger Agent', 'Works out supplier commission, invoices and partner shares.', 'Take a rupee from a farmer’s payment', 1, 'Write a one-page fee statement template for commission on a drip irrigation order.'),
  a('learn', 'run', 'Learning Agent', 'Turns corrected drafts into tests and proposes better prompts.', 'Change a live prompt without a person', 1, 'List ten test cases that would prove an advert checker for farm produce works.'),
  a('price', 'farm', 'Price Agent', 'Loads market prices each day and works out what a farmer keeps after transport.', 'Predict a price or tell a farmer to hold or sell', 3, 'Explain in five plain lines, in English and Marathi, how we work out what a farmer keeps after transport.'),
  a('front', 'farm', 'Farmer Desk Agent', 'Reads the crop, quantity, place and language from a message and drafts the reply.', 'Name a pesticide or a dose', 2, 'Write a first reply in English, Hindi and Marathi to a farmer with 40 quintals of onion to sell. Ask at most two questions.'),
  a('match', 'farm', 'Match Agent', 'Lines up lots with buyer needs and shows the reason for each match.', 'Rank by payment to us', 3, 'Explain to a farmer group, in five lines, how our matches are ordered.'),
  a('quality', 'farm', 'Quality Agent', 'Prepares grade sheets, test bookings and photo checklists for a lot.', 'Certify a grade it has not seen tested', 1, 'Make a photo and test checklist for a 60-quintal pomegranate lot going to an exporter.'),
  a('find', 'grow', 'Discovery Agent', 'Loads open registers of markets, warehouses and farmer groups, and flags stale records.', 'Collect farmers’ private numbers', 3, 'Write a data quality checklist for a government list of farmer producer organisations.'),
  a('outreach', 'grow', 'Partner Agent', 'Drafts one personal approach per farmer group, buyer or supplier.', 'Send a mass message', 1, 'Draft a first message to a farmer producer company with 400 members, offering a free price desk for 60 days.'),
  a('promo', 'grow', 'Promotion Agent', 'Builds posts from facts the seller gave.', 'Invent a grade, certificate or result', 1, 'Write three factual post ideas for a turmeric group in Sangli, each with one claim it must avoid.'),
  a('source', 'supply', 'Sourcing Agent', 'Finds suppliers for a request and checks tax, licence and service cover.', 'Buy pesticide or unlicensed seed', 2, 'Write a request for quotation for drip irrigation on 40 acres of sugarcane: specification, warranty, service, delivery, documents.'),
  a('move', 'supply', 'Storage and Transport Agent', 'Compares warehouses and trucks for a lot, with dates and cost.', 'Confirm a booking without a person', 2, 'Make a loading-day checklist for 200 quintals of onion: vehicle, weighing, papers, photographs, payment.'),
  a('comply', 'trust', 'Compliance Agent', 'Checks every post, fee and trade against the state pack and can stop it.', 'Be overruled by another agent', 3, 'List the questions a lawyer must answer before we charge a buyer a fee on produce in Maharashtra.'),
  a('privacy', 'trust', 'Privacy Agent', 'Keeps consent records, hides people who withdraw and logs who looked.', 'Share land or bank papers without consent', 3, 'Draft a short consent notice, in plain English and Marathi, for a farmer joining the price desk.'),
];

// Work queue: rules only, no AI cost.
export function workQueue(s: Records): Job[] {
  const q: Job[] = [], add = (agent: string, when: Job['when'], text: string, to: string) => q.push({ agent, when, text, to });
  for (const n of s.needs) if (n.stage === 'open') { const m = s.lots.filter((l) => l.crop === n.crop).length; add(m ? 'match' : 'outreach', m ? 0 : 2, m ? `Review ${m} match${m > 1 ? 'es' : ''} for ${n.qty} quintals of ${n.crop.toLowerCase()}` : `Find a group growing ${n.crop.toLowerCase()}`, m ? 'buyer' : 'partner'); if (!n.lic) add('comply', 0, `Get the trading licence number from ${n.by}`, 'buyer'); }
  for (const r of s.rfqs) { if (r.stage === 'open' && !r.quotes.length) add('source', 1, `Find suppliers for ${r.what}`, 'supplier'); if (r.stage === 'open' && r.quotes.length > 1) add('source', 1, `Compare ${r.quotes.length} quotes for ${r.what}`, 'group'); if (r.stage === 'ordered') add('money', 1, `Invoice the commission on ${r.what}`, 'admin'); }
  for (const p of s.posts) if (p.status === 'waiting') { const b = checkAd(p.text, p).length; add('comply', b ? 0 : 1, b ? `Send back “${p.title}”: ${b} problem${b > 1 ? 's' : ''}` : `Approve “${p.title}”`, 'admin'); }
  for (const b of s.stores) if (b.stage === 'asked') add('move', 1, `Ask ${b.name} about ${b.qty} tonnes`, 'group');
  for (const l of s.leads) if (l.stage === 'found') add('outreach', 2, `Approach ${l.name}`, 'partner');
  for (const p of PACKS.slice(0, 2)) if (!gateOpen(s.gates[p.id])) add('comply', 2, `Finish launch checks for ${p.n}`, 'states');
  return q.sort((x, y) => x.when - y.when);
}
export const commission = (value: number, pct: number): number => Math.round(value * Math.min(10, Math.max(0, pct)) / 100);
export function monthly(i: Assumptions) {
  const desk = i.groups * i.deskPrice + i.buyers * i.buyerPrice, promo = i.groups * i.promoShare / 100 * i.promoPrice, supply = commission(i.groups * i.spend * i.capture / 100, i.pct), store = commission(i.store, i.pct), partner = (desk + promo) * Math.min(100, i.partnerPct) / 100;
  return { desk, promo, supply, store, partner, net: desk + promo + supply + store - partner };
}
