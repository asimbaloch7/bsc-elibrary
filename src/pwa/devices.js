import { openDB } from 'idb';
import { pushApi } from './pushApi.js';

const devices = () => openDB('bsc-library-alerts', 1, {
  upgrade(db) { db.createObjectStore('settings'); },
});

export function pushSupport() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (ios && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches) return 'install';
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) ||
      !('Notification' in window) || !('indexedDB' in window)) return 'unsupported';
  return Notification.permission === 'denied' ? 'blocked' : 'available';
}

async function localDevice() {
  const db = await devices();
  try { return await db.get('settings', 'device'); }
  finally { db.close(); }
}

async function remember(device, renewing) {
  const db = await devices();
  try {
    const tx = db.transaction('settings', 'readwrite');
    if (renewing && (await tx.store.get('device'))?.binding !== device.binding) return;
    await tx.store.put(device, 'device');
    await tx.done;
  }
  finally { db.close(); }
}

async function unlink(device, auth, waitForRemote = false) {
  const db = await devices();
  try {
    const tx = db.transaction('settings', 'readwrite');
    if ((await tx.store.get('device'))?.binding !== device.binding) return;
    await tx.store.delete('device');
    await tx.store.delete('lastTest');
    await tx.done;
  } finally { db.close(); }
  // Remove local consent first, even if the connection has already dropped.
  if (auth?.currentUser?.uid === device.uid) {
    const remote = pushApi(auth, device.uid, {
      action: 'unsubscribe', binding: device.binding, subscription: { endpoint: device.endpoint },
    }).catch(() => {});
    if (waitForRemote) await remote;
  }
  const registration = await navigator.serviceWorker.getRegistration();
  const shown = await registration?.getNotifications?.().catch(() => []);
  shown?.filter(item => item.data?.binding === device.binding).forEach(item => item.close());
  const sub = await registration?.pushManager?.getSubscription();
  if (sub?.endpoint === device.endpoint) {
    // Offline push services should never hold up sign-out.
    await Promise.race([sub.unsubscribe().catch(() => {}), new Promise(resolve => setTimeout(resolve, 1200))]);
  }
}

export async function forgetPush(auth, keepUid) {
  if (!('indexedDB' in globalThis) || !('serviceWorker' in navigator)) return;
  const device = await localDevice();
  if (device && device.uid !== keepUid) await unlink(device, auth);
}

async function link(auth, device, sub) {
  const result = await pushApi(auth, device.uid, {
    action: 'subscribe', binding: device.binding, subscription: sub.toJSON(),
  });
  if (!result.enabled || auth.currentUser?.uid !== device.uid) throw Error('Could not enable device alerts.');
  await remember({ ...device, syncedAt: Date.now() }, Boolean(device.syncedAt));
  if (auth.currentUser?.uid !== device.uid) await unlink(device, auth);
}

// An installed PWA may be controlled by a worker from before push alerts
// existed. A registration alone does not prove the active worker supports push.
function pushWorkerReady(registration) {
  if (!registration?.active || typeof MessageChannel === 'undefined') return Promise.resolve(false);
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = ready => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(ready);
    };
    const timer = setTimeout(() => finish(false), 2500);
    channel.port1.onmessage = event => finish(event.data?.pushVersion === 1 && event.data?.confirmsTest === true);
    try { registration.active.postMessage({ type: 'bsc-push-capabilities' }, [channel.port2]); }
    catch { channel.port2.close(); finish(false); }
  });
}

// Called directly by the Enable button. iOS requires a user gesture.
export async function enablePush(auth, uid, role) {
  if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  if (!await pushWorkerReady(reg)) return 'updating';
  const { publicKey } = await pushApi(auth, uid, { action: 'key' });
  const applicationServerKey = Uint8Array.from(atob(publicKey.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  if (auth.currentUser?.uid !== uid) throw Error('Your account changed. Try again.');
  // Remove the old server registration as well as the browser subscription.
  // Repairing a phone repeatedly should not fill the five-device allowance.
  const previous = await localDevice();
  if (previous) await unlink(previous, auth, true);
  if (auth.currentUser?.uid !== uid) throw Error('Your account changed. Try again.');
  const existing = await reg.pushManager.getSubscription();
  if (existing) await existing.unsubscribe();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  const device = { uid, role, binding: crypto.randomUUID(), endpoint: sub.endpoint };
  try { await link(auth, device, sub); }
  catch (error) { await sub.unsubscribe().catch(() => {}); throw error; }
  return 'enabled';
}

function deviceRequest(action, device, sub) {
  const key = sub.options?.applicationServerKey;
  const publicKey = key ? btoa(String.fromCharCode(...new Uint8Array(key)))
    .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') : '';
  return { action, binding: device.binding, publicKey, subscription: sub.toJSON() };
}

export async function pushState(auth, uid, role, onStatus = () => {}) {
  const support = pushSupport();
  if (support !== 'available') {
    if (support === 'blocked') await forgetPush(auth).catch(() => {});
    return support;
  }
  const device = await localDevice();
  if (!device) return 'off';
  if (device.uid !== uid || device.role !== role || Notification.permission !== 'granted') {
    await unlink(device, auth);
    return 'off';
  }
  const reg = await navigator.serviceWorker.getRegistration();
  // A worker may still be activating after an update. Keep the account's
  // consent instead of deleting it because the worker is temporarily absent.
  if (!await pushWorkerReady(reg)) return 'updating';
  if (!navigator.onLine) return 'unverified';
  const sub = await reg.pushManager.getSubscription();
  if (!sub || sub.endpoint !== device.endpoint) return 'repair';
  try {
    const status = await pushApi(auth, uid, deviceRequest('status', device, sub));
    if (!status.enabled) return 'repair';
    if (status.renew) await link(auth, device, sub);
    if (auth.currentUser?.uid !== uid || (await localDevice())?.binding !== device.binding) return 'off';
    onStatus(status);
    return 'enabled';
  } catch {
    // An outage is not evidence that the server still has this subscription.
    // Preserve consent and show an honest state with an opt-out control.
    return 'unverified';
  }
}

// Wait briefly for the device-side receipt, rather than treating an HTTP
// acceptance from the push provider as proof that the phone got the alert.
async function waitForTest(device, tag, auth, timeout = 10_000) {
  if (!/^[\w-]{32}$/.test(tag || '')) return false;
  const db = await devices();
  const deadline = Date.now() + timeout;
  try {
    do {
      if (auth.currentUser?.uid !== device.uid || (await db.get('settings', 'device'))?.binding !== device.binding)
        return false;
      const receipt = await db.get('settings', 'lastTest');
      if (receipt?.binding === device.binding && receipt.tag === tag) return true;
      await new Promise(resolve => setTimeout(resolve, 300));
    } while (Date.now() < deadline);
    return false;
  } finally { db.close(); }
}

export async function testPush(auth, uid, role) {
  const device = await localDevice();
  if (device?.uid !== uid || device?.role !== role || pushSupport() !== 'available' ||
      Notification.permission !== 'granted') return { result: 'repair' };
  const reg = await navigator.serviceWorker.getRegistration();
  if (!await pushWorkerReady(reg)) return { result: 'updating' };
  const sub = await reg.pushManager.getSubscription();
  if (!sub || sub.endpoint !== device.endpoint) return { result: 'repair' };
  let outcome;
  try { outcome = await pushApi(auth, uid, deviceRequest('test', device, sub)); }
  catch (error) {
    // A cached page and the new server are rolled out independently. Also
    // handle the old API's 429 during the transition without a scary error.
    if (error.status === 429) return { result: 'cooldown', retryAfterMs: 60_000 };
    throw error;
  }
  if (outcome.result !== 'sent') return outcome;
  const start = Date.now();
  const confirmed = await waitForTest(device, outcome.tag, auth).catch(() => false);
  return { ...outcome, result: confirmed ? 'displayed' : 'unconfirmed',
    retryAfterMs: Math.max(0, (Number(outcome.retryAfterMs) || 0) - (Date.now() - start)) };
}
