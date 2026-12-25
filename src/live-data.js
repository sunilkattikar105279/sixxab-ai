// The day's data for a platform page. /live/... is the copy scripts/daily-sync.py publishes every morning (vercel.json sends it to
// the live-data branch); the files built into the site are the fallback, so a page always opens. All files come from one place or
// the other, never a mix: some of them point into each other by row number.
const WAIT_MS = 4000;
const all = (root, files, get, ms) => Promise.all(files.map(async (f) => {
  const r = await get(root + f, ms ? { signal: AbortSignal.timeout(ms) } : undefined);
  if (!r.ok) throw new Error(f);
  return r.json();
}));
export async function daily(platform, files, base = `/${platform}/`, get = fetch) {
  try { return await all(`/live/${platform}/`, files, get, WAIT_MS); } catch { return all(base, files, get); }
}
/** When a platform's list was last refreshed and how old its source is, or null. Never throws. */
export async function freshness(platform, get = fetch) {
  try { const [s] = await all('/live/', ['status.json'], get, WAIT_MS); return s.platforms.find((p) => p.id === platform) ?? null; } catch { return null; }
}
export const day = (iso) => new Date(iso.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
