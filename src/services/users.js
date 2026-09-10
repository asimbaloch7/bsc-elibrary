import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';

export function mapDoc(snapshot) {
  return { id: snapshot.id, ...snapshot.data() };
}

export async function getUserProfile(uid) {
  const snapshot = await getDoc(doc(db, 'users', uid));
  if (!snapshot.exists()) return null;
  return mapDoc(snapshot);
}

export async function createStudentProfile({ uid, name, email }) {
  await setDoc(doc(db, 'users', uid), {
    name: name.trim(),
    email: email.trim().toLowerCase(),
    role: 'student',
  });
}

export async function getStudents() {
  const snapshot = await getDocs(
    query(collection(db, 'users'), where('role', '==', 'student')),
  );
  return snapshot.docs
    .map(mapDoc)
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}
