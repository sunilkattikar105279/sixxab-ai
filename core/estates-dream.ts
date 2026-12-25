// The dream home plan for SIXXAB Estates: six steps from first budget to a home the family keeps. Pure sums, safe in the browser.
// Order: one month saved, costly debt gone, six months saved, deposit, buy, pay off early, pass on. The stage names match money.sixxab.com.
import { emi, loanFor } from './estates-market.js';

export const SAFE_SHARE = 0.25; // of take-home pay, for the loan payment
export const FUND_MONTHS = 6;

/** The most a bank may lend in India on this price: 90% up to a ₹30 lakh loan, 80% up to ₹75 lakh, then 75% (RBI). */
export const bankLoan = (price: number) => Math.max(Math.min(price * 0.9, 3e6), Math.min(price * 0.8, 7.5e6), price * 0.75);
/** The highest price a loan of this size can support with the smallest deposit. */
export const priceForLoan = (loan: number, india: boolean) => (!india ? loan / 0.8 : loan <= 3e6 ? loan / 0.9 : loan <= 7.5e6 ? loan / 0.8 : loan / 0.75);

export interface HomePlanInput { india: boolean; income: number; costs: number; saved: number; debt: number; price: number; extraPct: number; rate: number; years: number }
export interface HomePlan {
  free: number; limit: number; loan: number; payment: number; deposit: number; buying: number; bankOnlyPayment: number; safePrice: number;
  /** 1 to 4: the step to work on now. */
  step: number;
  /** Money still to find for steps 2, 3 and 4, and the month each is done, counted from now. Null when nothing is left to save with. */
  toGo: { ground: number; fund: number; deposit: number }; months: { ground: number; fund: number; deposit: number } | null;
}
export function planHome(i: HomePlanInput): HomePlan {
  const free = i.income - i.costs, limit = i.income * SAFE_SHARE, cap = i.india ? bankLoan(i.price) : i.price * 0.8, canCarry = loanFor(limit, i.rate, i.years);
  const loan = Math.max(0, Math.min(cap, canCarry)), buying = i.price * i.extraPct / 100, deposit = i.price - loan;
  let left = i.saved;
  const take = (n: number) => { const t = Math.min(left, n); left -= t; return n - t; };
  const ground = take(i.costs) + take(i.debt), fund = take(i.costs * (FUND_MONTHS - 1)), dep = take(deposit + buying);
  const m = (n: number) => Math.ceil(n / free);
  return {
    free, limit, loan, payment: loan ? emi(loan, i.rate, i.years) : 0, deposit, buying, bankOnlyPayment: emi(cap, i.rate, i.years), safePrice: priceForLoan(canCarry, i.india),
    step: free <= 0 ? 1 : ground > 0 ? 2 : fund + dep > 0 ? 3 : 4, toGo: { ground, fund, deposit: dep },
    months: free > 0 ? { ground: m(ground), fund: m(ground + fund), deposit: m(ground + fund + dep) } : null,
  };
}

/** Months and interest saved by paying extra each month. Null when the payment does not cover the interest. */
export function payEarly(loan: number, rate: number, years: number, extra: number) {
  if (!(loan > 0 && years > 0 && rate >= 0 && extra >= 0)) return null;
  const pay = emi(loan, rate, years), r = rate / 1200;
  const run = (p: number) => { let bal = loan, n = 0, paid = 0; while (bal > 0.5 && n < 1200) { const int = bal * r; if (p <= int) return null; const x = Math.min(p, bal + int); bal += int - x; paid += x; n++; } return { n, interest: paid - loan }; };
  const a = run(pay), b = run(pay + extra);
  return a && b ? { payment: pay, months: b.n, monthsSaved: a.n - b.n, interestSaved: a.interest - b.interest } : null;
}

/** What a payment grows to when it is saved every month instead, at a yearly rate the person picks. */
export const saveOn = (monthly: number, years: number, ratePct: number) => { const r = ratePct / 1200, n = years * 12; return r ? monthly * ((1 + r) ** n - 1) / r : monthly * n; };

/** The first year's money that never comes back: rent against interest, upkeep and what the deposit would have earned. */
export function rentOrBuy(i: { price: number; deposit: number; rate: number; rent: number; upkeepPct: number; savingsRate: number }) {
  const buy = (Math.max(0, i.price - i.deposit) * i.rate + i.price * i.upkeepPct + i.deposit * i.savingsRate) / 1200;
  return { rent: i.rent, buy, gap: buy - i.rent };
}

/** PMAY-Urban 2.0 interest subsidy: the published limits a person can check at home. The bank and the ministry decide. */
export function subsidyCheck(i: { income: number; price: number; loan: number; sqm: number; owns: boolean; city: boolean }): string[] {
  return [
    i.income > 9e5 && 'Household income must be ₹9 lakh a year or less', i.price > 35e5 && 'The home must cost ₹35 lakh or less', i.loan > 25e5 && 'The loan must be ₹25 lakh or less',
    i.sqm > 120 && 'Carpet area must be 120 sq m or less', i.owns && 'The family must not own a permanent (pucca) house anywhere in India', !i.city && 'The home must be in a town or city the scheme covers',
  ].filter((x): x is string => Boolean(x));
}
