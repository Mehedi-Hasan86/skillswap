import { createContext, useContext, useEffect, useState } from 'react';
import api from '../lib/api';
import {
  signInWithGoogle,
  resumeGoogleSignIn,
  friendlyAuthError,
  onFirebaseAuthChanged,
  isReturningFromGoogleRedirect,
  clearGoogleRedirectFlag,
} from '../lib/firebase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  async function fetchMe() {
    const token = localStorage.getItem('skillswap_token');
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
    } catch {
      localStorage.removeItem('skillswap_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  async function exchangeFirebaseToken(idToken) {
    const { data } = await api.post('/auth/google', { idToken });
    localStorage.setItem('skillswap_token', data.token);
    setUser(data.user);
    return data.user;
  }

  function finishGoogleSignIn(u) {
    clearGoogleRedirectFlag();
    sessionStorage.removeItem('skillswap_auth_error');
    // AuthProvider sits outside BrowserRouter, so use a full navigation.
    window.location.replace(u.role === 'admin' ? '/admin' : '/dashboard');
  }

  useEffect(() => {
    let cancelled = false;
    let done = false;
    let unsubscribe = () => {};
    const returningFromRedirect = isReturningFromGoogleRedirect();

    async function complete(u) {
      if (done || cancelled) return;
      done = true;
      unsubscribe();
      try {
        const idToken = await u.getIdToken ? await u.getIdToken() : u;
        const appUser = await exchangeFirebaseToken(idToken);
        if (!cancelled) finishGoogleSignIn(appUser);
      } catch (e) {
        clearGoogleRedirectFlag();
        sessionStorage.setItem('skillswap_auth_error', friendlyAuthError(e));
      }
    }

    // Subscribe to onAuthStateChanged FIRST. Firebase's docs state that after
    // signInWithRedirect the auth-state observer waits until getRedirectResult
    // resolves before triggering — so subscribing AFTER awaiting
    // getRedirectResult() means we miss the restored-user event entirely and
    // the app sits on /login. Subscribing up front catches the user whenever
    // Firebase restores it (getRedirectResult returns null, but the signed-in
    // user IS in persistence). Only arm this on a redirect return so normal
    // page loads (already signed in via localStorage token) are unaffected.
    if (returningFromRedirect && !cancelled) {
      unsubscribe = onFirebaseAuthChanged(async (fbUser) => {
        if (!fbUser || cancelled) return;
        await complete(fbUser);
      });
    }

    (async () => {
      // Primary path: getRedirectResult() hands back the credential directly.
      try {
        const idToken = await resumeGoogleSignIn();
        if (idToken && !done && !cancelled) {
          await complete(idToken);
          return;
        }
      } catch (e) {
        // Show the failure on the login page once we get back (no router here).
        sessionStorage.setItem('skillswap_auth_error', friendlyAuthError(e));
      }

      await fetchMe();
    })();

    return () => {
      cancelled = true;
      done = true;
      unsubscribe();
    };
  }, []);

  async function login(email, password) {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('skillswap_token', data.token);
    setUser(data.user);
    return data.user;
  }

  async function register(payload) {
    const { data } = await api.post('/auth/register', payload);
    localStorage.setItem('skillswap_token', data.token);
    setUser(data.user);
    return data.user;
  }

  // Google Sign-In: Firebase popup → ID token → our backend verifies it
  // with Firebase Admin and returns the SkillSwap JWT. When the popup is
  // blocked/closed (common on strict privacy settings), signInWithGoogle
  // falls back to a full-page redirect and returns { redirecting: true };
  // the browser leaves the page and the result is restored on return by
  // the resume logic in the effect above.
  async function loginWithGoogle() {
    const { idToken, redirecting } = await signInWithGoogle();
    if (redirecting) return null; // page is navigating away; handled on return
    const { data } = await api.post('/auth/google', { idToken });
    localStorage.setItem('skillswap_token', data.token);
    setUser(data.user);
    return data.user;
  }

  function logout() {
    localStorage.removeItem('skillswap_token');
    setUser(null);
  }

  async function refresh() {
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
    } catch {
      /* ignore */
    }
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, loginWithGoogle, logout, refresh, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
