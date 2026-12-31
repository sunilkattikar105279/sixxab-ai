// SIXXAB Workforce AI (sixxab.ai/workforce): service page, free assessment tool and client portal.
// Static pages with no build step beyond wrapping each page in the shared head, nav and footer.
// Kept out of search (noindex, not in the sitemap) until it goes live. Usage: node scripts/build-workforce.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'content', 'workforce');
const BOOK = 'https://calendar.app.google/NoUzn3rFzoXdmwSh9';
const MARK = '<svg viewBox="0 0 50 42" width="34" height="29" aria-hidden="true"><defs><linearGradient id="sxa" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D9B347"/><stop offset="1" stop-color="#A8801A"/></linearGradient></defs><path fill="url(#sxa)" d="M16,0 L49.4,0 L49,1.6 L36.4,19.6 L48.8,40.3 Q49.2,41.8 47.7,41.8 L32.8,41.8 Q30.6,41.7 31.4,40.4 L33.4,37.7 Q34,37.1 35,37.1 L38.3,37.1 L28.2,19.8 L21.8,11.2 Q21.1,9.2 23,9.1 L27,9.2 L32,15.9 L38.9,8.2 L40.3,5.8 Q40.5,5 39.4,5 L16.4,5 Q13.6,5.4 13.9,8.4 L14.3,10.3 L22.4,20.1 C28.5,26 29.5,31 27.6,35.8 C26.1,39.4 23.5,41.6 20.2,41.7 L1.4,41.8 Q0,41.7 0.4,40.2 L1.6,37.6 L6.4,30.9 L10.3,30.9 Q11.2,31.3 10.8,32.2 L9.2,35.4 Q9,36.8 10.3,36.8 L19.8,36.6 C22.8,35.5 23.6,32 21.9,29 L9.3,14.4 C7.6,12 7.4,6.5 9.5,3.5 C11,1.5 13,0.3 16,0 Z"/></svg>';

const PAGES = [
  { file: 'index', out: 'index.html', path: '/workforce', nav: 'service', title: 'SIXXAB Workforce AI | Autonomous AI teams for every business function', desc: 'Move the repeat work in support, finance, sales operations, HR and operations to autonomous AI teams, each supervised by a named person. Free check, business case, pilot and rollout.' },
  { file: 'check', out: 'check.html', path: '/workforce/check', nav: 'check', title: 'Free Workforce AI Check | SIXXAB Workforce AI', desc: 'Map your functions, roles and tasks, see which work autonomous AI teams can take on, and get a business case with estimates in about 10 minutes.', script: 'check.js' },
  { file: 'portal', out: 'portal.html', path: '/workforce/portal', nav: 'portal', title: 'Client portal | SIXXAB Workforce AI', desc: 'Your autonomous teams, approvals, realized value, people plan and roadmap in one place.', script: 'portal.js' },
];

const nav = (cur) => `<header class="top"><div class="w"><nav class="top" aria-label="Main"><a class="brand" href="/workforce" aria-label="SIXXAB Workforce AI home">${MARK}<span><b>SIXXAB</b><small>Workforce AI</small></span></a><div class="links"><a class="opt" href="/workforce#how">How it works</a><a class="opt" href="/workforce#offer">Pricing</a><a href="/workforce/portal"${cur === 'portal' ? ' aria-current="page"' : ''}>Client portal</a><a class="btn sm pri" href="/workforce/check"${cur === 'check' ? ' aria-current="page"' : ''}>Free check</a></div></nav></div></header>`;
const foot = `<footer><div class="w foot-grid"><div><span class="brand">${MARK}<span><b>SIXXAB</b><small>Workforce AI</small></span></span><p class="small" style="margin-top:12px">Autonomous AI teams for every function. Your people stay in charge.</p></div><div><b>Workforce AI</b><a href="/workforce/check">Free check</a><a href="/workforce/portal">Client portal</a><a href="${BOOK}" target="_blank" rel="noopener">Book a call</a></div><div><b>SIXXAB</b><a href="/">SIXXAB AI</a><a href="/modernize">SIXXAB Modernize</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div></div><div class="w foot-end">© 2026 SIXXAB AI. Savings shown on these pages are estimates, not results.</div></footer>`;

export function buildWorkforce(dist = path.join(root, 'dist')) {
  const out = path.join(dist, 'workforce');
  fs.mkdirSync(out, { recursive: true });
  for (const f of ['kit.css', 'model.js', 'check.js', 'portal.js']) fs.copyFileSync(path.join(src, f), path.join(out, f));
  // Pictures: made for SIXXAB in its navy-and-gold style (Viewmax, Dec 31, 2026); no stock photos, no third-party marks.
  fs.mkdirSync(path.join(out, 'img'), { recursive: true });
  for (const f of fs.readdirSync(path.join(src, 'img'))) if (f.endsWith('.webp')) fs.copyFileSync(path.join(src, 'img', f), path.join(out, 'img', f));
  for (const p of PAGES) {
    const body = fs.readFileSync(path.join(src, `${p.file}.src.html`), 'utf8').replaceAll('{{BOOK}}', BOOK);
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${p.title}</title>
<meta name="robots" content="noindex">
<meta name="description" content="${p.desc}">
<link rel="canonical" href="https://sixxab.ai${p.path}">
<link rel="icon" href="/icons/favicon-32.png">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600..800&family=Manrope:wght@400..800&display=swap">
<link rel="stylesheet" href="/workforce/kit.css">
${p.file === 'index' ? '<link rel="preload" as="image" href="/workforce/img/hero-teams.webp" imagesrcset="/workforce/img/hero-teams-800.webp 800w, /workforce/img/hero-teams.webp 1440w" imagesizes="(min-width:980px) 46vw, 100vw">\n' : ''}<meta name="theme-color" content="#0B2545">
<meta property="og:image" content="https://sixxab.ai/workforce/img/hero-teams.webp">
${p.script ? `<script type="module" src="/workforce/${p.script}"></script>\n` : ''}</head>
<body>${nav(p.nav)}
<main>${body}</main>
${foot}
</body></html>
`;
    fs.writeFileSync(path.join(out, p.out), html);
  }
  return PAGES.length;
}

// Run on its own (without the full site build): also add the Zabby support chat that build.mjs step 5a adds to every page,
// using the helpdesk asset already in dist, so a standalone rebuild never drops it.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const n = buildWorkforce();
  const dist = path.join(root, 'dist');
  const chat = fs.readdirSync(path.join(dist, 'assets')).find((f) => /^helpdesk-.*\.js$/.test(f));
  if (chat) for (const p of PAGES) {
    const f = path.join(dist, 'workforce', p.out);
    const html = fs.readFileSync(f, 'utf8');
    if (!html.includes('/assets/helpdesk-')) fs.writeFileSync(f, html.replace('</body>', `<script src="/assets/${chat}" defer></script>\n</body>`));
  }
  console.log(`Built dist/workforce (${n} pages${chat ? ', support chat added' : ''})`);
}
