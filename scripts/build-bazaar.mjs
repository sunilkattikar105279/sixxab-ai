// Builds SIXXAB Bazaar (sixxab.ai/bazaar). While content/bazaar/site.json says "public": false, the
// landing page and the catalogue (scripts/sector-site.mjs, orders shut by the server) are published, plus the sign-in page for the pilot's desks (/bazaar/desk), which holds no records: no app, no listings. To look at the working preview: node scripts/build-bazaar.mjs --preview, then
// node scripts/dev-server.mjs 4173 and open /bazaar (it rewrites dist/bazaar, so run it again without --preview before committing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSectorSite } from './sector-site.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DESK = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SIXXAB Bazaar desk</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;800&family=Mukta:wght@400;700&display=swap">
<!--css--><style>[hidden]{display:none!important}</style></head><body><header><div class="w" style="flex-wrap:nowrap"><a class="logo" href="/bazaar/desk">SIXXAB Bazaar desk</a><button type="button" id="out" data-a="out" hidden>Sign out</button></div></header><div class="awn"></div>
<main id="main"><section class="w band"><p>Loading…</p></section></main><dialog id="dlg" aria-label="Please confirm"></dialog><div id="toast" role="status"></div><script type="module" src="/bazaar/desk/app.js"></script></body></html>
`;

/** A public launch needs both switches: "liveRecords" says the sample records were replaced by the server's. */
export function bazaarMode(site, preview = false) {
  if (preview) return 'preview';
  if (site.public !== true) return 'closed';
  if (site.liveRecords !== true) throw new Error('SIXXAB Bazaar still shows sample records, so it cannot go public. See docs/bazaar.md.');
  return 'open';
}

export async function buildBazaar(dist = path.join(root, 'dist'), preview = false) {
  const src = path.join(root, 'content', 'bazaar'), out = path.join(dist, 'bazaar');
  const mode = bazaarMode(JSON.parse(fs.readFileSync(path.join(src, 'site.json'), 'utf8')), preview);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const { build } = await import('esbuild');
  const bundle = (entry, to) => build({ entryPoints: [entry], outfile: path.join(out, to), bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });
  // The desk page shares the app's look: its styles come from preview.html.
  const css = fs.readFileSync(path.join(src, 'preview.html'), 'utf8').match(/<style>[\s\S]*?<\/style>/)[0];
  fs.mkdirSync(path.join(out, 'desk'));
  fs.writeFileSync(path.join(out, 'desk', 'index.html'), DESK.replace('<!--css-->', () => css));
  await bundle('src/entries/bazaar-desk.js', 'desk/app.js');
  if (mode === 'closed') { await buildSectorSite('bazaar', out); return mode; }
  if (mode === 'open' && fs.readFileSync(path.join(root, 'src/entries/bazaar.js'), 'utf8').includes('bazaar/sample.js')) throw new Error('The Bazaar app still loads sample.js, so it cannot go public. See docs/bazaar.md.');
  await bundle('src/entries/bazaar.js', 'app.js');
  for (const f of ['meta', 'brands', 'markets']) fs.copyFileSync(path.join(src, `${f}.json`), path.join(out, `${f}.json`));
  fs.copyFileSync(path.join(src, 'name-suggestion-index-licence.txt'), path.join(out, 'name-suggestion-index-licence.txt'));
  fs.copyFileSync(path.join(src, 'preview.html'), path.join(out, 'index.html'));
  return mode;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Built dist/bazaar (${await buildBazaar(undefined, process.argv.includes('--preview'))})`);
