// Builds SIXXAB Agri (sixxab.ai/agri). /agri/desk is always the real price desk, kept out of search: the server decides what is
// open. /agri itself says "not open yet" while content/agri/site.json has "public": false, and its app and prices are not published.
// To look at the sample preview: node scripts/build-agri.mjs --preview, then node scripts/dev-server.mjs 4173 and open /agri
// (it rewrites dist/agri, so run it again without --preview before committing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { closedPage } from './sector-closed.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOSED = closedPage('agri');

/** A public launch needs all three switches. "liveRecords": the server's records replaced the samples. "livePrices": the daily feed runs. */
export function agriMode(site, preview = false) {
  if (preview) return 'preview';
  if (!site.public) return 'closed';
  if (!site.liveRecords) throw new Error('SIXXAB Agri still shows sample records, so it cannot go public. See docs/agri.md.');
  if (!site.livePrices) throw new Error('SIXXAB Agri still shows a price snapshot, so it cannot go public. See docs/agri.md.');
  return 'open';
}

export async function buildAgri(dist = path.join(root, 'dist'), preview = false) {
  const src = path.join(root, 'content', 'agri'), out = path.join(dist, 'agri');
  const mode = agriMode(JSON.parse(fs.readFileSync(path.join(src, 'site.json'), 'utf8')), preview);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const { build } = await import('esbuild');
  const bundle = (entry, file) => build({ entryPoints: [`src/entries/${entry}.js`], outfile: path.join(out, file), bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });
  const read = (f) => JSON.parse(fs.readFileSync(path.join(src, `${f}.json`), 'utf8'));
  await bundle('agri-desk', 'desk.js');
  fs.copyFileSync(path.join(src, 'desk.html'), path.join(out, 'desk.html'));
  fs.writeFileSync(path.join(out, 'desk-data.json'), JSON.stringify({ states: read('meta').states, districts: read('districts'), crops: read('crops').filter((c) => c.m).map((c) => [c.s, c.n, c.l]) }));
  // lang/desk.json holds the desk's own words, English → [Marathi, Hindi]. They go on top of the words every SIXXAB site shares.
  fs.copyFileSync(path.join(src, 'lang', 'lang.js'), path.join(out, 'lang.js'));
  const words = Object.entries(read('lang/desk'));
  for (const [i, l] of ['mr', 'hi'].entries()) fs.writeFileSync(path.join(out, `lang-${l}.json`), JSON.stringify({ ...read(`lang/lang-${l}`), ...Object.fromEntries(words.map(([k, v]) => [k, v[i]])) }));
  if (mode === 'closed') { fs.writeFileSync(path.join(out, 'index.html'), CLOSED); return mode; }
  await bundle('agri', 'app.js');
  for (const f of ['meta', 'districts', 'crops', 'prices', 'storage']) fs.copyFileSync(path.join(src, `${f}.json`), path.join(out, `${f}.json`));
  fs.copyFileSync(path.join(src, 'preview.html'), path.join(out, 'index.html'));
  return mode;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Built dist/agri (${await buildAgri(undefined, process.argv.includes('--preview'))})`);
