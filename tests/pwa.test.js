import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../src/pwa/sw.js', import.meta.url), 'utf8');
const origin = 'https://library.example';
const asset = '/assets/index-abcd1234.js';

function worker({ fetch = async () => { throw Error('offline'); }, caches = {} } = {}) {
  const handlers = {};
  const self = {
    location: { origin },
    BSC_BUILD: { version: 'new', assets: [asset], offline: 'Reconnect' },
    addEventListener(type, handle) { handlers[type] = handle; },
  };
  runInNewContext(source, { self, URL, Response, fetch, caches });
  return (path, overrides = {}) => {
    const request = { url: new URL(path, origin).href, mode: 'navigate', method: 'GET', headers: new Headers(), ...overrides };
    let response;
    handlers.fetch({ request, respondWith(result) { response = result; } });
    return response;
  };
}

test('no worker response for API, sign-in handlers, writes, personalized or unknown resources', () => {
  const handle = worker();
  for (const path of ['/api', '/api/admin/delete-account', '/api/admin/reset-records',
    '/api/notifications/book-request', '/__/auth/handler', '/__/auth/iframe', '/cdn-cgi/trace',
    'https://firestore.googleapis.com/', 'https://auth.example/login', '/sw.js',
    '/assets/other.js', asset + '?token=private', '/manifest.webmanifest']) {
    assert.equal(handle(path), undefined, path);
  }
  for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) assert.equal(handle('/', { method }), undefined);
  for (const header of ['Authorization', 'Range']) {
    assert.equal(handle(asset, { headers: new Headers({ [header]: 'value' }) }), undefined);
  }
  assert.equal(handle('/my-books', { mode: 'cors' }), undefined);
});

test('offline navigation never replays private documents or masks server responses', async () => {
  const offline = worker();
  for (const path of ['/', '/?q=private', '/login', '/register', '/pending-approval', '/books/1',
    '/my-books', '/profile', '/admin/books/2/edit', '/terms-of-service', '/privacy-policy']) {
    const result = await offline(path);
    assert.equal(await result.text(), 'Reconnect');
    assert.equal(result.headers.get('cache-control'), 'no-store');
  }
  const forbidden = new Response('denied', { status: 403 });
  assert.equal(await worker({ fetch: async () => forbidden })('/admin/books'), forbidden);
});

test('only an exact build asset can hit this version of the static cache', async () => {
  const fresh = new Response('network');
  const cached = new Response('static');
  for (const hit of [cached, undefined]) {
    const handle = worker({ fetch: async () => fresh, caches: {
      async match(request, { cacheName }) {
        assert.equal(request.url, origin + asset);
        assert.equal(cacheName, 'bsc-library-static-new');
        return hit;
      },
    } });
    assert.equal(await handle(asset, { mode: 'cors' }), hit || fresh);
  }
});
