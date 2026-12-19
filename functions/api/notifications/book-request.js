import { ApiError } from '../../lib/accountDeletion.js';
import { notificationConfig, authorizeNotification, deliverNotification } from '../../lib/bookRequestNotifications.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  const headers = { 'Cache-Control': 'no-store' };
  try {
    if (request.headers.get('Origin') !== new URL(request.url).origin) throw new ApiError(403, 'Invalid request origin.');
    const token = request.headers.get('Authorization')?.match(/^Bearer ([\w.-]+)$/)?.[1];
    if (!token || token.length > 16384) throw new ApiError(401, 'Sign in first.');
    const raw = await request.text();
    if (raw.length > 1024) throw new ApiError(400, 'Invalid request.');
    let body;
    try { body = JSON.parse(raw); } catch { throw new ApiError(400, 'Invalid request.'); }
    const config = notificationConfig(env);
    if (new URL(request.url).origin !== config.origin) throw new ApiError(403, 'Invalid application origin.');
    const record = await authorizeNotification({ config, token, bookId: body?.bookId });
    const delivery = deliverNotification({ config, record }).catch(() => {
      // Never log credentials, recipient or student details.
      console.warn('Book request email delivery could not be confirmed.');
    });
    if (context.waitUntil) context.waitUntil(delivery);
    else await delivery;
    return Response.json({ accepted: true }, { status: 202, headers });
  } catch (error) {
    return Response.json({ error: error instanceof ApiError ? error.message : 'Notification unavailable.' },
      { status: error instanceof ApiError ? error.status : 500, headers });
  }
}
