import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { mapDoc } from './users';

export function subscribeToBooks(onChange, onError) {
  const booksQuery = query(collection(db, 'books'), orderBy('title'));
  return onSnapshot(
    booksQuery,
    (snapshot) => onChange(snapshot.docs.map(mapDoc)),
    onError,
  );
}

export async function getBook(bookId) {
  const snapshot = await getDoc(doc(db, 'books', bookId));
  if (!snapshot.exists()) return null;
  return mapDoc(snapshot);
}

export function subscribeToBook(bookId, onChange, onError) {
  return onSnapshot(
    doc(db, 'books', bookId),
    (snapshot) => onChange(snapshot.exists() ? mapDoc(snapshot) : null),
    onError,
  );
}

export async function createBook(payload) {
  const totalCopies = Number(payload.totalCopies);
  const docRef = await addDoc(collection(db, 'books'), {
    title: payload.title.trim(),
    author: payload.author.trim(),
    isbn: payload.isbn.trim(),
    category: payload.category,
    description: payload.description.trim(),
    coverImageUrl: payload.coverImageUrl || '',
    coverImagePublicId: payload.coverImagePublicId || '',
    totalCopies,
    availableCopies: totalCopies,
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateBook(bookId, payload, existingBook) {
  const nextTotal = Number(payload.totalCopies);
  const borrowedCount = Math.max(
    0,
    Number(existingBook.totalCopies || 0) - Number(existingBook.availableCopies || 0),
  );

  if (nextTotal < borrowedCount) {
    throw new Error(
      `This title currently has ${borrowedCount} copy${borrowedCount === 1 ? '' : 'ies'} on loan. Total copies cannot go below that.`,
    );
  }

  await updateDoc(doc(db, 'books', bookId), {
    title: payload.title.trim(),
    author: payload.author.trim(),
    isbn: payload.isbn.trim(),
    category: payload.category,
    description: payload.description.trim(),
    coverImageUrl: payload.coverImageUrl || existingBook.coverImageUrl || '',
    coverImagePublicId: payload.coverImagePublicId || existingBook.coverImagePublicId || '',
    totalCopies: nextTotal,
    availableCopies: nextTotal - borrowedCount,
  });
}

export async function deleteBook(bookId) {
  await deleteDoc(doc(db, 'books', bookId));
}

export function matchesBookSearch(book, term) {
  if (!term) return true;
  const haystack = `${book.title} ${book.author} ${book.isbn} ${book.category}`.toLowerCase();
  return haystack.includes(term.trim().toLowerCase());
}
