// Network first, so updates arrive; the saved copy is used when offline or very slow.
const PREFIX = 'volunteer-hours-';
const CACHE = `${PREFIX}v1`;
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'hours.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(request, { ignoreSearch: true });
    try {
      const response = await fetch(request.url, { cache: 'no-cache', signal: saved ? AbortSignal.timeout(3000) : undefined });
      if (response.ok) event.waitUntil(cache.put(request, response.clone()));
      return response.ok || !saved ? response : saved;
    } catch (error) {
      if (saved) return saved;
      throw error;
    }
  })());
});
