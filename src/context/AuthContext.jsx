import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { isFirebaseConfigured } from '../lib/config';
import { auth } from '../lib/firebase';
import { createStudentProfile, getUserProfile } from '../services/users';

const AuthContext = createContext(null);

async function loadProfileWithRetry(uid, attempts = 6) {
  for (let index = 0; index < attempts; index += 1) {
    const profile = await getUserProfile(uid);
    if (profile) return profile;
    await new Promise((resolve) => {
      window.setTimeout(resolve, 250);
    });
  }
  return null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(auth));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!auth) {
      return undefined;
    }

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setError('');
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
        setLoading(false);
        return;
      }

      try {
        const nextProfile = await loadProfileWithRetry(nextUser.uid);
        setProfile(nextProfile);
      } catch (err) {
        setError(err.message || 'Could not load your library profile.');
        setProfile(null);
      } finally {
        setLoading(false);
      }
    });

    return unsubscribe;
  }, []);

  const value = useMemo(
    () => ({
      user,
      profile,
      loading,
      error,
      configured: isFirebaseConfigured(),
      isAdmin: profile?.role === 'admin',
      isStudent: profile?.role === 'student',
      async login(email, password) {
        const credential = await signInWithEmailAndPassword(auth, email, password);
        const nextProfile = await getUserProfile(credential.user.uid);
        if (!nextProfile) {
          await signOut(auth);
          throw new Error(
            'Your account exists, but no library profile was found. Ask an admin to add a users document for this account.',
          );
        }
        setProfile(nextProfile);
        return nextProfile;
      },
      async register({ name, email, password }) {
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        await createStudentProfile({
          uid: credential.user.uid,
          name,
          email,
        });
        const nextProfile = await getUserProfile(credential.user.uid);
        setProfile(nextProfile);
        return nextProfile;
      },
      async logout() {
        await signOut(auth);
        setProfile(null);
      },
    }),
    [user, profile, loading, error],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
