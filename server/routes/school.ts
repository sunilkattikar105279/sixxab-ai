// SIXXAB School paid cohorts on sixxab.ai/school (Real Life Foundations first). Records live in the CxO Network home org.
// GET  /api/school                         → the cohort, seats left, the signed-in learner's own sign-up, how they pay, and for
//                                            admins the roster
// POST { action: 'enroll', name, country, adult: true }  → sign up (a seat, or the waitlist when full)
// POST { action: 'withdraw' }                             → leave the cohort before paying
// POST { action: 'pay' }                                  → opens Stripe (dollars) or Razorpay (rupees); answers { url }
// POST { action: 'confirm', provider, ref }               → checks a returned payment with the provider and records it
// Admin only (a person decides each): mark_paid { enrollmentId, reference, amount?, currency? } · void_payment { enrollmentId, reason }
// Nothing here charges anyone by itself: a payment starts only when the learner presses Pay.
import { isAdmin } from '../../core/automation.js';
import type { PayEnv } from '../../core/payments.js';
import { confirmSchoolPayment, payOptions, startSchoolPayment } from '../../core/school-pay.js';
import {
  COUNTRIES, RLF_COHORT_1, SchoolError, enroll, loadEnrollments, mine, payState, priceFor, recordSchoolPayment, roster, seatsLeft, voidSchoolPayment, withdraw,
  type Cohort,
} from '../../core/school.js';
import { handle, HttpError, json, readJson, requireUser } from '../context.js';
import type { SupabaseStore } from '../../core/supabase-store.js';
import { claimHome, findHome } from './network.js';

const cohort: Cohort = RLF_COHORT_1;
const today = () => new Date().toISOString().slice(0, 10);
const payEnv = () => process.env as PayEnv;

function backUrl(request: Request): string {
  const u = new URL(request.url);
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !local) throw new HttpError(400, 'Payment needs a secure connection');
  return `${u.protocol}//${u.host}/school`;
}

async function payload(store: SupabaseStore, home: string | null, userId: string, admin: boolean) {
  if (!home) return { open: false, admin, cohort, countries: COUNTRIES, seatsLeft: cohort.seats, me: null, pay: null, roster: null };
  const list = await loadEnrollments(store, home, cohort);
  const me = mine(list, userId);
  const state = payState(cohort, me, today());
  const pay = me ? { ...payOptions(payEnv(), me, cohort), state } : null;
  return {
    open: true, admin, cohort, countries: COUNTRIES, seatsLeft: seatsLeft(cohort, list), me, pay,
    roster: admin ? roster(cohort, list, today()) : null,
  };
}

export const GET = handle(async (request) => {
  const { store, userId, orgId, label } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  const home = admin ? await claimHome(store, orgId, label) : await findHome(store);
  return json(await payload(store, home, userId, admin));
});

export const POST = handle(async (request) => {
  const { store, userId, orgId, label } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  const b = await readJson<Record<string, unknown>>(request, 8_000);
  const home = admin ? await claimHome(store, orgId, label) : await findHome(store);
  if (!home) throw new HttpError(503, 'Sign-up opens soon');
  const email = label.includes('@') ? label : '';
  try {
    switch (b.action) {
      case 'enroll':
        await enroll(store, home, cohort, { userId, email }, { name: b.name, country: b.country, adult: b.adult }, today());
        break;
      case 'withdraw':
        await withdraw(store, home, cohort, userId, label);
        break;
      case 'pay': {
        const me = mine(await loadEnrollments(store, home, cohort), userId);
        if (!me) throw new SchoolError('Please sign up first');
        const { url } = await startSchoolPayment(payEnv(), cohort, me, { back: backUrl(request) });
        return json({ url });
      }
      case 'confirm': {
        const me = mine(await loadEnrollments(store, home, cohort), userId);
        if (!me) throw new SchoolError('Please sign up first');
        const paid = await confirmSchoolPayment(store, payEnv(), home, cohort, me, b.provider, b.ref, label);
        return json({ ...(await payload(store, home, userId, admin)), confirmed: paid });
      }
      case 'mark_paid':
      case 'void_payment': {
        if (!admin) throw new HttpError(403, 'Admins only');
        const id = String(b.enrollmentId ?? '');
        if (b.action === 'void_payment') { await voidSchoolPayment(store, home, cohort, id, b.reason, label); break; }
        const en = (await loadEnrollments(store, home, cohort)).find((e) => e.id === id);
        if (!en) throw new SchoolError('That sign-up was not found');
        const ref = String(b.reference ?? '').trim().slice(0, 120);
        if (ref.length < 3) throw new SchoolError('Add the payment reference you saw');
        const price = priceFor(cohort, en.country);
        await recordSchoolPayment(store, home, cohort, id, { provider: 'manual', ref, amount: Number(b.amount) > 0 ? Number(b.amount) : price.amount, currency: price.currency, mode: 'live' }, label);
        break;
      }
      default:
        throw new HttpError(400, 'Unknown action');
    }
  } catch (e) {
    if (e instanceof SchoolError) throw new HttpError(400, e.message);
    throw e;
  }
  return json(await payload(store, home, userId, admin));
});
