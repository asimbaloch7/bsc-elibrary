import assert from 'node:assert/strict';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

// Mount the real production panel with synthetic authorized activity and a
// fake device registration. No network access to Firebase or push services.
export async function verifyNotificationPanel(browser) {
  const entry = '/notification-panel-entry.js';
  const server = await createServer({
    configFile: false,
    server: { host: '127.0.0.1', port: 0 },
    optimizeDeps: { include: ['react', 'react-dom/client', 'react-router-dom', 'lucide-react'], noDiscovery: true },
    plugins: [react(), {
      name: 'alerts-panel-fixture',
      enforce: 'pre',
      resolveId(id) { if (id === entry) return '\0alerts-panel-fixture'; },
      load(id) {
        if (id !== '\0alerts-panel-fixture') return;
        return `
          import { createElement as h } from 'react';
          import { createRoot } from 'react-dom/client';
          import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
          import { LibraryAlerts } from '/src/components/LibraryAlerts.jsx';
          import '/src/index.css';
          import '/src/modern.css';
          const role = new URLSearchParams(location.search).get('role');
          function Destination() {
            return h('p', {id: 'destination'}, useLocation().pathname);
          }
          createRoot(document.getElementById('root')).render(h(MemoryRouter, null,
            h(LibraryAlerts, {uid: 'fixture', role, closeMenu() {}}),
            h(Routes, null, h(Route, {path: '*', element: h(Destination)}))));
        `;
      },
      transform(code, id) {
        if (id.endsWith('/src/lib/firebase.js')) return 'export const auth = {};';
        if (id.endsWith('/src/pwa/devices.js')) return `
          let state = 'enabled';
          export async function pushState() { return state; }
          export async function enablePush() { state = 'enabled'; return state; }
          export async function forgetPush() { state = 'off'; }
          export function pushSupport() { return 'available'; }
        `;
        if (id.endsWith('/src/services/alerts.js')) return `
          export function watchAlerts(uid, role, next) {
            next([{id: 'fixture', title: 'Introduction to Algorithms', studentName: role === 'secretary' ? 'Student Example' : undefined,
              status: role === 'secretary' ? 'pending' : 'borrowed', at: Date.UTC(2027, 0, 2), dueDate: new Date('2027-02-02T12:00:00Z')}]);
            return () => {};
          }
        `;
      },
      configureServer(instance) {
        instance.middlewares.use('/alerts-panel-fixture', async (_, response) => {
          const html = await instance.transformIndexHtml('/alerts-panel-fixture',
            '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="' + entry + '"></script></body></html>');
          response.setHeader('Content-Type', 'text/html');
          response.end(html);
        });
      },
    }],
  });
  await server.listen();
  const root = server.resolvedUrls.local[0];
  try {
    for (const [role, width, heading, details, destination] of [
      ['student', 320, 'Book issue alerts', 'Due Feb 2, 2027', '/my-books'],
      ['secretary', 1440, 'Book request alerts', 'Awaiting review', '/admin/requests'],
    ]) {
      const context = await browser.newContext({ viewport: { width, height: 780 }, timezoneId: 'UTC' });
      try {
        const page = await context.newPage();
        await context.route('**/*', route => route.request().url().startsWith(root) ? route.continue() : route.abort());
        await page.goto(root + 'alerts-panel-fixture?role=' + role);
        await page.getByRole('button', {name: 'Notifications, new activity'}).click();
        const panel = page.getByRole('dialog', {name: 'Notifications'});
        await panel.getByRole('heading', {name: heading}).waitFor();
        await panel.getByRole('button', {name: 'Turn off notifications'}).waitFor();
        assert.match(await panel.innerText(), new RegExp(details));
        assert.match(await panel.innerText(), /Introduction to Algorithms/);
        assert.equal((await panel.innerText()).includes('Student Example'), role === 'secretary');
        assert.equal(await panel.getByText(/send test notification|troubleshoot notifications|test again in/i).count(), 0);
        const layout = await panel.evaluate(el => ({width: el.getBoundingClientRect().width, viewport: document.documentElement.clientWidth, overflow: el.scrollWidth > el.clientWidth + 1}));
        assert.ok(layout.width <= layout.viewport && !layout.overflow);
        await panel.getByRole('button', {name: 'Turn off notifications'}).click();
        await panel.getByRole('button', {name: 'Enable notifications', exact: true}).click();
        await panel.getByRole('button', {name: 'Turn off notifications'}).waitFor();
        await panel.locator('li a').click();
        await page.waitForFunction(target => document.getElementById('destination')?.textContent === target, destination);
        assert.equal(await page.locator('#destination').textContent(), destination);
        assert.equal(await panel.isVisible(), false);
      } finally { await context.close(); }
    }
    console.log('Student and secretary notification panels, real activity messages, opt-out and protected links passed.');
  } finally { await server.close(); }
}
