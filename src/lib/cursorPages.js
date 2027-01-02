// A live cursor chain. Each page watches a disjoint ordered range except for
// its one look-ahead row. If a boundary changes, rebuild only its suffix.
// The caller supplies a stable key for all ordering fields and document ID.
export const EMPTY_PAGE_STATE = Object.freeze({
  rows: [], byId: new Map(), loading: true, loadingMore: false, complete: false, error: null,
});

export function createCursorPages(watch, { pageSize = 24, include = () => true } = {}) {
  let pages = [], snapshot = EMPTY_PAGE_STATE, target = pageSize, started = false;
  const listeners = new Set();
  function publish(value) {
    snapshot = value;
    for (const listener of listeners) listener();
  }
  function truncate(index) {
    for (const page of pages.splice(index)) page.stop?.();
  }
  function fail(error) {
    truncate(0);
    publish({ ...EMPTY_PAGE_STATE, loading: false, error });
  }
  function render() {
    const byId = new Map();
    let last = null;
    for (const page of pages) {
      if (!page.result) break;
      last = page.result;
      for (const row of last.rows) byId.set(row.id, row);
    }
    const rows = [...byId.values()];
    const complete = Boolean(last && !last.more);
    const waiting = pages.some(page => !page.result);
    const need = !complete && rows.filter(include).length < target;
    publish({ rows, byId, complete, loading: !last, loadingMore: Boolean(last && (waiting || need)), error: null });
    if (need && !waiting && last?.cursor) start(last.cursor);
  }
  function start(cursor = null) {
    const page = { stop: null, result: null };
    pages.push(page);
    const index = pages.length - 1;
    const current = () => started && pages[index] === page;
    try {
      const stop = watch(cursor, pageSize, result => {
        if (!current()) return;
        const previous = page.result;
        if (previous && (previous.key !== result.key || !result.more)) truncate(index + 1);
        page.result = result;
        render();
      }, error => { if (current()) fail(error); });
      if (current()) page.stop = stop;
      else stop?.();
    } catch (error) { if (current()) fail(error); }
  }
  function ensure(count) {
    target = Math.max(target, count);
    if (started && !snapshot.error && pages[0]?.result) render();
  }
  return {
    getSnapshot: () => snapshot,
    observe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    start() { if (!started) { started = true; start(); } },
    ensure,
    more() { if (!snapshot.loading && !snapshot.loadingMore && !snapshot.complete && !snapshot.error) ensure(target + pageSize); },
    retry() { truncate(0); publish(EMPTY_PAGE_STATE); started = true; start(); },
    dispose() { started = false; truncate(0); target = pageSize; publish(EMPTY_PAGE_STATE); },
  };
}

// Firestore timestamps and IDs preserve full precision. A millisecond-only
// key would miss a boundary change between timestamps in the same millisecond.
export function cursorKey(doc, fields) {
  return doc ? JSON.stringify([doc.id, ...fields.map(field => {
    const value = doc.get(field);
    return value && typeof value.seconds === 'number' ? [value.seconds, value.nanoseconds] : value;
  })]) : '';
}
