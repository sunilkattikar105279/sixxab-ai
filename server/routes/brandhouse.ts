// SIXXAB Brand House enquiries, for anyone (no sign-in).
// POST /api/brandhouse { name, phone?, email?, brand?, interest, team?, start?, offer?, message?, consent: true, t, website }
//   → 200 { ok: true }  the enquiry is a lead in the SIXXAB CRM on the SIXXAB Brands line (core/brandhouse.ts).
//   → 400 with a plain reason for a bad entry; 429 past 5 an hour per visitor or 200 a day; 503 until the CRM home is set up.
// t is when the page opened and website is a hidden field: a filled one, or a form sent within 2.5 seconds, is quietly
// accepted and dropped, so a bot learns nothing. Each real enquiry emails the SIXXAB admins (ADMIN_EMAILS, through Resend
// when RESEND_API_KEY is set); nothing is sent to the visitor, and nothing is booked or charged.
import { BrandHouseLimiter, type BrandHouseEnquiry, brandHouseAlert, brandHouseNiche, brandHouseNote, checkBrandHouseEnquiry, looksLikeBot } from '../../core/brandhouse.js';
import { recordEnquiry } from '../../core/leads.js';
import { alertRecipients, type Mail } from '../../core/notify.js';
import { sendMail, type MailResult } from '../mail.js';
import type { Store } from '../../core/store.js';
import { handle, HttpError, json, readJson, store as platformStore } from '../context.js';
import { findHome } from './network.js';

const limiter = new BrandHouseLimiter();

export type Mailer = (mail: Mail) => Promise<MailResult>;

/** The enquiry, with the store, the CRM home, the limiter and the mailer passed in so tests can run it on a memory store. */
export async function receiveBrandHouse(request: Request, s: Store, home: () => Promise<string | null>, lim: BrandHouseLimiter, now = Date.now(), mail: Mailer = (m) => sendMail(m, process.env, fetch, process.env.MAIL_FROM?.trim() ? undefined : 'SIXXAB Brand House <onboarding@resend.dev>'), env: Record<string, string | undefined> = process.env): Promise<Response> {
  const b = await readJson<Record<string, unknown>>(request, 8_000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  if (looksLikeBot(b, now)) return json({ ok: true });
  let e: BrandHouseEnquiry;
  try { e = checkBrandHouseEnquiry(b); } catch (err) { throw new HttpError(400, (err as Error).message); }
  const visitor = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (!lim.allow(visitor, now)) throw new HttpError(429, 'We have had many enquiries just now. Please try again in an hour.');
  const orgId = await home();
  if (!orgId) throw new HttpError(503, 'Enquiries are not open yet. Please try again soon.');
  const saved = await recordEnquiry(s, orgId, {
    name: e.name, email: e.email, phone: e.phone, message: brandHouseNote(e), contactSource: 'website', what: 'Brand House page',
    leadSource: 'direct', paid: false, postId: '', formId: '', channel: 'form', ref: '', by: 'Brand House page', niche: brandHouseNiche(e),
  });
  // The alert waits a few seconds at most (sendMail never throws), and the enquiry is already saved whatever happens to it.
  const alert = brandHouseAlert(e, alertRecipients(env), new URL('/app?tab=crm', 'https://sixxab.ai').href, saved.repeat);
  if (!alert) console.warn('Brand House enquiry saved; no admin email is set (ADMIN_EMAILS), so no alert was sent');
  else {
    const r = await mail(alert);
    if (r.sent) console.log(`Brand House enquiry saved and the admin alert sent: ${r.detail}`);
    else console.error(`Brand House enquiry saved but the admin alert was not sent: ${r.detail}`);
  }
  return json({ ok: true });
}

export const POST = handle((request) => {
  const s = platformStore();
  return receiveBrandHouse(request, s, () => findHome(s), limiter);
});
