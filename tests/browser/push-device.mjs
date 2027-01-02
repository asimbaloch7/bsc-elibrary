import assert from 'node:assert/strict';
import { createServer } from 'vite';

// Real client module + IndexedDB on loopback. The browser and notification
// provider are mocked so this check never registers or contacts a real phone.
export async function verifyDeviceManagement(browser) {
  const server = await createServer({
    configFile: false,
    server: { host: '127.0.0.1', port: 0 },
    optimizeDeps: { include: ['idb'], noDiscovery: true },
    plugins: [{
      name: 'device-test-page',
      configureServer(instance) {
        instance.middlewares.use('/device-test', (_, response) => {
          response.setHeader('Content-Type', 'text/html');
          response.end('<!doctype html><title>Device registration test</title>');
        });
      },
    }],
  });
  await server.listen();
  const root = server.resolvedUrls.local[0];
  const context = await browser.newContext();
  let registered = null, unavailable = false, renewal = false, cooldown = 0;
  const actions = [];
  const publicKey = Buffer.alloc(65, 4).toString('base64url');
  try {
    await context.route('**/*', route => route.request().url().startsWith(root) ? route.continue() : route.abort());
    await context.route('**/api/notifications/push', async route => {
      const body = route.request().postDataJSON();
      actions.push(body.action);
      if (unavailable) return route.fulfill({ status: 503, json: { error: 'Offline' } });
      if (body.action === 'key') return route.fulfill({ json: { publicKey } });
      if (body.action === 'subscribe') {
        registered = body;
        renewal = false;
        cooldown = 0;
        return route.fulfill({ json: { enabled: true } });
      }
      if (body.action === 'unsubscribe') {
        if (registered?.binding === body.binding) registered = null;
        return route.fulfill({ json: { enabled: false } });
      }
      const matches = registered?.binding === body.binding &&
        registered.subscription.endpoint === body.subscription.endpoint &&
        body.publicKey === publicKey;
      if (body.action === 'status')
        return route.fulfill({ json: { enabled: matches, renew: renewal, testRetryAfterMs: cooldown } });
      if (!matches) return route.fulfill({ json: { result: 'repair' } });
      if (cooldown) return route.fulfill({ json: { result: 'cooldown', retryAfterMs: cooldown } });
      cooldown = 60_000;
      return route.fulfill({ json: { result: 'sent', tag: 't'.repeat(32), retryAfterMs: cooldown } });
    });
    const page = await context.newPage();
    await page.goto(root + 'device-test');
    await page.evaluate(async () => {
      const client = await import('/src/pwa/devices.js');
      window.PushManager ||= class {};
      Object.defineProperty(window, 'Notification', { value: { permission: 'granted' } });
      let current = null, number = 0, compatible = true;
      const pushManager = {
        async getSubscription() { return current; },
        async subscribe(options) {
          const endpoint = 'https://fcm.googleapis.com/fcm/send/test-' + ++number;
          current = {
            endpoint, options,
            async unsubscribe() { current = null; return true; },
            toJSON() { return { endpoint, keys: { auth: 'fixture', p256dh: 'fixture' } }; },
          };
          return current;
        },
      };
      Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
        value: async () => ({
          active: { postMessage(message, [port]) {
            if (compatible && message.type === 'bsc-push-capabilities') port.postMessage({ pushVersion: 1, confirmsTest: true });
            port.close();
          } }, pushManager, getNotifications: async () => [],
        }),
      });
      let uid = 'student';
      const auth = { get currentUser() { return { uid, getIdToken: async () => 'fixture' }; } };
      let latestStatus;
      window.deviceOp = async action => {
        if (action === 'cooldown') return latestStatus?.testRetryAfterMs;
        if (action === 'confirm-test') await new Promise((resolve, reject) => {
          const open = indexedDB.open('bsc-library-alerts', 1);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('settings', 'readwrite');
            const store = tx.objectStore('settings');
            const read = store.get('device');
            read.onsuccess = () => store.put({ binding: read.result.binding, tag: 't'.repeat(32) }, 'lastTest');
            tx.oncomplete = () => { db.close(); resolve(); };
            tx.onabort = () => { db.close(); reject(tx.error); };
          };
          open.onerror = () => reject(open.error);
        });
        if (action === 'old-worker') { compatible = false; return; }
        if (action === 'new-worker') { compatible = true; return; }
        if (action === 'other') uid = 'other';
        if (action === 'enable') return client.enablePush(auth, uid, 'student');
        if (['test', 'confirm-test'].includes(action)) return client.testPush(auth, uid, 'student');
        return client.pushState(auth, uid, 'student', status => { latestStatus = status; });
      };
    });
    const run = action => page.evaluate(action => window.deviceOp(action), action);
    assert.equal(await run('state'), 'off');
    assert.equal(await run('enable'), 'enabled');
    assert.equal(await run('state'), 'enabled');
    assert.equal((await run('confirm-test')).result, 'displayed');
    assert.deepEqual(await run('test'), { result: 'cooldown', retryAfterMs: 60_000 });
    await run('state');
    assert.equal(await run('cooldown'), 60_000);
    const beforeOldWorker = actions.length;
    await run('old-worker');
    assert.equal(await run('state'), 'updating');
    assert.deepEqual(await run('test'), { result: 'updating' });
    assert.equal(await run('enable'), 'updating');
    assert.equal(actions.length, beforeOldWorker);
    await run('new-worker');
    assert.equal(await run('state'), 'enabled');
    // Browser permission still granted even though the registration vanished.
    registered = null;
    assert.equal(await run('state'), 'repair');
    assert.equal(await run('enable'), 'enabled');
    assert.ok(actions.includes('unsubscribe'));
    assert.equal(registered.subscription.endpoint, 'https://fcm.googleapis.com/fcm/send/test-2');
    assert.equal(await run('state'), 'enabled');
    renewal = true;
    assert.equal(await run('state'), 'enabled');
    assert.equal(renewal, false);
    unavailable = true;
    assert.equal(await run('state'), 'unverified');
    unavailable = false;
    assert.equal(await run('state'), 'enabled');
    assert.equal(await run('other'), 'off');
    assert.equal(await run('state'), 'off');
    console.log('Missing server registration, reconnect, worker version, confirmed test and cooldown, renewal, offline status and account changes passed.');
  } finally {
    await context.close();
    await server.close();
  }
}
