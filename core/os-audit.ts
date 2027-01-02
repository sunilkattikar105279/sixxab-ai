// The Free AI Business Audit (the first inbound offer) and the Missed-Call Calculator.
// A visitor enters their website; the server reads the one public home page (safely: public hosts only, ports 80/443,
// at most 3 redirects, a size and time cap) and scores six areas from what the page itself shows. Nothing is guessed:
// a check is "found" only when the page's HTML shows it, and the report says what one page read cannot measure.
// Dollar figures come only from the visitor's own numbers (calls a week, average job value) with the assumptions shown.
export const AUDIT_LIMITS = { bytes: 600_000, timeoutMs: 8_000, redirects: 3 };

/** Assumptions for the Missed-Call Calculator, shown to the visitor and changeable there. */
export const CALL_ASSUMPTIONS = { missedShare: 0.25, bookShare: 0.35, weeksPerMonth: 4.33 };

export interface CallInputs { callsPerWeek: number; avgJobValue: number; missedShare?: number; bookShare?: number }
export interface CallLoss { missedPerMonth: number; lostJobsPerMonth: number; lostPerMonth: number; lostPerYear: number; missedShare: number; bookShare: number }

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Monthly revenue lost to missed calls, from the visitor's numbers and the stated assumptions. */
export function missedCallLoss(i: CallInputs): CallLoss {
  const calls = clamp(Number(i.callsPerWeek) || 0, 0, 10_000);
  const value = clamp(Number(i.avgJobValue) || 0, 0, 10_000_000);
  const missedShare = clamp(i.missedShare ?? CALL_ASSUMPTIONS.missedShare, 0, 1);
  const bookShare = clamp(i.bookShare ?? CALL_ASSUMPTIONS.bookShare, 0, 1);
  const missedPerMonth = Math.round(calls * CALL_ASSUMPTIONS.weeksPerMonth * missedShare);
  const lostJobsPerMonth = Math.round(calls * CALL_ASSUMPTIONS.weeksPerMonth * missedShare * bookShare * 10) / 10;
  const lostPerMonth = Math.round(calls * CALL_ASSUMPTIONS.weeksPerMonth * missedShare * bookShare * value);
  return { missedPerMonth, lostJobsPerMonth, lostPerMonth, lostPerYear: lostPerMonth * 12, missedShare, bookShare };
}

// ---------- Safe fetching of a visitor's website ----------

export class AuditUrlError extends Error {}

/** Turns what the visitor typed into a public http(s) URL, or throws with a plain reason. */
export function normalizeSite(raw: string): URL {
  let v = String(raw ?? '').trim();
  if (!v || v.length > 300) throw new AuditUrlError('Please enter your website address, like yourbusiness.com');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = `https://${v}`;
  let u: URL;
  try { u = new URL(v); } catch { throw new AuditUrlError('That doesn\'t look like a website address'); }
  checkUrlShape(u);
  u.hash = '';
  return u;
}

function checkUrlShape(u: URL): void {
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new AuditUrlError('Only http and https websites can be checked');
  if (u.username || u.password) throw new AuditUrlError('Please enter the address without a login');
  if (u.port && u.port !== '80' && u.port !== '443') throw new AuditUrlError('Please enter the public address of your website');
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || isIpLiteral(host) || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|example|invalid|onion)$/.test(host)) {
    throw new AuditUrlError('Please enter the public address of your website');
  }
}

const isIpLiteral = (h: string) => /^\d+(\.\d+){3}$/.test(h) || h.startsWith('[') || h.includes(':') || /^0x[0-9a-f]+$/i.test(h) || /^\d+$/.test(h);

/** Expands an IPv6 address (with or without an embedded IPv4 tail) to its 8 groups, or null. */
function ipv6Groups(ip: string): number[] | null {
  let a = ip.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  const v4 = a.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const b = v4.slice(1).map(Number);
    if (b.some((x) => x > 255)) return null;
    a = `${a.slice(0, a.length - v4[0].length)}${((b[0] << 8) | b[1]).toString(16)}:${((b[2] << 8) | b[3]).toString(16)}`;
  }
  const halves = a.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const parts = [...head, ...Array(fill).fill('0'), ...tail];
  if (parts.length !== 8 || parts.some((p) => !/^[0-9a-f]{1,4}$/.test(p))) return null;
  return parts.map((p) => parseInt(p, 16));
}

/** True for any address that is not on the public internet (loopback, private, link-local, metadata, multicast…). */
export function isPrivateAddress(ip: string): boolean {
  const v4 = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [x, y] = [Number(v4[1]), Number(v4[2])];
    if ([x, y, Number(v4[3]), Number(v4[4])].some((n) => n > 255)) return true;
    return x === 0 || x === 10 || x === 127 || x >= 224 || (x === 100 && y >= 64 && y <= 127) || (x === 169 && y === 254) ||
      (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || (x === 192 && y === 0) || (x === 198 && (y === 18 || y === 19));
  }
  // IPv6: only global unicast (2000::/3) counts as public, less 6to4, Teredo and documentation ranges. Every
  // IPv4-mapped, compatible, NAT64, unique-local, site-local and link-local form is refused.
  const g = ipv6Groups(ip);
  if (!g) return true;
  if ((g[0] & 0xe000) !== 0x2000) return true;
  return g[0] === 0x2002 || (g[0] === 0x2001 && (g[1] === 0 || g[1] === 0xdb8));
}

export type Resolve = (host: string) => Promise<string[]>;

export interface FetchedSite { finalUrl: string; https: boolean; status: number; ms: number; bytes: number; html: string }

/** Reads one public page with every hop checked against private addresses. */
export async function fetchSite(start: URL, resolve: Resolve, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): Promise<FetchedSite> {
  let url = start;
  const t0 = now();
  for (let hop = 0; hop <= AUDIT_LIMITS.redirects; hop++) {
    checkUrlShape(url);
    const ips = await resolve(url.hostname).catch(() => [] as string[]);
    if (!ips.length) throw new AuditUrlError('We couldn\'t find that website. Please check the address.');
    if (ips.some(isPrivateAddress)) throw new AuditUrlError('Please enter the public address of your website');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), AUDIT_LIMITS.timeoutMs);
    let res: Response;
    try {
      res = await fetchImpl(url.toString(), { redirect: 'manual', signal: ctrl.signal, headers: { 'user-agent': 'SIXXAB-Audit/1.0 (+https://sixxab.ai/audit)', accept: 'text/html,*/*;q=0.5' } });
    } catch (e) {
      clearTimeout(timer);
      if (e instanceof AuditUrlError) throw e;
      console.error('audit connect failed', url.hostname, e instanceof Error ? `${e.name}: ${e.message}` : e);
      throw new AuditUrlError('Your website didn\'t answer in time. Please try again.');
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      clearTimeout(timer);
      url = new URL(res.headers.get('location') as string, url);
      continue;
    }
    try {
      const html = await readCapped(res);
      return { finalUrl: url.toString(), https: url.protocol === 'https:', status: res.status, ms: now() - t0, bytes: html.length, html };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new AuditUrlError('Your website redirects too many times');
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  while (n < AUDIT_LIMITS.bytes) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value); n += value.length;
  }
  await reader.cancel().catch(() => undefined);
  const all = new Uint8Array(Math.min(n, AUDIT_LIMITS.bytes));
  let o = 0;
  for (const c of chunks) { const part = c.subarray(0, all.length - o); all.set(part, o); o += part.length; if (o >= all.length) break; }
  return new TextDecoder('utf-8', { fatal: false }).decode(all);
}

// ---------- Reading the page ----------

export interface Signals {
  https: boolean; fast: boolean; light: boolean; ok: boolean;
  title: boolean; description: boolean; h1: boolean; viewport: boolean; canonical: boolean; openGraph: boolean;
  localSchema: boolean; faqSchema: boolean; reviewSchema: boolean;
  phoneLink: boolean; emailLink: boolean; form: boolean; booking: boolean; chat: boolean; whatsapp: boolean;
  reviewsMentioned: boolean; reviewWidget: boolean;
  metaPixel: boolean; googleTag: boolean; textWithoutJs: boolean; socialLinks: boolean;
  title_text: string;
}


/** Removes <script> and <style> blocks with indexOf, in one pass (no regex backtracking on hostile pages). */
function stripBlocks(low: string): string {
  let out = '', i = 0;
  while (i < low.length) {
    const a = low.indexOf('<script', i), b = low.indexOf('<style', i);
    const at = a < 0 ? b : b < 0 ? a : Math.min(a, b);
    if (at < 0) { out += low.slice(i); break; }
    out += low.slice(i, at);
    const close = low.indexOf(at === a ? '</script' : '</style', at);
    if (close < 0) break;
    i = close + 8;
  }
  return out;
}

/** Each opening tag of one kind, found with indexOf and capped in length. */
function tags(low: string, name: string, max = 2_000): string[] {
  const out: string[] = [];
  let i = 0;
  while (out.length < 500) {
    const at = low.indexOf(`<${name}`, i);
    if (at < 0) break;
    const end = low.indexOf('>', at);
    if (end < 0) break;
    out.push(low.slice(at, Math.min(end + 1, at + max)));
    i = end + 1;
  }
  return out;
}

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s{0,3}=\\s{0,3}["']([^"']{0,1000})["']`))?.[1] ?? '';

export function readSignals(site: Pick<FetchedSite, 'https' | 'ms' | 'bytes' | 'status' | 'html'>): Signals {
  const h = site.html.slice(0, AUDIT_LIMITS.bytes);
  const low = h.toLowerCase();
  const text = stripBlocks(low).replace(/<[^>]{0,2000}>/g, ' ').replace(/\s+/g, ' ');
  const metas = tags(low, 'meta');
  const meta = (key: string, val: string) => metas.filter((t) => attr(t, key) === val);
  const links = tags(low, 'link');
  const anchors = tags(low, 'a').map((t) => attr(t, 'href'));
  const scripts = tags(low, 'script');
  let ld = '';
  for (let i = 0, n = 0; n < 20; n++) {
    const at = low.indexOf('application/ld+json', i);
    if (at < 0) break;
    const open = low.indexOf('>', at), close = low.indexOf('</script', open);
    if (open < 0 || close < 0) break;
    ld += ' ' + low.slice(open + 1, Math.min(close, open + 50_000));
    i = close;
  }
  const ti = low.indexOf('<title'), te = low.indexOf('</title', ti);
  const title = ti >= 0 && te > ti ? h.slice(low.indexOf('>', ti) + 1, te).replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  const srcs = scripts.map((t) => attr(t, 'src')).join(' ') + ' ' + low.slice(0, 200_000);
  const any = (words: string[], hay: string) => words.some((w) => hay.includes(w));
  return {
    https: site.https, ok: site.status >= 200 && site.status < 400, fast: site.ms <= 2_500, light: site.bytes <= 400_000,
    title: title.length >= 10, title_text: title,
    description: meta('name', 'description').some((t) => attr(t, 'content').length >= 50),
    h1: low.includes('<h1'), viewport: meta('name', 'viewport').length > 0, canonical: links.some((t) => attr(t, 'rel') === 'canonical'),
    openGraph: meta('property', 'og:title').length > 0 || meta('property', 'og:image').length > 0,
    localSchema: /"@type"\s{0,3}:\s{0,3}"(localbusiness|[a-z]{0,30}(contractor|plumber|electrician|dentist|physician|medicalclinic|hvacbusiness|homeandconstructionbusiness|restaurant|store|realestateagent|legalservice|autorepair|professionalservice|financialservice|accountingservice|insuranceagency|travelagency))"/.test(ld),
    faqSchema: ld.includes('"faqpage"'), reviewSchema: ld.includes('"aggregaterating"') || ld.includes('"review"'),
    phoneLink: anchors.some((x) => x.startsWith('tel:')), emailLink: anchors.some((x) => x.startsWith('mailto:')), form: low.includes('<form'),
    booking: any(['calendly.com', 'cal.com/', 'acuityscheduling', 'squareup.com/appointments', 'setmore', 'housecallpro', 'servicetitan', 'jobber', 'zocdoc', 'booksy', 'vagaro', 'calendar.app.google', 'calendar.google.com/calendar/appointments', 'tidycal.com', 'youcanbook.me', 'hubspot.com/meetings', 'zcal.co', 'savvycal.com'], low)
      || anchors.some((x) => /\/(book(ing)?|appointments?\/book|schedule)([/?#]|$)/.test(x)) || /book (an|a|your)( free)?( [a-z-]{1,15}){0,2} (appointment|call|visit|service|demo|consultation)|schedule (an|a|your|online)/.test(text),
    chat: any(['intercom', 'drift.com', 'tawk.to', 'crisp.chat', 'livechat', 'zendesk', 'hs-scripts.com', 'tidio', 'podium', 'birdeye', 'leadconnector', 'gohighlevel', 'chatwidget', 'messenger', 'freshchat', 'olark', 'chatbase', 'botpress', 'landbot'], srcs) || scripts.some((t) => /\bsrc=["'][^"']{0,200}(helpdesk|livechat|chat-widget|chatbot)[^"']{0,80}\.js/.test(t)),
    whatsapp: any(['wa.me/', 'api.whatsapp.com', 'whatsapp'], low),
    reviewsMentioned: /\b(reviews?|testimonials?|rated|stars?)\b/.test(text),
    reviewWidget: any(['elfsight', 'trustindex', 'birdeye', 'podium', 'trustpilot', 'yotpo', 'reviews.io', 'grade.us', 'nicejob'], srcs),
    metaPixel: any(['connect.facebook.net', 'fbq('], low), googleTag: any(['googletagmanager.com', 'gtag(', 'google-analytics.com'], low),
    textWithoutJs: text.split(' ').filter((w) => w.length > 2).length >= 150,
    socialLinks: anchors.some((x) => /^https?:\/\/(www\.)?(facebook|instagram|linkedin|youtube|tiktok|x)\.com\//.test(x)),
  };
}

// ---------- Scoring ----------

export type AreaKey = 'capture' | 'speed' | 'reviews' | 'seo' | 'ads' | 'ai';
export interface Check { label: string; ok: boolean; fix: string }
export interface Area { key: AreaKey; label: string; score: number; checks: Check[]; agent: string; monthlyGap: number | null }
export interface AuditReport { site: string; title: string; score: number; grade: string; areas: Area[]; top: string[]; calls: CallLoss | null; cannotMeasure: string[] }

const c = (label: string, ok: boolean, fix: string): Check => ({ label, ok, fix });

const AREAS: Record<AreaKey, { label: string; agent: string; checks: (s: Signals) => Check[] }> = {
  capture: { label: 'Lead capture', agent: 'Front Desk', checks: (s) => [
    c('Tap-to-call phone link', s.phoneLink, 'Add a tap-to-call number at the top of every page'),
    c('Contact or quote form', s.form, 'Add a short quote form so visitors can ask after hours'),
    c('Email link', s.emailLink, 'Show an email address visitors can tap'),
    c('WhatsApp or text option', s.whatsapp, 'Offer WhatsApp or text for people who will not call'),
  ] },
  speed: { label: 'Speed to lead', agent: 'Speed-to-Lead', checks: (s) => [
    c('Online booking', s.booking, 'Let visitors book a time themselves'),
    c('Live chat or AI chat', s.chat, 'Answer website visitors in seconds with an AI chat'),
    c('Page loads quickly', s.fast, 'Speed up the first page load (under 2.5 seconds)'),
    c('Page is light', s.light, 'Shrink images and scripts on the home page'),
  ] },
  reviews: { label: 'Reviews and trust', agent: 'Reviews', checks: (s) => [
    c('Reviews or testimonials on the page', s.reviewsMentioned, 'Show recent customer reviews on the home page'),
    c('Live review widget', s.reviewWidget, 'Embed a review widget that updates itself'),
    c('Review stars in search (schema)', s.reviewSchema, 'Add review schema so stars can show in search'),
  ] },
  seo: { label: 'Search (SEO)', agent: 'Business Audit and Relaunch', checks: (s) => [
    c('Secure (https)', s.https, 'Turn on https for the whole site'),
    c('Clear page title', s.title, 'Write a title with your service and city'),
    c('Meta description', s.description, 'Add a 150-character description for search results'),
    c('One main heading', s.h1, 'Give the page one clear main heading'),
    c('Mobile-ready', s.viewport, 'Make the page mobile-friendly'),
    c('Local business schema', s.localSchema, 'Add LocalBusiness schema with name, address and phone'),
  ] },
  ads: { label: 'Ads and tracking', agent: 'Ads Agent', checks: (s) => [
    c('Google tag or Analytics', s.googleTag, 'Install Google Analytics or the Google tag to measure visits'),
    c('Meta pixel', s.metaPixel, 'Install the Meta pixel so ads can find people like your customers'),
    c('Share preview (Open Graph)', s.openGraph, 'Add a share image and title for social posts'),
  ] },
  ai: { label: 'AI readiness', agent: 'Business Audit and Relaunch', checks: (s) => [
    c('Readable without JavaScript', s.textWithoutJs, 'Put your main facts in plain page text AI assistants can read'),
    c('FAQ answers (schema)', s.faqSchema, 'Answer top customer questions in an FAQ with FAQ schema'),
    c('Canonical link', s.canonical, 'Add a canonical link so AI and search use one address'),
    c('Social profiles linked', s.socialLinks, 'Link your social profiles so AI can confirm who you are'),
  ] },
};

const CANNOT = [
  'Google Business Profile rating and review count',
  'Core Web Vitals (use PageSpeed Insights)',
  'Backlinks and search rankings',
  'How fast your team answers calls and forms in practice',
];

export function scoreAudit(site: string, s: Signals, calls: CallInputs | null): AuditReport {
  const loss = calls && calls.callsPerWeek > 0 && calls.avgJobValue > 0 ? missedCallLoss(calls) : null;
  const areas: Area[] = (Object.keys(AREAS) as AreaKey[]).map((key) => {
    const def = AREAS[key];
    const checks = def.checks(s);
    const score = Math.round((checks.filter((x) => x.ok).length / checks.length) * 10);
    // Only the missed-call money is ours to state; it belongs to capture and speed, split by how much each area misses.
    return { key, label: def.label, score, checks, agent: def.agent, monthlyGap: null };
  });
  if (loss) {
    const weak = areas.filter((a) => (a.key === 'capture' || a.key === 'speed'));
    const misses = weak.reduce((n, a) => n + (10 - a.score), 0);
    let left = loss.lostPerMonth;
    weak.forEach((a, i) => {
      a.monthlyGap = i === weak.length - 1 ? left : misses ? Math.round((loss.lostPerMonth * (10 - a.score)) / misses) : 0;
      left -= a.monthlyGap;
    });
  }
  const weights: Record<AreaKey, number> = { capture: 20, speed: 20, reviews: 15, seo: 20, ads: 10, ai: 15 };
  const score = Math.round(areas.reduce((n, a) => n + (a.score / 10) * weights[a.key], 0));
  const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F';
  const top = areas.flatMap((a) => a.checks.filter((x) => !x.ok).map((x) => ({ fix: x.fix, w: weights[a.key] / a.checks.length }))).sort((a, b) => b.w - a.w).slice(0, 3).map((x) => x.fix);
  return { site, title: s.title_text, score, grade, areas, top, calls: loss, cannotMeasure: CANNOT };
}

/** A short plain summary for the CRM note and the follow-up agent. */
export function auditSummary(r: AuditReport): string {
  const lines = [`Free AI Business Audit for ${r.site}: ${r.score}/100 (${r.grade}).`, ...r.areas.map((a) => `${a.label}: ${a.score}/10`)];
  if (r.top.length) lines.push(`Top fixes: ${r.top.join('; ')}.`);
  if (r.calls) lines.push(`Their numbers: about ${r.calls.missedPerMonth} missed calls a month, about ${r.calls.lostPerMonth} in lost jobs a month (their estimate inputs).`);
  return lines.join('\n');
}
