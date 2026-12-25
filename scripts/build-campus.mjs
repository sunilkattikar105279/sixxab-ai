// Builds SIXXAB Campus into dist/campus. Runs inside npm run build, or alone with: node scripts/build-campus.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function buildCampus(dist = path.join(root, 'dist')) {
  const out = path.join(dist, 'campus');
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(root, 'content', 'campus'), out, { recursive: true });
  await esbuild.build({ entryPoints: ['src/entries/campus.js'], outfile: path.join(out, 'app.js'), bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });
  const m = JSON.parse(fs.readFileSync(path.join(out, 'meta.json'), 'utf8'));
  return { listings: m.world + m.india, countries: m.countries.length };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const r = await buildCampus();
  console.log(`Built dist/campus (${r.listings} listings, ${r.countries} countries and territories)`);
}
