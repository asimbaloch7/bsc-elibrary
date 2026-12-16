import { onRequestPost } from '../functions/api/admin/delete-account.js';

const deletionPath = '/api/admin/delete-account';

function apiError(status, error, headers = {}) {
  return Response.json({ error }, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === deletionPath) {
      if (request.method !== 'POST') {
        return apiError(405, 'Method not allowed.', { Allow: 'POST' });
      }
      // Reuse the Pages handler, including its origin, authorization and input checks.
      return onRequestPost({ request, env });
    }
    if (path === '/api' || path.startsWith('/api/')) {
      return apiError(404, 'API route not found.');
    }
    return env.ASSETS.fetch(request);
  },
};
