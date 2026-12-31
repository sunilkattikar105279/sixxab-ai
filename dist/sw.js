// SIXXAB AI service worker: offline shell, never caches API calls.
const CACHE = 'sixxab-1hofue1';
const PRECACHE = ["/","/login","/app","/marketing","/cxo","/assets/landing-1gsc4l9.css","/assets/app-q7asj2.css","/assets/school-QDBZUZAK.js","/assets/fundraising-C7UMDRT6.js","/assets/relaunch-6JCCPWX7.js","/assets/modernize-MAYE54OF.js","/assets/chunk-GSDK6ZCC.js","/assets/landing-23X4SMPA.js","/assets/login-2QVKPF7S.js","/assets/app-G25CB2IP.js","/assets/chunk-BBHPP2BH.js","/assets/marketing-BNOZ2UKQ.js","/assets/chunk-FMGKCWBL.js","/assets/brandsapp-4AFXWYRA.js","/assets/chunk-GNEVBH75.js","/assets/chunk-4HLFK7BR.js","/assets/cxo-26O4BVWN.js","/assets/chunk-BYXBJQAS.js","/assets/chunk-C6CEM5MY.js","/assets/chunk-MD5PYHYS.js","/assets/chunk-RYS4IVHW.js","/assets/chunk-NRK3ZKA2.js","/assets/chunk-SQE76S5B.js"];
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
