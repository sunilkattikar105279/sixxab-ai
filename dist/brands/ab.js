/* SIXXAB Brands page test: half of new visitors see the light startup page (/brands/start), half the full page (/brands).
   The choice is kept in this browser so a visitor always sees the same page, and sign-up links carry it (v=start|full)
   so sign-ups can be counted per page. ?v=start or ?v=full picks a page (for ads and checks) and keeps it.
   Loaded without defer in <head>, so a redirect happens before the page draws. Search engines are never redirected. */
(function () {
  try {
    var K = 'sxb.page';
    var q = new URLSearchParams(location.search);
    var forced = q.get('v');
    var onStart = /^\/brands\/start\/?$/.test(location.pathname);
    var bot = navigator.webdriver || /bot|crawl|spider|slurp|preview|lighthouse|facebookexternalhit|whatsapp/i.test(navigator.userAgent);
    var stored = null;
    try { stored = localStorage.getItem(K); } catch (e) { /* storage blocked */ }
    var v = forced === 'start' || forced === 'full' ? forced : stored === 'start' || stored === 'full' ? stored : null;
    if (!v) {
      if (bot) return;
      v = onStart ? 'start' : (Math.random() < 0.5 ? 'start' : 'full');
    }
    try { localStorage.setItem(K, v); } catch (e) { /* not kept: still shown this time */ }
    if (bot || !forced) {
      if (!onStart && v === 'start' && !bot) go('/brands/start');
      return;
    }
    if (!onStart && v === 'start') go('/brands/start');
    else if (onStart && v === 'full') go('/brands');
  } catch (e) { /* the page still works without the test */ }
  function go(path) {
    var q2 = new URLSearchParams(location.search);
    q2.delete('v');
    var s = q2.toString();
    location.replace(path + (s ? '?' + s : '') + location.hash);
  }
})();
