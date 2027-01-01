// Payment for Homsaya orders. The rules are in core/pay-page.ts; this says which order, when it may be paid and where it is saved.
import { business } from './local.js';
import { loadLocal, writer, type Job, type LocalWho } from './local-desk.js';
import type { PayBook } from './pay-page.js';
import type { SectorStore } from './sector-kit.js';
import type { Store } from './store.js';

export const HOMSAYA = 'homsaya';
const PROVIDER: LocalWho = { userId: 'razorpay', label: 'razorpay', admin: true };

export function localBook(store: Store, home: string, kit: Pick<SectorStore, 'regions'> | null, who: LocalWho = PROVIDER): PayBook<Job> {
  return {
    kind: HOMSAYA,
    orders: async () => (await loadLocal(store, home)).jobs,
    open: async (j) => j.cash === null && !business(j.biz)!.closed && (await loadLocal(store, home)).open.includes(j.biz) && Boolean((await kit?.regions('local'))?.some((r) => r.open && r.checks.pay)),
    title: (j) => business(j.biz)!.name,
    back: () => '/local/app',
    save: (what, detail, byProvider) => writer(store, home, byProvider ? PROVIDER : who)(`local.${what}`, detail),
  };
}
