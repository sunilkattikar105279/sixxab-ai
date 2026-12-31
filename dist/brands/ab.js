/* SIXXAB Brands page picker. Until Dec 31 2026 this ran a 50/50 test between /brands/start and the full page at /brands.
   The clean landing now owns /brands, the full guide lives at /brands/all, and every "Start free" button leads to
   /brands/start, so the coin flip only bounced visitors away from the guide (Pricing, All categories) and kept them out.
   Now nothing is picked by chance and nothing is remembered: ?v=start or ?v=full (for ads and checks) opens that page,
   and otherwise every visitor sees the page they asked for. Sign-up links still carry the page that brought the visitor
   (brands.js, v=start|full). Loaded without defer in <head>, so a redirect happens before the page draws.
   Search engines are never redirected. */
(function () {
  try {
    try { localStorage.removeItem('sxb.page'); } catch (e) { /* storage blocked */ }
    var forced = new URLSearchParams(location.search).get('v');
    if (forced !== 'start' && forced !== 'full') return;
    var bot = navigator.webdriver || /bot|crawl|spider|slurp|preview|lighthouse|facebookexternalhit|whatsapp/i.test(navigator.userAgent);
    if (bot) return;
    var onStart = /^\/brands\/start\/?$/.test(location.pathname);
    if (!onStart && forced === 'start') go('/brands/start');
    else if (onStart && forced === 'full') go('/brands/all');
  } catch (e) { /* the page still works without the picker */ }
  function go(path) {
    var q2 = new URLSearchParams(location.search);
    q2.delete('v');
    var s = q2.toString();
    location.replace(path + (s ? '?' + s : '') + location.hash);
  }
})();
