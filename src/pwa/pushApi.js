export async function pushApi(auth, uid, body, fetcher = fetch) {
  const user = auth?.currentUser;
  if (!uid || user?.uid !== uid) throw Error('Sign in again to manage alerts.');
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== uid) throw Error('Your account changed. Try again.');
  const response = await fetcher('/api/notifications/push', {
    method: 'POST', keepalive: true, cache: 'no-store',
    ...(typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(20_000) } : {}),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Object.assign(
    Error(data?.error || 'Notifications are unavailable. Try again later.'), { status: response.status },
  );
  return data;
}

// A confirmed request or loan must never fail or wait for a push service.
export async function wakePush(auth, uid, action, id, fetcher) {
  for (let attempt = 0; attempt < 2 && auth?.currentUser?.uid === uid; attempt++) {
    try { await pushApi(auth, uid, { action, id }, fetcher); return; }
    catch (error) {
      // The event is idempotent on the server. Retry a failed wake-up once,
      // never a rejected or unauthorized request. Cron is the final fallback.
      if (error.status && error.status < 500 && error.status !== 429) return;
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 750));
    }
  }
}
