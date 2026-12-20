// Best-effort wake-up only: Firestore is the durable queue, and a scheduled
// Worker recovers notifications if the browser closes or connectivity drops.
export async function notifyBookRequest(auth, uid, bookId, fetcher = fetch) {
  try {
    const user = auth.currentUser;
    if (user?.uid !== uid) return;
    const token = await user.getIdToken();
    if (auth.currentUser?.uid !== uid) return;
    await fetcher('/api/notifications/book-request', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId }),
      keepalive: true,
      cache: 'no-store',
    });
  } catch {
    // Do not fail or delay an already-saved request because email is offline.
  }
}
