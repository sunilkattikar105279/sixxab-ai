// Reads one project's public register facts as buying steps: what the fact is, how it compares, and what to do. Pure, safe in the browser.
// It never says a project is safe or a good buy. Comparisons use projects of the same kind in the same district.
import type { Project } from './estates-market.js';

export type Tone = 'ok' | 'ask' | 'wait';
export interface RecordRow { fact: string; compare: string; act: string; tone: Tone }
const DAY = 86_400_000;
const pct = (a: number, b: number) => (b ? Math.round(a / b * 100) : 0);
export const ageMonths = (p: Project, asOf: string) => (p.g ? Math.max(0, (Date.parse(asOf) - Date.parse(p.g)) / DAY / 30.4) : 0);
const middle = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
export const MIN_PEERS = 8;

/** What similar projects show: % sold at the same age, and the middle registered price in the same taluka. Null when there are too few. */
export function peerFacts(p: Project, all: Project[], asOf: string) {
  if (p.S) return { near: [] as Project[], sold: null, price: null, priced: 0 };
  const age = ageMonths(p, asOf), near = all.filter((o) => !o.S && o.D === p.D && o.y === p.y && o.r !== p.r);
  const same = near.filter((o) => o.u >= 20 && Math.abs(ageMonths(o, asOf) - age) <= 6), price = near.filter((o) => o.p && o.t === p.t).map((o) => o.p!);
  return { near, sold: same.length >= MIN_PEERS ? middle(same.map((o) => o.s)) : null, price: price.length >= MIN_PEERS ? middle(price) : null, priced: price.length };
}

export function readRecord(p: Project, all: Project[], asOf: string): RecordRow[] {
  const rows: RecordRow[] = [], add = (tone: Tone, fact: string, compare: string, act: string) => rows.push({ tone, fact, compare, act });
  const left = p.e ? Math.round((Date.parse(p.e) - Date.parse(asOf)) / DAY / 30.4) : null, age = ageMonths(p, asOf);
  if (left !== null) {
    if (left < 0) add('wait', 'The finish date has passed', 'Active projects should finish by this date', 'Ask for the occupancy certificate before you pay anything more.');
    else add('ok', `${left} months to the registered finish date`, 'This is the date the law holds the builder to', left > 48 ? 'Count rent and loan interest for the whole wait. Get this date in your agreement.' : 'Get this same date in your agreement. If it is later there, ask why.');
  }
  if (p.S) { add('ask', 'No sales, price or report facts for this state', 'We hold registration and dates only', 'Open the project on the state register and read its latest quarterly report.'); return rows; }
  const { near, sold: typical, price, priced } = peerFacts(p, all, asOf), clean = pct(near.filter((o) => o.m === 0).length, near.length);
  if (p.m > 0) add(p.m > 1 ? 'wait' : 'ask', `${p.m} quarterly ${p.m === 1 ? 'report' : 'reports'} missed`, near.length >= MIN_PEERS ? `${clean}% of similar projects here missed none` : 'Too few similar projects to compare', 'Ask for the latest progress report in writing. Do not book until you have it.');
  else add('ok', 'No quarterly report missed', near.length >= MIN_PEERS ? `${clean}% of similar projects here missed none` : 'Too few similar projects to compare', 'Read the latest report on the register and match it with what you see on site.');
  if (p.x > 0) add(p.x > 180 ? 'wait' : 'ask', `Finish date moved by ${Math.max(1, Math.round(p.x / 30))} months`, near.length >= MIN_PEERS ? `${pct(near.filter((o) => o.x > 0).length, near.length)}% of similar projects here have moved theirs` : 'Too few similar projects to compare', 'Ask what caused it and what is finished today. Plan for one more delay.');
  if (p.u > 0) {
    const slow = typical !== null && age > 6 && p.s < typical / 2;
    add(slow ? 'ask' : 'ok', `${p.s}% sold in ${Math.max(1, Math.round(age))} months`, typical === null ? 'Too few projects of the same age to compare' : `Similar projects of the same age: ${typical}% sold`, slow ? 'Slow sales can mean room to talk on price, or a problem. Ask why before you offer.' : p.s >= 70 ? 'Few homes are left. Do not let that rush the checks.' : age <= 6 ? 'Too new to judge. Early sales say little.' : 'Ask which floors and sizes are unsold, then compare their price.');
  }
  if (p.p && price) { const g = Math.round((p.p / price - 1) * 100); add(Math.abs(g) > 25 ? 'ask' : 'ok', `Average registered price: ₹${p.p.toLocaleString('en-IN')} per sq ft`, `${Math.abs(g)}% ${g >= 0 ? 'above' : 'below'} the middle of ${priced} similar projects`, g > 25 ? 'Ask what the extra price buys: location, size, finish or brand.' : g < -25 ? 'Ask what is left out, and whether these are older sales.' : 'Compare your quote with this average, both on carpet area.'); }
  else if (p.p) add('ok', `Average registered price: ₹${p.p.toLocaleString('en-IN')} per sq ft`, 'Too few similar projects to compare', 'Compare your quote with this average, both on carpet area.');
  else add('ask', 'No registered sale price yet', 'The register gives us no price to compare', 'Get the full price in writing per sq ft of carpet, and compare three nearby projects.');
  if (!p.z) {
    const own = all.filter((o) => o.i === p.i && o.r !== p.r), missed = own.filter((o) => o.m > 0).length;
    if (own.length) add(missed > own.length / 3 ? 'ask' : 'ok', `${own.length} other active ${own.length === 1 ? 'project' : 'projects'} by this builder`, `${missed} of ${own.length} missed a report`, 'Visit one finished building by this builder and speak to a resident.');
    else add('ask', 'No other active project by this builder here', 'Our list holds active projects only', 'Ask for two finished buildings, visit them and speak to a resident.');
  }
  return rows;
}

/** The next step, from the rows. It is about how much checking is left, not whether to buy. */
export const nextStep = (rows: RecordRow[]) => (rows.some((r) => r.tone === 'wait') ? 'Pause until you have answers' : rows.filter((r) => r.tone === 'ask').length ? 'Visit, with these questions' : 'Good enough to visit');
