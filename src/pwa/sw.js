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

// A new application bundle can load before its new service worker activates.
// Confirm the active worker can handle this version of the push protocol.
self.addEventListener('message', event => {
  if (event.data?.type === 'bsc-push-capabilities')
    event.ports?.[0]?.postMessage({ pushVersion: 1, confirmsTest: true });
});

// Device consent lives separately from the static cache and survives worker
// upgrades. Ignore delayed messages after sign-out, opt-out or account changes.
function currentBinding() {
  return new Promise(resolve => {
    const open = indexedDB.open('bsc-library-alerts', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('settings');
    open.onerror = () => resolve(null);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction('settings').objectStore('settings').get('device');
      read.onsuccess = () => resolve(read.result?.binding);
      read.onerror = () => resolve(null);
      db.close();
    };
  });
}

// A provider's HTTP success only confirms that it accepted the message.
// Record a receipt locally after the phone's service worker actually invokes
// showNotification successfully. Never disclose the receipt to other accounts.
function confirmTest(binding, tag) {
  return new Promise(resolve => {
    const open = indexedDB.open('bsc-library-alerts', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('settings');
    open.onerror = () => resolve();
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('settings', 'readwrite');
      const store = tx.objectStore('settings');
      const read = store.get('device');
      read.onsuccess = () => {
        if (read.result?.binding === binding) store.put({ binding, tag }, 'lastTest');
      };
      tx.oncomplete = tx.onabort = () => { db.close(); resolve(); };
    };
  });
}

self.addEventListener('push', event => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (!data?.binding || !['request', 'issue', 'test'].includes(data.kind) || !/^[\w-]{32}$/.test(data.tag)) return;
  event.waitUntil((async () => {
    if (await currentBinding() !== data.binding) return;
    const request = data.kind === 'request';
    const test = data.kind === 'test';
    await self.registration.showNotification(test ? 'Library notification test' : request ? 'New book request' : 'Book issued to you', {
      body: test ? 'Notifications are working on this device.' : request ? 'A student requested a book. Tap to review the request.' :
        'A book has been issued to you. Open My books to check the due date.',
      icon: '/icons/library-192.png',
      tag: 'bsc-' + data.tag,
      data: { kind: data.kind, binding: data.binding },
    });
    if (test) await confirmTest(data.binding, data.tag);
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data;
  if (!data?.binding || !['request', 'issue', 'test'].includes(data.kind)) return;
  event.waitUntil((async () => {
    if (await currentBinding() !== data.binding) return;
    const target = new URL(data.kind === 'test' ? '/' : data.kind === 'request' ? '/admin/requests' : '/my-books', self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const samePage = windows.find(client => client.url === target);
    if (samePage) return samePage.focus();
    return self.clients.openWindow(target);
  })());
});
