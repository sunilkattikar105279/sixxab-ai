// What a buyer can fairly ask for, from the register's own numbers: work done against time used, and share sold. Pure, safe in the browser.
// It gives reasons and a first ask, never a forecast of the discount. A project far behind gets a warning, because a lower price does not finish a building.
import type { Project } from './estates-market.js';
import { ageMonths, peerFacts } from './estates-record.js';

export interface DealInput { work: number | null; quote: number; rent: number }
export interface Deal { power: 'Strong' | 'Some' | 'Little'; timeUsed: number | null; monthsLeft: number; behind: number; late: boolean; rentWait: number; reasons: string[]; asks: string[]; script: string }
const GAP = 15, FAR = 30;

export function readDeal(p: Project, all: Project[], asOf: string, { work, quote, rent }: DealInput): Deal {
  const now = Date.parse(asOf), start = p.g ? Date.parse(p.g) : NaN, end = p.e ? Date.parse(p.e) : NaN, age = ageMonths(p, asOf);
  const timeUsed = end > start ? Math.min(100, Math.max(0, Math.round((now - start) / (end - start) * 100))) : null;
  const monthsLeft = end > now ? Math.ceil((end - now) / 86_400_000 / 30.4) : 0, done = work === null ? null : Math.min(100, Math.max(0, work));
  const behind = done === null || timeUsed === null ? 0 : timeUsed - done, late = behind >= FAR || (end <= now && (done ?? 0) < 100), { sold, price } = peerFacts(p, all, asOf);
  const reasons: string[] = [], asks: string[] = []; let score = 0;
  if (behind >= GAP) { score++; reasons.push(`${timeUsed}% of the time is used, but ${done}% of the work is done.`); asks.push('A fixed handover date, with interest for every month of delay written in the agreement.'); }
  else if (done !== null && timeUsed !== null && behind <= -GAP) reasons.push(`Work is ahead of time: ${done}% done with ${timeUsed}% of the time used. That is good for you, but gives the builder less reason to cut the price.`);
  if (!p.S && p.u > 0) {
    if (p.s >= 80) { score -= 2; reasons.push(`${p.s}% is sold, so the builder does not need to discount.`); asks.push('Parking, club fees or a better floor instead of a lower price.'); }
    else if (done !== null && done >= 80) { score++; reasons.push(`${done}% built with ${100 - p.s}% unsold. Finished homes that stay empty cost the builder money.`); asks.push('A price for a home that is nearly ready, with maintenance free for the first year.'); }
    else if (age > 6 && sold !== null && p.s < sold / 2) { score++; reasons.push(`${p.s}% sold, against ${sold}% in similar projects of the same age.`); asks.push('The best price given to any buyer in the last three months.'); }
  }
  if (p.p && price && p.p > price * 1.1) { score++; reasons.push(`The average registered price is ${Math.round((p.p / price - 1) * 100)}% above the middle of similar projects nearby.`); asks.push('A price per sq ft closer to nearby projects, or the reason for the difference in writing.'); }
  if (done !== null && done < 100) asks.push('Payments that follow finished work. Do not pay ahead of it.');
  const rentWait = Math.max(0, rent) * monthsLeft;
  if (!reasons.length) reasons.push(done === null ? 'Add the work done from the latest progress report to see more.' : 'The record gives no special reason for a lower price. Compare three nearby projects first.');
  const pct = quote > 0 ? rentWait / quote * 100 : 0;
  const script = [`I am interested in ${p.n} (${p.r}).`, done !== null && timeUsed !== null ? `Your latest report shows ${done}% of the work done, with ${timeUsed}% of the time used.` : '', !p.S && p.u > 0 && p.s < 80 ? `The register shows ${p.s}% sold.` : '',
    rentWait > 0 && pct <= 20 ? `I would pay rent for about ${monthsLeft} more months while I wait. Can you take that into account in the price?` : 'What is your best price, all costs included?', 'I will pay as each stage is finished. Please send your offer in writing.'].filter(Boolean).join(' ');
  return { power: score >= 2 ? 'Strong' : score === 1 ? 'Some' : 'Little', timeUsed, monthsLeft, behind, late, rentWait, reasons, asks, script };
}
