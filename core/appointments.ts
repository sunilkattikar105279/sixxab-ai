// Qualified appointments: Meta ad → VSL + qualification → booked appointment → showed up → closed revenue.
// Each business gets one public qualification funnel at <site>/q/<funnelId>: a short video (the VSL), a few scored
// questions and the prospect's details. Only those who score at or above the business's bar can book a time; everyone
// else gets a polite thank-you and stays in the CRM as filtered out. Booked appointments get a confirmation and two
// reminders by email (only once the owner switches reminders on), the owner marks who showed up, and closed deals carry
// their revenue. Everything is stored as append-only audit events beside the CRM (no migration).
// The Meta feedback loop (core/meta-capi.ts) reads this state and sends Meta only qualified leads, their bookings and
// their closed revenue, never the leads the funnel filtered out.
// Pure except for the store calls; no Node-only imports, so the app's browser bundle can use the types and helpers.
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';
import { cleanOrigin, FORM_ID_RE, newFormId, orgFromFormId } from './leads.js';
import type { Contact, CrmState } from './crm.js';
import { INBOUND_SOURCES } from './channels.js';

export const APPT_ORG_EVENTS = ['appt.funnel', 'appt.spend', 'appt.home'];
export const APPT_DEAL_EVENTS = ['appt.qualified', 'appt.booked', 'appt.confirmed', 'appt.cancelled', 'appt.outcome', 'appt.reminder', 'appt.signal', 'appt.nurture', 'appt.optout', 'appt.terms', 'appt.paid', 'appt.client', 'appt.churn'];
export const APPT_EVENTS = [...APPT_ORG_EVENTS, ...APPT_DEAL_EVENTS];
export const FUNNEL_ACTOR = 'Qualification funnel';
export const REMINDER_ACTOR = 'Appointment reminders';

/** Caps so a flood of fake entries can't bury a business's CRM (the same caps as the lead form). */
export const FUNNEL_LIMITS = { perHour: 30, perDay: 200 };
/** Meta keeps website and CRM events for 7 days after they happen; older ones are recorded as skipped, never sent. */
export const SIGNAL_MAX_AGE_MS = 7 * 86_400_000;
export const MAX_SIGNAL_FAILURES = 3;

export interface Option { label: string; points: number; disqualify: boolean }
export interface Question { id: string; label: string; options: Option[] }
export interface Booking {
  /** slots: the prospect picks a time on the funnel page; link: they go to the business's own booking page. */
  mode: 'slots' | 'link'; link: string; minutes: number; tz: string;
  /** Weekdays with open hours, 0 = Sunday. */
  days: number[]; start: string; end: string; noticeHours: number; horizonDays: number;
  /** How the meeting happens, shown on the confirmation and in every reminder. */
  where: string;
  /** Prospects per time: 2 double-books a closer's calendar, since some booked calls never show. */
  perSlot: number;
}
/** The owner's own targets; the CRM tab measures against them. Targets, not results. */
export interface Targets { costLow: number; costHigh: number; showRate: number; closeLow: number; closeHigh: number; churn: number; adsDailyLow: number; adsDailyHigh: number }
export const DEFAULT_TARGETS: Targets = { costLow: 50, costHigh: 300, showRate: 85, closeLow: 40, closeHigh: 60, churn: 10, adsDailyLow: 20, adsDailyHigh: 30 };
/** Follow-up emails for up to 21 or 30 days to every inbound lead who hasn't booked, missed a call or hasn't decided. */
export interface FollowUp { on: boolean; days: number; address: string; since: string | null }
/** What a booked prospect gets before the call: a short video and what it costs, so the call starts informed. */
export interface PreCall { videoUrl: string; pricing: string }
export type Track = 'book' | 'rebook' | 'decide' | 'invite';
export interface NurtureSent { contactId: string; track: Track; step: number; at: string; sent: boolean }
export type DeliveryModel = 'coaching' | 'dwy' | 'dfy';
export const MODEL_LABEL: Record<DeliveryModel, string> = { coaching: 'Coaching', dwy: 'Done with you', dfy: 'Done for you (agency)' };
export interface Terms { contactId: string; kind: 'pif' | 'plan'; total: number; installments: number; at: string }
export interface Payment { contactId: string; amount: number; at: string; note: string }
export interface Client { contactId: string; model: DeliveryModel; manager: string; monthly: number; since: string; churnedAt: string | null; churnReason: string }
export interface Funnel {
  id: string; on: boolean; origin: string; since: string;
  headline: string; intro: string; vslUrl: string;
  questions: Question[]; threshold: number; booking: Booking;
  /** Email confirmations and reminders to people who book. Off until the owner switches them on. */
  reminders: boolean;
  /** Where prospects' replies to those emails go: the owner's own address. */
  replyTo: string;
  followUp: FollowUp; preCall: PreCall; targets: Targets;
  /** Used for pipeline value when a deal has no value of its own yet. */
  dealValue: number; currency: 'USD' | 'INR';
}

export interface Qualification {
  id: string; contactId: string; at: string; score: number | null; qualified: boolean; knockedOut: string;
  answers: { question: string; answer: string; points: number }[];
  keyHash: string; by: string;
  /** Attribution and matching for Meta: the click id from the ad, the visitor's browser and address, the page. */
  fbc: string; ip: string; ua: string; source: string; campaign: string; sourceUrl: string; metaLeadId: string;
}
export interface Reminder { kind: ReminderKind; at: string; sent: boolean; detail: string }
export interface Appointment {
  id: string; contactId: string; at: string; minutes: number; bookedAt: string; via: 'funnel' | 'owner'; keyHash: string;
  status: 'booked' | 'cancelled'; cancelledAt: string | null; confirmedAt: string | null;
  reminders: Reminder[]; outcome: 'showed' | 'no-show' | null; outcomeAt: string | null;
}
export type SignalEvent = 'Lead' | 'Schedule' | 'Purchase';
export interface SignalRecord { contactId: string; event: SignalEvent; at: string; status: 'sent' | 'failed' | 'skipped'; detail: string }
export interface ApptState {
  funnel: Funnel | null;
  /** This business's funnel answers sixxab.ai's own "Book a call" and uses SIXXAB's Meta pixel. */
  home: boolean;
  /** Ad spend per calendar month, "2026-12" → amount. */
  spend: Record<string, number>;
  quals: Qualification[]; appts: Appointment[]; signals: SignalRecord[];
  nurture: NurtureSent[]; optedOut: string[];
  terms: Record<string, Terms>; payments: Payment[]; clients: Record<string, Client>;
}
export type ReminderKind = 'confirm' | 'day-before' | 'final' | 'rebook';

const QUESTION_DEFAULTS: { label: string; options: [string, number, boolean?][] }[] = [
  { label: 'Which best describes you?', options: [['I own the business or make the call', 10], ['I share the decision with others', 6], ['I am researching for someone else', 1]] },
  { label: 'What is your business\'s monthly revenue?', options: [['Under $10,000', 0, true], ['$10,000 to $50,000', 6], ['$50,000 to $250,000', 10], ['Over $250,000', 10]] },
  { label: 'How soon do you want more booked appointments?', options: [['This month', 10], ['In the next 1 to 3 months', 6], ['Just exploring', 1]] },
  { label: 'What monthly budget can you set aside for ads and growth?', options: [['Under $1,000', 0], ['$1,000 to $5,000', 6], ['Over $5,000', 10]] },
  { label: 'Did you watch the video above?', options: [['Yes, all of it', 10], ['Part of it', 5], ['Not yet', 0]] },
];

export const DEFAULT_BOOKING: Booking = {
  mode: 'slots', link: '', minutes: 30, tz: 'America/Chicago', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', noticeHours: 12, horizonDays: 14,
  where: 'We will call you on the phone number you gave us.', perSlot: 1,
};
export const DEFAULT_FOLLOW_UP: FollowUp = { on: false, days: 21, address: '', since: null };

/** A new funnel's starting content: the owner edits all of it in the CRM tab. */
export function defaultFunnel(id: string, origin: string, since: string, currency: 'USD' | 'INR' = 'USD'): Funnel {
  return {
    id, on: true, origin, since,
    headline: 'See if you qualify for a free strategy call',
    intro: 'Watch the short video, answer five quick questions, and if we are a fit you can pick a time straight away.',
    vslUrl: '',
    questions: QUESTION_DEFAULTS.map((q, i) => ({ id: `q${i + 1}`, label: q.label, options: q.options.map(([label, points, disqualify]) => ({ label, points, disqualify: Boolean(disqualify) })) })),
    threshold: 60, booking: { ...DEFAULT_BOOKING }, reminders: false, replyTo: '', dealValue: 0, currency,
    followUp: { ...DEFAULT_FOLLOW_UP }, preCall: { videoUrl: '', pricing: '' }, targets: { ...DEFAULT_TARGETS },
  };
}

/** A funnel saved before a field existed gets that field's default. */
export function withDefaults(f: Funnel): Funnel {
  return {
    ...f, replyTo: f.replyTo ?? '', booking: { ...DEFAULT_BOOKING, ...f.booking },
    followUp: { ...DEFAULT_FOLLOW_UP, ...(f.followUp ?? {}) }, preCall: { ...{ videoUrl: '', pricing: '' }, ...(f.preCall ?? {}) }, targets: { ...DEFAULT_TARGETS, ...(f.targets ?? {}) },
  };
}

// ---------- cleaning what the owner saves ----------

const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;
const MINUTES = [15, 20, 30, 45, 60, 90];

export function validTimeZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

export type Video = { kind: 'youtube' | 'vimeo' | 'file' | 'link'; src: string } | null;
const VIDEO_FILE_HOSTS = ['media.viewmax.io', 'd8j0ntlcm91z4.cloudfront.net'];

/** How the funnel page shows the VSL: an embedded YouTube or Vimeo player, a video file, or a plain link. */
export function videoFor(url: string): Video {
  if (!url) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^www\.|^m\./, '');
  const yt = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' ? (u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1] ?? '') : '';
  if (/^[\w-]{6,20}$/.test(yt)) return { kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/${yt}?rel=0` };
  const vm = host === 'vimeo.com' ? u.pathname.match(/^\/(\d{5,12})/)?.[1] : host === 'player.vimeo.com' ? u.pathname.match(/^\/video\/(\d{5,12})/)?.[1] : '';
  if (vm) return { kind: 'vimeo', src: `https://player.vimeo.com/video/${vm}` };
  if (VIDEO_FILE_HOSTS.includes(u.hostname) && /\.(mp4|webm|mov)$/i.test(u.pathname)) return { kind: 'file', src: u.toString() };
  return { kind: 'link', src: u.toString() };
}

function cleanBooking(raw: unknown, prev: Booking): Booking {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const mode = b.mode === 'link' ? 'link' : b.mode === 'slots' ? 'slots' : prev.mode;
  let link = b.link === undefined ? prev.link : text(b.link, 300);
  if (link) {
    let u: URL;
    try { u = new URL(link); } catch { throw new Error('The booking page link does not look right'); }
    if (u.protocol !== 'https:') throw new Error('The booking page link must start with https://');
    link = u.toString();
  }
  if (mode === 'link' && !link) throw new Error('Add the link to your booking page, or let people pick a time on the funnel page');
  const minutes = b.minutes === undefined ? prev.minutes : Number(b.minutes);
  if (!MINUTES.includes(minutes)) throw new Error(`A call lasts one of: ${MINUTES.join(', ')} minutes`);
  const tz = b.tz === undefined ? prev.tz : text(b.tz, 64);
  if (!validTimeZone(tz)) throw new Error('That time zone is not one we know (for example America/Chicago or Asia/Kolkata)');
  const days = b.days === undefined ? prev.days : [...new Set((Array.isArray(b.days) ? b.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  if (!days.length) throw new Error('Pick at least one day with open hours');
  const start = b.start === undefined ? prev.start : text(b.start, 5);
  const end = b.end === undefined ? prev.end : text(b.end, 5);
  if (!HHMM.test(start) || !HHMM.test(end) || start >= end) throw new Error('Open hours need a start time before the end time, like 09:00 to 17:00');
  const noticeHours = b.noticeHours === undefined ? prev.noticeHours : Number(b.noticeHours);
  if (!Number.isInteger(noticeHours) || noticeHours < 0 || noticeHours > 168) throw new Error('Notice must be 0 to 168 hours');
  const horizonDays = b.horizonDays === undefined ? prev.horizonDays : Number(b.horizonDays);
  if (!Number.isInteger(horizonDays) || horizonDays < 1 || horizonDays > 60) throw new Error('People can book 1 to 60 days ahead');
  const where = b.where === undefined ? prev.where : text(b.where, 200) || DEFAULT_BOOKING.where;
  const perSlot = b.perSlot === undefined ? prev.perSlot ?? 1 : Number(b.perSlot);
  if (perSlot !== 1 && perSlot !== 2) throw new Error('Book one or two prospects per time');
  return { mode, link, minutes, tz, days, start, end, noticeHours, horizonDays, where, perSlot };
}

function cleanQuestions(raw: unknown, prev: Question[]): Question[] {
  if (raw === undefined) return prev;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 6) throw new Error('The funnel needs 1 to 6 questions');
  return raw.map((q, i) => {
    const r = (q && typeof q === 'object' ? q : {}) as Record<string, unknown>;
    const label = text(r.label, 160);
    if (!label) throw new Error(`Question ${i + 1} needs its wording`);
    const opts = Array.isArray(r.options) ? r.options : [];
    if (opts.length < 2 || opts.length > 6) throw new Error(`Question ${i + 1} needs 2 to 6 answers`);
    const options = opts.map((o, j) => {
      const x = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
      const ol = text(x.label, 80);
      if (!ol) throw new Error(`Answer ${j + 1} of question ${i + 1} needs its wording`);
      const points = Number(x.points);
      if (!Number.isInteger(points) || points < 0 || points > 10) throw new Error(`Points for "${ol}" must be a whole number from 0 to 10`);
      return { label: ol, points, disqualify: x.disqualify === true };
    });
    if (options.every((o) => o.disqualify)) throw new Error(`Question ${i + 1} must leave at least one answer that doesn't rule people out`);
    return { id: `q${i + 1}`, label, options };
  });
}

function cleanFollowUp(raw: unknown, prev: FollowUp): FollowUp {
  if (raw === undefined) return prev;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const on = r.on === undefined ? prev.on : r.on === true;
  const days = r.days === undefined ? prev.days : Number(r.days);
  if (days !== 21 && days !== 30) throw new Error('Follow-up runs for 21 or 30 days');
  const address = r.address === undefined ? prev.address : String(r.address ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (on && address.length < 10) throw new Error('Add your business\'s postal address for the footer of follow-up emails (the law requires it on marketing email)');
  return { on, days, address, since: on ? (prev.on ? prev.since : null) : null };
}

function cleanPreCall(raw: unknown, prev: PreCall): PreCall {
  if (raw === undefined) return prev;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const videoUrl = r.videoUrl === undefined ? prev.videoUrl : text(r.videoUrl, 400);
  if (videoUrl && !videoFor(videoUrl)) throw new Error('The pre-call video link must be a secure https:// address');
  const pricing = r.pricing === undefined ? prev.pricing : String(r.pricing ?? '').trim().slice(0, 600);
  return { videoUrl, pricing };
}

function cleanTargets(raw: unknown, prev: Targets): Targets {
  if (raw === undefined) return prev;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const n = (k: keyof Targets, max: number) => {
    const v = r[k] === undefined ? prev[k] : Number(String(r[k]).replace(/[,$₹%\s]/g, ''));
    if (!Number.isFinite(v) || v < 0 || v > max) throw new Error('Targets must be numbers of zero or more (percentages up to 100)');
    return Math.round(v * 100) / 100;
  };
  const t: Targets = { costLow: n('costLow', 1e6), costHigh: n('costHigh', 1e6), showRate: n('showRate', 100), closeLow: n('closeLow', 100), closeHigh: n('closeHigh', 100), churn: n('churn', 100), adsDailyLow: n('adsDailyLow', 1e6), adsDailyHigh: n('adsDailyHigh', 1e6) };
  if (t.costLow > t.costHigh || t.closeLow > t.closeHigh || t.adsDailyLow > t.adsDailyHigh) throw new Error('Each target range needs its low end first');
  return t;
}

/** Checks the owner's edit of the funnel and returns the full, clean funnel (fields not sent keep their value). */
export function cleanFunnel(input: Record<string, unknown>, prev: Funnel): Funnel {
  const headline = input.headline === undefined ? prev.headline : text(input.headline, 120);
  if (!headline) throw new Error('The funnel needs a headline');
  const intro = input.intro === undefined ? prev.intro : String(input.intro ?? '').trim().slice(0, 400);
  const vslUrl = input.vslUrl === undefined ? prev.vslUrl : text(input.vslUrl, 400);
  if (vslUrl && !videoFor(vslUrl)) throw new Error('The video link must be a secure https:// address');
  const threshold = input.threshold === undefined ? prev.threshold : Number(input.threshold);
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 100) throw new Error('The qualifying score must be 0 to 100');
  const dealValue = input.dealValue === undefined ? prev.dealValue : Number(String(input.dealValue).replace(/[,$₹\s]/g, ''));
  if (!Number.isFinite(dealValue) || dealValue < 0 || dealValue > 10_000_000) throw new Error('The typical deal value must be zero or more');
  const currency = input.currency === 'INR' ? 'INR' : input.currency === 'USD' ? 'USD' : prev.currency;
  const replyTo = input.replyTo === undefined ? prev.replyTo ?? '' : text(input.replyTo, 200).toLowerCase();
  if (replyTo && !EMAIL.test(replyTo)) throw new Error('The reply-to email address does not look right');
  const reminders = input.reminders === undefined ? prev.reminders : input.reminders === true;
  if (reminders && !replyTo) throw new Error('Add the email address where prospects\' replies should go before switching reminders on');
  const followUp = cleanFollowUp(input.followUp, prev.followUp ?? DEFAULT_FOLLOW_UP);
  if (followUp.on && !replyTo) throw new Error('Add the email address where prospects\' replies should go before switching follow-up on');
  const preCall = cleanPreCall(input.preCall, prev.preCall ?? { videoUrl: '', pricing: '' });
  const targets = cleanTargets(input.targets, prev.targets ?? DEFAULT_TARGETS);
  return {
    ...prev, headline, intro, vslUrl, threshold, dealValue: Math.round(dealValue), currency,
    questions: cleanQuestions(input.questions, prev.questions),
    booking: input.booking === undefined ? prev.booking : cleanBooking(input.booking, prev.booking),
    reminders, replyTo, followUp, preCall, targets,
  };
}

// ---------- scoring ----------

export interface Scored { score: number; qualified: boolean; knockedOut: string; answers: Qualification['answers'] }

/** Scores the answers (option indexes by question id). Every question must be answered. */
export function scoreAnswers(f: Funnel, raw: Record<string, unknown>): { ok: true; scored: Scored } | { ok: false; error: string } {
  let got = 0, max = 0, knockedOut = '';
  const answers: Qualification['answers'] = [];
  for (const q of f.questions) {
    const i = Number(raw[q.id]);
    const o = Number.isInteger(i) ? q.options[i] : undefined;
    if (raw[q.id] === undefined || raw[q.id] === '' || !o) return { ok: false, error: `Please answer: ${q.label}` };
    got += o.points;
    max += Math.max(...q.options.map((x) => x.points));
    if (o.disqualify && !knockedOut) knockedOut = q.label;
    answers.push({ question: q.label, answer: o.label, points: o.points });
  }
  const score = max > 0 ? Math.round((got / max) * 100) : 100;
  return { ok: true, scored: { score, qualified: !knockedOut && score >= f.threshold, knockedOut, answers } };
}

// ---------- time zones and open slots ----------

function zoneParts(ts: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(ts)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return { y: p.year, m: p.month, d: p.day, h: p.hour % 24, min: p.minute, s: p.second };
}
const offsetAt = (ts: number, tz: string) => { const p = zoneParts(ts, tz); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(ts / 1000) * 1000; };

/** The instant when the clock in `tz` reads this local date and time (handles daylight saving). */
export function zonedToUtc(y: number, m: number, d: number, hh: number, mm: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - offsetAt(guess, tz);
  t = guess - offsetAt(t, tz);
  return t;
}

/** "2026-12-08T14:30" read as the clock in `tz`, or null. */
export function parseLocal(local: string, tz: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(local ?? ''));
  if (!m || !validTimeZone(tz)) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  return zonedToUtc(y, mo, d, h, mi, tz);
}

/** "Tue, Dec 8, 2:30 PM CST" in the business's time zone. */
export function whenText(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
}
export const dayText = (iso: string, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(iso));
export const timeText = (iso: string, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

const active = (a: Appointment) => a.status === 'booked' && !a.outcome;
const clash = (start: number, minutes: number, appts: Appointment[], perSlot: number, ignore?: string) =>
  appts.filter((a) => a.id !== ignore && a.status === 'booked' && !a.outcome && start < Date.parse(a.at) + a.minutes * 60_000 && Date.parse(a.at) < start + minutes * 60_000).length >= Math.max(1, perSlot);

/** The next open times (ISO, UTC) inside the business's hours, after the notice period, not clashing with a booking. */
export function openSlots(b: Booking, appts: Appointment[], now: Date, max = 40, ignore?: string): string[] {
  const out: string[] = [];
  const earliest = now.getTime() + b.noticeHours * 3_600_000;
  const today = zoneParts(now.getTime(), b.tz);
  const [sh, sm] = b.start.split(':').map(Number);
  const [eh, em] = b.end.split(':').map(Number);
  for (let i = 0; i <= b.horizonDays && out.length < max; i++) {
    const date = new Date(Date.UTC(today.y, today.m - 1, today.d + i));
    if (!b.days.includes(date.getUTCDay())) continue;
    for (let t = sh * 60 + sm; t + b.minutes <= eh * 60 + em && out.length < max; t += b.minutes) {
      const at = zonedToUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), Math.floor(t / 60), t % 60, b.tz);
      if (at < earliest || clash(at, b.minutes, appts, b.perSlot ?? 1, ignore)) continue;
      out.push(new Date(at).toISOString());
    }
  }
  return out;
}

// ---------- state ----------

const DEFAULT_STATE = (): ApptState => ({ funnel: null, home: false, spend: {}, quals: [], appts: [], signals: [], nurture: [], optedOut: [], terms: {}, payments: [], clients: {} });

export function computeAppt(events: Pick<AuditEvent, 'action' | 'at' | 'actor' | 'detail'>[]): ApptState {
  const s = DEFAULT_STATE();
  const byId = new Map<string, Appointment>();
  for (const e of events) {
    const d = e.detail;
    switch (e.action) {
      case 'appt.funnel': {
        const f = d.funnel as Funnel;
        if (f && typeof f.id === 'string') s.funnel = { ...withDefaults(f), since: s.funnel && s.funnel.id === f.id ? s.funnel.since : e.at };
        break;
      }
      case 'appt.home': s.home = d.on !== false; break;
      case 'appt.spend': {
        const month = String(d.month ?? '');
        const amount = Number(d.amount);
        if (/^\d{4}-\d{2}$/.test(month) && Number.isFinite(amount) && amount >= 0) s.spend[month] = amount;
        break;
      }
      case 'appt.qualified': s.quals.push({
        id: String(d.id ?? ''), contactId: String(d.contactId ?? ''), at: e.at, score: d.score == null ? null : Number(d.score), qualified: d.qualified === true,
        knockedOut: String(d.knockedOut ?? ''), answers: Array.isArray(d.answers) ? (d.answers as Qualification['answers']) : [], keyHash: String(d.keyHash ?? ''), by: e.actor,
        fbc: String(d.fbc ?? ''), ip: String(d.ip ?? ''), ua: String(d.ua ?? ''), source: String(d.source ?? ''), campaign: String(d.campaign ?? ''), sourceUrl: String(d.sourceUrl ?? ''), metaLeadId: String(d.metaLeadId ?? ''),
      }); break;
      case 'appt.booked': {
        const a: Appointment = {
          id: String(d.id ?? ''), contactId: String(d.contactId ?? ''), at: String(d.at ?? ''), minutes: Number(d.minutes) || 30, bookedAt: e.at,
          via: d.via === 'owner' ? 'owner' : 'funnel', keyHash: String(d.keyHash ?? ''), status: 'booked', cancelledAt: null, confirmedAt: null, reminders: [], outcome: null, outcomeAt: null,
        };
        byId.set(a.id, a);
        s.appts.push(a);
        break;
      }
      case 'appt.confirmed': { const a = byId.get(String(d.apptId)); if (a) a.confirmedAt = e.at; break; }
      case 'appt.cancelled': { const a = byId.get(String(d.apptId)); if (a) { a.status = 'cancelled'; a.cancelledAt = e.at; } break; }
      case 'appt.outcome': {
        const a = byId.get(String(d.apptId));
        if (a) { a.outcome = d.showed === true ? 'showed' : d.showed === false ? 'no-show' : null; a.outcomeAt = a.outcome ? e.at : null; }
        break;
      }
      case 'appt.reminder': {
        const a = byId.get(String(d.apptId));
        if (a) a.reminders.push({ kind: String(d.kind) as ReminderKind, at: e.at, sent: d.sent === true, detail: String(d.detail ?? '') });
        break;
      }
      case 'appt.nurture': s.nurture.push({ contactId: String(d.contactId ?? ''), track: String(d.track) as Track, step: Number(d.step) || 0, at: e.at, sent: d.sent === true }); break;
      case 'appt.optout': { const id = String(d.contactId ?? ''); if (id && !s.optedOut.includes(id)) s.optedOut.push(id); break; }
      case 'appt.terms': {
        const id = String(d.contactId ?? '');
        if (id) s.terms[id] = { contactId: id, kind: d.kind === 'plan' ? 'plan' : 'pif', total: Number(d.total) || 0, installments: Math.max(1, Number(d.installments) || 1), at: e.at };
        break;
      }
      case 'appt.paid': s.payments.push({ contactId: String(d.contactId ?? ''), amount: Number(d.amount) || 0, at: String(d.paidAt ?? e.at), note: String(d.note ?? '') }); break;
      case 'appt.client': {
        const id = String(d.contactId ?? '');
        const prev = s.clients[id];
        if (id) s.clients[id] = { contactId: id, model: (['coaching', 'dwy', 'dfy'].includes(String(d.model)) ? d.model : 'dfy') as DeliveryModel, manager: String(d.manager ?? ''), monthly: Number(d.monthly) || 0, since: prev?.since ?? e.at, churnedAt: prev?.churnedAt ?? null, churnReason: prev?.churnReason ?? '' };
        break;
      }
      case 'appt.churn': {
        const c = s.clients[String(d.contactId ?? '')];
        if (c) { c.churnedAt = d.back === true ? null : e.at; c.churnReason = d.back === true ? '' : String(d.reason ?? ''); }
        break;
      }
      case 'appt.signal': s.signals.push({ contactId: String(d.contactId ?? ''), event: String(d.event) as SignalEvent, at: e.at, status: d.status === 'sent' ? 'sent' : d.status === 'skipped' ? 'skipped' : 'failed', detail: String(d.detail ?? '') }); break;
    }
  }
  return s;
}

export async function loadAppt(store: Store, orgId: string): Promise<ApptState> {
  return computeAppt(await store.listAuditByActions(orgId, APPT_EVENTS));
}

const record = (store: Store, orgId: string, by: string, action: string, detail: Record<string, unknown>) =>
  store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action, taskId: null, detail });

/** A random key for a link that only its holder should use; we keep only its SHA-256. */
export function newKey(): string {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(18));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
export async function sha256Hex(s: string): Promise<string> {
  const h = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, '0')).join('');
}
/** Whether a key matches the SHA-256 kept for it. */
export const keyMatches = async (key: string, hash: string) => /^[0-9a-f]{36}$/.test(key) && hash.length === 64 && (await sha256Hex(key)) === hash;

// ---------- the funnel: set up, change, find ----------

export const funnelUrl = (f: Pick<Funnel, 'origin' | 'id'>) => `${f.origin}/q/${f.id}`;

/** Makes the business's funnel the first time its CRM tab opens it. */
export async function ensureFunnel(store: Store, orgId: string, origin: string, by: string, currency: 'USD' | 'INR' = 'USD', state?: ApptState): Promise<Funnel> {
  const s = state ?? (await loadAppt(store, orgId));
  if (s.funnel) return s.funnel;
  const f = { ...defaultFunnel(newFormId(orgId), cleanOrigin(origin), nowIso(), currency), replyTo: EMAIL.test(by) ? by.toLowerCase() : '' };
  await record(store, orgId, by, 'appt.funnel', { funnel: f, summary: 'Qualification funnel made: only qualified leads can book a call' });
  return f;
}

/** Saves the owner's edit, or turns the funnel off or on, or gives it a new link (the old one stops working). */
export async function saveFunnel(store: Store, orgId: string, input: Record<string, unknown>, origin: string, by: string): Promise<Funnel> {
  const { funnel } = await loadAppt(store, orgId);
  if (!funnel) throw new Error('The funnel is not set up yet');
  let f = cleanFunnel(input, funnel);
  let summary = 'Qualification funnel updated';
  if (input.change === 'off') { f = { ...f, on: false }; summary = 'Qualification funnel turned off'; }
  else if (input.change === 'on') { f = { ...f, on: true }; summary = 'Qualification funnel turned on'; }
  else if (input.change === 'new') { f = { ...f, id: newFormId(orgId), origin: cleanOrigin(origin), on: true }; summary = 'Qualification funnel given a new link; the old link stopped working'; }
  if (input.reminders !== undefined && f.reminders !== funnel.reminders) summary = f.reminders ? 'Appointment confirmations and reminders switched on' : 'Appointment confirmations and reminders switched off';
  // Follow-up only reaches leads who arrive after it is switched on, so turning it on never mails a backlog.
  if (f.followUp.on && !f.followUp.since) { f = { ...f, followUp: { ...f.followUp, since: nowIso() } }; summary = `Follow-up emails switched on for ${f.followUp.days} days`; }
  else if (!f.followUp.on && funnel.followUp?.on) summary = 'Follow-up emails switched off';
  await record(store, orgId, by, 'appt.funnel', { funnel: f, summary });
  return f;
}

/** The funnel behind a public id, when it is that business's current funnel and it is on. */
export async function findOpenFunnel(store: Store, funnelId: string): Promise<{ orgId: string; state: ApptState; funnel: Funnel } | null> {
  if (!FORM_ID_RE.test(funnelId)) return null;
  const orgId = orgFromFormId(funnelId);
  if (!orgId) return null;
  const state = await loadAppt(store, orgId);
  return state.funnel && state.funnel.id === funnelId && state.funnel.on ? { orgId, state, funnel: state.funnel } : null;
}

export async function setHome(store: Store, orgId: string, on: boolean, by: string): Promise<void> {
  await record(store, orgId, by, 'appt.home', { on, summary: on ? 'This funnel now answers "Book a call" on sixxab.ai and uses SIXXAB\'s Meta pixel' : 'This funnel no longer answers "Book a call" on sixxab.ai' });
}

export async function saveSpend(store: Store, orgId: string, month: string, amount: unknown, by: string): Promise<void> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Pick the month, like 2026-12');
  const n = Number(String(amount ?? '').replace(/[,$₹\s]/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > 100_000_000) throw new Error('Ad spend must be zero or more');
  await record(store, orgId, by, 'appt.spend', { month, amount: Math.round(n * 100) / 100, summary: `Ad spend for ${month} set to ${Math.round(n)}` });
}

// ---------- prospects: qualify, book, confirm, move ----------

export class FunnelLimitError extends Error {}

export function capped(state: ApptState, t: number): boolean {
  const recent = state.quals.filter((q) => q.by === FUNNEL_ACTOR);
  return recent.filter((q) => t - Date.parse(q.at) < 3_600_000).length >= FUNNEL_LIMITS.perHour || recent.filter((q) => t - Date.parse(q.at) < 86_400_000).length >= FUNNEL_LIMITS.perDay;
}

/** The facts kept with a qualification for Meta matching and attribution. */
export interface Attribution { fbc: string; ip: string; ua: string; source: string; campaign: string; sourceUrl: string; metaLeadId?: string }

const META_SOURCES = ['facebook', 'instagram', 'meta', 'fb', 'ig', 'messenger', 'audience_network'];
export const fromMeta = (a: Pick<Attribution, 'fbc' | 'source'>) => Boolean(a.fbc) || META_SOURCES.includes(a.source.toLowerCase());

/** Builds Meta's click id (fbc) from the fbclid the ad added to the link, at the time the page was opened. */
export function fbcFrom(fbclid: string, openedAt: number): string {
  const id = String(fbclid ?? '').trim();
  return /^[\w-]{10,500}$/.test(id) && Number.isFinite(openedAt) && openedAt > 0 ? `fb.1.${Math.floor(openedAt)}.${id}` : '';
}

/** Records the scored answers for a contact the caller has saved, and moves a qualified one to Qualified in the CRM. */
export async function recordQualification(store: Store, orgId: string, contactId: string, contactName: string, scored: Scored, attr: Attribution, by: string): Promise<{ id: string; key: string }> {
  const id = newId();
  const key = newKey();
  await record(store, orgId, by, 'appt.qualified', {
    id, contactId, score: scored.score, qualified: scored.qualified, knockedOut: scored.knockedOut, answers: scored.answers.slice(0, 6), keyHash: await sha256Hex(key),
    fbc: attr.fbc.slice(0, 600), ip: attr.ip.slice(0, 64), ua: attr.ua.slice(0, 400), source: attr.source.slice(0, 40), campaign: attr.campaign.slice(0, 120), sourceUrl: attr.sourceUrl.slice(0, 300),
    ...(attr.metaLeadId && /^\d{15,17}$/.test(attr.metaLeadId) ? { metaLeadId: attr.metaLeadId } : {}),
    summary: `${contactName}: ${scored.qualified ? 'qualified' : 'filtered out'} by the funnel (score ${scored.score}/100)`,
  });
  const lines = scored.answers.map((a) => `${a.question} ${a.answer} (${a.points})`).join('; ');
  await record(store, orgId, by, 'crm.note', { contactId, kind: 'research', note: `Qualification funnel: score ${scored.score}/100, ${scored.qualified ? 'qualified to book a call' : `filtered out${scored.knockedOut ? ` (answer to "${scored.knockedOut}")` : ''}`}. ${lines}`.slice(0, 2000), summary: `Note on ${contactName}` });
  if (scored.qualified) await record(store, orgId, by, 'crm.stage', { contactId, stage: 'qualified', summary: `${contactName}: qualified` });
  return { id, key };
}

/** The owner marks a contact qualified by hand (for example a lead from a Meta instant form who passed a call). */
export async function qualifyByOwner(store: Store, orgId: string, contact: Contact, metaLeadId: string, by: string): Promise<void> {
  const id = String(metaLeadId ?? '').replace(/\D/g, '');
  if (id && !/^\d{15,17}$/.test(id)) throw new Error('A Meta lead id is 15 to 17 digits');
  await record(store, orgId, by, 'appt.qualified', {
    id: newId(), contactId: contact.id, score: null, qualified: true, knockedOut: '', answers: [], keyHash: '', fbc: '', ip: '', ua: '', source: id ? 'facebook' : '', campaign: '', sourceUrl: '',
    ...(id ? { metaLeadId: id } : {}), summary: `${contact.name}: marked qualified by the owner`,
  });
  if (contact.stage === 'lead' || contact.stage === 'contacted') await record(store, orgId, by, 'crm.stage', { contactId: contact.id, stage: 'qualified', summary: `${contact.name}: qualified` });
}

export const latestQual = (s: ApptState, contactId: string) => [...s.quals].reverse().find((q) => q.contactId === contactId) ?? null;
export const isQualified = (s: ApptState, contactId: string) => s.quals.some((q) => q.contactId === contactId && q.qualified);
export const apptsFor = (s: ApptState, contactId: string) => s.appts.filter((a) => a.contactId === contactId);
export const currentAppt = (s: ApptState, contactId: string) => [...apptsFor(s, contactId)].reverse().find((a) => a.status === 'booked') ?? null;

export class BookingError extends Error {}

/** A qualified prospect books one of the open times. The key came with their qualification page. */
export async function bookFromFunnel(store: Store, orgId: string, state: ApptState, qualId: string, key: string, slot: string, now: Date, secret?: string): Promise<{ appt: Appointment; key: string }> {
  const f = state.funnel;
  if (!f || f.booking.mode !== 'slots') throw new BookingError('Booking is not open on this page');
  const q = state.quals.find((x) => x.id === qualId);
  if (!q || !q.qualified || !(await qualKeyOk(q, key, secret))) throw new BookingError('This booking link is not valid any more');
  const existing = currentAppt(state, q.contactId);
  if (existing && Date.parse(existing.at) > now.getTime()) throw new BookingError(`You already have a call booked for ${whenText(existing.at, f.booking.tz)}`);
  if (!openSlots(f.booking, state.appts, now, 500).includes(slot)) throw new BookingError('That time was just taken. Please pick another.');
  return book(store, orgId, q.contactId, slot, f.booking.minutes, 'funnel', FUNNEL_ACTOR, f.booking.tz);
}

async function book(store: Store, orgId: string, contactId: string, at: string, minutes: number, via: Appointment['via'], by: string, tz: string): Promise<{ appt: Appointment; key: string }> {
  const key = newKey();
  const appt: Appointment = {
    id: newId(), contactId, at, minutes, bookedAt: nowIso(), via, keyHash: await sha256Hex(key),
    status: 'booked', cancelledAt: null, confirmedAt: null, reminders: [], outcome: null, outcomeAt: null,
  };
  await record(store, orgId, by, 'appt.booked', { id: appt.id, contactId, at, minutes, via, keyHash: appt.keyHash, summary: `Call booked for ${whenText(at, tz)}` });
  await record(store, orgId, by, 'crm.note', { contactId, kind: 'meeting', note: `Call booked for ${whenText(at, tz)} (${minutes} minutes)${via === 'owner' ? ', logged by the owner' : ', booked on the funnel page'}.`, summary: 'Call booked' });
  return { appt, key };
}

/**
 * The key in a manage link (in the confirmation and every reminder): an HMAC of the appointment id with a server secret,
 * so the daily reminders can carry the link without the key being stored anywhere.
 */
export async function linkKey(secret: string, apptId: string): Promise<string> {
  return hmacKey(secret, `appt-link:${apptId}`);
}

/** A link key derived from a server secret and what the link is for, so emails can carry links whose keys are never stored. */
export async function hmacKey(secret: string, purpose: string): Promise<string> {
  if (!secret) throw new Error('No secret for email links');
  const enc = new TextEncoder();
  const k = await globalThis.crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await globalThis.crypto.subtle.sign('HMAC', k, enc.encode(purpose));
  return Array.from(new Uint8Array(sig), (x) => x.toString(16).padStart(2, '0')).join('').slice(0, 36);
}
/** The key in a follow-up email's "pick a time" link for one qualification. */
export const bookKey = (secret: string, qualId: string) => hmacKey(secret, `book:${qualId}`);
/** The key in a follow-up email's opt-out link; it names the workspace so it keeps working if the funnel's link changes. */
export const optOutKey = (secret: string, orgId: string, contactId: string) => hmacKey(secret, `optout:${orgId}:${contactId}`);

/** Whether a booking key is the one from the qualification page or the one in a follow-up email. */
export async function qualKeyOk(q: Pick<Qualification, 'id' | 'keyHash'>, key: string, secret?: string): Promise<boolean> {
  if (!/^[0-9a-f]{36}$/.test(key)) return false;
  if (q.keyHash && (await keyMatches(key, q.keyHash))) return true;
  return Boolean(secret) && (await bookKey(secret as string, q.id)) === key;
}

/** The appointment behind a manage link when its key matches; a call that was moved leads to the time it moved to. */
export async function apptForLink(state: ApptState, secret: string, apptId: string, key: string): Promise<Appointment | null> {
  const a = state.appts.find((x) => x.id === apptId);
  if (!a || !/^[0-9a-f]{36}$/.test(key) || (await linkKey(secret, apptId)) !== key) return null;
  if (a.status === 'cancelled') {
    const later = state.appts.filter((x) => x.contactId === a.contactId && x.status === 'booked' && x.bookedAt >= (a.cancelledAt ?? a.bookedAt));
    return later[later.length - 1] ?? a;
  }
  return a;
}

export async function confirmAppt(store: Store, orgId: string, a: Appointment, by = FUNNEL_ACTOR): Promise<void> {
  if (a.confirmedAt || a.status !== 'booked') return;
  await record(store, orgId, by, 'appt.confirmed', { apptId: a.id, contactId: a.contactId, summary: 'Call confirmed by the prospect' });
}

/** The prospect (with their manage link) or the owner moves a call to another open time. The old manage link leads to the new time. */
export async function moveAppt(store: Store, orgId: string, state: ApptState, a: Appointment, slot: string, now: Date, by: string): Promise<Appointment> {
  const f = state.funnel;
  if (!f) throw new BookingError('Booking is not open');
  if (a.status !== 'booked' || a.outcome) throw new BookingError('This call can no longer be moved');
  if (!openSlots(f.booking, state.appts, now, 500, a.id).includes(slot)) throw new BookingError('That time was just taken. Please pick another.');
  await record(store, orgId, by, 'appt.cancelled', { apptId: a.id, contactId: a.contactId, reason: 'moved', summary: 'Call moved to another time' });
  return (await book(store, orgId, a.contactId, slot, a.minutes, a.via, by, f.booking.tz)).appt;
}

/** A prospect who missed their call picks a new time from the link in their emails. */
export async function rebookAppt(store: Store, orgId: string, state: ApptState, missed: Appointment, slot: string, now: Date): Promise<Appointment> {
  const f = state.funnel;
  if (!f || f.booking.mode !== 'slots') throw new BookingError('Booking is not open on this page');
  if (!isQualified(state, missed.contactId)) throw new BookingError('This booking link is not valid any more');
  const existing = currentAppt(state, missed.contactId);
  if (existing && !existing.outcome && Date.parse(existing.at) > now.getTime()) throw new BookingError(`You already have a call booked for ${whenText(existing.at, f.booking.tz)}`);
  if (!openSlots(f.booking, state.appts, now, 500).includes(slot)) throw new BookingError('That time was just taken. Please pick another.');
  return (await book(store, orgId, missed.contactId, slot, f.booking.minutes, 'funnel', FUNNEL_ACTOR, f.booking.tz)).appt;
}

export async function cancelAppt(store: Store, orgId: string, a: Appointment, reason: string, by: string): Promise<void> {
  if (a.status !== 'booked') return;
  await record(store, orgId, by, 'appt.cancelled', { apptId: a.id, contactId: a.contactId, reason: text(reason, 200), summary: 'Call cancelled' });
}

/** The owner logs a call booked outside the funnel (for example on their own booking page), at a local time in their zone. */
export async function logBooking(store: Store, orgId: string, state: ApptState, contactId: string, local: string, minutes: unknown, by: string): Promise<Appointment> {
  const tz = state.funnel?.booking.tz ?? DEFAULT_BOOKING.tz;
  const at = parseLocal(local, tz);
  if (at === null) throw new Error('Pick the date and time of the call');
  const m = minutes === undefined || minutes === '' ? (state.funnel?.booking.minutes ?? 30) : Number(minutes);
  if (!MINUTES.includes(m)) throw new Error(`A call lasts one of: ${MINUTES.join(', ')} minutes`);
  const prev = currentAppt(state, contactId);
  if (prev && !prev.outcome) await cancelAppt(store, orgId, prev, 'replaced by a new booking', by);
  return (await book(store, orgId, contactId, new Date(at).toISOString(), m, 'owner', by, tz)).appt;
}

export async function setOutcome(store: Store, orgId: string, a: Appointment, showed: boolean, by: string, now = Date.now()): Promise<void> {
  if (a.status !== 'booked') throw new Error('That call was cancelled');
  if (Date.parse(a.at) > now) throw new Error('You can mark who showed up once the call time has come');
  await record(store, orgId, by, 'appt.outcome', { apptId: a.id, contactId: a.contactId, showed, summary: showed ? 'Showed up for the call' : 'Did not show up for the call' });
  await record(store, orgId, by, showed ? 'crm.touch' : 'crm.note', { contactId: a.contactId, kind: showed ? 'meeting' : 'note', note: showed ? 'Showed up for the booked call' : 'Did not show up for the booked call', summary: showed ? 'Touched base' : 'Note' });
}

// ---------- reminders ----------

export interface DueReminder { appt: Appointment; kind: ReminderKind }

/**
 * Which emails are due now. The confirmation goes when the call is booked; the day-before reminder when the call is
 * 18 to 42 hours away; the final one when it is under 18 hours away (unless it was booked in the last 3 hours, when the
 * confirmation already covers it). The daily run sends both reminders (Vercel Hobby allows one cron a day); a more
 * frequent run would send them closer to the call with no change here. Each kind goes once per call; a failed send is
 * not retried, so a missing mail key never floods anyone later.
 */
export function dueReminders(state: ApptState, now: Date): DueReminder[] {
  if (!state.funnel?.reminders) return [];
  const t = now.getTime();
  const out: DueReminder[] = [];
  for (const a of state.appts) {
    if (!active(a)) continue;
    const start = Date.parse(a.at);
    if (start <= t) continue;
    const had = (k: ReminderKind) => a.reminders.some((r) => r.kind === k);
    const left = start - t;
    if (!had('confirm') && t - Date.parse(a.bookedAt) < 2 * 86_400_000) out.push({ appt: a, kind: 'confirm' });
    else if (left > 18 * 3_600_000 && left <= 42 * 3_600_000 && !had('day-before')) out.push({ appt: a, kind: 'day-before' });
    else if (left <= 18 * 3_600_000 && !had('final') && t - Date.parse(a.bookedAt) >= 3 * 3_600_000) out.push({ appt: a, kind: 'final' });
  }
  return out;
}

export async function recordReminder(store: Store, orgId: string, a: Appointment, kind: ReminderKind, sent: boolean, detail: string, by = REMINDER_ACTOR): Promise<void> {
  await record(store, orgId, by, 'appt.reminder', { apptId: a.id, contactId: a.contactId, kind, sent, detail: text(detail, 200), summary: `${REMINDER_LABEL[kind]} ${sent ? 'sent' : 'not sent'}` });
}

export const REMINDER_LABEL: Record<ReminderKind, string> = { confirm: 'Booking confirmation', 'day-before': 'Day-before reminder', final: 'Final reminder', rebook: 'Rebooking email' };

/** A calendar file for the booking, so the call lands in the prospect's own calendar. */
export function icsFor(a: Appointment, title: string, description: string, origin: string): string {
  const fmt = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const start = Date.parse(a.at);
  const host = (() => { try { return new URL(origin).host; } catch { return 'sixxab.ai'; } })();
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SIXXAB AI//Appointments//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${a.id}@${host}`, `DTSTAMP:${fmt(Date.now())}`, `DTSTART:${fmt(start)}`, `DTEND:${fmt(start + a.minutes * 60_000)}`,
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(description)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

export function googleCalendarLink(a: Appointment, title: string, details: string): string {
  const fmt = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const start = Date.parse(a.at);
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${fmt(start)}/${fmt(start + a.minutes * 60_000)}`, details }).toString()}`;
}

export interface ReminderMail { to: string[]; subject: string; text: string; replyTo?: string; attachments?: { filename: string; content: string }[] }

/** Base64 of UTF-8 text (btoa alone fails on names with accents). */
const base64 = (s: string) => { let bin = ''; for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b); return btoa(bin); };

const line = (v: unknown, max = 120) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** The email for one reminder kind, or null when the contact has no usable email. Plain text, in the business's name. */
/** What a booked prospect should see before the call, as lines for an email ('' when the owner set nothing). */
export function preCallText(p: PreCall | undefined): string {
  if (!p) return '';
  const out: string[] = [];
  if (p.videoUrl && videoFor(p.videoUrl)) out.push(`Before the call, please watch this short video: ${p.videoUrl}`);
  if (p.pricing.trim()) out.push(`What it costs:\n${p.pricing.replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim()}`);
  return out.join('\n\n');
}

export function reminderMail(kind: ReminderKind, a: Appointment, c: Pick<Contact, 'name' | 'email'>, o: { business: string; replyTo?: string; tz: string; where: string; manageUrl: string; bookUrl?: string; origin: string; preCall?: PreCall }): ReminderMail | null {
  if (!c.email || !EMAIL.test(c.email)) return null;
  const business = line(o.business, 80) || 'our team';
  const first = line(c.name, 60).split(' ')[0] || 'there';
  const when = whenText(a.at, o.tz);
  const title = `Call with ${business}`;
  const where = line(o.where, 200);
  const sign = `\n\n${business}`;
  const manage = `Confirm you're coming, or pick another time: ${o.manageUrl}`;
  if (kind === 'rebook') {
    return { to: [c.email], subject: `Want to pick a new time with ${business}?`, text: `Hi ${first},\n\nWe missed you on our call ${when}. No problem: if you'd still like to talk, pick a new time here:\n${o.bookUrl ?? o.manageUrl}\n\nIf now isn't a good moment, just reply and let us know.${sign}`, ...(o.replyTo ? { replyTo: o.replyTo } : {}) };
  }
  const cal = googleCalendarLink(a, title, where);
  const subject = kind === 'confirm' ? `You're booked: call with ${business}, ${when}` : kind === 'day-before' ? `Reminder: your call with ${business} is ${when}` : `See you soon: your call with ${business}, ${when}`;
  const opening = kind === 'confirm' ? `Thanks for booking a call with ${business}. You're all set.` : kind === 'day-before' ? `A quick reminder about your call with ${business}.` : `Your call with ${business} is coming up soon.`;
  const before = kind === 'final' ? '' : preCallText(o.preCall);
  const body = `Hi ${first},\n\n${opening}\n\nWhen: ${when} (${a.minutes} minutes)\nHow: ${where}\n\n${manage}\n\n${before ? `${before}\n\n` : ''}Add it to Google Calendar: ${cal}\n\nIf you need anything before then, just reply to this email.${sign}`;
  const attachments = kind === 'confirm' ? [{ filename: 'call.ics', content: base64(icsFor(a, title, `${where}\n${o.manageUrl}`, o.origin)) }] : undefined;
  return { to: [c.email], subject, text: body, ...(o.replyTo ? { replyTo: o.replyTo } : {}), ...(attachments ? { attachments } : {}) };
}

export const manageUrl = (f: Pick<Funnel, 'origin' | 'id'>, a: Appointment, key: string) => `${funnelUrl(f)}?a=${a.id}&k=${key}`;

// ---------- follow-up emails (21 or 30 days) ----------

/** The days after a track starts when its emails go. One email per run; a missed day sends the latest one due, not a backlog. */
export const NURTURE_DAYS: Record<number, number[]> = { 21: [1, 3, 6, 10, 14, 21], 30: [1, 3, 6, 10, 14, 21, 30] };
export const NURTURE_ACTOR = 'Follow-up emails';
export const TRACK_LABEL: Record<Track, string> = {
  book: 'Qualified, not booked yet', rebook: 'Missed their call', decide: 'Had the call, deciding', invite: 'Enquired, not through the funnel yet',
};
const DAY = 86_400_000;

export interface DueNurture { contact: Contact; track: Track; step: number; start: string; qualId: string; apptId: string }

/**
 * Which follow-up emails are due now. Only people who contacted the business themselves get them (the funnel, a lead form,
 * a call, a message: the inbound sources), never prospects found by outbound search, and only those whose track began
 * after follow-up was switched on. A person is on one track at a time, the furthest they reached:
 * book (qualified by the funnel, never booked), rebook (missed their latest call), decide (had the call, deal still open),
 * invite (enquired another way and never took the funnel). Booking, winning, losing or opting out ends it.
 */
export function dueNurture(state: ApptState, crm: Pick<CrmState, 'contacts'>, now: Date): DueNurture[] {
  const f = state.funnel;
  if (!f?.followUp?.on || !f.followUp.since || !f.on) return [];
  const t = now.getTime();
  const since = Date.parse(f.followUp.since);
  const steps = NURTURE_DAYS[f.followUp.days] ?? NURTURE_DAYS[21];
  const out: DueNurture[] = [];
  for (const c of crm.contacts) {
    if (!c.email || !EMAIL.test(c.email) || c.stage === 'won' || c.stage === 'lost' || state.optedOut.includes(c.id)) continue;
    if (!(INBOUND_SOURCES as readonly string[]).includes(c.source) && !state.quals.some((q) => q.contactId === c.id && q.by === FUNNEL_ACTOR)) continue;
    const list = apptsFor(state, c.id);
    const live = list.find((a) => a.status === 'booked' && !a.outcome);
    if (live) continue;
    const held = [...list].reverse().find((a) => a.status === 'booked' && a.outcome);
    const qual = state.quals.find((q) => q.contactId === c.id && q.qualified);
    let track: Track | null = null, start = '', apptId = '';
    if (held?.outcome === 'showed') { track = 'decide'; start = held.outcomeAt ?? held.at; apptId = held.id; }
    else if (held?.outcome === 'no-show') { track = 'rebook'; start = held.at; apptId = held.id; }
    else if (!list.length && qual && qual.by === FUNNEL_ACTOR) { track = 'book'; start = qual.at; }
    else if (!list.length && !state.quals.some((q) => q.contactId === c.id)) { track = 'invite'; start = c.createdAt; }
    if (!track || !start || Date.parse(start) < since) continue;
    if (track === 'book' && f.booking.mode !== 'slots') continue;
    const elapsed = t - Date.parse(start);
    if (elapsed > (f.followUp.days + 1) * DAY) continue;
    if (held && held.reminders.some((r) => r.kind === 'rebook' && t - Date.parse(r.at) < 20 * 3_600_000)) continue;
    const sent = state.nurture.filter((n) => n.contactId === c.id && n.track === track);
    if (sent.some((n) => t - Date.parse(n.at) < 20 * 3_600_000)) continue;
    const last = sent.reduce((m, n) => Math.max(m, n.step), -1);
    let step = -1;
    steps.forEach((d, i) => { if (elapsed >= d * DAY) step = i; });
    if (step <= last) continue;
    out.push({ contact: c, track, step, start, qualId: qual?.id ?? '', apptId });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export async function recordNurture(store: Store, orgId: string, d: Pick<DueNurture, 'contact' | 'track' | 'step'>, sent: boolean, detail: string): Promise<void> {
  await record(store, orgId, NURTURE_ACTOR, 'appt.nurture', { contactId: d.contact.id, track: d.track, step: d.step, sent, detail: text(detail, 200), summary: `${d.contact.name}: follow-up email ${d.step + 1} (${TRACK_LABEL[d.track].toLowerCase()}) ${sent ? 'sent' : 'not sent'}` });
}

/** The person asked for no more follow-up emails, from the link in one. Appointment confirmations and reminders still go. */
export async function optOut(store: Store, orgId: string, contactId: string, name: string, by = NURTURE_ACTOR): Promise<void> {
  await record(store, orgId, by, 'appt.optout', { contactId, summary: `${name || 'A contact'} asked for no more follow-up emails` });
}

export interface NurtureMail extends ReminderMail { headers: Record<string, string> }

/**
 * One follow-up email, in the business's name. Plain text, short, one link at most besides the opt-out line, and the
 * business's postal address at the foot (marketing email needs both). Returns null without an email address.
 */
export function nurtureMail(d: Pick<DueNurture, 'track' | 'step'>, c: Pick<Contact, 'name' | 'email'>, o: { business: string; replyTo?: string; address: string; link: string; optOutUrl: string; preCall?: PreCall; minutes: number }): NurtureMail | null {
  if (!c.email || !EMAIL.test(c.email)) return null;
  const business = line(o.business, 80) || 'our team';
  const first = line(c.name, 60).split(' ')[0] || 'there';
  const pick = <T,>(list: T[]) => list[Math.min(d.step, list.length - 1)];
  const link = o.link;
  const before = preCallText(o.preCall);
  const lines: Record<Track, { subject: string; body: string }[]> = {
    book: [
      { subject: `Your call with ${business} is one click away`, body: `You qualified for a call with ${business} but haven't picked a time yet. It takes a minute:\n${link}` },
      { subject: 'A quick question', body: `Is there anything stopping you from booking your ${o.minutes}-minute call? If the times don't suit you, reply with a few that do.\n\nOr pick one here:\n${link}` },
      ...(before ? [{ subject: `Before you book with ${business}`, body: `${before}\n\nWhen you're ready, pick a time:\n${link}` }] : []),
      { subject: 'Still interested?', body: `We're keeping a spot open for you. If now isn't the right time, just reply "later" and we'll stop for now.\n\nPick a time:\n${link}` },
      { subject: 'Last note from us about your call', body: `This is the last reminder about your call. If you'd still like to talk, the link below stays open:\n${link}` },
    ],
    rebook: [
      { subject: `Want to pick a new time with ${business}?`, body: `We missed you on our call. No problem: pick a new time here:\n${link}` },
      { subject: 'Another time?', body: `Life gets busy. If you'd still like the call, choose a time that works better:\n${link}` },
      { subject: 'Shall we try again?', body: `We'd still be glad to talk. Reply with a time that suits you, or pick one here:\n${link}` },
      { subject: 'Closing the loop', body: `This is our last note about rebooking. The link stays open if you change your mind:\n${link}` },
    ],
    decide: [
      { subject: `Thanks for the call with ${business}`, body: `Thanks for taking the time to talk. If any questions came up afterwards, just reply and we'll answer them.${before ? `\n\n${before}` : ''}` },
      { subject: 'Any questions?', body: 'People often think of a question or two after the call. Reply with yours and we\'ll get back to you quickly.' },
      { subject: 'Where things stand', body: `Have you had a chance to decide? Reply "yes", "not yet" or "no", and we'll take it from there.` },
      { subject: 'Last check-in', body: `This is our last check-in for now. If the timing is better later, reply any time and ${business} will pick it up.` },
    ],
    invite: [
      { subject: `Thanks for getting in touch with ${business}`, body: `Thanks for reaching out. The quickest next step is a short set of questions; if we're a fit, you can book a call straight away:\n${link}` },
      { subject: 'See if a call makes sense', body: `It takes about two minutes to see whether a call with ${business} is the right next step:\n${link}` },
      { subject: 'Still looking?', body: `If you're still looking for help, start here:\n${link}\n\nOr just reply with your question.` },
      { subject: 'Last note from us', body: `This is our last note for now. The link stays open if you want to pick it up later:\n${link}` },
    ],
  };
  const m = pick(lines[d.track]);
  const foot = `\n\n${business}\n\n--\nYou're getting this because you contacted ${business}. To stop these emails: ${o.optOutUrl}\n${line(o.address, 200)}`;
  return {
    to: [c.email], subject: m.subject, text: `Hi ${first},\n\n${m.body}${foot}`, ...(o.replyTo ? { replyTo: o.replyTo } : {}),
    headers: { 'List-Unsubscribe': `<${o.optOutUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

// ---------- money: payment terms and payments received ----------

export const PAY_ACTOR_NOTE = 'Recorded by the owner; SIXXAB never moves money.';

/** How a won deal pays: in full, or a plan of equal instalments. Recording it moves no money. */
export async function setTerms(store: Store, orgId: string, c: Pick<Contact, 'id' | 'name' | 'stage'>, input: Record<string, unknown>, by: string): Promise<Terms> {
  if (c.stage !== 'won') throw new Error('Record how a deal pays once it is won');
  const kind = input.kind === 'plan' ? 'plan' : 'pif';
  const total = Number(String(input.total ?? '').replace(/[,$₹\s]/g, ''));
  if (!Number.isFinite(total) || total <= 0 || total > 100_000_000) throw new Error('The deal total must be more than zero');
  const installments = kind === 'pif' ? 1 : Number(input.installments);
  if (kind === 'plan' && (!Number.isInteger(installments) || installments < 2 || installments > 24)) throw new Error('A payment plan has 2 to 24 payments');
  const t: Terms = { contactId: c.id, kind, total: Math.round(total * 100) / 100, installments, at: nowIso() };
  await record(store, orgId, by, 'appt.terms', { contactId: c.id, kind, total: t.total, installments, summary: `${c.name}: ${kind === 'pif' ? 'paid in full' : `payment plan of ${installments}`} for ${Math.round(t.total)}` });
  return t;
}

/** A payment the owner received (from their own payment app or bank). Recording it moves no money. */
export async function logPayment(store: Store, orgId: string, c: Pick<Contact, 'id' | 'name'>, input: Record<string, unknown>, by: string, now = Date.now()): Promise<void> {
  const amount = Number(String(input.amount ?? '').replace(/[,$₹\s]/g, ''));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) throw new Error('The amount must be more than zero');
  const day = String(input.paidOn ?? '').trim();
  let paidAt = new Date(now).toISOString();
  if (day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T12:00:00Z`))) throw new Error('Pick the day it was paid');
    if (Date.parse(`${day}T00:00:00Z`) > now) throw new Error('A payment can\'t be in the future');
    paidAt = `${day}T12:00:00.000Z`;
  }
  await record(store, orgId, by, 'appt.paid', { contactId: c.id, amount: Math.round(amount * 100) / 100, paidAt, note: text(input.note, 160), summary: `${c.name}: payment of ${Math.round(amount)} received` });
}

export interface Balance { terms: Terms | null; paid: number; outstanding: number; paymentsMade: number; nextAmount: number }

export function balanceFor(state: ApptState, contactId: string): Balance {
  const terms = state.terms[contactId] ?? null;
  const mine = state.payments.filter((p) => p.contactId === contactId);
  const paid = Math.round(mine.reduce((s, p) => s + p.amount, 0) * 100) / 100;
  const outstanding = terms ? Math.max(0, Math.round((terms.total - paid) * 100) / 100) : 0;
  const each = terms ? Math.round((terms.total / terms.installments) * 100) / 100 : 0;
  return { terms, paid, outstanding, paymentsMade: mine.length, nextAmount: outstanding > 0 ? Math.min(each, outstanding) : 0 };
}

// ---------- fulfillment: delivery model, account manager, churn ----------

export async function setClient(store: Store, orgId: string, c: Pick<Contact, 'id' | 'name' | 'stage'>, input: Record<string, unknown>, by: string): Promise<void> {
  if (c.stage !== 'won') throw new Error('Set up delivery once the deal is won');
  const model = ['coaching', 'dwy', 'dfy'].includes(String(input.model)) ? (input.model as DeliveryModel) : null;
  if (!model) throw new Error('Pick coaching, done with you, or done for you');
  const manager = text(input.manager, 80);
  if (model === 'dfy' && !manager) throw new Error('Done-for-you clients need an account manager');
  const monthly = Number(String(input.monthly ?? '0').replace(/[,$₹\s]/g, '') || 0);
  if (!Number.isFinite(monthly) || monthly < 0 || monthly > 10_000_000) throw new Error('The monthly fee must be zero or more');
  await record(store, orgId, by, 'appt.client', { contactId: c.id, model, manager, monthly: Math.round(monthly * 100) / 100, summary: `${c.name}: ${MODEL_LABEL[model]}${manager ? `, account manager ${manager}` : ''}` });
}

/** A client stopped (churned), or came back (back: true). */
export async function churnClient(store: Store, orgId: string, state: ApptState, c: Pick<Contact, 'id' | 'name'>, reason: unknown, back: boolean, by: string): Promise<void> {
  const cl = state.clients[c.id];
  if (!cl) throw new Error('Set up this client\'s delivery first');
  if (back ? !cl.churnedAt : cl.churnedAt) return;
  await record(store, orgId, by, 'appt.churn', { contactId: c.id, back, reason: back ? '' : text(reason, 200), summary: back ? `${c.name} is a client again` : `${c.name} stopped being a client` });
}

// ---------- the board ----------

export type ApptStage = 'new' | 'qualified' | 'booked' | 'showed' | 'won' | 'filtered' | 'no-show' | 'lost';
export const BOARD_STAGES: ApptStage[] = ['new', 'qualified', 'booked', 'showed', 'won'];
export const STAGE_LABEL: Record<ApptStage, string> = {
  new: 'New from Meta ads', qualified: 'Qualified', booked: 'Booked', showed: 'Showed up', won: 'Closed revenue', filtered: 'Filtered out', 'no-show': 'No-show', lost: 'Lost',
};

export interface BoardCard {
  contactId: string; name: string; company: string; email: string; phone: string; stage: ApptStage; crmStage: string;
  score: number | null; qualifiedAt: string | null; knockedOut: string; appt: Appointment | null; value: number; signals: SignalEvent[]; fromMeta: boolean;
}

/** One card per contact the funnel touched, or who came from a Meta ad, or who has a call booked; in the stage they reached. */
export function board(state: ApptState, crm: Pick<CrmState, 'contacts'>, metaLeadIds: Set<string> = new Set()): BoardCard[] {
  const ids = new Set<string>([...state.quals.map((q) => q.contactId), ...state.appts.map((a) => a.contactId), ...metaLeadIds]);
  const byId = new Map(crm.contacts.map((c) => [c.id, c]));
  const cards: BoardCard[] = [];
  for (const id of ids) {
    const c = byId.get(id);
    if (!c) continue;
    const q = latestQual(state, id);
    const qualified = isQualified(state, id);
    const list = apptsFor(state, id);
    const latest = [...list].reverse().find((a) => a.status === 'booked') ?? null;
    let stage: ApptStage;
    if (c.stage === 'won') stage = 'won';
    else if (c.stage === 'lost') stage = 'lost';
    else if (list.some((a) => a.outcome === 'showed')) stage = 'showed';
    else if (latest && !latest.outcome) stage = 'booked';
    else if (latest?.outcome === 'no-show') stage = 'no-show';
    else if (qualified) stage = 'qualified';
    else if (q) stage = 'filtered';
    else stage = 'new';
    cards.push({
      contactId: id, name: c.name, company: c.company, email: c.email, phone: c.phone, stage, crmStage: c.stage,
      score: q?.score ?? null, qualifiedAt: state.quals.find((x) => x.contactId === id && x.qualified)?.at ?? null, knockedOut: q?.knockedOut ?? '',
      appt: latest ?? list[list.length - 1] ?? null, value: c.value, signals: [...new Set(state.signals.filter((s) => s.contactId === id && s.status === 'sent').map((s) => s.event))],
      fromMeta: metaLeadIds.has(id) || state.quals.some((x) => x.contactId === id && fromMeta(x)),
    });
  }
  return cards.sort((a, b) => (b.appt?.at ?? b.qualifiedAt ?? '').localeCompare(a.appt?.at ?? a.qualifiedAt ?? ''));
}

// ---------- metrics ----------

export interface ApptMetrics {
  month: string; currency: string;
  spend: number; funnelLeads: number; qualified: number; filterRate: number | null;
  booked: number; costPerQualifiedAppt: number | null;
  showed: number; noShow: number; awaitingOutcome: number; showRate: number | null;
  won: number; closeRate: number | null; pipelineValue: number; closedRevenue: number; roi: number | null;
  /** Ad spend per day: the month's spend over its days (days so far for the current month). */
  adsPerDay: number | null;
  /** Follow-up emails sent, and people who opted out (all time). */
  followUps: number; optOuts: number;
  /** Money: deal totals agreed, payments received (both in the period) and what is still owed on payment plans (now). */
  contracted: number; collected: number; outstanding: number; paidInFull: number; onPlans: number;
  /** Fulfillment: clients now, their monthly fees, by delivery model, and churn in the period. */
  activeClients: number; monthlyFees: number; byModel: Record<DeliveryModel, number>; churned: number; churnRate: number | null;
}

const monthOf = (iso: string) => iso.slice(0, 7);
export const thisMonth = (now: Date) => now.toISOString().slice(0, 7);
export function prevMonth(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
}

/**
 * The four numbers on the offer, from the business's own CRM, for one calendar month (UTC) or 'all':
 * cost per qualified appointment = ad spend ÷ qualified prospects who booked a call;
 * show-up rate = showed ÷ (showed + no-shows) for calls held in the month (calls not yet marked are left out);
 * pipeline value = deal value of everyone who booked (the typical deal value when a deal has none yet), lost deals left out;
 * ROI = closed revenue (deals won in the month from the funnel) ÷ ad spend.
 */
export function computeMetrics(state: ApptState, crm: Pick<CrmState, 'contacts'>, month: string, now: Date): ApptMetrics {
  const inPeriod = (iso: string | null | undefined) => Boolean(iso) && (month === 'all' || monthOf(String(iso)) === month);
  const byId = new Map(crm.contacts.map((c) => [c.id, c]));
  const spend = month === 'all' ? Object.values(state.spend).reduce((s, x) => s + x, 0) : state.spend[month] ?? 0;
  const firstQual = new Map<string, Qualification>();
  for (const q of state.quals) if (!firstQual.has(q.contactId) && q.by === FUNNEL_ACTOR) firstQual.set(q.contactId, q);
  const leads = [...firstQual.values()].filter((q) => inPeriod(q.at) && byId.has(q.contactId));
  const qualifiedLeads = leads.filter((q) => isQualified(state, q.contactId));
  const bookedContacts = new Set(state.appts.filter((a) => inPeriod(a.bookedAt) && (a.status === 'booked' || a.outcome) && isQualified(state, a.contactId) && byId.has(a.contactId)).map((a) => a.contactId));
  const held = state.appts.filter((a) => a.status === 'booked' && inPeriod(a.at) && Date.parse(a.at) <= now.getTime() && byId.has(a.contactId));
  const showed = held.filter((a) => a.outcome === 'showed');
  const noShow = held.filter((a) => a.outcome === 'no-show');
  const showedContacts = new Set(showed.map((a) => a.contactId));
  const funnelContacts = new Set([...state.quals.map((q) => q.contactId), ...state.appts.map((a) => a.contactId)]);
  const wonDeals = [...funnelContacts].map((id) => byId.get(id)).filter((c): c is Contact => Boolean(c && c.stage === 'won' && inPeriod(c.customer?.wonAt ?? c.updatedAt)));
  const closedRevenue = wonDeals.reduce((s, c) => s + c.value, 0);
  const pipelineValue = [...bookedContacts].map((id) => byId.get(id)!).filter((c) => c.stage !== 'lost').reduce((s, c) => s + (c.value > 0 ? c.value : state.funnel?.dealValue ?? 0), 0);
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);
  let adsPerDay: number | null = null;
  if (month !== 'all' && spend > 0) {
    const [y, mo] = month.split('-').map(Number);
    const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const sofar = month === thisMonth(now) ? now.getUTCDate() : days;
    adsPerDay = Math.round((spend / Math.max(1, sofar)) * 100) / 100;
  }
  const termsIn = Object.values(state.terms).filter((x) => inPeriod(x.at) && byId.has(x.contactId));
  const outstanding = Object.keys(state.terms).filter((id) => byId.has(id)).reduce((sum, id) => sum + balanceFor(state, id).outstanding, 0);
  const clients = Object.values(state.clients).filter((c) => byId.has(c.contactId));
  const live = clients.filter((c) => !c.churnedAt);
  const byModel: Record<DeliveryModel, number> = { coaching: 0, dwy: 0, dfy: 0 };
  for (const c of live) byModel[c.model] += 1;
  const churned = clients.filter((c) => inPeriod(c.churnedAt)).length;
  const startOf = month === 'all' ? null : `${month}-01T00:00:00.000Z`;
  const atStart = startOf ? clients.filter((c) => c.since < startOf && (!c.churnedAt || c.churnedAt >= startOf)).length : 0;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    month, currency: state.funnel?.currency ?? 'USD',
    spend, funnelLeads: leads.length, qualified: qualifiedLeads.length, filterRate: pct(leads.length - qualifiedLeads.length, leads.length),
    booked: bookedContacts.size, costPerQualifiedAppt: spend > 0 && bookedContacts.size ? Math.round((spend / bookedContacts.size) * 100) / 100 : null,
    showed: showed.length, noShow: noShow.length, awaitingOutcome: held.filter((a) => !a.outcome).length, showRate: pct(showed.length, showed.length + noShow.length),
    won: wonDeals.length, closeRate: pct([...showedContacts].filter((id) => byId.get(id)?.stage === 'won').length, showedContacts.size),
    pipelineValue, closedRevenue, roi: spend > 0 ? Math.round((closedRevenue / spend) * 10) / 10 : null,
    adsPerDay, followUps: state.nurture.filter((n) => n.sent && inPeriod(n.at)).length, optOuts: state.optedOut.length,
    contracted: r2(termsIn.reduce((sum, x) => sum + x.total, 0)), collected: r2(state.payments.filter((p) => inPeriod(p.at) && byId.has(p.contactId)).reduce((sum, p) => sum + p.amount, 0)),
    outstanding: r2(outstanding), paidInFull: termsIn.filter((x) => x.kind === 'pif').length, onPlans: termsIn.filter((x) => x.kind === 'plan').length,
    activeClients: live.length, monthlyFees: r2(live.reduce((sum, c) => sum + c.monthly, 0)), byModel, churned, churnRate: startOf ? pct(churned, atStart) : null,
  };
}

// ---------- what needs the owner ----------

export interface ApptAction { key: string; kind: 'outcome' | 'call' | 'confirm' | 'rebook' | 'terms' | 'client' | 'collect'; contactId: string; apptId?: string; title: string; why: string; due: string }

/** The short list the owner works through: mark calls that happened, call qualified people who haven't booked, and so on. */
export function apptActions(state: ApptState, cards: BoardCard[], now: Date): ApptAction[] {
  const t = now.getTime();
  const tz = state.funnel?.booking.tz ?? DEFAULT_BOOKING.tz;
  const out: ApptAction[] = [];
  for (const c of cards) {
    const a = c.appt;
    if (c.stage === 'booked' && a && Date.parse(a.at) + a.minutes * 60_000 <= t) out.push({ key: `outcome:${a.id}`, kind: 'outcome', contactId: c.contactId, apptId: a.id, title: `Did ${c.name} show up?`, why: `Their call was ${whenText(a.at, tz)}. Marking it keeps the show-up rate true.`, due: a.at });
    else if (c.stage === 'booked' && a && !a.confirmedAt && Date.parse(a.at) - t < 24 * 3_600_000) out.push({ key: `confirm:${a.id}`, kind: 'confirm', contactId: c.contactId, apptId: a.id, title: `${c.name} hasn't confirmed yet`, why: `Their call is ${whenText(a.at, tz)}. A quick call or text the day before lifts show-up.`, due: a.at });
    else if (c.stage === 'qualified' && c.qualifiedAt && t - Date.parse(c.qualifiedAt) > 2 * 3_600_000) out.push({ key: `call:${c.contactId}`, kind: 'call', contactId: c.contactId, title: `Call ${c.name}: qualified but not booked`, why: `Scored ${c.score ?? 'by hand'}${c.score != null ? '/100' : ''} and hasn't picked a time. Qualified leads cool fast.`, due: c.qualifiedAt });
    else if (c.stage === 'no-show' && a && !a.reminders.some((r) => r.kind === 'rebook') && !state.nurture.some((n) => n.contactId === c.contactId && n.track === 'rebook')) out.push({ key: `rebook:${a.id}`, kind: 'rebook', contactId: c.contactId, apptId: a.id, title: `Win back ${c.name}`, why: 'They missed their call. A short note with a new booking link brings many back.', due: a.at });
    else if (c.stage === 'won') {
      const bal = balanceFor(state, c.contactId);
      const won = c.appt?.outcomeAt ?? c.appt?.at ?? new Date(t).toISOString();
      if (!bal.terms) out.push({ key: `terms:${c.contactId}`, kind: 'terms', contactId: c.contactId, title: `How is ${c.name} paying?`, why: 'Record paid in full or a payment plan, so collected and owed money stay true.', due: won });
      else if (!state.clients[c.contactId]) out.push({ key: `client:${c.contactId}`, kind: 'client', contactId: c.contactId, title: `Set up delivery for ${c.name}`, why: 'Pick coaching, done with you or done for you, and their account manager.', due: bal.terms.at });
      else if (bal.outstanding > 0) {
        const last = [...state.payments].reverse().find((p) => p.contactId === c.contactId)?.at ?? bal.terms.at;
        if (t - Date.parse(last) > 31 * DAY) out.push({ key: `collect:${c.contactId}`, kind: 'collect', contactId: c.contactId, title: `Collect from ${c.name}`, why: `${Math.round(bal.outstanding)} still owed on their plan and no payment recorded for a month.`, due: last });
      }
    }
  }
  return out.sort((a, b) => a.due.localeCompare(b.due)).slice(0, 20);
}
