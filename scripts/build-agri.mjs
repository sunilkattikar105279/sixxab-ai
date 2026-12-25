// Builds SIXXAB Agri (sixxab.ai/agri). While content/agri/site.json says "public": false, only a closed page is
// published: no app, no prices. To look at the working preview: node scripts/build-agri.mjs --preview, then
// node scripts/dev-server.mjs 4173 and open /agri (it rewrites dist/agri, so run it again without --preview before committing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOSED = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SIXXAB Agri</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#ffb81c;color:#12352a;font:18px/1.55 system-ui,sans-serif;padding:24px;box-sizing:border-box}h1{font-size:40px;line-height:1.1;margin:0 0 .4em}main{max-width:32em}a{color:inherit}</style></head>
<body><main><h1>SIXXAB Agri is not open yet</h1><p>We are finishing the legal and privacy checks. For crop problems, call the free Kisan Call Centre on 1800-180-1551.</p><p><a href="/">Go to sixxab.ai</a></p></main></body></html>
`;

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
  if (mode === 'closed') { fs.writeFileSync(path.join(out, 'index.html'), CLOSED); return mode; }
  const { build } = await import('esbuild');
  await build({ entryPoints: ['src/entries/agri.js'], outfile: path.join(out, 'app.js'), bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });
  for (const f of ['meta', 'districts', 'crops', 'prices', 'storage']) fs.copyFileSync(path.join(src, `${f}.json`), path.join(out, `${f}.json`));
  fs.copyFileSync(path.join(src, 'preview.html'), path.join(out, 'index.html'));
  return mode;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Built dist/agri (${await buildAgri(undefined, process.argv.includes('--preview'))})`);
