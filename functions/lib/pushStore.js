import { active, ApiError, field, googleAccessToken, jsonCall, validUid } from './accountDeletion.js';

export const str = stringValue => ({ stringValue });
export const time = ms => ({ timestampValue: new Date(ms).toISOString() });
export const millis = (doc, key) => Date.parse(doc?.fields?.[key]?.timestampValue);
export const docId = doc => doc.name.split('/').at(-1);
export const normalEmail = email => (email || '').trim().toLowerCase();
const unavailable = () => new ApiError(503, 'Library notifications are temporarily unavailable.');
const base64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

export async function digest(value) {
  return base64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

export function pushConfig(env) {
  let origin, account;
  try {
    origin = new URL(env.BOOK_REQUEST_APP_ORIGIN);
    account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  } catch { throw unavailable(); }
  const project = env.FIREBASE_ADMIN_PROJECT_ID;
  if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/' ||
      !project || account?.project_id !== project || !account.client_email ||
      !account.private_key || !env.FIREBASE_WEB_API_KEY) throw unavailable();
  return {
    origin: origin.origin, account, apiKey: env.FIREBASE_WEB_API_KEY,
    secretary: normalEmail(env.BOOK_REQUEST_EMAIL_TO),
    root: 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(project) + '/databases/(default)/documents',
  };
}

// Verify the caller with Firebase before we use any privileged credentials.
// Staff identity and notification destinations never come from a request body.
export async function verifyCaller(config, token, fetcher = fetch) {
  const response = await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' +
    encodeURIComponent(config.apiKey), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token }),
  });
  const identity = (await response.json().catch(() => null))?.users?.[0];
  const uid = identity?.localId;
  if (!response.ok || !validUid(uid) || identity.disabled || identity.emailVerified !== true)
    throw new ApiError(401, 'Sign in with a verified account.');
  const profile = await jsonCall(fetcher, config.root + '/users/' + uid, token);
  const role = field(profile.data, 'role');
  if (!profile.ok || !profile.data?.fields || !active(profile.data) ||
      !['student', 'secretary', 'admin'].includes(role) ||
      !identity.email || normalEmail(identity.email) !== normalEmail(field(profile.data, 'email')))
    throw new ApiError(403, 'Active membership required.');
  return { uid, role, email: normalEmail(identity.email) };
}

export async function pushStore(config, { fetcher = fetch, mintToken = googleAccessToken } = {}) {
  const token = await mintToken(config.account, fetcher);
  const call = (path, method, body) => jsonCall(fetcher, config.root + path, token, method, body);
  return {
    config,
    async get(path) {
      const r = await call('/' + path);
      if (r.status === 404) return null;
      if (!r.ok || !r.data?.fields) throw unavailable();
      return r.data;
    },
    async list(collection, key, op, value, limit = 10) {
      const r = await call(':runQuery', 'POST', { structuredQuery: {
        from: [{ collectionId: collection }],
        where: { fieldFilter: { field: { fieldPath: key }, op, value } },
        ...(op === 'GREATER_THAN_OR_EQUAL' ? { orderBy: [{ field: { fieldPath: key }, direction: 'DESCENDING' }] } : {}),
        limit,
      } });
      if (!r.ok || !Array.isArray(r.data)) throw unavailable();
      return r.data.flatMap(row => row.document ? [row.document] : []);
    },
    async save(path, fields, previous = null) {
      // A create or a compare-and-swap. Concurrent workers cannot both win a delivery.
      const condition = previous ? 'updateTime=' + encodeURIComponent(previous.updateTime) : 'exists=false';
      const r = await call('/' + path + '?currentDocument.' + condition, 'PATCH', { fields });
      if ([409, 412].includes(r.status) || ['ALREADY_EXISTS', 'ABORTED', 'FAILED_PRECONDITION'].includes(r.data?.error?.status)) return null;
      if (!r.ok || !r.data?.updateTime) throw unavailable();
      return r.data;
    },
    async remove(doc) {
      const path = doc.name.split('/documents/')[1];
      const r = await call('/' + path + '?currentDocument.updateTime=' + encodeURIComponent(doc.updateTime), 'DELETE');
      if (!r.ok && ![404, 409, 412].includes(r.status) && r.data?.error?.status !== 'FAILED_PRECONDITION') throw unavailable();
    },
  };
}

// Pages and the scheduled Worker share this project-specific signing identity.
// This collection is outside all client read/write grants, including staff.
export async function pushKeys(store, create = false) {
  const path = 'libraryPushConfig/v1';
  let record = await store.get(path);
  if (!record && create) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const publicKey = base64(await crypto.subtle.exportKey('raw', pair.publicKey));
    const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
    record = await store.save(path, { publicKey: str(publicKey), privateKey: str(d) }) || await store.get(path);
  }
  if (!record) return null;
  const publicKey = field(record, 'publicKey'), privateKey = field(record, 'privateKey');
  if (!publicKey || !privateKey) throw unavailable();
  return { publicKey, privateKey, subject: store.config.origin };
}
