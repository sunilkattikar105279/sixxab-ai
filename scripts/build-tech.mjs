// Builds SIXXAB Tech (sixxab.ai/tech). /tech/desk is always the real app, kept out of search, so SIXXAB can finish the launch checks and
// run a pilot; the server decides what is open. /tech itself says "not open yet" until content/tech/site.json has "public": true.
// Sample-record preview: node scripts/build-tech.mjs --preview, then node scripts/dev-server.mjs 4173 and open /tech
// (it rewrites dist/tech, so run it again without --preview before committing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOSED = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SIXXAB Tech</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#86cdf9;color:#10305c;font:18px/1.55 system-ui,sans-serif;padding:24px;box-sizing:border-box}h1{font-size:40px;line-height:1.1;margin:0 0 .4em}main{max-width:32em}a{color:inherit}</style></head>
<body><main><h1>SIXXAB Tech is not open yet</h1><p>Soon you can describe an IT problem in plain words and compare proposals from checked companies.</p><p><a href="/">Go to sixxab.ai</a></p></main></body></html>
`;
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
  fs.writeFileSync(path.join(out, 'index.html'), preview ? page('sample', false) : open ? page('live', true) : CLOSED);
  return preview ? 'preview' : open ? 'open' : 'closed';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Built dist/tech (${await buildTech(undefined, process.argv.includes('--preview'))})`);
