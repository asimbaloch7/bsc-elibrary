import { createCursorPages } from './cursorPages.js';

export const CATALOG_PAGE_SIZE = 24;
export const CATALOG_PREVIEW_LIMIT = CATALOG_PAGE_SIZE + 1;
const initial = { books: [], byId: new Map(), loading: true, loadingMore: false, complete: false, error: null };

// Full metadata search is explicit because Firestore has no arbitrary substring query.
// Keep it briefly for revisits, then release it and return to bounded pages.
export function createCatalogStore(watchFull, watchPage, { idleMs = 15000 } = {}) {
  const cursor = createCursorPages(watchPage, { pageSize: CATALOG_PAGE_SIZE, include: b => !b.archived });
  let snapshot = initial, mode = null, stop = null, generation = 0, timer;
  const listeners = new Set(), preview = new Set(), full = new Set();
  const publish = state => { snapshot = state; for (const listener of listeners) listener(); };
  cursor.observe(() => {
    if (mode !== 'preview') return;
    const { rows, ...state } = cursor.getSnapshot();
    publish({ ...state, books: rows });
  });
  function halt() {
    generation++;
    mode = null;
    stop?.(); stop = null;
    cursor.dispose();
  }
  function start(next) {
    if (mode === next || (mode === 'full' && next === 'preview')) return;
    halt();
    mode = next;
    if (next === 'preview') { publish(initial); cursor.start(); return; }
    const version = generation;
    publish({ ...snapshot, complete: false, error: null, loading: !snapshot.books.length, loadingMore: true });
    const unsubscribe = watchFull((books, { complete = true } = {}) => {
      if (version === generation) publish({ books, byId: new Map(books.map(b => [b.id, b])), complete, loading: false, loadingMore: !complete, error: null });
    }, error => { if (version === generation) publish({ ...initial, loading: false, error }); });
    if (version === generation) stop = unsubscribe;
    else unsubscribe?.();
  }
  function schedule() {
    clearTimeout(timer);
    if (full.size || (preview.size && mode === 'preview')) return;
    // Reuse completed searches briefly. If a search was abandoned partway
    // through its cursor scan, stop it now rather than reading every title.
    if (mode === 'full' && !snapshot.complete) {
      halt(); publish(initial);
      if (preview.size) start('preview');
      return;
    }
    timer = setTimeout(() => {
      if (full.size) return;
      halt();
      publish(initial);
      if (preview.size) start('preview');
    }, idleMs);
  }
  function observe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  function subscribe(listener, set, next) {
    const off = observe(listener);
    set.add(listener);
    clearTimeout(timer);
    start(next);
    schedule();
    return () => { off(); set.delete(listener); schedule(); };
  }
  return {
    getSnapshot: () => snapshot, observe,
    subscribe: listener => subscribe(listener, full, 'full'),
    subscribePreview: listener => subscribe(listener, preview, 'preview'),
    ensure(count) { if (mode === 'preview') cursor.ensure(count); },
    retry() {
      const previous = full.size ? 'full' : 'preview';
      halt(); publish(initial);
      if (full.size || preview.size) start(previous);
    },
    dispose() { clearTimeout(timer); halt(); publish(initial); },
  };
}
