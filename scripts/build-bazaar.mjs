// Builds SIXXAB Bazaar (sixxab.ai/bazaar). While content/bazaar/site.json says "public": false, only a closed page is
// published: no app, no listings. To look at the working preview: node scripts/build-bazaar.mjs --preview, then
// node scripts/dev-server.mjs 4173 and open /bazaar (it rewrites dist/bazaar, so run it again without --preview before committing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOSED = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SIXXAB Bazaar</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#9bd8f1;color:#3a0f16;font:18px/1.55 system-ui,sans-serif;padding:24px;box-sizing:border-box}h1{font-size:40px;line-height:1.1;margin:0 0 .4em}main{max-width:32em}a{color:inherit}</style></head>
<body><main><h1>SIXXAB Bazaar is not open yet</h1><p>We are finishing the legal and tax checks for shops, wholesalers and brands.</p><p><a href="/">Go to sixxab.ai</a></p></main></body></html>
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
