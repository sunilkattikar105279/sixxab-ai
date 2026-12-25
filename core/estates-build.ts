// Construction for SIXXAB Estates: cost ranges, stages, and whether a job's money is ahead of its work. Pure sums, safe in the browser.
// Rates live in content/estates/build-rates.json with their sources. A city without a published rate gets no number, never a guess.

export const FIRM_KINDS = ['contractor', 'architect', 'engineer', 'interior', 'supplier'] as const;
export type FirmKind = (typeof FIRM_KINDS)[number];
export const CURRENCIES = ['INR', 'USD', 'AED', 'GBP', 'EUR', 'SAR', 'SGD', 'CAD', 'AUD'] as const;

/** Share of a house's cost by stage, in order. Source: InfraLens, April 2026. A payment follows a finished stage. */
export const BUILD_STAGES: { name: string; share: number }[] = [
  { name: 'Foundation', share: 16 }, { name: 'Frame and slabs', share: 33 }, { name: 'Brickwork and plaster', share: 19 },
  { name: 'Pipes and wiring', share: 12 }, { name: 'Finishing', share: 16 }, { name: 'Final touches', share: 4 },
];
/** How much of the price the finished stages are worth, 0 to 100. */
export const shareDone = (stages: number) => BUILD_STAGES.slice(0, Math.max(0, Math.min(BUILD_STAGES.length, stages))).reduce((n, s) => n + s.share, 0);

export const GRADES = { basic: 0.78, standard: 1, premium: 1.35, luxury: 1.85 } as const;
export type Grade = keyof typeof GRADES;
export const SQFT_PER_SQM = 10.7639;

/** A range for the building work alone, plus the 15 to 25% that fees, permits, boundary wall and connections usually add. */
export function buildCost(rate: [number, number], areaSqft: number, grade: Grade) {
  const g = GRADES[grade] ?? 1, low = rate[0] * areaSqft * g, high = rate[1] * areaSqft * g;
  return { low, high, withExtras: [low * 1.15, high * 1.25] as [number, number] };
}
/** Planning quantities for a concrete-frame house, per sq ft of built-up area. */
export const materials = (areaSqft: number) => ({ cementBags: [0.4 * areaSqft, 0.5 * areaSqft], steelKg: [3.5 * areaSqft, 4.5 * areaSqft] }) as { cementBags: [number, number]; steelKg: [number, number] };

export interface JobMoney { value: number; paid: number; stagesDone: number; due: string; closed: boolean }
/** Whether money has run ahead of finished work, or work ahead of money, and whether the date has passed. */
export function jobStatus(j: JobMoney, today: string) {
  const earned = Math.round(j.value * shareDone(j.stagesDone) / 100), gap = j.paid - earned;
  return { earned, ahead: Math.max(0, gap), owed: Math.max(0, -gap), late: !j.closed && Boolean(j.due) && j.due < today && j.stagesDone < BUILD_STAGES.length };
}
