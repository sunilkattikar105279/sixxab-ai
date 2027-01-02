/* SIXXAB share and follow bar: "Share this page" buttons plus "Follow" links, placed just above the footer of every
   SIXXAB landing page (Dec 31, 2026: Sunil asked for social media integration on each page). No dependencies, no
   cookies, no tracking, nothing posts anywhere: every button is a plain link that opens the network's own share page.
   Served from https://sixxab.ai/social.js so the other SIXXAB sites (money, school, library, sunilkattikar.com) load
   the same file. Follow links use only accounts Sunil has named; add new ones to FOLLOW below. */
(function () {
  'use strict';
  if (window.__sxSocial) return;
  window.__sxSocial = true;
  var host = location.hostname.replace(/^www\./, '').toLowerCase();
  var path = location.pathname.replace(/\/+$/, '').replace(/\.html$/, '').toLowerCase() || '/';

  // Landing pages only, so app screens, forms and stores stay clean.
  var PAGES = {
    'sixxab.ai': ['/', '/modernize', '/automation', '/workforce', '/relaunch', '/appointments', '/local', '/estates', '/campus', '/agri', '/bazaar', '/finserv', '/health', '/tech', '/algo', '/brands', '/brands/house', '/brands/backed', '/school', '/cxo', '/investors'],
    'brands.sixxab.ai': ['/', '/brands', '/brands/house', '/brands/backed', '/brands/all'],
    'cxo.sixxab.com': ['/'],
    'money.sixxab.com': ['/'],
    'school.sixxab.com': ['/', '/pathways', '/makerlab', '/circle', '/read', '/habits'],
    'library.sixxab.com': ['/', '/catalog'],
    'sunilkattikar.com': ['/', '/story', '/publish', '/recession']
  };
  var list = PAGES[host];
  // Vercel preview addresses: allow the same paths as the main site.
  if (!list && /\.vercel\.app$/.test(host)) list = [].concat(PAGES['sixxab.ai'], PAGES['school.sixxab.com'], PAGES['library.sixxab.com'], PAGES['sunilkattikar.com']);
  if (!list) return;
  var onLocal = host === 'sixxab.ai' && /^\/local\/[a-z]+$/.test(path);
  if (list.indexOf(path) < 0 && !onLocal) return;

  // Accounts by site. Only handles Sunil has named (Dec 2026). SIXXAB Money's pages also stand in for SIXXAB, as on Brands.
  var A = {
    ig: { n: 'Instagram', u: 'https://www.instagram.com/sixxab_money/', h: '@sixxab_money' },
    yt: { n: 'YouTube', u: 'https://www.youtube.com/@sixxab-money', h: '@sixxab-money' },
    li: { n: 'LinkedIn', u: 'https://www.linkedin.com/in/sunil-kattikar-6290945b/', h: 'Sunil Kattikar' },
    igs: { n: 'Instagram', u: 'https://www.instagram.com/sunil.kattikar/', h: '@sunil.kattikar' }
  };
  // SIXXAB AI's own accounts (Sunil, Dec 2026 and Jan 2027): Instagram @sixxab.ai, YouTube @sixxab-ai, LinkedIn company page.
  A.iga = { n: 'Instagram', u: 'https://www.instagram.com/sixxab.ai/', h: '@sixxab.ai' };
  A.yta = { n: 'YouTube', u: 'https://www.youtube.com/@sixxab-ai', h: '@sixxab-ai' };
  A.lia = { n: 'LinkedIn', u: 'https://www.linkedin.com/company/sixxab-ai', h: 'SIXXAB AI' };
  var follow = host === 'sunilkattikar.com' ? { t: 'Follow Sunil', a: [A.li, A.igs, A.yt] } : host === 'money.sixxab.com' ? { t: 'Follow SIXXAB Money', a: [A.ig, A.yt, A.li] } : host === 'sixxab.ai' || /\.vercel\.app$/.test(host) ? { t: 'Follow SIXXAB AI', a: [A.iga, A.yta, A.lia] } : { t: 'Follow SIXXAB', a: [A.ig, A.yt, A.li] };

  var I = {
    WhatsApp: 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.6a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.2-.2-.4-.3z',
    LinkedIn: 'M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.75h4V21H3zm6.5 0h3.8v1.6h.1a4.2 4.2 0 0 1 3.8-2c4 0 4.8 2.6 4.8 6.1V21h-4v-4.9c0-1.2 0-2.7-1.6-2.7s-1.9 1.3-1.9 2.6V21h-4z',
    Facebook: 'M13.5 21v-7.5H16l.4-3H13.5V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4A21 21 0 0 0 14.3 4c-2.3 0-3.8 1.4-3.8 3.9v2.6H8v3h2.5V21z',
    X: 'M17.8 3h3.1l-6.8 7.7 8 10.3h-6.2l-4.9-6.3L5.4 21H2.3l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z',
    Telegram: 'M21.4 4.2 2.9 11.3c-1.3.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.1.8.7.8.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.3-.5-1.9-1.4-1.6zM9.7 14.6l-.5 4 -1.4-4.6 10.4-6.5z',
    Instagram: 'M12 7.3A4.7 4.7 0 1 0 16.7 12 4.7 4.7 0 0 0 12 7.3zm0 7.7a3 3 0 1 1 3-3 3 3 0 0 1-3 3zm6-7.9a1.1 1.1 0 1 1-1.1-1.1 1.1 1.1 0 0 1 1.1 1.1zM21 7.9a5.4 5.4 0 0 0-1.5-3.8A5.4 5.4 0 0 0 15.7 2.6c-1.5-.1-5.9-.1-7.4 0a5.4 5.4 0 0 0-3.8 1.5A5.4 5.4 0 0 0 3 7.9c-.1 1.5-.1 5.9 0 7.4a5.4 5.4 0 0 0 1.5 3.8 5.4 5.4 0 0 0 3.8 1.5c1.5.1 5.9.1 7.4 0a5.4 5.4 0 0 0 3.8-1.5 5.4 5.4 0 0 0 1.5-3.8c.1-1.5.1-5.9 0-7.4zm-2 9a3 3 0 0 1-1.7 1.7c-1.2.5-4 .4-5.3.4s-4.1.1-5.3-.4A3 3 0 0 1 5 16.9c-.5-1.2-.4-4-.4-5.3s-.1-4.1.4-5.3A3 3 0 0 1 6.7 4.6c1.2-.5 4-.4 5.3-.4s4.1-.1 5.3.4A3 3 0 0 1 19 6.3c.5 1.2.4 4 .4 5.3s.1 4.1-.4 5.3z',
    YouTube: 'M22 8.2a3 3 0 0 0-2.1-2.1C18 5.6 12 5.6 12 5.6s-6 0-7.9.5A3 3 0 0 0 2 8.2 31 31 0 0 0 1.6 12 31 31 0 0 0 2 15.8a3 3 0 0 0 2.1 2.1c1.9.5 7.9.5 7.9.5s6 0 7.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .4-3.8 31 31 0 0 0-.4-3.8zM10 15V9l5.2 3z',
    Email: 'M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1.6 2L12 12.2 19.4 7zM20 8.6l-8 5.6-8-5.6V17h16z',
    Link: 'M10.6 13.4a1 1 0 0 0 1.4 1.4l3.5-3.5a3 3 0 0 0-4.2-4.2l-1.4 1.4a1 1 0 1 0 1.4 1.4l1.4-1.4a1 1 0 0 1 1.4 1.4zm2.8-2.8a1 1 0 0 0-1.4-1.4l-3.5 3.5a3 3 0 0 0 4.2 4.2l1.4-1.4a1 1 0 0 0-1.4-1.4l-1.4 1.4a1 1 0 0 1-1.4-1.4z'
  };
  function icon(n) {
    if (n === 'Link') return '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1.1 1.1M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.1-1.1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    return '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="' + I[n] + '"/></svg>';
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function shareUrl() {
    var c = document.querySelector('link[rel="canonical"]');
    var u = c && c.href && c.href.indexOf(host) >= 0 ? c.href : location.origin + location.pathname;
    return u;
  }

  var CSS = '.sxs{font-family:inherit;padding:28px 0 8px}.sxs-w{max-width:1200px;margin:0 auto;padding:0 max(5vw,16px)}'
    + '.sxs-in{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:18px 32px;border-top:1px solid rgba(22,24,29,.08);border-bottom:1px solid rgba(22,24,29,.08);padding:20px 0}'
    + '.sxs-g{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.sxs-g b{font-size:14px;font-weight:600;color:#16181D;margin-right:4px}'
    + '.sxs a,.sxs button{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;min-width:40px;padding:0 12px;border-radius:999px;border:1px solid rgba(22,24,29,.12);background:#fff;color:#16181D;font-family:inherit;font-size:14px;font-weight:500;line-height:1;text-decoration:none;cursor:pointer;transition:border-color .15s,color .15s,background .15s}'
    + '.sxs a.ic,.sxs button.ic{padding:0;width:40px}.sxs a:hover,.sxs button:hover{border-color:#0F766E;color:#0F766E}.sxs a:focus-visible,.sxs button:focus-visible{outline:2px solid #0F766E;outline-offset:2px}'
    + '.sxs .f a span{font-size:13.5px}.sxs .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}'
    + '@media (max-width:600px){.sxs-in{flex-direction:column;align-items:flex-start}.sxs .f a span{display:none}.sxs .f a{padding:0;width:40px}}';

  function build() {
    var url = shareUrl();
    var text = document.title.split(' | ')[0];
    var e = encodeURIComponent, U = e(url), T = e(text);
    var share = [
      ['WhatsApp', 'https://wa.me/?text=' + e(text + ' ' + url)],
      ['LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + U],
      ['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + U],
      ['X', 'https://x.com/intent/tweet?text=' + T + '&url=' + U],
      ['Telegram', 'https://t.me/share/url?url=' + U + '&text=' + T],
      ['Email', 'mailto:?subject=' + T + '&body=' + e(text + '\n' + url)]
    ];
    // A page that already has its own share buttons (Backed by SIXXAB, CxO apply) only gets the Follow links.
    var own = document.querySelector('a[href*="facebook.com/sharer"]');
    var h = '<style>' + CSS + '</style><div class="sxs-w"><div class="sxs-in">';
    if (!own) {
      h += '<div class="sxs-g s" role="group" aria-label="Share this page"><b>Share this page</b>';
      share.forEach(function (s) {
        h += '<a class="ic" href="' + esc(s[1]) + '"' + (s[0] === 'Email' ? '' : ' target="_blank" rel="noopener noreferrer"') + ' title="Share on ' + s[0] + '">' + icon(s[0]) + '<span class="sr">Share on ' + s[0] + '</span></a>';
      });
      h += '<button type="button" class="ic" data-sxs-copy title="Copy link">' + icon('Link') + '<span class="sr">Copy link</span></button></div>';
    }
    h += '<div class="sxs-g f" role="group" aria-label="' + esc(follow.t) + '"><b>' + esc(follow.t) + '</b>';
    follow.a.forEach(function (a) {
      h += '<a href="' + a.u + '" target="_blank" rel="noopener noreferrer me" title="' + a.n + ' ' + esc(a.h) + '">' + icon(a.n) + '<span>' + a.n + '</span></a>';
    });
    h += '</div></div></div>';
    var sec = document.createElement('section');
    sec.className = 'sxs';
    sec.setAttribute('aria-label', 'Share and follow');
    sec.innerHTML = h;
    var copy = sec.querySelector('[data-sxs-copy]');
    if (copy) copy.addEventListener('click', function () {
      var b = this, done = function () { b.title = 'Link copied'; b.querySelector('.sr').textContent = 'Link copied'; b.style.color = '#0F766E'; b.style.borderColor = '#0F766E'; };
      if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) { navigator.share({ title: text, url: url }).catch(function () {}); return; }
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copy this link', url); });
      else window.prompt('Copy this link', url);
    });
    return sec;
  }

  // Money and CxO only show the bar on their signed-out landing (the clean page, wrapped in .sxclean).
  var needClean = host === 'money.sixxab.com' || host === 'cxo.sixxab.com' || (host === 'sixxab.ai' && path === '/cxo');
  function place() {
    if (document.querySelector('section.sxs')) return true;
    if (needClean && !document.querySelector('.sxclean')) return false;
    var root = needClean ? document.querySelector('.sxclean') : document;
    var foot = root.querySelector('footer') || root.querySelector('[role="contentinfo"]');
    var main = root.querySelector('main');
    if (!foot && !main) return false;
    var bar = build();
    if (foot) foot.parentNode.insertBefore(bar, foot);
    else main.appendChild(bar);
    return true;
  }
  function start() {
    if (place()) return;
    var tries = 0, t = setInterval(function () { if (place() || ++tries > 40) clearInterval(t); }, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
