import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, testConnection } from '../lib/firebase';
import { ADMIN_EMAIL, ASSETS } from '../lib/constants';
import type { UserPrivateInfo, UserProfile } from '../types/social';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  authReady: boolean;
  isAdmin: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  logOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  firebaseUser: null,
  profile: null,
  privateInfo: null,
  authReady: false,
  isAdmin: false,
  darkMode: false,
  toggleDarkMode: () => {},
  logOutUser: async () => {},
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('socialconnect_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('socialconnect_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage restrictions
    }
  }, [darkMode]);

  useEffect(() => {
    testConnection();
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setPrivateInfo(null);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        const fallbackName = (user.displayName || user.email?.split('@')[0] || 'Member').slice(0, 80);
        const fallbackUsername = fallbackName
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 24) || `user${user.uid.slice(0, 6)}`;

        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: user.uid,
            displayName: fallbackName,
            username: `${fallbackUsername}${user.uid.slice(0, 4)}`.slice(0, 40),
            bio: 'Welcome to my SocialConnect profile.',
            location: '',
            education: '',
            work: '',
            relationshipStatus: '',
            avatarUrl: user.photoURL || '',
            coverUrl: ASSETS.coverHeroSunset,
            isPrivate: false,
            isOnline: true,
            twoFactorEnabled: false,
            role: 'user',
            status: 'active',
            friendsCount: 0,
            followersCount: 0,
            followingCount: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
            uid: user.uid,
            email: user.email || '',
            phone: user.phoneNumber || '',
            privacyFeedDefault: 'public',
            storyPrivacy: 'public',
            updatedAt: serverTimestamp(),
          });
        } else {
          // Set online status softly on sign-in
          updateDoc(userRef, { isOnline: true, updatedAt: serverTimestamp() }).catch(() => {});
        }
      } catch (err) {
        console.error('Error initializing user profile:', err);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubAuth();
  }, []);

  // Subscribe to own profile & private info in real time once authenticated
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      },
    );

    const unsubPrivate = onSnapshot(
      doc(db, 'users', uid, 'private', 'info'),
      (snap) => {
        if (snap.exists()) {
          setPrivateInfo(snap.data() as UserPrivateInfo);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`);
      },
    );

    return () => {
      unsubProfile();
      unsubPrivate();
    };
  }, [authReady, firebaseUser]);

  const isAdmin = Boolean(
    firebaseUser &&
      ((firebaseUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() && firebaseUser.emailVerified) ||
        profile?.role === 'admin'),
  );

  const toggleDarkMode = () => setDarkMode((prev) => !prev);

  const logOutUser = async () => {
    if (firebaseUser) {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        isOnline: false,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    await signOut(auth);
  };

  const refreshProfile = async () => {
    if (!firebaseUser) return;
    await firebaseUser.reload();
    const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
    if (snap.exists()) setProfile(snap.data() as UserProfile);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        privateInfo,
        authReady,
        isAdmin,
        darkMode,
        toggleDarkMode,
        logOutUser,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
