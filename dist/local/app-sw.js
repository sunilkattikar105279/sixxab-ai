// Homsaya app: opens without a connection, but never with old facts. Only the empty app shell is kept; every page and file is asked
// for fresh first, and calls to /api are never touched, so no order, name or phone number stays on the phone.
const CACHE = 'homsaya-dac48ceb3a', SHELL = ['/local/app', '/local/app.js', '/local/app.webmanifest', '/local/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('homsaya-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/local/app')));
  else if (SHELL.includes(u.pathname)) e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
