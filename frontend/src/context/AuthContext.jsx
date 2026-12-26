import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../firebase';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [needsStandaloneLink, setNeedsStandaloneLink] = useState(false);

  const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;
  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';

  useEffect(() => {
    // Normalize 127.0.0.1 to localhost so Firebase Auth authorized domain matches
    if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
      const next = new URL(window.location.href);
      next.hostname = 'localhost';
      window.location.replace(next.toString());
      return undefined;
    }

    let unsubProfile = null;
    let authGen = 0;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      const currentGen = ++authGen;
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      if (!fbUser) {
        setUser(null);
        setLoading(false);
        return;
      }

      const fallbackProfile = {
        uid: fbUser.uid,
        id: fbUser.uid,
        email: fbUser.email || '',
        full_name: fbUser.displayName || (fbUser.email || 'Operator').split('@')[0],
        photo_url: fbUser.photoURL || '',
      };

      try {
        // Verify Firebase ID token on the backend and sync the user profile document
        const { data } = await api.get('/auth/me');
        if (currentGen !== authGen) return;
        setUser(data?.user || fallbackProfile);
        setAuthError('');
      } catch (err) {
        if (currentGen !== authGen) return;
        if (err?.response?.status === 401) {
          setAuthError('Your sign-in session expired or could not be verified. Please sign in again.');
          setUser(null);
          signOut(auth).catch(() => {});
          setLoading(false);
          return;
        }
        // Transient network error: show signed-in identity while backend recovers
        console.warn('Profile sync warning:', err?.response?.data || err?.message);
        setUser(fallbackProfile);
      } finally {
        if (currentGen === authGen) {
          setLoading(false);
        }
      }

      if (currentGen !== authGen) return;

      // Live Firestore profile sync scoped strictly to the authenticated user's document
      unsubProfile = onSnapshot(
        doc(db, 'users', fbUser.uid),
        (snap) => {
          if (currentGen !== authGen) return;
          if (snap.exists()) {
            setUser((prev) => ({ ...(prev || fallbackProfile), ...snap.data(), uid: fbUser.uid, id: fbUser.uid }));
          }
        },
        (err) => {
          if (currentGen !== authGen) return;
          console.warn('Firestore profile listener warning:', err?.message || err);
        }
      );
    });

    const handleUnauth = () => {
      setUser(null);
      setAuthError('Your session expired. Please sign in again.');
    };
    window.addEventListener('vyroxis:unauthorized', handleUnauth);

    return () => {
      if (unsubProfile) unsubProfile();
      unsubAuth();
      window.removeEventListener('vyroxis:unauthorized', handleUnauth);
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError('');
    setNeedsStandaloneLink(false);

    if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
      const next = new URL(window.location.href);
      next.hostname = 'localhost';
      window.location.replace(next.toString());
      return null;
    }

    if (isEmbedded) {
      setNeedsStandaloneLink(true);
    }

    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      return result.user;
    } catch (err) {
      const code = err?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setNeedsStandaloneLink(true);
        setAuthError(
          code === 'auth/unauthorized-domain'
            ? 'This domain is still authorizing sign-in. Open in a standalone browser tab or reload in ~60 seconds.'
            : 'Sign-in popup could not complete here. Open this page in a full browser tab and try again.'
        );
      } else {
        setAuthError(err?.message || 'Unable to sign in with Google. Please try again.');
      }
      throw err;
    }
  }, [isEmbedded]);

  const logout = useCallback(async () => {
    try {
      if (auth.currentUser) {
        await api.post('/auth/logout').catch(() => {});
      }
      await signOut(auth);
    } finally {
      setUser(null);
      setAuthError('');
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        authError,
        needsStandaloneLink,
        isEmbedded,
        standaloneUrl,
        signInWithGoogle,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
