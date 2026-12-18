// Carries the brands page onboarding answers through sign-up. The brands page links to
// /login?next=start&from=brands&cat=…&stage=…&budget=…&mkt=…&idea=…; the login page keeps them in this browser
// until the workspace saves them to the account. No contact details travel this way.
const KEY = 'sixxab.brandStart';
const MAX_AGE_MS = 14 * 24 * 3600 * 1000;
const PARAMS: [string, string][] = [['cat', 'category'], ['stage', 'stage'], ['budget', 'budget'], ['mkt', 'markets'], ['idea', 'idea']];
const PLAN_KEY = 'sixxab.brandPlan';
const PAGE_KEY = 'sixxab.brandPage';
/** The two brands pages in the page test: the light startup page and the full page. */
export const BRAND_PAGES = ['start', 'full'] as const;
export type BrandPage = (typeof BRAND_PAGES)[number];
const PLAN_IDS = ['brand-store', 'brand-store-yearly', 'brand-pro', 'brand-pro-yearly'];

export type BrandStartDraft = Record<string, string>;

export function brandStartFromSearch(search: string): BrandStartDraft | null {
  const q = new URLSearchParams(search);
  if (q.get('from') !== 'brands') return null;
  const out: BrandStartDraft = {};
  for (const [p, k] of PARAMS) {
    const v = (q.get(p) ?? '').trim().slice(0, 300);
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

/** The paid plan picked on the brands page (?plan=brand-store|brand-pro, optionally -yearly), if any. */
export function brandPlanFromSearch(search: string): string | null {
  const q = new URLSearchParams(search);
  const plan = q.get('plan') ?? '';
  return q.get('from') === 'brands' && PLAN_IDS.includes(plan) ? plan : null;
}

/** Which brands page sent this visitor to sign up (?from=brands&v=start|full), for counting sign-ups per page. */
export function brandPageFromSearch(search: string): BrandPage | null {
  const q = new URLSearchParams(search);
  const v = q.get('v') ?? '';
  return q.get('from') === 'brands' && (BRAND_PAGES as readonly string[]).includes(v) ? (v as BrandPage) : null;
}

export function stashBrandStart(search: string): void {
  const page = brandPageFromSearch(search);
  if (page) { try { localStorage.setItem(PAGE_KEY, JSON.stringify({ page, at: Date.now() })); } catch { /* storage blocked */ } }
  const plan = brandPlanFromSearch(search);
  if (plan) { try { localStorage.setItem(PLAN_KEY, JSON.stringify({ plan, at: Date.now() })); } catch { /* storage blocked */ } }
  const b = brandStartFromSearch(search);
  if (!b) return;
  try { localStorage.setItem(KEY, JSON.stringify({ b, at: Date.now() })); } catch { /* storage blocked: nothing carried */ }
}

export function takeBrandStart(): BrandStartDraft | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const { b, at } = JSON.parse(raw) as { b?: BrandStartDraft; at?: number };
    if (!b || typeof at !== 'number' || Date.now() - at > MAX_AGE_MS) { localStorage.removeItem(KEY); return null; }
    return b;
  } catch { return null; }
}

export function clearBrandStart(): void {
  try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}

/** The plan picked on the brands page, kept for 14 days so the workspace can open its checkout. */
export function pickedBrandPlan(): string | null {
  try {
    const raw = localStorage.getItem(PLAN_KEY);
    if (!raw) return null;
    const { plan, at } = JSON.parse(raw) as { plan?: string; at?: number };
    if (!plan || !PLAN_IDS.includes(plan) || typeof at !== 'number' || Date.now() - at > MAX_AGE_MS) { localStorage.removeItem(PLAN_KEY); return null; }
    return plan;
  } catch { return null; }
}

export function clearPickedBrandPlan(): void {
  try { localStorage.removeItem(PLAN_KEY); } catch { /* nothing to clear */ }
}

/** The brands page this browser signed up from, kept for 14 days until the workspace records it once. */
export function takeBrandPage(): BrandPage | null {
  try {
    const raw = localStorage.getItem(PAGE_KEY);
    if (!raw) return null;
    const { page, at } = JSON.parse(raw) as { page?: string; at?: number };
    if (!page || !(BRAND_PAGES as readonly string[]).includes(page) || typeof at !== 'number' || Date.now() - at > MAX_AGE_MS) { localStorage.removeItem(PAGE_KEY); return null; }
    return page as BrandPage;
  } catch { return null; }
}

export function clearBrandPage(): void {
  try { localStorage.removeItem(PAGE_KEY); } catch { /* nothing to clear */ }
}
