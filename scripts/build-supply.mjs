// Builds the six supply platforms: sixxab.ai/energy, /labs, /freight, /skills, /kitchens and /junction. Each gets the same website as SIXXAB
// Bazaar (scripts/sector-site.mjs: landing page and catalogue in English, Hindi and Marathi, orders shut by the server) plus a calculator,
// and an owner's desk at /<name>/desk. One platform: node scripts/build-supply.mjs energy
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSectorSite } from './sector-site.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SUPPLY = ['energy', 'labs', 'freight', 'skills', 'kitchens', 'junction'];
const nameOf = (id) => `SIXXAB ${id[0].toUpperCase()}${id.slice(1)}`;

const DESK_CSS = `body{display:block;background:#faf9f7}main{max-width:1120px;margin:0 auto;padding:36px 24px 80px}main h1{font-size:2.2rem;margin-bottom:14px}.jump{display:flex;flex-wrap:wrap;gap:8px 22px;margin-bottom:28px}.jump a,main p a:not(.pri){color:var(--accent-2);font-weight:600}
.cols{display:grid;gap:20px;align-items:start}@media(min-width:900px){.cols{grid-template-columns:1fr 1fr}.wide{grid-column:1/-1}}.box{background:#fff;border:1px solid #e6e4df;border-radius:18px;padding:26px;min-width:0}.narrow{max-width:460px}.box h2{font-size:1.3rem;margin-bottom:10px}.box p{margin:0 0 14px}
main button,main .pri{font:600 16px var(--body),sans-serif;min-height:44px;padding:9px 20px;border-radius:999px;border:1.5px solid var(--accent);background:#fff;color:var(--accent-2);cursor:pointer;text-decoration:none;display:inline-block}main .pri{background:var(--accent);color:#fff}main button:disabled{opacity:.45;cursor:default}#out{min-height:40px}
main label{display:grid;gap:6px;font-weight:600;margin-bottom:14px}main input:not([type=checkbox]),textarea{font:16px var(--body),sans-serif;width:100%;box-sizing:border-box;min-height:46px;padding:10px 12px;border:1.5px solid #b9c2c9;border-radius:10px;background:#fff;color:inherit}.checks label{display:flex;gap:12px;align-items:flex-start;font-weight:400;margin-bottom:10px}.checks input{width:22px;height:22px;flex:none;margin:0}
.mut{color:#5b6470;font-size:.92rem}.people,.team{list-style:none;margin:0;padding:0}.people li{display:flex;gap:16px;justify-content:space-between;align-items:flex-start;padding:12px 0;border-top:1px solid #ecebe7;overflow-wrap:anywhere}.people button{flex:none;white-space:nowrap}.team{display:grid;gap:18px 32px;align-items:start}@media(min-width:700px){.team{grid-template-columns:1fr 1fr}}.team li{display:grid;gap:2px;align-content:start}.rules{margin:0}.rules dt{font-weight:600;padding-top:12px;border-top:1px solid #ecebe7}.rules dd{margin:2px 0 12px;color:#454e5a}
.lv{display:inline-block;font-size:.8rem;border-radius:999px;padding:2px 10px;margin-right:8px;background:#e5f2ef;color:#115e59}.lv.licence,.lv.lawyer{background:#fdf0d5;color:#7a4b00}.lv.never{background:#fbe4e1;color:#96271a}#toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#16181d;color:#fff;padding:12px 22px;border-radius:10px;z-index:9}#toast:empty{display:none}[hidden]{display:none!important}`;
const desk = (id, logo) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${nameOf(id)} desk</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600;700&amp;family=Manrope:wght@400;600;700&amp;family=Montserrat:wght@600;700&amp;display=swap"><link rel="stylesheet" href="/${id}/site.css"><style>${DESK_CSS}</style></head>
<body><header class="top"><div class="w">${logo}<div class="acts"><button type="button" class="btn btn-sm" id="out" data-a="out" hidden>Sign out</button></div></div></header><main id="main"><p>Loading…</p></main><div id="toast" role="status"></div><script type="module" src="/${id}/desk.js"></script></body></html>
`;

/** A public launch needs both switches: "liveRecords" says the owner has real suppliers and orders behind the site. */
export function supplyMode(site) {
  if (site.public !== true) return 'demo';
  if (site.liveRecords !== true) throw new Error('This platform has no real records yet, so it cannot go public. See docs/supply-platforms.md.');
  return 'open';
}
export async function buildSupply(dist = path.join(root, 'dist'), ids = SUPPLY) {
  const { build } = await import('esbuild'), made = {};
  for (const id of ids) {
    const out = path.join(dist, id), mode = supplyMode(JSON.parse(fs.readFileSync(path.join(root, 'content', id, 'site.json'), 'utf8')));
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    const { logo } = await buildSectorSite(id, out, { open: mode === 'open' });
    const opts = { bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root };
    await build({ ...opts, entryPoints: [`src/entries/${id}.js`], outfile: path.join(out, 'app.js') });
    await build({ ...opts, outfile: path.join(out, 'desk.js'), stdin: { resolveDir: path.join(root, 'src/entries'), loader: 'js', contents: `import { startDesk } from './supply-desk.js';import { RULES, AGENTS, checkAd } from '../../core/${id}.js';startDesk({ id: '${id}', name: '${nameOf(id)}', RULES, AGENTS, checkAd });` } });
    fs.writeFileSync(path.join(out, 'desk.html'), desk(id, logo));
    made[id] = mode;
  }
  return made;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log('Built', await buildSupply(undefined, process.argv[2] ? [process.argv[2]] : SUPPLY));
