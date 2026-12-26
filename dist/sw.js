// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-1bg844m';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-11a6qy6.css","/assets/app-180hjs1.css","/assets/fundraising-C7UMDRT6.js","/assets/relaunch-GYU3UJHQ.js","/assets/landing-2EFUFSGS.js","/assets/login-GGBCX6WF.js","/assets/app-PYGXNBCP.js","/assets/marketing-GHAKS45W.js","/assets/chunk-ADU46YMY.js","/assets/brandsapp-RSP5NIIF.js","/assets/chunk-OOL5KJ3A.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-2HEQE3ZN.js","/assets/chunk-C6CEM5MY.js","/assets/school-JBZK3O7Y.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-QUUPTIKU.js","/assets/chunk-ALUEXGLY.js","/assets/chunk-WJN6ZPFS.js","/assets/chunk-SQE76S5B.js"];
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
