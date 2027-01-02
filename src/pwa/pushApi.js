export async function pushApi(auth, uid, body, fetcher = fetch) {
  const user = auth?.currentUser;
  if (!uid || user?.uid !== uid) throw Error('Sign in again to manage alerts.');
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== uid) throw Error('Your account changed. Try again.');
  const response = await fetcher('/api/notifications/push', {
    method: 'POST', keepalive: true, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Error(data?.error || 'Notifications are unavailable. Try again later.');
  return data;
}

// A confirmed request or loan must never fail or wait for a push service.
export async function wakePush(auth, uid, action, id, fetcher) {
  try { await pushApi(auth, uid, { action, id }, fetcher); }
  catch { /* The scheduled Worker checks recent confirmed events. */ }
}
