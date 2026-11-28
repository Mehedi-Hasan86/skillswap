// Firebase Admin SDK — verifies Google Sign-In ID tokens.
// Configure via env (see .env.example). If not configured, Google
// sign-in is disabled and /api/auth/google returns a clear 503.
let admin = null;
let initError = null;

// Env values are often wrapped in quotes or contain literal \n escapes
// (Vercel UI, docker-compose, shell exports). Normalize before handing the
// private key to firebase-admin so a valid key isn't rejected.
function normalizeKey(value) {
  if (!value) return '';
  let v = String(value).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1).trim();
  }
  return v.replace(/\\n/g, '\n');
}

function getInitError() {
  return initError;
}

function getAdmin() {
  if (admin) return admin;
  if (initError) return null;

  const projectId = String(process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = String(process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = normalizeKey(process.env.FIREBASE_PRIVATE_KEY);

  if (!projectId || !clientEmail || !privateKey) {
    initError = new Error(
      'Firebase Admin not configured (FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY)'
    );
    return null;
  }

  try {
    // Use the modular `firebase-admin/app` entry point — it works on both
    // v13 and v14. Pinning v13 avoids jwks-rsa's ESM-only `jose` dependency,
    // which breaks token verification on Vercel's Node runtime.
    const { getApps, initializeApp, cert } = require('firebase-admin/app');

    if (getApps().length === 0) {
      initializeApp({
        credential: cert({ projectId, clientEmail, privateKey }),
      });
    }

    admin = require('firebase-admin');
    return admin;
  } catch (e) {
    // Keep the reason available to /api/auth/google instead of surfacing a
    // cryptic "network"/TypeError to the client during Google sign-in.
    initError = new Error(`Firebase Admin initialization failed: ${e.message}`);
    return null;
  }
}

function isFirebaseConfigured() {
  return !!getAdmin();
}

async function verifyIdToken(idToken) {
  const sdk = getAdmin();
  if (!sdk) throw initError || new Error('Firebase Admin not configured');
  // firebase-admin v14 exposes Auth via the dedicated `firebase-admin/auth`
  // entry point (admin.auth() was removed).
  const auth = require('firebase-admin/auth').getAuth();
  return auth.verifyIdToken(idToken);
}

module.exports = { getAdmin, getInitError, isFirebaseConfigured, verifyIdToken };
