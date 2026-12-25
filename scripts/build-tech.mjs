// Builds SIXXAB Tech (sixxab.ai/tech). /tech/desk is always the real app, kept out of search, so SIXXAB can finish the launch checks and
// run a pilot; the server decides what is open. /tech shows the same app when content/tech/site.json has "public": true, and a "not open yet" page otherwise.
// Both stay out of search until the launch checks are done: then pass true to page() for index.html below.
// Sample-record preview: node scripts/build-tech.mjs --preview, then node scripts/dev-server.mjs 4173 and open /tech
// (it rewrites dist/tech, so run it again without --preview before committing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { closedPage } from './sector-closed.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOSED = closedPage('tech');
export async function buildTech(dist = path.join(root, 'dist'), preview = false) {
  const src = path.join(root, 'content', 'tech'), out = path.join(dist, 'tech');
  const open = JSON.parse(fs.readFileSync(path.join(src, 'site.json'), 'utf8')).public === true;
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const { build } = await import('esbuild');
  await build({ entryPoints: ['src/entries/tech.js'], outfile: path.join(out, 'app.js'), bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });
  for (const f of ['companies.json', 'stats.json']) fs.copyFileSync(path.join(src, f), path.join(out, f));
  const page = (mode, index) => fs.readFileSync(path.join(src, 'page.html'), 'utf8').replace('{{MODE}}', mode).replace('{{ROBOTS}}', index ? '' : '<meta name="robots" content="noindex">');
  fs.writeFileSync(path.join(out, 'desk.html'), page('live', false));
  fs.writeFileSync(path.join(out, 'index.html'), preview ? page('sample', false) : open ? page('live', false) : CLOSED);
  return preview ? 'preview' : open ? 'open' : 'closed';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Built dist/tech (${await buildTech(undefined, process.argv.includes('--preview'))})`);
