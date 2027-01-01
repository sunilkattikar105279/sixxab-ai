// Builds Homsaya, the SIXXAB Local services (sixxab.ai/local): a home page and twelve service pages, each in twelve languages, plus the portal at
// /local/desk. The pages are plain HTML, kept out of search, and their forms stay shut until the server says a service is open.
// `flat` writes links with file names so the pages also open from a folder or a private preview: node scripts/build-local.mjs --flat <dir>
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lockupLogo, mark, scene } from './local-art.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), src = path.join(root, 'content', 'local');
export const LANGS = ['en', 'hi', 'mr', 'gu', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'or', 'ur'];
export const FULL = ['en', 'hi', 'mr'];
const FONTS = { en: ['Plus Jakarta Sans', 'Manrope'], hi: ['Baloo 2', 'Mukta'], mr: ['Baloo 2', 'Mukta'], gu: ['Baloo Bhai 2', 'Mukta Vaani'], bn: ['Baloo Da 2', 'Noto Sans Bengali'], ta: ['Baloo Thambi 2', 'Mukta Malar'], te: ['Baloo Tammudu 2', 'Noto Sans Telugu'], kn: ['Baloo Tamma 2', 'Noto Sans Kannada'], ml: ['Baloo Chettan 2', 'Noto Sans Malayalam'], pa: ['Baloo Paaji 2', 'Mukta Mahee'], or: ['Baloo Bhaina 2', 'Noto Sans Oriya'], ur: ['Baloo Bhaijaan 2', 'Noto Naskh Arabic'] };
/** The SIXXAB standard colours, the same as SIXXAB Health: near-white page, near-black text, teal. A service keeps its own tint in its picture only. */
const HUB = { bg: '#faf9f7', ink: '#16181d', accent: '#0f766e' };
const landing = JSON.parse(fs.readFileSync(path.join(src, 'landing.json'), 'utf8'));
const ARROW = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const words = (lang) => JSON.parse(fs.readFileSync(path.join(src, 'lang', `${lang}.json`), 'utf8'));
/** Reported Pune problems with their sources, in the three full languages. */
export const problems = JSON.parse(fs.readFileSync(path.join(src, 'problems.json'), 'utf8'));
const inr = (n) => `₹${n.toLocaleString('en-IN')}`;

/** Folder of a page, relative to /local. English lives at the top so its address stays short. */
const dir = (id, lang) => [id, lang === 'en' ? '' : lang].filter(Boolean).join('/');
const linker = (flat, from) => (to) => {
  if (!flat) return `/local${to ? `/${to}` : ''}`;
  const up = from ? '../'.repeat(from.split('/').length) : './', file = /\.\w+$/.test(to) ? to : to === 'desk' || to === 'app' ? `${to}.html` : `${to ? `${to}/` : ''}index.html`;
  return up + file;
};

function shell({ lang, title, colours, body, go, id, all, attrs = '', langs = LANGS, script = 'local.js' }) {
  const [head, text] = FONTS[lang], q = (f, w) => `family=${f.replace(/ /g, '+')}:wght@${w}`, u = all[lang].ui;
  return `<!doctype html>
<html lang="${lang}"${lang === 'ur' ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${q(head, '600;700;800')}&${q(text, '400;600;700')}&family=Montserrat:wght@600;700&display=swap"><link rel="stylesheet" href="${go('style.css')}"></head>
<body style="--g:${colours.bg};--k:${colours.ink};--a:${colours.accent};--head:'${head}';--body:'${text}'"${attrs}>
<header class="top"><div class="w"><a class="sx-logo" href="${go(dir('', lang))}" aria-label="SIXXAB Homsaya">${lockupLogo()}</a>${landing[lang] ? `<nav class="links">${landing[lang].nav.map((x, i) => `<a href="${id ? go(dir('', lang)) : ''}#${['services', 'how', 'faq'][i]}">${esc(x)}</a>`).join('')}</nav>` : ''}<details><summary>${esc(u.draft)}</summary><nav class="langs" aria-label="Language">${langs.map((l) => `<a href="${go(dir(id, l))}" lang="${l}" hreflang="${l}"${l === lang ? ' aria-current="true"' : ''}>${esc(all[l].ui.draft)}</a>`).join('')}</nav></details><a class="btn sm" href="${go('app')}"${landing[lang] ? '' : ' lang="en"'}>${esc((landing[lang] ?? landing.en).open)}</a></div></header>
${body}
<footer><div class="w"><div class="g"><div><a class="sx-logo" href="${go(dir('', lang))}" aria-label="SIXXAB Homsaya">${lockupLogo('HOMSAYA', 2)}</a>${landing[lang] ? `<p>${esc(landing[lang].tag)}</p>` : ''}</div><nav><b translate="no">Homsaya</b><a href="${go(dir('', lang))}">${esc(u.all)}</a><a href="${go('app')}">${esc(u.portal ?? all.en.ui.portal)}</a></nav><nav><b translate="no">SIXXAB</b><a href="https://sixxab.ai/">SIXXAB AI</a><a href="https://sixxab.ai/health">SIXXAB Health</a></nav></div><p>${esc(u.foot ?? all.en.ui.foot)}</p></div></footer><script type="module" src="${go(script)}"></script></body></html>`;
}
const steps = (u) => `<section class="how" id="how"><div class="w band"><h2>${esc(u.how)}</h2><ol>${[u.s1, u.s2, u.s3].map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div></section>`;

function sums(b, t, u) {
  if (!b.calculator || !t.c) return '';
  const [title, ...rest] = t.c, note = rest.pop();
  return `<section class="sum" data-sum><div class="w"><div class="panel"><div><h2>${esc(u.try)}</h2><div class="fields">${b.calculator.fields.map((f, i) => `<label>${esc(rest[i])}<input id="n-${f.id}" type="number" inputmode="numeric" data-f="${f.id}" value="${f.value}" min="${f.min}" max="${f.max}" step="${f.step}"></label>`).join('')}</div></div><div><p>${esc(title)}</p><output id="out" aria-live="polite"></output><p class="note">${esc(note)}</p></div></div></div></section>`;
}
const PARENT = { en: 'I am the child’s parent or guardian and I am over 18.', hi: 'मैं बच्चे का माता-पिता या अभिभावक हूँ और मेरी उम्र 18 से अधिक है।', mr: 'मी मुलाचा पालक आहे आणि माझे वय 18 पेक्षा जास्त आहे.' };
/** Homsaya is a brand of its own, so its page carries its mark, its promises to homes and helpers, and common questions. */
const homsaya = JSON.parse(fs.readFileSync(path.join(src, 'homsaya.json'), 'utf8'));
/** A service's own mark and name. The name never changes with the language. */
const lockup = (b, line) => `<div class="lockup">${mark(b.id === 'homsaya' ? 'help' : b.id)}<p><b translate="no">${esc(b.name)}</b>${line ? `<small>${esc(line)}</small>` : ''}</p></div>`;
const list = ([title, items]) => `<div><h2>${esc(title)}</h2><ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
const brandSections = (t) => `<section class="kinds"><div class="w band"><h2>${esc(t.kinds[0])}</h2><ul>${t.kinds[1].map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p>${esc(t.kinds[2])}</p></div></section><section class="vows"><div class="w band">${list(t.home)}${list(t.helper)}</div></section><section class="faq"><div class="w band"><h2>${esc(t.ask[0])}</h2>${t.ask[1].map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div></section>`;
function form(b, u, areas, lang) {
  if (b.closed) return `<p class="soon">${esc(b.id === 'homsaya' && homsaya[lang] ? homsaya[lang].why : FULL.includes(lang) ? u.noform : u.soon)}</p>`;
  return `<form data-ask novalidate><h2>${esc(u.form)}</h2><p class="soon" data-soon>${esc(u.soon)}</p><div data-open hidden><div class="two"><label>${esc(u.name)}<input id="a-name" autocomplete="name" maxlength="80"></label><label>${esc(u.phone)}<input id="a-phone" type="tel" autocomplete="tel" maxlength="20"></label></div><label style="margin-top:14px">${esc(u.area)}<select id="a-area">${areas.map((a) => `<option>${esc(a)}</option>`).join('')}</select></label><label class="ck" style="margin-block:14px"><input id="a-ok" type="checkbox"><span data-consent></span></label>${b.buyer === 'parent' ? `<label class="ck" style="margin-bottom:14px"><input id="a-parent" type="checkbox"><span${PARENT[lang] ? '' : ' lang="en" dir="ltr"'}>${esc(PARENT[lang] ?? PARENT.en)}</span></label>` : ''}<label class="hp" aria-hidden="true">Website<input id="a-website" tabindex="-1" autocomplete="off"></label><button class="btn" type="submit">${esc(u.send)}</button></div><p class="msg" role="status"></p></form>`;
}
function servicePage(b, lang, all, go, areas) {
  const t = all[lang].biz[b.id], u = { ...all.en.ui, ...all[lang].ui }, full = FULL.includes(lang), per = u[`per${b.per}`];
  const body = `<main><section class="hero"><div class="w"><div class="t">${lockup(b, b.id === 'homsaya' ? (homsaya[lang] ?? homsaya.en).line : '')}<h1>${esc(t.h)}</h1><p>${esc(t.s)}</p><div class="acts"><a class="btn" href="${go(dir(`${b.id}/shop`, full ? lang : 'en'))}">${esc(u.shop)} ${ARROW}</a>${b.closed ? '' : `<a class="tlink" href="#ask">${esc(u.form)}</a>`}</div></div><div class="stage" style="--tint:${b.bg}">${scene(b.id, { a: b.accent, k: b.ink })}</div></div></section>
${full ? sums(b, t, u) : ''}${b.id === 'homsaya' && full ? brandSections(homsaya[lang]) : ''}${full && b.id !== 'homsaya' ? `<section><div class="w band get"><h2>${esc(u.get)}</h2>${t.o.map((o) => `<p>${esc(o)}</p>`).join('')}</div></section>` : ''}
${steps(u)}<section id="ask"><div class="w band${full ? ' ask' : ''}">${full ? `<div class="price"><h2>${esc(u.price)}</h2><b>${inr(b.price)}</b><p>${esc(per)}</p></div>` : ''}${form(b, u, areas, lang)}</div></section></main>`;
  return shell({ lang, title: `${b.name}: ${t.h}`, colours: HUB, body, go, id: b.id, all, attrs: ` data-biz="${b.id}" data-thanks="${esc(u.thanks)}" data-need="${esc(all[lang].ui.consentneed ?? all.en.ui.consentneed)}" data-yes="${esc(u.yes)}" data-no="${esc(u.no)}" data-hours="${esc(u.hours)}" data-weeks="${esc(u.weeks)}"` });
}
// Hero photos on the hub page (free Unsplash photos, Unsplash License; Dec 31 2026, Sunil asked for hero pictures on every landing page).
/** The three photos at the top of the home page (free Unsplash photos, Unsplash License). Each shows one service we sell, is labelled with it and opens it. */
const HERO_PHOTOS = [
  ['a', 'press', '1732605549016-7983a22820f0', 'fp-x=0.62&fp-y=0.5', 800, 900],
  ['b', 'homewatch', '1714647212027-2a0ad30cb4f1', 'fp-x=0.785&fp-y=0.53&fp-z=1.7', 720, 720],
  ['c', 'maker', '1603354351149-e97b9124020d', 'fp-x=0.56&fp-y=0.6&fp-z=1.45', 720, 720],
];
const heroPhotos = (businesses, lang, go) => { const words = landing[lang]?.photos;
  return `<div class="hx-pics"><div class="hx-ring"></div>${HERO_PHOTOS.map(([at, id, photo, crop, w, h], i) => `<a class="hx-pic ${at}" href="${go(dir(id, lang))}"><img src="https://images.unsplash.com/photo-${photo}?auto=format&amp;fit=crop&amp;crop=focalpoint&amp;${esc(crop)}&amp;w=${w}&amp;h=${h}&amp;q=80" alt="${esc((words ?? landing.en.photos)[i][1])}"${words ? '' : ' lang="en"'} loading="eager"${i ? '' : ' fetchpriority="high"'} decoding="async" width="${w}" height="${h}"><span>${esc(words ? words[i][0] : businesses.find((b) => b.id === id).name)}</span></a>`).join('')}</div>`; };
/** A problem's stock photo (free Unsplash photos, Unsplash License), cropped the same way everywhere. */
const problemPhoto = (id, lang) => { const [url, crop, alt] = problems.photos[id], right = crop === 'right';
  // `right` asks for a taller picture, so the left edge (an emblem on the tanker) is really cut off.
  return `<img src="${url}?auto=format&amp;fit=crop&amp;crop=${crop}&amp;w=800&amp;h=${right ? 750 : 560}&amp;q=75" alt="${esc(alt[FULL.indexOf(lang)])}"${right ? ' style="object-position:50% 85%"' : ''} loading="lazy" decoding="async" width="800" height="${right ? 750 : 560}">`; };
/** The home page's section on real problems: a photo, the reported fact with its source, and what AI does about it. */
function problemsStrip(lang, go) {
  const t = problems.text[lang]; if (!t) return '';
  const card = (id) => { const [head, fact] = t.items[id], [paper, url] = problems.sources[id];
    return `<article>${problemPhoto(id, lang)}<h3>${esc(head)}</h3><p>${esc(fact)} <a class="src" href="${esc(url)}" rel="noopener nofollow" target="_blank">${esc(t.src)}: <span lang="en">${esc(paper)}</span></a></p><p class="ai"><b>${esc(t.ai.label)}</b>${esc(t.ai.items[id])}</p></article>`; };
  return `<section class="real"><div class="w band"><h2>${esc(t.ai.h)}</h2><p class="lead">${esc(t.ai.s)}</p><div class="grid">${Object.keys(problems.photos).map(card).join('')}</div><p class="soon">${esc(t.ai.note)}</p><p class="plink"><a href="${go(dir('problems', lang))}">${esc(t.link)}</a></p></div></section>`;
}
function problemsPage(businesses, lang, all, go) {
  const t = problems.text[lang], name = (id) => businesses.find((b) => b.id === id).name;
  const card = ([id, [head, fact, can, cannot]]) => {
    const service = problems.services[id], [paper, url] = problems.sources[id];
    return `<article id="${id}">${problemPhoto(id, lang)}<h2>${esc(head)}</h2><p>${esc(fact)} <a class="src" href="${esc(url)}" rel="noopener nofollow" target="_blank">${esc(t.src)}: <span lang="en">${esc(paper)}</span></a></p><h3>${esc(t.do)}</h3><p>${esc(can)}</p><h3>${esc(t.ai.label)}</h3><p>${esc(t.ai.items[id])}</p><h3>${esc(t.not)}</h3><p>${esc(cannot)}</p>${service ? `<a class="go" href="${go(dir(service, lang))}">${esc(name(service))}</a>` : `<p class="tag">${esc(t.idea)}</p>`}</article>`;
  };
  const body = `<main><section class="hero phero"><div class="w band"><div class="t"><h1>${esc(t.h)}</h1><p>${esc(t.s)}</p><p class="soon">${esc(t.note)}</p></div></div></section><section class="plist"><div class="w band">${Object.entries(t.items).map(card).join('')}</div></section></main>`;
  return shell({ lang, title: `Homsaya: ${t.h}`, colours: HUB, body, go, id: 'problems', all, langs: FULL });
}
/** A service's own portal: catalogue, basket, orders and payment (src/entries/local-shop.js). */
const shopPage = (b, lang, all, go) => shell({ lang, title: `${b.name}: ${all[lang].ui.shop}`, colours: HUB, go, id: `${b.id}/shop`, all, langs: FULL, script: 'shop.js', attrs: ` data-shop="${b.id}"`,
  body: `<section class="hero shero"><div class="w">${lockup(b)}<p>${esc(all[lang].biz[b.id].h)}</p></div></section><main id="shop"></main><div id="toast" role="status"></div>` });
/** A phone with an order on it, drawn from the app's own screen and marked as an example. */
const phone = (m) => `<div class="phone" role="img" aria-label="${esc(m[0])}: ${esc(m[1])}"><div aria-hidden="true"><small>${esc(m[0])}</small><b>${esc(m[1])}</b><p>${esc(m[2])}</p><span class="pg"><i></i><i></i><s></s><s></s><s></s></span><p class="ln"><span>${esc(m[3])}</span><span>₹216</span></p><p class="ln"><span>${esc(m[4])}</span><span>₹120</span></p><p class="ln"><span>${esc(m[5])}</span><b>₹336</b></p><div class="cd4"><span>${esc(m[6])}</span><b>4826</b></div><p class="bt"><span>${esc(m[7])}</span><span>${esc(m[8])}</span></p></div></div>`;
/** The home page. English, Hindi and Marathi have every section; the other languages have the headline, the services and the steps until a translator has done the rest. */
function hubPage(businesses, lang, all, go) {
  const u = { ...all.en.ui, ...all[lang].ui }, x = landing[lang], biz = all[lang].biz;
  const card = (b) => `<a class="card" data-svc="${b.id}" href="${go(dir(b.id, lang))}"><div class="stage" style="--tint:${b.bg}">${scene(b.id, { a: b.accent, k: b.ink })}</div><div>${lockup(b)}<h3>${esc(biz[b.id].h)}</h3><p>${esc(biz[b.id].s)}</p>${x ? `<p class="pr"><span>${esc(x.from)} <b>${inr(b.price)}</b> ${esc(u[`per${b.per}`])}</span><em hidden>${esc(x.opennow)}</em></p>` : ''}</div></a>`;
  const hero = x ? `<h1><span>${esc(x.h1)}</span> <span class="u">${esc(x.h2)}</span></h1><p>${esc(x.lead)}</p><div class="acts"><a class="btn" href="${go('app')}">${esc(x.order)} ${ARROW}</a><a class="tlink" href="${go('app')}?tab=work">${esc(x.earn)}</a></div><p class="fine">${esc(x.fine)}</p>` : `<h1>${esc(u.hubh)}</h1><p>${esc(u.hubs)}</p><div class="acts"><a class="btn" href="${go('app')}" lang="en">${esc(landing.en.open)} ${ARROW}</a></div>`;
  const body = `<main><section class="hero hub"><div class="w"><div class="t">${hero}</div>${heroPhotos(businesses, lang, go)}</div></section>
<section id="services"><div class="w band"><h2>${esc(x ? x.svc : u.pick)}</h2><div class="cards">${businesses.map(card).join('')}</div></div></section>${steps(u)}
${x ? `<section><div class="w band duo"><div><h2>${esc(x.app[0])}</h2><p class="lead">${esc(x.app[1])}</p><div class="acts"><a class="btn" href="${go('app')}">${esc(x.open)} ${ARROW}</a></div></div>${phone(x.mock)}</div></section>
<section><div class="w band"><h2>${esc(x.vows[0])}</h2><div class="sure">${x.vows[1].map(([h, p]) => `<div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div></div></section>
<section><div class="w"><div class="panel"><div><h2>${esc(x.prov[0])}</h2><p>${esc(x.prov[1])}</p></div><a class="btn" href="${go('app')}?tab=work">${esc(x.prov[2])} ${ARROW}</a></div></div></section>` : ''}${problemsStrip(lang, go)}
${x ? `<section class="faq" id="faq"><div class="w band"><h2>${esc(x.faq[0])}</h2><div>${x.faq[1].map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div></div></section><section class="end"><div class="w band"><h2>${esc(x.end[0])}</h2><a class="btn" href="${go('app')}">${esc(x.order)} ${ARROW}</a></div></section>` : ''}</main>`;
  return shell({ lang, title: `Homsaya: ${x ? x.tag : u.hubh}`, colours: HUB, body, go, id: '', all });
}

/** The installed app (src/entries/local-app.js): its page, icons, manifest and offline page. The offline copy holds the empty shell only. */
export async function buildApp(out, all, bundle) {
  const heads = Object.fromEntries(FULL.map((l) => [l, Object.fromEntries(Object.entries(all[l].biz).map(([id, x]) => [id, x.h]))]));
  await bundle('src/entries/local-app.js', path.join(out, 'app.js'), { define: { LOCAL_PREVIEW: 'false', APP_HEADS: JSON.stringify(heads) } });
  const page = fs.readFileSync(path.join(src, 'app.html'), 'utf8'), icons = [180, 192, 512].map((n) => `icon-${n}.png`);
  fs.writeFileSync(path.join(out, 'app.html'), page);
  for (const f of [...icons, 'icon-mask.png']) fs.copyFileSync(path.join(src, 'icons', f), path.join(out, f));
  const png = (f, n, purpose) => ({ src: `/local/${f}`, sizes: `${n}x${n}`, type: 'image/png', ...(purpose ? { purpose } : {}) });
  fs.writeFileSync(path.join(out, 'app.webmanifest'), JSON.stringify({ id: '/local/app', name: 'Homsaya', short_name: 'Homsaya', description: 'Home and society services: see prices, order and follow the work.', start_url: '/local/app', scope: '/local', display: 'standalone', background_color: '#faf9f7', theme_color: '#faf9f7', lang: 'en', icons: [png('icon-192.png', 192), png('icon-512.png', 512), png('icon-mask.png', 512, 'maskable')] }, null, 2));
  const version = createHash('sha256').update(page + fs.readFileSync(path.join(out, 'app.js'))).digest('hex').slice(0, 10);
  fs.writeFileSync(path.join(out, 'app-sw.js'), fs.readFileSync(path.join(src, 'app-sw.js'), 'utf8').replace('VERSION', version));
}

export async function buildLocal(dist = path.join(root, 'dist'), { flat = false, preview = false } = {}) {
  const out = flat ? dist : path.join(dist, 'local'), { build } = await import('esbuild');
  const bundle = (entry, file, extra = {}) => build({ entryPoints: [entry], outfile: file, bundle: true, minify: true, format: 'esm', target: ['es2022'], legalComments: 'none', logLevel: 'warning', absWorkingDir: root, define: { LOCAL_PREVIEW: String(preview) }, ...extra });
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  // The page text and the browser share one set of numbers, so the rules file is bundled for the build too.
  const { outputFiles } = await build({ entryPoints: ['core/local.ts'], bundle: true, format: 'esm', write: false, absWorkingDir: root });
  const { BUSINESSES, AREAS } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
  const all = Object.fromEntries(LANGS.map((l) => [l, words(l)]));
  const write = (id, lang, page) => { const d = dir(id, lang), folder = path.join(out, d); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'index.html'), page(linker(flat, d))); };
  for (const lang of LANGS) {
    write('', lang, (go) => hubPage(BUSINESSES, lang, all, go));
    for (const b of BUSINESSES) write(b.id, lang, (go) => servicePage(b, lang, all, go, AREAS));
  }
  for (const lang of FULL) for (const b of BUSINESSES) write(`${b.id}/shop`, lang, (go) => shopPage(b, lang, all, go));
  for (const lang of FULL) write('problems', lang, (go) => problemsPage(BUSINESSES, lang, all, go));
  fs.writeFileSync(path.join(out, 'style.css'), fs.readFileSync(path.join(src, 'style.css'), 'utf8') + fs.readFileSync(path.join(root, 'content', 'shop', 'shop.css'), 'utf8'));
  const desk = fs.readFileSync(path.join(src, 'desk.html'), 'utf8').replace('<!--logo-->', lockupLogo());
  fs.writeFileSync(path.join(out, 'desk.html'), flat ? desk.replaceAll('/local/desk.js', './desk.js').replaceAll('href="/local"', 'href="./index.html"') : desk);
  await bundle('src/entries/local.js', path.join(out, 'local.js')); await bundle('src/entries/local-desk.js', path.join(out, 'desk.js')); await bundle('src/entries/local-shop.js', path.join(out, 'shop.js'));
  if (!flat) await buildApp(out, all, bundle);
  return LANGS.length * (BUSINESSES.length + 1) + FULL.length * (BUSINESSES.length + 1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const i = process.argv.indexOf('--flat');
  console.log(`Built ${await (i > 0 ? buildLocal(path.resolve(process.argv[i + 1]), { flat: true, preview: true }) : buildLocal())} SIXXAB Local pages`);
}
