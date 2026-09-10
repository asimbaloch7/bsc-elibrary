import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  Timestamp,
  where,
} from 'firebase/firestore';
import { LOAN_PERIOD_DAYS } from '../lib/config';
import { addDays, getEffectiveStatus } from '../lib/dates';
import { db } from '../lib/firebase';
import { mapDoc } from './users';

export async function getLoanPeriodDays() {
  try {
    const snapshot = await getDoc(doc(db, 'settings', 'library'));
    const days = Number(snapshot.data()?.loanPeriodDays);
    if (Number.isFinite(days) && days > 0) return days;
  } catch {
    // Fall back to the local default when the settings doc is missing.
  }
  return LOAN_PERIOD_DAYS;
}

export function subscribeToBorrows(onChange, onError) {
  return onSnapshot(
    collection(db, 'borrowRecords'),
    (snapshot) => onChange(snapshot.docs.map(mapDoc)),
    onError,
  );
}

export function subscribeToBookBorrows(bookId, onChange, onError) {
  const borrowsQuery = query(
    collection(db, 'borrowRecords'),
    where('bookId', '==', bookId),
    where('status', '==', 'borrowed'),
  );
  return onSnapshot(
    borrowsQuery,
    (snapshot) => onChange(snapshot.docs.map(mapDoc)),
    onError,
  );
}

export function subscribeToStudentBorrows(studentId, onChange, onError) {
  const borrowsQuery = query(
    collection(db, 'borrowRecords'),
    where('studentId', '==', studentId),
  );
  return onSnapshot(
    borrowsQuery,
    (snapshot) => onChange(snapshot.docs.map(mapDoc)),
    onError,
  );
}

export async function issueBook({ book, student, loanPeriodDays = LOAN_PERIOD_DAYS }) {
  const bookRef = doc(db, 'books', book.id);
  const borrowRef = doc(collection(db, 'borrowRecords'));

  const activeForStudent = await getDocs(
    query(
      collection(db, 'borrowRecords'),
      where('bookId', '==', book.id),
      where('studentId', '==', student.id),
      where('status', '==', 'borrowed'),
    ),
  );
  if (!activeForStudent.empty) {
    throw new Error(`${student.name} already has an active copy of this book.`);
  }

  await runTransaction(db, async (transaction) => {
    const bookSnap = await transaction.get(bookRef);
    if (!bookSnap.exists()) throw new Error('That book is no longer in the catalog.');

    const data = bookSnap.data();
    if (Number(data.availableCopies) < 1) {
      throw new Error('No copies are available to issue.');
    }

    const now = Timestamp.now();
    const dueDate = Timestamp.fromDate(addDays(now.toDate(), loanPeriodDays));

    transaction.update(bookRef, {
      availableCopies: Number(data.availableCopies) - 1,
    });
    transaction.set(borrowRef, {
      bookId: book.id,
      bookTitle: data.title,
      studentId: student.id,
      studentName: student.name,
      borrowDate: now,
      dueDate,
      returnDate: null,
      status: 'borrowed',
    });
  });
}

export async function returnBook(recordId) {
  const recordRef = doc(db, 'borrowRecords', recordId);

  await runTransaction(db, async (transaction) => {
    const recordSnap = await transaction.get(recordRef);
    if (!recordSnap.exists()) throw new Error('Borrow record not found.');

    const record = recordSnap.data();
    if (record.status === 'returned') {
      throw new Error('This copy has already been returned.');
    }

    const bookRef = doc(db, 'books', record.bookId);
    const bookSnap = await transaction.get(bookRef);

    transaction.update(recordRef, {
      returnDate: Timestamp.now(),
      status: 'returned',
    });

    if (bookSnap.exists()) {
      transaction.update(bookRef, {
        availableCopies: Number(bookSnap.data().availableCopies || 0) + 1,
      });
    }
  });
}

export function sortBorrows(records) {
  return [...records].sort((a, b) => {
    const aTime = a.borrowDate?.toMillis?.() || 0;
    const bTime = b.borrowDate?.toMillis?.() || 0;
    return bTime - aTime;
  });
}

export function withEffectiveStatus(records) {
  return sortBorrows(records).map((record) => ({
    ...record,
    effectiveStatus: getEffectiveStatus(record),
  }));
}

export async function bookHasActiveBorrows(bookId) {
  const snapshot = await getDocs(
    query(
      collection(db, 'borrowRecords'),
      where('bookId', '==', bookId),
      where('status', '==', 'borrowed'),
    ),
  );
  return !snapshot.empty;
}
