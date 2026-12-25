// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-1ecrdxq';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-11a6qy6.css","/assets/app-180hjs1.css","/assets/fundraising-C7UMDRT6.js","/assets/relaunch-GYU3UJHQ.js","/assets/landing-Y5R7GQF6.js","/assets/login-JZ2NIHVB.js","/assets/app-5PEPKV2P.js","/assets/marketing-VPWMKJNY.js","/assets/chunk-Z3RTATG6.js","/assets/brandsapp-WFFPFT7C.js","/assets/chunk-HUFDHAET.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-HMWJ4CLR.js","/assets/chunk-C6CEM5MY.js","/assets/school-CXPLBOZM.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-GDBGKT74.js","/assets/chunk-AAOB2VW3.js","/assets/chunk-BTQLQ2WD.js","/assets/chunk-SQE76S5B.js"];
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
