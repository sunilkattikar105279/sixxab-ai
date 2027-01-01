// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-he9r1w';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-4f8lf5.css","/assets/app-1ok51cg.css","/assets/school-VTA3YGDM.js","/assets/fundraising-C7UMDRT6.js","/assets/relaunch-6JCCPWX7.js","/assets/modernize-MAYE54OF.js","/assets/chunk-GSDK6ZCC.js","/assets/landing-NJ3FFJ4B.js","/assets/login-FCM2IYDA.js","/assets/app-HHLBV7NQ.js","/assets/chunk-RZL6AD3U.js","/assets/marketing-Z2UAX4CZ.js","/assets/chunk-GU4PD6Y6.js","/assets/brandsapp-RNF37IGS.js","/assets/chunk-FOYHZQ7K.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-BVBKRFJE.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-C6CEM5MY.js","/assets/chunk-MMHZIHQB.js","/assets/chunk-MTLHFLIL.js","/assets/chunk-GDUUJYNS.js","/assets/chunk-SQE76S5B.js"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('sixxab-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match(url.pathname.startsWith('/app') ? '/app' : url.pathname.startsWith('/marketing') ? '/marketing' : url.pathname.startsWith('/cxo') ? '/cxo' : '/'))));
    return;
  }
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
