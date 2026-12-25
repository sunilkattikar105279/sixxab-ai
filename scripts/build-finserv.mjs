// Builds SIXXAB Finserv (sixxab.ai/finserv). While content/finserv/site.json says "public": false, only a closed page is
// published, plus the sign-in page for the adviser desk (/finserv/desk), which holds no records: no app, no bank list. To look at the working preview: node scripts/build-finserv.mjs --preview, then
// node scripts/dev-server.mjs 4173 and open /finserv (it rewrites dist/finserv, so run it again without --preview before committing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { closedPage } from './sector-closed.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOSED = closedPage('finserv');

const DESK = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SIXXAB Finserv adviser desk</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mukta:wght@400;600;700&family=Rozha+One&display=swap">
<!--css--><style>header button{border-color:#fff}[hidden]{display:none!important}</style></head><body><header><div class="w"><a class="logo" href="/finserv/desk">SIXXAB Finserv</a><button type="button" id="out" data-a="out" hidden>Sign out</button></div></header>
<main id="main"><section class="w band"><p>Loading…</p></section></main><dialog id="dlg" aria-label="Please confirm"></dialog><div id="toast" role="status"></div><script type="module" src="/finserv/desk/app.js"></script></body></html>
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
  const { build } = await import('esbuild');
  const bundle = (entry, to) => build({ entryPoints: [entry], outfile: path.join(out, to), bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });
  // The adviser desk is a sign-in page that holds no records. It shares the app's look: its styles come from preview.html.
  const css = fs.readFileSync(path.join(src, 'preview.html'), 'utf8').match(/<style>[\s\S]*?<\/style>/)[0];
  fs.mkdirSync(path.join(out, 'desk'));
  fs.writeFileSync(path.join(out, 'desk', 'index.html'), DESK.replace('<!--css-->', css));
  await bundle('src/entries/finserv-desk.js', 'desk/app.js');
  if (mode === 'closed') { fs.writeFileSync(path.join(out, 'index.html'), CLOSED); return mode; }
  await bundle('src/entries/finserv.js', 'app.js');
  for (const f of ['stats', 'banks']) fs.copyFileSync(path.join(src, `${f}.json`), path.join(out, `${f}.json`));
  // Branch rows are not in the repository (docs/finserv.md says why). Without them, branch search says the list did not load.
  if (fs.existsSync(path.join(src, 'in'))) fs.cpSync(path.join(src, 'in'), path.join(out, 'in'), { recursive: true });
  else if (mode === 'open') throw new Error('Branch lists are missing. Run scripts/import-finserv.py first.');
  fs.copyFileSync(path.join(src, 'preview.html'), path.join(out, 'index.html'));
  return mode;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Built dist/finserv (${await buildFinserv(undefined, process.argv.includes('--preview'))})`);
