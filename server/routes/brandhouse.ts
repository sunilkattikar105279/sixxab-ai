// SIXXAB Brand House enquiries, for anyone (no sign-in).
// POST /api/brandhouse { name, phone?, email?, brand?, interest, team?, start?, offer?, message?, consent: true, t, website }
//   → 200 { ok: true }  the enquiry is a lead in the SIXXAB CRM on the SIXXAB Brands line (core/brandhouse.ts).
//   → 400 with a plain reason for a bad entry; 429 past 5 an hour per visitor or 200 a day; 503 until the CRM home is set up.
// t is when the page opened and website is a hidden field: a filled one, or a form sent within 2.5 seconds, is quietly
// accepted and dropped, so a bot learns nothing. Nothing is sent to the visitor or anyone else, and nothing is booked or charged.
import { BrandHouseLimiter, type BrandHouseEnquiry, brandHouseNiche, brandHouseNote, checkBrandHouseEnquiry, looksLikeBot } from '../../core/brandhouse.js';
import { recordEnquiry } from '../../core/leads.js';
import type { Store } from '../../core/store.js';
import { handle, HttpError, json, readJson, store as platformStore } from '../context.js';
import { findHome } from './network.js';

const limiter = new BrandHouseLimiter();

/** The enquiry, with the store, the CRM home and the limiter passed in so tests can run it on a memory store. */
export async function receiveBrandHouse(request: Request, s: Store, home: () => Promise<string | null>, lim: BrandHouseLimiter, now = Date.now()): Promise<Response> {
  const b = await readJson<Record<string, unknown>>(request, 8_000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  if (looksLikeBot(b, now)) return json({ ok: true });
  let e: BrandHouseEnquiry;
  try { e = checkBrandHouseEnquiry(b); } catch (err) { throw new HttpError(400, (err as Error).message); }
  const visitor = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (!lim.allow(visitor, now)) throw new HttpError(429, 'We have had many enquiries just now. Please try again in an hour.');
  const orgId = await home();
  if (!orgId) throw new HttpError(503, 'Enquiries are not open yet. Please try again soon.');
  await recordEnquiry(s, orgId, {
    name: e.name, email: e.email, phone: e.phone, message: brandHouseNote(e), contactSource: 'website', what: 'Brand House page',
    leadSource: 'direct', paid: false, postId: '', formId: '', channel: 'form', ref: '', by: 'Brand House page', niche: brandHouseNiche(e),
  });
  return json({ ok: true });
}

export const POST = handle((request) => {
  const s = platformStore();
  return receiveBrandHouse(request, s, () => findHome(s), limiter);
});
