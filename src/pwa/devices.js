import { openDB } from 'idb';
import { pushApi } from './pushApi.js';

const devices = () => openDB('bsc-library-alerts', 1, {
  upgrade(db) { db.createObjectStore('settings'); },
});
const day = 86400000;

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

async function unlink(device, auth) {
  const db = await devices();
  try {
    const tx = db.transaction('settings', 'readwrite');
    if ((await tx.store.get('device'))?.binding !== device.binding) return;
    await tx.store.delete('device');
    await tx.done;
  } finally { db.close(); }
  // Remove local consent first, even if the connection has already dropped.
  if (auth?.currentUser?.uid === device.uid) {
    void pushApi(auth, device.uid, {
      action: 'unsubscribe', binding: device.binding, subscription: { endpoint: device.endpoint },
    }).catch(() => {});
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

// Called directly by the Enable button. iOS requires a user gesture.
export async function enablePush(auth, uid, role) {
  if (await Notification.requestPermission() !== 'granted') return 'denied';
  const { publicKey } = await pushApi(auth, uid, { action: 'key' });
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg?.active) throw Error('The app is still updating. Close and reopen it, then try again.');
  const applicationServerKey = Uint8Array.from(atob(publicKey.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  const existing = await reg.pushManager.getSubscription();
  if (existing) await existing.unsubscribe();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  const device = { uid, role, binding: crypto.randomUUID(), endpoint: sub.endpoint };
  try { await link(auth, device, sub); }
  catch (error) { await sub.unsubscribe().catch(() => {}); throw error; }
  return 'enabled';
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
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub || sub.endpoint !== device.endpoint) {
    await unlink(device, auth);
    return 'off';
  }
  if (Date.now() - device.syncedAt > 7 * day && navigator.onLine) {
    try { await link(auth, device, sub); }
    catch {
      // Preserve the opt-out control during a temporary server outage.
      if (Date.now() - device.syncedAt >= 90 * day) return 'off';
    }
  }
  return 'enabled';
}
