const CACHE_NAME = 'dcs-control-__BUILD_TS__';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll([
          './manifest.webmanifest',
          './splash-black-tigers.png',
          './icons/icon-192.png',
          './icons/icon-512.png',
        ]),
      ),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Always network-first (bypassing HTTP cache) for HTML navigations and entry shell
  const isHtmlRequest =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  if (isHtmlRequest) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  // Never stale-cache sw.js, encrypted vault, public allocations, or access config
  if (url.pathname.endsWith('/sw.js')) return;

  if (
    url.pathname.endsWith('/studio-vault.enc.json') ||
    url.pathname.endsWith('/public-allocations.json') ||
    url.pathname.endsWith('/access-config.json')
  ) {
    const cacheKey = url.pathname.endsWith('/studio-vault.enc.json')
      ? './studio-vault.enc.json'
      : url.pathname.endsWith('/public-allocations.json')
        ? './public-allocations.json'
        : './access-config.json';
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(cacheKey, copy));
          }
          return res;
        })
        .catch(() => caches.match(cacheKey)),
    );
    return;
  }

  // Hashed Vite assets under /assets/ are immutable and safe to cache-first
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ||
          fetch(event.request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Other small files (manifest/icons): network-first with offline fallback
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request)),
  );
});
