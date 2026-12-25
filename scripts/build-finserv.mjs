// Builds SIXXAB Finserv (sixxab.ai/finserv). While content/finserv/site.json says "public": false, only a closed page is
// published: no app, no listings. To look at the working preview: node scripts/build-finserv.mjs --preview, then
// node scripts/dev-server.mjs 4173 and open /finserv (it rewrites dist/finserv, so run it again without --preview before committing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOSED = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SIXXAB Finserv</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#c9b8f2;color:#0b3a40;font:18px/1.55 system-ui,sans-serif;padding:24px;box-sizing:border-box}h1{font-size:40px;line-height:1.1;margin:0 0 .4em}main{max-width:32em}a{color:inherit}</style></head>
<body><main><h1>SIXXAB Finserv is not open yet</h1><p>We are finishing the legal and privacy checks. We are not a bank, lender or insurance seller.</p><p><a href="/">Go to sixxab.ai</a></p></main></body></html>
`;

/** A public launch needs both switches: "liveRecords" says the sample records were replaced by the server's. */
export function finservMode(site, preview = false) {
  if (preview) return 'preview';
  if (!site.public) return 'closed';
  if (!site.liveRecords) throw new Error('SIXXAB Finserv still shows sample records, so it cannot go public. See docs/finserv.md.');
  return 'open';
}

export async function buildFinserv(dist = path.join(root, 'dist'), preview = false) {
  const src = path.join(root, 'content', 'finserv'), out = path.join(dist, 'finserv');
  const mode = finservMode(JSON.parse(fs.readFileSync(path.join(src, 'site.json'), 'utf8')), preview);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  if (mode === 'closed') { fs.writeFileSync(path.join(out, 'index.html'), CLOSED); return mode; }
  const { build } = await import('esbuild');
  await build({ entryPoints: ['src/entries/finserv.js'], outfile: path.join(out, 'app.js'), bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });
  for (const f of ['stats', 'banks']) fs.copyFileSync(path.join(src, `${f}.json`), path.join(out, `${f}.json`));
  // Branch rows are not in the repository (docs/finserv.md says why). Without them, branch search says the list did not load.
  if (fs.existsSync(path.join(src, 'in'))) fs.cpSync(path.join(src, 'in'), path.join(out, 'in'), { recursive: true });
  else if (mode === 'open') throw new Error('Branch lists are missing. Run scripts/import-finserv.py first.');
  fs.copyFileSync(path.join(src, 'preview.html'), path.join(out, 'index.html'));
  return mode;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Built dist/finserv (${await buildFinserv(undefined, process.argv.includes('--preview'))})`);
