// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-1j7zut1';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-1da8333.css","/assets/app-175qin5.css","/assets/landing-MOJ7VSW2.js","/assets/login-SZ56PH2K.js","/assets/app-FDQ7Q7GU.js","/assets/marketing-CVR6CEPT.js","/assets/chunk-I7LQ3YVU.js","/assets/brandsapp-CICWHFKS.js","/assets/chunk-FO3P67N6.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-CR4KP2IX.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-C6CEM5MY.js","/assets/chunk-O4YOQJNO.js","/assets/chunk-VI55BFLT.js","/assets/chunk-5YCWC6FI.js","/assets/fundraising-C7UMDRT6.js"];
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
