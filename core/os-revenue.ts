// Business OS phase 2 (Revenue): the outcome meter, the KPI board, the usage wallet with caps, the "Answered or it's
// free" guarantee and the pay-per-booking option.
// Everything is counted from what really happened in the workspace (CRM, appointments, quotes, reviews, AI cost);
// the only estimate is "hours saved", and its minutes per task are shown. Money never moves on its own: a guarantee
// credit, a wallet top-up and a pay-per-booking invoice are each a person's action (an admin), audited.
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';
import { OsError, stableId } from './os-errors.js';
import type { Contact } from './crm.js';
import { INBOUND_SOURCES } from './channels.js';
import type { Appointment } from './appointments.js';
import type { Quote } from './os-quotes.js';
import type { Review } from './os-reviews.js';

const DAY = 86_400_000;
const inMonth = (at: string | null | undefined, month: string) => Boolean(at) && String(at).startsWith(month);
export const monthOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);
const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

// ---------- Outcome meter ----------

/** The minutes a person would spend on each kind of work the agents did: the one assumption, shown on screen. */
export const MINUTES_SAVED = { answer: 6, task: 20, quote: 30, review: 5 };
/** How fast an enquiry must get its first answer to count as answered in time (the guarantee uses the same rule). */
export const ANSWER_MINUTES = 60;

export interface Outcomes {
  month: string;
  leads: number; answered: number; answeredInTime: number; missed: number; medianReplyMinutes: number | null;
  booked: number; showed: number; quotesSent: number; quotesAccepted: number; wonValue: number; currency: string;
  reviews: number; reviewAverage: number | null; agentTasks: number; aiCostUsd: number; hoursSaved: number;
}

export interface OutcomeInput {
  contacts: Contact[]; appts: Appointment[]; quotes: Quote[]; reviews: Review[];
  agentTasks: number; aiCostUsd: number; currency?: string;
}

/** The first answer to an enquiry: the first touch recorded after it came in. */
export function replyMinutes(c: Contact): number | null {
  if (!c.lastTouch) return null;
  const firstTouch = c.history.filter((h) => h.kind !== 'note' || !h.text.startsWith('Asked again')).map((h) => h.at).filter((at) => at > c.createdAt).sort()[0] ?? c.lastTouch;
  return Math.max(0, Math.round((Date.parse(firstTouch) - Date.parse(c.createdAt)) / 60_000));
}

export function computeOutcomes(i: OutcomeInput, month: string): Outcomes {
  const leads = i.contacts.filter((c) => (INBOUND_SOURCES as readonly string[]).includes(c.source) && inMonth(c.createdAt, month));
  const replies = leads.map(replyMinutes);
  const answered = replies.filter((m) => m != null) as number[];
  const sorted = [...answered].sort((a, b) => a - b);
  const booked = i.appts.filter((a) => a.status === 'booked' && inMonth(a.bookedAt, month));
  const accepted = i.quotes.filter((q) => q.status === 'accepted' && inMonth(q.answeredAt, month));
  const reviews = i.reviews.filter((r) => inMonth(r.on, month));
  const currency = i.currency ?? accepted[0]?.currency ?? 'USD';
  const wonValue = accepted.filter((q) => q.currency === currency).reduce((n, q) => n + q.total, 0)
    + i.contacts.filter((c) => c.stage === 'won' && inMonth(c.updatedAt, month) && !accepted.some((q) => q.contactId === c.id)).reduce((n, c) => n + (c.value || 0), 0);
  const minutes = answered.length * MINUTES_SAVED.answer + i.agentTasks * MINUTES_SAVED.task + accepted.length * MINUTES_SAVED.quote + reviews.length * MINUTES_SAVED.review;
  return {
    month, leads: leads.length, answered: answered.length, answeredInTime: answered.filter((m) => m <= ANSWER_MINUTES).length,
    missed: leads.length - answered.filter((m) => m <= ANSWER_MINUTES).length, medianReplyMinutes: sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null,
    booked: booked.length, showed: booked.filter((a) => a.outcome === 'showed').length,
    quotesSent: i.quotes.filter((q) => inMonth(q.sentAt, month)).length, quotesAccepted: accepted.length, wonValue: round(wonValue, 2), currency,
    reviews: reviews.length, reviewAverage: reviews.length ? round(reviews.reduce((n, r) => n + r.rating, 0) / reviews.length, 1) : null,
    agentTasks: i.agentTasks, aiCostUsd: round(i.aiCostUsd, 2), hoursSaved: round(minutes / 60, 1),
  };
}

// ---------- KPI board ----------

export interface Kpi { name: string; value: string; target: string; status: 'good' | 'watch' | 'low' | 'none' }
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);

/** The numbers an owner runs the business by, against the targets their industry edition sets (or plain defaults). */
export function kpiBoard(o: Outcomes, targets: { name: string; target: string }[] = []): Kpi[] {
  const want = (name: string, fallback: number) => {
    const t = targets.find((x) => x.name.toLowerCase().startsWith(name.toLowerCase()));
    const n = t ? Number(t.target.match(/\d+/)?.[0]) : NaN;
    return Number.isFinite(n) ? n : fallback;
  };
  const rate = (name: string, a: number, b: number, fallback: number): Kpi => {
    const v = pct(a, b), goal = want(name, fallback);
    return { name, value: v == null ? '—' : `${v}%`, target: `${goal}%+`, status: v == null ? 'none' : v >= goal ? 'good' : v >= goal * 0.75 ? 'watch' : 'low' };
  };
  const reviewsGoal = want('New reviews', 10);
  return [
    rate('Enquiries answered in an hour', o.answeredInTime, o.leads, 95),
    rate('Enquiry to booked', o.booked, o.leads, 50),
    rate('Show rate', o.showed, o.booked, 90),
    rate('Quote to won', o.quotesAccepted, o.quotesSent, 40),
    { name: 'New reviews a month', value: String(o.reviews), target: `${reviewsGoal}+`, status: o.reviews >= reviewsGoal ? 'good' : o.reviews >= reviewsGoal / 2 ? 'watch' : o.leads ? 'low' : 'none' },
  ];
}

// ---------- Usage wallet ----------

/** What each unit costs the business from its wallet (US dollars): provider cost plus a margin. Partners add their markup. */
export const WALLET_RATES = { sms: 0.02, call_minute: 0.05, email: 0.002, ai_usd: 1.3 } as const;
export type WalletKind = keyof typeof WALLET_RATES;
export const WALLET_EVENTS = ['os.wallet.topup', 'os.wallet.charge', 'os.wallet.cap'];
export const WALLET_LIMITS = { topup: 10_000, cap: 5_000 };

export interface Wallet { balance: number; spentThisMonth: number; cap: number | null; byKind: Record<string, number>; history: { at: string; kind: string; amount: number; note: string }[] }

export function computeWallet(events: Pick<AuditEvent, 'action' | 'at' | 'detail'>[], month: string): Wallet {
  let balance = 0, spent = 0, cap: number | null = null;
  const byKind: Record<string, number> = {};
  const history: Wallet['history'] = [];
  for (const e of events) {
    const d = e.detail;
    if (e.action === 'os.wallet.topup') { balance += Number(d.amount); history.push({ at: e.at, kind: 'top-up', amount: Number(d.amount), note: String(d.note ?? '') }); }
    else if (e.action === 'os.wallet.charge') {
      const a = Number(d.amount);
      balance -= a;
      if (inMonth(e.at, month)) { spent += a; byKind[String(d.kind)] = round((byKind[String(d.kind)] ?? 0) + a, 4); }
      history.push({ at: e.at, kind: String(d.kind), amount: -a, note: String(d.note ?? '') });
    } else if (e.action === 'os.wallet.cap') cap = d.cap == null ? null : Number(d.cap);
  }
  return { balance: round(balance, 4), spentThisMonth: round(spent, 4), cap, byKind, history: history.slice(-50).reverse() };
}

export const loadWallet = async (store: Store, orgId: string, now = Date.now()) => computeWallet(await store.listAuditByActions(orgId, WALLET_EVENTS), monthOf(now));

const ev = (orgId: string, by: string, action: string, detail: Record<string, unknown>): AuditEvent => ({ id: newId(), orgId, at: nowIso(), actor: by, action, taskId: null, detail });

/** An admin adds money the business paid for (the payment itself happens outside this call). */
export async function topUp(store: Store, orgId: string, amount: number, note: string, by: string): Promise<Wallet> {
  const a = round(Number(amount), 2);
  if (!(a > 0 && a <= WALLET_LIMITS.topup)) throw new OsError(`A top-up is between $1 and $${WALLET_LIMITS.topup}`);
  await store.audit(ev(orgId, by, 'os.wallet.topup', { amount: a, note: String(note ?? '').slice(0, 200), summary: `Wallet topped up: $${a}` }));
  return loadWallet(store, orgId);
}

/** The owner's monthly spending cap; null takes it off. */
export async function setCap(store: Store, orgId: string, cap: number | null, by: string): Promise<Wallet> {
  const c = cap == null ? null : round(Number(cap), 2);
  if (c != null && !(c >= 0 && c <= WALLET_LIMITS.cap)) throw new OsError(`The monthly cap is between $0 and $${WALLET_LIMITS.cap}`);
  await store.audit(ev(orgId, by, 'os.wallet.cap', { cap: c, summary: c == null ? 'Wallet cap removed' : `Wallet cap set to $${c} a month` }));
  return loadWallet(store, orgId);
}

/** The price of some usage, with an optional partner markup (percent). */
export const priceOf = (kind: WalletKind, units: number, markupPct = 0) => round(WALLET_RATES[kind] * units * (1 + Math.max(0, Math.min(200, markupPct)) / 100), 4);

/** Why a charge can't happen, or null if it can: used before any SMS, call or email goes out. */
export function blockedBy(w: Wallet, amount: number): string | null {
  if (amount > w.balance) return 'Your wallet balance is too low. Top it up to keep messages going.';
  if (w.cap != null && w.spentThisMonth + amount > w.cap) return `This would pass your monthly cap of $${w.cap}.`;
  return null;
}

/** Charges the wallet for usage that happened, refusing a charge the balance or the cap doesn't allow. */
export async function charge(store: Store, orgId: string, kind: WalletKind, units: number, note: string, by: string, markupPct = 0): Promise<Wallet> {
  if (!(units > 0)) throw new OsError('Nothing to charge');
  const amount = priceOf(kind, units, markupPct);
  const why = blockedBy(await loadWallet(store, orgId), amount);
  if (why) throw new OsError(why);
  await store.audit(ev(orgId, by, 'os.wallet.charge', { kind, units, amount, note: String(note ?? '').slice(0, 200), summary: `${units} ${kind} charged: $${amount}` }));
  return loadWallet(store, orgId);
}

// ---------- "Answered or it's free" guarantee ----------

export const GUARANTEE_EVENTS = ['os.guarantee.credit'];

export interface GuaranteeReview { month: string; eligible: boolean; missed: { id: string; name: string; waitedMinutes: number | null }[]; credit: number; credited: boolean }

/**
 * A month qualifies when an enquiry that came in while the AI receptionist was on got no answer within the hour.
 * The credit is that month's plan fee; an admin applies it (apply is a separate, audited step).
 */
export function guaranteeReview(contacts: Contact[], month: string, monthlyFee: number, credited: string[], now = Date.now()): GuaranteeReview {
  const missed = contacts.filter((c) => (INBOUND_SOURCES as readonly string[]).includes(c.source) && inMonth(c.createdAt, month))
    .map((c) => ({ c, m: replyMinutes(c) }))
    .filter(({ c, m }) => (m == null ? now - Date.parse(c.createdAt) > ANSWER_MINUTES * 60_000 : m > ANSWER_MINUTES))
    .map(({ c, m }) => ({ id: c.id, name: c.name, waitedMinutes: m }));
  return { month, eligible: missed.length > 0, missed: missed.slice(0, 50), credit: missed.length ? monthlyFee : 0, credited: credited.includes(month) };
}

/** An admin applies a month's guarantee credit once; it goes on the next invoice as a credit line. */
export async function applyGuaranteeCredit(store: Store, orgId: string, r: GuaranteeReview, currency: string, by: string): Promise<void> {
  if (!r.eligible || !(r.credit > 0)) throw new OsError('This month has no guarantee credit');
  if (r.month >= monthOf()) throw new OsError('Credit a month only after it ends');
  // One credit per month: the id comes from the month, so a double click can't credit it twice.
  const saved = await store.auditOnce({ ...ev(orgId, by, 'os.guarantee.credit', { month: r.month, amount: r.credit, currency, missed: r.missed.length, summary: `Guarantee credit for ${r.month}: ${r.credit} ${currency} (${r.missed.length} enquiries not answered in an hour)` }), id: await stableId(`os.guarantee.credit:${orgId}:${r.month}`) });
  if (!saved) throw new OsError('This month was already credited');
}

// ---------- Pay per booking ----------

export const OUTCOME_EVENTS = ['os.outcome.terms', 'os.outcome.billed'];
export interface OutcomeTerms { on: boolean; perBooking: number; currency: 'USD' | 'INR'; countShowsOnly: boolean }

export function computeOutcomeTerms(events: Pick<AuditEvent, 'action' | 'detail'>[]): { terms: OutcomeTerms | null; billed: string[] } {
  const t = events.filter((e) => e.action === 'os.outcome.terms').at(-1);
  return { terms: t ? (t.detail.terms as OutcomeTerms) : null, billed: events.filter((e) => e.action === 'os.outcome.billed').map((e) => String(e.detail.month)) };
}

/** An admin agrees pay-per-booking terms with a business that won't pay a subscription first. */
export async function setOutcomeTerms(store: Store, orgId: string, input: Record<string, unknown>, by: string): Promise<OutcomeTerms> {
  const perBooking = round(Number(input.perBooking), 2);
  if (input.on !== false && !(perBooking > 0 && perBooking <= 10_000)) throw new OsError('Set a fee per booking between 1 and 10,000');
  const terms: OutcomeTerms = { on: input.on !== false, perBooking: perBooking || 0, currency: input.currency === 'INR' ? 'INR' : 'USD', countShowsOnly: input.countShowsOnly === true };
  await store.audit(ev(orgId, by, 'os.outcome.terms', { terms, summary: terms.on ? `Pay per booking: ${terms.perBooking} ${terms.currency} per ${terms.countShowsOnly ? 'kept appointment' : 'booking'}` : 'Pay per booking switched off' }));
  return terms;
}

/** What a month's bookings come to under the terms. */
export function outcomeBill(terms: OutcomeTerms, appts: Appointment[], month: string): { count: number; amount: number } {
  const counted = appts.filter((a) => a.status === 'booked' && inMonth(a.at, month) && (!terms.countShowsOnly || a.outcome === 'showed'));
  return { count: counted.length, amount: round(counted.length * terms.perBooking, 2) };
}

/** An admin records that a month's bookings were invoiced (once per month). */
export async function markOutcomeBilled(store: Store, orgId: string, month: string, count: number, amount: number, currency: string, by: string): Promise<void> {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new OsError('Pick a month');
  if (month >= monthOf()) throw new OsError('Bill a month only after it ends');
  const saved = await store.auditOnce({ ...ev(orgId, by, 'os.outcome.billed', { month, count, amount, currency, summary: `Pay per booking billed for ${month}: ${count} bookings, ${amount} ${currency}` }), id: await stableId(`os.outcome.billed:${orgId}:${month}`) });
  if (!saved) throw new OsError('That month was already billed');
}

export const lastMonths = (n: number, now = Date.now()) => Array.from({ length: n }, (_, i) => { const d = new Date(now); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); });
export { DAY as DAY_MS };
