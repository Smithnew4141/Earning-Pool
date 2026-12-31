import { useEffect, useState } from 'react';
import {
  confirmPasswordReset,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { AlertCircle, CheckCircle2, Crown, KeyRound, Mail, RefreshCw } from 'lucide-react';
import { auth } from '../lib/firebase';
import { requestPasswordResetCode } from '../lib/platformApi';

interface ResetPasswordActionPageProps {
  oobCode: string;
  onDone: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

type ResetViewState = 'checking' | 'form' | 'expired' | 'success';

const verifiedOobEmailCache = new Map<string, string>();
const inFlightOobChecks = new Map<string, Promise<string>>();

function mapResetError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/expired-action-code') {
    return 'This password reset link has expired. Request a new link below and open only the newest email.';
  }
  if (code === 'auth/invalid-action-code') {
    return 'This password reset link has already been used or replaced by a newer link. Request a fresh link below.';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been disabled. Contact support for help.';
  }
  if (code === 'auth/user-not-found') {
    return 'No account was found for this reset link.';
  }
  if (code === 'auth/weak-password') {
    return 'Choose a stronger password (at least 8 characters).';
  }
  if (code === 'auth/invalid-email') {
    return 'Enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many requests. Please wait a few minutes and try again.';
  }
  return err instanceof Error ? err.message : 'Unable to complete password reset.';
}

export function ResetPasswordActionPage({
  oobCode,
  onDone,
  onNotify,
}: ResetPasswordActionPageProps) {
  const [state, setState] = useState<ResetViewState>('checking');
  const [accountEmail, setAccountEmail] = useState('');
  const [resendEmail, setResendEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const cachedEmail = verifiedOobEmailCache.get(oobCode);
    if (cachedEmail) {
      setAccountEmail(cachedEmail);
      setResendEmail(cachedEmail);
      setState('form');
      return;
    }
    setState('checking');
    setErrorMsg(null);
    let pending = inFlightOobChecks.get(oobCode);
    if (!pending) {
      pending = verifyPasswordResetCode(auth, oobCode).then((email) => {
        verifiedOobEmailCache.set(oobCode, email);
        return email;
      });
      inFlightOobChecks.set(oobCode, pending);
      pending.finally(() => {
        inFlightOobChecks.delete(oobCode);
      });
    }
    pending
      .then((email) => {
        if (!active) return;
        setAccountEmail(email);
        setResendEmail(email);
        setState('form');
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(mapResetError(err));
        setState('expired');
      });
    return () => {
      active = false;
    };
  }, [oobCode]);

  const handleSavePassword = async () => {
    if (newPassword.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setState('success');
      onNotify('ok', 'Password updated successfully.');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      setErrorMsg(mapResetError(err));
      if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
        setState('expired');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRequestFreshLink = async () => {
    const trimmed = resendEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const serverRes = await requestPasswordResetCode(trimmed);
      if (serverRes.ok) {
        setInfoMsg(`A fresh 6-digit Earning Pool reset code was sent to ${trimmed}. Return to Sign In to enter the code.`);
        onNotify('ok', `Reset code sent to ${trimmed}.`);
        return;
      }
      await sendPasswordResetEmail(auth, trimmed, {
        url: window.location.origin,
        handleCodeInApp: false,
      });
      setInfoMsg(
        `A fresh password reset link was sent to ${trimmed}. Open only the newest email (older links expire automatically).`
      );
      onNotify('ok', `Fresh reset link sent to ${trimmed}.`);
    } catch (err) {
      setErrorMsg(mapResetError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#060509] text-slate-100 flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-2xl bg-[#0D0B12] border border-[#C5912C]/45 shadow-2xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5 text-[#EAB308]" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-[#FDE08D]">Earning Pool</h1>
            <p className="text-xs text-slate-400">Password Reset</p>
          </div>
        </div>

        {state === 'checking' && (
          <div className="py-8 flex flex-col items-center gap-3 text-sm text-slate-300">
            <RefreshCw className="w-6 h-6 text-[#EAB308] animate-spin" />
            <span>Verifying your password reset link...</span>
          </div>
        )}

        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded-xl bg-red-950/70 border border-red-500/45 text-xs text-red-100 flex items-start gap-2 leading-relaxed">
            <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/45 text-xs text-emerald-100 flex items-start gap-2 leading-relaxed">
            <Mail className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        {state === 'form' && (
          <form
            className="space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSavePassword();
            }}
          >
            <div className="px-3.5 py-2.5 rounded-xl bg-[#07060A] border border-slate-800 text-xs text-slate-300">
              Setting a new password for <span className="font-semibold text-[#FDE08D]">{accountEmail}</span>
            </div>
            <div>
              <label htmlFor="reset-new-pw" className="block text-xs font-semibold text-slate-300 mb-1.5">
                New password (at least 8 characters)
              </label>
              <input
                id="reset-new-pw"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-sm text-white outline-none focus:border-[#EAB308]"
              />
            </div>
            <div>
              <label htmlFor="reset-confirm-pw" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Confirm new password
              </label>
              <input
                id="reset-confirm-pw"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-sm text-white outline-none focus:border-[#EAB308]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              <span>{busy ? 'Updating Password...' : 'Save New Password'}</span>
            </button>
          </form>
        )}

        {state === 'expired' && (
          <form
            className="space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              void handleRequestFreshLink();
            }}
          >
            <p className="text-xs text-slate-400 leading-relaxed">
              Some email apps (Gmail/Outlook/Messenger) pre-scan links and expire single-use Firebase links before you open them. Request a fresh 6-digit code or new link below, and open only the most recent email.
            </p>
            <div>
              <label htmlFor="reset-resend-email" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Your account email
              </label>
              <input
                id="reset-resend-email"
                type="email"
                autoComplete="email"
                value={resendEmail}
                onChange={(e) => setResendEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-sm text-white outline-none focus:border-[#EAB308]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-xl bg-[#EAB308] hover:bg-[#FACC15] text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Sending...' : 'Send New Reset Link'}
            </button>
          </form>
        )}

        {state === 'success' && (
          <div className="space-y-4 text-center py-2">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-white">Password updated successfully</p>
              <p className="text-xs text-slate-400">
                You can now sign in to Earning Pool with your new password.
              </p>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onDone}
          className="w-full min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          Back to Sign In
        </button>
      </div>
    </div>
  );
}
