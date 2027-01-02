// What the six supply platforms share: Energy, Labs, Freight, Skills, Kitchens and Junction. Each one's own rules, sums and words sit in
// core/<name>.ts; this file holds the types, the advert checks that apply everywhere and the agent team they all start from.
// No page code here, so the same file runs on the server and in the browser.
export type RuleLevel = 'ok' | 'licence' | 'lawyer' | 'never';
/** One line of a rules pack: what we may earn from or do, and why. `src` is the public source to read before relying on it. */
export interface Rule { level: RuleLevel; what: string; why: string; src?: string }
export const RULE_LABEL: Record<RuleLevel, string> = { ok: 'Open', licence: 'Licence first', lawyer: 'Lawyer first', never: 'Never' };

export interface CalcField { id: string; value: number; min: number; max: number; step: number }
export interface CalcResult { id: string; kind: 'inr' | 'num' | 'years' | 'months'; value: number | null }
export interface Calc { fields: CalcField[]; run(v: Record<string, number>): CalcResult[] }

/** Reads what someone typed: an empty or impossible number falls back to the start value, and every number stays inside its limits. */
export function readFields(calc: Calc, raw: Record<string, unknown>): Record<string, number> {
  return Object.fromEntries(calc.fields.map((f) => {
    const typed = raw[f.id], n = typed === '' || typed == null ? NaN : Number(typed);
    return [f.id, Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, n)) : f.value];
  }));
}
/** A whole number of periods until something has paid for itself, or null when it never does at these numbers. */
export const payback = (cost: number, gain: number): number | null => (gain > 0 ? cost / gain : null);

export type AdRule = [RegExp, string];
const EVERYWHERE: AdRule[] = [
  [/\b(guarantee[ds]?|assured|sure[- ]shot|risk[- ]?free)\b|\b100\s?%/i, 'Remove the guarantee. Say what you do and what it costs.'],
  [/\b(best|no\.?\s?1|number one|cheapest|lowest price|leading|most trusted|world[- ]class)\b/i, 'Remove the claim, or replace it with a fact you can prove.'],
  [/\b(hurry|last chance|act now|only \d+ left|today only)\b/i, 'Remove the pressure. Give the real end date or count.'],
  [/सबसे (अच्छ|सस्त|बेहतर)|सर्वात (चांगल|स्वस्त)|सर्वोत्तम|सर्वश्रेष्ठ|नंबर (1|१|वन)/, 'Remove the claim, or replace it with a fact you can prove.'],
  [/गारंटी|हमखास|खात्रीशीर|(100|१००)\s?(%|टक्के|प्रतिशत)/, 'Remove the guarantee. Say what you do and what it costs.'],
  [/जल्दी करें|त्वरा करा|घाई करा|आखिरी मौका|शेवटची संधी/, 'Remove the pressure. Give the real end date or count.'],
];
const MAX_ADVERT = 5000;
/** Builds a platform's advert checker. An empty answer means nothing was found, not that the advert is approved: a person still reads it. */
export const advertCheck = (own: AdRule[]) => (text: string): [string, string][] =>
  [...EVERYWHERE, ...own].reduce<[string, string][]>((found, [re, why]) => {
    const word = re.exec(text.slice(0, MAX_ADVERT))?.[0].trim();
    return word && !found.some((f) => f[0] === word) ? [...found, [word, why]] : found; // the same words are named once, whichever language's rule caught them
  }, []);

export interface SupplyAgent { id: string; name: string; job: string; never: string; starter: string }
/** What changes between the teams: the trade words in each job. */
export interface TeamWords { buyers: string; suppliers: string; papers: string; quote: string; campaign: string; numbers: string }
/** The eight agents every supply platform starts with. They draft; a person approves, sends, signs and pays. */
export const supplyTeam = (w: TeamWords): SupplyAgent[] => [
  { id: 'desk', name: 'Desk Manager', job: 'Reads every request, quote and follow-up and ranks the day’s work.', never: 'Contacts anyone', starter: 'Write today’s desk plan: the five jobs that matter most, who does each, and what needs the owner.' },
  { id: 'scout', name: 'Supplier Scout', job: `Finds ${w.suppliers} in public registers and lists the owner provides.`, never: 'Collects personal phone numbers', starter: `Write a checklist for finding 20 ${w.suppliers} in one city: where to look, what to record, what to skip.` },
  { id: 'clerk', name: 'Papers Clerk', job: `Asks suppliers for ${w.papers} and flags what is missing.`, never: 'Marks a licence as valid; a person does that', starter: `Write a check sheet for a new supplier: ${w.papers}, address, references and warning signs.` },
  { id: 'match', name: 'Matching Agent', job: `Lines up suppliers for ${w.buyers} by service, place and checked papers, and gives the reasons.`, never: 'Lets a payment change the order', starter: `Explain to ${w.buyers} how to choose between three suppliers, and what to ask each one.` },
  { id: 'quote', name: 'Quote Agent', job: 'Puts quotes on the same basis, with tax, time and warranty, and shows the difference.', never: 'Chooses for the buyer', starter: `Draft a quote request for ${w.quote} that makes three answers easy to compare.` },
  { id: 'numbers', name: 'Numbers Agent', job: `Works out ${w.numbers} from the customer’s own figures.`, never: 'Promises a saving, a profit or a result', starter: `Show how to work out ${w.numbers} step by step, listing every figure the customer must supply.` },
  { id: 'studio', name: 'Campaign Studio', job: 'Drafts adverts and posts from facts the business gave, and checks them against the advert rules.', never: 'Invents a result, price or review', starter: `Write a three-post campaign for ${w.campaign}, using only facts marked as supplied or [CHECK].` },
  { id: 'follow', name: 'Follow-up Agent', job: 'Drafts a reply when a request, quote or enquiry has gone quiet.', never: 'Sends without a yes', starter: 'Draft three follow-ups for a quote that is 2, 5 and 10 days old: friendly, useful, final.' },
];

const SMALL = 100;
export interface CalcWords { none: string; years: string; months: string }
/** One calculator answer as a person reads it. The page builder and the browser both use this, so they always agree. */
export function showResult(r: CalcResult, w: CalcWords): string {
  if (r.value === null || !Number.isFinite(r.value)) return w.none;
  const n = (v: number, d = 0) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: d }).format(Math.abs(v));
  if (r.kind === 'years') return `${n(r.value, 1)} ${w.years}`;
  if (r.kind === 'months') return `${n(Math.ceil(r.value))} ${w.months}`;
  const cents = Math.abs(r.value) < SMALL && !Number.isInteger(r.value) ? 2 : 0;
  return `${r.value < 0 ? '−' : ''}${r.kind === 'inr' ? '₹' : ''}${n(r.value, cents)}`;
}
