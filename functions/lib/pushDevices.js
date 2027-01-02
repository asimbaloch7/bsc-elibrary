import { ApiError, field } from './accountDeletion.js';
import { digest, millis, pushKeys, str, time } from './pushStore.js';

export const deviceLimit = 5;
const deviceLifetime = 90 * 86400000;
export function testCooldownMs(doc, now) {
  const at = millis(doc, 'lastTestAt');
  return Number.isFinite(at) ? Math.max(0, Math.min(60_000, at + 60_000 - now)) : 0;
}
const invalid = () => new ApiError(400, 'Invalid notification subscription.');

// Subscription URLs become outbound requests. Restrict to browser push services
// and never follow redirects. Validate again when reading a stored subscription.
export function validEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash ||
      url.href !== value || url.pathname.length < 2) return false;
  const host = url.hostname;
  if (host === 'fcm.googleapis.com') return /^\/(fcm|wp)\/send\//.test(url.pathname);
  return host === 'updates.push.services.mozilla.com' || host === 'push.apple.com' ||
    host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com');
}

export function requireAlertsRole(store, caller) {
  if (caller.role !== 'student' &&
      !(caller.role === 'secretary' && caller.email && caller.email === store.config.secretary))
    throw new ApiError(403, 'Alerts are available to students and the designated Education Secretary.');
}

function matchesDevice(doc, caller, body) {
  return doc && field(doc, 'uid') === caller.uid && field(doc, 'role') === caller.role &&
    field(doc, 'binding') === body.binding && field(doc, 'endpoint') === body.subscription.endpoint;
}

export async function registeredDevice(store, caller, body, now) {
  requireAlertsRole(store, caller);
  if (!validEndpoint(body.subscription?.endpoint) || typeof body.binding !== 'string' ||
      !/^[\w-]{36}$/.test(body.binding)) throw invalid();
  const path = 'libraryPushDevices/' + await digest(body.subscription.endpoint);
  const doc = await store.get(path);
  if (!matchesDevice(doc, caller, body) || !(millis(doc, 'expiresAt') > now)) return null;
  // The local browser's subscription must use the currently configured VAPID key.
  const keys = await pushKeys(store);
  if (!keys || keys.publicKey !== body.publicKey ||
      field(doc, 'auth') !== body.subscription.keys?.auth ||
      field(doc, 'p256dh') !== body.subscription.keys?.p256dh) return null;
  return { doc, path, keys };
}

export async function manageDevice(store, caller, body, now = Date.now()) {
  const { uid, role } = caller;
  if (body.action !== 'unsubscribe') requireAlertsRole(store, caller);
  if (body.action === 'status') {
    const registration = await registeredDevice(store, caller, body, now);
    if (!registration) return { enabled: false };
    const { doc } = registration;
    return {
      enabled: field(doc, 'lastDeliveryResult') !== 'rejected',
      renew: millis(doc, 'expiresAt') <= now + deviceLifetime - 7 * 86400000,
      ...(testCooldownMs(doc, now) > 0 ? { testRetryAfterMs: testCooldownMs(doc, now) } : {}),
    };
  }
  if (body.action === 'key') return { publicKey: (await pushKeys(store, true)).publicKey };

  const subscription = body.subscription;
  if (!validEndpoint(subscription?.endpoint)) throw invalid();
  const { endpoint, keys } = subscription;
  const path = 'libraryPushDevices/' + await digest(endpoint);
  const previous = await store.get(path);
  if (body.action === 'unsubscribe') {
    if (previous && field(previous, 'uid') === uid && field(previous, 'binding') === body.binding)
      await store.remove(previous);
    return { enabled: false };
  }
  if (body.action !== 'subscribe' || typeof body.binding !== 'string' || !/^[\w-]{36}$/.test(body.binding) ||
      typeof keys?.auth !== 'string' || !/^[\w-]{22}$/.test(keys.auth) ||
      typeof keys?.p256dh !== 'string' || !/^[\w-]{87}$/.test(keys.p256dh)) throw invalid();
  try {
    const bytes = Uint8Array.from(atob(keys.p256dh.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    await crypto.subtle.importKey('raw', bytes, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  } catch { throw invalid(); }
  if (previous && field(previous, 'uid') !== uid) throw new ApiError(409, 'Reset this device’s notifications and try again.');
  if (!previous) {
    const devices = await store.list('libraryPushDevices', 'uid', 'EQUAL', str(uid), deviceLimit + 1);
    if (devices.filter(device => millis(device, 'expiresAt') > now).length >= deviceLimit)
      throw new ApiError(409, 'Turn off alerts on another device first. You can use up to five devices.');
  }
  const same = previous && matchesDevice(previous, caller, body) &&
    field(previous, 'auth') === keys.auth && field(previous, 'p256dh') === keys.p256dh;
  const saved = await store.save(path, {
    ...(same ? previous.fields : {}),
    uid: str(uid), role: str(role), endpoint: str(endpoint), auth: str(keys.auth), p256dh: str(keys.p256dh),
    binding: str(body.binding), enabledAt: same ? previous.fields.enabledAt : time(now),
    expiresAt: time(now + deviceLifetime),
  }, previous);
  if (!saved) throw new ApiError(409, 'Device settings changed. Please try again.');
  return { enabled: true };
}
