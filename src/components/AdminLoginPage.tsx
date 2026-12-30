import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/config';
import type { EmailOtpSession } from './AuthModal';

const FIREBASE_AUTH_SETTINGS_URL = `https://console.firebase.google.com/project/${encodeURIComponent(
  firebaseConfig.projectId
)}/authentication/settings`;

interface AdminStatusResponse {
  adminEmail: string;
  envPasswordConfigured: boolean;
  passwordClaimed: boolean;
  needsSetup: boolean;
}

interface AdminLoginPageProps {
  onAdminAuthenticated: (session: EmailOtpSession) => void;
  onGoogleSignIn?: () => Promise<void>;
  onOpenFirebaseSignIn?: () => void;
  onExitAdmin: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

export function AdminLoginPage({
  onAdminAuthenticated,
  onGoogleSignIn,
  onOpenFirebaseSignIn,
  onExitAdmin,
  onNotify,
}: AdminLoginPageProps) {
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [adminEmail, setAdminEmail] = useState(BOOTSTRAP_ADMIN_EMAIL);
  const [adminPassword, setAdminPassword] = useState('');
  const [busy, setBusy] = useState<'submit' | 'google' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/admin/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AdminStatusResponse | null) => {
        if (!cancelled && data) {
          setAdminStatus(data);
          if (data.adminEmail) setAdminEmail(data.adminEmail);
        }
      })
      .catch(() => {
        // leave default status null
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async () => {
    const trimmed = adminEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMsg('Enter a valid administrator email.');
      return;
    }
    const isSetup = Boolean(adminStatus?.needsSetup);
    if (isSetup && adminPassword.length < 8) {
      setErrorMsg('Choose an admin password with at least 8 characters.');
      return;
    }
    if (!isSetup && !adminPassword) {
      setErrorMsg('Enter your admin password.');
      return;
    }

    setBusy('submit');
    setErrorMsg(null);
    try {
      const endpoint = isSetup ? '/api/auth/admin/setup' : '/api/auth/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed, password: adminPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.user) {
        if (data.needsSetup) {
          setAdminStatus((prev) =>
            prev
              ? { ...prev, needsSetup: true, envPasswordConfigured: false, passwordClaimed: false }
              : { adminEmail: trimmed, envPasswordConfigured: false, passwordClaimed: false, needsSetup: true }
          );
        }
        setErrorMsg(data.error || 'Admin sign-in failed.');
        return;
      }
      const session = data as EmailOtpSession;
      setAdminPassword('');
      onAdminAuthenticated(session);
      onNotify(
        'ok',
        isSetup
          ? `Admin password saved for ${session.user.email} and signed in.`
          : `Signed in as Admin (${session.user.email}).`
      );
    } catch {
      setErrorMsg('Network error while contacting admin login.');
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleClick = async () => {
    if (!onGoogleSignIn) return;
    setBusy('google');
    setErrorMsg(null);
    setUnauthorizedHost(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        const host = window.location.hostname;
        setUnauthorizedHost(host);
        setErrorMsg(
          `Add "${host}" to Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg('Google Sign-In is not enabled in Firebase Console → Authentication → Sign-in method.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg('Browser blocked the sign-in popup. Allow popups for this site and try again.');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg('Google sign-in popup was closed before completing. Please try again.');
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg('Network error while connecting to Google. Check your connection and try again.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleCopyUnauthorizedHost = () => {
    const host = unauthorizedHost || window.location.hostname;
    navigator.clipboard?.writeText(host).catch(() => {});
    setCopiedHost(true);
    onNotify('ok', `Copied domain: ${host}`);
    setTimeout(() => setCopiedHost(false), 1800);
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-slate-900 border border-amber-500/35 rounded-2xl p-7 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">Administrator Portal</h1>
            <p className="text-xs text-slate-400">Separate control-plane sign-in</p>
          </div>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30 text-[11px] text-amber-100/90 leading-relaxed flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            {adminStatus?.needsSetup
              ? 'First-time setup: choose your administrator password. It is hashed securely on the server and locked after setup.'
              : 'Sign in with your administrator email and password. Connect Google or verified Firebase Auth to edit live database records.'}
          </span>
        </div>

        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded-xl bg-red-950/70 border border-red-500/45 text-xs text-red-100 leading-relaxed space-y-2">
            <p>{errorMsg}</p>
            {unauthorizedHost && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleCopyUnauthorizedHost}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-bold cursor-pointer hover:bg-amber-300"
                >
                  {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedHost ? 'Copied Domain' : 'Copy Domain'}</span>
                </button>
                <a
                  href={FIREBASE_AUTH_SETTINGS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-600 text-slate-100 text-[11px] font-semibold hover:bg-slate-700"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open Firebase Auth Settings</span>
                </a>
              </div>
            )}
          </div>
        )}

        <form
          className="space-y-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          <div>
            <label htmlFor="portal-admin-email" className="block text-xs font-semibold text-slate-300 mb-1.5">
              Admin email
            </label>
            <input
              id="portal-admin-email"
              type="email"
              autoComplete="email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label htmlFor="portal-admin-password" className="block text-xs font-semibold text-slate-300 mb-1.5">
              {adminStatus?.needsSetup ? 'Set admin password (8+ chars)' : 'Admin password'}
            </label>
            <input
              id="portal-admin-password"
              type="password"
              autoComplete={adminStatus?.needsSetup ? 'new-password' : 'current-password'}
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder={adminStatus?.needsSetup ? 'Choose your admin password' : 'Enter admin password'}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-amber-400"
            />
          </div>

          <button
            type="submit"
            disabled={busy !== null}
            className="w-full min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-50"
          >
            {busy === 'submit'
              ? adminStatus?.needsSetup
                ? 'Saving Admin Password...'
                : 'Signing In...'
              : adminStatus?.needsSetup
                ? 'Set Admin Password & Sign In'
                : 'Sign In to Admin Console'}
          </button>
        </form>

        {(onGoogleSignIn || onOpenFirebaseSignIn) && (
          <>
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-800" />
              <span className="text-[11px] text-slate-500 uppercase tracking-wider">Firebase Admin Link</span>
              <div className="h-px flex-1 bg-slate-800" />
            </div>

            <div className="space-y-2">
              {onGoogleSignIn && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleGoogleClick()}
                  className="w-full min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-white cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>{busy === 'google' ? 'Connecting Google...' : 'Sign In with Admin Google Account'}</span>
                </button>
              )}
              {onOpenFirebaseSignIn && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={onOpenFirebaseSignIn}
                  className="w-full min-h-[40px] rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Use Firebase Email &amp; Password
                </button>
              )}
            </div>
          </>
        )}

        <button
          type="button"
          onClick={onExitAdmin}
          className="w-full min-h-[40px] rounded-xl bg-transparent hover:bg-slate-800/70 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
        >
          Return to User App
        </button>
      </div>
    </div>
  );
}
