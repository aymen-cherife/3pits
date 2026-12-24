// Garde la coquille de l'application : elle s'ouvre même sans réseau. Les données, elles, passent toujours par le serveur.
const C = '3pits-1';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.add('/')).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); caches.open(C).then((c) => c.put('/', k)); } return r; }).catch(() => caches.match('/'))); return; }
  if (u.pathname.startsWith('/_next/static/') || /\.(webp|svg|png|woff2)$/.test(u.pathname)) e.respondWith(caches.match(e.request).then((h) => h || fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); caches.open(C).then((c) => c.put(e.request, k)); } return r; })));
});
