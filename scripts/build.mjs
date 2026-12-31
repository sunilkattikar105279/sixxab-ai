// Builds the launch site into dist/ (static, prerendered) and the API functions into api/ (bundled, zero runtime deps).
// Usage: npm run build
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import sharp from 'sharp';
import { buildBazaar } from './build-bazaar.mjs';
import { buildEstates } from './build-estates.mjs';
import { buildCampus } from './build-campus.mjs';
import { buildLocal } from './build-local.mjs';
import { buildFinserv } from './build-finserv.mjs';
import { buildHealth } from './build-health.mjs';
import { buildAgri } from './build-agri.mjs';
import { buildTech } from './build-tech.mjs';
import { buildWorkforce } from './build-workforce.mjs';
import { HOME_FAQ } from '../src/landing/faq.js';
import { familyGraph } from '../src/landing/entity.js';
import { SEARCH_PAGES, SERVICES, BOOK_URL } from '../src/landing/search-pages.js';
import { buildBrandCategories, BRAND_CATEGORIES } from './build-brand-categories.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const apiOut = path.join(root, 'api');
const SITE = 'https://sixxab.ai';
const TITLE = 'SIXXAB AI | More customers. More revenue. One AI executive team.';
const DESC = 'AI agents that win customers and grow revenue for founders and small businesses: marketing, sales, operations and finance, run every day. You approve every move.';

fs.rmSync(dist, { recursive: true, force: true });
fs.rmSync(apiOut, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
fs.mkdirSync(path.join(dist, 'icons'), { recursive: true });
// Landing visuals (content/media/*.webp) are served as-is from /media.
fs.cpSync(path.join(root, 'content', 'media'), path.join(dist, 'media'), { recursive: true });
// SIXXAB Brands (brands.sixxab.ai): a static launch page with no build step; vercel.json sends that host's / to /brands.
fs.cpSync(path.join(root, 'content', 'brands'), path.join(dist, 'brands'), { recursive: true });
// Brands questions are kept in brands.js (which translates them on the page); write the English text into the
// HTML too, with FAQPage and Organization data, so search engines and AI crawlers that don't run scripts can read it.
{
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const src = fs.readFileSync(path.join(root, 'content', 'brands', 'brands.js'), 'utf8');
  const m = src.match(/const FAQ=(\[\[[\s\S]*?\]\]);/);
  if (!m) throw new Error('brands.js FAQ list not found');
  const brandFaq = new Function(`return ${m[1]}`)();
  const file = path.join(dist, 'brands', 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  const slot = '<div id="faqs" style="margin-top:18px"></div>';
  if (!html.includes(slot)) throw new Error('brands FAQ slot not found');
  html = html.replace(slot, `<div id="faqs" style="margin-top:18px">${brandFaq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>`);
  const brandFaqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: brandFaq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
  html = html.replace('</head>', `${familyGraph([{ '@type': 'WebSite', '@id': 'https://brands.sixxab.ai/#site', name: 'SIXXAB Brands', url: 'https://brands.sixxab.ai/brands', publisher: { '@id': 'https://brands.sixxab.ai/#org' } }])}\n<script type="application/ld+json">${JSON.stringify(brandFaqLd)}</script>\n</head>`);
  fs.writeFileSync(file, html);
  // Dec 31: the clean landing (S's banalo.business standard) becomes brands.sixxab.ai/brands; the full page, with every
  // category, store, service, price and the whole FAQ, moves to /brands/all. Its links are absolute, so they keep working.
  const clean = path.join(root, 'content', 'clean', 'brands.html');
  if (fs.existsSync(clean)) {
    fs.mkdirSync(path.join(dist, 'brands', 'all'), { recursive: true });
    fs.writeFileSync(path.join(dist, 'brands', 'all', 'index.html'), html.replace('<link rel="canonical" href="https://brands.sixxab.ai/brands">', '<link rel="canonical" href="https://brands.sixxab.ai/brands/all">'));
    let landing = fs.readFileSync(clean, 'utf8');
    landing = landing.replace('</head>', `${familyGraph([{ '@type': 'WebSite', '@id': 'https://brands.sixxab.ai/#site', name: 'SIXXAB Brands', url: 'https://brands.sixxab.ai/brands', publisher: { '@id': 'https://brands.sixxab.ai/#org' } }])}\n</head>`);
    fs.writeFileSync(file, landing);
  }
}

const common = { bundle: true, minify: true, sourcemap: false, target: ['es2020'], jsx: 'automatic', legalComments: 'none', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' } };

// 1. Client bundles
await esbuild.build({
  ...common,
  entryPoints: { relaunch: 'src/entries/relaunch.ts', modernize: 'src/entries/modernize.ts', landing: 'src/entries/landing.tsx', login: 'src/entries/login.tsx', app: 'src/entries/app.tsx', marketing: 'src/entries/marketing.tsx', brandsapp: 'src/entries/brandsapp.tsx', cxo: 'src/entries/cxo.tsx', school: 'src/entries/school.tsx', fundraising: 'src/entries/fundraising.ts' },
  outdir: path.join(dist, 'assets'),
  format: 'esm',
  splitting: true,
  chunkNames: 'chunk-[hash]',
  entryNames: '[name]-[hash]',
  metafile: true,
  absWorkingDir: root,
}).then((r) => fs.writeFileSync(path.join(root, '.build-meta.json'), JSON.stringify(r.metafile.outputs)));
const outputs = JSON.parse(fs.readFileSync(path.join(root, '.build-meta.json'), 'utf8'));
fs.rmSync(path.join(root, '.build-meta.json'));
const asset = (entry) => '/' + path.relative(dist, path.join(root, Object.keys(outputs).find((k) => outputs[k].entryPoint === entry)));

// 2. CSS (hashed)
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
const landingCss = fs.readFileSync('src/landing/styles.css', 'utf8') + '\nhtml{scroll-behavior:smooth}\n';
const appCss = fs.readFileSync('src/app/app.css', 'utf8');
const lcName = `/assets/landing-${hash(landingCss)}.css`;
const acName = `/assets/app-${hash(appCss)}.css`;
fs.writeFileSync(path.join(dist, lcName), landingCss);
fs.writeFileSync(path.join(dist, acName), appCss);

// 3. Prerender the landing page (SEO + instant paint), then hydrate on the client.
const ssrFile = path.join(root, '.ssr.mjs');
await esbuild.build({ ...common, minify: false, entryPoints: ['scripts/ssr-entry.tsx'], outfile: ssrFile, format: 'esm', platform: 'node', absWorkingDir: root, external: ['react', 'react-dom'] });
const { render } = await import(pathToFileURL(ssrFile).href + `?t=${Date.now()}`);
const landingHtml = render();
fs.rmSync(ssrFile);

// SIXXAB family SX mark (viewBox 0 0 50 42), gold on navy.
const SX_PATH = 'M16,0 L49.4,0 L49,1.6 L36.4,19.6 L48.8,40.3 Q49.2,41.8 47.7,41.8 L32.8,41.8 Q30.6,41.7 31.4,40.4 L33.4,37.7 Q34,37.1 35,37.1 L38.3,37.1 L28.2,19.8 L21.8,11.2 Q21.1,9.2 23,9.1 L27,9.2 L32,15.9 L38.9,8.2 L40.3,5.8 Q40.5,5 39.4,5 L16.4,5 Q13.6,5.4 13.9,8.4 L14.3,10.3 L22.4,20.1 C28.5,26 29.5,31 27.6,35.8 C26.1,39.4 23.5,41.6 20.2,41.7 L1.4,41.8 Q0,41.7 0.4,40.2 L1.6,37.6 L6.4,30.9 L10.3,30.9 Q11.2,31.3 10.8,32.2 L9.2,35.4 Q9,36.8 10.3,36.8 L19.8,36.6 C22.8,35.5 23.6,32 21.9,29 L9.3,14.4 C7.6,12 7.4,6.5 9.5,3.5 C11,1.5 13,0.3 16,0 Z';
const SX_GRAD = '<linearGradient id="sx" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F3D27A"/><stop offset="1" stop-color="#C8962F"/></linearGradient>';
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const head = ({ title = TITLE, desc = DESC, pathName = '/', css, manifest = '/manifest.webmanifest', appName = 'SIXXAB', site = SITE, image = `${SITE}/og.png`, imageAlt = '' }) => `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${site}${pathName}">
<meta name="theme-color" content="#FAF7F0">
<meta property="og:type" content="website">
<meta property="og:site_name" content="SIXXAB AI">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${site}${pathName}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">${imageAlt ? `\n<meta property="og:image:alt" content="${esc(imageAlt)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${image}">
<link rel="icon" href="/icons/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="manifest" href="${manifest}">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${appName}">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500..800&family=Inter:wght@400..700&family=Sora:wght@600;700&family=Bricolage+Grotesque:opsz,wght@12..96,600..800&family=Manrope:wght@300..800&family=Montserrat:wght@600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${css}">`;

const page = ({ body, script, ...h }) => `<!doctype html>
<html lang="en">
<head>
${head(h)}
</head>
<body>
<div id="root">${body}</div>
${script ? `<script type="module" src="${script}"></script>` : ''}
</body>
</html>
`;

const faqLd = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: HOME_FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
// Home page data: the SIXXAB family graph (same names, descriptions and logo on every SIXXAB site), the site, each
// offer as Service data, and the home page questions.
const homeLd = familyGraph([{ '@type': 'WebSite', '@id': `${SITE}/#site`, name: 'SIXXAB AI', url: `${SITE}/`, publisher: { '@id': `${SITE}/#org` } }, ...SERVICES]);
fs.writeFileSync(path.join(dist, 'index.html'), page({ body: landingHtml, script: asset('src/entries/landing.tsx'), css: lcName }).replace('</head>', `${homeLd}\n<script type="application/ld+json">${faqLd}</script>\n</head>`));
fs.writeFileSync(path.join(dist, 'login.html'), page({ title: 'Sign in | SIXXAB AI', pathName: '/login', body: '', script: asset('src/entries/login.tsx'), css: acName }));
fs.mkdirSync(path.join(dist, 'app'), { recursive: true });
fs.writeFileSync(path.join(dist, 'app', 'index.html'), page({ title: 'Workspace | SIXXAB AI', pathName: '/app', body: '', script: asset('src/entries/app.tsx'), css: acName }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"'));
// The SIXXAB Brands founder dashboard (sixxab.ai/brands/app): same sign-in as /app, not indexed.
fs.mkdirSync(path.join(dist, 'brands', 'app'), { recursive: true });
fs.writeFileSync(path.join(dist, 'brands', 'app', 'index.html'), page({ title: 'Dashboard | SIXXAB Brands', desc: 'Your brand dashboard: co-founder chat, makers, store, catalog and orders.', pathName: '/brands/app', body: '', script: asset('src/entries/brandsapp.tsx'), css: acName }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"'));
// The marketing app: the AI marketing agency on its own, installable as its own phone app (own manifest and start page).
fs.mkdirSync(path.join(dist, 'marketing'), { recursive: true });
fs.writeFileSync(path.join(dist, 'marketing', 'index.html'), page({ title: 'Marketing | SIXXAB AI', desc: 'Your AI marketing agency: ads, posts, leads and results in one place.', pathName: '/marketing', body: '', script: asset('src/entries/marketing.tsx'), css: acName, manifest: '/marketing.webmanifest', appName: 'Marketing' }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"'));
// The CxO Network (cxo.sixxab.com): experienced leaders and emerging talent who deliver SIXXAB's AI projects. Its three
// shareable pages (the landing page, /apply and /partners) each get their own social preview card: title, description
// and a 1200x630 picture made from SIXXAB's own images. They stay out of search (noindex) until the public launch;
// link previews on LinkedIn, WhatsApp, X and Facebook still work.
{
  const shareFile = path.join(root, '.cxo-share.mjs');
  await esbuild.build({ ...common, minify: false, entryPoints: ['src/app/cxoShare.ts'], outfile: shareFile, format: 'esm', platform: 'node', absWorkingDir: root });
  const { SHARE_PAGES, CXO_SITE } = await import(pathToFileURL(shareFile).href + `?t=${Date.now()}`);
  fs.rmSync(shareFile);
  fs.mkdirSync(path.join(dist, 'og'), { recursive: true });
  const wrap = (s, max) => s.split(' ').reduce((lines, w) => { const last = lines[lines.length - 1]; if (last && (last + ' ' + w).length <= max) lines[lines.length - 1] = last + ' ' + w; else lines.push(w); return lines; }, []);
  for (const [key, p] of Object.entries(SHARE_PAGES)) {
    const titleLines = wrap(p.cardTitle, 20).slice(0, 3);
    const lineLines = wrap(p.cardLine, 44).slice(0, 2);
    const ty = 236;
    const card = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><defs>${SX_GRAD}<linearGradient id="fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#071426" stop-opacity=".97"/><stop offset=".46" stop-color="#071426" stop-opacity=".88"/><stop offset=".72" stop-color="#071426" stop-opacity=".25"/><stop offset="1" stop-color="#071426" stop-opacity="0"/></linearGradient></defs>`
      + `<rect width="1200" height="630" fill="url(#fade)"/><g transform="translate(64 58) scale(1.05)"><path fill="url(#sx)" d="${SX_PATH}"/></g>`
      + `<text x="132" y="92" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" font-weight="bold" letter-spacing="6" fill="#E7C766">SIXXAB <tspan fill="#9fb0c8" font-weight="normal" letter-spacing="4">CxO NETWORK</tspan></text>`
      + titleLines.map((l, i) => `<text x="64" y="${ty + i * 70}" font-family="DejaVu Serif, Georgia, serif" font-size="60" font-weight="bold" fill="#F3EBD8">${esc(l)}</text>`).join('')
      + lineLines.map((l, i) => `<text x="64" y="${ty + titleLines.length * 70 + 22 + i * 38}" font-family="DejaVu Sans, Arial, sans-serif" font-size="27" fill="#c9d4e5">${esc(l)}</text>`).join('')
      + `<rect x="64" y="540" width="56" height="3" fill="#E7C766"/><text x="64" y="586" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" font-weight="bold" fill="#E7C766">cxo.sixxab.com${key === 'network' ? '' : esc(p.path)}</text></svg>`;
    const bg = await sharp(path.join(root, 'content', 'media', p.image)).resize(1200, 630, { fit: 'cover', position: key === 'apply' ? 'top' : 'centre' }).toBuffer();
    await sharp(bg).composite([{ input: Buffer.from(card) }]).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(dist, p.og.slice(1)));
    const dir = path.join(dist, p.file.slice(1));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), page({
      title: p.title, desc: p.description, pathName: key === 'network' ? '/cxo' : p.path, site: CXO_SITE, image: `${CXO_SITE}${p.og}`, imageAlt: `${p.cardTitle}: SIXXAB CxO Network`,
      body: '', script: asset('src/entries/cxo.tsx'), css: acName,
    }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"'));
  }
}

// 4. Legal pages
const legalSrc = JSON.parse(fs.readFileSync('content/legal.json', 'utf8'));
for (const [slug, doc] of Object.entries(legalSrc)) {
  const body = `<main class="legal"><p style="margin:0 0 28px"><a href="/" class="brand" aria-label="SIXXAB AI home"><svg viewBox="0 0 50 42" width="40" height="34" aria-hidden="true" style="display:block"><defs>${SX_GRAD}</defs><path fill="url(#sx)" d="${SX_PATH}"/></svg><span class="brand-wm"><span class="brand-word">SIXXAB</span><span class="brand-ai"><i></i>AI<i></i></span></span></a></p><h1>${doc.title}</h1><p class="muted">Effective ${doc.effective}</p>${doc.sections.map((s) => `<h2>${s.h}</h2>${s.p.map((x) => `<p>${x}</p>`).join('')}`).join('')}</main>`;
  fs.writeFileSync(path.join(dist, `${slug}.html`), page({ title: `${doc.title} | SIXXAB AI`, desc: slug === 'privacy' ? 'How SIXXAB LLC collects, uses and protects your data when you use sixxab.ai and its AI agents.' : 'The terms for using sixxab.ai and its AI agents, run by SIXXAB LLC.', pathName: `/${slug}`, body, css: acName }));
}
// Investor relations page (static; describes the business only, no offering terms).
fs.writeFileSync(path.join(dist, 'investors.html'), page({ title: 'Investors | SIXXAB AI', desc: 'SIXXAB AI investor relations: the autonomous business platform for founders.', pathName: '/investors', body: fs.readFileSync('content/investors.html', 'utf8'), css: lcName }));
// Fundraising guide (static): the founder and partner raise process plus the checked fund list, rendered from
// core/vc-funds.ts and core/raise-process.ts. Kept out of search (noindex, not in the sitemap) until it goes live.
{
  const frFile = path.join(root, '.fundraising-page.mjs');
  await esbuild.build({ ...common, minify: false, entryPoints: ['src/fundraising-page.ts'], outfile: frFile, format: 'esm', platform: 'node', absWorkingDir: root });
  const fr = await import(pathToFileURL(frFile).href + `?t=${Date.now()}`);
  fs.rmSync(frFile);
  fs.writeFileSync(path.join(dist, 'fundraising.html'), page({ title: fr.FUNDRAISING_TITLE, desc: fr.FUNDRAISING_DESC, pathName: fr.FUNDRAISING_PATH, body: fr.renderFundraisingPage({ sxPath: SX_PATH }), script: asset('src/entries/fundraising.ts'), css: lcName }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"'));
}
// AI Automation service page (static): fixed-scope AI automation projects delivered by CxO Network pods.
// Kept out of search (noindex, not in the sitemap) until it goes live.
fs.writeFileSync(path.join(dist, 'automation.html'), page({ title: 'AI Automation projects | SIXXAB AI', desc: 'Your busiest process, automated in weeks by a certified pod of fractional leaders and AI agents. You approve every step.', pathName: '/automation', body: fs.readFileSync('content/automation.html', 'utf8'), css: lcName }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"').replace('</head>', `${familyGraph([SERVICES.find((x) => x['@id'].endsWith('#ai-automation'))])}\n</head>`));
// SIXXAB Modernize (working name) service page: AI modernization with the Modernization Scan, Rewrite Studio, Test Lab and
// Project Desk (src/entries/modernize.ts). noindex until Sunil opens it.
fs.writeFileSync(path.join(dist, 'modernize.html'), page({ title: 'SIXXAB Modernize: AI modernization for apps, databases and infrastructure | SIXXAB AI', desc: 'Score your old apps, databases and servers for free, then rebuild them with AI and test old and new side by side before you switch. For US small and mid-size businesses.', pathName: '/modernize', body: fs.readFileSync('content/modernize.html', 'utf8'), script: asset('src/entries/modernize.ts'), css: lcName }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"'));
// SIXXAB Workforce AI (static, no bundling): service page, Workforce AI Check and client portal under /workforce.
// Kept out of search (noindex, not in the sitemap) until it goes live.
buildWorkforce(dist);
// SIXXAB Relaunch service page (static): audit an existing business (search, AI answers, website, offer, reviews) and relaunch it.
// Kept out of search (noindex, not in the sitemap) until it goes live.
fs.writeFileSync(path.join(dist, 'relaunch.html'), page({ title: 'SIXXAB Revive: relaunch your business, audit, fix and get found again | SIXXAB AI', desc: 'AI agents audit how customers find your business on Google, in AI answers and on your website, then we relaunch it in about 30 days. You approve every change.', pathName: '/relaunch', body: fs.readFileSync('content/relaunch.html', 'utf8'), script: asset('src/entries/relaunch.ts'), css: lcName }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"').replace('</head>', `${familyGraph([SERVICES.find((x) => x['@id'].endsWith('#revive'))])}\n</head>`));
// Qualified appointments offer page (static). Kept out of search until it goes live.
fs.writeFileSync(path.join(dist, 'appointments.html'), page({ title: 'Qualified sales appointments | SIXXAB AI', desc: 'AI-powered Meta advertising, pre-qualified VSL funnels and sales optimization that deliver qualified bookings, month after month.', pathName: '/appointments', body: fs.readFileSync('content/appointments.html', 'utf8'), css: lcName }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"'));
// SIXXAB School cohorts (sixxab.ai/school): Real Life Foundations cohort 1. Kept out of search until it launches publicly.
fs.mkdirSync(path.join(dist, 'school'), { recursive: true });
fs.writeFileSync(path.join(dist, 'school', 'index.html'), page({ title: 'Real Life Foundations, cohort 1 | SIXXAB School', desc: 'Six weeks to a one-year plan for your whole life, taught live by Sunil Kattikar from February 1, 2027. Weeks 1 and 2 are free.', pathName: '/school', body: '', script: asset('src/entries/school.tsx'), css: acName }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"'));
// The not-found page must not claim to be the home page: no canonical, and kept out of search.
fs.writeFileSync(path.join(dist, '404.html'), page({ title: 'Not found | SIXXAB AI', body: '<main class="legal"><h1>Page not found</h1><p><a href="/">Go to the SIXXAB AI home page</a></p></main>', css: acName }).replace(/<link rel="canonical"[^>]*>\n/, '<meta name="robots" content="noindex">\n'));

// 5. PWA: icons, manifest, service worker, OG image, robots, sitemap
const markSvg = (size, pad) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="#071426"/><defs>${SX_GRAD}<radialGradient id="g" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#E7C766" stop-opacity=".25"/><stop offset="1" stop-color="#071426" stop-opacity="0"/></radialGradient></defs><rect width="${size}" height="${size}" fill="url(#g)"/><g transform="translate(${pad} ${(size - (size - 2 * pad) * 42 / 50) / 2}) scale(${(size - 2 * pad) / 50})"><path fill="url(#sx)" d="${SX_PATH}"/></g></svg>`;
const icons = [['icon-192.png', 192, 36], ['icon-512.png', 512, 96], ['maskable-512.png', 512, 140], ['apple-touch-icon.png', 180, 34], ['favicon-32.png', 32, 4]];
for (const [name, size, pad] of icons) await sharp(Buffer.from(markSvg(size, pad))).png().toFile(path.join(dist, 'icons', name));
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#071426"/><defs>${SX_GRAD}<radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#E7C766" stop-opacity=".22"/><stop offset=".35" stop-color="#0f2747" stop-opacity=".6"/><stop offset="1" stop-color="#071426" stop-opacity="0"/></radialGradient></defs><rect width="1200" height="630" fill="url(#g)"/><g transform="translate(80 72) scale(1.3)"><path fill="url(#sx)" d="${SX_PATH}"/></g><text x="160" y="122" font-family="DejaVu Sans, Arial, sans-serif" font-size="40" font-weight="bold" letter-spacing="8" fill="#E7C766">SIXXAB <tspan fill="#C9A227">AI</tspan></text><text x="80" y="330" font-family="DejaVu Serif, Georgia, serif" font-size="66" fill="#F3EBD8">Grow your revenue with AI.</text><text x="80" y="420" font-family="DejaVu Sans, Arial, sans-serif" font-size="36" fill="#E7C766">AI agents for marketing, sales, operations, finance.</text><text x="80" y="540" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" fill="#9fb0c8">You approve every move · sixxab.ai</text></svg>`;
await sharp(Buffer.from(og)).png().toFile(path.join(dist, 'og.png'));

fs.writeFileSync(path.join(dist, 'manifest.webmanifest'), JSON.stringify({
  name: 'SIXXAB AI', short_name: 'SIXXAB', description: DESC, start_url: '/app?tab=home', scope: '/', display: 'standalone', orientation: 'portrait',
  background_color: '#FAF7F0', theme_color: '#FAF7F0',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2));

fs.writeFileSync(path.join(dist, 'marketing.webmanifest'), JSON.stringify({
  id: '/marketing', name: 'SIXXAB Marketing', short_name: 'Marketing', description: 'Your AI marketing agency: ads, posts, leads and results in one place.',
  start_url: '/marketing', scope: '/marketing', display: 'standalone', orientation: 'portrait', background_color: '#FAF7F0', theme_color: '#FAF7F0',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2));

const precache = ['/', '/login', '/app', '/marketing', '/cxo', lcName, acName, ...Object.keys(outputs).filter((k) => k.endsWith('.js')).map((k) => '/' + path.relative(dist, path.join(root, k)))];
const version = hash(precache.join('|') + landingHtml.length);
fs.writeFileSync(path.join(dist, 'sw.js'), `// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-${version}';
const PRECACHE = ${JSON.stringify(precache)};
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match(url.pathname.startsWith('/app') ? '/app' : url.pathname.startsWith('/marketing') ? '/marketing' : url.pathname.startsWith('/cxo') ? '/cxo' : '/'))));
    return;
  }
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
`);
// Search engines stay out of the CxO Network until launch; link-preview bots may read its pages so shared links unfurl.
// Pages built around common searches ("AI agents for small business", "AI marketing agent"): static, indexed, in the
// sitemap and llms.txt, each with its questions as FAQPage data and its offer as Service data.
{
  const e = (t) => esc(t).replace(/&lt;b&gt;/g, '<b>').replace(/&lt;\/b&gt;/g, '</b>');
  for (const p of SEARCH_PAGES) {
    const service = SERVICES.find((x) => x.url === `${SITE}${p.path}`);
    const faqData = { '@type': 'FAQPage', mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
    const crumbs = { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'SIXXAB AI', item: `${SITE}/` }, { '@type': 'ListItem', position: 2, name: p.h1, item: `${SITE}${p.path}` }] };
    const body = `<main class="sp"><p class="sp-crumb"><a href="/" class="brand" aria-label="SIXXAB AI home"><svg viewBox="0 0 50 42" width="34" height="29" aria-hidden="true" style="display:block"><defs>${SX_GRAD}</defs><path fill="url(#sx)" d="${SX_PATH}"/></svg><span class="brand-wm"><span class="brand-word">SIXXAB</span><span class="brand-ai"><i></i>AI<i></i></span></span></a></p>
<p class="sp-kicker">${esc(p.kicker)}</p><h1>${esc(p.h1)}</h1><p class="sp-lead">${esc(p.lead)}</p>
<p class="sp-cta"><a class="sp-btn" href="${BOOK_URL}" target="_blank" rel="noopener">Book a free strategy call</a><span>30 minutes with founder Sunil Kattikar. You leave with your plan for the first 90 days.</span></p>
${p.sections.map(([h, paras]) => `<section><h2>${esc(h)}</h2>${paras.map((x) => `<p>${e(x)}</p>`).join('')}</section>`).join('\n')}
<section><h2>Questions</h2>${p.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>
<section class="sp-end"><h2>Your next 90 days, planned in one call.</h2><p>Book 30 minutes with Sunil Kattikar, founder of SIXXAB AI. You leave with where your business stands, the plan that fits, and your first 90 days with AI agents.</p><p class="sp-cta"><a class="sp-btn" href="${BOOK_URL}" target="_blank" rel="noopener">Book a free strategy call</a></p><p>Also see: <a href="${p.related[0]}">${esc(p.related[1])}</a> · <a href="/">SIXXAB AI home</a> · <a href="/#pricing">Pricing</a></p></section>
</main>
<style>.sp{max-width:780px;margin:0 auto;padding:40px 22px 80px;color:#14213D;font:17px/1.7 Inter,system-ui,sans-serif}.sp h1{font:600 clamp(32px,5vw,48px)/1.12 'Plus Jakarta Sans',Inter,sans-serif;margin:8px 0 16px}.sp h2{font:600 24px/1.3 'Plus Jakarta Sans',Inter,sans-serif;margin:40px 0 10px}.sp p{margin:0 0 14px;color:#374151}.sp-kicker{font-size:13px;color:#8A6A0F;margin:28px 0 0!important}.sp-lead{font-size:19px;color:#14213D!important}.sp-cta{display:flex;flex-wrap:wrap;align-items:center;gap:14px;margin:22px 0!important}.sp-cta span{font-size:14px;color:#4B5563}.sp-btn{display:inline-flex;align-items:center;min-height:46px;padding:10px 22px;border-radius:999px;background:linear-gradient(180deg,#E7C766,#C9A227);color:#1a1405;font-weight:600;text-decoration:none}.sp details{border-top:1px solid rgba(201,162,39,.25);padding:12px 0}.sp summary{cursor:pointer;font-weight:600;color:#14213D}.sp-end{margin-top:48px;padding:28px;border-radius:22px;border:1px solid rgba(201,162,39,.2);background:rgba(20,33,61,.03)}.sp a{color:#8A6A0F}.sp .brand{color:#14213D;text-decoration:none}</style>`;
    fs.writeFileSync(path.join(dist, `${p.path.slice(1)}.html`), page({ title: p.title, desc: p.desc, pathName: p.path, body, css: lcName }).replace('</head>', `${familyGraph([service, faqData, crumbs].filter(Boolean))}\n</head>`));
  }
}
const brandCategoryUrls = buildBrandCategories(dist, root);
const PREVIEW_BOTS = ['LinkedInBot', 'Twitterbot', 'facebookexternalhit', 'Facebot', 'WhatsApp', 'Slackbot-LinksExpanding', 'TelegramBot', 'Discordbot'];
fs.writeFileSync(path.join(dist, 'robots.txt'), `${PREVIEW_BOTS.map((b) => `User-agent: ${b}`).join('\n')}\nAllow: /cxo\nAllow: /apply\nAllow: /partners\nAllow: /doors\nAllow: /og/\nAllow: /media/\nDisallow: /cxo/p/\nDisallow: /p/\nDisallow: /app\nDisallow: /marketing\nDisallow: /brands/app\nDisallow: /brands/shop\n\nUser-agent: *\nAllow: /\nDisallow: /app\nDisallow: /marketing\nDisallow: /brands/app\nDisallow: /brands/shop\nDisallow: /cxo\nDisallow: /p/\nDisallow: /apply\nDisallow: /partners\nDisallow: /doors\nSitemap: ${SITE}/sitemap.xml\nSitemap: https://brands.sixxab.ai/brands-sitemap.xml\nSitemap: ${SITE}/estates-sitemap.xml\n`);
fs.writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', ...SEARCH_PAGES.map((p) => p.path), '/investors', '/privacy', '/terms'].map((p) => `<url><loc>${SITE}${p}</loc></url>`).join('')}</urlset>\n`);
// SIXXAB Brands lives on its own host (brands.sixxab.ai), so it gets its own sitemap; robots.txt points to it.
fs.writeFileSync(path.join(dist, 'brands-sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://brands.sixxab.ai/brands</loc></url><url><loc>https://brands.sixxab.ai/brands/all</loc></url>${brandCategoryUrls.map((u) => `<url><loc>${u}</loc></url>`).join('')}</urlset>\n`);
await buildBazaar(dist);
// SIXXAB Estates (sixxab.ai/estates): search, dashboards and city pages. Kept out of search until content/estates/site.json says public.
await buildEstates(dist);
// SIXXAB Campus (sixxab.ai/campus): education directory and demo dashboards, kept out of search.
await buildCampus(dist);
// SIXXAB Local (sixxab.ai/local): eleven neighbourhood services in twelve languages and their portal, kept out of search.
await buildLocal(dist);
await buildFinserv(dist);
await buildHealth(dist);
await buildAgri(dist);
await buildTech(dist);
// llms.txt: a plain-text guide for AI assistants to what SIXXAB AI offers (only public, indexable pages).
fs.writeFileSync(path.join(dist, 'llms.txt'), fs.readFileSync('content/llms.txt', 'utf8'));

// 5a. Zabby, the first-level support chat (content/helpdesk/helpdesk.js), on every page of every portal. Left out:
// a founder's own store (brands/shop), which belongs to that founder's customers, not to SIXXAB support.
{
  const widget = fs.readFileSync(path.join(root, 'content', 'helpdesk', 'helpdesk.js'), 'utf8');
  const file = `/assets/helpdesk-${hash(widget)}.js`;
  fs.writeFileSync(path.join(dist, file), widget);
  // A stable address for the other SIXXAB sites (school, library, money), which load it from https://sixxab.ai/helpdesk.js.
  fs.writeFileSync(path.join(dist, 'helpdesk.js'), widget);
  const tag = `<script src="${file}" defer></script>`;
  const skip = new Set([path.join(dist, 'brands', 'shop', 'index.html')]);
  const walkHtml = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkHtml(path.join(dir, e.name)) : e.name.endsWith('.html') ? [path.join(dir, e.name)] : []));
  let n = 0;
  for (const f of walkHtml(dist)) {
    if (skip.has(f)) continue;
    const html = fs.readFileSync(f, 'utf8');
    if (html.includes('/assets/helpdesk-')) continue;
    const at = html.lastIndexOf('</body>');
    fs.writeFileSync(f, at >= 0 ? `${html.slice(0, at)}${tag}\n${html.slice(at)}` : `${html}\n${tag}\n`);
    n++;
  }
  console.log(`Support chat added to ${n} pages`);
}

// 5a2. Share and follow bar (content/social/social.js) above the footer of every SIXXAB landing page. The script itself
// decides which pages show it; it is added to the same pages as Zabby and served at https://sixxab.ai/social.js for the other sites.
{
  const widget = fs.readFileSync(path.join(root, 'content', 'social', 'social.js'), 'utf8');
  const file = `/assets/social-${hash(widget)}.js`;
  fs.writeFileSync(path.join(dist, file), widget);
  fs.writeFileSync(path.join(dist, 'social.js'), widget);
  const tag = `<script src="${file}" defer></script>`;
  const skip = new Set([path.join(dist, 'brands', 'shop', 'index.html')]);
  const walkHtml = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkHtml(path.join(dir, e.name)) : e.name.endsWith('.html') ? [path.join(dir, e.name)] : []));
  let n = 0;
  for (const f of walkHtml(dist)) {
    if (skip.has(f)) continue;
    const html = fs.readFileSync(f, 'utf8');
    if (html.includes('/assets/social-')) continue;
    const at = html.lastIndexOf('</body>');
    fs.writeFileSync(f, at >= 0 ? `${html.slice(0, at)}${tag}\n${html.slice(at)}` : `${html}\n${tag}\n`);
    n++;
  }
  console.log(`Share and follow script added to ${n} pages`);
}

// 5b. Build info for the admin Governance tab: code size, tests, security config (no secrets).
{
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const src = ['core', 'server', 'src', 'scripts'].flatMap((d) => walk(d)).filter((f) => /\.(ts|tsx|mjs)$/.test(f) && !f.endsWith('build-info.ts'));
  const lines = src.reduce((n, f) => n + fs.readFileSync(f, 'utf8').split('\n').length, 0);
  const tests = walk('tests').filter((f) => /\.test\.ts$/.test(f)).reduce((n, f) => n + (fs.readFileSync(f, 'utf8').match(/^test\(/gm) ?? []).length, 0);
  const e2e = (fs.readFileSync('tests/e2e.mjs', 'utf8').match(/^await check\(/gm) ?? []).length;
  const migrations = walk('supabase/migrations').map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const rlsTables = (migrations.match(/enable row level security/gi) ?? []).length;
  const cspHeader = /Content-Security-Policy/.test(fs.readFileSync('vercel.json', 'utf8'));
  const apiRoutes = fs.readdirSync('server/api').filter((f) => f.endsWith('.ts')).length;
  const info = { builtAt: new Date().toISOString(), files: src.length, lines, tests, e2e, rlsTables, cspHeader, apiRoutes };
  fs.writeFileSync('server/build-info.ts', `// Generated by scripts/build.mjs. Do not edit.\nexport const BUILD_INFO = ${JSON.stringify(info, null, 2)};\n`);
}

// 6. API functions: one bundled ESM file per route, no node_modules needed at runtime.
const routes = fs.readdirSync('server/api').filter((f) => f.endsWith('.ts'));
// Vercel Hobby allows at most 12 functions per deployment; fail here rather than at deploy time.
const MAX_FUNCTIONS = 12;
if (routes.length > MAX_FUNCTIONS) throw new Error(`server/api has ${routes.length} routes; Vercel Hobby allows ${MAX_FUNCTIONS}. Add new endpoints to server/api/platform.ts instead.`);
await esbuild.build({
  entryPoints: routes.map((f) => path.join('server/api', f)),
  outdir: apiOut,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: ['node20'],
  minify: false,
  legalComments: 'none',
  logLevel: 'warning',
  absWorkingDir: root,
  banner: { js: '// Generated by scripts/build.mjs from server/api. Do not edit.' },
});

const size = (dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).length;
console.log(`Built dist/ (${size(dist)} files) and api/ (${routes.length} routes)`);
