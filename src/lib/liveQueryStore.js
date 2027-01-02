import {createReadRegistry} from './readRegistry.js';
// A private, session-local store. Only subscribed queries start network work.
// Keep a small number of live listeners briefly during route transitions.
export const EMPTY_QUERY = Object.freeze({ status: 'loading', values: null, error: null });

export function createLiveQueryStore({ idleMs = 15000, maxIdle = 6 } = {}) {
  const entries = new Map(), reads = createReadRegistry();

  function stop(entry) {
    entry.generation++;
    entry.unsubscribe?.();
    entry.unsubscribe = null;
  }

  function remove(key, entry) {
    clearTimeout(entry.timer);
    stop(entry);
    entries.delete(key);
  }

  function publish(entry, snapshot) {
    entry.snapshot = snapshot;
    for (const listener of entry.listeners) listener();
  }

  function start(entry) {
    const generation = ++entry.generation;
    const current = () => entry.generation === generation;
    const next = (...values) => {
      if (current()) publish(entry, { status: 'ready', values, error: null });
    };
    const fail = error => {
      if (current()) publish(entry, { status: 'error', values: null, error });
    };
    try {
      const unsubscribe = entry.watch(next, fail);
      if (current()) entry.unsubscribe = unsubscribe;
      else unsubscribe?.();
    } catch (error) {
      fail(error);
    }
  }

  return {
    read: reads.read,
    snapshot(key) {
      return entries.get(key)?.snapshot ?? EMPTY_QUERY;
    },
    subscribe(key, watch, listener) {
      let entry = entries.get(key);
      if (!entry) {
        entry = { watch, listeners: new Set(), snapshot: EMPTY_QUERY, generation: 0 };
        entries.set(key, entry);
        entry.listeners.add(listener);
        start(entry);
      } else {
        clearTimeout(entry.timer);
        const wasIdle = !entry.listeners.size;
        entry.listeners.add(listener);
        if (wasIdle && entry.snapshot.status === 'error') {
          stop(entry);
          publish(entry, EMPTY_QUERY);
          start(entry);
        }
      }
      return () => {
        entry.listeners.delete(listener);
        if (entries.get(key) !== entry || entry.listeners.size) return;
        // Failed queries should reconnect on the next visit.
        if (entry.snapshot.status === 'error') {
          remove(key, entry);
          return;
        }
        entry.timer = setTimeout(() => {
          if (entries.get(key) === entry && !entry.listeners.size) remove(key, entry);
        }, idleMs);
        const idle = [...entries].filter(([, item]) => !item.listeners.size);
        for (const [oldKey, oldEntry] of idle.slice(0, Math.max(0, idle.length - maxIdle))) {
          remove(oldKey, oldEntry);
        }
      };
    },
    retry(key) {
      const entry = entries.get(key);
      if (!entry || !entry.listeners.size) return;
      stop(entry);
      publish(entry, EMPTY_QUERY);
      start(entry);
    },
    clear() {
      reads.clear();
      for (const [key, entry] of entries) remove(key, entry);
    },
  };
}
