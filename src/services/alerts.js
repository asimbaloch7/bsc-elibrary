import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';

// The in-app list is backed by library records, independent of device consent.
// Only present committed snapshots from this member's authorized query.
export function watchAlerts(uid, role, next, fail) {
  const secretary = role === 'secretary';
  const date = secretary ? 'requestedAt' : 'borrowDate';
  const records = secretary ? collection(db, 'bookRequests') :
    query(collection(db, 'borrowRecords'), where('studentId', '==', uid));
  return onSnapshot(query(records, orderBy(date, 'desc'), limit(5)), { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    next(snapshot.docs.map(doc => {
      const record = doc.data();
      return {
        id: doc.id, title: record.bookTitle, at: record[date]?.toMillis() || 0,
        status: record.status, dueDate: record.dueDate,
        ...(secretary ? { studentName: record.studentName } : {}),
      };
    }));
  }, fail);
}
