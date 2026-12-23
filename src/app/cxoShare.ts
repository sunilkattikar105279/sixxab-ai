// Share links for the CxO Network's public pages. Plain share URLs only: no third-party scripts, pixels or trackers.
// Every link carries utm_source / utm_medium / utm_campaign so an application can record which channel brought it.
// Sunil's own posts use medium "social"; visitors' share buttons use medium "share", so the two can be told apart.
// The page titles and descriptions here are also the social preview cards (scripts/build.mjs reads them).

export const CXO_SITE = 'https://cxo.sixxab.com';
export const CAMPAIGN = 'cxo_pilot';

export type SharePage = 'network' | 'apply' | 'partners' | 'doors';
export const SHARE_PAGE_KEYS: SharePage[] = ['network', 'doors', 'apply', 'partners'];

export interface SharePageInfo {
  /** The short path on cxo.sixxab.com. */
  path: string;
  /** Where the page's HTML lives in the build (sixxab.ai/cxo/...). */
  file: string;
  label: string;
  title: string;
  description: string;
  /** The words that go with the link on WhatsApp and X. */
  text: string;
  /** The picture behind the preview card (content/media). */
  image: string;
  og: string;
  /** The words drawn on the preview picture. */
  cardTitle: string;
  cardLine: string;
}

export const SHARE_PAGES: Record<SharePage, SharePageInfo> = {
  network: {
    path: '/', file: '/cxo', label: 'The network (landing page)',
    title: 'SIXXAB CxO Network: leadership on demand, powered by AI agents',
    description: 'Free to join the pilot. Experienced leaders and emerging talent delivering AI projects for growing businesses, with SIXXAB bringing the clients and the AI agents.',
    text: 'The SIXXAB CxO Network pilot is free to join: experienced leaders and emerging talent delivering AI projects for growing businesses, with AI agents on every team.',
    image: 'partner-certification.webp', og: '/og/cxo-network-free.jpg',
    cardTitle: 'Leadership on demand, powered by AI agents', cardLine: 'Free to join the pilot: 10 founding seats for leaders and talent',
  },
  apply: {
    path: '/apply', file: '/cxo/apply', label: 'Apply as a member',
    title: 'Apply free to the SIXXAB CxO Network pilot',
    description: 'Free to apply, free to join, and Foundation certification free for the 10 founding members. Deliver AI projects with AI agents on your team, paid in USD or INR.',
    text: 'The SIXXAB CxO Network pilot is open and free to apply: 10 founding seats for experienced leaders and emerging talent, with Foundation certification free.',
    image: 'how-boardroom.webp', og: '/og/cxo-apply-free.jpg',
    cardTitle: 'Apply free to the CxO Network pilot', cardLine: '10 founding seats. Free Foundation certification. Paid in USD or INR.',
  },
  doors: {
    path: '/doors', file: '/cxo/doors', label: 'Pick your door (all ages and skills)',
    title: 'Pick your door: the SIXXAB CxO Network is open to every age and skill',
    description: 'Eight free doors for graduates, laid-off professionals, people returning after a break, seniors, freelancers, small-town talent and business owners. Take the free AI Skill Check and find yours.',
    text: 'The SIXXAB CxO Network now has a free door for every age and skill: graduates, professionals between roles, returners, seniors, freelancers and business owners. Take the free AI Skill Check:',
    image: 'team-functions.webp', og: '/og/cxo-doors.jpg',
    cardTitle: 'Pick your door. Free for every age and skill.', cardLine: 'Take the free AI Skill Check and find your way to paid work',
  },
  partners: {
    path: '/partners', file: '/cxo/partners', label: 'Partner program',
    title: 'Become a SIXXAB CxO Network partner',
    description: 'Bring clients, build your own pod of members and, once certified, run your own business on sixxab.ai with SIXXAB\'s AI agents behind it.',
    text: 'The SIXXAB CxO Network partner program: bring clients, build a pod, and grow your own business on sixxab.ai with AI agents behind you.',
    image: 'team-scale.webp', og: '/og/cxo-partners.jpg',
    cardTitle: 'Become a CxO Network partner', cardLine: 'Bring clients, build a pod and run your own business on sixxab.ai',
  },
};

export const PLATFORMS = ['linkedin', 'whatsapp', 'x', 'facebook'] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_LABEL: Record<Platform | 'copy' | 'email', string> = { linkedin: 'LinkedIn', whatsapp: 'WhatsApp', x: 'X', facebook: 'Facebook', copy: 'Copy link', email: 'Email' };

/** The page's short link with its channel tags, e.g. https://cxo.sixxab.com/apply?utm_source=linkedin&utm_medium=social&utm_campaign=cxo_pilot */
export function taggedUrl(page: SharePage, source: string, medium: 'social' | 'share' = 'social'): string {
  const q = new URLSearchParams({ utm_source: source, utm_medium: medium, utm_campaign: CAMPAIGN });
  return `${CXO_SITE}${SHARE_PAGES[page].path}?${q.toString()}`;
}

/** The platform's own "share this link" address, opened in a new tab. Nothing loads from the platform until it's clicked. */
export function shareUrl(platform: Platform, page: SharePage, medium: 'social' | 'share' = 'share'): string {
  const url = taggedUrl(page, platform, medium);
  const text = SHARE_PAGES[page].text;
  const e = encodeURIComponent;
  switch (platform) {
    case 'linkedin': return `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}`;
    case 'whatsapp': return `https://wa.me/?text=${e(`${text} ${url}`)}`;
    case 'x': return `https://twitter.com/intent/tweet?text=${e(text)}&url=${e(url)}`;
    case 'facebook': return `https://www.facebook.com/sharer/sharer.php?u=${e(url)}`;
  }
}

/** Which public page a path is: /apply and /cxo/apply, /partners and /cxo/partners, anything else is the landing page. */
export function pageFromPath(pathname: string): SharePage {
  const p = pathname.replace(/\/+$/, '');
  if (p === '/apply' || p === '/cxo/apply') return 'apply';
  if (p === '/partners' || p === '/cxo/partners') return 'partners';
  if (p === '/doors' || p === '/cxo/doors') return 'doors';
  return 'network';
}

export interface Ref { source: string; medium: string; campaign: string; page: string }

const REFERRERS: [RegExp, string][] = [
  [/(^|\.)linkedin\.com$|(^|\.)lnkd\.in$/, 'linkedin'],
  [/(^|\.)facebook\.com$|(^|\.)fb\.com$|(^|\.)fb\.me$/, 'facebook'],
  [/(^|\.)t\.co$|(^|\.)x\.com$|(^|\.)twitter\.com$/, 'x'],
  [/(^|\.)whatsapp\.com$|(^|\.)wa\.me$/, 'whatsapp'],
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)google\.[a-z.]+$/, 'google'],
];

/**
 * The channel a visit came from: the link's utm tags, or else a known social site in the referrer. Returns null for a
 * direct visit. Only these short labels are kept; nothing that identifies the visitor.
 */
export function refFromVisit(search: string, referrer: string, pathname: string): Ref | null {
  const q = new URLSearchParams(search);
  const page = pageFromPath(pathname);
  const clip = (v: string | null) => String(v ?? '').trim().toLowerCase().replace(/[^a-z0-9_.-]+/g, '_').slice(0, 40);
  const source = clip(q.get('utm_source'));
  if (source) return { source, medium: clip(q.get('utm_medium')), campaign: clip(q.get('utm_campaign')), page };
  let host = '';
  try { host = referrer ? new URL(referrer).hostname.toLowerCase() : ''; } catch { host = ''; }
  const hit = host ? REFERRERS.find(([re]) => re.test(host)) : undefined;
  return hit ? { source: hit[1], medium: 'referral', campaign: '', page } : null;
}

const REF_KEY = 'cxo.ref';
const INTENT_KEY = 'cxo.intent';

const safe = <T,>(fn: () => T, dflt: T): T => { try { return fn(); } catch { return dflt; } };

/** Keeps the newest tagged visit in this browser so the application, after sign-in, can say which channel brought it. */
export function rememberVisit(): void {
  if (typeof window === 'undefined') return;
  const ref = refFromVisit(location.search, document.referrer, location.pathname);
  if (ref) safe(() => localStorage.setItem(REF_KEY, JSON.stringify({ ...ref, at: new Date().toISOString() })), undefined);
}

export function storedRef(): Ref | null {
  if (typeof window === 'undefined') return null;
  return safe(() => {
    const r = JSON.parse(localStorage.getItem(REF_KEY) ?? 'null');
    return r && typeof r.source === 'string' ? { source: r.source, medium: r.medium ?? '', campaign: r.campaign ?? '', page: r.page ?? '' } : null;
  }, null);
}

const DOOR_KEY = 'cxo.door';
const CHECK_KEY = 'cxo.check';

/** The door a visitor picked on /doors, kept in this browser until they apply. Young Explorers is never kept. */
export function setDoor(door: string): void {
  if (typeof window !== 'undefined' && door !== 'explorers') safe(() => localStorage.setItem(DOOR_KEY, door), undefined);
}
export function storedDoor(): string {
  return typeof window === 'undefined' ? '' : safe(() => localStorage.getItem(DOOR_KEY) ?? '', '');
}
/** The AI Skill Check score, kept in this browser only so the application form can offer to add it. */
export function setCheckScore(score: number): void {
  if (typeof window !== 'undefined') safe(() => localStorage.setItem(CHECK_KEY, String(score)), undefined);
}
export function storedCheckScore(): number | null {
  if (typeof window === 'undefined') return null;
  return safe(() => { const v = localStorage.getItem(CHECK_KEY); return v === null ? null : Number(v); }, null);
}
export function forgetCheck(): void {
  if (typeof window !== 'undefined') safe(() => { localStorage.removeItem(CHECK_KEY); localStorage.removeItem(DOOR_KEY); }, undefined);
}

export function setPartnerIntent(): void {
  if (typeof window !== 'undefined') safe(() => localStorage.setItem(INTENT_KEY, 'partner'), undefined);
}

export function hasPartnerIntent(): boolean {
  return typeof window !== 'undefined' && safe(() => localStorage.getItem(INTENT_KEY) === 'partner', false);
}

/** Applicants by channel, most first; "Direct" when no tag or known referrer came with the application. */
export function applicantsByChannel(members: { ref?: Ref | null; partnerInterest?: boolean }[]): { source: string; count: number; partners: number }[] {
  const out = new Map<string, { source: string; count: number; partners: number }>();
  for (const m of members) {
    const key = m.ref?.source || 'direct';
    const row = out.get(key) ?? { source: key, count: 0, partners: 0 };
    row.count++;
    if (m.partnerInterest) row.partners++;
    out.set(key, row);
  }
  return [...out.values()].sort((a, b) => b.count - a.count || a.source.localeCompare(b.source));
}

export const channelLabel = (s: string) => (PLATFORM_LABEL as Record<string, string>)[s] ?? (s === 'direct' ? 'Direct or unknown' : s.replace(/^./, (c) => c.toUpperCase()));
