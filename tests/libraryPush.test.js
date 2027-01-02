import assert from 'node:assert/strict';
import test from 'node:test';
import { createDecipheriv, hkdfSync } from 'node:crypto';
import { handlePush } from '../functions/api/notifications/push.js';
import { deliverPush, drainPush, libraryEvent, sendToDevice } from '../functions/lib/libraryPush.js';
import { manageDevice, validEndpoint } from '../functions/lib/pushDevices.js';
import { digest, pushConfig, pushKeys, pushStore, str, time } from '../functions/lib/pushStore.js';
import { field } from '../functions/lib/accountDeletion.js';
import { wakePush } from '../src/pwa/pushApi.js';

const origin = 'https://library.example.test';
const env = {
  BOOK_REQUEST_APP_ORIGIN: origin, BOOK_REQUEST_EMAIL_TO: 'Sec@Example.test',
  FIREBASE_ADMIN_PROJECT_ID: 'demo', FIREBASE_WEB_API_KEY: 'fixture',
  FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: 'demo', client_email: 'test', private_key: 'test' }),
};
const config = pushConfig(env);
const now = Date.now();
const student = { uid: 'sam', role: 'student', email: 'sam@example.test' };
const secretary = { uid: 'sec', role: 'secretary', email: config.secretary };
const request = 'bookRequests/sam_book';
const issue = 'borrowRecords/loan1';
const fcm = 'https://fcm.googleapis.com/fcm/send/';
const subject = { studentId: str('sam'), bookId: str('book'), bookTitle: str('Private title') };

// Exercise the same Firestore REST queries, create and compare-and-swap
// preconditions as Pages and cron, without credentials or real push endpoints.
async function fixture() {
  const docs = new Map();
  let version = 0;
  function put(path, fields) {
    const doc = { name: config.root + '/' + path, fields, updateTime: String(++version) };
    docs.set(path, doc);
    return doc;
  }
  function profile(uid, role, status = 'active') {
    put('users/' + uid, { role: str(role), email: str(uid + '@example.test'), status: str(status) });
  }
  profile('sam', 'student');
  profile('other', 'student');
  profile('sec', 'secretary');
  profile('staff', 'secretary');
  profile('admin', 'admin');
  profile('pending', 'student', 'pending');
  put(request, { ...subject, status: str('pending'), requestedAt: time(now) });
  put(issue, { ...subject, status: str('borrowed'), borrowDate: time(now), borrowerRole: str('student'), issuedBy: str('sec') });
  function device(uid, id = uid, start = now - 1000) {
    return put('libraryPushDevices/' + id, {
      uid: str(uid), role: docs.get('users/' + uid).fields.role, binding: str(crypto.randomUUID()),
      enabledAt: time(start), expiresAt: time(now + 86400000), endpoint: str(fcm + id),
    });
  }
  const sent = [];
  const options = {
    now, mintToken: async () => 'privileged',
    send: async (doc, message) => { sent.push([field(doc, 'uid'), message]); return 'sent'; },
    async fetcher(url, init) {
      const data = init.body && JSON.parse(init.body);
      if (url.startsWith('https://identitytoolkit.googleapis.com/')) {
        const uid = data.idToken;
        return Response.json({ users: [{ localId: uid, email: uid + '@example.test', emailVerified: uid !== 'unverified' }] });
      }
      assert.ok(url.startsWith(config.root));
      const [path, query] = url.slice(config.root.length).replace(/^\//, '').split('?');
      if (!/^(users|bookRequests|borrowRecords)\//.test(path)) assert.equal(init.headers.Authorization, 'Bearer privileged');
      if (path === ':runQuery') {
        const { from, where, limit } = data.structuredQuery;
        const { field, op, value } = where.fieldFilter;
        const rows = [...docs].filter(([key, doc]) => {
          if (!key.startsWith(from[0].collectionId + '/')) return false;
          const actual = doc.fields[field.fieldPath];
          if (op === 'EQUAL') return actual.stringValue === value.stringValue;
          if (op === 'LESS_THAN_OR_EQUAL') return actual.timestampValue <= value.timestampValue;
          return actual.timestampValue >= value.timestampValue;
        });
        return Response.json(rows.slice(0, limit).map(([, document]) => ({ document })));
      }
      const doc = docs.get(path);
      if (init.method === 'GET') return Response.json(doc || {}, { status: doc ? 200 : 404 });
      if (query !== (doc ? 'currentDocument.updateTime=' + doc.updateTime : 'currentDocument.exists=false'))
        return Response.json({}, { status: 409 });
      if (init.method === 'PATCH') return Response.json(put(path, data.fields));
      assert.equal(init.method, 'DELETE');
      docs.delete(path);
      return Response.json({});
    },
  };
  function api(uid, action, fields = {}, source = origin) {
    const request = new Request(origin + '/api/notifications/push', {
      method: 'POST', headers: { Origin: source, Authorization: 'Bearer ' + uid },
      body: JSON.stringify({ action, ...fields }),
    });
    return handlePush({ env, request }, options);
  }
  return { docs, device, profile, options, sent, api, store: await pushStore(config, options) };
}

async function subscription(withKey = false) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const bytes = await crypto.subtle.exportKey('raw', pair.publicKey);
  const sub = {
    endpoint: fcm + 'fixture',
    keys: { auth: Buffer.alloc(16, 1).toString('base64url'), p256dh: Buffer.from(bytes).toString('base64url') },
  };
  return withKey ? { sub, privateKey: pair.privateKey } : sub;
}

test('only verified active members can enroll and the designated secretary shares one public signing key', async () => {
  const { api, docs } = await fixture();
  assert.equal((await api('sam', 'key', {}, 'https://other.example')).status, 403);
  assert.equal((await api('unverified', 'key')).status, 401);
  for (const uid of ['pending', 'staff', 'admin']) assert.equal((await api(uid, 'key')).status, 403);
  assert.equal(docs.has('libraryPushConfig/v1'), false);
  const keys = await Promise.all(['sam', 'sec'].map(async uid => (await api(uid, 'key')).json()));
  assert.deepEqual(keys[0], keys[1]);
  assert.deepEqual(Object.keys(keys[0]), ['publicKey']);
  assert.equal(keys[0].publicKey.length, 87);
});

test('subscription validation, ownership, renewal, stale revocation and opt-out', async () => {
  const { store, docs } = await fixture();
  for (const url of ['http://push.apple.com/test', 'https://example.test/foo', fcm + '../else',
    'https://fcm.googleapis.com.evil.test/fcm/send/id', 'https://user@push.apple.com/test',
    'https://push.apple.com:8000/test']) assert.equal(validEndpoint(url), false);
  for (const url of [fcm + 'id', 'https://web.push.apple.com/id', 'https://updates.push.services.mozilla.com/wpush/v2/id'])
    assert.equal(validEndpoint(url), true);
  const sub = await subscription();
  const body = { action: 'subscribe', binding: crypto.randomUUID(), subscription: sub };
  const path = 'libraryPushDevices/' + await digest(sub.endpoint);
  await assert.rejects(manageDevice(store, student, { ...body, subscription: { ...sub, keys: {} } }), { status: 400 });
  await manageDevice(store, student, body, now);
  await assert.rejects(manageDevice(store, secretary, body), { status: 409 });
  await manageDevice(store, student, body, now + 2000);
  assert.deepEqual(docs.get(path).fields.enabledAt, time(now));
  const off = { ...body, action: 'unsubscribe' };
  await manageDevice(store, secretary, off);
  await manageDevice(store, student, { ...off, binding: crypto.randomUUID() });
  assert.ok(docs.has(path));
  await manageDevice(store, student, off);
  assert.ok(!docs.has(path));
});

test('the provider receives encrypted Web Push with the project key and no redirects', async () => {
  const { store } = await fixture();
  const keys = await pushKeys(store, true);
  const { sub, privateKey } = await subscription(true);
  const device = { fields: { endpoint: str(sub.endpoint), auth: str(sub.keys.auth),
    p256dh: str(sub.keys.p256dh), binding: str(crypto.randomUUID()) } };
  const message = { kind: 'issue', tag: 'A'.repeat(32) };
  for (const [status, expected] of [[201, 'sent'], [302, 'rejected'], [410, 'expired'], [429, 'retry'], [503, 'retry'], [403, 'rejected']]) {
    const result = await sendToDevice(device, message, keys, async (url, init) => {
      assert.equal(url, sub.endpoint);
      assert.equal(init.redirect, 'manual');
      assert.equal(init.headers['content-encoding'], 'aes128gcm');
      assert.equal(init.headers.topic, message.tag);
      assert.ok(init.headers.authorization.endsWith('k=' + keys.publicKey));
      assert.ok(init.body.byteLength > 100);
      const encrypted = Buffer.from(init.body);
      assert.ok(!encrypted.includes(field(device, 'binding')));
      // Independently decrypt the wire payload using the receiving device key
      // and RFC 8291's Web Push HKDF and AES-GCM steps.
      const salt = encrypted.subarray(0, 16), len = encrypted[20];
      const sender = encrypted.subarray(21, 21 + len);
      const senderKey = await crypto.subtle.importKey('raw', sender, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const shared = Buffer.from(await crypto.subtle.deriveBits({ name: 'ECDH', public: senderKey }, privateKey, 256));
      const info = Buffer.concat([Buffer.from('WebPush: info\0'), Buffer.from(sub.keys.p256dh, 'base64url'), sender]);
      const ikm = hkdfSync('sha256', shared, Buffer.from(sub.keys.auth, 'base64url'), info, 32);
      const cek = hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16);
      const nonce = hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12);
      const decipher = createDecipheriv('aes-128-gcm', Buffer.from(cek), Buffer.from(nonce));
      decipher.setAuthTag(encrypted.subarray(-16));
      const plaintext = Buffer.concat([decipher.update(encrypted.subarray(21 + len, -16)), decipher.final()]);
      let end = plaintext.length - 1;
      while (plaintext[end] === 0) end--;
      assert.equal(plaintext[end], 2);
      assert.deepEqual(JSON.parse(plaintext.subarray(0, end).toString()), { ...message, binding: field(device, 'binding') });
      return new Response(null, { status });
    });
    assert.equal(result, expected);
  }
});

test('request and loan wake-ups derive recipients from records and ignore supplied targets', async () => {
  const { api, device, sent, docs } = await fixture();
  assert.equal((await api('sec', 'key')).status, 200);
  for (const uid of ['staff', 'sec', 'sam', 'other']) device(uid);
  device('sec', 'late', now + 1);
  assert.equal((await api('other', 'request', { id: 'book', uid: 'sam' })).status, 404);
  assert.equal((await api('sam', 'issue', { id: 'loan1' })).status, 403);
  assert.equal((await api('staff', 'issue', { id: 'loan1' })).status, 404);
  assert.equal((await api('sam', 'request', { id: 'book', to: 'staff' })).status, 202);
  assert.equal((await api('sec', 'issue', { id: 'loan1', to: 'other' })).status, 202);
  assert.deepEqual(sent.map(([uid, msg]) => [uid, msg.kind]), [['sec', 'request'], ['sam', 'issue']]);
  for (const [, msg] of sent) assert.deepEqual(Object.keys(msg).sort(), ['kind', 'tag']);
  docs.get(request).fields.status = str('issued');
  docs.get(issue).fields.status = str('returned');
  assert.equal((await api('sam', 'request', { id: 'book' })).status, 404);
  assert.equal((await api('sec', 'issue', { id: 'loan1' })).status, 404);
});

test('cron recovers missed calls, skips inactive recipients and deduplicates simultaneous workers by generation', async () => {
  const { docs, device, profile, options, sent, store } = await fixture();
  await pushKeys(store, true);
  device('sec');
  device('sam');
  profile('sam', 'student', 'suspended');
  await Promise.all([drainPush(env, options), drainPush(env, options)]);
  assert.deepEqual(sent.map(([uid]) => uid), ['sec']);
  profile('sam', 'student');
  docs.get(request).fields.requestedAt = time(now + 10);
  await drainPush(env, { ...options, now: now + 100 });
  assert.deepEqual(sent.map(([uid]) => uid), ['sec', 'sec', 'sam']);
  assert.notEqual(sent[0][1].tag, sent[1][1].tag);
  assert.equal(libraryEvent('issue', docs.get(issue), now + 21 * 60000), null);
  docs.get(issue).fields.borrowerRole = str('secretary');
  assert.equal(libraryEvent('issue', docs.get(issue), now), null);
});

test('provider retries exclude successes and expired devices and stop after three attempts', async () => {
  const { docs, device, store } = await fixture();
  await pushKeys(store, true);
  for (const id of ['sent', 'retry', 'expired']) device('sam', id);
  const event = libraryEvent('issue', docs.get(issue), now);
  const calls = [];
  for (const offset of [0, 1, 61000, 122000, 183000]) {
    await deliverPush(store, event, { now: now + offset, send: async doc => {
      const id = doc.name.split('/').at(-1);
      calls.push(id);
      return id;
    } });
  }
  assert.deepEqual(calls, ['sent', 'retry', 'expired', 'retry', 'retry']);
  assert.ok(!docs.has('libraryPushDevices/expired'));
});

test('notification service errors never change the result of a saved request or issue', async () => {
  const auth = { currentUser: { uid: 'sam', getIdToken: async () => 'fixture' } };
  let calls = 0;
  const offline = async () => { calls++; throw Error('offline'); };
  await wakePush(auth, 'sam', 'request', 'book', offline);
  await wakePush(auth, 'sec', 'issue', 'loan1', offline);
  assert.equal(calls, 2);
  calls = 0;
  await wakePush(auth, 'sam', 'request', 'book', async () => {
    calls++;
    return Response.json({ error: 'not authorized' }, { status: 403 });
  });
  assert.equal(calls, 1);
});

test('phone status is checked against its server record, current VAPID key, expiry and provider rejection', async () => {
  const { api, docs, options } = await fixture();
  const { publicKey } = await (await api('sam', 'key')).json();
  const sub = await subscription();
  const registration = { binding: crypto.randomUUID(), subscription: sub, publicKey };
  const path = 'libraryPushDevices/' + await digest(sub.endpoint);
  const status = async (uid = 'sam', fields = registration) => (await api(uid, 'status', fields)).json();
  assert.deepEqual(await status(), { enabled: false });
  await api('sam', 'subscribe', registration);
  assert.deepEqual(await status(), { enabled: true, renew: false });
  for (const fields of [{ ...registration, binding: crypto.randomUUID() }, { ...registration, publicKey: 'old-key' },
    { ...registration, subscription: { ...sub, keys: { ...sub.keys, auth: 'wrong-key' } } }])
    assert.deepEqual(await status('sam', fields), { enabled: false });
  assert.deepEqual(await status('other'), { enabled: false });
  options.now = now + 8 * 86400000;
  assert.deepEqual(await status(), { enabled: true, renew: true });
  options.now = now + 91 * 86400000;
  assert.deepEqual(await status(), { enabled: false });
  options.now = now + 1000;
  // A real issue attempt rejects the device. Reopening the bell must report
  // a repair, not simply rely on the browser's permission setting.
  options.send = async () => 'rejected';
  docs.get(path).fields.enabledAt = time(now - 1000);
  await api('sec', 'issue', { id: 'loan1' });
  assert.deepEqual(await status(), { enabled: false, renew: false });
  await api('sam', 'unsubscribe', registration);
  await api('sam', 'subscribe', { ...registration, binding: crypto.randomUUID() });
  assert.deepEqual(await status(), { enabled: false });
});

test('a phone test targets only its registered device and is rate limited, including concurrent tests', async () => {
  const { api, options, docs, sent } = await fixture();
  const { publicKey } = await (await api('sam', 'key')).json();
  const sub = await subscription();
  const registration = { binding: crypto.randomUUID(), subscription: sub, publicKey };
  await api('sam', 'subscribe', registration);
  assert.equal((await api('staff', 'test', registration)).status, 403);
  assert.deepEqual(await (await api('other', 'test', registration)).json(), { result: 'repair' });
  assert.deepEqual(await (await api('sam', 'test', { ...registration, binding: crypto.randomUUID() })).json(), { result: 'repair' });
  const responses = await Promise.all([api('sam', 'test', registration), api('sam', 'test', registration)]);
  assert.ok(responses.every(response => response.ok));
  const outcomes = await Promise.all(responses.map(response => response.json()));
  assert.deepEqual(outcomes.map(item => item.result).sort(), ['cooldown', 'sent']);
  assert.match(outcomes.find(item => item.result === 'sent').tag, /^[\w-]{32}$/);
  assert.deepEqual(sent.map(([uid, message]) => [uid, message.kind]), [['sam', 'test']]);
  assert.deepEqual(await (await api('sam', 'test', registration)).json(), { result: 'cooldown', retryAfterMs: 60_000 });
  assert.equal((await (await api('sam', 'status', registration)).json()).testRetryAfterMs, 60_000);
  options.now = now + 30_000;
  assert.deepEqual(await (await api('sam', 'test', registration)).json(), { result: 'cooldown', retryAfterMs: 30_000 });
  options.now = now + 61000;
  options.send = async () => 'expired';
  assert.deepEqual(await (await api('sam', 'test', registration)).json(), { result: 'expired', retryAfterMs: 60_000 });
  assert.equal(docs.has('libraryPushDevices/' + await digest(sub.endpoint)), false);
});
