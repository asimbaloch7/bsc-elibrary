import assert from 'node:assert/strict';

// Drive the production worker and IndexedDB in Chromium. Replace only the OS
// notification UI and window opening, so no live subscription is necessary.
export async function verifyPush(context, page, cdp, root) {
  const registration = new Promise(resolve => {
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      const item = registrations.find(entry => entry.scopeURL === root);
      if (item) resolve(item.registrationId);
    });
  });
  await cdp.send('ServiceWorker.enable');
  const registrationId = await Promise.race([
    registration, page.waitForTimeout(5000).then(() => null),
  ]);
  assert.ok(registrationId);
  const worker = context.serviceWorkers().find(item => item.url() === root + 'sw.js');
  assert.ok(worker);
  await worker.evaluate(() => {
    self.notices = [];
    self.registration.showNotification = async (title, options) => self.notices.push({ title, ...options });
    self.visited = [];
    self.clients.openWindow = async url => self.visited.push(url);
    self.clients.matchAll = async () => []; // The synthetic click has no user-activation to focus an existing window.
  });
  const capabilities = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return new Promise(resolve => {
      const channel = new MessageChannel();
      const timeout = setTimeout(() => { channel.port1.close(); resolve(null); }, 3000);
      channel.port1.onmessage = event => {
        clearTimeout(timeout);
        channel.port1.close();
        resolve(event.data);
      };
      registration.active.postMessage({ type: 'bsc-push-capabilities' }, [channel.port2]);
    });
  });
  assert.deepEqual(capabilities, { pushVersion: 1 });
  const binding = 'device-one';
  async function consent(value) {
    await page.evaluate(binding => new Promise((resolve, reject) => {
      const open = indexedDB.open('bsc-library-alerts', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('settings');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('settings', 'readwrite');
        const store = tx.objectStore('settings');
        if (binding) store.put({ binding }, 'device');
        else store.delete('device');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
    }), value);
  }
  async function deliver(kind, device) {
    await cdp.send('ServiceWorker.deliverPushMessage', {
      origin: new URL(root).origin, registrationId,
      data: JSON.stringify({ kind, binding: device, tag: kind[0].repeat(32), url: 'https://outside.example/' }),
    });
  }
  async function click(index) {
    return worker.evaluate(async index => {
      const event = new Event('notificationclick');
      let done;
      event.notification = { ...self.notices[index], close() {} };
      event.waitUntil = promise => { done = promise; };
      self.dispatchEvent(event);
      await done;
      return self.visited;
    }, index);
  }
  await consent(binding);
  await deliver('issue', 'previous-device');
  await deliver('unsupported', binding);
  await deliver('request', binding);
  await deliver('issue', binding);
  await deliver('test', binding);
  for (let n = 0; n < 80 && await worker.evaluate(() => self.notices.length) < 2; n++) {
    await page.waitForTimeout(50);
  }
  const notices = await worker.evaluate(() => self.notices);
  // Old diagnostic payloads and unsupported kinds must never display.
  await page.waitForTimeout(150);
  assert.deepEqual((await worker.evaluate(() => self.notices)).map(item => item.title).sort(), ['Book issued to you', 'New book request']);
  const request = notices.findIndex(item => item.data.kind === 'request');
  const issue = notices.findIndex(item => item.data.kind === 'issue');
  assert.equal(notices[request].body, 'A student has requested a library book. Tap to review the request.');
  assert.equal(notices[issue].body, 'Your library book has been issued. Tap to view your book and its due date.');
  assert.equal(notices[issue].icon, '/icons/library-192.png');
  assert.deepEqual(await click(request), [root + 'admin/requests']);
  const destinations = [root + 'admin/requests', root + 'my-books'];
  assert.deepEqual(await click(issue), destinations);
  await consent(null);
  assert.deepEqual(await click(issue), destinations);
  await cdp.send('ServiceWorker.disable');
  console.log('Production issue and request alerts, retired diagnostics, account binding and protected tap destinations passed.');
}
