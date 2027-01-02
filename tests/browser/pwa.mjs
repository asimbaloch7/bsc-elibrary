import { verifyPush } from './push.mjs';
import { verifyNotificationPanel } from './alerts-panel.mjs';
import { verifyDeviceManagement } from './push-device.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { preview } from 'vite';
import { chromium } from 'playwright';

// Exercise the built service worker on loopback. No account, production host
// or Firebase project is needed. A second worker simulates the next release.
const source = await readFile('dist/sw.js', 'utf8');
let release = source;
const server = await preview({
  preview: { host: '127.0.0.1', port: 0, open: false },
  plugins: [{
    name: 'test-worker-upgrade',
    configurePreviewServer(instance) {
      instance.middlewares.use('/sw.js', (_, response) => {
        response.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' });
        response.end(release);
      });
    },
  }],
});
const root = server.resolvedUrls.local[0];
const errors = [];
let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/151.0.0.0 Mobile Safari/537.36' });
  context.setDefaultTimeout(12000);
  await context.route('**/*', route => route.request().url().startsWith(root) ? route.continue() : route.abort());
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  const page = await context.newPage();
  await page.goto(root);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const cdp = await context.newCDPSession(page);
  const manifest = await cdp.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors, []);
  assert.equal(JSON.parse(manifest.data).display, 'standalone');
  assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, []);
  await verifyPush(context, page, cdp, root);
  await verifyDeviceManagement(browser);
  await verifyNotificationPanel(browser);
  const install = page.getByRole('button', { name: 'Install app' });
  // Simulate the browser event. Headless Chromium has no native install sheet.
  async function prompt(outcome) {
    await page.evaluate(result => {
      window.promptCount = 0;
      const event = new Event('beforeinstallprompt', { cancelable: true });
      event.prompt = () => { window.promptCount++; };
      event.userChoice = Promise.resolve({ outcome: result });
      if (window.dispatchEvent(event)) throw Error('Prompt was not deferred');
    }, outcome);
    await install.click();
    assert.equal(await page.evaluate(() => window.promptCount), 1);
  }
  await prompt('dismissed');
  await install.click();
  const guide = page.getByRole('dialog', { name: 'Install BSC Library' });
  assert.match(await guide.innerText(), /Chrome/);
  await page.keyboard.press('Escape');
  await prompt('accepted');
  await install.waitFor({ state: 'hidden' });
  console.log('Manifest, installability, Android help and single-use install prompt passed.');

  await page.evaluate(async () => { await caches.open('unrelated'); });
  const initial = await page.evaluate(async () => {
    const name = (await caches.keys()).find(key => key.startsWith('bsc-library-static-'));
    const requests = await (await caches.open(name)).keys();
    return { name, paths: requests.map(request => new URL(request.url).pathname) };
  });
  assert.ok(initial.paths.some(path => path.startsWith('/assets/StudentBooks-')));
  assert.ok(initial.paths.every(path => /^\/assets\/[\w.-]+\.(js|css|webp)$/.test(path)));
  await context.setOffline(true);
  await page.locator('.offline-notice').waitFor();
  // The real cached route chunk should still open inside a running app.
  await page.getByRole('link', { name: 'Privacy Policy' }).first().click();
  await page.getByRole('heading', { name: 'Privacy Policy' }).waitFor();
  await page.goto(root + 'my-books');
  await page.getByText('You’re offline').waitFor();
  assert.equal(await page.locator('img').evaluate(el => el.naturalWidth > 0), true);
  assert.equal(await page.locator('input,form').count(), 0);
  await context.setOffline(false);
  // Some browser versions emit online automatically during navigation.
  if (await page.getByText('Try again').isVisible()) await page.getByText('Try again').click();
  await page.waitForURL(root + 'login');
  await page.getByLabel('Email', { exact: true }).waitFor();
  console.log('Offline notice, static resources, private shortcut and sign-in recovery passed.');

  // An open form must not be reloaded. The next launch should use the new
  // version, and activation should only clean up this application's cache.
  await page.getByLabel('Email', { exact: true }).fill('fixture@example.com');
  release = source.replace(/"version":"[a-f0-9]+"/, '"version":"next"');
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const pending = registration.installing || registration.waiting;
    if (!pending) throw Error('Expected updated worker');
    await new Promise((resolve, reject) => {
      function checkState() {
        if (pending.state === 'installed') resolve();
        if (pending.state === 'redundant') reject(Error('Worker upgrade failed'));
      }
      pending.addEventListener('statechange', checkState);
      checkState();
    });
  });
  assert.equal(await page.getByLabel('Email', { exact: true }).inputValue(), 'fixture@example.com');
  assert.ok((await page.evaluate(() => caches.keys())).includes(initial.name));
  await page.close();
  const next = await context.newPage();
  await next.goto(root);
  await next.evaluate(async () => {
    const active = (await navigator.serviceWorker.ready).active;
    if (active.state !== 'activated') {
      await new Promise(resolve => active.addEventListener('statechange', () => {
        if (active.state === 'activated') resolve();
      }));
    }
  });
  assert.deepEqual((await next.evaluate(() => caches.keys())).sort(), ['bsc-library-static-next', 'unrelated']);
  await next.locator('.install-app').waitFor({ state: 'visible' });
  await next.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await next.locator('.install-app').waitFor({ state: 'hidden' });
  await context.close();
  console.log('Worker upgrade, open form preservation and cache cleanup passed.');

  const ios = await browser.newPage({ viewport: { width: 320, height: 640 }, isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari' });
  await ios.goto(root);
  await ios.getByRole('button', { name: 'Install app' }).click();
  assert.match(await ios.getByRole('dialog').innerText(), /Add to Home Screen/);
  assert.equal(await ios.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await ios.getByRole('button', { name: 'Close install guide' }).click();
  await ios.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await ios.reload();
  await ios.getByRole('heading', { name: 'Read, learn and share.' }).waitFor();
  await ios.locator('.install-app').waitFor({ state: 'hidden' });
  console.log('Simulated iOS instructions and standalone launch passed.');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
