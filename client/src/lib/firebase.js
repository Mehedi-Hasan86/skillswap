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

// Google sign-in — POPUP flow.
//
// To prevent the browser's popup blocker from triggering, signInWithPopup
// MUST be invoked synchronously inside the click handler (before any awaits
// or React state setters that queue microtasks).
//
// We expose both the raw auth/provider so components can trigger the popup
// immediately, and a helper function.
export { auth, googleProvider };

export function triggerGooglePopup() {
  if (!isFirebaseConfigured) {
    return Promise.reject(new Error(
      'Google sign-in is not configured (missing VITE_FIREBASE_* keys). Email/password still works.'
    ));
  }
  return signInWithPopup(auth, googleProvider);
}

export function signInWithGoogle() {
  return triggerGooglePopup()
    .then((cred) => cred.user.getIdToken())
    .then((idToken) => ({ idToken }));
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
