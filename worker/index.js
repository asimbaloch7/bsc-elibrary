import { onRequestPost } from '../functions/api/admin/delete-account.js';

import { onRequestPost as resetRecords } from '../functions/api/admin/reset-records.js';

import { onRequestPost as notifyBookRequest } from '../functions/api/notifications/book-request.js';
import { drainNotifications } from '../functions/lib/bookRequestNotifications.js';

import { onRequestPost as push } from '../functions/api/notifications/push.js';
import { drainPush } from '../functions/lib/libraryPush.js';

const apiHandlers = new Map([['/api/admin/delete-account', onRequestPost], ['/api/admin/reset-records', resetRecords], ['/api/notifications/book-request', notifyBookRequest], ['/api/notifications/push', push]]);

function apiError(status, error, headers = {}) {
  return Response.json({ error }, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

export default {
  async scheduled(_controller, env) {
    try { await drainNotifications(env); }
    catch { console.warn('Book request notification recovery unavailable.'); }
    try { await drainPush(env); }
    catch { console.warn('Push notification recovery unavailable.'); }
  },
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    const handler = apiHandlers.get(path);
    if (handler) {
      if (request.method !== 'POST') {
        return apiError(405, 'Method not allowed.', { Allow: 'POST' });
      }
      // Reuse the Pages handler, including its origin, authorization and input checks.
      return handler({ request, env, waitUntil: ctx ? promise => ctx.waitUntil(promise) : undefined });
    }
    if (path === '/api' || path.startsWith('/api/')) {
      return apiError(404, 'API route not found.');
    }
    return env.ASSETS.fetch(request);
  },
};
