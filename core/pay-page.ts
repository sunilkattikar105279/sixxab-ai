// Payment for any SIXXAB order, whichever project it belongs to: a Razorpay hosted page in rupees (UPI, cards, netbanking), so no card
// detail ever touches our sites. Each project gives a PayBook that says how to find its orders, when one may be paid and where to save.
// The server asks Razorpay itself before it records anything. Same keys and live switch as core/payments.ts. Server side only.
import { paymentSetup, razorpayCall, type PayEnv } from './payments.js';
import type { Region } from './sector-kit.js';

export type Mode = 'test' | 'live';
/** The money part of an order, kept the same way by every project. */
export interface PayOrder {
  id: string; userId: string; stage: string; quote: number | null;
  /** The payment page in use. A new one replaces it only after it expired, was cancelled, or was a test page. */
  link?: { id: string; url: string; amount: number; mode: Mode }; tries?: number;
  paid?: { ref: string; amount: number; mode: Mode; at: string }; refunded?: string;
}
export interface PayBook<O extends PayOrder> {
  /** Written into Razorpay's notes, so a notice finds its way back to the right project. */
  kind: string;
  orders(): Promise<O[]>;
  /** Whether this order's service is open for payment right now. */
  open(o: O): Promise<boolean>;
  title(o: O): string;
  /** Where the customer returns, without the site's address. */
  back(o: O): string;
  save(what: 'pay_link' | 'paid', detail: Record<string, unknown>, byProvider: boolean): Promise<void>;
}
export class PayError extends Error { constructor(message: string, public status = 400) { super(message); } }

const PAGE = /^https:\/\/(rzp\.io|([a-z0-9-]+\.)?razorpay\.com)\//, LINK_ID = /^plink_\w+$/, PAGE_HOURS = 24, MAX_TRIES = 3;
interface Link { id?: string; short_url?: string; status?: string; amount?: number; amount_paid?: number; currency?: string; reference_id?: string; notes?: Record<string, string> | unknown[] }
const notes = (l: Link): Record<string, string> => (l.notes && !Array.isArray(l.notes) ? l.notes as Record<string, string> : {});
const modeOf = (env: PayEnv): Mode => (paymentSetup(env).razorpay.mode === 'live' ? 'live' : 'test');
/** A test payment moved no money, so it stops counting once the live keys are in. */
const settled = (o: PayOrder, mode: Mode) => Boolean(o.paid && (o.paid.mode === 'live' || mode === 'test'));

/** Folds the three money events into an order. Every project's log uses this, so they all remember money the same way. */
export const moneyEvent = (o: PayOrder, what: string, d: Record<string, any>, at: string): Pick<Partial<PayOrder>, 'link' | 'tries' | 'paid' | 'refunded'> => {
  if (what === 'pay_link') return { link: d.link, tries: (o.tries ?? 0) + 1 };
  if (what === 'paid') return o.paid && !(o.paid.mode === 'test' && d.mode === 'live') ? {} : { paid: { ref: d.ref, amount: d.amount, mode: d.mode, at } };
  return what === 'refunded' ? { refunded: d.ref } : {};
};
/** Why a refund note is refused, or null. The owner makes the refund in Razorpay; we only note it. */
export const refundProblem = (o: PayOrder, ref: unknown, /** It was also paid in cash. */ twice = false): string | null =>
  !o.paid || o.refunded ? 'There is no payment to refund on this order' : o.stage !== 'stopped' && !twice ? 'Stop the order first' : typeof ref === 'string' && /^rfnd_\w{6,40}$/.test(ref) ? null : 'Add the refund number from Razorpay. It starts with rfnd_';

export interface PayReady { ready: boolean; mode: Mode | null }
export function payReady(env: PayEnv, regions: Pick<Region, 'open' | 'checks'>[]): PayReady {
  const r = paymentSetup(env).razorpay;
  return { ready: r.connected && regions.some((x) => x.open && x.checks.pay), mode: r.connected ? r.mode : null };
}
const own = async <O extends PayOrder>(book: PayBook<O>, userId: string, id: unknown): Promise<O> => {
  const o = (await book.orders()).find((x) => x.id === id && x.userId === userId);
  if (!o) throw new PayError('That order was not found', 404);
  return o;
};
/** Records a paid link once, after checking that it is ours, for this order, in rupees and for the full quoted amount. */
async function record<O extends PayOrder>(book: PayBook<O>, o: O, l: Link, byProvider: boolean): Promise<boolean> {
  const n = notes(l), link = o.link;
  if (!link || n.kind !== book.kind || n.jobId !== o.id || l.id !== link.id) throw new PayError('This payment belongs to another order', 409);
  if (l.status !== 'paid') return false;
  if (l.currency !== 'INR' || l.amount_paid !== link.amount * 100) throw new PayError('The amount paid does not match this order. SIXXAB will check it.', 409);
  if (!settled(o, link.mode)) await book.save('paid', { id: o.id, ref: l.id, amount: link.amount, mode: link.mode, summary: link.mode === 'live' ? 'Order paid' : 'Test payment, no money moved' }, byProvider);
  return true;
}
const fetchLink = async (env: PayEnv, id: string, fetchImpl: typeof fetch) => ({ ...await razorpayCall<Link>(env, `/payment_links/${id}`, {}, fetchImpl), id });

/** Makes the page, or finds the one already made under this reference when an earlier save failed or two taps came at once. */
async function makeLink<O extends PayOrder>(book: PayBook<O>, o: O, origin: string, ref: string, env: PayEnv, fetchImpl: typeof fetch): Promise<Link> {
  const amount = o.quote! * 100;
  try {
    return await razorpayCall<Link>(env, '/payment_links', { json: {
      amount, currency: 'INR', accept_partial: false, reference_id: ref, description: `${book.title(o)}, order ${o.id.slice(0, 8)}`,
      expire_by: Math.floor(Date.now() / 1000) + PAGE_HOURS * 3600,
      notify: { sms: false, email: false }, reminder_enable: false, notes: { kind: book.kind, jobId: o.id },
      callback_url: `${origin}${book.back(o)}?order=${encodeURIComponent(o.id)}`, callback_method: 'get',
    } }, fetchImpl);
  } catch (e) {
    const found = (await razorpayCall<{ payment_links?: Link[] }>(env, `/payment_links?reference_id=${encodeURIComponent(ref)}`, {}, fetchImpl)).payment_links?.find((l) => l.reference_id === ref && notes(l).jobId === o.id && l.amount === amount);
    if (!found) throw e;
    return found;
  }
}
/** Opens the payment page for one quoted order. Asking twice gives the same page, so an order cannot be paid twice. */
export async function startPay<O extends PayOrder>(book: PayBook<O>, userId: string, id: unknown, origin: string, env: PayEnv, fetchImpl: typeof fetch = fetch): Promise<{ url: string } | { paid: true }> {
  const mode = modeOf(env);
  for (let i = 0; i < MAX_TRIES; i++) {
    const o = await own(book, userId, id);
    if (settled(o, mode)) return { paid: true };
    if (o.stage === 'stopped') throw new PayError('This order was stopped', 409);
    if (!o.quote) throw new PayError('You can pay once we have confirmed the price', 409);
    if (!paymentSetup(env).razorpay.connected || !await book.open(o) || (o.link?.mode === 'live' && mode === 'test')) throw new PayError('Payment is not open yet. Nothing has been charged.', 409);
    if (o.link?.mode === mode) {
      const old = await fetchLink(env, o.link.id, fetchImpl);
      if (await record(book, o, old, false)) return { paid: true };
      if (old.status === 'created' && PAGE.test(o.link.url)) return { url: o.link.url };
      // Only a page Razorpay has shut for good is replaced, so two pages can never both take money.
      if (old.status !== 'expired' && old.status !== 'cancelled') throw new PayError('This payment is still being checked. Please try again in a few minutes.', 409);
    }
    const l = await makeLink(book, o, origin, o.tries ? `${o.id}-${o.tries + 1}` : o.id, env, fetchImpl);
    if (!LINK_ID.test(l.id ?? '') || !PAGE.test(l.short_url ?? '')) throw new PayError('The payment page did not open. Please try again.', 502);
    await book.save('pay_link', { id: o.id, link: { id: l.id, url: l.short_url, amount: o.quote, mode }, summary: 'Opened a payment page' }, false);
    if (l.status === 'created') return { url: l.short_url! };
  }
  throw new PayError('The payment page did not open. Please try again.', 502);
}
/** After the customer comes back. Uses the link we saved, never an id from the address bar. */
export async function checkPay<O extends PayOrder>(book: PayBook<O>, userId: string, id: unknown, env: PayEnv, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const o = await own(book, userId, id), mode = modeOf(env);
  if (settled(o, mode)) return true;
  if (!o.link || o.link.mode !== mode || !paymentSetup(env).razorpay.connected) return false;
  return record(book, o, await fetchLink(env, o.link.id, fetchImpl), false);
}
/** Shuts the open payment pages of a stopped order or a closed service. If one was paid a moment before, that is recorded instead. */
export async function closePages<O extends PayOrder>(book: PayBook<O>, which: (o: O) => boolean, env: PayEnv, fetchImpl: typeof fetch = fetch): Promise<void> {
  const mode = modeOf(env); if (!paymentSetup(env).razorpay.connected) return;
  for (const o of (await book.orders()).filter((x) => x.link?.mode === mode && !settled(x, mode) && which(x))) {
    try { await razorpayCall(env, `/payment_links/${o.link!.id}/cancel`, { method: 'POST' }, fetchImpl); } catch {
      // Already paid, expired or cancelled, or Razorpay is down. The page also shuts by itself within a day.
      try { await record(book, o, await fetchLink(env, o.link!.id, fetchImpl), true); } catch (e) { console.error(`${book.kind}: a payment page could not be closed`, o.id, e instanceof Error ? e.message : ''); }
    }
  }
}
/** A signed Razorpay notice. Returns null when no book here owns it. */
export async function payEvent(bookFor: (kind: string) => Promise<PayBook<any> | null | undefined>, event: Record<string, unknown>): Promise<string | null> {
  if (event.event !== 'payment_link.paid') return null;
  const l = ((event.payload as { payment_link?: { entity?: Link } } | undefined)?.payment_link?.entity ?? {}) as Link, book = await bookFor(String(notes(l).kind ?? ''));
  if (book === undefined) return null;
  if (book === null) return 'ignored: no home';
  const o = (await book.orders()).find((x: PayOrder) => x.id === notes(l).jobId); if (!o) return 'ignored: unknown order';
  try { return (await record(book, o, l, true)) ? 'recorded order payment' : 'not paid yet'; } catch (e) { if (e instanceof PayError) return `ignored: ${e.message}`; throw e; }
}
