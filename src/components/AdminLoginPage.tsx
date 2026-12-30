import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { sendPasswordResetEmail } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/config';
import { auth } from '../lib/firebase';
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

type PortalView = 'login' | 'reset_choose' | 'reset_code' | 'reset_google';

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
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  // Admin password reset state
  const [view, setView] = useState<PortalView>('login');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetConfirmPw, setResetConfirmPw] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);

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

  const resetMessages = () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setUnauthorizedHost(null);
  };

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
    resetMessages();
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

  const handleGoogleError = (err: unknown) => {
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
  };

  const handleGoogleClick = async () => {
    if (!onGoogleSignIn) return;
    setBusy('google');
    resetMessages();
    try {
      await onGoogleSignIn();
    } catch (err) {
      handleGoogleError(err);
    } finally {
      setBusy(null);
    }
  };

  const handleSendAdminEmailCode = async () => {
    const trimmed = adminEmail.trim().toLowerCase();
    setBusy('send_code');
    resetMessages();
    try {
      const res = await fetch('/api/auth/admin/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.needsConfig) {
          setInfoMsg(
            'Email code delivery is not configured yet. You can reset your Admin password right now using your verified Admin Google Account below.'
          );
          setView('reset_google');
          return;
        }
        setErrorMsg(data.error || 'Could not send admin reset code.');
        return;
      }
      setResetCode('');
      setView('reset_code');
      setInfoMsg(data.message || `A 6-digit reset code was sent to ${trimmed}.`);
      onNotify('ok', `6-digit admin reset code sent to ${trimmed}.`);
    } catch {
      setErrorMsg('Network error while sending reset code.');
    } finally {
      setBusy(null);
    }
  };

  const handleSendFirebaseResetLink = async () => {
    const trimmed = adminEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMsg('Enter a valid email address first.');
      return;
    }
    setBusy('fb_link');
    resetMessages();
    try {
      await sendPasswordResetEmail(auth, trimmed, {
        url: window.location.origin,
        handleCodeInApp: false,
      });
      setInfoMsg(
        `A Firebase password reset link was sent to ${trimmed}. Open only the newest email link (single-use, expires in 1 hour).`
      );
      onNotify('ok', `Firebase reset link sent to ${trimmed}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send Firebase reset link.');
    } finally {
      setBusy(null);
    }
  };

  const handleResetWithEmailCode = async () => {
    const trimmed = adminEmail.trim().toLowerCase();
    const cleanCode = resetCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit reset code.');
      return;
    }
    if (resetNewPw.length < 8) {
      setErrorMsg('New password must be at least 8 characters.');
      return;
    }
    if (resetNewPw !== resetConfirmPw) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusy('reset_code_submit');
    resetMessages();
    try {
      const res = await fetch('/api/auth/admin/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed, code: cleanCode, newPassword: resetNewPw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Could not reset admin password.');
        return;
      }
      setResetCode('');
      setResetNewPw('');
      setResetConfirmPw('');
      onAdminAuthenticated(data as EmailOtpSession);
      onNotify('ok', 'Admin password reset successfully and signed in.');
    } catch {
      setErrorMsg('Network error while resetting admin password.');
    } finally {
      setBusy(null);
    }
  };

  const handleResetWithGoogle = async () => {
    if (resetNewPw.length < 8) {
      setErrorMsg('New password must be at least 8 characters.');
      return;
    }
    if (resetNewPw !== resetConfirmPw) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusy('reset_google_submit');
    resetMessages();
    try {
      let currentUser = auth.currentUser;
      if (!currentUser || (currentUser.email || '').toLowerCase() !== adminEmail.trim().toLowerCase()) {
        if (!onGoogleSignIn) {
          setErrorMsg(`Sign in with your verified Google account (${adminEmail}) first.`);
          return;
        }
        await onGoogleSignIn();
        currentUser = auth.currentUser;
      }
      if (!currentUser) {
        setErrorMsg('Google verification was not completed.');
        return;
      }
      const idToken = await currentUser.getIdToken(true);
      const res = await fetch('/api/auth/admin/reset-with-firebase', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ newPassword: resetNewPw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Could not reset admin password.');
        return;
      }
      setResetNewPw('');
      setResetConfirmPw('');
      onAdminAuthenticated(data as EmailOtpSession);
      onNotify('ok', 'Admin password updated successfully and signed in.');
    } catch (err) {
      handleGoogleError(err);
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

  const backToLogin = () => {
    setView('login');
    resetMessages();
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-slate-900 border border-amber-500/35 rounded-2xl p-7 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
            {view === 'login' ? (
              <Lock className="w-5 h-5 text-amber-300" />
            ) : (
              <KeyRound className="w-5 h-5 text-amber-300" />
            )}
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">
              {view === 'login' ? 'Administrator Portal' : 'Reset Admin Password'}
            </h1>
            <p className="text-xs text-slate-400">
              {view === 'login'
                ? 'Separate control-plane sign-in'
                : 'Recover access safely'}
            </p>
          </div>
        </div>

        {view === 'login' && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30 text-[11px] text-amber-100/90 leading-relaxed flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              {adminStatus?.needsSetup
                ? 'First-time setup: choose your administrator password. It is hashed securely on the server and locked after setup.'
                : adminStatus?.envPasswordConfigured
                ? 'Admin password is controlled by ADMIN_PASSWORD in Settings → Secrets. You can also sign in with your verified Admin Google account.'
                : 'Sign in with your administrator email and password. Note: your Admin Portal password is separate from your Google account password.'}
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded-xl bg-red-950/70 border border-red-500/45 text-xs text-red-100 leading-relaxed space-y-2">
            <p>{errorMsg}</p>
            {view === 'login' && errorMsg.toLowerCase().includes('invalid') && (
              <div className="pt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-red-200/90">
                <span>Forgot your Admin password or using your Google password by mistake?</span>
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    setView('reset_choose');
                  }}
                  className="text-amber-300 font-bold underline hover:text-amber-200 cursor-pointer"
                >
                  Reset Admin Password
                </button>
              </div>
            )}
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

        {infoMsg && (
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/45 text-xs text-emerald-100 leading-relaxed">
            {infoMsg}
          </div>
        )}

        {view === 'login' && (
          <>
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
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="portal-admin-password" className="block text-xs font-semibold text-slate-300">
                    {adminStatus?.needsSetup ? 'Set admin password (8+ chars)' : 'Admin password'}
                  </label>
                  {!adminStatus?.needsSetup && (
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        setView('reset_choose');
                      }}
                      className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="portal-admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={adminStatus?.needsSetup ? 'new-password' : 'current-password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder={adminStatus?.needsSetup ? 'Choose your admin password' : 'Enter admin password'}
                    className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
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
          </>
        )}

        {view === 'reset_choose' && (
          <div className="space-y-3">
            {adminStatus?.envPasswordConfigured && (
              <div className="px-3.5 py-2.5 rounded-xl bg-amber-950/50 border border-amber-500/35 text-xs text-amber-100 leading-relaxed">
                Your server has <span className="font-mono font-semibold">ADMIN_PASSWORD</span> set in Settings → Secrets. Update it there to change the Admin Portal password.
              </div>
            )}

            <button
              type="button"
              disabled={busy !== null || Boolean(adminStatus?.envPasswordConfigured)}
              onClick={() => {
                resetMessages();
                setView('reset_google');
              }}
              className="w-full min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Reset Admin Password via Google ({adminEmail})</span>
            </button>

            <button
              type="button"
              disabled={busy !== null || Boolean(adminStatus?.envPasswordConfigured)}
              onClick={() => void handleSendAdminEmailCode()}
              className="w-full min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-xs font-extrabold text-slate-950 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <Mail className="w-4 h-4 shrink-0" />
              <span>{busy === 'send_code' ? 'Sending Code...' : 'Send 6-Digit Code to Admin Email'}</span>
            </button>

            <div className="flex items-center gap-3 pt-1">
              <div className="h-px flex-1 bg-slate-800" />
              <span className="text-[11px] text-slate-500 uppercase tracking-wider">Firebase Password</span>
              <div className="h-px flex-1 bg-slate-800" />
            </div>

            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleSendFirebaseResetLink()}
              className="w-full min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-slate-100 cursor-pointer disabled:opacity-50"
            >
              {busy === 'fb_link' ? 'Sending Link...' : 'Send Firebase Email Password Reset Link'}
            </button>

            <button
              type="button"
              onClick={backToLogin}
              className="w-full min-h-[38px] text-xs font-semibold text-slate-400 hover:text-white flex items-center justify-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Admin Login</span>
            </button>
          </div>
        )}

        {(view === 'reset_code' || view === 'reset_google') && (
          <form
            className="space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (view === 'reset_code') void handleResetWithEmailCode();
              else void handleResetWithGoogle();
            }}
          >
            {view === 'reset_code' && (
              <div>
                <label htmlFor="admin-reset-code" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  6-digit code sent to {adminEmail}
                </label>
                <input
                  id="admin-reset-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full min-h-[46px] px-4 py-2 rounded-xl bg-slate-950 border border-slate-700 text-center font-mono text-xl font-bold tracking-[0.4em] text-white outline-none focus:border-amber-400"
                />
              </div>
            )}

            <div>
              <label htmlFor="admin-reset-new-pw" className="block text-xs font-semibold text-slate-300 mb-1.5">
                New Admin password (8+ characters)
              </label>
              <div className="relative">
                <input
                  id="admin-reset-new-pw"
                  type={showResetPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={resetNewPw}
                  onChange={(e) => setResetNewPw(e.target.value)}
                  placeholder="Enter new admin password"
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  aria-label={showResetPw ? 'Hide password' : 'Show password'}
                  onClick={() => setShowResetPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showResetPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="admin-reset-confirm-pw" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Confirm new Admin password
              </label>
              <input
                id="admin-reset-confirm-pw"
                type={showResetPw ? 'text' : 'password'}
                autoComplete="new-password"
                value={resetConfirmPw}
                onChange={(e) => setResetConfirmPw(e.target.value)}
                placeholder="Re-enter new admin password"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-amber-400"
              />
            </div>

            <button
              type="submit"
              disabled={busy !== null}
              className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-50"
            >
              {busy === 'reset_code_submit' || busy === 'reset_google_submit'
                ? 'Updating Password...'
                : view === 'reset_google'
                ? 'Verify Google & Save New Password'
                : 'Reset Password & Sign In'}
            </button>

            <button
              type="button"
              onClick={() => {
                resetMessages();
                setView('reset_choose');
              }}
              className="w-full min-h-[38px] text-xs font-semibold text-slate-400 hover:text-white flex items-center justify-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Choose another reset method</span>
            </button>
          </form>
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
