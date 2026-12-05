// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-1cdkqb1';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-1da8333.css","/assets/app-qshg0q.css","/assets/landing-7SOBAHL4.js","/assets/login-YLTLZR77.js","/assets/app-WJCSAB7N.js","/assets/chunk-DF4NJ2CU.js","/assets/marketing-72DT4NUR.js","/assets/chunk-YWQAQKKT.js","/assets/cxo-ZUNVTYGS.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-U4NJUDA2.js","/assets/chunk-PZNQMNCN.js","/assets/chunk-OUJ7YNHI.js","/assets/fundraising-C7UMDRT6.js"];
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
