// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-1rmlisg';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-1wlu0u9.css","/assets/app-1ok51cg.css","/assets/school-CISU4ZQL.js","/assets/fundraising-C7UMDRT6.js","/assets/relaunch-AZPE4M7U.js","/assets/modernize-NKV3QLGB.js","/assets/chunk-Y7D37BL3.js","/assets/landing-Z7PAXU5T.js","/assets/login-SC5LELLV.js","/assets/app-UJETQG3P.js","/assets/marketing-6PC75NX3.js","/assets/chunk-HVR3WCFJ.js","/assets/brandsapp-QXR3RL3U.js","/assets/chunk-JG34CLCU.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-Q2E3SBW2.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-C6CEM5MY.js","/assets/chunk-FKZYQ27V.js","/assets/chunk-36U3EQGE.js","/assets/chunk-UR55BELQ.js","/assets/chunk-SQE76S5B.js"];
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
