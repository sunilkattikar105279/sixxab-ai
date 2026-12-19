// SIXXAB Money earnings view for pod members: what each month brought in, and a plain pay plan that turns uneven
// project income into a steady monthly amount. Education only, not tax or financial advice: SIXXAB pays members the
// full amount of their share and withholds nothing. Pure, no imports, so the server, the browser and the tests agree.

export interface EarningLine { usd: number; status: 'prepared' | 'approved' | 'paid' | 'rejected'; at: string }
export interface MonthTotal { month: string; paidUsd: number; comingUsd: number }

/** Share of after-tax average income suggested as steady monthly pay; the rest builds a buffer. */
export const STEADY_SHARE = 0.8;
/** Months of steady pay the buffer aims for. */
export const BUFFER_MONTHS = 3;
/** How many recent months the view shows and the plan averages. */
export const PLAN_MONTHS = 6;

const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

/** The last `count` calendar months (oldest first), each with what was paid and what is approved or being prepared. */
export function monthlyTotals(lines: EarningLine[], now = Date.now(), count = PLAN_MONTHS): MonthTotal[] {
  const end = new Date(now);
  const months: MonthTotal[] = [];
  for (let i = count - 1; i >= 0; i--) months.push({ month: monthKey(new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - i, 1))), paidUsd: 0, comingUsd: 0 });
  const byKey = new Map(months.map((m) => [m.month, m]));
  for (const l of lines) {
    if (l.status === 'rejected' || !Number.isFinite(l.usd)) continue;
    const t = Date.parse(l.at);
    if (!Number.isFinite(t)) continue;
    const m = byKey.get(monthKey(new Date(t)));
    if (!m) continue;
    if (l.status === 'paid') m.paidUsd += l.usd; else m.comingUsd += l.usd;
  }
  for (const m of months) { m.paidUsd = Math.round(m.paidUsd * 100) / 100; m.comingUsd = Math.round(m.comingUsd * 100) / 100; }
  return months;
}

export interface PayPlan {
  /** Months averaged: from the first month with a payout to now, at most PLAN_MONTHS. 0 means no payouts yet. */
  monthsCounted: number;
  avgMonthlyUsd: number;
  setAsidePct: number;
  /** Suggested amount a month to set aside for tax, from the member's own set-aside percentage. */
  taxMonthlyUsd: number;
  /** Suggested steady pay to yourself each month, rounded down to $50. */
  steadyPayUsd: number;
  /** What's left each month after tax and steady pay, toward the buffer. */
  toBufferUsd: number;
  bufferGoalUsd: number;
}

/** A simple pay plan from paid months: set aside tax first, pay yourself a steady amount, put the rest in a buffer. */
export function payPlan(months: MonthTotal[], setAsidePct: number): PayPlan {
  const pct = Number.isFinite(setAsidePct) ? Math.max(0, Math.min(40, setAsidePct)) : 0;
  const first = months.findIndex((m) => m.paidUsd > 0);
  const counted = first < 0 ? [] : months.slice(first);
  const total = counted.reduce((n, m) => n + m.paidUsd, 0);
  const avg = counted.length ? total / counted.length : 0;
  const tax = (avg * pct) / 100;
  const steady = Math.floor(((avg - tax) * STEADY_SHARE) / 50) * 50;
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    monthsCounted: counted.length, avgMonthlyUsd: round(avg), setAsidePct: pct, taxMonthlyUsd: round(tax),
    steadyPayUsd: steady, toBufferUsd: round(Math.max(0, avg - tax - steady)), bufferGoalUsd: steady * BUFFER_MONTHS,
  };
}
