// A Firestore-backed outbox. The request and its initial queue state are
// committed together. Only the server may claim or finish a notification.
import { ApiError, active, field, googleAccessToken, jsonCall, validUid } from './accountDeletion.js';

const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const iso = ms => new Date(ms).toISOString();
const s = stringValue => ({ stringValue });
const t = timestampValue => ({ timestampValue });
const n = integerValue => ({ integerValue: String(integerValue) });
const timestamp = (doc, key) => doc?.fields?.[key]?.timestampValue;
const attempts = doc => Number(doc?.fields?.notificationAttempts?.integerValue || 0);
const indexFilter = (fieldPath, op, value) => ({ fieldFilter: { field: { fieldPath }, op, value } });
const pending = doc => field(doc, 'status') === 'pending';
const due = (doc, now) => Date.parse(timestamp(doc, 'notificationNextAttemptAt')) <= now;
const queued = doc => field(doc, 'notificationState') === 'queued';
const conflict = result => [409, 412].includes(result.status) ||
  ['FAILED_PRECONDITION', 'ABORTED'].includes(result.data?.error?.status);
const normalizeEmail = value => value.trim().toLowerCase();
const providerTimeoutMs = 20000;
const headerTokenPattern = /^[\x21-\x7e]+$/;

// Only log controlled categories, numeric HTTP/provider codes and timing.
// Never log the provider body, authorization headers, addresses or titles.
function logProviderOutcome(state, reason, started, response, data) {
  const providerCode = data?.errors?.[0]?.code;
  const details = {
    state, reason, elapsedMs: Date.now() - started,
    ...(Number.isInteger(response?.status) ? { httpStatus: response.status } : {}),
    ...(Number.isSafeInteger(providerCode) ? { providerCode } : {}),
  };
  if (state === 'sent') console.info('Book request email provider outcome', details);
  else console.warn('Book request email provider outcome', details);
}

export function notificationConfig(env) {
  const unavailable = () => new ApiError(503, 'Book request email delivery is not configured.');
  let account, origin;
  try {
    account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON || '');
    origin = new URL(env.BOOK_REQUEST_APP_ORIGIN);
  } catch { throw unavailable(); }
  const project = env.FIREBASE_ADMIN_PROJECT_ID;
  const from = (env.BOOK_REQUEST_EMAIL_FROM || '').trim();
  const to = (env.BOOK_REQUEST_EMAIL_TO || '').trim();
  const accountId = (env.CLOUDFLARE_EMAIL_ACCOUNT_ID || '').trim();
  const emailToken = (env.CLOUDFLARE_EMAIL_API_TOKEN || '').trim();
  // Dashboard copy/paste can add outer whitespace. Embedded whitespace or
  // control characters would make the Authorization header invalid before fetch.
  if (!headerTokenPattern.test(emailToken)) throw unavailable();
  if (!project || account?.project_id !== project || !account.client_email ||
      !account.private_key || !env.FIREBASE_WEB_API_KEY ||
      !/^[a-f0-9]{32}$/i.test(accountId) || !emailPattern.test(from) ||
      !emailPattern.test(to) || origin.protocol !== 'https:' ||
      origin.href !== origin.origin + '/') throw unavailable();
  return {
    account, from, to: normalizeEmail(to), origin: origin.origin,
    apiKey: env.FIREBASE_WEB_API_KEY,
    emailUrl: 'https://api.cloudflare.com/client/v4/accounts/' +
      accountId + '/email/sending/send',
    emailToken,
    root: 'https://firestore.googleapis.com/v1/projects/' +
      encodeURIComponent(project) + '/databases/(default)/documents',
  };
}

async function queryDocuments(ctx, collection, filters, options = {}) {
  const result = await jsonCall(ctx.fetcher, ctx.config.root + ':runQuery', ctx.token, 'POST', {
    structuredQuery: {
      from: [{ collectionId: collection }],
      where: filters.length === 1 ? filters[0] : { compositeFilter: { op: 'AND', filters } },
      ...options,
    },
  });
  if (!result.ok || !Array.isArray(result.data)) throw new ApiError(503, 'Notification query unavailable.');
  return result.data.flatMap(row => row.document ? [row.document] : []);
}

async function serviceContext(config, fetcher, mintToken) {
  // Workers' native fetch rejects a custom object as its receiver. Wrap
  // the function so calls through ctx.fetcher keep the correct receiver.
  return { config, fetcher: (input, init) => fetcher(input, init), token: await mintToken(config.account, fetcher) };
}

// Never send to an arbitrary address submitted by a student. Verify that the
// configured recipient is still an active Education Secretary before sending.
async function recipientIsCurrent(ctx) {
  const members = await queryDocuments(ctx, 'users', [
    indexFilter('role', 'EQUAL', s('secretary')),
  ]);
  return members.some(member => field(member, 'role') === 'secretary' && active(member) &&
    normalizeEmail(field(member, 'email') || '') === ctx.config.to);
}

function requestPath(doc) {
  const uid = field(doc, 'studentId'), book = field(doc, 'bookId');
  if (!validUid(uid) || !validUid(book) || !doc.updateTime ||
      !timestamp(doc, 'requestedAt') ||
      !doc.name?.endsWith('/documents/bookRequests/' + uid + '_' + book)) {
    throw new ApiError(409, 'Invalid notification record.');
  }
  return '/bookRequests/' + uid + '_' + book;
}

async function patch(ctx, doc, fields) {
  const params = new URLSearchParams({ 'currentDocument.updateTime': doc.updateTime });
  for (const key of Object.keys(fields)) params.append('updateMask.fieldPaths', key);
  const result = await jsonCall(ctx.fetcher, ctx.config.root + requestPath(doc) + '?' + params,
    ctx.token, 'PATCH', { fields });
  if (conflict(result)) return null;
  if (!result.ok || !result.data?.updateTime) throw new ApiError(503, 'Notification update unavailable.');
  return result.data;
}

// If staff issued/declined the request during delivery, finish the same
// generation only. Never overwrite the queue for a subsequent request.
async function finish(ctx, claim, fields) {
  if (await patch(ctx, claim, fields)) return;
  const latest = await jsonCall(ctx.fetcher, ctx.config.root + requestPath(claim), ctx.token);
  if (latest.ok && timestamp(latest.data, 'requestedAt') === timestamp(claim, 'requestedAt') &&
      field(latest.data, 'notificationState') === 'sending' &&
      attempts(latest.data) === attempts(claim)) await patch(ctx, latest.data, fields);
}

async function sendEmail(ctx, doc) {
  const title = (field(doc, 'bookTitle') || 'A library book').replace(/[\r\n]+/g, ' ').slice(0, 250);
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), providerTimeoutMs);
  let response, data;
  const outcome = (state, reason, messageId = '') => {
    logProviderOutcome(state, reason, started, response, data);
    return { state, ...(messageId ? { messageId } : {}) };
  };
  try {
    response = await ctx.fetcher(ctx.config.emailUrl, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + ctx.config.emailToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: ctx.config.from,
        to: ctx.config.to,
        subject: 'New book request — BSC Peshawar',
        text: 'A student has requested "' + title + '".\n\nReview the request and issue the book if available:\n' +
          ctx.config.origin + '/admin/requests\n\nBSC Peshawar Student Library',
      }),
      signal: controller.signal,
    });
    // Keep the timeout active while reading the body too. An unreadable
    // success response might represent a real send: do not retry blindly.
    try { data = await response.json(); }
    catch {
      return outcome('unknown', controller.signal.aborted ? 'timeout' : 'unreadable_response');
    }
    if (response.ok && data?.success === true) {
      const result = data.result || {};
      const includesRecipient = list => Array.isArray(list) && list.some(address =>
        typeof address === 'string' && normalizeEmail(address) === ctx.config.to);
      if (includesRecipient(result.delivered) || includesRecipient(result.queued)) {
        return outcome('sent', 'accepted', typeof result.message_id === 'string' ? result.message_id.slice(0, 250) : '');
      }
      if (includesRecipient(result.permanent_bounces) || includesRecipient(result.suppressed_recipients)) {
        return outcome('failed', 'recipient_rejected');
      }
    }
    // Retry only an explicit rejected request. A timeout or ambiguous
    // response may already have sent the email; resending could duplicate it.
    if (!response.ok && data?.success === false && response.status === 429) return outcome('retry', 'rate_limited');
    if (!response.ok && data?.success === false && response.status >= 400 && response.status < 500) return outcome('failed', 'provider_rejected');
    return outcome('unknown', 'unexpected_response');
  } catch {
    return outcome('unknown', controller.signal.aborted ? 'timeout' : 'fetch_error');
  } finally {
    clearTimeout(timeout);
  }
}

export async function processNotification(ctx, doc, now = Date.now()) {
  if (!queued(doc) || !due(doc, now)) return;
  if (!pending(doc)) {
    await patch(ctx, doc, { notificationState: s('skipped') });
    return;
  }
  if (attempts(doc) >= 3) {
    await patch(ctx, doc, { notificationState: s('failed') });
    return;
  }
  const claim = await patch(ctx, doc, {
    notificationState: s('sending'),
    notificationAttempts: n(attempts(doc) + 1),
    notificationNextAttemptAt: t(iso(now + 120000)),
  });
  if (!claim) return; // Another invocation won, or the request changed.
  const result = await sendEmail(ctx, claim);
  const retry = result.state === 'retry' && attempts(claim) < 3;
  const state = retry ? 'queued' : result.state === 'retry' ? 'failed' : result.state;
  await finish(ctx, claim, {
    notificationState: s(state),
    ...(retry ? { notificationNextAttemptAt: t(iso(now + attempts(claim) * 300000)) } : {}),
    ...(result.messageId ? { notificationMessageId: s(result.messageId) } : {}),
  });
}

export async function authorizeNotification({ config, token, bookId, fetcher = fetch }) {
  if (!validUid(bookId)) throw new ApiError(400, 'Invalid book.');
  const lookup = await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' +
    encodeURIComponent(config.apiKey), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: token }),
  });
  const identity = (await lookup.json().catch(() => null))?.users?.[0];
  if (!lookup.ok || !validUid(identity?.localId) || identity.disabled || identity.emailVerified !== true) {
    throw new ApiError(401, 'Sign in with a verified account.');
  }
  const uid = identity.localId;
  const [profile, record] = await Promise.all([
    jsonCall(fetcher, config.root + '/users/' + uid, token),
    jsonCall(fetcher, config.root + '/bookRequests/' + uid + '_' + bookId, token),
  ]);
  if (!profile.ok || !active(profile.data) || field(profile.data, 'role') !== 'student') {
    throw new ApiError(403, 'Active student membership required.');
  }
  if (!record.ok || field(record.data, 'studentId') !== uid || field(record.data, 'bookId') !== bookId) {
    throw new ApiError(404, 'Book request not found.');
  }
  return record.data;
}

export async function deliverNotification({ config, record, fetcher = fetch, mintToken = googleAccessToken }) {
  if (!queued(record) || !pending(record) || !due(record, Date.now())) return;
  const ctx = await serviceContext(config, fetcher, mintToken);
  if (!await recipientIsCurrent(ctx)) throw new ApiError(503, 'Notification recipient is not configured for the current secretary.');
  await processNotification(ctx, record);
}

// Cron recovery catches missed browser triggers and explicit rate limits.
// Expired claims are marked unknown rather than blindly resending.
export async function drainNotifications(env, { fetcher = fetch, mintToken = googleAccessToken, now = Date.now() } = {}) {
  if (!env.CLOUDFLARE_EMAIL_API_TOKEN) return;
  const ctx = await serviceContext(notificationConfig(env), fetcher, mintToken);
  const getDue = state => queryDocuments(ctx, 'bookRequests', [
    indexFilter('notificationState', 'EQUAL', s(state)),
    indexFilter('notificationNextAttemptAt', 'LESS_THAN_OR_EQUAL', t(iso(now))),
  ], { orderBy: [{ field: { fieldPath: 'notificationNextAttemptAt' }, direction: 'ASCENDING' }], limit: 5 });
  const [expired, waiting] = await Promise.all([getDue('sending'), getDue('queued')]);
  for (const doc of expired) {
    try { await patch(ctx, doc, { notificationState: s('unknown') }); }
    catch { console.warn('Book request email claim recovery failed.'); }
  }
  if (!waiting.length) return;
  if (!await recipientIsCurrent(ctx)) throw new ApiError(503, 'Notification recipient is not configured for the current secretary.');
  for (const doc of waiting) {
    try { await processNotification(ctx, doc, now); }
    catch { console.warn('Book request email delivery could not be confirmed.'); }
  }
}
