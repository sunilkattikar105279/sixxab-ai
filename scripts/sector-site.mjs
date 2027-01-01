// The dedicated website of a SIXXAB sector project: a landing page and a catalogue page, each in English, Hindi and Marathi, in the one
// clean SIXXAB style (platform standard, steps 10 and 14). Words come from content/<id>/landing.json, prices from
// core/sector-catalog.ts, and the logo, photos and base styles from the project's clean page in content/clean/<id>.html.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), LANGS = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' };
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const FONTS = 'family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Manrope:wght@400;500;600;700&family=Montserrat:wght@600;700&family=Baloo+2:wght@600;700&family=Mukta:wght@400;600;700';
const ARROW = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CSS = `
/* sector website: what the clean kit does not have */
:root{--k:#0b2545;--a:#0f766e;--head:'Plus Jakarta Sans';--text:#0b2545}
:lang(hi),:lang(mr){--display:'Baloo 2','Plus Jakarta Sans',sans-serif;--body:'Mukta','Manrope',sans-serif;--head:'Baloo 2'}:lang(hi) h1,:lang(mr) h1,:lang(hi) h2,:lang(mr) h2,:lang(hi) h3,:lang(mr) h3{letter-spacing:0;line-height:1.2}
.lg{display:flex;gap:12px;font-size:.92rem}.lg a{text-decoration:none;color:var(--text-2);padding:8px 0}.lg [aria-current]{color:var(--text);font-weight:700}
.cost{margin:0;font-size:.95rem;color:var(--text-2)}.cost b{font-family:var(--display);font-size:1.7rem;color:var(--text);letter-spacing:-.02em}.cards .cd .cost{flex:none}
.keep{display:grid;gap:0 48px;grid-template-columns:repeat(3,minmax(0,1fr));margin-top:36px}.keep h3{font-size:1.3rem;font-weight:600;margin-bottom:8px}.keep p{margin:0;color:var(--text-2)}.keep div{border-top:2px solid var(--accent);padding-top:18px}@media(max-width:760px){.keep{grid-template-columns:1fr;gap:28px}}
@media(max-width:1000px){.top .w{height:auto;min-height:72px;flex-wrap:wrap;padding-block:12px}}@media(max-width:620px){.top .acts{width:100%;justify-content:space-between}}
.shead{padding-block:36px 12px}.shead h1{font-size:clamp(2rem,4.4vw,3rem);line-height:1.08}.shead p{color:var(--text-2);margin:10px 0 0;max-width:42rem}
#shop section{padding:0}#shop .band{padding-block:12px 64px}#shop .w{max-width:1120px;padding-inline:24px}#shop h2{font-weight:700}#shop .item p{margin:0}#shop .soon{background:var(--accent-soft);color:var(--accent-2);font-weight:600;padding:16px 20px;border-radius:12px;margin:24px 0 0}
#shop label{display:grid;gap:5px;font-weight:600}#shop input,#shop select{font:16px var(--body);min-height:48px;width:100%;padding:8px 12px;border:1.5px solid var(--k);border-radius:10px;background:#fff;color:var(--k)}#shop form{display:grid;gap:14px;align-content:start}.two{display:grid;gap:14px}@media(min-width:560px){.two{grid-template-columns:1fr 1fr}}
#shop .ck{display:flex;gap:12px;align-items:flex-start;font-weight:400;font-size:15px}#shop .ck input{width:24px;min-height:24px;flex:none;margin:0}#shop .qty input{width:84px}#shop .row label{max-width:200px}#shop .row{align-items:end}#shop .row a{align-self:center;color:var(--accent-2);font-weight:600}
`;

/** Reads the parts every page of one project shares from its clean page. */
function kitOf(id) {
  const html = fs.readFileSync(path.join(root, 'content', 'clean', `${id}.html`), 'utf8'), take = (re, what) => { const m = re.exec(html); if (!m) throw new Error(`content/clean/${id}.html has no ${what}`); return m[0]; };
  return { css: take(/(?<=<style>)[\s\S]*?(?=<\/style>)/, 'styles'), logo: take(/<a class="sx-logo"[\s\S]*?<\/a>/, 'logo'), pics: take(/<div class="pics"[\s\S]*?<\/figure><\/div>/, 'photos') };
}
function page({ id, lang, sub, t, kit, body, attrs = '', script = '' }) {
  const go = (s, l = lang) => `/${[id, s, l === 'en' ? '' : l].filter(Boolean).join('/')}`, home = go(''), nav = ['plans', 'how', 'ask'];
  const logo = (n) => kit.logo.replaceAll('sxg1', `sxg${n}`).replace(/href="[^"]*"/, `href="${home}"`).replace(/aria-label="[^"]*"/, `aria-label="${esc(t.home)}"`);
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(sub ? `${t.shop} | ${t.title.split(':')[0]}` : t.title)}</title><meta name="description" content="${esc(t.lead)}"><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${FONTS.replaceAll('&', '&amp;')}&amp;display=swap"><link rel="stylesheet" href="/${id}/site.css"></head>
<body${attrs}><header class="top"><div class="w">${logo(1)}<nav class="links" aria-label="Main">${nav.map((h, i) => `<a href="${home}#${h}">${esc(t.nav[i])}</a>`).join('')}</nav><div class="acts"><nav class="lg" aria-label="Language">${Object.entries(LANGS).map(([l, name]) => `<a href="${go(sub, l)}" lang="${l}" hreflang="${l}"${l === lang ? ' aria-current="true"' : ''}>${name}</a>`).join('')}</nav>${sub ? '' : `<a class="btn btn-ink btn-sm" href="${go('shop')}">${esc(t.shop)}</a>`}</div></div></header>
${body(go)}
<footer class="foot"><div class="w"><div class="g"><div>${logo(2)}<p class="tag">${esc(t.foot)}</p></div><div><a href="${go('shop')}">${esc(t.shop)}</a><a href="/login?from=${id}">${esc(t.join)}</a></div><div><a href="https://sixxab.ai">SIXXAB AI</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div></div><div class="bot"><span>© 2027 SIXXAB LLC</span></div></div></footer>${script ? `<script type="module" src="${script}"></script>` : ''}</body></html>
`;
}
const landing = (id, t, kit, items, n, go) => `<main><div class="w hero"><div><span class="closed">${esc(t.soon)}</span><h1><span class="l">${esc(t.h[0])}</span><span class="l"><span class="u">${esc(t.h[1])}</span></span></h1><p class="lead">${esc(t.lead)}</p><div class="ctas"><a class="btn btn-ink" href="${go('shop')}">${esc(t.see)} ${ARROW}</a><a class="tlink" href="/login?from=${id}"><span>${esc(t.join)}</span></a></div><p class="fine">${esc(t.fine)}</p></div>${kit.pics}</div>
<section class="why"><div class="w"><p>${esc(t.why[0])} <em>${esc(t.why[1])}</em></p></div></section>
<section id="plans"><div class="w"><div class="head"><h2 class="h2">${esc(t.plans)}</h2></div><div class="cards">${items.map((i) => `<a class="cd" href="${go('shop')}"><h3>${esc(i.name[n])}</h3><p>${esc(i.about[n])}</p><p class="cost"><b>₹${i.price.toLocaleString('en-IN')}</b> ${esc(t.month)}</p></a>`).join('')}</div></div></section>
<section id="how"><div class="w how"><h2 class="h2">${esc(t.how)}</h2><ol class="steps">${t.steps.map(([h, p], i) => `<li><span class="n">${i + 1}</span><div><h3>${esc(h)}</h3><p>${esc(p)}</p></div></li>`).join('')}</ol></div></section>
<section><div class="w"><h2 class="h2">${esc(t.line)}</h2><div class="keep">${t.keep.map(([h, p]) => `<div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div></div></section>
<section id="ask"><div class="w faq"><h2 class="h2">${esc(t.ask)}</h2><div>${t.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div></div></section>
<section class="end"><div class="w"><h2 class="h2">${esc(t.end)}</h2><a class="btn btn-ink" href="${go('shop')}">${esc(t.see)} ${ARROW}</a></div></section></main>`;

/** Writes the whole website of one project into `out` (dist/<id>). */
export async function buildSectorSite(id, out) {
  const kit = kitOf(id), words = JSON.parse(fs.readFileSync(path.join(root, 'content', id, 'landing.json'), 'utf8')), { build } = await import('esbuild');
  const r = await build({ entryPoints: ['core/sector-catalog.ts'], bundle: true, write: false, format: 'esm', absWorkingDir: root });
  const { SECTOR_SHOPS } = await import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`), { items } = SECTOR_SHOPS[id];
  fs.mkdirSync(path.join(out, 'shop'), { recursive: true });
  fs.writeFileSync(path.join(out, 'site.css'), kit.css + fs.readFileSync(path.join(root, 'content', 'shop', 'shop.css'), 'utf8') + CSS);
  Object.keys(LANGS).forEach((lang, n) => {
    const t = words[lang], put = (sub, html) => fs.writeFileSync(path.join(out, sub, lang === 'en' ? 'index.html' : `${lang}.html`), html), one = { id, lang, t, kit };
    put('', page({ ...one, sub: '', body: (go) => landing(id, t, kit, items, n, go) }));
    put('shop', page({ ...one, sub: 'shop', attrs: ` data-shop="${id}"`, script: `/${id}/shop.js`, body: () => `<div class="w shead"><h1>${esc(t.shop)}</h1><p>${esc(t.lead)}</p></div><main id="shop"></main><div id="toast" role="status"></div>` }));
  });
  await build({ entryPoints: ['src/entries/sector-shop.js'], outfile: path.join(out, 'shop.js'), bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root, define: { LOCAL_PREVIEW: 'false' } });
}
