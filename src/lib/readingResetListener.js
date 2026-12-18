// Firebase can deliver metadata-only snapshots when reconnecting. Ignore
// cached/uncommitted values and identical confirmed cutoffs so the UI does not
// restart its aggregate count just because the network metadata changed.
export function readingResetListener(next) {
  let initialized = false;
  let previous;
  return snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const value = snapshot.data()?.readingResetAt ?? null;
    const unchanged = previous === value ||
      (previous != null && value != null && previous.isEqual?.(value));
    if (initialized && unchanged) return;
    initialized = true;
    previous = value;
    next(value);
  };
}
