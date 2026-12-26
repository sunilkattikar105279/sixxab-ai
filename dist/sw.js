// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-xfyvg1';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-11a6qy6.css","/assets/app-180hjs1.css","/assets/fundraising-C7UMDRT6.js","/assets/relaunch-GYU3UJHQ.js","/assets/landing-HDXVDSF5.js","/assets/login-FUL6YOYP.js","/assets/app-SFMM5EAN.js","/assets/marketing-DTRTU5UD.js","/assets/chunk-IX55LOLA.js","/assets/brandsapp-QLRDJ4ZO.js","/assets/chunk-44WL4F6H.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-72PYATV5.js","/assets/chunk-C6CEM5MY.js","/assets/school-2XFVYNG4.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-NF5ZQVHV.js","/assets/chunk-BREZ7RD2.js","/assets/chunk-XPY3CJUA.js","/assets/chunk-SQE76S5B.js"];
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
