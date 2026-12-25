// SIXXAB Agri daily prices. data.gov.in refuses calls from outside India, so the pilot reads the public copy that the
// open vivekg7/mandi project refreshes from it several times a day. One file a crop, kept in memory between calls.
export class AgriFeedError extends Error {}
/** One market's price: the middle of the varieties it reported on its newest day, in rupees a quintal. */
export interface MarketPrice { st: string; dist: string; m: string; price: number; lo: number; hi: number; date: string; kinds: string[] }
export interface CropPrices { read: string; prices: MarketPrice[] }

const SOURCE = 'https://raw.githubusercontent.com/vivekg7/mandi/data/commodities/';
const FRESH_MS = 30 * 60_000, KEEP_MS = 24 * 3_600_000, TIMEOUT_MS = 8000, FAR_OFF = 6;
export const CROP_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STATE_NAMES: Record<string, string> = { Chattisgarh: 'Chhattisgarh', Keralam: 'Kerala', Pondicherry: 'Puducherry', Uttrakhand: 'Uttarakhand', 'NCT of Delhi': 'Delhi' };
export const median = (a: number[]): number => { const b = [...a].sort((x, y) => x - y), h = b.length >> 1; return b.length ? (b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2) : 0; };

interface Row { st: string; dist: string; m: string; kind: string; date: string; lo: number; hi: number; mid: number }
function readRow(r: unknown): Row | null {
  if (!Array.isArray(r) || r.length < 10) return null;
  const [st, dist, market, , kind, , date, lo, hi, mid] = r;
  if (![st, dist, market, date].every((x) => typeof x === 'string' && x) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (![lo, hi, mid].every((x) => typeof x === 'number' && Number.isFinite(x)) || !(mid > 0 && lo <= mid && mid <= hi)) return null;
  return { st: STATE_NAMES[st] ?? st, dist, m: market.replace('APMC ', '').replace(' APMC', '').trim(), kind: typeof kind === 'string' ? kind : '', date, lo, hi, mid };
}

/** Checks every row, drops prices far out of line, and keeps one price a market. */
export function tidyFeed(raw: unknown): MarketPrice[] {
  const list = (raw as { rows?: unknown } | null)?.rows;
  if (!Array.isArray(list)) throw new AgriFeedError('The price file could not be read');
  const rows = list.map(readRow).filter((r): r is Row => r !== null), typical = median(rows.map((r) => r.mid)), markets = new Map<string, Row[]>();
  for (const r of rows) {
    if (r.mid < typical / FAR_OFF || r.mid > typical * FAR_OFF) continue;
    const k = `${r.st}|${r.dist}|${r.m}`, old = markets.get(k);
    if (!old || r.date > old[0].date) markets.set(k, [r]); else if (r.date === old[0].date) old.push(r);
  }
  return [...markets.values()].map((a) => ({ st: a[0].st, dist: a[0].dist, m: a[0].m, price: median(a.map((r) => r.mid)), lo: Math.min(...a.map((r) => r.lo)), hi: Math.max(...a.map((r) => r.hi)), date: a[0].date, kinds: [...new Set(a.map((r) => r.kind))].filter((k) => k && k !== 'Other' && k !== 'Local').slice(0, 4) }));
}

type Get = (url: string, init?: RequestInit) => Promise<Response>;
type Cache = Map<string, { at: number; data: CropPrices }>;
const memory: Cache = new Map();
export async function cropPrices(crop: string, get: Get = fetch, now = Date.now(), cache: Cache = memory): Promise<CropPrices> {
  if (!CROP_ID.test(crop) || crop.length > 80) throw new AgriFeedError('Pick a crop from the list');
  const old = cache.get(crop);
  if (old && now - old.at < FRESH_MS) return old.data;
  try {
    const r = await get(`${SOURCE}${crop}.json`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) throw new Error(`status ${r.status}`);
    const raw = (await r.json()) as { generated?: unknown }, data = { read: typeof raw?.generated === 'string' ? raw.generated : '', prices: tidyFeed(raw) };
    cache.set(crop, { at: now, data });
    return data;
  } catch (e) {
    if (old && now - old.at < KEEP_MS) return old.data; // each price carries its own date, so an older answer is never shown as today's
    console.error('agri price feed', crop, e instanceof Error ? e.message : e);
    throw new AgriFeedError('Today’s prices did not load. Please try again in a few minutes.');
  }
}
