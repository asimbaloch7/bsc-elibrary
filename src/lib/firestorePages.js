import { limit, onSnapshot, query, startAfter } from 'firebase/firestore';
import { cursorKey } from './cursorPages.js';

// Firestore appends __name__ in the last order direction. Passing the entire
// DocumentSnapshot includes that tie-breaker and avoids skipping equal values.
export function watchCursorPage(source, fields, cursor, size, next, fail) {
  const page = query(source, ...(cursor ? [startAfter(cursor)] : []), limit(size + 1));
  const cache = new Map();
  return onSnapshot(page, { includeMetadataChanges: true }, snapshot => {
    // Reuse unchanged row objects so memoized cards need not render again.
    for (const change of snapshot.docChanges()) {
      if (change.type === 'removed') cache.delete(change.doc.id);
      else cache.set(change.doc.id, { ...change.doc.data(), id: change.doc.id });
    }
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const docs = snapshot.docs.slice(0, size);
    const last = docs.at(-1);
    next({ rows: docs.map(doc => cache.get(doc.id)), cursor: last, key: cursorKey(last, fields), more: snapshot.size > size });
  }, fail);
}
