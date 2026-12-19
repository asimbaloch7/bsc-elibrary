import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import { EMPTY_QUERY } from '../lib/liveQueryStore.js';
import { watchMembers } from '../services/users';
import { libraryError } from '../lib/firestoreErrors.js';

export const SessionDataContext = createContext(null);

// The key must include every query parameter; the watch function should be stable.
export function useSessionQuery(key, watch, enabled = true) {
  const store = useContext(SessionDataContext);
  if (!store) throw new Error('useSessionQuery requires SessionDataProvider');
  const subscribe = useCallback(listener => enabled ? store.subscribe(key, watch, listener) : () => {}, [store, key, watch, enabled]);
  const getSnapshot = useCallback(() => enabled ? store.snapshot(key) : EMPTY_QUERY, [store, key, enabled]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_QUERY);
  const retry = useCallback(() => { if (enabled) store.retry(key); }, [store, key, enabled]);
  return { ...snapshot, retry };
}

const EMPTY_ROWS = [];
export function useMemberDirectory() {
  const { status, values, error, retry } = useSessionQuery('staff:members', watchMembers);
  return {
    rows: values?.[0] ?? EMPTY_ROWS,
    ready: status === 'ready',
    loading: status === 'loading',
    error: error ? libraryError(error) : '',
    retry,
  };
}
