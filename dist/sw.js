// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-wl13te';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-9tjh48.css","/assets/app-n8u1u0.css","/assets/school-TRQRUT5F.js","/assets/fundraising-C7UMDRT6.js","/assets/relaunch-6JCCPWX7.js","/assets/modernize-MAYE54OF.js","/assets/chunk-KFMB2CPR.js","/assets/landing-GAQ4NYF7.js","/assets/login-R67QPHHD.js","/assets/app-E5NUBVW2.js","/assets/marketing-IXX3YOFU.js","/assets/chunk-UDBUJEYV.js","/assets/brandsapp-VAJDL5PA.js","/assets/chunk-5F4UTHS6.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-GRIFFTM4.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-C6CEM5MY.js","/assets/chunk-LYH462OI.js","/assets/chunk-2TRYTNK4.js","/assets/chunk-Z3KFRKKW.js","/assets/chunk-SQE76S5B.js"];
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
