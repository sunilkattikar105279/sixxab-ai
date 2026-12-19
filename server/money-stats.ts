// Counts from the SIXXAB Money app's own database (money.sixxab.com), for the live dashboard. Counts only: no member's
// name, email or anything else leaves that database. It reads MONEY_SUPABASE_URL and MONEY_SUPABASE_SERVICE_ROLE_KEY;
// without them it tries this platform's own database, in case both apps share one. When neither has the Money tables,
// the answer is null and the dashboard says the Money database isn't connected.
import type { MoneyStats } from '../core/pulse.js';
import { isLegacyJwt } from '../core/supabase-store.js';

type Env = Record<string, string | undefined>;

async function count(url: string, key: string, path: string, fetchImpl: typeof fetch): Promise<number | null> {
  const res = await fetchImpl(`${url}/rest/v1/${path}${path.includes('?') ? '&' : '?'}select=*&limit=1`, {
    method: 'HEAD',
    headers: { apikey: key, ...(isLegacyJwt(key) ? { authorization: `Bearer ${key}` } : {}), prefer: 'count=exact' },
  });
  if (!res.ok) return null;
  const n = Number((res.headers.get('content-range') ?? '').split('/')[1]);
  return Number.isFinite(n) ? n : null;
}

export async function moneyStats(env: Env, now = Date.now(), fetchImpl: typeof fetch = fetch): Promise<MoneyStats | null> {
  const own = env.MONEY_SUPABASE_URL?.trim() && env.MONEY_SUPABASE_SERVICE_ROLE_KEY?.trim();
  const url = (own ? env.MONEY_SUPABASE_URL : env.SUPABASE_URL)?.trim().replace(/\/$/, '');
  const key = (own ? env.MONEY_SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!url || !key) return null;
  try {
    // join_requests is the Money app's own table: if it isn't there, this isn't the Money database.
    const joinRequests = await count(url, key, 'join_requests', fetchImpl);
    if (joinRequests === null) return null;
    const week = encodeURIComponent(new Date(now - 7 * 86_400_000).toISOString());
    const [members, newMembers7, founding, waiting, joined, briefs7] = await Promise.all([
      count(url, key, 'profiles', fetchImpl),
      count(url, key, `profiles?created_at=gte.${week}`, fetchImpl),
      count(url, key, 'profiles?founding_number=not.is.null', fetchImpl),
      count(url, key, 'join_requests?status=eq.requested', fetchImpl),
      count(url, key, 'join_requests?status=eq.joined', fetchImpl),
      count(url, key, `briefs?created_at=gte.${week}`, fetchImpl),
    ]);
    return { members: members ?? 0, newMembers7: newMembers7 ?? 0, founding: founding ?? 0, joinRequests, waiting: waiting ?? 0, joined: joined ?? 0, briefs7: briefs7 ?? 0 };
  } catch {
    return null;
  }
}
