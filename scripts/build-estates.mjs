// Builds SIXXAB Estates into dist/estates (static pages, browser app, project data, city pages).
// Runs inside npm run build, or alone with: node scripts/build-estates.mjs (then it also rebuilds api/platform.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { guides } from './estates-guides.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SX = 'M16,0 L49.4,0 L49,1.6 L36.4,19.6 L48.8,40.3 Q49.2,41.8 47.7,41.8 L32.8,41.8 Q30.6,41.7 31.4,40.4 L33.4,37.7 Q34,37.1 35,37.1 L38.3,37.1 L28.2,19.8 L21.8,11.2 Q21.1,9.2 23,9.1 L27,9.2 L32,15.9 L38.9,8.2 L40.3,5.8 Q40.5,5 39.4,5 L16.4,5 Q13.6,5.4 13.9,8.4 L14.3,10.3 L22.4,20.1 C28.5,26 29.5,31 27.6,35.8 C26.1,39.4 23.5,41.6 20.2,41.7 L1.4,41.8 Q0,41.7 0.4,40.2 L1.6,37.6 L6.4,30.9 L10.3,30.9 Q11.2,31.3 10.8,32.2 L9.2,35.4 Q9,36.8 10.3,36.8 L19.8,36.6 C22.8,35.5 23.6,32 21.9,29 L9.3,14.4 C7.6,12 7.4,6.5 9.5,3.5 C11,1.5 13,0.3 16,0 Z';
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const N = (v) => new Intl.NumberFormat('en-IN').format(Math.round(v));
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const date = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'not given');

export async function buildEstates(dist = path.join(root, 'dist')) {
  const src = path.join(root, 'content', 'estates'), out = path.join(dist, 'estates');
  const site = JSON.parse(fs.readFileSync(path.join(src, 'site.json'), 'utf8'));
  const P = JSON.parse(fs.readFileSync(path.join(src, 'projects.json'), 'utf8'));
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const f of ['estates.css', 'projects.json']) fs.copyFileSync(path.join(src, f), path.join(out, f));
  // Each other state's list stays its own file under its own licence. The rows are published in full, which that licence asks for.
  const more = site.more.map((m) => ({ ...m, P: JSON.parse(fs.readFileSync(path.join(src, 'more', `${m.file}.json`), 'utf8')) })), total = P.length + more.reduce((n, m) => n + m.P.length, 0);
  for (const m of site.more) for (const f of [`${m.file}.json`, `${m.file}-builders.json`]) fs.copyFileSync(path.join(src, 'more', f), path.join(out, f));
  fs.cpSync(path.join(src, 'art'), path.join(out, 'art'), { recursive: true });
  await esbuild.build({ entryPoints: ['src/entries/estates.js'], outfile: path.join(out, 'app.js'), bundle: true, minify: true, format: 'esm', target: ['es2021'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });

  const dream = JSON.parse(fs.readFileSync(path.join(src, 'dream.json'), 'utf8'));
  // Hindi and Marathi: one small script on every page except the legal ones, and a word list per language that loads only when picked.
  await esbuild.build({ entryPoints: ['src/entries/estates-lang.js'], outfile: path.join(out, 'lang.js'), minify: true, format: 'iife', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root });
  for (const l of ['hi', 'mr']) fs.writeFileSync(path.join(out, `lang-${l}.json`), JSON.stringify(JSON.parse(fs.readFileSync(path.join(src, 'i18n', `${l}.json`), 'utf8'))));

  const nav = [['home', 'Home'], ['match', 'Find a property'], ['cities', 'Cities'], ['market', 'Market'], ['tools', 'Tools'], ['build', 'Build'], ['homes', 'Rent and resale'], ['builders', 'For builders'], ['agencies', 'For agencies'], ['me', 'My dashboard']];
  const page = ({ title, desc, pathName, main, app = false, legal = false, index = site.public || site.open.includes(pathName.replace('/estates/', '')) }) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">${index ? '' : '<meta name="robots" content="noindex">'}
<link rel="canonical" href="https://sixxab.ai${pathName}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="https://sixxab.ai${pathName}"><meta property="og:type" content="website"><meta property="og:image" content="https://sixxab.ai/estates/art/dream-share.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icons/favicon-32.png"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;700&family=Mukta:wght@400;600;700&display=swap"><link rel="stylesheet" href="/estates/estates.css">${app ? ['projects', ...site.more.map((m) => m.file)].map((f) => `<link rel="preload" as="fetch" href="/estates/${f}.json" crossorigin>`).join('') : ''}</head><body>
<header><div class="w"><a class="logo" href="/estates#home"><svg viewBox="0 0 50 42" width="30" height="25" aria-hidden="true" style="vertical-align:-3px;margin-right:8px"><path fill="#ffc02e" d="${SX}"/></svg><b>SIXXAB</b> Estates <span id="agname" style="font-weight:400;font-size:16px"></span></a>
<nav id="nav" aria-label="Main">${nav.map(([h, l]) => `<a href="/estates#${h}">${l}</a>`).join('')}</nav></div></header>
<main id="main">${main}</main>
<footer style="background:var(--teal);color:#fff"><div class="w band sm"><p>Maharashtra facts come from the public MahaRERA register, read on ${date(site.asOf)}. ${site.more.map((m) => `<a href="${m.source}" rel="noopener">${m.credit}</a>, read ${m.read}, shortened by us and offered under the <a href="${m.licenceUrl}" rel="noopener">${m.licence}</a>: <a href="/estates/${m.file}.json">projects</a>, <a href="/estates/${m.file}-builders.json">builders</a>.`).join(' ')} Check the register before paying anyone. A project shown here has not necessarily partnered with SIXXAB. No investment advice or assured returns.</p><p>Follow us: ${dream.follow.map(([n, l]) => `<a href="${esc(l)}" target="_blank" rel="noopener">${n}</a>`).join(' · ')}</p><p style="margin:0"><a href="/estates/dream-home">Dream home steps</a> · <a href="/estates/read-the-record">Read a project record</a> · <a href="/estates/pune-premium-report">Pune premium report</a> · <a href="/estates/indians-abroad">Buying from abroad</a> · <a href="/estates/terms">Terms and fees</a> · <a href="/estates/privacy">Privacy</a> · <a href="https://maharera.maharashtra.gov.in" rel="noopener">MahaRERA</a> · <a href="/">sixxab.ai</a></p></div></footer>
${app ? '<dialog id="dlg" style="border:0;border-radius:16px;padding:22px;max-width:min(680px,94vw);background:var(--bg);color:var(--ink)"></dialog><div id="toast" role="status"></div>' : ''}${legal ? '' : '<script src="/estates/lang.js"></script>'}${app ? '<script type="module" src="/estates/app.js"></script>' : ''}
</body></html>`;
  const put = (f, html) => fs.writeFileSync(path.join(out, f), html);
  put('index.html', page({ app: true, pathName: '/estates', title: 'SIXXAB Estates | Homes in Maharashtra and Karnataka, from the RERA registers', desc: `Search ${N(total)} active projects across Maharashtra and Karnataka in plain words. See the builder, registration number, completion date and record before you call.`, main: '<section class="hero"><div class="w"><h1>Real projects. Real builders. One place to check them.</h1><p>Loading registered projects…</p></div>' + fs.readFileSync(path.join(src, 'hero.svg.html'), 'utf8') + '</section>' }));

  // Dec 31 clean landing standard (S's ask): the simple landing opens first at /estates and the app moves to /estates/app.
  // go.js sends old app links (a hash or a query, such as ?agency=) straight to the app.
  const cleanLanding = path.join(root, 'content', 'clean', 'estates.html');
  if (fs.existsSync(cleanLanding)) {
    put('app.html', fs.readFileSync(path.join(out, 'index.html'), 'utf8').split('href="/estates#').join('href="/estates/app#').split('https://sixxab.ai/estates"').join('https://sixxab.ai/estates/app"'));
    put('index.html', fs.readFileSync(cleanLanding, 'utf8'));
    fs.writeFileSync(path.join(out, 'go.js'), fs.readFileSync(path.join(root, 'content', 'clean', 'go.js'), 'utf8').replace('__APP__', '/estates/app'));
  }

  // The six steps as plain HTML: the page people share, with its own picture and no script.
  put('dream-home.html', page({ pathName: '/estates/dream-home', title: 'Six steps to your dream home | SIXXAB Estates', desc: 'A free plan from first budget to a home your family keeps. See which step you are on, how long the deposit takes and what payment you can carry.', main: `<section class="w band"><h1>Six steps to your own home</h1><p>From first budget to a home your family keeps. The plan is free, and the numbers you type are not saved or sent.</p><p><a class="btn pri" href="/estates?s=dream-home#dream">Make my plan</a></p>${dream.steps.map((t, i) => `<article class="two" style="align-items:center;margin-top:36px"><img src="/estates/art/dream-${i + 1}.jpg" width="840" height="630"${i ? ' loading="lazy"' : ''} alt="${esc(t.pic)}" style="display:block;width:100%;height:auto;border-radius:16px"><div><p class="mut" style="margin:0">Step ${i + 1} of 6. ${t.stage}</p><h2>${t.name}</h2><p>${t.say}</p><ul style="padding-left:20px">${t.do.map((d) => `<li>${d}</li>`).join('')}</ul><p><b>Move on when:</b> ${t.gate}</p></div></article>`).join('')}<p style="margin-top:36px"><a class="btn pri" href="/estates?s=dream-home#dream">Make my plan</a></p><p class="sm mut">Pictures are made with AI. This is education, not financial, tax or legal advice.</p></section>` }));

  const day = new Date(`${site.asOf}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  for (const g of guides(P, { asOf: site.asOf, N, day })) put(`${g.file}.html`, page({ pathName: `/estates/${g.file}`, title: g.title, desc: g.desc, main: `<section class="w band">${g.main}</section>` }));

  // Tool pages use the tools' own sums, so bundle that file and load it here.
  const js = (await esbuild.build({ entryPoints: ['core/estates-tool-pages.ts'], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'warning', absWorkingDir: root })).outputFiles[0].text;
  const tools = (await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)).toolPages(JSON.parse(fs.readFileSync(path.join(src, 'build-rates.json'), 'utf8')));
  for (const t of tools) put(`${t.file}.html`, page({ pathName: `/estates/${t.file}`, title: t.title, desc: t.desc, main: `<section class="w band">${t.main}<h2 style="margin-top:36px">More free guides</h2><ul class="pub">${tools.filter((x) => x !== t).map((x) => `<li><a href="/estates/${x.file}">${x.main.match(/<h1>(.*?)<\/h1>/)[1]}</a></li>`).join('')}</ul></section>` }));

  // City pages: plain HTML with real figures, for people searching by place.
  const cityPages = (P, st) => {
  const by = Object.groupBy ? Object.groupBy(P, (p) => p.D) : P.reduce((m, p) => ((m[p.D] ??= []).push(p), m), {});
  const cities = Object.entries(by).filter(([d, a]) => d !== 'Unknown' && a.length >= 20).sort((a, b) => b[1].length - a[1].length);
  for (const [d, a] of cities) {
    const priced = a.filter((p) => p.p), t = Object.entries(a.reduce((m, p) => { (m[p.t || 'Other'] ??= []).push(p); return m; }, {})).sort((x, y) => y[1].length - x[1].length).slice(0, 12);
    const med = priced.length >= 5 ? median(priced.map((p) => p.p)) : 0, top = [...a].sort((x, y) => (y.u || 0) - (x.u || 0)).slice(0, 30);
    put(`${slug(d)}.html`, page({
      pathName: `/estates/${slug(d)}`, title: `New homes in ${d}: ${N(a.length)} ${st.register} projects | SIXXAB Estates`, desc: `${N(a.length)} active registered projects in ${d}${med ? `, with a median of ₹${N(med)} per sq ft from ${N(priced.length)} projects with registered sales` : ''}. Builders, sizes and completion dates.`,
      main: `<section class="w band"><h1>New homes in ${esc(d)}</h1><div class="kpi"><div><b>${N(a.length)}</b>active projects</div>${med ? `<div><b>₹${N(med)}</b>median per sq ft carpet, from ${N(priced.length)} projects</div>` : ''}<div><b>${N(a.reduce((s, p) => s + Math.round((p.u || 0) * (1 - (p.s || 0) / 100)), 0))}</b>${st.state ? 'homes and plots registered' : 'unsold units'}</div></div><p><a class="btn pri" href="/estates?q=${encodeURIComponent('homes in ' + d)}&s=city-${slug(d)}#match">Search ${esc(d)}</a></p>
<h2>By taluka</h2><table class="stack"><thead><tr><th>Taluka</th><th class="n">Projects</th>${st.state ? '' : '<th class="n">Median ₹ per sq ft</th>'}</tr></thead><tbody>${t.map(([k, x]) => { const y = x.filter((p) => p.p).map((p) => p.p); return `<tr><td data-l="Taluka">${esc(k)}</td><td class="n" data-l="Projects">${N(x.length)}</td>${st.state ? '' : `<td class="n" data-l="Median">${y.length >= 5 ? N(median(y)) : 'too few sales'}</td>`}</tr>`; }).join('')}</tbody></table>
<h2 style="margin-top:32px">Largest active projects</h2><table class="stack"><thead><tr><th>Project</th><th>Place</th><th class="n">Units</th><th>Completion</th><th>${st.register} number</th></tr></thead><tbody>${top.map((p) => `<tr><td data-l="Project"><b translate="no">${esc(p.n)}</b><br><span class="sm" translate="no">${esc(p.d)}</span></td><td data-l="Place">${p.l ? `<span translate="no">${esc(p.l)}</span>` : esc(p.t)}</td><td class="n" data-l="Units">${N(p.u || 0)}</td><td data-l="Completion">${date(p.e)}</td><td data-l="Number">${esc(p.r)}</td></tr>`).join('')}</tbody></table>
<h2 style="margin-top:32px">Other districts</h2><ul class="pub">${cities.filter(([x]) => x !== d).map(([x, y]) => `<li><a href="/estates/${slug(x)}">${esc(x)}</a> <span class="mut">${N(y.length)}</span></li>`).join('')}</ul></section>`,
    }));
  }
  return cities;
  };
  const cities = [cityPages(P, { register: 'MahaRERA' }), ...more.map((m) => cityPages(m.P, m))].flat();
  for (const [f, title] of [['privacy', 'Privacy notice'], ['terms', 'Terms and fees']]) put(`${f}.html`, page({ legal: true, pathName: `/estates/${f}`, title: `${title} | SIXXAB Estates`, desc: `${title} for SIXXAB Estates.`, index: false, main: `<section class="w band legal">${fs.readFileSync(path.join(src, `${f}.html`), 'utf8')}</section>` }));
  // site.open lists the pages search engines may show before the whole site is public.
  const listed = site.public ? ['', ...cities.map(([d]) => '/' + slug(d)), ...site.open.map((f) => '/' + f)] : site.open.map((f) => '/' + f);
  fs.writeFileSync(path.join(dist, 'estates-sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${listed.map((u) => `<url><loc>https://sixxab.ai/estates${u}</loc></url>`).join('')}</urlset>\n`);
  return { projects: total, cities: cities.length };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const r = await buildEstates();
  await esbuild.build({ entryPoints: ['server/api/platform.ts'], outfile: path.join(root, 'api', 'platform.js'), bundle: true, platform: 'node', format: 'esm', target: ['node20'], minify: false, legalComments: 'none', logLevel: 'warning', absWorkingDir: root, banner: { js: '// Generated by scripts/build.mjs from server/api. Do not edit.' } });
  console.log(`Built dist/estates (${r.projects} projects, ${r.cities} city pages) and api/platform.js`);
}
