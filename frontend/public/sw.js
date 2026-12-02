/* Service worker de DADINI SaaS: solo el app shell se guarda en caché.
   NINGUNA respuesta /api/ se almacena: contiene datos de la empresa activa
   (clientes, cobranzas, dashboard) y podía ser leída por otro usuario del
   mismo dispositivo. Las mutaciones se encolan en api.js y se reenvían. */
const SHELL_CACHE = 'dadini-shell-v3';
const API_CACHE = 'dadini-api-v3';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/logo-dadini-icon.png'];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(SHELL_CACHE)
      // addAll fallaba por completo si una sola URL daba 404; ahora cada
      // recurso se guarda por separado y el offline no se pierde por eso.
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((c) => c !== SHELL_CACHE && c !== API_CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // API: siempre a la red. Sin copia local de datos autenticados.
  if (url.pathname.startsWith('/api/')) {
    evento.respondWith(
      fetch(request).catch(() => new Response(JSON.stringify({ off_line: true, error: 'Sin conexión con el servidor.' }), {
        status: 503, headers: { 'Content-Type': 'application/json' },
      })),
    );
    return;
  }

  // Navegación: network-first. Un index.html cacheado puede referirse a un
  // chunk que ya no existe tras un deploy. Se guarda siempre como /index.html.
  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    evento.respondWith(
      fetch(request)
        .then((respuesta) => {
          if (respuesta && respuesta.ok && respuesta.type === 'basic') {
            const clon = respuesta.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', clon));
          }
          return respuesta;
        })
        .catch(async () => (await caches.match('/index.html')) || (await caches.match(request))),
    );
    return;
  }

  // Assets con hash: cache-first (son inmutables).
  evento.respondWith(
    caches.match(request).then((copia) => {
      const red = fetch(request).then((respuesta) => {
        if (respuesta && respuesta.ok && respuesta.type === 'basic') {
          const clon = respuesta.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(request, clon));
        }
        return respuesta;
      }).catch(() => copia);
      return copia || red;
    }),
  );
});

self.addEventListener('message', (evento) => {
  const tipo = evento.data && evento.data.tipo;
  if (tipo === 'SINCRONIZAR') {
    self.clients.matchAll().then((clientes) => clientes.forEach((c) => c.postMessage({ tipo: 'SINCRONIZAR' })));
  }
  if (tipo === 'LIMPIAR_API') {
    // Purga de cualquier caché de API de versiones anteriores al cerrar sesión.
    evento.waitUntil(caches.keys()
      .then((claves) => Promise.all(claves.filter((c) => c.startsWith('dadini-api')).map((c) => caches.delete(c)))));
  }
});
