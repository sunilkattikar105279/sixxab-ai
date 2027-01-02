// Lead to cash: a quote the owner builds for a CRM deal, a private link the customer opens at sixxab.ai/quote/<token>,
// and a typed-name acceptance (a simple record of who accepted and when: not a legal-grade e-signature). The same
// page is the customer's view of their quote: status, the business's own payment link and its booking link.
// Money never passes through SIXXAB: "Pay now" goes to the payment link the business pasted (Stripe, Razorpay, UPI…).
// The owner sends the link themselves; nothing is emailed from here. Acceptance moves the deal to won.
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';
import { OsError, stableId } from './os-errors.js';
import { recordStage, type Contact } from './crm.js';

export const QUOTE_EVENTS = ['os.quote', 'os.quote.status', 'os.quote.answer'];
const LINK_EVENT = 'os.quote.link';
export const QUOTE_LIMITS = { items: 30, itemName: 120, title: 120, terms: 2_000, maxAmount: 100_000_000 };
const TOKEN_RE = /^[0-9a-f]{32}$/;

export interface QuoteItem { name: string; qty: number; price: number }
export interface Quote {
  id: string; token: string; contactId: string; customer: string; title: string; items: QuoteItem[]; currency: 'USD' | 'INR';
  total: number; terms: string; payUrl: string; validUntil: string; createdAt: string;
  status: 'draft' | 'sent' | 'accepted' | 'declined'; signedName: string; answeredAt: string | null; sentAt: string | null;
}

const t = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const https = (v: unknown) => { const s = t(v, 500); if (!s) return ''; try { const u = new URL(s); return u.protocol === 'https:' ? u.toString() : ''; } catch { return ''; } };
const round2 = (n: number) => Math.round(n * 100) / 100;

export function cleanQuote(input: Record<string, unknown>, contact: Pick<Contact, 'id' | 'name' | 'company'>, now = Date.now()): Omit<Quote, 'id' | 'token' | 'status' | 'signedName' | 'answeredAt' | 'sentAt' | 'createdAt'> {
  const items = (Array.isArray(input.items) ? input.items : []).slice(0, QUOTE_LIMITS.items).map((i: Record<string, unknown>) => ({
    name: t(i.name, QUOTE_LIMITS.itemName), qty: Math.max(0, Math.min(10_000, Math.round(Number(i.qty) || 0))), price: round2(Math.max(0, Math.min(QUOTE_LIMITS.maxAmount, Number(i.price) || 0))),
  })).filter((i) => i.name && i.qty > 0);
  if (!items.length) throw new OsError('Add at least one line with a name, a quantity and a price');
  const total = round2(items.reduce((n, i) => n + i.qty * i.price, 0));
  if (!(total > 0) || total > QUOTE_LIMITS.maxAmount) throw new OsError('The quote total must be more than zero');
  const payUrl = https(input.payUrl);
  if (input.payUrl && !payUrl) throw new OsError('The payment link must be an https address');
  const days = Math.max(1, Math.min(90, Math.round(Number(input.validDays) || 14)));
  return {
    contactId: contact.id, customer: contact.company ? `${contact.name}, ${contact.company}` : contact.name,
    title: t(input.title, QUOTE_LIMITS.title) || 'Quote', items, currency: input.currency === 'INR' ? 'INR' : 'USD', total,
    terms: String(input.terms ?? '').trim().slice(0, QUOTE_LIMITS.terms), payUrl, validUntil: new Date(now + days * 86_400_000).toISOString().slice(0, 10),
  };
}

export function computeQuotes(events: Pick<AuditEvent, 'action' | 'at' | 'detail'>[]): Quote[] {
  const map = new Map<string, Quote>();
  for (const e of events) {
    const d = e.detail;
    if (e.action === 'os.quote') map.set(String(d.quote && (d.quote as Quote).id), { ...(d.quote as Quote), status: 'draft', signedName: '', answeredAt: null, sentAt: null, createdAt: e.at });
    const q = map.get(String(d.id));
    if (!q) continue;
    if (e.action === 'os.quote.status' && q.status === 'draft') map.set(q.id, { ...q, status: 'sent', sentAt: e.at });
    if (e.action === 'os.quote.answer' && (q.status === 'draft' || q.status === 'sent')) map.set(q.id, { ...q, status: d.accepted ? 'accepted' : 'declined', signedName: String(d.name ?? ''), answeredAt: e.at });
  }
  return [...map.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export const loadQuotes = async (store: Store, orgId: string) => computeQuotes(await store.listAuditByActions(orgId, QUOTE_EVENTS));

const ev = (orgId: string, by: string, action: string, detail: Record<string, unknown>, id = newId()): AuditEvent => ({ id, orgId, at: nowIso(), actor: by, action, taskId: null, detail });

/** Saves a quote for a deal and gives it a private customer link. */
export async function createQuote(store: Store, orgId: string, contact: Contact, input: Record<string, unknown>, by: string): Promise<Quote> {
  const body = cleanQuote(input, contact);
  const token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const id = newId();
  // The link claim: an event whose id comes from the token, so the public page finds the business without a search.
  const claimed = await store.auditOnce(ev(orgId, by, LINK_EVENT, { quoteId: id, summary: 'Quote link created' }, await stableId(`${LINK_EVENT}:${token}`)));
  if (!claimed) throw new OsError('Please try again');
  await store.audit(ev(orgId, by, 'os.quote', { quote: { id, token, ...body }, contactId: contact.id, summary: `Quote for ${contact.name}: ${body.total} ${body.currency}` }));
  return (await loadQuotes(store, orgId)).find((q) => q.id === id)!;
}

/** The owner has sent the link to the customer themselves: the deal moves to proposal. */
export async function markSent(store: Store, orgId: string, id: string, by: string): Promise<void> {
  const q = (await loadQuotes(store, orgId)).find((x) => x.id === id);
  if (!q) throw new OsError('Quote not found');
  if (q.status !== 'draft') return;
  await store.audit(ev(orgId, by, 'os.quote.status', { id, contactId: q.contactId, status: 'sent', summary: `Quote sent to ${q.customer}` }));
  await recordStage(store, orgId, q.contactId, 'proposal', by).catch((e) => console.error('quote sent but the deal stage did not change', q.id, e instanceof Error ? e.message : e));
}

/** The quote behind a customer link, with its business. */
export async function findQuote(store: Store, token: string): Promise<{ orgId: string; quote: Quote } | null> {
  if (!TOKEN_RE.test(token) || !store.auditById) return null;
  const claim = await store.auditById(await stableId(`${LINK_EVENT}:${token}`));
  if (!claim || claim.action !== LINK_EVENT) return null;
  const quote = (await loadQuotes(store, claim.orgId)).find((q) => q.id === claim.detail.quoteId && q.token === token);
  return quote ? { orgId: claim.orgId, quote } : null;
}

export const expired = (q: Pick<Quote, 'validUntil'>, now = Date.now()) => now > Date.parse(`${q.validUntil}T23:59:59Z`);

/** The customer accepts (with their typed full name) or declines, once. Acceptance moves the deal to won. */
export async function answerQuote(store: Store, token: string, accept: boolean, name: string, _ip: string, now = Date.now()): Promise<Quote> {
  const found = await findQuote(store, token);
  if (!found) throw new OsError('This quote link is not valid');
  const { orgId, quote } = found;
  if (quote.status === 'accepted' || quote.status === 'declined') throw new OsError(`This quote was already ${quote.status}`);
  if (expired(quote, now)) throw new OsError('This quote has expired. Please ask for a new one.');
  const signed = t(name, 120);
  if (accept && signed.split(' ').filter(Boolean).length < 2) throw new OsError('Type your full name to accept');
  const saved = await store.auditOnce(ev(orgId, accept ? signed : 'Customer', 'os.quote.answer', {
    id: quote.id, contactId: quote.contactId, accepted: accept, name: signed, total: quote.total, currency: quote.currency,
    summary: accept ? `Quote accepted by ${signed}: ${quote.total} ${quote.currency}` : `Quote declined by ${quote.customer}`,
  }, await stableId(`os.quote.answer:${quote.id}`)));
  if (!saved) throw new OsError('This quote was already answered');
  if (accept) await recordStage(store, orgId, quote.contactId, 'won', 'Customer acceptance').catch((e) => console.error('quote accepted but the deal stage did not change', quote.id, e instanceof Error ? e.message : e));
  return (await loadQuotes(store, orgId)).find((q) => q.id === quote.id)!;
}
