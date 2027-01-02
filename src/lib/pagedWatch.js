import { createCursorPages } from './cursorPages.js';
import { isMissingIndex } from './firestoreErrors.js';

// Adapt cursor chains to the existing session listener store. Only a missing
// index uses the legacy bounded fallback. Permission errors fail closed.
export function watchPaged(watchPage, fallback, size, next, fail, {include=()=>true}={}) {
  let stopped = false, legacy = false, stopFallback = null, wanted = size, generation = 0;
  const pages = createCursorPages(watchPage, { pageSize: size,include });
  function refreshFallback() {
    const version=++generation;
    stopFallback?.();
    stopFallback = fallback(wanted, (rows, more, usedFallback) => {
      if (!stopped&&version===generation) next(rows, more, usedFallback, ensure, false);
    }, error=>{if(!stopped&&version===generation)fail(error);});
  }
  function ensure(count) {
    if (stopped || count <= wanted) return;
    wanted = count;
    if (legacy) refreshFallback();
    else pages.ensure(count);
  }
  const off = pages.observe(() => {
    if (stopped || legacy) return;
    const state = pages.getSnapshot();
    if (state.error) {
      if (fallback && isMissingIndex(state.error)) {
        legacy = true;
        pages.dispose();
        refreshFallback();
      } else fail(state.error);
    } else if (!state.loading) next(state.rows, !state.complete, false, ensure, state.loadingMore);
  });
  pages.start();
  return () => { stopped = true; off(); pages.dispose(); stopFallback?.(); };
}
