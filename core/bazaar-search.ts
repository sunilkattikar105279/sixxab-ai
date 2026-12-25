// Reads a plain search such as "toor dal in Maharashtra" for SIXXAB Bazaar. Crop and trade numbers are positions in content/bazaar/meta.json.
export interface Places { states: string[]; countries: [string, string][] }
export interface Search { t: string; kind: 'all' | 'market' | 'brand'; g: string; c: string; s: string; crop: string; n: number; left: string[] }

const MAX_SEARCH = 200;
const ALIAS: Record<string, string> = { usa: 'US', america: 'US', uk: 'GB', england: 'GB', uae: 'AE', dubai: 'AE' }, AREA: [RegExp, number][] = [[/grocer|kirana|supermarket|food|bakery|dairy|sweet/, 0], [/cloth|fashion|garment|shoe|footwear|jewel|saree/, 1], [/furnitur|hardware|kitchen|paint|home/, 2], [/electronic|phone|mobile|computer|applianc/, 3], [/beauty|cosmetic|optic|chemist|pharmac/, 4], [/\bcars?\b|tyre|motorcycle|bike|tractor|truck/, 5], [/book|toy|sport|stationer|gift|\bpets?\b/, 6], [/department/, 7]];
const CROPS: [RegExp, number][] = [[/\b(toor|tur|arhar)\b/, 0], [/\b(urad|urd|black gram)\b/, 1], [/\b(moong|green gram)\b/, 3], [/\b(chana|chickpeas?)\b/, 5], [/\b(masoor|masur|lentils?)\b/, 6], [/\b(maize|corn)\b/, 7], [/\b(rice|paddy)\b/, 8], [/\bsoy(a|abeans?|beans?)?\b/, 9], [/\b(wheat|gehu)\b/, 10]];
const KIND: [RegExp, string][] = [[/supermarket/, 'supermarket'], [/baker/, 'bakery'], [/shoe|footwear/, 'shoes'], [/cloth|garment/, 'clothes'], [/jewel/, 'jewelry'], [/furnitur/, 'furniture'], [/mobile|phone/, 'mobile phone'], [/toy/, 'toys'], [/book/, 'books'], [/sport/, 'sports'], [/tyre/, 'tyres'], [/optic/, 'optician']];
/** Turns plain words into filters. Words it does not know stay in `left` and must appear in a listing. */
export function readSearch(text: string, { states, countries }: Places): Search {
  text = text.slice(0, MAX_SEARCH);
  let t = ' ' + text.toLowerCase().trim() + ' '; const r: Search = { t: text.trim(), kind: 'all', g: '', c: '', s: '', crop: '', n: 18, left: [] }, cut = (w: string) => { const i = t.indexOf(' ' + w + ' '); if (i < 0) return false; t = t.slice(0, i) + ' ' + t.slice(i + w.length + 1); return true };
  for (const s of states) if (cut(s.toLowerCase())) { r.s = s; r.kind = 'market'; break }
  if (r.s) cut('india');
  if (!r.s) for (const [c, name] of countries) if (c !== '*' && cut(name.toLowerCase())) { r.c = c; break }
  if (!r.c && !r.s) for (const k in ALIAS) if (cut(k)) { r.c = ALIAS[k]; break }
  const cr = CROPS.find(([x]) => x.test(t)); if (cr) { r.crop = String(cr[1]); r.kind = 'market'; t = t.replace(cr[0], ' ') }
  else { const a = AREA.find(([x]) => x.test(t)); if (a && r.kind !== 'market') { r.g = String(a[1]); r.kind = 'brand'; t = t.replace(/\S*(grocer|kirana|supermarket|food|bakery|dairy|sweet|cloth|fashion|garment|shoe|footwear|jewel|saree|furnitur|hardware|kitchen|paint|home|electronic|phone|mobile|computer|applianc|beauty|cosmetic|optic|chemist|pharmac|tyre|motorcycle|bike|tractor|truck|book|toy|sport|stationer|gift|department)\S*|\b(cars?|pets?)\b/g, ' ') } }
  if (/mandi|wholesale market|\bapmc\b/.test(t)) r.kind = 'market';
  if (r.kind === 'market') { r.c = r.c === 'IN' ? '' : r.c; r.g = '' }
  r.left = t.replace(/\b(mandis?|apmc|wholesale|wholesalers?|markets?|shops?|stores?|brands?|chains?|in|at|near|the|for|of|and|to|find|best|good|dal|dealers?|suppliers?)\b/g, ' ').replace(/[^\p{L}\p{M}\d ]/gu, ' ').split(/\s+/).filter(x => x.length > 1);
  if (r.g !== '') for (const [x, k] of KIND) if (x.test(text.toLowerCase())) { r.left.push(k); break }
  return r;
}
