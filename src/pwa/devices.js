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
    channel.port1.onmessage = event => finish(event.data?.pushVersion === 1);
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

export async function pushState(auth, uid, role) {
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
    return 'enabled';
  } catch {
    // An outage is not evidence that the server still has this subscription.
    // Preserve consent and show an honest state with an opt-out control.
    return 'unverified';
  }
}

export async function testPush(auth, uid, role) {
  const device = await localDevice();
  if (device?.uid !== uid || device?.role !== role || pushSupport() !== 'available' ||
      Notification.permission !== 'granted') return 'repair';
  const reg = await navigator.serviceWorker.getRegistration();
  if (!await pushWorkerReady(reg)) return 'updating';
  const sub = await reg.pushManager.getSubscription();
  if (!sub || sub.endpoint !== device.endpoint) return 'repair';
  const { result } = await pushApi(auth, uid, deviceRequest('test', device, sub));
  return result;
}
