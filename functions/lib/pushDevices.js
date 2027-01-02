import { ApiError, field } from './accountDeletion.js';
import { digest, millis, pushKeys, str, time } from './pushStore.js';

export const deviceLimit = 5;
const deviceLifetime = 90 * 86400000;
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

export async function manageDevice(store, caller, body, now = Date.now()) {
  const { uid, role, email } = caller;
  if (body.action !== 'unsubscribe' && role !== 'student' &&
    !(role === 'secretary' && email && email === store.config.secretary))
    throw new ApiError(403, 'Alerts are available to students and the designated Education Secretary.');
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
  const same = previous && field(previous, 'binding') === body.binding && field(previous, 'role') === role;
  const saved = await store.save(path, {
    uid: str(uid), role: str(role), endpoint: str(endpoint), auth: str(keys.auth), p256dh: str(keys.p256dh),
    binding: str(body.binding), enabledAt: same ? previous.fields.enabledAt : time(now),
    expiresAt: time(now + deviceLifetime),
  }, previous);
  if (!saved) throw new ApiError(409, 'Device settings changed. Please try again.');
  return { enabled: true };
}
