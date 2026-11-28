import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isFirebaseConfigured, friendlyAuthError, triggerGooglePopup } from '../lib/firebase';

export default function GoogleButton({ label = 'Continue with Google' }) {
  const { loginWithGoogleCredential } = useAuth();
  const navigate = useNavigate();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  function go() {
    setErr('');

    // CRITICAL: Call triggerGooglePopup() synchronously in the direct call stack
    // of the user's click event. Do NOT await anything, do NOT call setState
    // before this line, otherwise modern browsers (Chrome/Safari) detect that
    // window.open was not triggered by a direct user gesture and block the popup.
    let popupPromise;
    try {
      popupPromise = triggerGooglePopup();
    } catch (e) {
      setErr(friendlyAuthError(e));
      return;
    }

    // Now that the popup is opened, we can safely set busy state
    setBusy(true);

    popupPromise
      .then((cred) => loginWithGoogleCredential(cred))
      .then((u) => {
        if (u) {
          navigate(u.role === 'admin' ? '/admin' : '/dashboard');
        }
      })
      .catch((e) => {
        const code = e?.code || '';
        if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
          console.warn('[SkillSwap] Google sign-in failed:', code || '', e);
          setErr(friendlyAuthError(e));
        }
      })
      .finally(() => {
        setBusy(false);
      });
  }

  return (
    <div>
      <button
        onClick={go}
        disabled={busy}
        className="btn btn-secondary w-full"
      >
        <svg width="18" height="18" viewBox="0 0 48 48">
          <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.4 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.7-.4-3.9z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.4 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C41 35.4 44 30.2 44 24c0-1.3-.1-2.7-.4-3.9z" />
        </svg>
        {busy ? 'Connecting…' : label}
      </button>
      {err && <p className="mt-2 rounded-lg bg-negative/10 px-3 py-2 text-sm font-medium text-negative">{err}</p>}
      {!isFirebaseConfigured && (
        <p className="mt-2 text-center text-xs text-ink-3">
          Google button needs <code className="text-ink-2">VITE_FIREBASE_*</code> keys in <code className="text-ink-2">client/.env</code> — email login works meanwhile.
        </p>
      )}
    </div>
  );
}
