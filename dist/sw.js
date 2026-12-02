// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-1j2yobu';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-1da8333.css","/assets/app-13wsyxs.css","/assets/landing-ORISYLEQ.js","/assets/login-NH6IGJUN.js","/assets/app-NCTMECAV.js","/assets/marketing-CRHZRNKR.js","/assets/chunk-MR7GOEFV.js","/assets/cxo-FM5LYQVO.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-UBHYZCVU.js","/assets/chunk-4QXBQQ7C.js","/assets/chunk-LMY7ZPMG.js"];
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
