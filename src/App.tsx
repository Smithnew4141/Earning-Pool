import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { Maximize2, Menu, Minimize2, Play, UserCircle2, Volume2, VolumeX, X } from 'lucide-react';
import {
  fetchGlobalAudioConfig,
  isSoundMuted,
  playOpeningMusic,
  sfxClick,
  stopBackgroundAmbience,
  toggleSoundMute,
  setActiveAudioUser,
  unlockAndStartAudio,
} from './lib/audio';
import type { AuthModalTab, EmailOtpSession } from './components/AuthModal';
import type { AdminTab } from './components/AdminPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FloatingSupportButton } from './components/FloatingSupportButton';
import { PlatformPopupOverlay } from './components/GameBoardOverlays';
import { NotificationBell } from './components/NotificationBell';
import { makeLocalSandboxRoom, PoolBoard } from './components/PoolBoard';

// Lazy-load secondary screens and the entire Admin Console (+ recharts) so the
// initial User App / Android APK bundle loads several times faster.
const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));
const AdminPanel = lazy(() => import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel })));
const HowToPlayModal = lazy(() => import('./components/HowToPlayModal').then((m) => ({ default: m.HowToPlayModal })));
const MediaPermissionModal = lazy(() => import('./components/MediaPermissionModal').then((m) => ({ default: m.MediaPermissionModal })));
const P2PMarketplace = lazy(() => import('./components/P2PMarketplace').then((m) => ({ default: m.P2PMarketplace })));
const ProfileView = lazy(() => import('./components/ReferralsProfileView').then((m) => ({ default: m.ProfileView })));
const ReferralsView = lazy(() => import('./components/ReferralsProfileView').then((m) => ({ default: m.ReferralsView })));
const ResetPasswordActionPage = lazy(() => import('./components/ResetPasswordActionPage').then((m) => ({ default: m.ResetPasswordActionPage })));
const UserLiveChatView = lazy(() => import('./components/SupportChatView').then((m) => ({ default: m.UserLiveChatView })));
const WalletView = lazy(() => import('./components/WalletView').then((m) => ({ default: m.WalletView })));
const WinnersView = lazy(() => import('./components/WinnersView').then((m) => ({ default: m.WinnersView })));
import { isUserAppOnly } from './lib/appRuntime';
import { recordClientTelemetry } from './lib/deviceTelemetry';
import {
  buildAdminHash,
  buildAuthHash,
  buildUserHash,
  navigateHash,
  parseAppRoute,
  type WalletFocusRoute,
} from './lib/router';
import {
  buildDefaultCurrencies,
  buildDefaultReserves,
  buildDefaultSlabs,
  buildDefaultSystemFlags,
  CURRENCY_ORDER,
  formatMinor,
} from './lib/config';
import { auth, db, googleProvider } from './lib/firebase';
import { detectUserCountry } from './lib/globalPayments';
import {
  preloadGoogleTranslate,
  setActiveLanguageUser,
  syncActiveLanguageForNewView,
} from './lib/languages';
import { startRealtimeSync } from './lib/realtimeSync';
import {
  fetchServerTimeOffsetMs,
  submitAndVerifyDeposit,
  syncUserAccountAndTelemetry,
} from './lib/ledgerEngine';
import {
  APPEARANCE_UPDATED_EVENT,
  captureReferralCodeFromUrl,
  clearPendingReferralCode,
  fetchPlatformAppearance,
  fetchReferralChain,
  getCachedAppearance,
} from './lib/platformApi';
import type {
  AdminPermissionKey,
  CurrencyCode,
  CurrencyConfig,
  DepositRecord,
  DepositRequestRecord,
  DrawRecord,
  LedgerEntry,
  MediaPermissionState,
  PaymentMethodConfig,
  PlatformAppearanceConfig,
  ReferralRecord,
  Room,
  SavedUserPaymentMethod,
  SlabConfig,
  SystemFlags,
  TreasuryReserve,
  UserPrivateInfo,
  UserProfile,
  UserSessionTelemetry,
  Wallet,
  WithdrawalRecord,
} from './types/platform';

type UserTab = 'pools' | 'p2p' | 'profile' | 'wallet' | 'referrals' | 'winners' | 'support';

const INITIAL_DEMO_CREDITS: Record<CurrencyCode, number> = {
  USD: 0,
  EUR: 0,
  GBP: 0,
  INR: 0,
  BRL: 0,
  BDT: 0,
  RUB: 0,
  USDT: 0,
};

const EMPTY_PERMISSIONS: AdminPermissionKey[] = [];

function readIsPortraitMobile(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth && window.innerWidth <= 640;
}

function PlatformShell() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [verifyTick, setVerifyTick] = useState(0);
  const [emailSession, setEmailSession] = useState<EmailOtpSession | null>(null);
  const [emailSessionReady, setEmailSessionReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('password');
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signup');
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [resetOobCode, setResetOobCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'resetPassword') {
      const code = params.get('oobCode')?.trim();
      if (code) return code;
    }
    return null;
  });

  const initialRouteRef = useRef(parseAppRoute());
  const userAppOnly = isUserAppOnly();
  const [mode, setMode] = useState<'user' | 'admin'>(() =>
    userAppOnly ? 'user' : initialRouteRef.current.mode
  );
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab | undefined>(
    () => initialRouteRef.current.adminTab
  );
  const [userTab, setUserTabState] = useState<UserTab>(() => {
    try {
      const saved = sessionStorage.getItem('ep_lang_return_tab');
      if (saved) {
        sessionStorage.removeItem('ep_lang_return_tab');
        if (['pools', 'p2p', 'profile', 'wallet', 'referrals', 'winners', 'support'].includes(saved)) {
          return saved as UserTab;
        }
      }
    } catch {
      // ignore storage errors
    }
    return initialRouteRef.current.userTab;
  });
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [selectedSlabNum, setSelectedSlabNum] = useState<number>(10);
  const [forceFastForward, setForceFastForward] = useState<boolean>(false);
  const [walletFocus, setWalletFocusState] = useState<WalletFocusRoute>(
    () => initialRouteRef.current.walletFocus
  );
  const [supportPopupOpen, setSupportPopupOpen] = useState<boolean>(false);

  const navigateUser = useCallback((nextTab: UserTab, focus: WalletFocusRoute = null) => {
    setUserTabState(nextTab);
    setWalletFocusState(nextTab === 'wallet' ? focus : null);
    navigateHash(buildUserHash(nextTab, focus));
  }, []);

  const setUserTab = useCallback(
    (nextTab: UserTab) => {
      navigateUser(nextTab, nextTab === 'wallet' ? walletFocus : null);
    },
    [navigateUser, walletFocus]
  );

  const setWalletFocus = useCallback(
    (nextFocus: WalletFocusRoute) => {
      setWalletFocusState(nextFocus);
      if (userTab === 'wallet') {
        navigateHash(buildUserHash('wallet', nextFocus));
      }
    },
    [userTab]
  );

  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState<number>(0);

  const [configPersisted, setConfigPersisted] = useState(false);
  const [currencies, setCurrencies] = useState<CurrencyConfig[]>(() => buildDefaultCurrencies());
  const [slabs, setSlabs] = useState<SlabConfig[]>(() => buildDefaultSlabs());
  const [flags, setFlags] = useState<SystemFlags>(() => buildDefaultSystemFlags());
  const [reserves, setReserves] = useState<TreasuryReserve[]>(() => buildDefaultReserves());
  const [configTick, setConfigTick] = useState(0);

  const [rooms, setRooms] = useState<Room[]>([]);
  const [draws, setDraws] = useState<DrawRecord[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [depositRequests, setDepositRequests] = useState<DepositRequestRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [sessions, setSessions] = useState<UserSessionTelemetry[]>([]);
  const [paymentConfigs, setPaymentConfigs] = useState<PaymentMethodConfig[]>([]);
  const [savedMethods, setSavedMethods] = useState<SavedUserPaymentMethod[]>([]);

  // Local guest/sandbox demo state lifted so Profile Game Table Settings control the live board
  const [demoCreditsByCurrency, setDemoCreditsByCurrency] =
    useState<Record<CurrencyCode, number>>(INITIAL_DEMO_CREDITS);
  const [demoRoomsByKey, setDemoRoomsByKey] = useState<Record<string, Room>>({});
  const [demoDraws, setDemoDraws] = useState<DrawRecord[]>([]);

  // Orientation, fullscreen & audio state
  const [isPortraitMobile, setIsPortraitMobile] = useState<boolean>(() => readIsPortraitMobile());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(() => isSoundMuted());
  const [appearance, setAppearance] = useState<PlatformAppearanceConfig>(() => getCachedAppearance());

  useEffect(() => {
    void fetchPlatformAppearance().then(setAppearance).catch(() => {});
    const onAppearance = (e: Event) => {
      const detail = (e as CustomEvent<PlatformAppearanceConfig>).detail;
      if (detail) setAppearance(detail);
    };
    window.addEventListener(APPEARANCE_UPDATED_EVENT, onAppearance);
    return () => window.removeEventListener(APPEARANCE_UPDATED_EVENT, onAppearance);
  }, []);

  // Auto-hide header on game board
  const [headerVisible, setHeaderVisible] = useState<boolean>(true);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const notify = useCallback((kind: 'ok' | 'err', msg: string) => {
    setNotice({ kind, msg });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(id);
  }, [notice]);

  // Automatically detect user's country & local currency on first visit (unless manually overridden)
  useEffect(() => {
    let active = true;
    void detectUserCountry(false).then((detected) => {
      if (!active || !detected || detected.source === 'saved') return;
      const code = detected.currencyCode.toUpperCase();
      if (CURRENCY_ORDER.includes(code as CurrencyCode)) {
        setCurrency(code as CurrencyCode);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const syncFromLocation = () => {
      const route = parseAppRoute();
      if (route.mode === 'admin' && !userAppOnly) {
        setMode((prev) => (prev === 'admin' ? prev : 'admin'));
        if (route.adminTab) {
          setAdminInitialTab((prev) => (prev === route.adminTab ? prev : route.adminTab));
        }
      } else {
        setMode((prev) => (prev === 'user' ? prev : 'user'));
        if (route.mode === 'admin' && userAppOnly) {
          navigateHash(buildUserHash('pools'), true);
          return;
        }
        setUserTabState((prev) => (prev === route.userTab ? prev : route.userTab));
        setWalletFocusState((prev) => (prev === route.walletFocus ? prev : route.walletFocus));
        if (route.authMode) {
          setAuthModalMode((prev) => (prev === route.authMode ? prev : route.authMode!));
        }
      }
    };
    // Capture ?ref= referral code before normalizing routes so it persists across signup & Google OAuth
    captureReferralCodeFromUrl();
    // Normalize initial pathname routes (e.g. /admin/music -> #/admin/music)
    const initial = parseAppRoute();
    if (window.location.pathname !== '/' && window.location.pathname !== '/index.html') {
      navigateHash(initial.normalizedHash, true);
    } else if (!window.location.hash) {
      navigateHash(initial.normalizedHash, true);
    }
    window.addEventListener('hashchange', syncFromLocation);
    return () => window.removeEventListener('hashchange', syncFromLocation);
  }, []);

  // Track viewport orientation for mobile landscape enforcement (User App only)
  useEffect(() => {
    const getNativeFullscreenEl = (): Element | null => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        mozFullScreenElement?: Element | null;
        msFullscreenElement?: Element | null;
      };
      return (
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement ||
        null
      );
    };
    const handleResize = () => setIsPortraitMobile(readIsPortraitMobile());
    const handleFs = () => {
      const activeNative = Boolean(getNativeFullscreenEl());
      const activePseudo = document.documentElement.getAttribute('data-app-fullscreen') === 'true';
      setIsFullscreen(activeNative || activePseudo);
    };
    const handleEscKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.documentElement.getAttribute('data-app-fullscreen') === 'true') {
        document.documentElement.removeAttribute('data-app-fullscreen');
        setIsFullscreen(false);
        const ori = (screen as Screen & { orientation?: { unlock?: () => void } }).orientation;
        ori?.unlock?.();
      }
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    window.addEventListener('keydown', handleEscKey);
    document.addEventListener('fullscreenchange', handleFs);
    document.addEventListener('webkitfullscreenchange', handleFs);
    document.addEventListener('mozfullscreenchange', handleFs);
    document.addEventListener('MSFullscreenChange', handleFs);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      window.removeEventListener('keydown', handleEscKey);
      document.removeEventListener('fullscreenchange', handleFs);
      document.removeEventListener('webkitfullscreenchange', handleFs);
      document.removeEventListener('mozfullscreenchange', handleFs);
      document.removeEventListener('MSFullscreenChange', handleFs);
    };
  }, []);

  const applyOrientationMode = useCallback((target: 'landscape' | 'portrait') => {
    if (typeof window === 'undefined') return;
    const orientation = (
      screen as Screen & { orientation?: { lock?: (m: string) => Promise<void>; unlock?: () => void } }
    ).orientation;
    if (!orientation) return;
    try {
      if (target === 'landscape') {
        orientation.lock?.('landscape').catch(() => {
          // Browsers may require fullscreen/gesture; CSS rotation handles fallback automatically.
        });
      } else {
        const p = orientation.lock?.('portrait');
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            orientation.unlock?.();
          });
        } else {
          orientation.unlock?.();
        }
      }
    } catch {
      // ignore unsupported orientation lock errors
    }
  }, []);

  // Auto landscape on the Play game board; auto portrait on Profile & Admin
  useEffect(() => {
    if (mode === 'user' && userTab === 'pools') {
      applyOrientationMode('landscape');
    } else {
      applyOrientationMode('portrait');
    }
  }, [mode, userTab, applyOrientationMode]);

  const scheduleHeaderHide = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (userTab !== 'pools') return;
    hideTimerRef.current = setTimeout(() => {
      setHeaderVisible(false);
    }, 2200);
  }, [userTab]);

  useEffect(() => {
    setHeaderVisible(true);
    if (userTab === 'pools') {
      scheduleHeaderHide();
    } else if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [userTab, scheduleHeaderHide]);

  const revealHeader = useCallback(() => {
    setHeaderVisible(true);
    scheduleHeaderHide();
  }, [scheduleHeaderHide]);

  const toggleFullscreen = async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      mozFullScreenElement?: Element | null;
      msFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
      mozCancelFullScreen?: () => Promise<void> | void;
      msExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
      mozRequestFullScreen?: () => Promise<void> | void;
      msRequestFullscreen?: () => Promise<void> | void;
    };
    const orientation = (screen as Screen & { orientation?: { lock?: (m: string) => Promise<void>; unlock?: () => void } }).orientation;

    const nativeActive = Boolean(
      doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
    );
    const pseudoActive = rootEl.getAttribute('data-app-fullscreen') === 'true';

    if (!nativeActive && !pseudoActive) {
      let enteredNative = false;
      try {
        if (typeof rootEl.requestFullscreen === 'function') {
          await rootEl.requestFullscreen();
          enteredNative = true;
        } else if (typeof rootEl.webkitRequestFullscreen === 'function') {
          await rootEl.webkitRequestFullscreen();
          enteredNative = true;
        } else if (typeof rootEl.mozRequestFullScreen === 'function') {
          await rootEl.mozRequestFullScreen();
          enteredNative = true;
        } else if (typeof rootEl.msRequestFullscreen === 'function') {
          await rootEl.msRequestFullscreen();
          enteredNative = true;
        }
      } catch {
        enteredNative = false;
      }

      if (!enteredNative) {
        // Fallback immersive CSS fullscreen (works seamlessly in Android APK WebView, iOS Safari & iframes)
        rootEl.setAttribute('data-app-fullscreen', 'true');
        try {
          window.scrollTo(0, 1);
        } catch {
          // ignore scroll errors
        }
      }
      setIsFullscreen(true);
      if (userTab === 'pools') {
        orientation?.lock?.('landscape').catch(() => {});
      }
      notify('ok', enteredNative ? 'Fullscreen enabled.' : 'Immersive fullscreen mode enabled.');
      return;
    }

    try {
      if (nativeActive) {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        } else if (typeof doc.mozCancelFullScreen === 'function') {
          await doc.mozCancelFullScreen();
        } else if (typeof doc.msExitFullscreen === 'function') {
          await doc.msExitFullscreen();
        }
      }
    } catch {
      // ignore exit failure and clear pseudo fullscreen
    }
    rootEl.removeAttribute('data-app-fullscreen');
    setIsFullscreen(false);
    orientation?.unlock?.();
  };

  const switchMode = (next: 'user' | 'admin', targetAdminTab?: AdminTab) => {
    setMode(next);
    if (next === 'admin') {
      const chosen = targetAdminTab ?? adminInitialTab;
      if (chosen) {
        setAdminInitialTab(chosen);
        navigateHash(buildAdminHash(chosen));
      } else {
        navigateHash('#/admin');
      }
    } else {
      navigateHash(buildUserHash(userTab, walletFocus));
    }
  };

  useEffect(() => {
    fetchServerTimeOffsetMs().then(setServerTimeOffsetMs);
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchServerTimeOffsetMs().then(setServerTimeOffsetMs);
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    preloadGoogleTranslate();
    void fetchGlobalAudioConfig();
    const stopRealtime = startRealtimeSync({
      onServerTimeOffset: setServerTimeOffsetMs,
    });
    return () => {
      stopRealtime();
    };
  }, []);

  useEffect(() => {
    syncActiveLanguageForNewView();
  }, [userTab, mode]);

  const activeUserUid = profile?.uid || emailSession?.user?.uid || null;
  useEffect(() => {
    setActiveLanguageUser(activeUserUid);
    setActiveAudioUser(activeUserUid);
  }, [activeUserUid]);

  useEffect(() => {
    const onBeforeLangReload = () => {
      try {
        sessionStorage.setItem('ep_lang_return_tab', userTab);
      } catch {
        // ignore
      }
    };
    window.addEventListener('ep-before-lang-reload', onBeforeLangReload);
    return () => window.removeEventListener('ep-before-lang-reload', onBeforeLangReload);
  }, [userTab]);

  // Unlock opening fanfare & velvet background lounge ambience on launch / first gesture
  useEffect(() => {
    try {
      playOpeningMusic(false);
    } catch {
      // ignore initial autoplay errors
    }
    const onFirstGesture = () => {
      try {
        unlockAndStartAudio();
        playOpeningMusic(false);
      } catch {
        // ignore audio errors
      }
    };
    const onDocClick = (e: MouseEvent) => {
      try {
        unlockAndStartAudio();
        playOpeningMusic(false);
        const target = e.target as HTMLElement | null;
        const btn = target?.closest('button, [role="button"]') as HTMLButtonElement | null;
        if (!btn || btn.disabled || btn.dataset.silentClick === 'true') return;
        sfxClick();
      } catch {
        // never interrupt UI button clicks if audio fails
      }
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { once: true });
    document.addEventListener('click', onDocClick, false);
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      document.removeEventListener('click', onDocClick, false);
      stopBackgroundAmbience();
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFbUser(u);
      if (u) {
        try {
          const refParam = captureReferralCodeFromUrl() || undefined;
          const synced = await syncUserAccountAndTelemetry(u, refParam);
          setProfile(synced.profile);
          setPrivateInfo(synced.privateInfo);
          setIsAdmin(synced.isAdmin);
          if (synced.profile.defaultCurrency) {
            setCurrency(synced.profile.defaultCurrency);
          }
          // Ensure this account is registered in the Hierarchical Referral Chain & Bonus Structure
          // using the captured ?ref= parent code (or existing Firestore referredByUid) so referral bonuses link accurately.
          const derivedParent =
            refParam ||
            (synced.profile.referredByUid?.startsWith('refcode_')
              ? synced.profile.referredByUid.slice('refcode_'.length)
              : undefined);
          const idToken = await u.getIdToken().catch(() => null);
          void fetchReferralChain(idToken, {
            defaultCode: synced.profile.referralCode,
            parentCode: derivedParent,
          })
            .then(() => {
              if (refParam) clearPendingReferralCode();
            })
            .catch(() => {});
        } catch (err) {
          console.error('Account sync error:', err);
          notify('err', 'Failed to synchronize account profile.');
        }
      } else {
        setProfile(null);
        setPrivateInfo(null);
        setIsAdmin(false);
        setWallets([]);
        setLedgerEntries([]);
        setDeposits([]);
        setDepositRequests([]);
        setWithdrawals([]);
        setReferrals([]);
        setSessions([]);
        setSavedMethods([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [notify]);

  // Restore server-verified HttpOnly session cookie across page refreshes & browser restarts
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    fetch('/api/auth/session', { credentials: 'same-origin', signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          authenticated?: boolean;
          token?: string | null;
          expiresAtMs?: number | null;
          user?: EmailOtpSession['user'] | null;
        };
      })
      .then((data) => {
        if (!active || data?.authenticated === false || !data?.token || !data?.user || !data?.expiresAtMs) return;
        setEmailSession((prev) =>
          prev || {
            token: data.token!,
            expiresAtMs: data.expiresAtMs!,
            user: data.user!,
          }
        );
        const pendingRef = captureReferralCodeFromUrl() || undefined;
        void recordClientTelemetry({
          uid: data.user.uid,
          bearerToken: data.token,
          displayName: data.user.displayName,
          email: data.user.email,
          authMethod: 'EMAIL_OTP',
          referredByCode: pendingRef,
          syncFirestore: false,
        });
      })
      .catch(() => {
        // Ignore network/timeout errors during silent session restore
      })
      .finally(() => {
        clearTimeout(timer);
        if (active) setEmailSessionReady(true);
      });
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const uCur = onSnapshot(
      query(collection(db, 'currencies'), limit(20)),
      (snap) => {
        if (!snap.empty) {
          const loaded = snap.docs.map((d) => d.data() as CurrencyConfig);
          loaded.sort((a, b) => CURRENCY_ORDER.indexOf(a.code) - CURRENCY_ORDER.indexOf(b.code));
          setCurrencies(loaded);
          setConfigPersisted(true);
        }
      },
      (err) => console.warn('Currencies read skipped:', err.message)
    );
    const uSlab = onSnapshot(
      query(collection(db, 'slabConfigs'), limit(200)),
      (snap) => {
        if (!snap.empty) {
          const remote = snap.docs.map((d) => d.data() as SlabConfig);
          const merged = new Map<string, SlabConfig>();
          for (const def of buildDefaultSlabs()) merged.set(def.slabId, def);
          for (const s of remote) merged.set(s.slabId, s);
          setSlabs(Array.from(merged.values()));
        }
      },
      (err) => console.warn('Slabs read skipped:', err.message)
    );
    const uFlags = onSnapshot(
      query(collection(db, 'systemFlags'), limit(2)),
      (snap) => {
        const g = snap.docs.find((d) => d.id === 'global');
        if (g) {
          setFlags(g.data() as SystemFlags);
          setConfigPersisted(true);
        }
      },
      (err) => console.warn('Flags read skipped:', err.message)
    );
    const uRooms = onSnapshot(
      query(collection(db, 'rooms'), orderBy('updatedAt', 'desc'), limit(60)),
      (snap) => setRooms(snap.docs.map((d) => d.data() as Room)),
      (err) => console.warn('Rooms read skipped:', err.message)
    );
    const uDraws = onSnapshot(
      query(collection(db, 'draws'), orderBy('settledAt', 'desc'), limit(60)),
      (snap) => setDraws(snap.docs.map((d) => d.data() as DrawRecord)),
      (err) => console.warn('Draws read skipped:', err.message)
    );
    const uPayCfg = onSnapshot(
      query(collection(db, 'paymentConfigs'), limit(100)),
      (snap) => setPaymentConfigs(snap.docs.map((d) => d.data() as PaymentMethodConfig)),
      (err) => console.warn('Payment configs read skipped:', err.message)
    );

    return () => {
      uCur();
      uSlab();
      uFlags();
      uRooms();
      uDraws();
      uPayCfg();
    };
  }, [configTick]);

  useEffect(() => {
    if (!authReady || !isAdmin) return;
    const unsub = onSnapshot(
      query(collection(db, 'treasuryReserves'), limit(20)),
      (snap) => {
        if (!snap.empty) {
          setReserves(snap.docs.map((d) => d.data() as TreasuryReserve));
        }
      },
      (err) => console.warn('Reserves listener skipped:', err.message)
    );
    return unsub;
  }, [authReady, isAdmin, configTick]);

  const uid = fbUser?.uid || null;
  const autoJoinStorageKey = `ep_auto_join_${uid || emailSession?.user?.uid || 'guest'}`;
  const [autoJoinEnabled, setAutoJoinEnabled] = useState<boolean>(false);

  useEffect(() => {
    try {
      setAutoJoinEnabled(localStorage.getItem(autoJoinStorageKey) === '1');
    } catch {
      setAutoJoinEnabled(false);
    }
  }, [autoJoinStorageKey]);

  const handleToggleAutoJoin = (next: boolean) => {
    setAutoJoinEnabled(next);
    try {
      localStorage.setItem(autoJoinStorageKey, next ? '1' : '0');
    } catch {
      // ignore storage quota/privacy restrictions
    }
    notify(
      'ok',
      next
        ? 'Auto Join enabled. You will automatically join the next table when your Pool Balance covers the stake.'
        : 'Auto Join turned off.'
    );
  };

  const isAccountVerified = Boolean(
    fbUser?.emailVerified || fbUser?.phoneNumber || (verifyTick > 0 && auth.currentUser?.emailVerified)
  );
  useEffect(() => {
    if (!authReady || !uid || !isAccountVerified) return;
    const uW = onSnapshot(
      query(collection(db, 'wallets'), where('uid', '==', uid), limit(20)),
      (snap) => setWallets(snap.docs.map((d) => d.data() as Wallet)),
      (err) => console.warn('Wallets read skipped:', err.message)
    );
    const uL = onSnapshot(
      query(collection(db, 'ledgerEntries'), where('uid', '==', uid), limit(80)),
      (snap) => setLedgerEntries(snap.docs.map((d) => d.data() as LedgerEntry)),
      (err) => console.warn('Ledger read skipped:', err.message)
    );
    const uD = onSnapshot(
      query(collection(db, 'deposits'), where('uid', '==', uid), limit(40)),
      (snap) => setDeposits(snap.docs.map((d) => d.data() as DepositRecord)),
      (err) => console.warn('Deposits read skipped:', err.message)
    );
    const uDR = onSnapshot(
      query(collection(db, 'depositRequests'), where('userId', '==', uid), limit(40)),
      (snap) => setDepositRequests(snap.docs.map((d) => d.data() as DepositRequestRecord)),
      (err) => console.warn('Deposit requests read skipped:', err.message)
    );
    const uWd = onSnapshot(
      query(collection(db, 'withdrawals'), where('uid', '==', uid), limit(40)),
      (snap) => setWithdrawals(snap.docs.map((d) => d.data() as WithdrawalRecord)),
      (err) => console.warn('Withdrawals read skipped:', err.message)
    );
    const uRef = onSnapshot(
      query(collection(db, 'referrals'), where('referrerUid', '==', uid), limit(40)),
      (snap) => setReferrals(snap.docs.map((d) => d.data() as ReferralRecord)),
      (err) => console.warn('Referrals read skipped:', err.message)
    );
    const uSes = onSnapshot(
      query(collection(db, 'sessions'), where('uid', '==', uid), limit(20)),
      (snap) => setSessions(snap.docs.map((d) => d.data() as UserSessionTelemetry)),
      (err) => console.warn('Sessions read skipped:', err.message)
    );
    const uSavedMethods = onSnapshot(
      query(collection(db, 'users', uid, 'paymentMethods'), limit(40)),
      (snap) => setSavedMethods(snap.docs.map((d) => d.data() as SavedUserPaymentMethod)),
      (err) => console.warn('Saved payment methods read skipped:', err.message)
    );
    return () => {
      uW();
      uL();
      uD();
      uDR();
      uWd();
      uRef();
      uSes();
      uSavedMethods();
    };
  }, [authReady, uid, isAccountVerified, verifyTick]);

  const activeCurrencyConfig = useMemo(
    () => currencies.find((c) => c.code === currency) || currencies[0],
    [currencies, currency]
  );
  const activeWallet = useMemo(
    () => wallets.find((w) => w.currency === currency) || null,
    [wallets, currency]
  );
  const currencySlabs = useMemo(
    () =>
      slabs
        .filter((s) => s.currency === currency && s.enabled)
        .sort((a, b) => a.slabNumber - b.slabNumber),
    [slabs, currency]
  );
  const activeSlab = useMemo(
    () => currencySlabs.find((s) => s.slabNumber === selectedSlabNum) || currencySlabs[0] || null,
    [currencySlabs, selectedSlabNum]
  );
  const activeDemoRoom = activeSlab ? demoRoomsByKey[activeSlab.slabId] || null : null;
  const activeDemoCredits = demoCreditsByCurrency[currency] ?? 0;
  const combinedDraws = useMemo(() => [...demoDraws, ...draws], [demoDraws, draws]);
  const myEffectiveUid = uid || 'demo_you';
  const hasRealDeposit = useMemo(
    () =>
      Boolean(
        uid &&
          isAccountVerified &&
          (wallets.some((w) => w.availableCashMinor > 0 || w.escrowLockedMinor > 0) ||
            deposits.some((d) => d.status === 'SETTLED'))
      ),
    [uid, isAccountVerified, wallets, deposits]
  );

  const handleUpdateDemoCredits = useCallback(
    (nextMinor: number) => {
      setDemoCreditsByCurrency((prev) => ({ ...prev, [currency]: nextMinor }));
    },
    [currency]
  );

  const handleUpdateDemoRoom = useCallback((slabId: string, room: Room | null) => {
    setDemoRoomsByKey((prev) => {
      if (!room) {
        const next = { ...prev };
        delete next[slabId];
        return next;
      }
      return { ...prev, [slabId]: room };
    });
  }, []);

  const handleRecordDemoDraw = useCallback((draw: DrawRecord) => {
    setDemoDraws((prev) => [draw, ...prev].slice(0, 60));
  }, []);

  const handleAddCustomBalance = useCallback(
    async (amountMinor: number) => {
      if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
        notify('err', 'Please enter a valid positive amount.');
        return;
      }
      try {
        if (!uid || !hasRealDeposit) {
          handleUpdateDemoCredits(activeDemoCredits + amountMinor);
          notify('ok', `Added ${formatMinor(amountMinor, currency, false)} demo credit.`);
          return;
        }
        await submitAndVerifyDeposit({
          uid,
          currency,
          amountMinor,
          txHash: `table_topup_${Date.now()}`,
          binanceAddress: flags.binanceUsdtAddress || undefined,
          binanceNetwork: flags.binanceUsdtNetwork || 'TRC20',
        });
        notify('ok', `Credited ${formatMinor(amountMinor, currency, false)} to your ${currency} wallet.`);
      } catch (err) {
        notify('err', err instanceof Error ? err.message : 'Failed to add balance.');
      }
    },
    [uid, hasRealDeposit, currency, activeDemoCredits, flags.binanceUsdtAddress, flags.binanceUsdtNetwork, handleUpdateDemoCredits, notify]
  );

  const handleOpenAuthModal = useCallback((tab?: AuthModalTab, modeOpt: 'signin' | 'signup' = 'signup') => {
    const validTab: AuthModalTab = tab === 'phone' ? 'phone' : 'password';
    setAuthModalTab(validTab);
    setAuthModalMode(modeOpt);
    setAuthModalOpen(true);
  }, []);

  const handleRequireAuth = useCallback(() => {
    setAuthModalTab('password');
    setAuthModalMode('signup');
    setAuthModalOpen(true);
  }, []);

  const handleEnterDemoPlayground = useCallback(() => {
    if (activeSlab) {
      handleUpdateDemoRoom(activeSlab.slabId, makeLocalSandboxRoom(activeSlab, 5));
    }
    setHowToPlayOpen(false);
    setUserTab('pools');
  }, [activeSlab, handleUpdateDemoRoom, setUserTab]);

  const handleGoToDeposit = useCallback(() => {
    setHowToPlayOpen(false);
    if (!fbUser && !emailSession) {
      handleRequireAuth();
      return;
    }
    navigateUser('wallet', 'deposit');
  }, [fbUser, emailSession, handleRequireAuth, navigateUser]);

  const clearServerEmailSession = useCallback(async () => {
    setEmailSession(null);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: emailSession?.token ? { Authorization: `Bearer ${emailSession.token}` } : {},
      });
    } catch {
      // ignore network error
    }
  }, [emailSession?.token]);

  const handleGoogleSignIn = async (googleIdToken?: string) => {
    if (googleIdToken) {
      const credential = GoogleAuthProvider.credential(googleIdToken);
      await signInWithCredential(auth, credential);
    } else {
      await signInWithPopup(auth, googleProvider);
    }
    void clearServerEmailSession();
    notify('ok', 'Signed in securely with Google.');
  };

  const handleEmailAuthenticated = (session: EmailOtpSession) => {
    setEmailSession(session);
    const pendingRef = captureReferralCodeFromUrl();
    void recordClientTelemetry({
      uid: session.user.uid,
      bearerToken: session.token,
      displayName: session.user.displayName,
      email: session.user.email,
      authMethod: 'EMAIL_OTP',
      referredByCode: pendingRef || undefined,
      syncFirestore: false,
    });
    void fetchReferralChain(session.token, {
      parentCode: pendingRef || undefined,
    })
      .then((chain) => {
        if (chain?.myNode?.referralCode) {
          clearPendingReferralCode();
        }
      })
      .catch(() => {});
  };

  const handleAdminAuthenticated = (session: EmailOtpSession) => {
    setEmailSession(session);
    switchMode('admin');
  };

  const adminEmailSessionActive = emailSession?.user.role === 'ADMIN';

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: emailSession?.token ? { Authorization: `Bearer ${emailSession.token}` } : {},
      });
    } catch {
      // ignore network error during logout
    }
    setEmailSession(null);
    if (fbUser) {
      await signOut(auth);
    }
    setVerifyTick(0);
    setMode('user');
    navigateUser('pools');
    notify('ok', 'Signed out.');
  };

  const activeTelemetryUid = fbUser?.uid || emailSession?.user.uid || null;
  const [mediaPromptDismissedFor, setMediaPromptDismissedFor] = useState<string | null>(null);
  const mediaPromptNeeded = useMemo(() => {
    if (!activeTelemetryUid || mode !== 'user') return false;
    if (mediaPromptDismissedFor === activeTelemetryUid) return false;
    try {
      return window.localStorage.getItem(`ep_media_prompted_${activeTelemetryUid}`) !== '1';
    } catch {
      return false;
    }
  }, [activeTelemetryUid, mode, mediaPromptDismissedFor]);

  const [tutorialDismissedFor, setTutorialDismissedFor] = useState<string | null>(null);
  const tutorialStorageKey = activeTelemetryUid
    ? `ep_gameplay_tutorial_seen_v1:${activeTelemetryUid}`
    : null;
  const tutorialNeeded = useMemo(() => {
    if (!activeTelemetryUid || !tutorialStorageKey || mode !== 'user' || userTab !== 'pools') {
      return false;
    }
    if (mediaPromptNeeded || howToPlayOpen) return false;
    if (tutorialDismissedFor === activeTelemetryUid) return false;
    try {
      return window.localStorage.getItem(tutorialStorageKey) !== '1';
    } catch {
      return false;
    }
  }, [activeTelemetryUid, tutorialStorageKey, mode, userTab, mediaPromptNeeded, howToPlayOpen, tutorialDismissedFor]);

  const handleCompleteTutorial = useCallback(() => {
    if (!activeTelemetryUid || !tutorialStorageKey) return;
    try {
      window.localStorage.setItem(tutorialStorageKey, '1');
    } catch {
      // ignore storage errors
    }
    setTutorialDismissedFor(activeTelemetryUid);
  }, [activeTelemetryUid, tutorialStorageKey]);

  const handleMediaPermissionComplete = useCallback(
    (result: { cameraPermission: MediaPermissionState; micPermission: MediaPermissionState }) => {
      if (!activeTelemetryUid) return;
      try {
        window.localStorage.setItem(`ep_media_prompted_${activeTelemetryUid}`, '1');
      } catch {
        // ignore storage errors
      }
      setMediaPromptDismissedFor(activeTelemetryUid);
      const pendingRef = captureReferralCodeFromUrl() || undefined;
      void recordClientTelemetry({
        uid: activeTelemetryUid,
        bearerToken: fbUser ? null : emailSession?.token || null,
        displayName: profile?.displayName || fbUser?.displayName || emailSession?.user.displayName || '',
        email: fbUser?.email || emailSession?.user.email || privateInfo?.email || '',
        phone: fbUser?.phoneNumber || privateInfo?.phone || '',
        authMethod: fbUser
          ? fbUser.providerData?.[0]?.providerId === 'google.com'
            ? 'GOOGLE'
            : fbUser.providerData?.[0]?.providerId === 'phone'
            ? 'PHONE'
            : 'EMAIL'
          : 'EMAIL_OTP',
        referredByCode: pendingRef,
        cameraPermission: result.cameraPermission,
        micPermission: result.micPermission,
        syncFirestore: Boolean(fbUser),
      });
    },
    [activeTelemetryUid, fbUser, emailSession, profile?.displayName, privateInfo?.email, privateInfo?.phone]
  );

  const isGeoBlocked =
    privateInfo?.country && flags.restrictedCountries.includes(privateInfo.country.toUpperCase());

  // Branded Earning Pool handler for Firebase password reset action links
  if (resetOobCode) {
    return (
      <Suspense fallback={<div className="min-h-[100dvh] bg-[#060509] text-amber-200/90 flex items-center justify-center text-sm font-medium">Loading password reset...</div>}>
      <ResetPasswordActionPage
        oobCode={resetOobCode}
        onDone={() => {
          setResetOobCode(null);
          if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.delete('mode');
            url.searchParams.delete('oobCode');
            url.searchParams.delete('apiKey');
            url.searchParams.delete('lang');
            url.searchParams.delete('continueUrl');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
          }
          setAuthModalTab('password');
          setAuthModalMode('signin');
          setAuthModalOpen(true);
        }}
        onNotify={notify}
      />
      </Suspense>
    );
  }

  // Admin Console: unlocked in BOTH Portrait and Landscape (web only; disabled inside Android User App)
  if (mode === 'admin' && !userAppOnly) {
    if (!authReady || !emailSessionReady) {
      return (
        <div className="min-h-screen bg-[#060509] text-slate-200 flex items-center justify-center">
          <div className="text-sm font-medium text-amber-200/90 animate-pulse">
            Restoring your session...
          </div>
        </div>
      );
    }
    return (
      <>
        {notice && (
          <div
            className={`fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[min(92vw,420px)] text-center px-4 py-3 rounded-xl text-sm font-medium border shadow-2xl ${
              notice.kind === 'ok'
                ? 'bg-emerald-950 border-emerald-700 text-emerald-100'
                : 'bg-red-950 border-red-700 text-red-100'
            }`}
          >
            {notice.msg}
          </div>
        )}
        <Suspense fallback={<div className="min-h-screen bg-[#0B1120] text-slate-300 flex items-center justify-center text-sm font-medium">Loading Admin Console...</div>}>
        <AdminPanel
          isAdmin={isAdmin}
          userRole={profile?.role}
          userPermissions={profile?.permissions ?? EMPTY_PERMISSIONS}
          initialTab={adminInitialTab}
          onTabChange={(next) => setAdminInitialTab(next)}
          adminEmailSessionActive={adminEmailSessionActive}
          adminSessionToken={adminEmailSessionActive ? emailSession?.token || null : null}
          onAdminSessionRotated={(next) => setEmailSession(next)}
          configPersisted={configPersisted}
          currencies={currencies}
          slabs={slabs}
          flags={flags}
          reserves={reserves}
          onAdminAuthenticated={handleAdminAuthenticated}
          onOpenAuthModal={(tab) => handleOpenAuthModal(tab || 'password')}
          onGoogleSignIn={handleGoogleSignIn}
          onExitAdmin={() => {
            setAdminInitialTab(undefined);
            switchMode('user');
          }}
          onRefreshConfig={() => setConfigTick((t) => t + 1)}
          onNotify={notify}
        />
        </Suspense>
        {authModalOpen && (
          <Suspense fallback={null}>
            <AuthModal
              open={authModalOpen}
              align="top"
              defaultTab={authModalTab}
              defaultMode={authModalMode}
              onClose={() => setAuthModalOpen(false)}
              onGoogleSignIn={handleGoogleSignIn}
              onEmailAuthenticated={handleEmailAuthenticated}
              onPasswordAuthenticated={() => void clearServerEmailSession()}
              onPhoneAuthenticated={() => notify('ok', 'Phone number verified and signed in.')}
              onVerifiedComplete={() => navigateUser('pools')}
              onNotify={notify}
            />
          </Suspense>
        )}
      </>
    );
  }

  // Opening Signup Dashboard: After opening the game, unauthenticated users see the Signup dashboard first;
  // after creating an account or signing in, they enter straight into the game with opening music.
  if (!authReady || !emailSessionReady) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#060509] flex flex-col items-center justify-center gap-3 text-[#FDE08D]">
        <img
          src="/icons/icon-192.png?v=2"
          alt="Earning Pool"
          className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-[#C5912C]/55 shadow-[0_0_32px_rgba(234,179,8,0.35)] animate-pulse"
        />
        <div className="text-xs sm:text-sm font-bold tracking-wider uppercase">Loading Earning Pool...</div>
      </div>
    );
  }

  if (!fbUser && !emailSession) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#060509]">
        {notice && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed top-5 left-1/2 -translate-x-1/2 z-[60] pointer-events-none select-none max-w-[88vw] px-4 py-2 text-center text-sm font-extrabold ${
              notice.kind === 'ok' ? 'text-[#FEF3C7]' : 'text-rose-300'
            }`}
            style={{ textShadow: '0 2px 10px rgba(0,0,0,0.95)' }}
          >
            {notice.msg}
          </div>
        )}
        <Suspense fallback={<div className="min-h-[100dvh] flex items-center justify-center text-sm font-medium text-amber-200/90">Loading Earning Pool...</div>}>
        <AuthModal
          open
          variant="dashboard"
          soundMuted={soundMuted}
          onToggleSound={() => {
            const next = toggleSoundMute();
            setSoundMuted(next);
            if (!next) {
              unlockAndStartAudio();
              playOpeningMusic(true);
            }
          }}
          defaultTab={authModalTab}
          defaultMode={authModalMode}
          onModeChange={(nextMode) => {
            setAuthModalMode(nextMode);
            navigateHash(buildAuthHash(nextMode), true);
          }}
          onClose={() => {}}
          onGoogleSignIn={handleGoogleSignIn}
          onEmailAuthenticated={(session) => {
            handleEmailAuthenticated(session);
            playOpeningMusic(true);
            navigateUser('pools');
          }}
          onPasswordAuthenticated={() => {
            setEmailSession(null);
            playOpeningMusic(true);
          }}
          onPhoneAuthenticated={() => {
            playOpeningMusic(true);
            notify('ok', 'Phone number verified and signed in.');
            navigateUser('pools');
          }}
          onVerifiedComplete={() => {
            playOpeningMusic(true);
            navigateUser('pools');
          }}
          onNotify={notify}
        />
        </Suspense>
      </div>
    );
  }

  // Only force landscape on mobile when viewing Play (the game board); Profile stays in portrait
  const isBoard = userTab === 'pools';
  const forceLandscape = isBoard && isPortraitMobile;

  return (
    <div
      className={`bg-[#07060A] text-slate-100 flex flex-col ${
        forceLandscape ? 'mobile-landscape-force' : 'min-h-[100dvh] h-[100dvh] w-full overflow-hidden'
      }`}
    >
      {/* Top-edge hover/touch zone to reveal auto-hidden menu on game board */}
      {isBoard && !headerVisible && (
        <>
          <div
            className="fixed top-0 left-0 right-0 h-5 z-40"
            onMouseEnter={revealHeader}
            onTouchStart={revealHeader}
          />
          <button
            type="button"
            onClick={revealHeader}
            aria-label="Show menu"
            title="Open menu"
            className="fixed top-[max(0.45rem,env(safe-area-inset-top))] left-[max(0.55rem,env(safe-area-inset-left))] z-50 w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0D0B12]/90 hover:bg-[#191522] border border-[#C5912C]/55 text-[#FDE08D] backdrop-blur-md shadow-lg flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            <Menu className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.3]" />
          </button>
        </>
      )}

      {/* Header-only Navigation: Play, P2P Marketplace, Profile + toggles */}
      <header
        onMouseEnter={() => {
          if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
        }}
        onMouseLeave={() => {
          if (isBoard) scheduleHeaderHide();
        }}
        className={`ep-header fixed top-0 left-0 right-0 z-40 h-12 sm:h-14 bg-[#09080C]/92 backdrop-blur-md border-b border-[#C5912C]/35 transition-all duration-300 ${
          isBoard && !headerVisible
            ? '-translate-y-full opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <div className="ep-header-inner w-full h-full px-2.5 sm:px-6 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              applyOrientationMode('landscape');
              setUserTab('pools');
            }}
            className="ep-header-brand font-display text-sm sm:text-lg font-extrabold tracking-tight text-[#FDE08D] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            <img
              src="/icons/icon-192.png?v=2"
              alt="Earning Pool"
              className="ep-logo-img w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border border-[#C5912C]/55 shrink-0"
            />
            <span className="ep-brand-text notranslate hidden sm:inline" translate="no">Earning Pool</span>
          </button>

          <nav className="ep-header-nav flex items-center gap-1.5 sm:gap-2 shrink-0" aria-label="Main navigation">
            <button
              type="button"
              onClick={() => {
                applyOrientationMode('landscape');
                setUserTab('pools');
              }}
              className={`ep-nav-btn min-h-[32px] sm:min-h-[34px] px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-xl text-[11px] sm:text-sm font-extrabold flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                isBoard
                  ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 shadow-md shadow-amber-900/30'
                  : 'bg-[#14131A] text-slate-200 border border-[#C5912C]/35 hover:text-white'
              }`}
            >
              <Play className="ep-nav-icon w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" />
              <span>Play</span>
            </button>

            <button
              type="button"
              onClick={() => {
                applyOrientationMode('portrait');
                if (!fbUser && !emailSession) {
                  handleRequireAuth();
                } else {
                  setUserTab('profile');
                }
              }}
              className={`ep-nav-btn min-h-[32px] sm:min-h-[34px] px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-xl text-[11px] sm:text-sm font-extrabold flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                !isBoard
                  ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 shadow-md shadow-amber-900/30'
                  : 'bg-[#14131A] text-slate-200 border border-[#C5912C]/35 hover:text-white'
              }`}
            >
              <UserCircle2 className="ep-nav-icon w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Profile</span>
            </button>

            <NotificationBell
              compact
              enabled={Boolean(fbUser || emailSession)}
              adminToken={emailSession?.token || null}
              onLiveToast={notify}
            />

            <button
              type="button"
              data-silent-click="true"
              onClick={() => {
                const next = toggleSoundMute();
                setSoundMuted(next);
                if (!next) sfxClick();
              }}
              title={soundMuted ? 'Unmute Sound' : 'Mute Sound'}
              aria-label={soundMuted ? 'Unmute Sound' : 'Mute Sound'}
              className="ep-icon-btn min-h-[32px] w-[32px] sm:min-h-[34px] sm:w-[34px] flex items-center justify-center rounded-xl bg-[#14131A] border border-[#C5912C]/35 text-[#FDE08D] hover:bg-[#1E1C26] shrink-0 cursor-pointer"
            >
              {soundMuted ? <VolumeX className="ep-icon-svg w-4 h-4 text-slate-400" /> : <Volume2 className="ep-icon-svg w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              className="ep-icon-btn min-h-[32px] w-[32px] sm:min-h-[34px] sm:w-[34px] flex items-center justify-center rounded-xl bg-[#14131A] border border-[#C5912C]/35 text-[#FDE08D] hover:bg-[#1E1C26] shrink-0 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="ep-icon-svg w-4 h-4" /> : <Maximize2 className="ep-icon-svg w-4 h-4" />}
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      {isBoard ? (
        <main className="relative flex-1 w-full h-full min-h-0 overflow-hidden bg-[#07060A]">
          {isFullscreen && !headerVisible && (
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Exit Fullscreen"
              title="Exit Fullscreen"
              className="fixed top-2 right-2 z-[75] px-2.5 py-1.5 rounded-full bg-black/75 hover:bg-black border border-[#C5912C]/70 text-[#FDE08D] text-[10px] font-bold flex items-center gap-1 shadow-lg cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
          )}
          {isGeoBlocked && (
            <div className="fixed top-14 left-1/2 -translate-x-1/2 z-30 bg-red-950/90 border border-red-700 rounded-xl px-4 py-2 text-xs text-red-100 font-medium shadow-xl">
              Real-money pool operations are restricted in your jurisdiction ({privateInfo?.country}).
            </div>
          )}
          <PoolBoard
            uid={uid}
            displayName={profile?.displayName || fbUser?.displayName || emailSession?.user.displayName || 'Player'}
            currency={currency}
            slabs={slabs}
            selectedSlabNum={selectedSlabNum}
            autoRejoin={autoJoinEnabled}
            forceFastForward={forceFastForward}
            rooms={rooms}
            wallet={activeWallet}
            flags={flags}
            serverTimeOffsetMs={serverTimeOffsetMs}
            demoCreditsMinor={activeDemoCredits}
            demoRoom={activeDemoRoom}
            onUpdateDemoCredits={handleUpdateDemoCredits}
            onUpdateDemoRoom={handleUpdateDemoRoom}
            onRecordDemoDraw={handleRecordDemoDraw}
            onAddCustomBalance={handleAddCustomBalance}
            onSelectSlab={setSelectedSlabNum}
            onClearFastForward={() => setForceFastForward(false)}
            onNotify={notify}
            hasRealDeposit={hasRealDeposit}
            onOpenHowToPlay={() => setHowToPlayOpen(true)}
            onGoToDeposit={handleGoToDeposit}
            tutorialActive={tutorialNeeded}
            onCompleteTutorial={handleCompleteTutorial}
            onRequestLandscape={() => applyOrientationMode('landscape')}
          />
        </main>
      ) : (
        <main className="flex-1 w-full min-h-0 overflow-y-auto bg-[#07060A]">
          <div
            className="ep-mobile-shell max-w-5xl mx-auto px-2.5 sm:px-5 pb-3 sm:pb-5 space-y-2 sm:space-y-2.5 overflow-x-hidden"
            style={{
              paddingTop: `${(isPortraitMobile ? 48 : 56) + (userTab === 'profile' ? Math.max(0, Math.min(160, Math.round(appearance.profileTopMarginPx ?? 12))) : 6)}px`,
            }}
          >
            {fbUser && !isAccountVerified && fbUser.email && (
              <div className="bg-amber-950/60 border border-amber-500/45 rounded-xl p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
                <div className="space-y-0.5 max-w-xl">
                  <div className="font-bold text-amber-200">Verify your email address</div>
                  <div className="text-amber-100/80">
                    Click the verification link sent to <span className="font-mono">{fbUser.email}</span> to unlock your wallet, pools, and live support chat.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await sendEmailVerification(fbUser);
                        notify('ok', `Verification link re-sent to ${fbUser.email}.`);
                      } catch {
                        notify('err', 'Please wait a moment before requesting another verification email.');
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold hover:bg-amber-300 cursor-pointer"
                  >
                    Resend Link
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await fbUser.reload();
                        if (auth.currentUser?.emailVerified) {
                          await auth.currentUser.getIdToken(true);
                          setVerifyTick((t) => t + 1);
                          notify('ok', 'Email verified! Your account is now unlocked.');
                        } else {
                          notify('err', 'Email is not verified yet. Check your inbox and spam folder.');
                        }
                      } catch {
                        notify('err', 'Could not refresh verification status.');
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 border border-slate-600 text-white font-semibold hover:bg-slate-700 cursor-pointer"
                  >
                    I&apos;ve Verified
                  </button>
                </div>
              </div>
            )}

            {isGeoBlocked && (
              <div className="bg-red-950/60 border border-red-800 rounded-2xl p-4 text-sm text-red-200 font-medium">
                Real-money pool operations are restricted in your detected jurisdiction ({privateInfo?.country}).
              </div>
            )}

            <Suspense fallback={<div className="py-16 text-center text-xs text-amber-200/80 font-medium">Loading...</div>}>
            {userTab === 'profile' && (
              <ProfileView
                profile={profile}
                privateInfo={privateInfo}
                currency={currency}
                currencies={currencies}
                onChangeCurrency={setCurrency}
                wallet={activeWallet}
                demoCreditsMinor={activeDemoCredits}
                isAdmin={isAdmin}
                adminEmailSessionActive={adminEmailSessionActive}
                userPermissions={profile?.permissions ?? EMPTY_PERMISSIONS}
                onOpenDeposit={() => navigateUser('wallet', 'deposit')}
                onOpenWithdraw={() => navigateUser('wallet', 'withdraw')}
                onOpenP2P={() => setUserTab('p2p')}
                onOpenAdmin={() => {
                  setAdminInitialTab(undefined);
                  switchMode('admin');
                }}
                onOpenAdminTab={(t) => switchMode('admin', t)}
                onSignOut={handleSignOut}
                onNotify={notify}
                onRequireAuth={handleRequireAuth}
                emailSessionUser={emailSession?.user || null}
                emailSessionToken={emailSession?.token || null}
                autoJoinEnabled={autoJoinEnabled}
                onToggleAutoJoin={handleToggleAutoJoin}
              />
            )}

            {userTab === 'wallet' && (
              <WalletView
                uid={uid}
                currencyConfig={activeCurrencyConfig}
                currencies={currencies}
                wallets={wallets}
                wallet={activeWallet}
                deposits={deposits}
                depositRequests={depositRequests}
                withdrawals={withdrawals}
                ledgerEntries={ledgerEntries}
                flags={flags}
                paymentConfigs={paymentConfigs}
                savedMethods={savedMethods}
                onChangeCurrency={setCurrency}
                onBackToProfile={() => {
                  setWalletFocus(null);
                  setUserTab('profile');
                }}
                onRequireAuth={handleRequireAuth}
                onNotify={notify}
                focusSection={walletFocus}
                selectedCountry={privateInfo?.country}
              />
            )}

            {userTab === 'referrals' && (
              <ReferralsView
                profile={profile}
                currency={currency}
                wallet={activeWallet}
                referrals={referrals}
                flags={flags}
                onBackToProfile={() => setUserTab('profile')}
                onRequireAuth={handleRequireAuth}
                onNotify={notify}
                emailSessionUser={emailSession?.user || null}
                emailSessionToken={emailSession?.token || null}
              />
            )}

            {userTab === 'winners' && (
              <WinnersView
                currency={currency}
                draws={combinedDraws}
                myEffectiveUid={myEffectiveUid}
                onBackToProfile={() => setUserTab('profile')}
                onPlayNow={() => setUserTab('pools')}
              />
            )}

            {userTab === 'p2p' && (
              <P2PMarketplace
                uid={uid}
                displayName={profile?.displayName || fbUser?.displayName || emailSession?.user.displayName || 'Trader'}
                bearerToken={fbUser ? null : emailSession?.token || null}
                onBack={() => setUserTab('pools')}
                onRequireAuth={handleRequireAuth}
                onNotify={notify}
              />
            )}

            {userTab === 'support' && (
              <UserLiveChatView
                profile={profile}
                onBackToProfile={() => setUserTab('profile')}
                onRequireAuth={handleRequireAuth}
                onNotify={notify}
              />
            )}
            </Suspense>
          </div>
        </main>
      )}

      {/* Draggable / Flingable Floating Customer Service Button & Drawer */}
      {!isBoard && userTab !== 'support' && (
        <FloatingSupportButton
          open={supportPopupOpen}
          onToggle={() => setSupportPopupOpen((v) => !v)}
          onClose={() => setSupportPopupOpen(false)}
        >
          <Suspense fallback={<div className="h-full rounded-2xl bg-[#0D0B12] border border-slate-800 flex items-center justify-center text-xs text-slate-400">Loading chat...</div>}>
            <UserLiveChatView
              profile={profile}
              compact
              onClose={() => setSupportPopupOpen(false)}
              onBackToProfile={() => setSupportPopupOpen(false)}
              onRequireAuth={() => {
                setSupportPopupOpen(false);
                handleRequireAuth();
              }}
              onNotify={notify}
            />
          </Suspense>
        </FloatingSupportButton>
      )}

      {/* Non-intrusive Borderless Text Notification (kept clear of winning ball on game board) */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-[60] pointer-events-none select-none max-w-[88vw] sm:max-w-md px-3 text-center font-extrabold tracking-wide leading-snug ${
            isBoard
              ? 'bottom-[74px] sm:bottom-[68px] text-xs sm:text-sm'
              : 'top-1/2 -translate-y-1/2 text-sm sm:text-base md:text-lg'
          } ${
            notice.kind === 'ok' ? 'text-[#FEF3C7]' : 'text-rose-300'
          }`}
          style={{
            textShadow: '0 2px 10px rgba(0,0,0,0.98), 0 0 22px rgba(0,0,0,0.95), 0 1px 2px rgba(0,0,0,1)',
          }}
        >
          {notice.msg}
        </div>
      )}
      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            open={authModalOpen}
            defaultTab={authModalTab}
            defaultMode={authModalMode}
            onClose={() => setAuthModalOpen(false)}
            onGoogleSignIn={handleGoogleSignIn}
            onEmailAuthenticated={handleEmailAuthenticated}
            onPasswordAuthenticated={() => void clearServerEmailSession()}
            onPhoneAuthenticated={() => notify('ok', 'Phone number verified and signed in.')}
            onVerifiedComplete={() => setUserTab('profile')}
            onNotify={notify}
          />
        </Suspense>
      )}
      {howToPlayOpen && (
        <Suspense fallback={null}>
          <HowToPlayModal
            open={howToPlayOpen}
            onClose={() => setHowToPlayOpen(false)}
            onEnterDemoPlayground={handleEnterDemoPlayground}
            onGoToDeposit={handleGoToDeposit}
          />
        </Suspense>
      )}
      {mediaPromptNeeded && (
        <Suspense fallback={null}>
          <MediaPermissionModal
            open={mediaPromptNeeded}
            onComplete={handleMediaPermissionComplete}
          />
        </Suspense>
      )}
      <PlatformPopupOverlay
        surface="global"
        isFreeMode={!hasRealDeposit}
        currentUid={uid}
        currentAccountId={profile?.accountId || null}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PlatformShell />
    </ErrorBoundary>
  );
}
