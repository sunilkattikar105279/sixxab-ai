// What leaves sixxab.ai for appointments: one email (confirmation, reminder or rebooking note) for a business, in its name,
// and the Meta feedback loop's events. Each is recorded in the business's audit log.
// Used by the public funnel (the confirmation right after booking), the owner's CRM tab (send a reminder or a rebooking
// note now) and the daily run (the day-before and final reminders). Only ever to the prospect who booked; the reply-to
// is the owner's own address. Nothing is sent unless the owner switched reminders on (the caller checks).
import {
  bookKey, funnelUrl, linkKey, loadAppt, manageUrl, nurtureMail, optOutKey, recordNurture, recordReminder, reminderMail,
  type ApptState, type Appointment, type DueNurture, type ReminderKind,
} from '../core/appointments.js';
import { loadCrm, type Contact } from '../core/crm.js';
import { flushSignals, metaConfig, type FlushResult } from '../core/meta-capi.js';
import { isHealthcare, loadBusinessProfile } from '../core/profile.js';
import type { Store } from '../core/store.js';
import { sendMail } from './mail.js';

/** The secret behind manage links: its own setting when there is one, else a server-only key that is always set. */
export function linkSecret(env: Record<string, string | undefined> = process.env): string {
  return env.APPT_LINK_SECRET?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim() || env.CRON_SECRET?.trim() || '';
}

/** "Acme Dental <hello@sixxab.ai>": the business's name on SIXXAB's verified sender (MAIL_FROM), so prospects know who wrote. */
export function senderFor(business: string, env: Record<string, string | undefined> = process.env): string | undefined {
  const from = env.MAIL_FROM?.trim();
  if (!from) return undefined;
  const addr = /<([^<>\s]+@[^<>\s]+)>/.exec(from)?.[1] ?? (/^[^\s<>]+@[^\s<>]+$/.test(from) ? from : '');
  const name = business.replace(/["<>\\\r\n]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return addr && name ? `${name} <${addr}>` : undefined;
}

export interface SendOpts { business: string; env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; by?: string }

export async function sendApptMail(
  store: Parameters<typeof recordReminder>[0], orgId: string, state: ApptState, contact: Pick<Contact, 'name' | 'email'>,
  appt: Appointment, kind: ReminderKind, o: SendOpts,
): Promise<{ sent: boolean; detail: string }> {
  const f = state.funnel;
  if (!f) return { sent: false, detail: 'The funnel is not set up' };
  const env = o.env ?? process.env;
  const secret = linkSecret(env);
  if (!secret) return { sent: false, detail: 'No secret is set for manage links' };
  const url = manageUrl(f, appt, await linkKey(secret, appt.id));
  const mail = reminderMail(kind, appt, contact, { business: o.business, replyTo: f.replyTo || undefined, tz: f.booking.tz, where: f.booking.where, manageUrl: url, bookUrl: url, origin: f.origin, preCall: f.preCall });
  const result = mail ? await sendMail(mail, env, o.fetchImpl ?? fetch, senderFor(o.business, env)) : { sent: false, detail: 'No email address on file' };
  await recordReminder(store, orgId, appt, kind, result.sent, result.detail, o.by);
  return result;
}

/** The opt-out link in every follow-up email (and its List-Unsubscribe header). */
export async function optOutUrl(state: ApptState, orgId: string, contactId: string, secret: string): Promise<string> {
  const f = state.funnel!;
  return `${funnelUrl(f)}?u=${encodeURIComponent(contactId)}&k=${await optOutKey(secret, orgId, contactId)}`;
}

/**
 * One follow-up email (the daily run sends them; the owner switched follow-up on and gave the business's postal address).
 * The link in it: pick a time (qualified, not booked), pick a new time (missed call), or the funnel itself (enquired another way).
 */
export async function sendNurture(store: Store, orgId: string, state: ApptState, due: DueNurture, o: SendOpts): Promise<{ sent: boolean; detail: string }> {
  const f = state.funnel;
  if (!f) return { sent: false, detail: 'The funnel is not set up' };
  const env = o.env ?? process.env;
  const secret = linkSecret(env);
  if (!secret) return { sent: false, detail: 'No secret is set for email links' };
  const appt = state.appts.find((a) => a.id === due.apptId);
  const link = due.track === 'book' && due.qualId ? `${funnelUrl(f)}?b=${due.qualId}&k=${await bookKey(secret, due.qualId)}`
    : due.track === 'rebook' && appt ? manageUrl(f, appt, await linkKey(secret, appt.id))
    : `${funnelUrl(f)}?s=email&c=follow-up`;
  const mail = nurtureMail(due, due.contact, {
    business: o.business, replyTo: f.replyTo || undefined, address: f.followUp.address, link, optOutUrl: await optOutUrl(state, orgId, due.contact.id, secret),
    preCall: f.preCall, minutes: f.booking.minutes,
  });
  const result = mail ? await sendMail(mail, env, o.fetchImpl ?? fetch, senderFor(o.business, env)) : { sent: false, detail: 'No email address on file' };
  await recordNurture(store, orgId, due, result.sent, result.detail);
  return result;
}

/**
 * Sends Meta whatever is due for this business right away (Meta weighs fresh events more). Only SIXXAB's own business
 * sends, never a healthcare one, and nothing at all until the pixel and token are set. Never throws.
 */
export async function feedMeta(s: Store, orgId: string, o: { env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; healthcare?: boolean; limit?: number } = {}): Promise<FlushResult | null> {
  const cfg = metaConfig(o.env ?? process.env);
  if (!cfg) return null;
  try {
    const state = await loadAppt(s, orgId);
    if (!state.home) return null;
    const healthcare = o.healthcare ?? isHealthcare(await loadBusinessProfile(s, orgId));
    return await flushSignals(s, orgId, state, await loadCrm(s, orgId), cfg, { healthcare, fetchImpl: o.fetchImpl, limit: o.limit ?? 20 });
  } catch (e) {
    console.error('meta feedback', orgId, e);
    return null;
  }
}
