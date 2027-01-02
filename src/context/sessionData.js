import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from 'react';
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

// Demand is separate from the stable query key, so the next page never
// starts a duplicate growing-limit listener or abandons earlier live rows.
export function usePagedSessionQuery(key, watch, count, enabled=true) {
  const result = useSessionQuery(key, watch, enabled);
  const ensure = result.values?.[3];
  useEffect(() => { ensure?.(count); }, [ensure, count]);
  return result;
}

export function useSessionReads() {
 const store=useContext(SessionDataContext);
 if(!store)throw Error('SessionDataProvider missing');
 return store.read;
}
export function useSessionCover() {
 const store=useContext(SessionDataContext);
 if(!store)throw Error('SessionDataProvider missing');
 return store.acquireCover;
}
