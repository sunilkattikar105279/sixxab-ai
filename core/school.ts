// SIXXAB School paid programmes on sixxab.ai: sign-up, seats, payment status and the cohort plan. The first cohort is
// Real Life Foundations, taught live by Sunil Kattikar from Monday, Feb 1, 2027. Weeks 1 and 2 are free; a learner pays
// once ($49 by card or ₹1,499 by UPI, card or netbanking) by the start of week 3 to keep the seat.
// Every record is an audit event in the operator org (the CxO Network home), so it needs no schema change. Nothing here
// charges anyone: payments start only when the learner presses Pay, and a person can record or correct a payment.
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export type Country = 'IN' | 'US' | 'OTHER';
export const COUNTRIES: { id: Country; label: string }[] = [
  { id: 'IN', label: 'India' },
  { id: 'US', label: 'United States' },
  { id: 'OTHER', label: 'Somewhere else' },
];

export interface SchoolWeek {
  n: number;
  /** Monday the week starts, YYYY-MM-DD. */
  starts: string;
  title: string;
  areas: string;
  reading: string;
  session: string;
  proof: string;
  free: boolean;
}

export interface Cohort {
  id: string;
  programme: string;
  name: string;
  number: number;
  teacher: string;
  /** First day, last day and the day payment is due (start of the first paid week), YYYY-MM-DD. */
  starts: string;
  ends: string;
  payBy: string;
  seats: number;
  priceUsd: number;
  priceInr: number;
  weeks: SchoolWeek[];
}

export const RLF_COHORT_1: Cohort = {
  id: 'rlf-2027-1',
  programme: 'real-life-foundations',
  name: 'Real Life Foundations',
  number: 1,
  teacher: 'Sunil Kattikar',
  starts: '2027-02-01',
  ends: '2027-03-14',
  payBy: '2027-02-15',
  seats: 24,
  priceUsd: 49,
  priceInr: 1499,
  weeks: [
    { n: 1, starts: '2027-02-01', free: true, title: 'Where I stand', areas: 'Health & Body, Mind & Self', reading: 'The SIXXAB Way, Energy for Life, Calm Under Pressure', session: 'Read your assessment, pick 3 areas to grow, set one daily 1% action', proof: 'Assessment done, 3 chosen areas, 7 days of the daily action logged' },
    { n: 2, starts: '2027-02-08', free: true, title: 'Money and work', areas: 'Money & Wealth, Job & Career', reading: 'The Affordability Playbook, From Paycheck to Breathing Room, The Upskill Map', session: 'Build a 30-day money picture and a one-page career snapshot', proof: 'Money picture with the two numbers, career snapshot' },
    { n: 3, starts: '2027-02-15', free: false, title: 'Family and community', areas: 'Family, Society & Humanity', reading: "Paying for Your Child's Education, Raising Resilient Kids, Serve and Lead", session: 'Plan one family conversation and one act of service', proof: 'Notes from the family talk, one service act done' },
    { n: 4, starts: '2027-02-22', free: false, title: 'Building and AI', areas: 'Business, Technology & AI', reading: 'Ask AI Safely, Prompting for Professionals, Build Income Streams', session: 'Use AI for three real chores and sketch one small income idea', proof: '3 AI tasks with before and after, income idea on one page' },
    { n: 5, starts: '2027-03-01', free: false, title: 'Understanding the world', areas: 'Sciences, Economics, Politics, History & Culture', reading: 'Science for Everyday Life, Economics in Plain English, How Government Really Works, India and America', session: 'Turn one news story into a personal decision', proof: 'One decision note: what changed for me and what I\'ll do' },
    { n: 6, starts: '2027-03-08', free: false, title: 'My one-year plan and demo', areas: 'All 12 life areas', reading: 'The SIXXAB Way, the chapter on the 12 areas', session: 'Build the plan, then a 3-minute demo to the cohort', proof: 'One-year plan with 12 areas, 3 OKRs and 90-day steps, demo done, second assessment' },
  ],
};

export const COHORTS: Cohort[] = [RLF_COHORT_1];
export const getCohort = (id: unknown): Cohort | undefined => COHORTS.find((c) => c.id === id);

export const SCHOOL_EVENTS = ['school.enroll', 'school.withdraw', 'school.payment', 'school.payment_void'] as const;

export type EnrollmentStatus = 'enrolled' | 'waitlist' | 'withdrawn';
export interface SchoolPayment { provider: 'stripe' | 'razorpay' | 'manual'; ref: string; amount: number; currency: string; mode: 'test' | 'live'; at: string; by: string }
export interface Enrollment {
  id: string;
  cohortId: string;
  userId: string;
  name: string;
  email: string;
  country: Country;
  at: string;
  status: EnrollmentStatus;
  payment: SchoolPayment | null;
}
export type PayState = 'free' | 'due' | 'overdue' | 'paid' | 'none';

export class SchoolError extends Error {}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const isCountry = (v: unknown): v is Country => v === 'IN' || v === 'US' || v === 'OTHER';

/** Folds the event log (oldest first) into enrolments. Seats go in sign-up order; a withdrawal frees a seat for the
 * first person on the waitlist. */
export function computeEnrollments(events: AuditEvent[], cohort: Cohort): Enrollment[] {
  const byId = new Map<string, Enrollment>();
  for (const e of events) {
    const d = e.detail ?? {};
    if (d.cohortId !== cohort.id) continue;
    const id = String(d.enrollmentId ?? '');
    if (e.action === 'school.enroll') {
      if (!id || byId.has(id)) continue;
      byId.set(id, {
        id, cohortId: cohort.id, userId: String(d.userId ?? ''), name: clean(d.name, 80), email: clean(d.email, 120),
        country: isCountry(d.country) ? d.country : 'OTHER', at: e.at, status: 'enrolled', payment: null,
      });
    } else if (e.action === 'school.withdraw') {
      const en = byId.get(id);
      if (en) en.status = 'withdrawn';
    } else if (e.action === 'school.payment') {
      const en = byId.get(id);
      if (en && !en.payment) {
        const p = (d.payment ?? {}) as Partial<SchoolPayment>;
        en.payment = {
          provider: p.provider === 'stripe' || p.provider === 'razorpay' ? p.provider : 'manual', ref: clean(p.ref, 120),
          amount: Number(p.amount) || 0, currency: clean(p.currency, 3).toUpperCase() || 'USD', mode: p.mode === 'live' ? 'live' : 'test', at: e.at, by: e.actor,
        };
      }
    } else if (e.action === 'school.payment_void') {
      const en = byId.get(id);
      if (en) en.payment = null;
    }
  }
  // Seats in sign-up order among those still in; the rest wait.
  let taken = 0;
  const list = [...byId.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  for (const en of list) {
    if (en.status === 'withdrawn') continue;
    if (taken < cohort.seats) { en.status = 'enrolled'; taken++; } else en.status = 'waitlist';
  }
  return list;
}

export const seatsTaken = (list: Enrollment[]) => list.filter((e) => e.status === 'enrolled').length;
export const seatsLeft = (cohort: Cohort, list: Enrollment[]) => Math.max(0, cohort.seats - seatsTaken(list));
export const mine = (list: Enrollment[], userId: string) => list.find((e) => e.userId === userId && e.status !== 'withdrawn') ?? null;

/** Where a learner stands on payment today (YYYY-MM-DD). Waitlisted learners don't pay until a seat is theirs. */
export function payState(cohort: Cohort, en: Enrollment | null, today: string): PayState {
  if (!en || en.status !== 'enrolled') return 'none';
  if (en.payment) return 'paid';
  if (today < cohort.payBy) return 'free';
  // A week's grace after the due day before the seat counts as overdue.
  return today <= addDays(cohort.payBy, 7) ? 'due' : 'overdue';
}

export function addDays(day: string, n: number): string {
  const t = Date.parse(`${day}T00:00:00Z`) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** What a learner pays and in which currency: rupees in India, dollars elsewhere. */
export const priceFor = (cohort: Cohort, country: Country) => (country === 'IN' ? { amount: cohort.priceInr, currency: 'INR' as const } : { amount: cohort.priceUsd, currency: 'USD' as const });

export async function loadEnrollments(store: Store, home: string, cohort: Cohort): Promise<Enrollment[]> {
  return computeEnrollments(await store.listAuditByActions(home, [...SCHOOL_EVENTS]), cohort);
}

export interface EnrollInput { name: unknown; country: unknown; adult: unknown }

/** Signs a learner up for a cohort: a seat while seats last, otherwise the waitlist. One sign-up per person. */
export async function enroll(store: Store, home: string, cohort: Cohort, who: { userId: string; email: string }, input: EnrollInput, today: string): Promise<Enrollment> {
  const name = clean(input.name, 80);
  if (name.length < 2) throw new SchoolError('Please add your name');
  if (!isCountry(input.country)) throw new SchoolError('Please pick where you live');
  if (input.adult !== true) throw new SchoolError('Real Life Foundations is for adults 18 or older');
  if (today > cohort.ends) throw new SchoolError('This cohort has finished');
  const list = await loadEnrollments(store, home, cohort);
  const had = mine(list, who.userId);
  if (had) return had;
  const enrollmentId = newId();
  await store.audit({
    id: newId(), orgId: home, at: nowIso(), actor: who.email || who.userId, action: 'school.enroll', taskId: null,
    detail: { cohortId: cohort.id, enrollmentId, userId: who.userId, name, email: who.email, country: input.country, summary: `${name} signed up for ${cohort.name}, cohort ${cohort.number}` },
  });
  const after = await loadEnrollments(store, home, cohort);
  return after.find((e) => e.id === enrollmentId)!;
}

export async function withdraw(store: Store, home: string, cohort: Cohort, userId: string, by: string): Promise<void> {
  const en = mine(await loadEnrollments(store, home, cohort), userId);
  if (!en) throw new SchoolError('You are not signed up for this cohort');
  if (en.payment) throw new SchoolError('Your payment is recorded, so please write to support@sunilkattikar.com to leave the cohort');
  await store.audit({ id: newId(), orgId: home, at: nowIso(), actor: by, action: 'school.withdraw', taskId: null, detail: { cohortId: cohort.id, enrollmentId: en.id, summary: `${en.name} left ${cohort.name}` } });
}

/** Records a payment once per enrolment (a provider retry or a second confirm changes nothing). */
export async function recordSchoolPayment(store: Store, home: string, cohort: Cohort, enrollmentId: string, p: Omit<SchoolPayment, 'at' | 'by'>, by: string): Promise<boolean> {
  const en = (await loadEnrollments(store, home, cohort)).find((e) => e.id === enrollmentId);
  if (!en) throw new SchoolError('That sign-up was not found');
  if (en.payment) return false;
  await store.audit({
    id: newId(), orgId: home, at: nowIso(), actor: by, action: 'school.payment', taskId: null,
    detail: { cohortId: cohort.id, enrollmentId, payment: p, summary: `${en.name} paid for ${cohort.name} (${p.currency} ${p.amount}, ${p.provider}${p.mode === 'test' ? ', test' : ''})` },
  });
  return true;
}

/** An admin takes back a payment recorded by mistake. */
export async function voidSchoolPayment(store: Store, home: string, cohort: Cohort, enrollmentId: string, reason: unknown, by: string): Promise<void> {
  const en = (await loadEnrollments(store, home, cohort)).find((e) => e.id === enrollmentId);
  if (!en?.payment) throw new SchoolError('There is no payment to take back');
  await store.audit({ id: newId(), orgId: home, at: nowIso(), actor: by, action: 'school.payment_void', taskId: null, detail: { cohortId: cohort.id, enrollmentId, reason: clean(reason, 200), summary: `Payment for ${en.name} taken back` } });
}

/** The admin roster: counts plus each learner's payment state. */
export function roster(cohort: Cohort, list: Enrollment[], today: string) {
  const rows = list.map((e) => ({ ...e, pay: payState(cohort, e, today) }));
  return {
    seats: cohort.seats, taken: seatsTaken(list), left: seatsLeft(cohort, list),
    waitlist: list.filter((e) => e.status === 'waitlist').length,
    paid: rows.filter((r) => r.pay === 'paid').length,
    rows,
  };
}
