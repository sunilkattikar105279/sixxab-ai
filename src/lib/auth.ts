// Browser auth over Supabase's REST API: email one-time code or magic link, and SMS one-time code.
export interface PublicConfig {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  bookingUrl: string | null;
  contactEmail: string;
  /** Public phone and WhatsApp numbers for the landing page's contact section, when set (CONTACT_PHONE, CONTACT_WHATSAPP). */
  contactPhone?: string | null;
  contactWhatsapp?: string | null;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch seconds
  user: { id: string; email?: string; phone?: string };
}

const KEY = 'sixxab.session';
let configPromise: Promise<PublicConfig> | null = null;

export function getConfig(): Promise<PublicConfig> {
  configPromise ??= fetch('/api/config', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('config'))))
    .catch(() => ({ supabaseUrl: null, supabaseAnonKey: null, bookingUrl: null, contactEmail: 'support@sunilkattikar.com' }));
  return configPromise;
}

function save(s: Session | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked (private mode); the session then lasts for this page only.
  }
  memory = s;
}
let memory: Session | null = null;

function load(): Session | null {
  if (memory) return memory;
  try {
    const raw = localStorage.getItem(KEY);
    memory = raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    memory = null;
  }
  return memory;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number;
  user: { id: string; email?: string; phone?: string };
}

const toSession = (t: TokenResponse): Session => ({
  accessToken: t.access_token,
  refreshToken: t.refresh_token,
  expiresAt: t.expires_at ?? Math.floor(Date.now() / 1000) + t.expires_in,
  user: { id: t.user.id, email: t.user.email || undefined, phone: t.user.phone || undefined },
});

async function authCall<T>(path: string, body: unknown, token?: string): Promise<T> {
  const cfg = await getConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) throw new Error('Sign-in is not switched on yet. Please book a call instead.');
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: cfg.supabaseAnonKey, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data: Record<string, string> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error('Sign-in is temporarily unavailable. Please try again shortly or book a call.');
  }
  if (!res.ok) throw new Error(friendly(res.status, data));
  return data as T;
}

function friendly(status: number, data: { msg?: string; error_description?: string; message?: string }): string {
  const raw = data.msg || data.error_description || data.message || '';
  if (status === 429) return 'Too many attempts. Please wait a minute and try again.';
  if (/expired|invalid/i.test(raw)) return 'That code is wrong or has expired. Request a new one.';
  if (/phone/i.test(raw) && /provider|disabled/i.test(raw)) return 'Mobile sign-in is not switched on yet. Please use email.';
  return raw || 'Something went wrong. Please try again.';
}

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

/** Builds an E.164 number from a country code and a local number; null if it does not look valid. */
export function toE164(countryCode: string, local: string): string | null {
  const digits = local.replace(/\D/g, '').replace(/^0+/, '');
  const cc = countryCode.replace(/\D/g, '');
  const full = `+${cc}${digits}`;
  return /^\+\d{8,15}$/.test(full) && digits.length >= 6 ? full : null;
}

export async function sendEmailCode(email: string): Promise<void> {
  const redirect = encodeURIComponent(`${location.origin}${magicLinkPath(location.search)}`);
  const to = email.trim().toLowerCase();
  await authCall(`otp?redirect_to=${redirect}`, { email: to, create_user: true });
  remember(to);
}

export async function verifyEmailCode(email: string, code: string): Promise<Session> {
  const t = await authCall<TokenResponse>('verify', { type: 'email', email: email.trim().toLowerCase(), token: code.trim() });
  const s = toSession(t);
  save(s);
  remember(null);
  return s;
}

export async function sendSmsCode(phone: string): Promise<void> {
  await authCall('otp', { phone, create_user: true });
}

export async function verifySmsCode(phone: string, code: string): Promise<Session> {
  const t = await authCall<TokenResponse>('verify', { type: 'sms', phone, token: code.trim() });
  const s = toSession(t);
  save(s);
  remember(null);
  return s;
}

// The email this browser last asked a link for. A link is honoured only for that account: otherwise anyone could send a
// link to their own account and have a person work inside it without noticing.
const ASKED = 'sixxab.asked';
const REFUSED = 'sixxab.linkrefused';
const ASKED_MS = 24 * 60 * 60 * 1000;

function remember(email: string | null) {
  try {
    if (email) localStorage.setItem(ASKED, JSON.stringify({ email, at: Date.now() }));
    else localStorage.removeItem(ASKED);
  } catch {
    // Storage is blocked: the link will not work here, the typed code still does.
  }
}
function askedEmail(): string | null {
  try {
    const a = JSON.parse(localStorage.getItem(ASKED) ?? 'null') as { email?: unknown; at?: unknown } | null;
    const age = Date.now() - Number(a?.at);
    if (typeof a?.email === 'string' && age >= 0 && age < ASKED_MS) return a.email;
    if (a) remember(null); // too old to use, so do not keep the address
    return null;
  } catch {
    return null;
  }
}
function refuse(): null {
  try {
    if (!load()) sessionStorage.setItem(REFUSED, '1');
  } catch {
    // Only the explanation on the sign-in page is lost.
  }
  return null;
}
/** True once after a link was refused here, so the sign-in page can explain. */
export function linkWasRefused(): boolean {
  try {
    const was = sessionStorage.getItem(REFUSED) === '1';
    sessionStorage.removeItem(REFUSED);
    return was;
  } catch {
    return false;
  }
}

/** Picks up a session from a magic-link redirect (#access_token=…) and cleans the URL. Only for the account this browser asked for. */
export async function sessionFromRedirect(): Promise<Session | null> {
  if (!location.hash.includes('access_token=')) return null;
  const p = new URLSearchParams(location.hash.slice(1));
  const access = p.get('access_token');
  const refresh = p.get('refresh_token');
  history.replaceState(null, '', location.pathname + location.search);
  if (!access || !refresh) return null;
  const asked = askedEmail();
  if (!asked) return refuse();
  const cfg = await getConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) return null;
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/user`, { headers: { apikey: cfg.supabaseAnonKey, authorization: `Bearer ${access}` } });
  if (!res.ok) return refuse();
  const user = (await res.json()) as TokenResponse['user'];
  if (user.email?.toLowerCase() !== asked) return refuse();
  remember(null);
  const s: Session = { accessToken: access, refreshToken: refresh, expiresAt: Number(p.get('expires_at')) || Math.floor(Date.now() / 1000) + Number(p.get('expires_in') || 3600), user: { id: user.id, email: user.email || undefined, phone: user.phone || undefined } };
  save(s);
  return s;
}

export async function getSession(): Promise<Session | null> {
  const s = load();
  if (!s) return null;
  if (s.expiresAt - 60 > Date.now() / 1000) return s;
  try {
    const t = await authCall<TokenResponse>('token?grant_type=refresh_token', { refresh_token: s.refreshToken });
    const next = toSession(t);
    save(next);
    return next;
  } catch {
    save(null);
    return null;
  }
}

export async function signOut(): Promise<void> {
  const s = load();
  save(null);
  remember(null);
  if (s) {
    try {
      await authCall('logout', {}, s.accessToken);
    } catch {
      // Local sign-out already happened; server-side revoke is best effort.
    }
  }
}

/** Calls a SIXXAB API route with the user's token. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const s = await getSession();
  if (!s) throw new Error('Please sign in again');
  const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json', authorization: `Bearer ${s.accessToken}`, ...(init.headers ?? {}) } });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const JOURNEY_HEADS = ['start', 'scale', 'run'] as const;

/** Where to go after sign-in. Only the three journey heads, the marketing app, the CxO Network and SIXXAB School are honoured, so
 * ?next can never redirect off-site. */
export function afterSignInPath(search: string): string {
  const q = new URLSearchParams(search);
  const next = q.get('next');
  // Brand founders (sign-ups from the brands pages, or next=brands) land on the SIXXAB Brands dashboard.
  if (next === 'brands' || q.get('from') === 'brands') return '/brands/app';
  if (next === 'marketing') return '/marketing';
  if (next === 'cxo') return '/cxo';
  if (next === 'school') return '/school';
  // The Free AI Business Audit and the pricing page send next=trial: open the Business OS tab to start the 14-day trial.
  if (next === 'trial') {
    // A partner's invitation (/join/<code>) carries its code; the Business OS tab asks the owner to confirm joining.
    const partner = (q.get('partner') ?? '').toUpperCase();
    return /^[A-Z0-9]{6,12}$/.test(partner) ? `/app?tab=os&partner=${partner}` : '/app?tab=os';
  }
  return next && (JOURNEY_HEADS as readonly string[]).includes(next) ? `/app?journey=${next}` : '/app';
}

/** Where an emailed sign-in link lands. Links always land on /app (the redirect address sign-in allows); the
 * workspace then forwards ?go=marketing, ?go=cxo and ?go=brands to their apps. */
export function magicLinkPath(search: string): string {
  const path = afterSignInPath(search);
  return path === '/marketing' ? '/app?go=marketing' : path === '/cxo' ? '/app?go=cxo' : path === '/school' ? '/app?go=school' : path === '/brands/app' ? '/app?go=brands' : path;
}

/** The closed sector pages send early-access sign-ups here with ?from=<sector>; the card then names that platform
 * instead of SIXXAB AI. The account is the same free sixxab.ai account, and the platform itself stays closed. */
export const EARLY_ACCESS: Record<string, string> = { bazaar: 'SIXXAB Bazaar', agri: 'SIXXAB Agri', finserv: 'SIXXAB Finserv', health: 'SIXXAB Health',
  energy: 'SIXXAB Energy', labs: 'SIXXAB Labs', freight: 'SIXXAB Freight', skills: 'SIXXAB Skills', kitchens: 'SIXXAB Kitchens', junction: 'SIXXAB Junction' };
export function earlyAccessFor(search: string): { id: string; name: string } | null {
  const id = new URLSearchParams(search).get('from') ?? '';
  return Object.hasOwn(EARLY_ACCESS, id) ? { id, name: EARLY_ACCESS[id] } : null;
}
