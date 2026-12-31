import { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  type ConfirmationResult,
} from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth } from '../lib/firebase';
import { copyTextToClipboard } from '../lib/clipboard';
import {
  cancelGoogleInAppOverlay,
  isGoogleOneTapEnabled,
  promptGoogleInAppOverlay,
  renderGoogleInAppButton,
} from '../lib/googleIdentity';
import {
  captureReferralCodeFromUrl,
  clearPendingReferralCode,
  completePasswordReset,
  loginPlatformAccount,
  registerPlatformAccount,
  requestPasswordResetCode,
  verifyPasswordResetCode,
} from '../lib/platformApi';
import vipLoungeBg from '../assets/images/vip/lounge_bg.jpg';

const FIREBASE_AUTH_SETTINGS_URL = `https://console.firebase.google.com/project/${encodeURIComponent(
  firebaseConfig.projectId
)}/authentication/settings`;

export interface EmailOtpSession {
  token: string;
  expiresAtMs: number;
  user: {
    uid: string;
    email: string;
    displayName: string;
    role?: 'USER' | 'ADMIN';
    provider: 'email';
  };
}

export type AuthModalTab = 'password' | 'phone';
type PopupView = 'entry' | 'email_verify' | 'phone_verify' | 'success';

interface AuthModalProps {
  open: boolean;
  variant?: 'modal' | 'dashboard';
  align?: 'center' | 'top';
  soundMuted?: boolean;
  onToggleSound?: () => void;
  defaultTab?: AuthModalTab;
  defaultMode?: 'signin' | 'signup';
  onModeChange?: (mode: 'signin' | 'signup') => void;
  onClose: () => void;
  onGoogleSignIn: (googleIdToken?: string) => Promise<void>;
  onEmailAuthenticated: (session: EmailOtpSession) => void;
  onPasswordAuthenticated?: (email: string) => void;
  onPhoneAuthenticated: () => void;
  onVerifiedComplete?: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.length >= 10) return `+${cleaned}`;
  return cleaned;
}

function mapFirebaseEmailPasswordError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email & Password sign-in is not enabled yet. Enable Email/Password in Firebase Console → Authentication → Sign-in method.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password. Double-check your details or switch to Create Account.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Switch to Sign In instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Choose a stronger password (at least 6 characters).';
  }
  if (code === 'auth/invalid-email') {
    return 'Enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  return err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
}

function mapFirebasePhoneError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Phone sign-in is not enabled yet. Enable Phone in Firebase Console → Authentication → Sign-in method.';
  }
  if (code === 'auth/billing-not-enabled') {
    return 'SMS verification requires enabling billing or test phone numbers in Firebase Console.';
  }
  if (code === 'auth/invalid-phone-number') {
    return 'Enter a valid phone number with country code (for example, +15550109999).';
  }
  if (code === 'auth/invalid-verification-code') {
    return 'Incorrect 6-digit code. Please check the SMS and try again.';
  }
  if (code === 'auth/code-expired') {
    return 'Verification code expired. Please request a new SMS code.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (code === 'auth/captcha-check-failed' || code === 'auth/app-not-authorized' || code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain verification failed. Add "${host}" to Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  return err instanceof Error ? err.message : 'Phone verification failed.';
}

function mapFirebaseGoogleError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const rawMsg = err instanceof Error ? err.message : '';
  if (code === 'auth/unauthorized-domain' || /origin_mismatch/i.test(rawMsg)) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Google Sign-In is blocked on "${host}" because it is not listed under Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Google Sign-In is not enabled yet. Enable Google in Firebase Console → Authentication → Sign-in method.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Your browser blocked the Google sign-in popup. Allow popups for this site and tap Continue with Google again.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing. Please try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Google. Check your connection and try again.';
  }
  return rawMsg || 'Google sign-in failed.';
}

export function AuthModal({
  open,
  variant = 'modal',
  align = 'center',
  soundMuted = false,
  onToggleSound,
  defaultTab = 'password',
  defaultMode = 'signup',
  onModeChange,
  onClose,
  onGoogleSignIn,
  onEmailAuthenticated,
  onPasswordAuthenticated,
  onPhoneAuthenticated,
  onVerifiedComplete,
  onNotify,
}: AuthModalProps) {
  const [tab, setTab] = useState<AuthModalTab>(defaultTab);
  const [view, setView] = useState<PopupView>('entry');
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [otpNeedsConfig, setOtpNeedsConfig] = useState(false);
  const [pwNeedsEnable, setPwNeedsEnable] = useState(false);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  // Email & Password state
  const [pwEmail, setPwEmail] = useState('');
  const [pwPhone, setPwPhone] = useState('');
  const [pwParentCode, setPwParentCode] = useState(() => captureReferralCodeFromUrl());
  const [pwValue, setPwValue] = useState('');
  const [pwMode, setPwMode] = useState<'signin' | 'signup'>(defaultMode);

  // Forgot Password 6-digit email code state
  const [resetStep, setResetStep] = useState<'none' | 'code' | 'new_pw' | 'done'>('none');
  const [resetCode, setResetCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetConfirmPw, setResetConfirmPw] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);
  const [resetSuccessMsg, setResetSuccessMsg] = useState('');
  const [resetResendCooldown, setResetResendCooldown] = useState(0);

  // Email 6-digit verification state (2nd popup step)
  const [verifyEmailAddr, setVerifyEmailAddr] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [linkSentFallback, setLinkSentFallback] = useState(false);

  // Phone SMS verification state (2nd popup step)
  const [phone, setPhone] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [successDetail, setSuccessDetail] = useState('');

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);
  const googleBtnContainerRef = useRef<HTMLDivElement | null>(null);
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [googleBtnReady, setGoogleBtnReady] = useState(false);

  useEffect(() => {
    if (resetResendCooldown <= 0) return;
    const t = window.setTimeout(() => setResetResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resetResendCooldown]);

  const clearRecaptcha = () => {
    try {
      recaptchaRef.current?.clear();
    } catch {
      // ignore cleanup errors
    }
    recaptchaRef.current = null;
    if (recaptchaContainerRef.current) {
      recaptchaContainerRef.current.innerHTML = '';
    }
  };

  useEffect(() => {
    if (open) {
      setTab(defaultTab);
      setPwMode(defaultMode);
      setView('entry');
      setErrorMsg(null);
      setInfoMsg(null);
      setOtpNeedsConfig(false);
      setPwNeedsEnable(false);
      setUnauthorizedHost(null);
      setResetStep('none');
      setEmailCode('');
      setPhoneCode('');
      setLinkSentFallback(false);
      setSuccessDetail('');
      const pendingRef = captureReferralCodeFromUrl();
      if (pendingRef) setPwParentCode(pendingRef);
    } else if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
      successTimerRef.current = null;
    }
  }, [open, defaultTab, defaultMode]);

  useEffect(() => {
    if (!open) {
      clearRecaptcha();
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (variant === 'modal' && e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearRecaptcha();
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
        successTimerRef.current = null;
      }
    };
  }, [open, onClose, variant]);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const id = setTimeout(() => setEmailCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [emailCooldown]);

  if (!open) return null;

  const completeAndShowSuccess = (detail: string) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSuccessDetail(detail);
    setView('success');
    if (successTimerRef.current) clearTimeout(successTimerRef.current);
    successTimerRef.current = setTimeout(() => {
      onVerifiedComplete?.();
      onClose();
    }, 1700);
  };

  const switchTab = (next: AuthModalTab) => {
    setTab(next);
    setErrorMsg(null);
    setInfoMsg(null);
    setOtpNeedsConfig(false);
    setPwNeedsEnable(false);
    setUnauthorizedHost(null);
    setResetStep('none');
    if (next !== 'phone') clearRecaptcha();
  };

  const handleCopyUnauthorizedHost = async () => {
    const host = unauthorizedHost || (typeof window !== 'undefined' ? window.location.hostname : '');
    if (!host) return;
    const ok = await copyTextToClipboard(host);
    if (ok) {
      setCopiedHost(true);
      onNotify('ok', `Copied domain: ${host}`);
      setTimeout(() => setCopiedHost(false), 1800);
    } else {
      onNotify('err', `Copy blocked. Please copy manually: ${host}`);
    }
  };

  const requestEmailCode = async (targetEmail: string): Promise<boolean> => {
    try {
      const res = await fetch('/api/auth/email/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.needsConfig) {
          setOtpNeedsConfig(true);
        }
        setErrorMsg(data.error || 'Could not send 6-digit verification code.');
        return false;
      }
      setOtpNeedsConfig(false);
      setEmailCooldown(Number(data.cooldownSec || 30));
      setInfoMsg(`A 6-digit verification code was sent to ${targetEmail}.`);
      onNotify('ok', `6-digit code sent to ${targetEmail}.`);
      return true;
    } catch {
      setErrorMsg('Network error while sending verification code.');
      return false;
    }
  };

  const handlePasswordSubmit = async () => {
    const trimmed = pwEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (pwMode === 'signup') {
      const cleanedPhone = normalizePhone(pwPhone);
      if (cleanedPhone.replace(/\D/g, '').length < 7) {
        setErrorMsg('Enter a valid phone number (minimum 7 digits).');
        return;
      }
      if (pwValue.length < 8) {
        setErrorMsg('Password must be at least 8 characters or digits.');
        return;
      }
    } else if (pwValue.length < 6) {
      setErrorMsg('Enter your password (at least 6 characters).');
      return;
    }
    setBusy('pw_submit');
    setErrorMsg(null);
    setInfoMsg(null);
    setPwNeedsEnable(false);
    setOtpNeedsConfig(false);
    setUnauthorizedHost(null);

    try {
      if (pwMode === 'signin') {
        try {
          const cred = await signInWithEmailAndPassword(auth, trimmed, pwValue);
          onPasswordAuthenticated?.(trimmed);
          setPwValue('');
          if (cred.user.emailVerified) {
            completeAndShowSuccess(`Welcome back! Signed in as ${trimmed}.`);
            return;
          }
          setVerifyEmailAddr(trimmed);
          setEmailCode('');
          setLinkSentFallback(true);
          try {
            await sendEmailVerification(cred.user);
          } catch {
            // ignore rate limit
          }
          setView('email_verify');
          await requestEmailCode(trimmed);
          return;
        } catch (fbErr) {
          const fbCode = (fbErr as { code?: string })?.code || '';
          if (
            fbCode === 'auth/operation-not-allowed' ||
            fbCode === 'auth/unauthorized-domain' ||
            fbCode === 'auth/invalid-credential' ||
            fbCode === 'auth/wrong-password' ||
            fbCode === 'auth/user-not-found'
          ) {
            try {
              const serverRes = await loginPlatformAccount({ email: trimmed, password: pwValue });
              if (serverRes.ok && serverRes.token && serverRes.user) {
                setPwValue('');
                onEmailAuthenticated({
                  token: serverRes.token,
                  expiresAtMs: serverRes.expiresAtMs,
                  user: serverRes.user,
                });
                onNotify('ok', `Signed in as ${serverRes.user.email}.`);
                completeAndShowSuccess(`Welcome back! Signed in as ${serverRes.user.email}.`);
                return;
              }
            } catch {
              // Fall through to report the original Firebase/auth error
            }
          }
          throw fbErr;
        }
      } else {
        // Persist Email + Phone + Password (scrypt hashed) + referral chain on backend
        let backendSession: EmailOtpSession | null = null;
        try {
          const reg = await registerPlatformAccount({
            email: trimmed,
            phone: normalizePhone(pwPhone),
            password: pwValue,
            parentCode: pwParentCode.trim().toUpperCase() || undefined,
          });
          if (reg.ok && reg.token && reg.user) {
            clearPendingReferralCode();
            backendSession = {
              token: reg.token,
              expiresAtMs: reg.expiresAtMs || Date.now() + 24 * 60 * 60 * 1000,
              user: reg.user,
            };
          }
        } catch (regErr) {
          const msg = regErr instanceof Error ? regErr.message : '';
          if (msg.toLowerCase().includes('already exists')) {
            setErrorMsg('An account with this email already exists. Switch to Sign In instead.');
            return;
          }
        }

        try {
          const cred = await createUserWithEmailAndPassword(auth, trimmed, pwValue);
          onPasswordAuthenticated?.(trimmed);
          setPwValue('');
          setVerifyEmailAddr(trimmed);
          setEmailCode('');
          setLinkSentFallback(true);
          try {
            await sendEmailVerification(cred.user);
          } catch {
            // continue into verification popup step
          }
          setView('email_verify');
          await requestEmailCode(trimmed);
          return;
        } catch (fbErr) {
          const fbCode = (fbErr as { code?: string })?.code || '';
          if (
            backendSession &&
            (fbCode === 'auth/operation-not-allowed' || fbCode === 'auth/unauthorized-domain')
          ) {
            setPwValue('');
            onEmailAuthenticated(backendSession);
            onNotify('ok', `Account created for ${backendSession.user.email}.`);
            completeAndShowSuccess(`Account created! Welcome to Earning Pool, ${backendSession.user.email}.`);
            return;
          }
          throw fbErr;
        }
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setPwNeedsEnable(true);
      }
      if (code === 'auth/unauthorized-domain') {
        setUnauthorizedHost(typeof window !== 'undefined' ? window.location.hostname : null);
      }
      setErrorMsg(mapFirebaseEmailPasswordError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleForgotPassword = async () => {
    const trimmed = pwEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMsg('Enter your email address first to reset your password.');
      return;
    }
    setBusy('pw_reset');
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await requestPasswordResetCode(trimmed);
      if (res.ok) {
        setResetStep('code');
        setResetCode('');
        setResetNewPw('');
        setResetConfirmPw('');
        setResetSuccessMsg('');
        setResetResendCooldown(30);
        setInfoMsg(`A 6-digit reset code from Earning Pool was sent to ${trimmed}. Enter it below to set your new password.`);
        onNotify('ok', `6-digit reset code sent to ${trimmed}.`);
        return;
      }
      if (res.needsConfig) {
        await sendPasswordResetEmail(auth, trimmed, {
          url: window.location.origin,
          handleCodeInApp: false,
        });
        setInfoMsg(
          `A single-use password reset link was sent to ${trimmed}. Open only the newest email (older links expire automatically) and check Spam/Junk if needed.`
        );
        onNotify('ok', `Password reset link sent to ${trimmed}.`);
        return;
      }
      setErrorMsg(res.message || 'Could not send password reset email.');
    } catch (err) {
      setErrorMsg(mapFirebaseEmailPasswordError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyResetCode = async () => {
    const trimmed = pwEmail.trim().toLowerCase();
    const clean = resetCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setErrorMsg('Enter the 6-digit code sent to your email.');
      return;
    }
    setBusy('pw_reset_verify');
    setErrorMsg(null);
    try {
      const res = await verifyPasswordResetCode(trimmed, clean);
      setResetToken(res.resetToken);
      setResetNewPw('');
      setResetConfirmPw('');
      setShowResetPw(false);
      setResetStep('new_pw');
      setInfoMsg('Code verified! Set your new password below (at least 8 characters or digits).');
      onNotify('ok', 'Code verified! You can now set your new password.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid 6-digit code.');
    } finally {
      setBusy(null);
    }
  };

  const handleCompleteReset = async () => {
    const trimmed = pwEmail.trim().toLowerCase();
    if (resetNewPw.length < 8) {
      setErrorMsg('New password must be at least 8 characters or digits.');
      return;
    }
    if (resetNewPw !== resetConfirmPw) {
      setErrorMsg('Passwords do not match. Please re-enter the same new password.');
      return;
    }
    setBusy('pw_reset_save');
    setErrorMsg(null);
    try {
      const res = await completePasswordReset(trimmed, resetToken, resetNewPw);
      const msg = res.message || 'Password updated successfully! You can now sign in with your new password.';
      setResetCode('');
      setResetToken('');
      setResetNewPw('');
      setResetConfirmPw('');
      setShowResetPw(false);
      setResetSuccessMsg(msg);
      setInfoMsg(null);
      setResetStep('done');
      onNotify('ok', 'Password updated successfully!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyEmailCode = async () => {
    const cleanCode = emailCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit verification code.');
      return;
    }
    setBusy('email_verify');
    setErrorMsg(null);
    try {
      const res = await fetch('/api/auth/email/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: verifyEmailAddr, code: cleanCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Invalid or expired verification code.');
        return;
      }
      onEmailAuthenticated(data as EmailOtpSession);
      onNotify('ok', `Email verified for ${data.user.email}.`);
      completeAndShowSuccess(`${data.user.email} is verified. Taking you to your Profile...`);
    } catch {
      setErrorMsg('Network error while verifying code. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const handleCheckEmailLinkVerified = async () => {
    const current = auth.currentUser;
    if (!current) {
      setErrorMsg('Please sign in again to check your email verification status.');
      return;
    }
    setBusy('link_check');
    setErrorMsg(null);
    try {
      await current.reload();
      if (auth.currentUser?.emailVerified) {
        await auth.currentUser.getIdToken(true);
        onPasswordAuthenticated?.(verifyEmailAddr || current.email || '');
        onNotify('ok', 'Email verified successfully!');
        completeAndShowSuccess(`${current.email || verifyEmailAddr} is verified. Taking you to your Profile...`);
      } else {
        setErrorMsg('Email link not clicked yet. Open the verification email in your inbox or spam folder, click the link, then tap Verify again.');
      }
    } catch {
      setErrorMsg('Could not refresh email verification status.');
    } finally {
      setBusy(null);
    }
  };

  const handleResendEmailCode = async () => {
    if (!verifyEmailAddr) return;
    setBusy('email_resend');
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      if (auth.currentUser && !auth.currentUser.emailVerified) {
        try {
          await sendEmailVerification(auth.currentUser);
          setLinkSentFallback(true);
        } catch {
          // ignore rate limit
        }
      }
      await requestEmailCode(verifyEmailAddr);
    } finally {
      setBusy(null);
    }
  };

  const handleSendPhoneCode = async () => {
    const formatted = normalizePhone(phone);
    if (!/^\+\d{7,15}$/.test(formatted)) {
      setErrorMsg('Enter a valid phone number with country code (e.g. +15550109999).');
      return;
    }
    setBusy('phone_send');
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      clearRecaptcha();
      const container = recaptchaContainerRef.current;
      if (!container) {
        setErrorMsg('Security verification container is not ready. Please try again.');
        return;
      }
      const verifier = new RecaptchaVerifier(auth, container, { size: 'invisible' });
      recaptchaRef.current = verifier;
      const result = await signInWithPhoneNumber(auth, formatted, verifier);
      confirmationRef.current = result;
      setPhone(formatted);
      setPhoneCode('');
      setView('phone_verify');
      setInfoMsg(`A 6-digit SMS code was sent to ${formatted}.`);
      onNotify('ok', `SMS code sent to ${formatted}.`);
    } catch (err) {
      clearRecaptcha();
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain' || code === 'auth/app-not-authorized') {
        setUnauthorizedHost(typeof window !== 'undefined' ? window.location.hostname : null);
      }
      setErrorMsg(mapFirebasePhoneError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyPhoneCode = async () => {
    const cleanCode = phoneCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit SMS code.');
      return;
    }
    if (!confirmationRef.current) {
      setErrorMsg('Please request a new SMS verification code first.');
      setView('entry');
      setTab('phone');
      return;
    }
    setBusy('phone_verify');
    setErrorMsg(null);
    try {
      await confirmationRef.current.confirm(cleanCode);
      confirmationRef.current = null;
      clearRecaptcha();
      onPhoneAuthenticated();
      completeAndShowSuccess(`${phone} is verified. Taking you to your Profile...`);
    } catch (err) {
      setErrorMsg(mapFirebasePhoneError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleCredential = async (idToken: string) => {
    setBusy('google');
    setErrorMsg(null);
    setUnauthorizedHost(null);
    try {
      await onGoogleSignIn(idToken);
      completeAndShowSuccess('Google account connected. Taking you to your Profile...');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setUnauthorizedHost(typeof window !== 'undefined' ? window.location.hostname : null);
      }
      setErrorMsg(mapFirebaseGoogleError(err));
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    if (!open || view !== 'entry' || resetStep !== 'none' || !isGoogleOneTapEnabled()) {
      setGoogleBtnReady(false);
      cancelGoogleInAppOverlay();
      return;
    }
    let cancelled = false;
    const onCred = (token: string) => {
      if (!cancelled) void handleGoogleCredential(token);
    };

    const mountTimer = window.setTimeout(() => {
      if (cancelled) return;
      const el = googleBtnContainerRef.current;
      if (el) {
        const w = Math.max(240, Math.min(360, el.parentElement?.clientWidth || 320));
        void renderGoogleInAppButton(el, onCred, w).then((ok) => {
          if (!cancelled) setGoogleBtnReady(ok);
        });
      }
      void promptGoogleInAppOverlay(onCred);
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(mountTimer);
      cancelGoogleInAppOverlay();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, view, resetStep]);

  const handleGoogleClick = async () => {
    setBusy('google');
    setErrorMsg(null);
    setUnauthorizedHost(null);
    try {
      await onGoogleSignIn();
      completeAndShowSuccess('Google account connected. Taking you to your Profile...');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setUnauthorizedHost(typeof window !== 'undefined' ? window.location.hostname : null);
      }
      setErrorMsg(mapFirebaseGoogleError(err));
    } finally {
      setBusy(null);
    }
  };

  const isDashboard = variant === 'dashboard';

  return (
    <div
      className={
        isDashboard
          ? 'ep-auth-shell min-h-[100dvh] w-full flex flex-col items-center justify-center px-3 sm:px-4 py-4 sm:py-8 relative overflow-y-auto'
          : align === 'top'
          ? 'ep-modal-backdrop fixed inset-0 z-50 flex items-start justify-center pt-6 sm:pt-14 px-2.5 sm:px-4 pb-3 overflow-y-auto bg-black/80 backdrop-blur-sm'
          : 'ep-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto bg-black/80 backdrop-blur-sm'
      }
      style={
        isDashboard
          ? {
              background:
                'radial-gradient(ellipse at 50% 25%, rgba(16,185,129,0.22) 0%, rgba(11,10,16,0.96) 58%, #060509 100%)',
            }
          : undefined
      }
      onClick={(e) => {
        if (!isDashboard && e.target === e.currentTarget) onClose();
      }}
      role={isDashboard ? 'region' : 'dialog'}
      aria-modal={isDashboard ? undefined : 'true'}
      aria-labelledby="auth-modal-title"
    >
      {isDashboard && (
        <div className="fixed inset-0 pointer-events-none select-none overflow-hidden -z-0" aria-hidden="true">
          <img
            src={vipLoungeBg}
            alt=""
            draggable={false}
            className="w-full h-full object-cover opacity-35 scale-105"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse at 50% 25%, rgba(16,185,129,0.22) 0%, rgba(11,10,16,0.82) 55%, rgba(5,4,8,0.97) 100%)',
            }}
          />
        </div>
      )}
      {isDashboard && onToggleSound && (
        <button
          type="button"
          data-silent-click="true"
          onClick={onToggleSound}
          title={soundMuted ? 'Unmute Opening Music' : 'Mute Music'}
          aria-label={soundMuted ? 'Unmute Opening Music' : 'Mute Music'}
          className="ep-auth-music-btn fixed top-4 right-4 z-30 min-h-[40px] px-3.5 rounded-full bg-[#14131A]/90 border border-[#C5912C]/45 text-[#FDE08D] hover:bg-[#1E1C26] flex items-center gap-2 text-xs font-bold cursor-pointer shadow-lg backdrop-blur"
        >
          {soundMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4" />}
          <span>{soundMuted ? 'Sound Off' : 'Music On'}</span>
        </button>
      )}

      {isDashboard && (
        <div className="ep-auth-hero relative z-10 mb-4 sm:mb-5 text-center space-y-1.5 sm:space-y-2 max-w-md w-full">
          <img
            src="/assets/aistudio/Gemini_Generated_Image_c10705f0909daca2_6ac694b0.jpeg"
            alt="Earning Pool"
            className="ep-auth-logo mx-auto w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border border-[#C5912C]/65 shadow-[0_0_38px_rgba(234,179,8,0.4)] shrink-0"
          />
          <div className="ep-auth-hero-text min-w-0">
            <h1 className="ep-auth-title font-display text-xl sm:text-3xl font-black tracking-tight text-[#FFF7DC]">
              <span className="notranslate" translate="no">Earning Pool</span>
            </h1>
            <p className="ep-auth-subtitle text-[11px] sm:text-sm text-emerald-200/85">
              Create your account or sign in to enter the live game arena
            </p>
          </div>
        </div>
      )}

      <div className={`ep-modal-panel ${isDashboard ? 'ep-auth-panel' : ''} relative w-full max-w-md max-h-full flex flex-col rounded-2xl sm:rounded-3xl bg-[#0F1014]/95 border border-[#C5912C]/55 shadow-[0_24px_70px_rgba(0,0,0,0.88)] overflow-hidden`}>
        {/* Header */}
        <div className="ep-modal-header shrink-0 flex items-center justify-between px-4 sm:px-5 pt-3.5 sm:pt-5 pb-3 border-b border-white/10 bg-gradient-to-b from-[#171922] to-[#0F1014]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="ep-auth-header-icon w-10 h-10 rounded-xl bg-amber-500/15 border border-[#C5912C]/50 flex items-center justify-center shrink-0">
              {view === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              ) : view === 'email_verify' ? (
                <Mail className="w-5 h-5 text-[#FDE047]" />
              ) : view === 'phone_verify' ? (
                <Smartphone className="w-5 h-5 text-[#FDE047]" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-[#FDE047]" />
              )}
            </div>
            <div className="min-w-0">
              <h2 id="auth-modal-title" className="ep-auth-header-title text-base font-extrabold text-[#FFF7DC] leading-tight truncate">
                {view === 'success'
                  ? 'Verification Successful!'
                  : view === 'email_verify'
                  ? 'Verify Your Email'
                  : view === 'phone_verify'
                  ? 'Verify Phone Number'
                  : pwMode === 'signup' && tab === 'password'
                  ? 'Create Your Account'
                  : (
                    <>
                      Welcome to <span className="notranslate" translate="no">Earning Pool</span>
                    </>
                  )}
              </h2>
              <p className="ep-auth-header-sub text-[11px] text-slate-400 leading-tight truncate">
                {view === 'success'
                  ? 'Entering the game arena...'
                  : view === 'email_verify'
                  ? 'Step 2 of 2 · Enter your 6-digit email code'
                  : view === 'phone_verify'
                  ? 'Step 2 of 2 · Enter your 6-digit SMS code'
                  : 'Sign up with Email, Phone SMS, or Google'}
              </p>
            </div>
          </div>
          {!isDashboard && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="ep-modal-body flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3 sm:space-y-4">
          {/* SUCCESS SCREEN */}
          {view === 'success' && (
            <div className="py-5 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/15 border-2 border-emerald-400 flex items-center justify-center shadow-[0_0_28px_rgba(52,211,153,0.35)]">
                <CheckCircle2 className="w-9 h-9 text-emerald-400" />
              </div>
              <div className="space-y-1">
                <div className="text-lg font-extrabold text-white flex items-center justify-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#FDE047]" />
                  <span>Verification Successful</span>
                </div>
                <p className="text-xs text-slate-300 max-w-xs mx-auto leading-relaxed">
                  {successDetail}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (successTimerRef.current) clearTimeout(successTimerRef.current);
                  onVerifiedComplete?.();
                  onClose();
                }}
                className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold cursor-pointer"
              >
                Go to Profile
              </button>
            </div>
          )}

          {/* STEP 2 POPUP: EMAIL 6-DIGIT CODE VERIFICATION */}
          {view === 'email_verify' && (
            <div className="space-y-4">
              {errorMsg && (
                <div className="px-3.5 py-2.5 rounded-xl bg-red-950/70 border border-red-500/45 text-xs text-red-100 leading-relaxed">
                  {errorMsg}
                </div>
              )}
              {infoMsg && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/45 text-xs text-emerald-100 leading-relaxed">
                  {infoMsg}
                </div>
              )}

              <div className="text-xs text-slate-300 bg-[#07060A] border border-slate-800 rounded-xl p-3">
                We sent a verification code to{' '}
                <span className="font-mono font-bold text-[#FDE08D]">{verifyEmailAddr}</span>.
                Enter the 6-digit code below and click Verify.
              </div>

              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleVerifyEmailCode();
                }}
              >
                <input
                  id="auth-email-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={emailCode}
                  onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full min-h-[52px] px-4 py-2 rounded-xl bg-[#07060A] border border-[#C5912C]/50 text-center font-mono text-2xl font-bold tracking-[0.45em] text-[#FFF7DC] outline-none focus:border-[#EAB308]"
                />
                <button
                  type="submit"
                  disabled={busy !== null || emailCode.length !== 6}
                  className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {busy === 'email_verify' ? 'Verifying...' : 'Verify Code'}
                </button>
              </form>

              {(linkSentFallback || otpNeedsConfig) && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleCheckEmailLinkVerified()}
                  className="w-full min-h-[42px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-xs font-bold text-[#FDE08D] cursor-pointer disabled:opacity-50"
                >
                  {busy === 'link_check' ? 'Checking...' : "I've Clicked the Email Verification Link"}
                </button>
              )}

              <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setView('entry');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  disabled={emailCooldown > 0 || busy !== null}
                  onClick={() => void handleResendEmailCode()}
                  className="hover:text-[#FDE08D] disabled:opacity-50 cursor-pointer underline"
                >
                  {emailCooldown > 0 ? `Resend in ${emailCooldown}s` : 'Resend code'}
                </button>
              </div>
            </div>
          )}

          {/* STEP 2 POPUP: PHONE 6-DIGIT SMS VERIFICATION */}
          {view === 'phone_verify' && (
            <div className="space-y-4">
              {errorMsg && (
                <div className="px-3.5 py-2.5 rounded-xl bg-red-950/70 border border-red-500/45 text-xs text-red-100 leading-relaxed">
                  {errorMsg}
                </div>
              )}
              {infoMsg && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/45 text-xs text-emerald-100 leading-relaxed">
                  {infoMsg}
                </div>
              )}

              <div className="text-xs text-slate-300 bg-[#07060A] border border-slate-800 rounded-xl p-3">
                Enter the 6-digit SMS code sent to{' '}
                <span className="font-mono font-bold text-[#FDE08D]">{phone}</span>.
              </div>

              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleVerifyPhoneCode();
                }}
              >
                <input
                  id="auth-phone-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={phoneCode}
                  onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full min-h-[52px] px-4 py-2 rounded-xl bg-[#07060A] border border-[#C5912C]/50 text-center font-mono text-2xl font-bold tracking-[0.45em] text-[#FFF7DC] outline-none focus:border-[#EAB308]"
                />
                <button
                  type="submit"
                  disabled={busy !== null || phoneCode.length !== 6}
                  className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {busy === 'phone_verify' ? 'Verifying...' : 'Verify Phone'}
                </button>
              </form>

              <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    clearRecaptcha();
                    setView('entry');
                    setTab('phone');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Change number</span>
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleSendPhoneCode()}
                  className="hover:text-[#FDE08D] disabled:opacity-50 cursor-pointer underline"
                >
                  Resend SMS
                </button>
              </div>
            </div>
          )}

          {/* STEP 1: 3 CLEAN USER OPTIONS (Email & Password, Phone SMS, Google) */}
          {view === 'entry' && (
            <>
              <div className="ep-auth-tabs grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#07060A] border border-slate-800">
                <button
                  type="button"
                  onClick={() => switchTab('password')}
                  className={`ep-auth-tab-btn min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    tab === 'password'
                      ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span>Email &amp; Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('phone')}
                  className={`ep-auth-tab-btn min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    tab === 'phone'
                      ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span>Phone SMS</span>
                </button>
              </div>

              {errorMsg && (
                <div className="ep-auth-alert px-3.5 py-2.5 rounded-xl bg-red-950/70 border border-red-500/45 text-xs text-red-100 leading-relaxed space-y-2">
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
                  {pwNeedsEnable && (
                    <button
                      type="button"
                      onClick={() => void handleGoogleClick()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-bold cursor-pointer hover:bg-emerald-400"
                    >
                      Continue with Google
                    </button>
                  )}
                </div>
              )}

              {infoMsg && (
                <div className="ep-auth-alert px-3.5 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/45 text-xs text-emerald-100 leading-relaxed">
                  {infoMsg}
                </div>
              )}

              {tab === 'password' && resetStep === 'none' && (
                <form
                  className="ep-auth-form space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handlePasswordSubmit();
                  }}
                >
                  <div className="ep-auth-mode-row flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-300 truncate">
                      {pwMode === 'signup' ? (
                        <>
                          <span className="ep-auth-mode-full">Create account (Email + Phone + 8+ Password)</span>
                          <span className="ep-auth-mode-short hidden">Email, Phone &amp; 8+ Password</span>
                        </>
                      ) : (
                        'Sign in with email & password'
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextMode = pwMode === 'signin' ? 'signup' : 'signin';
                        setPwMode(nextMode);
                        onModeChange?.(nextMode);
                        setErrorMsg(null);
                        setUnauthorizedHost(null);
                        setResetStep('none');
                      }}
                      className="text-[#FDE08D] hover:underline font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {pwMode === 'signin' ? 'Create account' : 'Already registered?'}
                    </button>
                  </div>
                  <div className="ep-auth-fields space-y-3">
                    <div>
                      <label htmlFor="auth-pw-email" className="ep-auth-label block text-xs font-semibold text-slate-300 mb-1.5">
                        Email address
                      </label>
                      <input
                        id="auth-pw-email"
                        type="email"
                        autoComplete="email"
                        value={pwEmail}
                        onChange={(e) => setPwEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="ep-auth-input w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-sm text-white outline-none focus:border-[#EAB308]"
                      />
                    </div>
                    {pwMode === 'signup' && (
                      <>
                        <div>
                          <label htmlFor="auth-pw-phone" className="ep-auth-label block text-xs font-semibold text-slate-300 mb-1.5">
                            Phone number
                          </label>
                          <input
                            id="auth-pw-phone"
                            type="tel"
                            autoComplete="tel"
                            value={pwPhone}
                            onChange={(e) => setPwPhone(e.target.value)}
                            placeholder="+1 555 010 9999"
                            className="ep-auth-input w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-sm text-white outline-none focus:border-[#EAB308]"
                          />
                        </div>
                        <div>
                          <label htmlFor="auth-pw-ref" className="ep-auth-label block text-xs font-semibold text-slate-300 mb-1.5">
                            Parent Referral Code (optional)
                          </label>
                          <input
                            id="auth-pw-ref"
                            type="text"
                            value={pwParentCode}
                            onChange={(e) => setPwParentCode(e.target.value.toUpperCase())}
                            placeholder="e.g. EPADMIN01"
                            className="ep-auth-input w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-sm font-mono text-white outline-none focus:border-[#EAB308]"
                          />
                        </div>
                      </>
                    )}
                    <div>
                      <div className="ep-auth-label-row flex items-center justify-between mb-1.5">
                        <label htmlFor="auth-pw-input" className="ep-auth-label block text-xs font-semibold text-slate-300">
                          Password
                        </label>
                        {pwMode === 'signin' && (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void handleForgotPassword()}
                            className="text-[11px] font-semibold text-[#FDE08D] hover:underline cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <input
                        id="auth-pw-input"
                        type="password"
                        autoComplete={pwMode === 'signin' ? 'current-password' : 'new-password'}
                        value={pwValue}
                        onChange={(e) => setPwValue(e.target.value)}
                        placeholder={pwMode === 'signup' ? 'Minimum 8 characters or digits' : 'Enter password'}
                        className="ep-auth-input w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-sm text-white outline-none focus:border-[#EAB308]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="ep-auth-submit w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {busy === 'pw_submit'
                      ? pwMode === 'signup'
                        ? 'Creating Account...'
                        : 'Signing In...'
                      : pwMode === 'signup'
                      ? 'Create Account & Send Verification Code'
                      : 'Sign In'}
                  </button>
                </form>
              )}

              {tab === 'password' && resetStep === 'code' && (
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleVerifyResetCode();
                  }}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#FDE08D]">Step 1 · Enter 6-Digit Reset Code</span>
                    <button
                      type="button"
                      onClick={() => {
                        setResetStep('none');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      Back
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Code sent to <strong className="text-white">{pwEmail.trim().toLowerCase()}</strong>. Check Spam/Junk if not in inbox.
                  </p>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoFocus
                    maxLength={6}
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full min-h-[46px] px-4 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-center text-lg font-mono tracking-[0.4em] text-white outline-none focus:border-[#EAB308]"
                  />
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="w-full min-h-[44px] rounded-xl bg-[#EAB308] hover:bg-[#FACC15] text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {busy === 'pw_reset_verify' ? 'Verifying...' : 'Verify 6-Digit Code'}
                  </button>
                  <div className="text-center">
                    <button
                      type="button"
                      disabled={busy !== null || resetResendCooldown > 0}
                      onClick={() => void handleForgotPassword()}
                      className="text-[11px] font-semibold text-slate-400 hover:text-[#FDE08D] cursor-pointer disabled:opacity-50"
                    >
                      {resetResendCooldown > 0
                        ? `Resend code in ${resetResendCooldown}s`
                        : 'Did not receive the code? Resend 6-digit code'}
                    </button>
                  </div>
                </form>
              )}

              {tab === 'password' && resetStep === 'new_pw' && (
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleCompleteReset();
                  }}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-emerald-300">Step 2 · Set New Password</span>
                    <button
                      type="button"
                      onClick={() => {
                        setResetStep('none');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showResetPw ? 'text' : 'password'}
                      autoFocus
                      autoComplete="new-password"
                      value={resetNewPw}
                      onChange={(e) => setResetNewPw(e.target.value)}
                      placeholder="New password (min 8 characters or digits)"
                      className="w-full min-h-[44px] pl-3.5 pr-10 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-sm text-white outline-none focus:border-emerald-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPw((v) => !v)}
                      aria-label={showResetPw ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showResetPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <input
                    type={showResetPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={resetConfirmPw}
                    onChange={(e) => setResetConfirmPw(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-sm text-white outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {busy === 'pw_reset_save' ? 'Updating Password...' : 'Update Password'}
                  </button>
                </form>
              )}

              {tab === 'password' && resetStep === 'done' && (
                <div className="rounded-2xl bg-emerald-950/60 border border-emerald-500/50 p-5 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-7 h-7 text-emerald-400" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-base font-extrabold text-white">Password Updated Successfully!</h4>
                    <p className="text-xs text-emerald-100/90 leading-relaxed">
                      {resetSuccessMsg || 'Your password has been updated. You can now sign in with your new password.'}
                    </p>
                    <p className="text-[11px] text-emerald-300/80 font-mono">{pwEmail.trim().toLowerCase()}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setResetStep('none');
                      setPwMode('signin');
                      onModeChange?.('signin');
                      setPwValue('');
                      setErrorMsg(null);
                      setInfoMsg('Password updated! Enter your new password below to sign in.');
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold cursor-pointer"
                  >
                    Sign In with New Password
                  </button>
                </div>
              )}

              {tab === 'phone' && (
                <form
                  className="ep-auth-form space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendPhoneCode();
                  }}
                >
                  <p className="ep-auth-mode-row text-xs text-slate-400">
                    Option 2 · Verify your phone number with a 6-digit SMS code.
                  </p>
                  <div>
                    <label htmlFor="auth-phone-input" className="ep-auth-label block text-xs font-semibold text-slate-300 mb-1.5">
                      Phone number (with country code)
                    </label>
                    <input
                      id="auth-phone-input"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 555 010 9999"
                      className="ep-auth-input w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#07060A] border border-slate-700 text-sm font-mono text-white outline-none focus:border-[#EAB308]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="ep-auth-submit w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {busy === 'phone_send' ? 'Sending SMS Code...' : 'Send Verification Code'}
                  </button>
                </form>
              )}

              {resetStep === 'none' && (
                <>
                  <div className="ep-auth-divider flex items-center gap-3 pt-1">
                    <div className="h-px flex-1 bg-slate-800" />
                    <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                      or option 3
                    </span>
                    <div className="h-px flex-1 bg-slate-800" />
                  </div>

                  <div className="ep-auth-google-wrap space-y-2">
                    {isGoogleOneTapEnabled() && (
                      <div
                        ref={googleBtnContainerRef}
                        className={`w-full flex justify-center ${googleBtnReady ? 'min-h-[44px]' : 'hidden'}`}
                      />
                    )}
                    {isGoogleOneTapEnabled() && googleBtnReady ? (
                      <div className="text-center">
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void handleGoogleClick()}
                          className="text-[11px] font-medium text-slate-400 hover:text-emerald-300 underline underline-offset-2 cursor-pointer disabled:opacity-50"
                        >
                          {busy === 'google' ? 'Connecting Google...' : 'Trouble with inline sign-in? Open Google popup'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void handleGoogleClick()}
                        className="ep-auth-google-btn w-full min-h-[44px] sm:min-h-[46px] px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 border border-slate-200 text-sm font-bold flex items-center justify-center gap-2.5 shadow-md cursor-pointer disabled:opacity-50 active:scale-[0.99] transition-all"
                      >
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                          />
                        </svg>
                        <span>{busy === 'google' ? 'Connecting Google...' : 'Continue with Google'}</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {/* Invisible reCAPTCHA mount point for Firebase Phone Auth */}
          <div ref={recaptchaContainerRef} />
        </div>
      </div>
    </div>
  );
}
