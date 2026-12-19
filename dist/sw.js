// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-1x38dsu';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-179chqy.css","/assets/app-1o0so6t.css","/assets/landing-MJE4Y4AV.js","/assets/login-6CF55TYC.js","/assets/app-F3X6TMTJ.js","/assets/marketing-WXE3TUAP.js","/assets/chunk-RHFEA3VL.js","/assets/brandsapp-DTTQHW65.js","/assets/chunk-OC7HX6UN.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-PJFPJYCM.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-C6CEM5MY.js","/assets/chunk-5DRXP4TG.js","/assets/chunk-JSALP37K.js","/assets/chunk-5YCWC6FI.js","/assets/fundraising-C7UMDRT6.js"];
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
