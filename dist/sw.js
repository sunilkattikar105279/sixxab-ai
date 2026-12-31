// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-12r2uod';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-1gsc4l9.css","/assets/app-1ok51cg.css","/assets/school-VTA3YGDM.js","/assets/fundraising-C7UMDRT6.js","/assets/relaunch-6JCCPWX7.js","/assets/modernize-MAYE54OF.js","/assets/chunk-GSDK6ZCC.js","/assets/landing-QGQDUHEU.js","/assets/login-FCM2IYDA.js","/assets/app-PJ5UFL33.js","/assets/chunk-RZL6AD3U.js","/assets/marketing-Z2UAX4CZ.js","/assets/chunk-GU4PD6Y6.js","/assets/brandsapp-RSOXCYQ4.js","/assets/chunk-ORDUX4JJ.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-37XZ7BKP.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-C6CEM5MY.js","/assets/chunk-MMHZIHQB.js","/assets/chunk-MTLHFLIL.js","/assets/chunk-GDUUJYNS.js","/assets/chunk-SQE76S5B.js"];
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
