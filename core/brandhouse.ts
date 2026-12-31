// SIXXAB Brand House (Dec 31): the co-creation space in Wakad, Pune, where startups and small brands work, sell to each other,
// share makers and learn. Its page is brands.sixxab.ai/brands/house; the enquiry form there posts to /api/brandhouse.
// An enquiry becomes a lead in the SIXXAB CRM on the SIXXAB Brands line ("SIXXAB Brands: Brand House ..."), at the lead stage.
// Nothing is sent to the person or anyone else here, and nothing is booked or charged: the team replies from the CRM.
// The page shows "Wakad, Pune" only; the street address stays off it until the owner approves.

export const BRAND_HOUSE_INTERESTS = [
  'Dedicated desk', 'Flexi membership', 'Day pass', 'Private cabin', 'Meeting or training room',
  'Brand shelf slot', 'Sampling or pop-up day', 'Event or venue hire', 'Mentor or speak at an event', 'Something else',
] as const;
export type BrandHouseInterest = (typeof BRAND_HOUSE_INTERESTS)[number];

/** Where they would like to be. Hinjewadi is opening soon; the page shows area names only, never a street address. */
export const BRAND_HOUSE_LOCATIONS = ['Any location', 'Wakad', 'Pimple Saudagar', 'Hinjewadi (opening soon)'] as const;
export const BRAND_HOUSE_STARTS = ['As soon as possible', 'This month', 'Next month', 'In 2 to 3 months', 'Just looking'] as const;

export const BRAND_HOUSE_CONSENT =
  'I agree that SIXXAB may keep these details and contact me by phone, WhatsApp or email about SIXXAB Brand House. I can ask for them to be deleted at any time.';
export const BRAND_HOUSE_CONSENT_VERSION = 'brand-house-2026-12-31';

/** A form filled faster than this is almost always a bot. */
export const BRAND_HOUSE_MIN_FILL_MS = 2_500;

export interface BrandHouseEnquiry {
  name: string; phone: string; email: string; brand: string; interest: BrandHouseInterest; team: number | null;
  location: string; start: string; offer: string; message: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v: unknown, max: number) =>
  (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');

/** A phone number with 10 to 15 digits, written with or without +, spaces or dashes. */
function phoneOf(v: unknown): string {
  const s = clean(v, 24);
  if (!s) return '';
  if (!/^\+?[\d\s()-]{8,24}$/.test(s)) throw new Error('That phone number does not look right.');
  const d = s.replace(/\D/g, '');
  if (d.length < 10 || d.length > 15) throw new Error('That phone number does not look right.');
  return s;
}

/**
 * Checks an enquiry from the Brand House page. Throws a plain-words error the visitor can act on.
 * A name, a way to reach them and what they are interested in are needed, and the consent box must be ticked.
 */
export function checkBrandHouseEnquiry(raw: unknown): BrandHouseEnquiry {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Fill in the form first.');
  const b = raw as Record<string, unknown>;
  if (b.consent !== true) throw new Error('Tick the box so we may contact you.');
  const name = clean(b.name, 80);
  if (!name) throw new Error('Your name is needed.');
  const email = clean(b.email, 160).toLowerCase();
  if (email && !EMAIL_RE.test(email)) throw new Error('That email address does not look right.');
  const phone = phoneOf(b.phone);
  if (!phone && !email) throw new Error('Add a WhatsApp number or an email so we can reach you.');
  const interest = BRAND_HOUSE_INTERESTS.find((i) => i === b.interest);
  if (!interest) throw new Error('Pick what you are interested in.');
  let team: number | null = null;
  if (b.team !== undefined && b.team !== null && b.team !== '') {
    const n = Number(b.team);
    if (!Number.isInteger(n) || n < 1 || n > 60) throw new Error('Team size should be a number from 1 to 60.');
    team = n;
  }
  const start = BRAND_HOUSE_STARTS.find((s) => s === b.start) ?? '';
  const location = BRAND_HOUSE_LOCATIONS.find((l) => l === b.location) ?? '';
  return { name, phone, email, brand: clean(b.brand, 80), interest, team, location, start, offer: clean(b.offer, 300), message: clean(b.message, 600) };
}

/** The CRM niche: on the SIXXAB Brands line, so the lead shows under that business line. */
export function brandHouseNiche(e: BrandHouseEnquiry): string {
  return `SIXXAB Brands: Brand House ${e.interest}`;
}

/** The note kept on the CRM lead: everything the visitor wrote, and the consent they gave. */
export function brandHouseNote(e: BrandHouseEnquiry): string {
  return [
    `Interested in: ${e.interest}`,
    e.brand && `Brand or company: ${e.brand}`,
    e.team && `Team size: ${e.team}`,
    e.location && `Location: ${e.location}`,
    e.start && `Start: ${e.start}`,
    e.offer && `Can offer other members: ${e.offer}`,
    e.message && `Message: ${e.message}`,
    `Consent to be contacted given on the Brand House page (${BRAND_HOUSE_CONSENT_VERSION})`,
  ].filter(Boolean).join('\n');
}

/** Turns away bots: a filled hidden field, or a form sent too fast (or with no start time at all). */
export function looksLikeBot(b: Record<string, unknown>, now = Date.now()): boolean {
  if (typeof b.website === 'string' && b.website.trim()) return true;
  const t = Number(b.t);
  return !Number.isFinite(t) || now - t < BRAND_HOUSE_MIN_FILL_MS || now - t > 24 * 3_600_000;
}

/** Caps enquiries per visitor per hour and for the whole page per day, in memory per server instance. */
export class BrandHouseLimiter {
  private readonly hits = new Map<string, { start: number; n: number }>();
  constructor(private readonly perVisitorHour = 5, private readonly perDay = 200) {}
  private take(key: string, windowMs: number, max: number, now: number): boolean {
    const h = this.hits.get(key);
    const cur = !h || now - h.start >= windowMs ? { start: now, n: 0 } : h;
    if (cur.n >= max) return false;
    cur.n++; this.hits.set(key, cur);
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (now - v.start >= 86_400_000) this.hits.delete(k);
    return true;
  }
  allow(visitor: string, now = Date.now()): boolean {
    return this.take(`v:${visitor}`, 3_600_000, this.perVisitorHour, now) && this.take('all', 86_400_000, this.perDay, now);
  }
}

/** The alert a SIXXAB admin gets for a new Brand House enquiry, or null when nobody is set to receive it. It goes to the
 * admins alone (alertRecipients: NETWORK_ALERT_EMAILS, else ADMIN_EMAILS), never to the visitor; replying goes to the
 * visitor's email when they gave one. What the visitor typed is shown as plain text on single lines. */
export function brandHouseAlert(e: BrandHouseEnquiry, to: string[], crmUrl: string, repeat = false): { to: string[]; subject: string; text: string; replyTo?: string } | null {
  if (!to.length) return null;
  const one = (v: string, max = 200) => v.replace(/\s+/g, ' ').trim().slice(0, max);
  const rows: [string, string][] = [
    ['Interested in', e.interest],
    ['Name', one(e.name, 80)],
    ['Brand or company', one(e.brand, 120)],
    ['WhatsApp or phone', e.phone],
    ['Email', e.email],
    ['Team size', e.team ? String(e.team) : ''],
    ['Location', e.location],
    ['Start', e.start],
    ['Can offer other members', one(e.offer, 300)],
    ['Message', one(e.message, 600)],
  ];
  const text = [
    `New SIXXAB Brand House enquiry from ${one(e.name, 80)}.`,
    repeat ? 'This person has written before, so it was added to their existing deal.' : '',
    '',
    ...rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    '',
    `It is in your CRM on the SIXXAB Brands line: ${crmUrl}`,
    'They agreed on the page to be contacted about Brand House.',
    '',
    e.email ? 'You get this email because your address is a SIXXAB admin. Replying goes to the visitor.' : 'You get this email because your address is a SIXXAB admin. They left no email, so reply on WhatsApp or phone.',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
  return { to, subject: `Brand House enquiry: ${one(e.name, 60)} (${e.interest})`, text, ...(e.email ? { replyTo: e.email } : {}) };
}
