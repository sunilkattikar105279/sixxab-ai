// Hindi and Marathi for SIXXAB Estates. It changes the words on screen after the page draws them, so no site's own code
// has to change. content/estates/i18n/hi.json and mr.json hold the words: English → translation, with # standing for each number.
(() => {
  const KEY = 'sixxab-lang', NAMES = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' }, dict = {}, seen = new WeakMap(), attrs = new WeakMap();
  const NUM = /[₹$€£]?\d(?:[\d,.]*\d)?/g, SKIP = 'script,style,textarea,code,[translate=no]', AT = ['placeholder', 'aria-label', 'title', 'alt', 'data-l'];
  let lang = 'en', busy = false;
  const store = { get: () => { try { return localStorage.getItem(KEY); } catch { return null; } }, set: (v) => { try { localStorage.setItem(KEY, v); } catch { /* storage can be blocked */ } } };
  const keyOf = (s) => s.replace(/\s+/g, ' ').trim(), LET = /[A-Za-z]/, LONG = 2000;
  // Whole text first, then with numbers taken out, then sentence patterns with * for names, then piece by piece.
  const fill = (v, n) => { let i = 0; return v.replace(/#(\d?)/g, (_, p) => (p ? n[p - 1] : n[i++]) ?? ''); };
  const look = (k) => {
    const { d, pat, memo } = dict[lang]; if (k in memo) return memo[k]; let v = d[k];
    if (v === undefined) { const n = [], t = k.replace(NUM, (m) => { n.push(m); return '#'; }); if (n.length && d[t] !== undefined) v = fill(d[t], n); }
    if (v === undefined) for (const [re, out, kinds] of pat) { const m = k.match(re); if (!m) continue; const n = [], w = []; kinds.forEach((c, i) => (c === '#' ? n : w).push(m[i + 1])); let i = 0; v = fill(out, n).replace(/\*/g, () => { const x = w[i++]; return piece(x) ?? x; }); break; }
    if (Object.keys(memo).length < 5000) memo[k] = v; return v;
  };
  const piece = (k) => { let v = look(k); if (v !== undefined) return v; const m = k.match(/^([\s.,:;()]*)(.*?)([\s.,:;()]*)$/); if (m && m[2] && m[2] !== k) { v = look(m[2]); if (v !== undefined) return m[1] + v + m[3].replace(/\./, lang === 'hi' && /[\u0900-\u097f]$/.test(v) ? '।' : '.'); } return undefined; };
  const parts = (k, cut, glue) => { const p = k.split(cut); if (p.length < 2) return undefined; let hit = 0; const o = p.map((x) => { const v = piece(x) ?? (cut === SENT || cut === SEMI ? parts(x, /, /, ', ') : undefined); if (v !== undefined) hit++; return v ?? x; }); return hit && (cut === SENT || cut === SEMI || piece(p[0]) !== undefined || hit === p.length || piece(p.at(-1)) !== undefined) ? o.join(glue) : undefined; };
  const SENT = /(?<=[.?!])\s+/, SEMI = /; /;
  const tr = (s) => { const k = keyOf(s); if (k.length > LONG || !LET.test(k)) return s; const v = piece(k) ?? parts(k, SENT, ' ') ?? parts(k, SEMI, '; ') ?? parts(k, /, /, ', '); return v === undefined ? s : s.match(/^\s*/)[0] + v + s.match(/\s*$/)[0]; };
  const prep = (v, words) => { const d = Object.assign(Object.create(null), words), esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); try { const en = new Intl.DisplayNames(['en'], { type: 'region' }), to = new Intl.DisplayNames([v], { type: 'region' }); for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b), n = en.of(c); if (n !== c) d[n] ??= to.of(c); } } catch { /* country names stay in English */ }
    return { d, memo: Object.create(null), pat: Object.keys(d).filter((k) => k.includes('*')).sort((a, b) => b.length - a.length).map((k) => [new RegExp('^' + k.split(/([#*])/).map((x) => x === '#' ? '(' + NUM.source + ')' : x === '*' ? '(.+?)' : esc(x)).join('') + '$'), d[k], k.match(/[#*]/g)]) }; };
  const text = (n) => { if (n.parentElement?.closest(SKIP)) return; const r = seen.get(n), src = r && n.data === r.out ? r.src : n.data; const o = n.parentElement; if (o?.tagName === 'OPTION' && !o.hasAttribute('value')) o.setAttribute('value', keyOf(src)); const out = lang === 'en' ? src : tr(src); seen.set(n, { src, out }); if (n.data !== out) n.data = out; };
  const attr = (e) => { let r = attrs.get(e); for (const a of AT) if (e.hasAttribute(a)) { const now = e.getAttribute(a); r ??= {}; const src = r[a] && now === r[a].out ? r[a].src : now, out = lang === 'en' ? src : tr(src); r[a] = { src, out }; if (now !== out) e.setAttribute(a, out); } if (r) attrs.set(e, r); };
  const walk = (root) => { if (root.nodeType === 3) return text(root); if (root.nodeType !== 1 || root.closest(SKIP) && root.tagName !== 'TEXTAREA') return; attr(root); if (root.tagName === 'TEXTAREA') return; const w = document.createTreeWalker(root, 5); while (w.nextNode()) w.currentNode.nodeType === 3 ? text(w.currentNode) : attr(w.currentNode); };
  // Our own changes must not wake the observer, and one bad node must not stop translation for good.
  const quiet = (f) => { busy = true; try { f(); } finally { ob.takeRecords(); busy = false; } };
  const ob = new MutationObserver((l) => { if (busy || lang === 'en') return; quiet(() => { for (const m of l) { if (m.type === 'childList') m.addedNodes.forEach(walk); else if (m.type === 'characterData') text(m.target); else attr(m.target); } }); });
  async function set(v) {
    if (!Object.hasOwn(NAMES, v)) v = 'en';
    if (v !== 'en' && !dict[v]) { try { const r = await fetch(new URL(`lang-${v}.json`, base)); if (!r.ok) throw 0; dict[v] = prep(v, await r.json()); } catch { pick.value = lang; return; } }
    if (v !== 'en' && !document.getElementById('lang-font')) { const f = document.createElement('link'); f.id = 'lang-font'; f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=Mukta:wght@400;600;700;800&display=swap'; document.head.append(f); }
    lang = v; pick.value = v; document.documentElement.lang = v; quiet(() => walk(document.body)); dispatchEvent(new CustomEvent('sixxab-lang', { detail: v }));
  }
  const base = document.currentScript?.src || location.href, css = document.createElement('style');
  css.textContent = `#lang-pick{width:auto;min-height:44px;flex:none;margin:0;font:600 16px/1.2 Mukta,system-ui,sans-serif}:is(:lang(hi),:lang(mr)):is(body,button,input,select,textarea,h1,h2,h3,b,.btn,.logo,a,text){font-family:Mukta,"Noto Sans Devanagari","Nirmala UI",sans-serif!important}:is(:lang(hi),:lang(mr)):is(h1,h2,h3){line-height:1.28!important}`;
  const pick = document.createElement('select'); pick.id = 'lang-pick'; pick.setAttribute('aria-label', 'Language / भाषा'); pick.setAttribute('translate', 'no');
  pick.innerHTML = Object.entries(NAMES).map(([k, n]) => `<option value="${k}" lang="${k}">${n}</option>`).join('');
  pick.onchange = () => { store.set(pick.value); set(pick.value); };
  // Estates had its own language button. This menu replaces it and keeps the visitor's choice.
  try { const old = localStorage.getItem('est-lang'); if (old && Object.hasOwn(NAMES, old)) { if (!store.get()) store.set(old); localStorage.removeItem('est-lang'); } } catch { /* storage can be blocked */ }
  const start = () => { document.head.append(css); const w = document.querySelector('header .w') || document.querySelector('header') || document.body, logo = w.querySelector('.logo'); logo ? logo.after(pick) : w.prepend(pick); ob.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: AT }); const v = store.get(); if (v && v !== 'en') set(v); };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', start) : start();
  globalThis.sixxabLang = { get: () => lang, set };
})();
