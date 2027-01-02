import { ApiError, jsonCall, validUid } from '../../lib/accountDeletion.js';
import { manageDevice } from '../../lib/pushDevices.js';
import { deliverPush, libraryEvent, testDevicePush } from '../../lib/libraryPush.js';
import { pushConfig, pushStore, verifyCaller } from '../../lib/pushStore.js';

export async function handlePush(context, options = {}) {
  const { request, env } = context;
  const reply = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
  try {
    const origin = new URL(request.url).origin;
    if (request.headers.get('Origin') !== origin) throw new ApiError(403, 'Invalid origin.');
    const token = request.headers.get('Authorization')?.match(/^Bearer ([\w.-]{1,16384})$/)?.[1];
    if (!token) throw new ApiError(401, 'Sign in first.');
    const config = pushConfig(env);
    if (origin !== config.origin) throw new ApiError(403, 'Invalid application origin.');
    const raw = await request.text();
    let body;
    try { if (raw.length < 4096) body = JSON.parse(raw); } catch { /* rejected below */ }
    if (!['key', 'subscribe', 'unsubscribe', 'status', 'test', 'request', 'issue'].includes(body?.action))
      throw new ApiError(400, 'Invalid notification action.');
    const { fetcher = fetch } = options;
    const caller = await verifyCaller(config, token, fetcher);
    if (body.action === 'request' || body.action === 'issue') {
      const requestEvent = body.action === 'request';
      if (!validUid(body.id)) throw new ApiError(400, 'Invalid record.');
      if (requestEvent ? caller.role !== 'student' : !['secretary', 'admin'].includes(caller.role))
        throw new ApiError(403, 'Not authorized.');
      const path = requestEvent ? '/bookRequests/' + caller.uid + '_' + body.id : '/borrowRecords/' + body.id;
      const result = await jsonCall(fetcher, config.root + path, token);
      if (result.status >= 500 || result.status === 429)
        throw new ApiError(503, 'Could not verify the library event. Try again.');
      const event = result.ok && libraryEvent(body.action, result.data);
      if (!event || (requestEvent ? event.student !== caller.uid :
          result.data.fields.issuedBy.stringValue !== caller.uid)) throw new ApiError(404, 'No matching library event.');
      // The browser starts this wake-up after the circulation commit, without
      // waiting for the response in the UI. Return server errors so a missed
      // wake-up can be retried using the existing idempotent delivery claim.
      const job = pushStore(config, options).then(store => deliverPush(store, event, options));
      // Keep recovery independent of the life of the issuing browser.
      if (context.waitUntil) context.waitUntil(job.catch(() => {}));
      await job;
      return reply({ accepted: true }, 202);
    }
    const store = await pushStore(config, options);
    return reply(body.action === 'test' ? await testDevicePush(store, caller, body, options) :
      await manageDevice(store, caller, body, options.now));
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return reply({ error: error.message }, error.status);
    console.warn('Library notification operation unavailable.');
    return reply({ error: 'Notifications are temporarily unavailable.' }, 503);
  }
}

export const onRequestPost = context => handlePush(context);
