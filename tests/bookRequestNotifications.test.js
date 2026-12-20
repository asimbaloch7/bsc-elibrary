import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationConfig, authorizeNotification, deliverNotification, drainNotifications } from '../functions/lib/bookRequestNotifications.js';
import { notifyBookRequest } from '../src/lib/bookRequestNotification.js';
import worker from '../worker/index.js';

const env = {
  FIREBASE_ADMIN_PROJECT_ID: 'demo', FIREBASE_WEB_API_KEY: 'demo',
  FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: 'demo', client_email: 'demo@example.test', private_key: 'test' }),
  CLOUDFLARE_EMAIL_ACCOUNT_ID: 'a'.repeat(32), CLOUDFLARE_EMAIL_API_TOKEN: 'test-token',
  BOOK_REQUEST_EMAIL_FROM: 'notifications@notify.example.test', BOOK_REQUEST_EMAIL_TO: 'secretary@example.test',
  BOOK_REQUEST_APP_ORIGIN: 'https://library.example.test',
};
const config = notificationConfig(env);
const s = stringValue => ({ stringValue });
const stamp = ms => ({ timestampValue: new Date(ms).toISOString() });
const ok = data => Response.json(data);
const accepted = () => ok({ success: true, result: { message_id: 'message-1', queued: [config.to], delivered: [] } });
const mintToken = async () => 'service';
const fixture = ({ state = 'queued', status = 'pending', recipientRole = 'secretary', recipientStatus = 'active', provider = accepted, verified = true, actor = 'student', owner = 'student', afterSend } = {}) => {
  let version = 1;
  let record = {
    name: 'projects/demo/databases/(default)/documents/bookRequests/student_book',
    updateTime: 'v1',
    fields: {
      studentId: s(owner), studentName: s('private student name'), bookId: s('book'), bookTitle: s('Atomic Habits'),
      status: s(status), requestedAt: stamp(Date.now() - 1000), notificationState: s(state),
      notificationNextAttemptAt: stamp(Date.now() - 1000),
    },
  };
  const emails = [], queries = [];
  // Unlike Node's fetch, Workers' native fetch rejects a custom receiver.
  // Use a regular function to exercise the actual invocation semantics.
  const fetcher = async function (url, init) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
    if (url.includes('identitytoolkit')) return ok({ users: [{ localId: 'student', emailVerified: verified }] });
    if (url === config.emailUrl) {
      assert.equal(init.headers.Authorization, 'Bearer test-token');
      emails.push(JSON.parse(init.body));
      afterSend?.(record, () => { record.updateTime = 'v' + ++version; });
      return provider(init);
    }
    if (url.endsWith('/users/student')) return ok({ fields: { role: s(actor), status: s('active') } });
    if (url.endsWith(':runQuery')) {
      assert.equal(init.headers.Authorization, 'Bearer service');
      const q = JSON.parse(init.body).structuredQuery;
      queries.push(q);
      if (q.from[0].collectionId === 'users') return ok([{ document: { fields: { role: s(recipientRole), status: s(recipientStatus), email: s(config.to) } } }]);
      const filters = q.where.compositeFilter.filters.map(f => f.fieldFilter);
      assert.equal(q.limit, 5);
      const matches = record.fields.notificationState.stringValue === filters[0].value.stringValue &&
        record.fields.notificationNextAttemptAt.timestampValue <= filters[1].value.timestampValue;
      return ok(matches ? [{ document: record }] : []);
    }
    if (url.includes('/bookRequests/student_book')) {
      if (init.method === 'GET') return ok(record);
      assert.equal(init.method, 'PATCH');
      assert.equal(init.headers.Authorization, 'Bearer service');
      const params = new URL(url).searchParams;
      if (params.get('currentDocument.updateTime') !== record.updateTime) return Response.json({ error: { status: 'FAILED_PRECONDITION' } }, { status: 400 });
      const fields = JSON.parse(init.body).fields;
      assert.deepEqual(params.getAll('updateMask.fieldPaths').sort(), Object.keys(fields).sort());
      record = { ...record, updateTime: 'v' + ++version, fields: { ...record.fields, ...fields } };
      return ok(record);
    }
    assert.fail('Unexpected API');
  };
  return { get record() { return structuredClone(record); }, emails, queries, fetcher, mintToken,
    deliver: () => deliverNotification({ config, record: structuredClone(record), fetcher, mintToken }),
    drain: () => drainNotifications(env, { fetcher, mintToken }) };
};

test('notification configuration requires a secure origin and correct project', () => {
  for (const patch of [{ BOOK_REQUEST_EMAIL_TO: '' }, { BOOK_REQUEST_APP_ORIGIN: 'http://example.test' }, { FIREBASE_ADMIN_PROJECT_ID: 'wrong' }, { CLOUDFLARE_EMAIL_API_TOKEN: '' }]) {
    assert.throws(() => notificationConfig({ ...env, ...patch }), { status: 503 });
  }
});

test('configuration trims pasted values and rejects malformed authorization headers', () => {
  const pasted = notificationConfig({
    ...env, CLOUDFLARE_EMAIL_API_TOKEN: '  test-token\r\n',
    CLOUDFLARE_EMAIL_ACCOUNT_ID: ' ' + env.CLOUDFLARE_EMAIL_ACCOUNT_ID + '\n',
    BOOK_REQUEST_EMAIL_TO: ' SECRETARY@example.test ',
    BOOK_REQUEST_EMAIL_FROM: ' ' + env.BOOK_REQUEST_EMAIL_FROM + ' ',
  });
  assert.equal(pasted.emailToken, config.emailToken);
  assert.equal(pasted.emailUrl, config.emailUrl);
  assert.equal(pasted.from, config.from);
  assert.equal(pasted.to, config.to);
  for (const token of ['test\n-token', 'test\u0016token', 'Bearer test-token', '  ']) {
    assert.throws(() => notificationConfig({ ...env, CLOUDFLARE_EMAIL_API_TOKEN: token }), { status: 503 });
  }
});

test('authorized wake-up only reads the signed-in student’s own record', async () => {
  const f = fixture();
  assert.equal((await authorizeNotification({ config, token: 'student-token', bookId: 'book', fetcher: f.fetcher })).fields.bookId.stringValue, 'book');
  for (const [options, status] of [[{ verified: false }, 401], [{ actor: 'admin' }, 403], [{ owner: 'another' }, 404]]) {
    await assert.rejects(authorizeNotification({ config, token: 'student-token', bookId: 'book', fetcher: fixture(options).fetcher }), { status });
  }
  await assert.rejects(authorizeNotification({ config, token: 'student-token', bookId: '../bad', fetcher: f.fetcher }), { status: 400 });
});

test('concurrent delivery and repeated triggers send one private, actionable email', async () => {
  const f = fixture();
  await Promise.all([f.deliver(), f.deliver()]);
  await f.deliver();
  assert.equal(f.emails.length, 1);
  assert.equal(f.emails[0].to, config.to);
  assert.match(f.emails[0].text, /Atomic Habits/);
  assert.match(f.emails[0].text, /https:\/\/library\.example\.test\/admin\/requests/);
  assert.doesNotMatch(f.emails[0].text, /private student name|student-token/);
  assert.equal(f.record.fields.notificationState.stringValue, 'sent');
  assert.equal(f.record.fields.notificationMessageId.stringValue, 'message-1');
});

test('Pages native fetch is not invoked with the notification context as its receiver', async () => {
  const f = fixture();
  await f.deliver();
  assert.equal(f.emails.length, 1, 'provider request must not throw Illegal invocation');
  assert.equal(f.record.fields.notificationState.stringValue, 'sent');
});

test('a misconfigured or suspended secretary gets no email and the request remains queued', async () => {
  for (const options of [{ recipientRole: 'student' }, { recipientStatus: 'suspended' }]) {
    const f = fixture(options);
    await assert.rejects(f.deliver(), { status: 503 });
    assert.equal(f.emails.length, 0);
    assert.equal(f.record.fields.notificationState.stringValue, 'queued');
  }
});

test('cron recovers missed wakeups and skips a request already issued', async () => {
  const f = fixture();
  await f.drain();
  assert.equal(f.emails.length, 1);
  const closed = fixture({ status: 'issued' });
  await closed.drain();
  assert.equal(closed.emails.length, 0);
  assert.equal(closed.record.fields.notificationState.stringValue, 'skipped');
});

test('explicit rate limit schedules a later bounded retry', async () => {
  const f = fixture({ provider: () => Response.json({ success: false }, { status: 429 }) });
  await f.deliver();
  assert.equal(f.record.fields.notificationState.stringValue, 'queued');
  assert.equal(f.record.fields.notificationAttempts.integerValue, '1');
  assert.ok(Date.parse(f.record.fields.notificationNextAttemptAt.timestampValue) > Date.now());
  await f.drain();
  assert.equal(f.emails.length, 1);
});

test('ambiguous delivery and abandoned claims require review rather than duplicate email', async () => {
  const f = fixture({ provider: () => { throw new Error('Connection lost'); } });
  await f.deliver();
  await f.drain();
  assert.equal(f.record.fields.notificationState.stringValue, 'unknown');
  assert.equal(f.emails.length, 1);
  const abandoned = fixture({ state: 'sending' });
  await abandoned.drain();
  assert.equal(abandoned.record.fields.notificationState.stringValue, 'unknown');
  assert.equal(abandoned.emails.length, 0);
});

test('provider diagnostics distinguish rejection, transport failure and invalid responses without private data', async t => {
  const logs = [];
  t.mock.method(console, 'warn', (...args) => logs.push(args));
  const scenarios = [
    {
      provider: () => Response.json({ success: false, errors: [{ code: 10001, message: 'private student name ' + config.emailToken }] }, { status: 400 }),
      state: 'failed', reason: 'provider_rejected', httpStatus: 400, providerCode: 10001,
    },
    {
      provider: () => { throw new Error('secret ' + config.emailToken + ' ' + config.to); },
      state: 'unknown', reason: 'fetch_error',
    },
    {
      provider: () => new Response('<html>an upstream failure</html>', { status: 502 }),
      state: 'unknown', reason: 'unreadable_response', httpStatus: 502,
    },
  ];
  for (const { provider, state, reason, httpStatus, providerCode } of scenarios) {
    const f = fixture({ provider });
    await f.deliver();
    assert.equal(f.record.fields.notificationState.stringValue, state);
    const [message, details] = logs.pop();
    assert.equal(message, 'Book request email provider outcome');
    assert.equal(details.state, state);
    assert.equal(details.reason, reason);
    assert.equal(details.httpStatus, httpStatus);
    assert.equal(details.providerCode, providerCode);
    assert.ok(details.elapsedMs >= 0);
    assert.doesNotMatch(JSON.stringify(details), /private student name|test-token|secretary@example|upstream failure/);
    await f.drain();
    assert.equal(f.emails.length, 1);
  }
});

test('email timeout aborts a stalled provider and does not resend ambiguous deliveries', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const logs = [];
  t.mock.method(console, 'warn', (...args) => logs.push(args));
  let begin;
  const started = new Promise(resolve => { begin = resolve; });
  const f = fixture({
    provider: ({ signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      begin(signal);
    }),
  });
  const delivery = f.deliver();
  const signal = await started;
  t.mock.timers.tick(10000);
  assert.equal(signal.aborted, false, 'allow more than the former ten seconds');
  t.mock.timers.tick(10000);
  assert.equal(signal.aborted, true);
  await delivery;
  assert.equal(f.record.fields.notificationState.stringValue, 'unknown');
  assert.equal(logs[0][1].reason, 'timeout');
  await f.drain();
  assert.equal(f.emails.length, 1);
});

test('recipient bounce and explicit permission failure are not marked accepted', async () => {
  for (const provider of [
    () => ok({ success: true, result: { permanent_bounces: [config.to] } }),
    () => Response.json({ success: false }, { status: 403 }),
  ]) {
    const f = fixture({ provider });
    await f.deliver();
    assert.equal(f.record.fields.notificationState.stringValue, 'failed');
  }
});

test('delivery completion respects staff decision and cannot overwrite a new request generation', async () => {
  const resolved = fixture({ afterSend(record, advance) { record.fields.status = s('issued'); advance(); } });
  await resolved.deliver();
  assert.equal(resolved.record.fields.status.stringValue, 'issued');
  assert.equal(resolved.record.fields.notificationState.stringValue, 'sent');
  const renewed = fixture({ afterSend(record, advance) {
    record.fields.requestedAt = stamp(Date.now() + 1000);
    record.fields.notificationState = s('queued');
    delete record.fields.notificationAttempts;
    advance();
  } });
  await renewed.deliver();
  assert.equal(renewed.record.fields.notificationState.stringValue, 'queued');
});

test('browser wake-up uses the current token and does not fail an acknowledged request', async () => {
  const auth = { currentUser: { uid: 'student', getIdToken: async () => 'token' } };
  let calls = 0;
  await notifyBookRequest(auth, 'student', 'book', async (url, init) => {
    calls++;
    assert.equal(url, '/api/notifications/book-request');
    assert.deepEqual(JSON.parse(init.body), { bookId: 'book' });
    assert.equal(init.headers.Authorization, 'Bearer token');
    assert.equal(init.keepalive, true);
    throw new Error('offline');
  });
  await notifyBookRequest(auth, 'another', 'book', () => assert.fail('Wrong user'));
  assert.equal(calls, 1);
});

test('notification Worker route denies wrong origin, missing auth and missing server bindings', async () => {
  const origin = config.origin, url = origin + '/api/notifications/book-request';
  const call = headers => worker.fetch(new Request(url, { method: 'POST', headers, body: '{"bookId":"book"}' }), {});
  assert.equal((await call({ Origin: 'https://other.example.test' })).status, 403);
  assert.equal((await call({ Origin: origin })).status, 401);
  assert.equal((await call({ Origin: origin, Authorization: 'Bearer token' })).status, 503);
  assert.equal((await worker.fetch(new Request(url), {})).status, 405);
});
