import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
} from 'firebase/auth';

// Web config from Firebase Console → Project settings → General → Your apps.
// Fill VITE_FIREBASE_* in client/.env (see .env.example). Restart the dev
// server after editing .env — Vite only reads these values at startup.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId
);

let auth = null;
if (isFirebaseConfigured) {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Google sign-in — POPUP flow only.
//
// signInWithPopup MUST be called synchronously inside the button's onClick
// handler (no await before it) so the browser treats it as a user-gesture
// popup and does not block it. We return the Promise directly; the caller
// awaits it after the synchronous call.
//
// This is the ONLY path on purpose. Firebase's redirect flow
// (signInWithRedirect + getRedirectResult) silently fails on Vercel: it relies
// on a cross-origin iframe to authDomain (firebaseapp.com) that Chrome M115+,
// Firefox 109+ and Safari 16.1+ block via third-party storage partitioning, so
// getRedirectResult() returns null after a *successful* Google sign-in and the
// user is stranded on /login. Popup does not use that iframe.
//
// Returns Promise<{ idToken }> on success. Errors (auth/popup-blocked, closed
// by user, cancelled, network) propagate to the caller for classification.
export function signInWithGoogle() {
  if (!isFirebaseConfigured) {
    return Promise.reject(new Error(
      'Google sign-in is not configured (missing VITE_FIREBASE_* keys). Email/password still works.'
    ));
  }
  // Never fall back to signInWithRedirect — it silently fails on Vercel
  // (see note above). Any popup error propagates to the caller for
  // classification (popup-blocked, closed-by-user, cancelled, network).
  // Called SYNCHRONOUSLY (no await) to preserve user-gesture popup permission.
  const credPromise = signInWithPopup(auth, googleProvider);
  return credPromise.then(cred => cred.user.getIdToken()).then(idToken => ({ idToken }));
}

// Translate Firebase / Axios errors into messages a student can act on.
export function friendlyAuthError(e) {
  const code = e?.code || '';
  const msg = e?.message || '';

  // Firebase Auth errors always carry an `auth/*` code.
  if (code === 'auth/network-request-failed') {
    return 'Google could not be reached from this browser. Check your connection/VPN, allow popups for this site, and try again. Email/password still works.';
  }
  if (code === 'auth/unauthorized-domain') {
    return "Firebase Unauthorized Domain: add this site's domain in Firebase Console → Authentication → Settings → Authorized domains.";
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup was blocked. Please allow popups for this site and try again.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    // Handled by the caller (AuthContext) as a silent no-op; return empty so
    // nothing is rendered even if it ever surfaces here.
    return '';
  }
  if (code === 'auth/configuration-not-found' || code === 'auth/invalid-api-key' || code === 'auth/argument-error') {
    return 'Firebase is not configured correctly. Check VITE_FIREBASE_* in client/.env and restart the dev server.';
  }

  // Axios failure — Firebase succeeded but our backend could not be reached.
  if (!code && (e?.isAxiosError || /network|failed to fetch|ECONNREFUSED/i.test(msg))) {
    return 'The SkillSwap backend is unreachable. Run "npm run dev" inside /server (port 5000) and try again.';
  }

  return e?.response?.data?.error || msg || 'Google sign-in failed';
}
