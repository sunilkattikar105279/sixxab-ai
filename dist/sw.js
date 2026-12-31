// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-1r6gszt';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-11a6qy6.css","/assets/app-180hjs1.css","/assets/school-TRQRUT5F.js","/assets/fundraising-C7UMDRT6.js","/assets/relaunch-6JCCPWX7.js","/assets/modernize-MAYE54OF.js","/assets/chunk-KFMB2CPR.js","/assets/landing-BS4VCUIW.js","/assets/login-R67QPHHD.js","/assets/app-SWJ6BP7G.js","/assets/marketing-IXX3YOFU.js","/assets/chunk-UDBUJEYV.js","/assets/brandsapp-UC4GTS2R.js","/assets/chunk-W5NKY4YL.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-NAXIHQ56.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-C6CEM5MY.js","/assets/chunk-LYH462OI.js","/assets/chunk-2TRYTNK4.js","/assets/chunk-Z3KFRKKW.js","/assets/chunk-SQE76S5B.js"];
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
