// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-1kqy7sa';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-1da8333.css","/assets/app-13wsyxs.css","/assets/landing-JXZJEMPA.js","/assets/login-FXMWNSU7.js","/assets/app-6LEZHQWZ.js","/assets/marketing-R7KDPLUY.js","/assets/chunk-JBDWPTLK.js","/assets/cxo-QXTLPAK4.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-IJ6GKU4H.js","/assets/chunk-H6VGLPBU.js","/assets/chunk-26X74ONY.js","/assets/fundraising-C7UMDRT6.js"];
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
