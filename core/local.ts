// Homsaya (the SIXXAB Local services) rules: the neighbourhood businesses that start in west Pune, what each one costs, the sums on each page and who
// may ask for what. No page code here, so the browser, the server and the build all use the same numbers.
export type BusinessId = 'press' | 'homsaya' | 'water' | 'waste' | 'homewatch' | 'career' | 'frontdesk' | 'office' | 'factory' | 'energy' | 'maker' | 'care';
/** What a page's calculator shows: rupees, hours, weeks, or a yes/no about a rule. */
export type Unit = 'inr' | 'hours' | 'weeks' | 'rule';
export interface Field { id: string; value: number; min: number; max: number; step?: number }
export interface Calculator { fields: Field[]; unit: Unit; sum: (v: Record<string, number>) => number }
export interface LocalBusiness {
  id: BusinessId; name: string;
  /** Page, ink and accent colours. Deep blue and teal on light tints (SIXXAB standard, 31 December 2026); each business has its own tint. */
  bg: string; ink: string; accent: string;
  /** The proposed price in rupees and what it buys. The owner confirms it before launch. */
  price: number; per: 'piece' | 'month' | 'flat' | 'check' | 'seat' | 'project';
  buyer: 'home' | 'society' | 'business' | 'person' | 'parent';
  calculator: Calculator | null;
  /** Kept shut by this desk, whatever the switches say. Gives the reason in plain words. */
  closed?: string;
}

const HOURS_IN_COURSE = 48, DAYS_IN_MONTH = 30, WORK_DAYS = 26;
const PRESS_PLAN_PIECES = 40, PRESS_PLAN = 15, PRESS_SINGLE = 18;
/** Homsaya: our monthly fee, and the lowest hourly pay we will arrange. The state's unskilled rate for Pune worked out to about ₹68 an hour in July to December 2026. */
const HELP_FEE = 599, HELP_PAY_MIN = 70, HELP_PAY = 100;
const WATER_FLAT_FEE = 25, OFFICE_FEE = 10_000, WATCH_FEE = 1_500, MANAGER_SHARE = 0.1;
const SOLAR_PER_KW = 18_000, SOLAR_MAX_KW = 500, SOLAR_KW_PER_HOME = 3;
/** Solid Waste Management Rules 2026: any one of these makes a society a bulk waste generator. */
export const WASTE_LIMITS = { area: 20_000, water: 40_000, waste: 100 } as const;
const field = (id: string, value: number, min: number, max: number, step = 1): Field => ({ id, value, min, max, step });

export const BUSINESSES: LocalBusiness[] = [
  { id: 'press', name: 'Homsaya Press', bg: '#e6eff8', ink: '#0b2545', accent: '#1d5fa8', price: PRESS_PLAN, per: 'piece', buyer: 'home',
    calculator: { fields: [field('pieces', 40, 15, 400, 5)], unit: 'inr', sum: (v) => v.pieces * (v.pieces >= PRESS_PLAN_PIECES ? PRESS_PLAN : PRESS_SINGLE) } },
  { id: 'homsaya', name: 'Homsaya Help', bg: '#e3f2f1', ink: '#0b2545', accent: '#0d6b73', price: HELP_FEE, per: 'month', buyer: 'home',
    calculator: { fields: [field('hours', 2, 1, 8), field('days', 26, 4, 26), field('pay', HELP_PAY, HELP_PAY_MIN, 500, 5)], unit: 'inr', sum: (v) => v.hours * v.days * v.pay + HELP_FEE },
    closed: 'Home help stays shut until a lawyer confirms the Maharashtra placement agency registration. Remove this line only with that advice in hand.' },
  { id: 'water', name: 'Homsaya Water', bg: '#dff1f8', ink: '#0b2545', accent: '#0a6890', price: WATER_FLAT_FEE, per: 'flat', buyer: 'society',
    calculator: { fields: [field('tankers', 6, 0, 60), field('rate', 1300, 300, 6000, 50)], unit: 'inr', sum: (v) => v.tankers * v.rate * DAYS_IN_MONTH } },
  { id: 'waste', name: 'Homsaya Waste', bg: '#e1f2ea', ink: '#0b2545', accent: '#0f766e', price: 2_500, per: 'check', buyer: 'society',
    calculator: { fields: [field('area', 18000, 500, 500000, 500), field('water', 45000, 0, 2000000, 1000), field('waste', 90, 0, 5000, 5)], unit: 'rule',
      sum: (v) => (v.area >= WASTE_LIMITS.area || v.water >= WASTE_LIMITS.water || v.waste >= WASTE_LIMITS.waste ? 1 : 0) } },
  { id: 'homewatch', name: 'Homsaya Watch', bg: '#eceff8', ink: '#0b2545', accent: '#1e4e8c', price: WATCH_FEE, per: 'month', buyer: 'person',
    calculator: { fields: [field('rent', 30000, 5000, 300000, 1000)], unit: 'inr', sum: (v) => Math.max(0, Math.round(v.rent * MANAGER_SHARE - WATCH_FEE) * 12) } },
  { id: 'career', name: 'Homsaya Skills', bg: '#e8ebf8', ink: '#0b2545', accent: '#3b4ca8', price: 499, per: 'seat', buyer: 'person',
    calculator: { fields: [field('hours', 6, 1, 40)], unit: 'weeks', sum: (v) => Math.ceil(HOURS_IN_COURSE / v.hours) } },
  { id: 'frontdesk', name: 'Homsaya Front Desk', bg: '#e2f3f1', ink: '#0b2545', accent: '#0f766e', price: 8_000, per: 'month', buyer: 'business',
    calculator: { fields: [field('missed', 5, 0, 200), field('booked', 20, 0, 100, 5), field('bill', 800, 50, 50000, 50)], unit: 'inr', sum: (v) => Math.round((v.missed * v.booked * v.bill * WORK_DAYS) / 100) } },
  { id: 'office', name: 'Homsaya Office', bg: '#edf2f6', ink: '#0b2545', accent: '#245a86', price: OFFICE_FEE, per: 'month', buyer: 'society',
    calculator: { fields: [field('flats', 200, 10, 5000, 10)], unit: 'inr', sum: (v) => Math.round(OFFICE_FEE / v.flats) } },
  { id: 'factory', name: 'Homsaya Quotes', bg: '#e2ecf0', ink: '#0b2545', accent: '#0b5e77', price: 15_000, per: 'month', buyer: 'business',
    calculator: { fields: [field('quotes', 40, 1, 2000), field('minutes', 45, 5, 600, 5)], unit: 'hours', sum: (v) => Math.round((v.quotes * v.minutes) / 60) } },
  { id: 'energy', name: 'Homsaya Energy', bg: '#dff2f6', ink: '#0b2545', accent: '#0e6f8a', price: 40_000, per: 'project', buyer: 'society',
    calculator: { fields: [field('kw', 50, 1, 1000), field('homes', 200, 1, 5000, 10)], unit: 'inr', sum: (v) => Math.min(v.kw, v.homes * SOLAR_KW_PER_HOME, SOLAR_MAX_KW) * SOLAR_PER_KW } },
  { id: 'maker', name: 'Homsaya Makers', bg: '#dff4ef', ink: '#0b2545', accent: '#0b706b', price: 2_500, per: 'month', buyer: 'parent',
    calculator: { fields: [field('weeks', 4, 1, 52)], unit: 'inr', sum: (v) => Math.round((2_500 / 4) * v.weeks) } },
  { id: 'care', name: 'Homsaya Care', bg: '#eef1f7', ink: '#0b2545', accent: '#2f5d8a', price: 4_999, per: 'month', buyer: 'person', calculator: null,
    closed: 'Care needs a licensed partner and a person on call day and night. Requests about health go through SIXXAB Health only.' },
];
export const business = (id: unknown): LocalBusiness | undefined => BUSINESSES.find((b) => b.id === id);
/** Clamps what was typed to each field's range, then does the sum. */
export function calculate(b: LocalBusiness, typed: Record<string, unknown>): number | null {
  if (!b.calculator) return null;
  const v = Object.fromEntries(b.calculator.fields.map((f) => { const n = Number(typed[f.id]); return [f.id, Number.isFinite(n) && typed[f.id] !== '' ? Math.min(f.max, Math.max(f.min, n)) : f.value]; }));
  return b.calculator.sum(v);
}

/** Areas we start in, then the wider rings. A job outside the first ring is a waiting-list request. */
export const AREAS = ['Pimple Saudagar', 'Wakad', 'Hinjewadi', 'Pimple Nilakh', 'Rahatani', 'Tathawade', 'Punawale', 'Ravet', 'Baner and Balewadi', 'Bhosari and Chakan', 'Rest of Pune', 'Rest of Maharashtra', 'Rest of India', 'Outside India'] as const;
export const SLOTS = ['Morning', 'Evening', 'Weekend'] as const;
/** A job moves forward one stage at a time. */
export const STAGES = ['new', 'visit', 'quoted', 'active', 'done'] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_NAME: Record<Stage | 'stopped', string> = { new: 'New request', visit: 'Visit booked', quoted: 'Quote sent', active: 'Service running', done: 'Finished', stopped: 'Stopped' };

/** Words our own adverts may not use, by business. */
export const AD_RULES: { re: RegExp; say: string }[] = [
  { re: /\b(?:best|no\.?\s?1|number one|cheapest)\b/i, say: 'Remove the superlative. State a price or a time instead.' },
  { re: /\b(?:guaranteed? (?:job|placement|savings?|returns?)|100% placement|assured job)\b/i, say: 'Remove the promise. No job, saving or return is guaranteed.' },
  { re: /\b(?:cures?|treats?|diagnos\w+)\b/i, say: 'Remove the health claim.' },
  { re: /\b(?:government approved|pcmc approved|official partner)\b/i, say: 'Remove this unless a signed letter proves it.' },
];
export const checkAd = (text: unknown): { word: string; say: string }[] => AD_RULES.flatMap((r) => { const m = String(text ?? '').match(r.re); return m ? [{ word: m[0], say: r.say }] : []; });
