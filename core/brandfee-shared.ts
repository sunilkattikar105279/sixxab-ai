// SIXXAB's success fee on store sales ("Only after success", the founder's pick on Dec 31, 2026): no fee in a month
// until a brand's store sells ₹1,00,000, then 1% of that month's sales. Months run on India time. An order counts as a
// sale once the founder marks it paid, shipped or delivered; new, confirmed and cancelled orders don't count.
// Pure rules shared by the server and the dashboard. Nothing here bills, charges or messages anyone.
import type { BrandOrder, OrderStatus } from './brandhub.js';

export const SUCCESS_FEE = { thresholdInr: 100_000, rate: 0.01 } as const;
export const SALE_STATUSES: readonly OrderStatus[] = ['paid', 'shipped', 'delivered'];
export const SUCCESS_FEE_TEXT = 'No fee on sales until your store sells ₹1 lakh in a month. After that, 1% of that month\'s store sales.';

const IST_MS = 330 * 60_000;
/** The India-time month an instant falls in, as YYYY-MM. */
export function istMonth(at: string | number): string {
  return new Date(new Date(at).getTime() + IST_MS).toISOString().slice(0, 7);
}
/** The first instant of an India-time month, as an ISO string. */
export function istMonthStart(month: string): string {
  return new Date(Date.parse(`${month}-01T00:00:00Z`) - IST_MS).toISOString();
}
export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface MonthFee { month: string; sales: number; orders: number; reached: boolean; fee: number; toGo: number }

/** The success fee for one India-time month, from the store's orders. */
export function monthFee(orders: BrandOrder[], month: string): MonthFee {
  const counted = orders.filter((o) => SALE_STATUSES.includes(o.status) && istMonth(o.at) === month);
  const sales = r2(counted.reduce((s, o) => s + o.total, 0));
  const reached = sales >= SUCCESS_FEE.thresholdInr;
  return { month, sales, orders: counted.length, reached, fee: reached ? r2(sales * SUCCESS_FEE.rate) : 0, toGo: reached ? 0 : r2(SUCCESS_FEE.thresholdInr - sales) };
}

