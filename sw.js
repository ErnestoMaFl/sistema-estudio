// Red primero (revalidando siempre con el servidor, sin la caché HTTP de 10 min de Pages), caché como respaldo sin conexión.
const C = 'estudio-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const copia = r.clone(); caches.open(C).then((c) => c.put(e.request, copia)); return r; }).catch(() => caches.match(e.request)));
});
