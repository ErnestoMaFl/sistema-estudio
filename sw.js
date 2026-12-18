// Red primero, caché como respaldo: siempre la última versión si hay conexión; funciona sin conexión con lo último visto.
const C = 'estudio-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const copia = r.clone(); caches.open(C).then((c) => c.put(e.request, copia)); return r; }).catch(() => caches.match(e.request)));
});
