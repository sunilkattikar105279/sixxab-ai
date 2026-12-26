// SIXXAB Estates market analysis: every property type, one method. Pure functions over the project list, so the browser,
// the city pages and the agents all give the same answer. It describes what the register shows; it never forecasts a price.
/** S is set for a state other than Maharashtra: only register facts are known there, not sales or reports. */
export interface Project { S?: string; z?: number; r: string; i: string; n: string; d: string; l?: string | null; t?: string | null; D: string; y: 'R' | 'M' | 'C' | 'P'; u: number; s: number; p?: number | null; a?: number | null; b?: number | null; m: number; x: number; e?: string | null; g?: string | null }
export type MarketType = 'R' | 'M' | 'C' | 'P';
export const TYPE_NAME: Record<MarketType, string> = { R: 'Homes', M: 'Mixed use', C: 'Shops and offices', P: 'Land: registered plots' };

export type Basis = 'measured' | 'researched' | 'check';
export interface Factor { id: string; group: string; name: string; why: string; basis: Basis; types: string }
/** Everything that moves a property decision, and honestly where each answer comes from. types: H homes, C commercial, L land, T rent, W warehouse. */
export const FACTORS: Factor[] = [
  ['rate', 'Money', 'Interest rate', 'Sets the EMI, and so how much a buyer can pay', 'researched', 'HCLW'],
  ['tax', 'Money', 'Stamp duty, GST and registration', 'Adds about 6 to 13% to the price', 'researched', 'HCLW'],
  ['yield', 'Money', 'Rent against price', 'Shows if the price is backed by rent', 'check', 'HCTW'],
  ['income', 'Demand', 'Jobs and incomes nearby', 'New offices and factories bring buyers and tenants', 'researched', 'HCTW'],
  ['sold', 'Demand', 'Share already sold', 'The clearest sign of real demand', 'measured', 'HCL'],
  ['sales', 'Demand', 'Citywide sales', 'Shows if the whole city is speeding up or slowing', 'researched', 'H'],
  ['asks', 'Demand', 'Requests on this platform', 'Early sign of what people want', 'measured', 'HCLT'],
  ['unsold', 'Supply', 'Unsold units', 'Heavy stock gives buyers room to negotiate', 'measured', 'HCL'],
  ['stock', 'Supply', 'Citywide unsold stock', 'Includes older projects that this list leaves out', 'researched', 'H'],
  ['pipeline', 'Supply', 'Units due by year', 'Many handovers together push rents and resale down', 'measured', 'HCLT'],
  ['price', 'Price', 'Price per sq ft and its spread', 'A wide spread means the street matters more than the city', 'measured', 'HCL'],
  ['circle', 'Price', 'Ready reckoner rate', 'Stamp duty uses it when it is higher than the price', 'check', 'HCLW'],
  ['infra', 'Place', 'Metro, road, port and airport', 'Helps when it opens, not when it is announced', 'researched', 'HCLTW'],
  ['access', 'Place', 'Road width, water, power, drainage', 'Decides what can be built and lived in', 'check', 'HCLW'],
  ['hazard', 'Place', 'Flood line, slope, coast, forest', 'Can stop building altogether', 'check', 'HCLW'],
  ['delay', 'Delivery', 'Completion moved', 'Shows how often builders slip here', 'measured', 'HCL'],
  ['reports', 'Delivery', 'Missed quarterly reports', 'An early warning about a builder', 'measured', 'HCL'],
  ['title', 'Legal', 'Clear title and 7/12 record', 'The first check for any land', 'check', 'HCLW'],
  ['zone', 'Legal', 'Development plan zone and FSI', 'Sets the use and the buildable area', 'check', 'CLW'],
  ['farmer', 'Legal', 'Who may buy farm land', 'Farm land is generally limited to agriculturists', 'check', 'L'],
  ['tenure', 'Legal', 'Class 2 land, tenancy, acquisition', 'May need permission or a premium', 'check', 'LW'],
  ['lease', 'Income', 'Vacancy, lease length, tenant quality', 'Decides commercial value', 'check', 'CW'],
].map(([id, group, name, why, basis, types]) => ({ id, group, name, why, basis: basis as Basis, types }));

export interface Filter { district?: string; taluka?: string; type?: MarketType | '' }
export interface Market {
  projects: number; units: number; soldPct: number | null; unsold: number; price: { median: number; low: number; high: number; n: number } | null;
  due: [string, number][]; delayedPct: number; reportsPct: number; top5Pct: number; seasoned: number;
}
export const MIN_PRICES = 5;
const quant = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, f = Math.floor(i); return s[f] + (s[Math.ceil(i)] - s[f]) * (i - f); };
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);
export const pick = (P: Project[], f: Filter) => P.filter((p) => (!f.district || p.D === f.district) && (!f.taluka || p.t === f.taluka) && (!f.type || p.y === f.type));

/** asOf: the day the register was read. Sold share counts only projects registered six months or more, since new launches have had no time to sell. */
export function analyse(P: Project[], f: Filter, asOf: string): Market {
  const a = pick(P, f), old = new Date(Date.parse(asOf) - 182 * 86_400_000).toISOString().slice(0, 10);
  const sold = (p: Project) => p.u * p.s / 100, sum = (x: Project[], g: (p: Project) => number) => x.reduce((t, p) => t + g(p), 0);
  const units = sum(a, (p) => p.u), seasoned = a.filter((p) => p.g && p.g <= old && p.u > 0), prices = a.flatMap((p) => (p.p ? [p.p] : []));
  const due = new Map<string, number>(), by = new Map<string, number>();
  for (const p of a) { if (p.e) due.set(p.e.slice(0, 4), (due.get(p.e.slice(0, 4)) ?? 0) + p.u); by.set(p.i, (by.get(p.i) ?? 0) + p.u); }
  return {
    projects: a.length, units, soldPct: seasoned.length >= MIN_PRICES ? pct(sum(seasoned, sold), sum(seasoned, (p) => p.u)) : null, unsold: Math.round(units - sum(a, sold)), seasoned: seasoned.length,
    price: prices.length >= MIN_PRICES ? { median: Math.round(quant(prices, 0.5)), low: Math.round(quant(prices, 0.25)), high: Math.round(quant(prices, 0.75)), n: prices.length } : null,
    due: [...due].sort((x, y) => (x[0] < y[0] ? -1 : 1)), delayedPct: pct(a.filter((p) => p.x > 0).length, a.length), reportsPct: pct(a.filter((p) => p.m > 0).length, a.length),
    top5Pct: pct([...by.values()].sort((x, y) => y - x).slice(0, 5).reduce((x, y) => x + y, 0), units),
  };
}

export interface Reading { balance: 'Buyers have room' | 'Balanced' | 'Sellers have the edge' | 'Not enough data'; confidence: 'High' | 'Medium' | 'Low'; reasons: string[] }
/** Compares a market with the same type across Maharashtra. Two of the three signs must agree before it leans either way. */
export function read(m: Market, state: Market): Reading {
  const reasons: string[] = []; let lean = 0;
  const confidence = m.seasoned >= 30 && (m.price?.n ?? 0) >= 30 ? 'High' : m.seasoned >= 10 && (m.price?.n ?? 0) >= MIN_PRICES ? 'Medium' : 'Low';
  if (m.soldPct === null || state.soldPct === null || confidence === 'Low') return { balance: 'Not enough data', confidence: 'Low', reasons: ['It takes ten projects on sale for six months, and five with registered prices, to compare fairly.'] };
  const d = m.soldPct - state.soldPct;
  if (Math.abs(d) >= 3) { lean += Math.sign(d); reasons.push(`${m.soldPct}% sold in projects over six months old, ${d > 0 ? 'above' : 'below'} the state's ${state.soldPct}%`); } else reasons.push(`${m.soldPct}% sold, close to the state's ${state.soldPct}%`);
  const size = m.projects ? m.unsold / m.projects : 0, s0 = state.projects ? state.unsold / state.projects : 0;
  if (s0 && Math.abs(size / s0 - 1) >= 0.2) { lean -= Math.sign(size - s0); reasons.push(`${Math.round(size)} unsold units per project, against ${Math.round(s0)} across the state`); }
  if (Math.abs(m.reportsPct - state.reportsPct) >= 4) { lean -= Math.sign(m.reportsPct - state.reportsPct); reasons.push(`${m.reportsPct}% of projects missed a report, against ${state.reportsPct}%`); }
  return { balance: lean >= 2 ? 'Sellers have the edge' : lean <= -2 ? 'Buyers have room' : 'Balanced', confidence, reasons };
}

/** Comparable registered projects and a price range. A guide for a conversation, not a valuation report. */
export function estimate(P: Project[], f: Filter & { place?: string }, area: number) {
  const priced = pick(P, f).filter((p) => p.p), w = (f.place ?? '').toLowerCase().trim();
  const near = w.length > 2 ? priced.filter((p) => `${p.l ?? ''} ${p.t ?? ''}`.toLowerCase().includes(w)) : [];
  const used = near.length >= MIN_PRICES ? near : priced;
  if (used.length < MIN_PRICES || !(area > 0)) return null;
  const v = used.map((p) => p.p as number), at = (q: number) => Math.round(quant(v, q));
  return { level: near.length >= MIN_PRICES ? 'locality' as const : 'wider area' as const, n: used.length, psf: [at(0.25), at(0.5), at(0.75)], value: [at(0.25) * area, at(0.5) * area, at(0.75) * area], comps: [...used].sort((x, y) => Math.abs((x.p as number) - at(0.5)) - Math.abs((y.p as number) - at(0.5))).slice(0, 5) };
}

export const emi = (loan: number, ratePct: number, years: number) => { const r = ratePct / 1200, n = years * 12; return r ? loan * r / (1 - (1 + r) ** -n) : loan / n; };
export const loanFor = (monthly: number, ratePct: number, years: number) => { const r = ratePct / 1200, n = years * 12; return r ? monthly * (1 - (1 + r) ** -n) / r : monthly * n; };

export interface LandInput { areaSqm: number; fsi: number; efficiency: number; salePsf: number; buildPsf: number; otherPct: number; marginPct: number }
/** What a builder could pay for land: sales, less building, fees and margin. */
export function landValue(i: LandInput) {
  const built = i.areaSqm * 10.7639 * i.fsi, sales = built * i.efficiency / 100 * i.salePsf, build = built * i.buildPsf, other = sales * i.otherPct / 100, margin = sales * i.marginPct / 100;
  const land = sales - build - other - margin;
  return { builtSqft: built, sales, build, other, margin, land, perSqm: i.areaSqm ? land / i.areaSqm : 0 };
}
/** One-time premium for changing farm land to other use, on the government's yearly rate (Maharashtra, from 31 December 2025). */
export const conversionPremium = (areaSqm: number, ratePerSqm: number) => areaSqm * ratePerSqm * (areaSqm <= 1000 ? 0.001 : areaSqm <= 4000 ? 0.0025 : 0.005);

export const LAND_CHECKS: { id: string; ask: string; stop: boolean }[] = [
  { id: 'owner', ask: 'The seller’s name is on the current 7/12 extract, and every co-owner agrees', stop: true },
  { id: 'title', ask: 'A lawyer searched the title for 30 years and found no loan, case or claim', stop: true },
  { id: 'use', ask: 'The development plan allows your intended use', stop: true },
  { id: 'buyer', ask: 'You may legally buy it (farm land is generally limited to agriculturists)', stop: true },
  { id: 'class', ask: 'It is Class 1 land, or permission for Class 2 land is in hand', stop: true },
  { id: 'road', ask: 'There is a legal access road wide enough for the plan', stop: true },
  { id: 'limits', ask: 'It is outside flood, coastal, forest and acquisition limits', stop: true },
  { id: 'survey', ask: 'A government survey matches the area and boundaries on site', stop: false },
  { id: 'service', ask: 'Water, power and drainage are available or priced', stop: false },
  { id: 'rera', ask: 'If it is a plotted project, its MahaRERA number is active', stop: false },
];
export function landVerdict(yes: string[]) {
  const open = LAND_CHECKS.filter((c) => !yes.includes(c.id)), stops = open.filter((c) => c.stop);
  return { done: LAND_CHECKS.length - open.length, verdict: stops.length ? 'Do not pay yet' : open.length ? 'Close: finish the last checks' : 'Ready for your lawyer’s final sign-off', open };
}
