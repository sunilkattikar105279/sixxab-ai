// SIXXAB Bazaar rules: trade models, fee test, landed cost, reorder, matching, the advert checker, the agent team and the work queue.
// No page code here, so the same file can run on the server, where the gates must live.
export type Model = 'intro' | 'collect' | 'stock';
export interface Duty { level: 'stop' | 'ok' | 'do'; what: string; why: string; src: string }
export interface FeeInput { order: number; margin: number; costs: number; pct: number }
export interface Quote { t: 'quote'; id: string; at: number; need: string; name: string; price: number; gst: number; freight: number; days: number; waste: number }
export interface StockLevel { stock: number; daily: number; lead: number; cover?: number; safety?: number; pack?: number; coming?: number }
export interface Stock extends StockLevel { t: 'stock'; id: string; at: number; name: string; unit: string }
export interface Need { t: 'need'; id: string; at: number; name: string; group: string; want: string; qty: number; unit: string; city: string; state: string; by: string; stage: string }
export interface Partner { t: 'partner'; id: string; at: number; name: string; kind: string; sells: boolean; group: string; city: string; state: string; stage: string; checked: boolean; fee: number; since?: number }
export interface Due { t: 'due'; id: string; at: number; name: string; amount: number; due: string; limit: number }
export interface Campaign { t: 'camp'; id: string; at: number; name: string; status: string; budget: number; spent: number; leads: number; cap: number }
export type Rec = Need | Quote | Stock | Partner | Due | Campaign;
export interface Job { agent: string; when: 0 | 1 | 2; text: string; id: string }

export const SRC = {
  tcs: 'https://taxguru.in/goods-and-service-tax/gst-tcs-section-52-commerce-operators-tax-compliance.html',
  reg: 'https://www.indiafilings.com/gst/gst-on-ecommerce-2026',
  ecom: 'https://www.mondaq.com/india/dodd-frank-consumer-protection-act/985606/the-consumer-protection-e-commerce-rules-2020',
  fdi: 'https://www.india-briefing.com/news/india-fdi-inventory-based-e-commerce-exports-rule-change-46324.html/',
  late: 'https://busy.in/accounting/section-43bh-msme-payment-rule-and-45-day-limit-explained/',
  pct: 'https://chambers.com/articles/ccpa-penalises-100-claims-what-india-s-latest-misleading-advertising-ruling-means-for-fmcg-and-c',
  margin: 'https://kirana.club/resources/fmcg-distributor-kirana-margins',
  udaan: 'https://entrackr.com/fintrackr/udaan-posts-rs-5134-cr-gross-revenue-and-rs-852-cr-loss-in-fy26-12678883',
  digi: 'https://pib.gov.in/PressReleasePage.aspx?PRID=2330634',
  enam: 'https://pib.gov.in/PressReleasePage.aspx?PRID=2251543',
  kirana: 'https://pib.gov.in/PressReleasePage.aspx?PRID=2272311',
};

export const MODELS: Record<Model, string> = { intro: 'Introduce only: buyer and seller pay each other', collect: 'Marketplace: SIXXAB collects the money', stock: 'Trader: SIXXAB buys and resells the goods' };

/** What each way of trading in India asks of us. `foreign` means the Indian company has foreign investment, `consumer` means buyers are households. */
export function duties(model: Model, { foreign = false, consumer = false }: { foreign?: boolean; consumer?: boolean } = {}): Duty[] {
  const out: Duty[] = [], add = (level: Duty['level'], what: string, why: string, src = '') => out.push({ level, what, why, src });
  if (model === 'stock' && foreign && consumer) add('stop', 'Not allowed inside India', 'A company with foreign investment may not own stock and sell it online to Indian consumers. Exports of Indian-made goods are the exception since July 2026.', SRC.fdi);
  if (model === 'intro') add('ok', 'Lightest start', 'We charge a fixed fee for software, adverts or an introduction. The goods and the payment stay between buyer and seller.');
  if (model === 'collect') add('do', 'Collect 0.5% GST at source', 'Applies to taxable sales by other sellers when the platform collects the payment. A monthly return is due too.', SRC.tcs);
  if (model !== 'intro') add('do', 'GST registration', model === 'collect' ? 'A marketplace that collects payments must register whatever its turnover.' : 'Register for GST and invoice every sale. Get an accountant to confirm each state where stock is kept.', model === 'collect' ? SRC.reg : '');
  if (consumer) add('do', 'Name a grievance officer', 'Complaints from consumers need an acknowledgement within 48 hours. Show seller details and explain what decides the search order.', SRC.ecom);
  if (model === 'stock') add('do', 'Working capital, storage and returns', 'Unsold, damaged and expired goods become our loss.');
  if (foreign && model !== 'stock') add('ok', 'Foreign investment is possible', 'It is allowed for business-to-business online trade and for marketplaces that do not control the stock.', SRC.fdi);
  add('do', 'Lawyer and accountant check', 'These are summaries of public guidance, not legal or tax advice.');
  return out;
}

/** How much of the seller's gross margin a fee would take. The 20% and 40% lines are SIXXAB's own rule of thumb. */
export function feeCheck({ order, margin, costs, pct }: FeeInput) {
  const gross = order * margin / 100, fee = order * pct / 100, run = order * costs / 100, left = gross - run - fee, share = gross > 0 ? fee / gross * 100 : Infinity;
  const ok: 'yes' | 'check' | 'no' = left < 0 || share > 40 ? 'no' : share > 20 ? 'check' : 'yes';
  return { gross, fee, run, left, share, ok, safe: Math.max(0, Math.min(margin * .2, margin - costs)) };
}

/** True cost of one sellable unit: price, tax you can't claim back, freight, waste, and the value of credit days. */
export function landed(x: Pick<Quote, 'price' | 'gst' | 'freight' | 'days' | 'waste'>, { qty, claim = true, rate = 18 }: { qty: number; claim?: boolean; rate?: number }): number {
  const tax = claim ? 0 : x.price * x.gst / 100, credit = x.price * (1 + x.gst / 100) * rate / 100 * x.days / 365;
  return (x.price + tax + x.freight / Math.max(qty, 1) - credit) / (1 - Math.min(x.waste, 90) / 100);
}

/** Reorder advice for one item. */
export function reorder({ stock, daily, lead, cover = 14, safety = 3, pack = 1, coming = 0 }: StockLevel): { days: number; qty: number; now: boolean } {
  if (!(daily > 0)) return { days: Infinity, qty: 0, now: false };
  const size = pack > 0 ? pack : 1, days = (stock + coming) / daily, need = daily * (lead + cover + safety) - stock - coming, now = days <= lead + safety;
  return { days, now, qty: now ? Math.max(0, Math.ceil(need / size) * size) : 0 };
}

export const lateDays = (due: string, today: string): number => Math.round((Date.parse(today) - Date.parse(due)) / 864e5);

/** Suppliers on file for a request, best first. Never paid placement. */
export function match(need: Pick<Need, 'group' | 'city' | 'state'>, partners: Partner[]): { p: Partner; s: number; why: string[] }[] {
  const same = (a: string, b: string) => a && b && a.trim().toLowerCase() === b.trim().toLowerCase();
  return partners.filter(p => p.sells && p.group === need.group && p.stage !== 'not now').map(p => {
    const why = ['sells this category']; let s = 50;
    if (same(p.city, need.city)) { s += 30; why.push('same city') } else if (same(p.state, need.state)) { s += 15; why.push('same state') }
    if (p.checked) { s += 20; why.push('papers checked') }
    return { p, s, why };
  }).sort((a, b) => b.s - a.s);
}

const MAX_ADVERT = 5000;
/** Problems in a trade advert. An empty list means nothing was found, not that it is approved. */
export function checkAd(text: string): [string, string][] {
  const t = text.slice(0, MAX_ADVERT).toLowerCase(), out: [string, string][] = [], has = (re: RegExp, why: string) => { const m = t.match(re); if (m) out.push([m[0].trim(), why]) };
  has(/100\s?%\s?(pure|natural|atta|whole|organic|original|genuine|veg|safe|fresh)/, 'India’s consumer authority fined “100%” food claims in 2026. Say what the product contains instead.');
  has(/\b(lowest|cheapest|best) (price|rate|deal)s?\b|\b(?:the|our|your) (?:shop|store) no\.? ?1\b|(?<!\b(?:shop|block|house|gala|plot|flat|gate|road|ward|lane|room|stall|unit|building|sector|office|phone|godown|survey|gat) )\bno\.? ?1\b|\bnumber one\b/, 'Needs dated proof against named competitors, or remove it.');
  has(/\b(up ?to|flat)? ?(?:[6-9]\d|100) ?% off\b/, 'Show the real earlier price and how many items get this discount.');
  has(/\b(hurry|last chance|only \d+ left|today only|stock ending)\b/, 'False urgency. Give the real end date or real stock count.');
  has(/\b(cures?|heals?|immunity|boosts? immunity|weight loss|anti[- ]?cancer|diabetes)\b/, 'Health claims need approval and evidence. Remove it.');
  has(/\b(fssai|isi|bis|government|govt)[- ]?(approved|certified|recommended)\b/, 'Show the licence or standard number. A licence is not a recommendation.');
  has(/\b(guaranteed?|assured) (profit|returns?|margin|sales?|income)\b/, 'No profit or sales can be promised to a dealer or distributor.');
  has(/(?<!\b(?:sugar|gluten|fat|oil|lactose|dairy|nut|salt|chemical|paraben|cruelty|bpa|duty|tax|rust|stain|hands|toll)[- ])\bfree\b(?![^.]*\b(condition|with|on orders|delivery (above|over))\b)/, 'Say what the customer must buy to get it free.');
  has(/\b(first copy|replica|master copy|duplicate brand)\b/, 'Counterfeit goods. Do not list or advertise them.');
  // Hindi and Marathi. A word list cannot catch everything, so a person still reads every advert.
  has(/सबसे (सस्ता|सस्ती|सस्ते|कम (दाम|कीमत|क़ीमत))|सर्वात (स्वस्त|कमी (दर|किंमत|किमती))|(नंबर|नं\.?) ?(एक|वन|1) (का |की |के |चा |ची |चे )?(ब्रांड|ब्रँड|दुकान|कंपनी|क्वालिटी|दर्जा|गुणवत्ता|पसंद)|(नंबर|नं\.?) ?(एक|वन|1) (है|हैं|आहे|आहोत)/, 'Needs dated proof against named competitors, or remove it.');
  has(/(100|१००) ?(%|टक्के|प्रतिशत) ?(शुद्ध|असली|अस्सल|नैसर्गिक|प्राकृतिक)/, 'India’s consumer authority fined “100%” food claims in 2026. Say what the product contains instead.');
  has(/जल्दी करें|आखिरी मौका|आख़िरी मौका|घाई करा|शेवटची संधी|त्वरा करा|(सिर्फ|फक्त) आज/, 'False urgency. Give the real end date or real stock count.');
  has(/रोग बरा|बीमारी ठीक|रोगप्रतिकार|मधुमेह|कर्करोग|कैंसर/, 'Health claims need approval and evidence. Remove it.');
  return out;
}

export const NEED = ['new', 'quoted', 'chosen', 'ordered', 'delivered', 'paid', 'lost'];
export const PARTNER = ['found', 'checked', 'contacted', 'meeting', 'agreement', 'partner', 'not now'];

export const AGENTS = [
  ['desk', 'Desk Manager', 'Plan', 'Reads every queue and ranks the day’s work.', 'Write today’s desk plan: the five jobs that bring in the most money or save the most stock, who does each, and what needs the owner.'],
  ['scout', 'Supplier Scout', 'Find', 'Finds wholesalers, brands and shops worth approaching.', 'Write a checklist for finding 20 wholesalers of packaged food in one district: where to look, what to record, what to skip.'],
  ['verify', 'Verification Agent', 'Find', 'Checks GST, licences, address and trade references.', 'Write a supplier check sheet: GST number, food licence where needed, address proof, bank name match, two trade references, warning signs.'],
  ['partner', 'Partnership Agent', 'Find', 'Prepares the first message, meeting notes and terms.', 'Draft a first message to a wholesaler offering a fixed-fee digital order desk, plus one follow-up for a week later.'],
  ['match', 'Matching Agent', 'Buy', 'Lines up suppliers for each request and says why.', 'Explain to a shop owner how to choose between three suppliers: landed cost, credit, delivery, returns, reliability.'],
  ['quote', 'Quote Agent', 'Buy', 'Asks for quotes and compares the true cost.', 'Draft a quote request for 500 kg of toor dal that asks for grade, pack, price before tax, GST, freight, delivery day, credit and returns.'],
  ['stock', 'Stock Agent', 'Buy', 'Watches sales speed and says what to order and when.', 'Write simple rules for a small grocery shop on what to reorder daily, weekly and monthly, and how to clear slow stock.'],
  ['studio', 'Campaign Studio', 'Sell', 'Writes offers, posts, reels and shop pages.', 'Write a three-post festival campaign for a clothing shop: one offer post, one new-arrival post, one 30-second reel script.'],
  ['price', 'Pricing Agent', 'Sell', 'Checks margin before any discount or scheme.', 'Show how to test a “buy 2 get 1” offer against margin, with a worked example and the point where it loses money.'],
  ['credit', 'Credit Agent', 'Collect', 'Watches udhaar, limits and overdue bills.', 'Draft three payment reminders for a shop that is 5, 15 and 30 days late: friendly, clear, firm. No threats.'],
  ['comply', 'Compliance Agent', 'Collect', 'Checks trade model, tax duties and advert claims.', 'Write a one-page rule card for staff: what we may say in adverts, what sellers must show, and how complaints are handled.'],
  ['learn', 'Learning Agent', 'Collect', 'Compares edits and rejections and improves the prompts.', 'Write a weekly review form that turns rejected drafts into better instructions for the other agents.'],
].map(([id, name, stage, job, starter]) => ({ id, name, stage, job, starter }));

export const HOUSE = `You work for SIXXAB Bazaar, a retail and wholesale trade platform that starts in India. Be brief and specific, in plain English.
You only draft. A person reads, edits and sends. Never claim that something was sent, ordered, paid, verified or approved.
Never invent prices, margins, stock, licences, customer names, reviews or partnerships. Where a fact is missing write [CHECK] and say who can confirm it.
Never promise sales, profit or the lowest price. No false urgency, no threats to people who owe money.
Do not suggest fixing prices with competitors, forcing a resale price, selling above the printed MRP, or copying a brand.`;

const HOUR = 36e5, DAY = 864e5;
/** Every job waiting, most urgent first. Rules only: no AI cost and nothing sent. */
export function deskWork(recs: Rec[], now: number, today: string): Job[] {
  const jobs: Job[] = [], add = (agent: string, when: Job['when'], text: string, id: string) => jobs.push({ agent, when, text, id });
  const of = <T extends Rec['t']>(t: T) => recs.filter((r) => r.t === t) as Extract<Rec, { t: T }>[], P = of('partner');
  for (const n of of('need')) {
    const q = of('quote').filter(x => x.need === n.id);
    if (['new', 'quoted'].includes(n.stage) && !q.length) match(n, P).length ? add('match', now - n.at > HOUR ? 0 : 1, `Ask matched suppliers to quote: ${n.want}`, n.id) : add('scout', 0, `No supplier on file for: ${n.want}`, n.id);
    if (['new', 'quoted'].includes(n.stage) && q.length) add('quote', q.length > 1 ? 0 : 1, q.length > 1 ? `Compare ${q.length} quotes: ${n.want}` : `Get a second quote: ${n.want}`, n.id);
    if (['chosen', 'ordered'].includes(n.stage) && n.by && n.by <= today) add('quote', 0, `Delivery is due: ${n.want}`, n.id);
  }
  for (const s of of('stock')) { const r = reorder(s); if (r.now) add('stock', r.days <= s.lead ? 0 : 1, `Order ${r.qty} ${s.unit} of ${s.name}. Stock lasts ${Math.floor(r.days)} day${Math.floor(r.days) === 1 ? '' : 's'}`, s.id) }
  for (const d of of('due')) { const n = lateDays(d.due, today); if (n > 0) add('credit', n > 15 ? 0 : 1, `${d.name} is ${n} day${n === 1 ? '' : 's'} late on ₹${new Intl.NumberFormat('en-IN').format(d.amount)}`, d.id) }
  for (const c of of('camp')) { if (c.status === 'draft') add('comply', 1, `Check and approve the ${c.name} campaign`, c.id); if (c.status === 'live' && c.leads && c.spent / c.leads > c.cap) add('studio', 1, `${c.name}: each enquiry costs more than the limit`, c.id) }
  for (const p of P) { if (p.stage === 'found') add('verify', 2, `Check ${p.name} before first contact`, p.id); if (p.stage === 'agreement') add('partner', 1, `${p.name}: agreement is waiting for a signature`, p.id); if (p.stage === 'contacted' && now - (p.since ?? p.at) > 7 * DAY) add('partner', 2, `Follow up with ${p.name}`, p.id) }
  return jobs.sort((a, b) => a.when - b.when);
}
