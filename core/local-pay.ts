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
interface Link { id?: string; short_url?: string; status?: string; amount?: number; amount_paid?: number; currency?: string; reference_id?: string; notes?: Record<string, string> | unknown[] }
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
type Mode = 'test' | 'live';
const modeOf = (env: PayEnv): Mode => (paymentSetup(env).razorpay.mode === 'live' ? 'live' : 'test');
/** A test payment moved no money, so it stops counting once the live keys are in. */
const settled = (j: Job, mode: Mode) => Boolean(j.paid && (j.paid.mode === 'live' || mode === 'test'));
/** Records a paid link once, after checking that it is ours, for this order, in rupees and for the full quoted amount. */
async function record(store: Store, home: string, j: Job, l: Link, who: LocalWho): Promise<boolean> {
  const n = notes(l), link = j.link;
  if (!link || n.kind !== 'homsaya' || n.jobId !== j.id || l.id !== link.id) throw new LocalError('This payment belongs to another order', 409);
  if (l.status !== 'paid') return false;
  if (l.currency !== 'INR' || l.amount_paid !== link.amount * 100) throw new LocalError('The amount paid does not match this order. SIXXAB will check it.', 409);
  if (!settled(j, link.mode)) await writer(store, home, who)('local.paid', { id: j.id, ref: l.id, amount: link.amount, mode: link.mode, summary: link.mode === 'live' ? 'Order paid' : 'Test payment, no money moved' });
  return true;
}
interface PayDeps { store: Store; home: string; kit: Pick<SectorStore, 'regions'>; who: LocalWho; env: PayEnv; fetchImpl?: typeof fetch }
const PAGE_HOURS = 24, MAX_TRIES = 3;
const fetchLink = async (env: PayEnv, id: string, fetchImpl: typeof fetch) => ({ ...await razorpayCall<Link>(env, `/payment_links/${id}`, {}, fetchImpl), id });

/** Makes the page, or finds the one already made under this reference when an earlier save failed or two taps came at once. */
async function makeLink(d: PayDeps, j: Job, origin: string, ref: string): Promise<Link> {
  const { env, fetchImpl = fetch } = d, b = business(j.biz)!, amount = j.quote! * 100;
  try {
    return await razorpayCall<Link>(env, '/payment_links', { json: {
      amount, currency: 'INR', accept_partial: false, reference_id: ref, description: `${b.name}, order ${j.id.slice(0, 8)}`,
      expire_by: Math.floor(Date.now() / 1000) + PAGE_HOURS * 3600,
      notify: { sms: false, email: false }, reminder_enable: false, notes: { kind: 'homsaya', jobId: j.id },
      callback_url: `${origin}/local/${b.id}/shop?order=${encodeURIComponent(j.id)}`, callback_method: 'get',
    } }, fetchImpl);
  } catch (e) {
    const found = (await razorpayCall<{ payment_links?: Link[] }>(env, `/payment_links?reference_id=${encodeURIComponent(ref)}`, {}, fetchImpl)).payment_links?.find((l) => l.reference_id === ref && notes(l).jobId === j.id && l.amount === amount);
    if (!found) throw e;
    return found;
  }
}
/** Opens the payment page for one quoted order. Asking twice gives the same page, so an order cannot be paid twice. */
export async function startPay(d: PayDeps, id: unknown, origin: string): Promise<{ url: string } | { paid: true }> {
  const { store, home, who, env, fetchImpl = fetch } = d, mode = modeOf(env);
  for (let i = 0; i < MAX_TRIES; i++) {
    const s = await loadLocal(store, home), j = own(s, who, id), b = business(j.biz)!;
    if (settled(j, mode)) return { paid: true };
    if (j.stage === 'stopped') throw new LocalError('This order was stopped', 409);
    if (!j.quote) throw new LocalError('You can pay once we have confirmed the price', 409);
    if (b.closed || !s.open.includes(b.id) || !payReady(env, await d.kit.regions('local')).ready || (j.link?.mode === 'live' && mode === 'test')) throw new LocalError('Payment is not open yet. Nothing has been charged.', 409);
    if (j.link?.mode === mode) {
      const old = await fetchLink(env, j.link.id, fetchImpl);
      if (await record(store, home, j, old, who)) return { paid: true };
      if (old.status === 'created' && PAGE.test(j.link.url)) return { url: j.link.url };
      // Only a page Razorpay has shut for good is replaced, so two pages can never both take money.
      if (old.status !== 'expired' && old.status !== 'cancelled') throw new LocalError('This payment is still being checked. Please try again in a few minutes.', 409);
    }
    const l = await makeLink(d, j, origin, j.tries ? `${j.id}-${j.tries + 1}` : j.id);
    if (!LINK_ID.test(l.id ?? '') || !PAGE.test(l.short_url ?? '')) throw new LocalError('The payment page did not open. Please try again.', 502);
    await writer(store, home, who)('local.pay_link', { id: j.id, link: { id: l.id, url: l.short_url, amount: j.quote, mode }, summary: 'Opened a payment page' });
    if (l.status === 'created') return { url: l.short_url! };
  }
  throw new LocalError('The payment page did not open. Please try again.', 502);
}
/** After the customer comes back. Uses the link we saved, never an id from the address bar. */
export async function checkPay({ store, home, who, env, fetchImpl = fetch }: PayDeps, id: unknown): Promise<boolean> {
  const j = own(await loadLocal(store, home), who, id), mode = modeOf(env);
  if (settled(j, mode)) return true;
  if (!j.link || j.link.mode !== mode || !paymentSetup(env).razorpay.connected) return false;
  return record(store, home, j, await fetchLink(env, j.link.id, fetchImpl), who);
}
/** Shuts the open payment pages of a stopped order or a closed service. If one was paid a moment before, that is recorded instead. */
export async function closePages({ store, home, env, fetchImpl = fetch }: PayDeps, which: (j: Job) => boolean): Promise<void> {
  const mode = modeOf(env); if (!paymentSetup(env).razorpay.connected) return;
  for (const j of (await loadLocal(store, home)).jobs.filter((x) => x.link?.mode === mode && !settled(x, mode) && which(x))) {
    try { await razorpayCall(env, `/payment_links/${j.link!.id}/cancel`, { method: 'POST' }, fetchImpl); } catch {
      // Already paid, expired or cancelled, or Razorpay is down. The page also shuts by itself within a day.
      try { await record(store, home, j, await fetchLink(env, j.link!.id, fetchImpl), PROVIDER); } catch (e) { console.error('homsaya: a payment page could not be closed', j.id, e instanceof Error ? e.message : ''); }
    }
  }
}
/** A signed Razorpay notice. Returns null when it is not about a Homsaya order. */
export async function payEvent(store: Store, findHome: () => Promise<string | null>, event: Record<string, unknown>): Promise<string | null> {
  if (event.event !== 'payment_link.paid') return null;
  const l = ((event.payload as { payment_link?: { entity?: Link } } | undefined)?.payment_link?.entity ?? {}) as Link;
  if (notes(l).kind !== 'homsaya') return null;
  const home = await findHome(); if (!home) return 'ignored: no home';
  const j = (await loadLocal(store, home)).jobs.find((x) => x.id === notes(l).jobId); if (!j) return 'ignored: unknown order';
  try { return (await record(store, home, j, l, PROVIDER)) ? 'recorded order payment' : 'not paid yet'; } catch (e) { if (e instanceof LocalError) return `ignored: ${e.message}`; throw e; }
}
