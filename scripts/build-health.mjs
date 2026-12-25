// Builds SIXXAB Health (sixxab.ai/health). While content/health/site.json says "public": false, only a closed page is
// published, plus the sign-in page for the pilot's desks (/health/desk), which holds no records: no app, no listings. To look at the working preview: node scripts/build-health.mjs --preview, then
// node scripts/dev-server.mjs 4173 and open /health (it rewrites dist/health, so run it again without --preview before committing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOSED = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SIXXAB Health</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#ff9d85;color:#3a0f33;font:18px/1.55 system-ui,sans-serif;padding:24px;box-sizing:border-box}h1{font-size:40px;line-height:1.1;margin:0 0 .4em}main{max-width:32em}a{color:inherit}</style></head>
<body><main><h1>SIXXAB Health is not open yet</h1><p>We are finishing the legal and privacy checks. This is not an emergency service.</p><p><a href="/">Go to sixxab.ai</a></p></main></body></html>
`;

const DESK = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SIXXAB Health desk</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anek+Devanagari:wght@600;700&family=Anek+Latin:wght@600;700&family=Hind:wght@400;600&display=swap">
<!--css--></head><body><header><div class="w"><a class="logo" href="/health/desk"><b>SIXXAB</b> Health desk</a><button type="button" id="out" data-a="out" hidden>Sign out</button></div></header>
<main id="main"><section class="w band"><p>Loading…</p></section></main><dialog id="dlg" aria-label="Please confirm"></dialog><div id="toast" role="status"></div><script type="module" src="/health/desk/app.js"></script></body></html>
`;

/** A public launch needs both switches: "liveRecords" says the sample records were replaced by the server's. */
export function healthMode(site, preview = false) {
  if (preview) return 'preview';
  if (!site.public) return 'closed';
  if (!site.liveRecords) throw new Error('SIXXAB Health still shows sample records, so it cannot go public. See docs/health.md.');
  return 'open';
}

export async function buildHealth(dist = path.join(root, 'dist'), preview = false) {
  const src = path.join(root, 'content', 'health'), out = path.join(dist, 'health');
  const mode = healthMode(JSON.parse(fs.readFileSync(path.join(src, 'site.json'), 'utf8')), preview);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const { build } = await import('esbuild');
  const bundle = (entry, to) => build({ entryPoints: [entry], outfile: path.join(out, to), bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });
  // The desk page shares the app's look: its styles come from preview.html.
  const css = fs.readFileSync(path.join(src, 'preview.html'), 'utf8').match(/<style>[\s\S]*?<\/style>/)[0];
  fs.mkdirSync(path.join(out, 'desk'));
  fs.writeFileSync(path.join(out, 'desk', 'index.html'), DESK.replace('<!--css-->', css));
  await bundle('src/entries/health-desk.js', 'desk/app.js');
  if (mode === 'closed') { fs.writeFileSync(path.join(out, 'index.html'), CLOSED); return mode; }
  await bundle('src/entries/health.js', 'app.js');
  for (const f of ['stats', 'in', 'us', 'ca', 'af']) fs.copyFileSync(path.join(src, `${f}.json`), path.join(out, `${f}.json`));
  fs.copyFileSync(path.join(src, 'preview.html'), path.join(out, 'index.html'));
  return mode;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Built dist/health (${await buildHealth(undefined, process.argv.includes('--preview'))})`);
