// Builds SIXXAB Bazaar (sixxab.ai/bazaar). While content/bazaar/site.json says "public": false, only a closed page is
// published: no app, no listings. To look at the working preview: node scripts/build-bazaar.mjs --preview, then
// node scripts/dev-server.mjs 4173 and open /bazaar (it rewrites dist/bazaar, so run it again without --preview before committing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { closedPage } from './sector-closed.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOSED = closedPage('bazaar');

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
  if (mode === 'closed') { fs.writeFileSync(path.join(out, 'index.html'), CLOSED); return mode; }
  if (mode === 'open' && fs.readFileSync(path.join(root, 'src/entries/bazaar.js'), 'utf8').includes('bazaar/sample.js')) throw new Error('The Bazaar app still loads sample.js, so it cannot go public. See docs/bazaar.md.');
  const { build } = await import('esbuild');
  await build({ entryPoints: ['src/entries/bazaar.js'], outfile: path.join(out, 'app.js'), bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });
  for (const f of ['meta', 'brands', 'markets']) fs.copyFileSync(path.join(src, `${f}.json`), path.join(out, `${f}.json`));
  fs.copyFileSync(path.join(src, 'name-suggestion-index-licence.txt'), path.join(out, 'name-suggestion-index-licence.txt'));
  fs.copyFileSync(path.join(src, 'preview.html'), path.join(out, 'index.html'));
  return mode;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Built dist/bazaar (${await buildBazaar(undefined, process.argv.includes('--preview'))})`);
