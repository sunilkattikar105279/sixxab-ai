// Reputation loop: ask every happy customer for a review, log the reviews the business really got, draft replies,
// and show chosen reviews on the business's own pages. Nothing is sent or posted from here: a request or a reply is a
// draft the owner sends (or hands to an agent, whose send waits for approval). Reviews are never written by the AI:
// each one is entered by a person from a real source, with its link, and the widget shows where it came from.
// Healthcare businesses: requests and replies never mention a visit, a treatment or that someone is a patient.
import { OsError } from './os-errors.js';
import { newId, type Store } from './store.js';
import type { AuditEvent } from './types.js';
import type { Contact } from './crm.js';

export const REVIEW_EVENTS = ['reviews.settings', 'reviews.review', 'reviews.show', 'reviews.reply', 'reviews.request'];
export const REVIEW_SOURCES = ['google', 'facebook', 'yelp', 'justdial', 'practo', 'website', 'other'] as const;
export type ReviewSource = (typeof REVIEW_SOURCES)[number];
export const SOURCE_NAME: Record<ReviewSource, string> = { google: 'Google', facebook: 'Facebook', yelp: 'Yelp', justdial: 'Justdial', practo: 'Practo', website: 'Website', other: 'Other' };

export interface ReviewSettings { reviewUrl: string; ask: string }
export interface Review { id: string; source: ReviewSource; author: string; rating: number; text: string; url: string; on: string; addedAt: string; show: boolean; reply: string; replyPosted: boolean }
export interface ReviewRequest { contactId: string; name: string; channel: 'email' | 'whatsapp' | 'sms'; message: string; at: string; sent: boolean }
export interface ReviewState { settings: ReviewSettings; reviews: Review[]; requests: ReviewRequest[]; average: number | null; count: number; shown: Review[] }

export const DEFAULT_ASK = 'Hi {first}, thank you for choosing {business}. If we did a good job, would you leave us a quick review? It helps other people find us: {link}';
const HEALTH_ASK = 'Hi {first}, thank you for choosing {business}. If you were happy with our service, a quick review helps others find us: {link}';

const trim = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const safeUrl = (v: unknown) => { const s = trim(v, 500); try { const u = new URL(s); return u.protocol === 'https:' ? u.toString() : ''; } catch { return ''; } };

export function computeReviews(events: Pick<AuditEvent, 'action' | 'at' | 'detail'>[], healthcare = false): ReviewState {
  let settings: ReviewSettings = { reviewUrl: '', ask: healthcare ? HEALTH_ASK : DEFAULT_ASK };
  const reviews = new Map<string, Review>();
  const requests: ReviewRequest[] = [];
  for (const e of events) {
    const d = e.detail;
    if (e.action === 'reviews.settings') settings = { reviewUrl: String(d.reviewUrl ?? ''), ask: String(d.ask ?? settings.ask) };
    else if (e.action === 'reviews.review') reviews.set(String(d.id), { id: String(d.id), source: d.source as ReviewSource, author: String(d.author), rating: Number(d.rating), text: String(d.text), url: String(d.url ?? ''), on: String(d.on ?? ''), addedAt: e.at, show: false, reply: '', replyPosted: false });
    else if (e.action === 'reviews.show') { const r = reviews.get(String(d.id)); if (r) r.show = d.show === true; }
    else if (e.action === 'reviews.reply') { const r = reviews.get(String(d.id)); if (r) { r.reply = String(d.text); r.replyPosted = d.posted === true; } }
    else if (e.action === 'reviews.request') {
      const i = requests.findIndex((q) => q.contactId === d.contactId);
      const q: ReviewRequest = { contactId: String(d.contactId), name: String(d.name), channel: d.channel as ReviewRequest['channel'], message: String(d.message), at: e.at, sent: d.sent === true };
      if (i >= 0) requests[i] = q; else requests.push(q);
    }
  }
  const list = [...reviews.values()].sort((a, b) => (a.on < b.on ? 1 : -1));
  const avg = list.length ? Math.round((list.reduce((n, r) => n + r.rating, 0) / list.length) * 10) / 10 : null;
  return { settings, reviews: list, requests, average: avg, count: list.length, shown: list.filter((r) => r.show) };
}

export async function loadReviews(store: Store, orgId: string, healthcare = false): Promise<ReviewState> {
  return computeReviews(await store.listAuditByActions(orgId, REVIEW_EVENTS), healthcare);
}

const ev = (orgId: string, by: string, action: string, detail: Record<string, unknown>): AuditEvent => ({ id: newId(), orgId, at: new Date().toISOString(), actor: by, action, taskId: null, detail });

export async function saveReviewSettings(store: Store, orgId: string, input: Record<string, unknown>, by: string): Promise<void> {
  const reviewUrl = input.reviewUrl ? safeUrl(input.reviewUrl) : '';
  if (input.reviewUrl && !reviewUrl) throw new OsError('The review link must be an https address');
  const ask = trim(input.ask, 400);
  if (ask && !ask.includes('{link}')) throw new OsError('The message needs {link} where the review link goes');
  await store.audit(ev(orgId, by, 'reviews.settings', { reviewUrl, ask: ask || DEFAULT_ASK, summary: 'Review settings saved' }));
}

/** Logs one real review a person copied from a review site. First name and last initial only. */
export async function addReview(store: Store, orgId: string, input: Record<string, unknown>, by: string): Promise<string> {
  const source = (REVIEW_SOURCES as readonly string[]).includes(String(input.source)) ? (input.source as ReviewSource) : null;
  const rating = Math.round(Number(input.rating));
  const author = trim(input.author, 60).split(' ').slice(0, 2).map((w, i) => (i === 1 ? `${w[0] ?? ''}.` : w)).join(' ');
  const text = trim(input.text, 2_000);
  const on = /^\d{4}-\d{2}-\d{2}$/.test(String(input.on)) ? String(input.on) : new Date().toISOString().slice(0, 10);
  if (!source) throw new OsError('Say where the review was posted');
  if (!(rating >= 1 && rating <= 5)) throw new OsError('A rating is 1 to 5 stars');
  if (!author) throw new OsError('Add the reviewer\'s name as the review site shows it');
  const id = newId();
  await store.audit(ev(orgId, by, 'reviews.review', { id, source, author, rating, text, url: safeUrl(input.url), on, summary: `${rating}-star ${SOURCE_NAME[source]} review from ${author} logged` }));
  return id;
}

export async function showReview(store: Store, orgId: string, id: string, show: boolean, by: string): Promise<void> {
  await store.audit(ev(orgId, by, 'reviews.show', { id, show, summary: show ? 'Review shown on the website' : 'Review hidden from the website' }));
}

/** A reply draft the owner edits and posts on the review site. Rating-aware; never repeats personal or health details. */
export function draftReply(r: Pick<Review, 'author' | 'rating'>, business: string, healthcare = false): string {
  const first = r.author.split(' ')[0] || 'there';
  if (r.rating >= 4) return `Thank you, ${first}! We're glad you chose ${business} and really appreciate you taking the time to share this.`;
  if (r.rating === 3) return `Thank you for the feedback, ${first}. We'd like to do better next time; please contact us directly so we can hear more.`;
  return healthcare
    ? `Thank you for sharing this, ${first}. We take every concern seriously. Please contact our office directly so a manager can help; we can't discuss details here.`
    : `We're sorry to hear this, ${first}. This isn't the experience we want for anyone. Please contact us directly so a manager can put it right.`;
}

export async function saveReply(store: Store, orgId: string, id: string, text: string, posted: boolean, by: string): Promise<void> {
  const t = trim(text, 1_500);
  if (!t) throw new OsError('Write the reply first');
  await store.audit(ev(orgId, by, 'reviews.reply', { id, text: t, posted, summary: posted ? 'Review reply marked as posted' : 'Review reply drafted' }));
}

export function requestMessage(s: ReviewSettings, business: string, name: string): string {
  const first = trim(name, 60).split(' ')[0] || 'there';
  return s.ask.replace(/\{first\}/g, first).replace(/\{business\}/g, business).replace(/\{link\}/g, s.reviewUrl || '[REVIEW LINK]');
}

/** Customers won in the last `days` days who have not been asked yet: the list to ask next. */
export function requestsDue(contacts: Contact[], state: ReviewState, now = Date.now(), days = 30): Contact[] {
  const asked = new Set(state.requests.map((q) => q.contactId));
  return contacts.filter((c) => c.stage === 'won' && !asked.has(c.id) && now - Date.parse(c.updatedAt) <= days * 86_400_000 && (c.email || c.phone));
}

/** Saves a review request as a draft (sent: false) or records that the owner sent it. */
export async function recordRequest(store: Store, orgId: string, c: Pick<Contact, 'id' | 'name' | 'email' | 'phone'>, message: string, channel: ReviewRequest['channel'], sent: boolean, by: string): Promise<void> {
  if (!['email', 'whatsapp', 'sms'].includes(channel)) throw new OsError('Pick email, WhatsApp or SMS');
  if (channel === 'email' ? !c.email : !c.phone) throw new OsError(`${c.name} has no ${channel === 'email' ? 'email' : 'phone number'}`);
  await store.audit(ev(orgId, by, 'reviews.request', { contactId: c.id, name: c.name, channel, message: trim(message, 600), sent, summary: `Review request ${sent ? 'sent to' : 'drafted for'} ${c.name}` }));
}
