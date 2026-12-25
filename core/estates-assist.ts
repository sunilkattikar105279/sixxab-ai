// SIXXAB Estates helpers that run on rules, in the browser or on the server, with no AI cost and nothing sent:
// reading pasted leads, scoring them with reasons, drafting replies, checking adverts, projects, payments and rentals.
import type { Project } from './estates-market.js';

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);
export const last10 = (phone: string) => phone.replace(/\D/g, '').slice(-10);

/* ---------- leads ---------- */
export interface LeadRow { name: string; phone: string; email: string; want: string; source: string }
const PHONE = /(?<!\d)(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/;
const EMAIL = /[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[a-z]{2,}/i;
const PORTALS: [RegExp, string][] = [[/99\s?acres/i, '99acres'], [/magic\s?bricks/i, 'magicbricks'], [/no\s?broker/i, 'nobroker'], [/housing\.com|\bhousing\b/i, 'housing'], [/square\s?yards/i, 'squareyards'], [/just\s?dial/i, 'justdial'], [/facebook|\bfb\b|\bmeta\b/i, 'facebook'], [/instagram|\binsta\b/i, 'instagram'], [/google/i, 'google'], [/olx/i, 'olx'], [/walk[\s-]?in/i, 'walk-in'], [/referr|reference/i, 'referral']];
const portal = (s: string) => PORTALS.find(([r]) => r.test(s))?.[1] ?? 'other';
const LABEL = /^\s*(?:buyer'?s?\s+|lead\s+|customer\s+|contact\s+)?(name|from|mobile|phone|contact|number|email|e-mail|requirement|looking for|interested in|property|project|message|query|enquiry|budget|location|source|date|time|received)\s*(?:no\.?|number)?\s*[:=-]\s*(.*)$/i;

function csvLine(line: string, sep: string): string[] {
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === sep && !q) { out.push(cur); cur = ''; } else cur += c;
  }
  return [...out, cur].map((x) => x.trim());
}

/** Reads leads from a pasted sheet (with a header row), portal emails or a plain list. Rows without a phone or email are counted, not guessed. */
export function readLeads(input: string): { rows: LeadRow[]; skipped: number } {
  const text = input.replace(/\r/g, '').slice(0, 60_000), lines = text.split('\n').filter((l) => l.trim());
  const rows: LeadRow[] = []; let skipped = 0;
  const add = (r: Partial<LeadRow>) => {
    const phone = clean(r.phone?.match(PHONE)?.[0] ?? '', 18), email = (r.email?.match(EMAIL)?.[0] ?? '').toLowerCase().slice(0, 120), source = r.source || 'other';
    if (!phone && !email) { skipped++; return; }
    if (rows.some((x) => (phone && last10(x.phone) === last10(phone)) || (!phone && x.email === email))) { skipped++; return; }
    const want = clean(r.want ?? '', 300);
    rows.push({ name: clean(r.name ?? '', 80) || 'Name not given', phone, email, want: want.length >= 5 ? want : `Enquiry from ${source}`, source });
  };
  if (!lines.length) return { rows, skipped };
  const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const head = csvLine(lines[0], sep).map((h) => h.toLowerCase());
  const col = (re: RegExp) => head.findIndex((h) => re.test(h));
  const ph = col(/phone|mobile|contact n|number/), em = col(/mail/), nm = col(/name/);
  if (head.length > 1 && !PHONE.test(lines[0]) && (ph >= 0 || em >= 0)) {
    const wants = head.map((h, i) => (/require|message|query|looking|property|project|budget|locat|comment/.test(h) ? i : -1)).filter((i) => i >= 0), sr = col(/source|portal|campaign/);
    for (const l of lines.slice(1)) {
      const c = csvLine(l, sep);
      add({ name: c[nm], phone: c[ph], email: c[em], want: wants.map((i) => c[i]).filter(Boolean).join(', '), source: portal((sr >= 0 ? c[sr] : '') ?? '') });
    }
    return { rows, skipped };
  }
  // One lead on each line, or one lead in each block of lines.
  const single = lines.filter((l) => PHONE.test(l)).length >= Math.max(2, lines.length * 0.8);
  for (const block of single ? lines : text.split(/\n\s*\n/).filter((b) => b.trim())) {
    const got: Record<string, string> = {}, rest: string[] = [];
    for (const line of block.split('\n')) { const m = line.match(LABEL); if (m) got[m[1].toLowerCase()] = m[2].trim(); else if (line.trim()) rest.push(line.trim()); }
    const bare = rest.join(', ').replace(PHONE, ' ').replace(EMAIL, ' ').replace(/[|<>]/g, ' ').replace(/\s*,(?:\s*,)+/g, ',').replace(/^[\s,:-]+|[\s,:-]+$/g, '');
    const parts = bare.split(/\s*[,–—]\s*|\s+-\s+/).filter(Boolean), lead = parts[0] && /^[\p{L}\p{M} .']{2,40}$/u.test(parts[0]) && !HAS.size.test(parts[0]) && !/\b(?:in|near|for|flat|home|house|land|rent)\b/i.test(parts[0]) ? parts[0] : '';
    const name = got.name ?? got.from ?? lead;
    const want = [got.requirement, got['looking for'], got['interested in'], got.property, got.project, got.message, got.query, got.enquiry, got.location, got.budget && `budget ${got.budget}`].filter(Boolean).join(', ') || parts.slice(lead && name === lead ? 1 : 0).join(', ');
    add({ name: (name ?? '').replace(PHONE, '').replace(EMAIL, '').replace(/[<>]/g, ''), phone: got.mobile ?? got.phone ?? got.contact ?? got.number ?? block, email: got.email ?? got['e-mail'] ?? block, want, source: portal(got.source ?? block) });
  }
  return { rows, skipped };
}

export const COMPANY_KINDS = ['developer', 'builder', 'investor'] as const;
export type CompanyKind = (typeof COMPANY_KINDS)[number];
export interface CompanyRow { name: string; kind: CompanyKind; city: string; web: string; phone: string; email: string }
/** One spelling for a company, so "ABC Homes Pvt. Ltd." and "abc homes" count as the same. */
export const companyKey = (name: string): string => name.toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{M}\d ]/gu, ' ').replace(/\b(?:private|pvt|limited|ltd|llp|india|the|co|company)\b/g, ' ').replace(/\s+/g, ' ').trim();
const kindOf = (s: string): CompanyKind => (/invest|fund|capital|\breit\b|equity|asset manag/i.test(s) ? 'investor' : /build|contract/i.test(s) ? 'builder' : 'developer');

/** Reads companies from a pasted sheet with a header row, or one on each line: name, type, city, website, phone or email. */
export function readCompanies(input: string): { rows: CompanyRow[]; skipped: number } {
  const lines = input.replace(/\r/g, '').slice(0, 60_000).split('\n').filter((l) => l.trim()), rows: CompanyRow[] = []; let skipped = 0;
  if (!lines.length) return { rows, skipped };
  const sep = lines[0].includes('\t') ? '\t' : ',', head = csvLine(lines[0], sep).map((h) => h.toLowerCase());
  const col = (re: RegExp) => head.findIndex((h) => re.test(h)), nm = col(/^(?:company|developer|builder|investor|firm|promoter)?\s*name|^(?:company|developer|builder|investor|firm|promoter)$/), at = { kind: col(/^(?:type|kind|category)$/), city: col(/^(?:city|district|place|location)$/) };
  const headed = nm >= 0 && (at.kind >= 0 || at.city >= 0 || head.some((h) => /^(?:web ?site|phone|mobile|e-?mail)$/.test(h)));
  for (const line of headed ? lines.slice(1) : lines) {
    const c = csvLine(line, sep), rest = headed ? [] : c.slice(1), web = c.find((x) => /^(?:https?:\/\/|www\.)|^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?$/i.test(x)) ?? '';
    const name = clean(c[headed ? nm : 0] ?? '', 120), said = headed ? c[at.kind] ?? '' : rest.find((x) => /^(?:developers?|builders?|investors?|funds?|contractors?|promoters?)$/i.test(x)) ?? '';
    const city = headed ? c[at.city] ?? '' : rest.find((x) => x !== said && x !== web && !PHONE.test(x) && !EMAIL.test(x) && /^[\p{L}\p{M} .-]{3,40}$/u.test(x)) ?? '';
    if (name.length < 3 || !/\p{L}/u.test(name) || rows.some((r) => companyKey(r.name) === companyKey(name))) { skipped++; continue; }
    rows.push({ name, kind: kindOf(said || name), city: clean(city, 60), web: clean(web, 160), phone: clean(line.match(PHONE)?.[0] ?? '', 18), email: (line.match(EMAIL)?.[0] ?? '').toLowerCase() });
  }
  return { rows, skipped };
}

const HAS = {
  budget: /\d[\d.,]*\s*(?:cr|crores?|lakhs?|lacs?|l|k|thousand)\b|₹\s*\d|\b\d{1,3}(?:,\d{2,3})+\b/i,
  size: /\d\s*(?:bhk|bed|rk)|\bland\b|sq\.?\s?(?:ft|m|feet)|\b(?:acre|guntha|plot|shop|office|studio|villa|warehouse)/i,
  time: /ready|possession|urgent|immediate|this (?:week|month)|next (?:week|month)|within|by (?:20\d\d|[a-z]{3,9} 20\d\d)|\d+ months?/i,
  money: /loan (?:is )?(?:approved|sanctioned)|pre-?approved|cash|own funds/i,
};
export interface Score { points: number; label: 'Hot' | 'Warm' | 'Early'; why: string[]; missing: ('budget' | 'size' | 'time')[] }
/** How ready a request is, from what the person wrote and how fresh it is. Never from who they are. */
export function scoreNeed(n: { want: string; at: string; phone: string }, now: number): Score {
  const hours = (now - Date.parse(n.at)) / 3_600_000, why: string[] = []; let points = 0;
  const on = (ok: boolean, p: number, w: string) => { if (ok) { points += p; why.push(w); } };
  on(HAS.budget.test(n.want), 25, 'gave a budget'); on(HAS.size.test(n.want), 20, 'gave a size or type'); on(HAS.time.test(n.want), 20, 'gave a date');
  on(HAS.money.test(n.want), 15, 'money is ready'); on(hours < 24, 15, 'asked today'); on(hours >= 24 && hours < 168, 7, 'asked this week'); on(Boolean(n.phone), 5, 'left a mobile number');
  return { points, label: points >= 60 ? 'Hot' : points >= 35 ? 'Warm' : 'Early', why, missing: (['budget', 'size', 'time'] as const).filter((k) => !HAS[k].test(n.want)) };
}

/* ---------- messages a person sends ---------- */
export type Lang = 'en' | 'mr';
export type MessageKind = 'reply' | 'visit' | 'after' | 'rent' | 'renewal';
const ASK: Record<Lang, Record<'budget' | 'size' | 'time' | 'visit', string>> = {
  en: { budget: 'What budget should we stay within?', size: 'What size or type do you need?', time: 'By when do you want it?', visit: 'Which day suits you for a visit?' },
  mr: { budget: 'तुमचे बजेट किती आहे?', size: 'कोणता आकार किंवा प्रकार हवा आहे?', time: 'कधीपर्यंत हवे आहे?', visit: 'भेटीसाठी कोणता दिवस सोयीचा आहे?' },
};
/** Drafts a WhatsApp message. It asks only for what the person has not told us yet. A person reads it and sends it. */
export function draft(kind: MessageKind, lang: Lang, o: { name: string; from: string; want?: string; at?: string; phone?: string; amount?: string; place?: string; date?: string }): string {
  const nm = o.name === 'Name not given' ? '' : ` ${o.name.split(' ')[0]}`, en = lang === 'en', stop = en ? 'Reply STOP and we will not write again.' : 'संदेश नको असल्यास STOP लिहा.';
  const place = o.place || (en ? '[PLACE]' : '[ठिकाण]'), date = o.date || (en ? '[DAY AND TIME]' : '[दिवस व वेळ]');
  if (kind === 'reply') {
    const miss = scoreNeed({ want: o.want ?? '', at: o.at ?? '', phone: '' }, 0).missing, qs = (miss.length ? miss : ['visit' as const]).map((k) => ASK[lang][k]).join('\n');
    return en ? `Hello${nm}, this is ${o.from}. You asked about: ${o.want}.\n\n${qs}\n\n${stop}` : `नमस्कार${nm}, ${o.from} कडून. तुम्ही विचारले होते: ${o.want}.\n\n${qs}\n\n${stop}`;
  }
  if (kind === 'visit') return en ? `Hello${nm}, your visit is set for ${date} at ${place}. Please ask to see the MahaRERA record or title papers there. Reply if you need another time.\n${o.from}` : `नमस्कार${nm}, तुमची भेट ${date} रोजी ${place} येथे ठरली आहे. तेथे MahaRERA नोंद किंवा मालकीची कागदपत्रे पाहा. वेळ बदलायची असल्यास कळवा.\n${o.from}`;
  if (kind === 'after') return en ? `Hello${nm}, how was the visit? What did you like, and what would stop you?\n${o.from}` : `नमस्कार${nm}, भेट कशी झाली? काय आवडले आणि काय अडचण वाटते?\n${o.from}`;
  if (kind === 'rent') return en ? `Hello${nm}, a reminder that ${o.amount} rent for ${place} is due. If you have already paid, please send the reference.\n${o.from}` : `नमस्कार${nm}, ${place} चे ${o.amount} भाडे देय आहे. भरले असल्यास कृपया संदर्भ क्रमांक पाठवा.\n${o.from}`;
  return en ? `Hello${nm}, the agreement for ${place} ends on ${date}. Would you like to renew it?\n${o.from}` : `नमस्कार${nm}, ${place} चा करार ${date} रोजी संपतो. तुम्हाला नूतनीकरण करायचे आहे का?\n${o.from}`;
}
export const waLink = (phone: string, text: string) => { const d = phone.replace(/\D/g, '').replace(/^0+/, ''); return `https://wa.me/${d.length === 10 ? `91${d}` : d}?text=${encodeURIComponent(text)}`; };

/** Median time to a first reply, for requests people sent us. Imported leads are left out: we do not know when they first asked. */
export function replyStats(needs: { id: string; at: string; source: string; withdrawn: boolean }[], contacts: { needId: string; at: string }[]) {
  const mins = needs.filter((n) => !n.withdrawn && !n.source.startsWith('import-')).map((n) => { const f = contacts.filter((c) => c.needId === n.id).map((c) => Date.parse(c.at)).sort((a, b) => a - b)[0]; return f === undefined ? null : (f - Date.parse(n.at)) / 60_000; });
  const done = mins.filter((m): m is number => m !== null).sort((a, b) => a - b);
  return { asked: mins.length, answered: done.length, median: done.length ? Math.round(done[done.length >> 1]) : null, withinHour: mins.length ? Math.round(done.filter((m) => m <= 60).length / mins.length * 100) : null };
}

/* ---------- checks ---------- */
export interface Check { state: 'ok' | 'fix' | 'look'; text: string }
/** Reads an advert for the things MahaRERA and fair dealing ask for. It checks wording; a person checks the picture. */
export function checkAd(text: string, find: (r: string) => Project | undefined): Check[] {
  const out: Check[] = [], no = text.toUpperCase().match(/\bP[A-Z]?\d{11,13}\b/g) ?? [];
  if (!no.length) out.push({ state: 'fix', text: 'No MahaRERA project number. A registered project’s advert must show it.' });
  for (const r of new Set(no)) { const p = find(r); out.push(p ? { state: 'ok', text: `${r} is ${p.n} by ${p.d}.` } : { state: 'look', text: `${r} is not in our list of recent projects. Open the MahaRERA register and check it.` }); }
  out.push(/\bA[0-9]{11}\b/i.test(text) ? { state: 'ok', text: 'It shows an agent number.' } : { state: 'look', text: 'No agent number found. Add yours if an agent runs this advert.' });
  out.push(/maharera(?:it)?\.maharashtra\.gov\.in/i.test(text) ? { state: 'ok', text: 'It names the MahaRERA website.' } : { state: 'fix', text: 'Add the website: maharera.maharashtra.gov.in' });
  out.push({ state: 'look', text: 'Check the picture: the official QR code scans, and the number is at least as large as the contact details.' });
  const say = (re: RegExp, msg: string) => { const m = text.match(re); if (m) out.push({ state: 'fix', text: `“${m[0]}”: ${msg}` }); };
  say(/assured (?:returns?|rent(?:al)?)|guaranteed? (?:returns?|rent(?:al)?|appreciation|profit)|100% (?:safe|return)/i, 'do not promise a return.');
  say(/pre-?\s?launch|soft launch/i, 'a project cannot be advertised or sold before it is registered.');
  say(/super built-?up/i, 'state the carpet area.');
  say(/lowest price|best price|no\.? ?1\b|number one/i, 'remove it unless you can prove it.');
  say(/(?:only|no|not) (?:for )?(?:veg(?:etarian)?s?|non-?veg|muslims?|hindus?|christians?|dalits?|bachelors?|single women|brahmins?|marathis?|gujaratis?|jains?)\b|(?:veg(?:etarian)?s?|hindus?|muslims?|jains?|brahmins?) only/i, 'do not choose people by faith, community, food or marital status.');
  return out;
}

export interface ProjectCheck { verdict: 'Nothing flagged' | 'Ask before you visit' | 'Slow down'; flags: string[]; good: string[]; ask: string[] }
/** What the register says about one project, and what to ask. No flag is not a promise that a project is safe. */
export function checkProject(p: Project, all: Project[], asOf: string): ProjectCheck {
  const flags: string[] = [], good: string[] = [], ask: string[] = []; let heavy = 0;
  if (p.S) {
    if (p.e && p.e < asOf) { flags.push('Registered completion date has passed'); ask.push('Is there an occupancy certificate? Ask for a copy.'); heavy++; } else good.push('Registered and approved', 'Completion date is still ahead');
    flags.push('We do not have sales, prices or progress reports for this state');
    ask.push('How many homes have registered agreements?', 'Ask for the price in writing, per sq ft of carpet area.', 'Show me the latest quarterly report on the register.', 'Show me the title report, the approved plan and the commencement certificate.');
    return { verdict: heavy ? 'Slow down' : 'Ask before you visit', flags, good, ask };
  }
  if (p.m > 0) { flags.push(`${p.m} quarterly ${p.m === 1 ? 'report' : 'reports'} missed`); ask.push('Why were the quarterly reports to MahaRERA missed?'); if (p.m > 1) heavy++; } else good.push('No missed quarterly reports');
  if (p.x > 0) { flags.push(`Completion moved by ${Math.max(1, Math.round(p.x / 30))} months`); ask.push('What delayed completion, and what is finished today?'); if (p.x > 180) heavy++; } else good.push('Completion date has not moved');
  if (p.e && p.e < asOf) { flags.push('Registered completion date has passed'); ask.push('Is there an occupancy certificate? Ask for a copy.'); heavy++; }
  const near = all.filter((o) => o.p && o.y === p.y && o.D === p.D && o.t === p.t && o.r !== p.r).map((o) => o.p!).sort((a, b) => a - b);
  if (p.p && near.length >= 5) { const gap = Math.round((p.p / near[near.length >> 1] - 1) * 100); (Math.abs(gap) > 25 ? flags : good).push(`Price is ${Math.abs(gap)}% ${gap >= 0 ? 'above' : 'below'} the middle of ${near.length} projects in ${p.t}`); if (Math.abs(gap) > 25) ask.push(gap > 0 ? 'What explains the higher price?' : 'Why is the price lower than others nearby?'); }
  else if (!p.p) { flags.push('No sale price on the register yet'); ask.push('Ask for the price in writing, per sq ft of carpet area.'); }
  const age = p.g ? (Date.parse(asOf) - Date.parse(p.g)) / 86_400_000 : 0;
  if (age > 180 && (p.s || 0) < 5) { flags.push(`Only ${p.s || 0}% sold more than six months after registration`); ask.push('How many homes have registered agreements?'); }
  ask.push('Show me the title report, the approved plan and the commencement certificate.', 'What is the total cost with parking, GST, stamp duty and maintenance?');
  return { verdict: heavy ? 'Slow down' : flags.length ? 'Ask before you visit' : 'Nothing flagged', flags, good, ask };
}

/** Stage limits in Maharashtra’s model agreement for sale. The first line is the law’s own cap before a registered agreement. */
export const PAY_STAGES: { name: string; upTo: number }[] = [
  { name: 'Before the agreement is registered', upTo: 10 }, { name: 'Agreement registered', upTo: 30 }, { name: 'Plinth finished', upTo: 45 }, { name: 'All slabs finished', upTo: 70 },
  { name: 'Walls, plaster, floors, doors and windows', upTo: 75 }, { name: 'Sanitary fittings, stairs and lobbies', upTo: 80 }, { name: 'Outside plumbing, plaster and terrace', upTo: 85 }, { name: 'Lifts, pumps, electrics and entrance', upTo: 95 }, { name: 'Possession with the occupancy certificate', upTo: 100 },
];
export function checkPayment(price: number, paid: number, asked: number, stage: number) {
  const s = PAY_STAGES[Math.min(PAY_STAGES.length - 1, Math.max(0, stage))], limit = price * s.upTo / 100, total = paid + asked;
  return { limit, pct: price > 0 ? total / price * 100 : 0, over: Math.max(0, total - limit), upTo: s.upTo };
}

/** Leave and licence cost: 0.25% duty on the whole rent plus 10% a year of notional interest on the refundable deposit. */
export function leaseCost(rent: number, months: number, deposit: number) {
  const duty = Math.round(0.0025 * (rent * months + deposit * 0.1 * months / 12)), registration = 1000;
  return { duty, registration, total: duty + registration };
}
export function rentReturn(i: { price: number; rent: number; empty: number; costs: number; loanRate: number }) {
  const income = i.rent * Math.max(0, 12 - i.empty), net = income - i.costs;
  return { gross: i.price > 0 ? i.rent * 12 / i.price * 100 : 0, net: i.price > 0 ? net / i.price * 100 : 0, income: net, gap: i.price > 0 ? net / i.price * 100 - i.loanRate : 0 };
}

/* ---------- rentals ---------- */
export interface RentTerms { start: string; end: string; rent: number; dueDay: number }
/** Rents that have fallen due so far, and what is still unpaid. Dates are plain YYYY-MM-DD, in India. */
export function rentDue(t: RentTerms, paid: number, today: string) {
  const to = t.end < today ? t.end : today, [y1, m1] = t.start.split('-').map(Number), [y2, m2, d2] = to.split('-').map(Number);
  const last = new Date(Date.UTC(y2, m2, 0)).getUTCDate();
  let months = to < t.start ? 0 : (y2 - y1) * 12 + (m2 - m1) + (d2 >= Math.min(t.dueDay, last) ? 1 : 0);
  // The first rent is due when the stay starts, whatever the monthly due day is.
  if (to >= t.start) months = Math.max(1, months);
  const full = (Number(t.end.slice(0, 4)) - y1) * 12 + Number(t.end.slice(5, 7)) - m1 + (Number(t.end.slice(8)) >= Number(t.start.slice(8)) ? 1 : 0);
  const due = Math.min(months, Math.max(1, full)) * t.rent;
  return { due, unpaid: Math.max(0, due - paid), monthsBehind: t.rent > 0 ? Math.ceil(Math.max(0, due - paid) / t.rent) : 0 };
}
