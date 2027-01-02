import { buildPushPayload } from '@block65/webcrypto-web-push';
import { active, ApiError, field, validUid } from './accountDeletion.js';
import { deviceLimit, registeredDevice, testCooldownMs, validEndpoint } from './pushDevices.js';
import { digest, docId, millis, normalEmail, pushConfig, pushKeys, pushStore, str, time } from './pushStore.js';

const windowMs = 20 * 60_000;
const receipts = 'libraryPushReceipts';
const devices = 'libraryPushDevices';

export function libraryEvent(kind, record, now = Date.now()) {
  if (!record?.fields || !record.name) return null;
  const request = kind === 'request';
  const dateField = request ? 'requestedAt' : 'borrowDate';
  const at = millis(record, dateField);
  const student = field(record, 'studentId'), book = field(record, 'bookId');
  if (!Number.isFinite(at) || at < now - windowMs || at > now + 60_000 ||
      !validUid(student) || !validUid(book)) return null;
  if (request) {
    if (!record.name.endsWith('/documents/bookRequests/' + student + '_' + book) ||
        field(record, 'status') !== 'pending') return null;
  } else if (kind !== 'issue' || !record.name.includes('/documents/borrowRecords/') ||
      field(record, 'status') !== 'borrowed' || field(record, 'borrowerRole') !== 'student' ||
      !validUid(field(record, 'issuedBy')) || field(record, 'issuedBy') === student) return null;
  // A second request for the same title reuses the document but gets a new timestamp.
  return { kind, student, at, generation: record.name + '/' + record.fields[dateField].timestampValue };
}

async function recipient(store, event) {
  if (event.kind === 'issue') {
    const member = await store.get('users/' + event.student);
    return member && active(member) && field(member, 'role') === 'student' ? event.student : null;
  }
  if (!store.config.secretary) return null;
  const members = await store.list('users', 'role', 'EQUAL', str('secretary'));
  const match = members.filter(doc => active(doc) && field(doc, 'role') === 'secretary' &&
    normalEmail(field(doc, 'email')) === store.config.secretary);
  return match.length === 1 && validUid(docId(match[0])) ? docId(match[0]) : null;
}

export async function sendToDevice(device, message, keys, fetcher = fetch) {
  const endpoint = field(device, 'endpoint');
  if (!validEndpoint(endpoint)) return 'expired';
  const subscription = { endpoint, keys: { p256dh: field(device, 'p256dh'), auth: field(device, 'auth') } };
  let payload;
  try {
    payload = await buildPushPayload({
      data: { ...message, binding: field(device, 'binding') },
      options: { ttl: 1800, urgency: 'high', topic: message.tag },
    }, subscription, keys);
  } catch {
    console.warn('Library push payload could not be built.');
    return 'rejected';
  }
  // Cloudflare Pages and Workers reject redirect:"error" unless a newer
  // compatibility flag is enabled. That exception occurs BEFORE the POST.
  // Manual mode is supported on both runtimes and never follows redirects.
  // Any 3xx response is rejected below; never send credentials to Location.
  const response = await fetcher(endpoint, { ...payload, redirect: 'manual', signal: AbortSignal.timeout(8000) });
  const status = response.status;
  await response.body?.cancel().catch(() => {});
  console.info('Library push provider response:', status, message.kind);
  if (response.ok) return 'sent';
  if ([404, 410].includes(status)) return 'expired';
  if (status === 429 || status >= 500) return 'retry';
  return 'rejected';
}

// Use the exact document version attempted. A concurrent opt-out, repair or
// account change must never be overwritten by a delayed provider response.
async function recordDelivery(store, device, result, now) {
  try {
    if (result === 'expired') await store.remove(device);
    else await store.save(devices + '/' + docId(device), {
      ...device.fields, lastDeliveryResult: str(result), lastDeliveryAt: time(now),
    }, device);
  } catch {
    // A telemetry failure must not cause a duplicate notification.
    console.warn('Library push delivery status could not be saved.');
  }
}

// Explicit, rate-limited phone test; only the signed-in member's confirmed
// subscription is eligible. Never accept arbitrary outbound destinations.
export async function testDevicePush(store, caller, body, { now = Date.now(), send = sendToDevice } = {}) {
  const registered = await registeredDevice(store, caller, body, now);
  if (!registered) return { result: 'repair' };
  const { doc, path, keys } = registered;
  const retryAfterMs = testCooldownMs(doc, now);
  if (retryAfterMs > 0) return { result: 'cooldown', retryAfterMs };
  const claimed = await store.save(path, { ...doc.fields, lastTestAt: time(now) }, doc);
  if (!claimed) {
    // A double tap in another tab may win the CAS. Return the remaining
    // cooldown without claiming a second send or turning it into an error.
    const current = await registeredDevice(store, caller, body, now);
    const remaining = current && testCooldownMs(current.doc, now);
    if (remaining > 0) return { result: 'cooldown', retryAfterMs: remaining };
    throw new ApiError(409, 'Device settings changed. Try again.');
  }
  const tag = (await digest(path + '/' + now)).slice(0, 32);
  let result;
  try { result = await send(claimed, { kind: 'test', tag }, keys); }
  catch {
    result = 'unknown';
    console.warn('Library push test could not contact or confirm the provider.');
  }
  await recordDelivery(store, claimed, result, now);
  return { result, retryAfterMs: 60_000, ...(result === 'sent' ? { tag } : {}) };
}

// Delivery is independent of both the circulation transaction and the email
// queue. Each generation has one conditional claim, including cron retries.
export async function deliverPush(store, event, { now = Date.now(), send = sendToDevice } = {}) {
  if (!event) return;
  const id = await digest(event.generation);
  const path = receipts + '/' + id;
  const previous = await store.get(path);
  if (previous && !(millis(previous, 'retryAt') <= now)) return;
  const uid = await recipient(store, event);
  if (!uid) {
    console.info('Library push skipped: no active recipient.', event.kind);
    return;
  }
  const role = event.kind === 'request' ? 'secretary' : 'student';
  const finished = new Set(JSON.parse(field(previous, 'finished') || '[]'));
  const rows = await store.list(devices, 'uid', 'EQUAL', str(uid), deviceLimit + 1);
  const targets = rows.filter(d => field(d, 'uid') === uid && field(d, 'role') === role &&
    millis(d, 'enabledAt') <= event.at && millis(d, 'expiresAt') > now &&
    !finished.has(docId(d))).slice(0, deviceLimit);
  if (!targets.length) {
    console.info('Library push skipped: no eligible device.', event.kind);
    return;
  }
  const keys = await pushKeys(store);
  if (!keys) {
    console.warn('Library push skipped: signing key missing.');
    return;
  }
  const attempt = Number(field(previous, 'attempt') || 0) + 1;
  const state = { attempt: str(String(attempt)), expiresAt: time(now + 86400000) };
  const claim = await store.save(path, state, previous);
  if (!claim) return;
  let retry = false;
  const message = { kind: event.kind, tag: id.slice(0, 32) };
  await Promise.all(targets.map(async device => {
    try {
      const result = await send(device, message, keys);
      if (result === 'retry') retry = true;
      else finished.add(docId(device));
      await recordDelivery(store, device, result, now);
      if (result === 'sent') console.info('Library push accepted by provider.', event.kind);
      if (result === 'rejected') console.warn('Library push rejected by provider.', event.kind);
    } catch {
      // An interrupted POST might have reached the device. Do not resend it.
      finished.add(docId(device));
      await recordDelivery(store, device, 'unknown', now);
      console.warn('Library push delivery could not be confirmed.');
    }
  }));
  if (retry && attempt < 3) {
    await store.save(path, { ...state, finished: str(JSON.stringify([...finished])), retryAt: time(now + 60_000) }, claim);
  }
}

// Recover missed browser calls using existing server timestamps. Single-field
// queries keep this compatible with existing rules and Firestore indexes.
export async function drainPush(env, options = {}) {
  if (!env.BOOK_REQUEST_APP_ORIGIN) return;
  const now = options.now ?? Date.now();
  const store = await pushStore(pushConfig(env), options);
  if (!await pushKeys(store)) return;
  const [requests, loans] = await Promise.all([
    store.list('bookRequests', 'requestedAt', 'GREATER_THAN_OR_EQUAL', time(now - windowMs), 12),
    store.list('borrowRecords', 'borrowDate', 'GREATER_THAN_OR_EQUAL', time(now - windowMs), 12),
  ]);
  for (const [kind, rows] of [['request', requests], ['issue', loans]]) {
    for (const row of rows) {
      try { await deliverPush(store, libraryEvent(kind, row, now), options); }
      catch { console.warn('Library push recovery failed for one event.'); }
    }
  }
  for (const collection of [receipts, devices]) {
    const expired = await store.list(collection, 'expiresAt', 'LESS_THAN_OR_EQUAL', time(now), 5);
    for (const entry of expired) await store.remove(entry);
  }
}
