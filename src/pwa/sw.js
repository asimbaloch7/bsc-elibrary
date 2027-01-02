// BSC_BUILD is injected by Vite. Let the browser activate updates after all
// existing tabs close so an update never interrupts a loan or a form edit.
const { version, assets, offline } = self.BSC_BUILD;
const prefix = 'bsc-library-static-';
const cacheName = prefix + version;
const staticPaths = new Set(assets);

self.addEventListener('install', event => {
  event.waitUntil(precache());
});

async function precache() {
  const cache = await caches.open(cacheName);
  const requests = assets.map(path => new Request(path, { credentials: 'omit', redirect: 'error' }));
  await cache.addAll(requests);
  // A missing file on an SPA host may return the HTML fallback with HTTP 200.
  for (const request of requests) {
    const response = await cache.match(request);
    if (!response || response.headers.get('content-type')?.includes('text/html')) {
      await caches.delete(cacheName);
      throw new Error('Incomplete library build');
    }
  }
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

// Never handle API, OAuth, third-party or write traffic. Only actual library
// navigations can receive the offline page, even when a URL is opened directly.
const libraryPage = /^\/(?:login|register|privacy-policy|terms-of-service|pending-approval|profile|my-books|books\/[^/]+|admin(?:\/.*)?)?\/?$/;
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('authorization') || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && libraryPage.test(url.pathname)) {
    event.respondWith(fetch(request).catch(() => new Response(offline, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    })));
  } else if (!url.search && staticPaths.has(url.pathname)) {
    event.respondWith(caches.match(request, { cacheName }).catch(() => undefined)
      .then(hit => hit || fetch(request)));
  }
});
