// SIXXAB's success fee, worked out from each brand's store orders (rules in brandfee-shared.ts). It only works the fee
// out and shows it: nothing here bills, charges or messages anyone, and plan prices are unchanged.
import type { Store } from './store.js';
import { loadOrders } from './brandhub.js';
import { istMonth, istMonthStart, monthFee, previousMonth, type MonthFee } from './brandfee-shared.js';

export * from './brandfee-shared.js';

/** This month and last month for one brand, for the founder's dashboard. */
export async function brandFee(store: Store, orgId: string, now = Date.now()): Promise<{ thisMonth: MonthFee; lastMonth: MonthFee }> {
  const month = istMonth(now);
  const last = previousMonth(month);
  const orders = await loadOrders(store, orgId, istMonthStart(last));
  return { thisMonth: monthFee(orders, month), lastMonth: monthFee(orders, last) };
}

export interface FeeRow { orgId: string; month: string; sales: number; orders: number; fee: number }
/** Across businesses, for the admin console: every brand with store sales this month or last month, and its fee. */
export async function successFees(store: Store, orgIds: string[], now = Date.now()): Promise<{ thisMonth: string; lastMonth: string; rows: FeeRow[] }> {
  const thisMonth = istMonth(now);
  const lastMonth = previousMonth(thisMonth);
  const lists = await Promise.all(orgIds.map(async (id) => ({ id, orders: await loadOrders(store, id, istMonthStart(lastMonth)) })));
  const rows: FeeRow[] = [];
  for (const { id, orders } of lists) {
    for (const m of [thisMonth, lastMonth]) {
      const f = monthFee(orders, m);
      if (f.orders) rows.push({ orgId: id, month: m, sales: f.sales, orders: f.orders, fee: f.fee });
    }
  }
  rows.sort((a, b) => b.month.localeCompare(a.month) || b.sales - a.sales);
  return { thisMonth, lastMonth, rows };
}
