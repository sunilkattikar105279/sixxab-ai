// Payment for a Homsaya order: a Razorpay hosted page in rupees (UPI, cards, netbanking), so no card detail ever touches this site.
// Same keys and the same live switch as core/payments.ts. A customer pays only an amount SIXXAB has quoted, only while the service
// and India are open with the payment check ticked. The server asks Razorpay itself before it records anything. Server side only.
import { business } from './local.js';
import { LocalError, loadLocal, writer, type Job, type LocalState, type LocalWho } from './local-desk.js';
import { paymentSetup, razorpayCall, type PayEnv } from './payments.js';
import type { Region, SectorStore } from './sector-kit.js';
import type { Store } from './store.js';

const PAGE = /^https:\/\/(rzp\.io|([a-z0-9-]+\.)?razorpay\.com)\//, LINK_ID = /^plink_\w+$/;
const PROVIDER: LocalWho = { userId: 'razorpay', label: 'razorpay', admin: true };
export interface PayReady { ready: boolean; mode: 'test' | 'live' | null }
interface Link { id?: string; short_url?: string; status?: string; amount?: number; amount_paid?: number; currency?: string; notes?: Record<string, string> | unknown[] }
const notes = (l: Link): Record<string, string> => (l.notes && !Array.isArray(l.notes) ? l.notes as Record<string, string> : {});

export function payReady(env: PayEnv, regions: Pick<Region, 'open' | 'checks'>[]): PayReady {
  const r = paymentSetup(env).razorpay;
  return { ready: r.connected && regions.some((x) => x.open && x.checks.pay), mode: r.connected ? r.mode : null };
}
const own = (s: LocalState, who: LocalWho, id: unknown): Job => {
  const j = s.jobs.find((x) => x.id === id && x.userId === who.userId);
  if (!j) throw new LocalError('That order was not found', 404);
  return j;
};
/** Records a paid link once, after checking that it is ours, for this order, in rupees and for the full quoted amount. */
async function record(store: Store, home: string, j: Job, l: Link, mode: 'test' | 'live', who: LocalWho): Promise<boolean> {
  const n = notes(l);
  if (n.kind !== 'homsaya' || n.jobId !== j.id || l.id !== j.link?.id) throw new LocalError('This payment belongs to another order', 409);
  if (l.status !== 'paid') return false;
  if (l.currency !== 'INR' || l.amount_paid !== j.link!.amount * 100) throw new LocalError('The amount paid does not match this order. SIXXAB will check it.', 409);
  if (!j.paid) await writer(store, home, who)('local.paid', { id: j.id, ref: l.id, amount: j.link!.amount, mode, summary: mode === 'live' ? 'Order paid' : 'Test payment, no money moved' });
  return true;
}
interface PayDeps { store: Store; home: string; kit: Pick<SectorStore, 'regions'>; who: LocalWho; env: PayEnv; fetchImpl?: typeof fetch }

/** Opens the payment page for one quoted order. Asking twice gives the same page, so an order cannot be paid twice. */
export async function startPay(d: PayDeps, id: unknown, origin: string): Promise<{ url: string } | { paid: true }> {
  const { store, home, who, env, fetchImpl = fetch } = d, s = await loadLocal(store, home), j = own(s, who, id), b = business(j.biz)!;
  if (j.paid) return { paid: true };
  if (j.stage === 'stopped') throw new LocalError('This order was stopped', 409);
  if (!j.quote) throw new LocalError('You can pay once we have confirmed the price', 409);
  if (b.closed || !s.open.includes(b.id) || !payReady(env, await d.kit.regions('local')).ready) throw new LocalError('Payment is not open yet. Nothing has been charged.', 409);
  const mode = paymentSetup(env).razorpay.mode === 'live' ? 'live' : 'test';
  if (j.link) {
    const old = await razorpayCall<Link>(env, `/payment_links/${j.link.id}`, {}, fetchImpl);
    if (await record(store, home, j, { ...old, id: j.link.id }, mode, who)) return { paid: true };
    if (old.status === 'created' && PAGE.test(j.link.url)) return { url: j.link.url };
    throw new LocalError('This payment page has closed. Please ask SIXXAB for a new one.', 409);
  }
  // reference_id is unique at Razorpay, so two taps at the same moment cannot open two payment pages for one order.
  const l = await razorpayCall<Link>(env, '/payment_links', { json: {
    amount: j.quote * 100, currency: 'INR', accept_partial: false, reference_id: j.id, description: `${b.name}, order ${j.id.slice(0, 8)}`,
    notify: { sms: false, email: false }, reminder_enable: false, notes: { kind: 'homsaya', jobId: j.id },
    callback_url: `${origin}/local/${b.id}/shop?order=${encodeURIComponent(j.id)}`, callback_method: 'get',
  } }, fetchImpl);
  if (!LINK_ID.test(l.id ?? '') || !PAGE.test(l.short_url ?? '')) throw new LocalError('The payment page did not open. Please try again.', 502);
  await writer(store, home, who)('local.pay_link', { id: j.id, link: { id: l.id, url: l.short_url, amount: j.quote }, summary: 'Opened a payment page' });
  return { url: l.short_url! };
}
/** After the customer comes back. Uses the link we saved, never an id from the address bar. */
export async function checkPay({ store, home, who, env, fetchImpl = fetch }: PayDeps, id: unknown): Promise<boolean> {
  const j = own(await loadLocal(store, home), who, id);
  if (j.paid) return true;
  if (!j.link || !paymentSetup(env).razorpay.connected) return false;
  const l = await razorpayCall<Link>(env, `/payment_links/${j.link.id}`, {}, fetchImpl);
  return record(store, home, j, { ...l, id: j.link.id }, paymentSetup(env).razorpay.mode === 'live' ? 'live' : 'test', who);
}
/** A signed Razorpay notice. Returns null when it is not about a Homsaya order. */
export async function payEvent(store: Store, findHome: () => Promise<string | null>, env: PayEnv, event: Record<string, unknown>): Promise<string | null> {
  if (event.event !== 'payment_link.paid') return null;
  const l = ((event.payload as { payment_link?: { entity?: Link } } | undefined)?.payment_link?.entity ?? {}) as Link;
  if (notes(l).kind !== 'homsaya') return null;
  const home = await findHome(); if (!home) return 'ignored: no home';
  const j = (await loadLocal(store, home)).jobs.find((x) => x.id === notes(l).jobId); if (!j) return 'ignored: unknown order';
  try { return (await record(store, home, j, l, paymentSetup(env).razorpay.mode === 'live' ? 'live' : 'test', PROVIDER)) ? 'recorded order payment' : 'not paid yet'; } catch (e) { if (e instanceof LocalError) return `ignored: ${e.message}`; throw e; }
}
