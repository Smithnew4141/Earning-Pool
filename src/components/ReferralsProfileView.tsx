import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Gift,
  Globe,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Music,
  Play,
  RefreshCw,
  RotateCcw,
  Share2,
  Shield,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getGlobalAudioConfig,
  getUserAudioPrefs,
  previewAudioSlot,
  previewVoiceAnnouncement,
  resetUserAudioPrefs,
  stopPreviewAudio,
  updateUserAudioPrefs,
  updateUserSlotPref,
  updateUserVoiceForLanguage,
  type UserAudioPrefs,
} from '../lib/audio';
import { SearchableSelect, type SearchableOption } from './SearchableSelect';
import {
  buildReferralInviteMessage,
  getApkDownloadUrl,
  getReferralWebUrl,
  isUserAppOnly,
} from '../lib/appRuntime';
import { copyTextToClipboard } from '../lib/clipboard';
import { formatMinor, isHighUnitCurrency } from '../lib/config';
import { getWorldCurrency, WORLD_CURRENCIES } from '../lib/globalPayments';
import {
  applySiteLanguage,
  getLanguageLabel,
  getSavedSiteLanguage,
  GOOGLE_TRANSLATE_LANGUAGES,
} from '../lib/languages';
import {
  ensureSpeechVoicesWarmed,
  getVoicesForLanguage,
  normalizeAnnouncementLang,
} from '../lib/voiceAnnouncement';
import {
  creditReferralBonusLockDemo,
  unlockReferralBonusIfEligible,
} from '../lib/ledgerEngine';
import {
  APK_CONFIG_UPDATED_EVENT,
  DEFAULT_APK_CONFIG,
  DEFAULT_POLICIES,
  DEFAULT_REFERRAL_RATES,
  fetchApkConfig,
  fetchPlatformPolicies,
  fetchReferralChain,
  fetchReferralRates,
  POLICIES_UPDATED_EVENT,
  REFERRAL_RATES_UPDATED_EVENT,
  type ApkDownloadConfig,
} from '../lib/platformApi';
import {
  ALL_ADMIN_PERMISSIONS,
  AUDIO_SLOT_META,
  type AdminPermissionKey,
  type AudioGlobalConfig,
  type AudioSlotKey,
  type CurrencyCode,
  type CurrencyConfig,
  type PlatformPoliciesConfig,
  type ReferralRecord,
  type ReferralTierRates,
  type SystemFlags,
  type UserPrivateInfo,
  type UserProfile,
  type Wallet,
} from '../types/platform';

type AdminMaintenanceTab =
  | 'treasury'
  | 'deposit_withdraw'
  | 'telemetry'
  | 'referrals'
  | 'support'
  | 'customize'
  | 'config'
  | 'qa';

const PERMISSION_TO_TAB: Record<AdminPermissionKey, AdminMaintenanceTab> = {
  manage_treasury: 'treasury',
  manage_deposits: 'deposit_withdraw',
  manage_withdrawals: 'deposit_withdraw',
  manage_users: 'telemetry',
  manage_referrals: 'referrals',
  manage_support: 'support',
  manage_music: 'customize',
  manage_themes: 'customize',
  manage_config: 'config',
  manage_qa: 'qa',
};

interface ReferralsViewProps {
  profile: UserProfile | null;
  currency: CurrencyCode;
  wallet: Wallet | null;
  referrals: ReferralRecord[];
  flags: SystemFlags;
  onBackToProfile: () => void;
  onRequireAuth: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
  emailSessionUser?: { uid: string; email: string; displayName: string; role?: 'USER' | 'ADMIN'; provider: 'email' } | null;
  emailSessionToken?: string | null;
}

export function ReferralsView({
  profile,
  currency,
  wallet,
  referrals,
  flags,
  onBackToProfile,
  onRequireAuth,
  onNotify,
  emailSessionUser,
  emailSessionToken,
}: ReferralsViewProps) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [mlmRefCode, setMlmRefCode] = useState('');

  useEffect(() => {
    let active = true;
    const hasIdentity = Boolean(profile || emailSessionUser);
    if (!hasIdentity) {
      setMlmRefCode('');
      return () => {
        active = false;
      };
    }
    void fetchReferralChain(emailSessionToken || null, { defaultCode: profile?.referralCode })
      .then((chain) => {
        if (active && chain?.myNode?.referralCode) {
          setMlmRefCode(chain.myNode.referralCode);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [profile?.uid, profile?.referralCode, emailSessionUser?.uid, emailSessionToken]);

  const activeReferralCode = mlmRefCode || profile?.referralCode || '';
  const hasSignedInIdentity = Boolean(profile || emailSessionUser);
  const referralUrl = getReferralWebUrl(activeReferralCode);
  const referralApkUrl = activeReferralCode ? getApkDownloadUrl(activeReferralCode) : '';
  const referralInviteText = buildReferralInviteMessage(activeReferralCode);
  const referralDisplayText =
    referralUrl || (hasSignedInIdentity ? 'Generating referral link...' : 'Sign in to get your link');

  const poolsPlayed = wallet?.poolsPlayedCount ?? 0;
  const turnover = wallet?.totalTurnoverMinor ?? 0;
  const poolProgress = Math.min(100, Math.round((poolsPlayed / Math.max(1, flags.referralMinPools)) * 100));
  const turnoverProgress = Math.min(
    100,
    Math.round((turnover / Math.max(1, flags.referralMinTurnoverMinor)) * 100)
  );

  const canUnlock =
    (wallet?.lockedRefBonusMinor ?? 0) > 0 &&
    poolsPlayed >= flags.referralMinPools &&
    turnover >= flags.referralMinTurnoverMinor;

  const handleCopy = async () => {
    if (!referralInviteText) {
      if (!hasSignedInIdentity) onRequireAuth();
      return;
    }
    const ok = await copyTextToClipboard(referralInviteText);
    if (ok) {
      setCopied(true);
      onNotify('ok', `Copied referral link, APK download link & code (${activeReferralCode}).`);
      setTimeout(() => setCopied(false), 1800);
    } else {
      onNotify('err', 'Could not copy automatically. Long-press or select the link to copy it.');
    }
  };

  const handleShare = async () => {
    if (!referralInviteText) {
      if (!hasSignedInIdentity) onRequireAuth();
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join Earning Pool',
          text: referralInviteText,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    await handleCopy();
  };

  const handleCreditTestBonus = async () => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    setBusy('credit');
    try {
      const sampleDeposit = isHighUnitCurrency(currency) ? 1000000 : currency === 'BRL' ? 50000 : 10000;
      const rec = await creditReferralBonusLockDemo({
        referrerUid: profile.uid,
        currency,
        firstDepositMinor: sampleDeposit,
        bonusBps: flags.referralBonusBps,
        referredDisplayName: 'QA Referred User',
      });
      onNotify('ok', `Credited ${formatMinor(rec.bonusAmountMinor, currency)} (5%) to locked referral bonus.`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to record referral bonus.');
    } finally {
      setBusy(null);
    }
  };

  const handleUnlock = async () => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    setBusy('unlock');
    try {
      const amt = await unlockReferralBonusIfEligible({
        uid: profile.uid,
        currency,
        flags,
      });
      onNotify('ok', `Unlocked ${formatMinor(amt, currency)} into withdrawable balance.`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Unlock threshold not met.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2 sm:space-y-2.5">
      <button
        type="button"
        onClick={onBackToProfile}
        className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#F5D377] hover:text-[#FEF08A] cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Profile</span>
      </button>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-3 items-stretch">
        <div className="lg:col-span-7 bg-[#0F1014] border border-[#C5912C]/40 rounded-2xl p-3 sm:p-4 space-y-2.5">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-white leading-tight">5% Referral Bonus</h2>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              Confirmed first deposits credit 5% to your locked referral bonus balance.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-400">
              <span className="truncate">Your referral link (Web + APK + Code)</span>
              {activeReferralCode && (
                <span className="font-mono font-bold text-emerald-300 shrink-0 notranslate" translate="no">
                  {activeReferralCode}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <code className="flex-1 text-[11px] font-mono bg-[#07060A] border border-slate-800 rounded-xl px-2.5 py-2 truncate text-slate-200">
                {referralDisplayText}
              </code>
              <button
                type="button"
                disabled={!referralInviteText && hasSignedInIdentity}
                onClick={() => void handleCopy()}
                className="min-h-[34px] px-2.5 py-1.5 text-[11px] font-semibold bg-slate-800 border border-slate-700 rounded-xl text-white hover:bg-slate-700 cursor-pointer flex items-center gap-1 shrink-0 disabled:opacity-50"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                disabled={!referralInviteText && hasSignedInIdentity}
                onClick={() => void handleShare()}
                className="min-h-[34px] px-2.5 py-1.5 text-[11px] font-bold bg-emerald-500/15 border border-emerald-500/45 rounded-xl text-emerald-300 hover:bg-emerald-500/25 cursor-pointer flex items-center gap-1 shrink-0 disabled:opacity-50"
                title="Share Referral & APK Link"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Share</span>
              </button>
            </div>
            {referralApkUrl && (
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                <Download className="w-3 h-3 text-emerald-400 shrink-0" />
                <span className="shrink-0">APK:</span>
                <a
                  href={referralApkUrl}
                  download="EarningPool.apk"
                  className="font-mono text-emerald-300 hover:text-emerald-200 underline underline-offset-2 truncate notranslate"
                  translate="no"
                >
                  {referralApkUrl}
                </a>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleCreditTestBonus}
              disabled={busy !== null}
              className="min-h-[36px] px-2.5 py-1.5 text-[11px] font-semibold bg-amber-500/10 text-amber-200 border border-amber-400/30 rounded-xl hover:bg-amber-500/20 cursor-pointer disabled:opacity-50"
            >
              {busy === 'credit' ? 'Crediting...' : 'Test 5% Bonus Lock'}
            </button>
            <button
              type="button"
              onClick={handleUnlock}
              disabled={busy !== null || !canUnlock}
              className="min-h-[36px] px-2.5 py-1.5 text-[11px] font-bold bg-emerald-400 text-slate-950 rounded-xl hover:bg-emerald-300 cursor-pointer disabled:opacity-40"
            >
              {busy === 'unlock' ? 'Unlocking...' : 'Unlock to Withdrawable'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0F1014] border border-[#2C2D33] rounded-2xl p-3 sm:p-4 space-y-2.5 flex flex-col justify-center">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-400">Locked Bonus ({currency})</span>
            <span className="text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-400">
              {formatMinor(wallet?.lockedRefBonusMinor ?? 0, currency)}
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5">
            <div>
              <div className="flex justify-between text-[10px] mb-1">
                <span className="text-slate-300">Rounds played</span>
                <span className="font-mono tabular-nums text-white">
                  {poolsPlayed} / {flags.referralMinPools}
                </span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-amber-400 transition-all" style={{ width: `${poolProgress}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[10px] mb-1">
                <span className="text-slate-300">Turnover</span>
                <span className="font-mono tabular-nums text-white truncate ml-1">
                  {formatMinor(turnover, currency, false)} / {formatMinor(flags.referralMinTurnoverMinor, currency, false)}
                </span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-400 transition-all" style={{ width: `${turnoverProgress}%` }} />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#0F1014] border border-[#2C2D33] rounded-2xl overflow-hidden">
        <div className="px-3 py-2 sm:px-4 sm:py-2.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-xs sm:text-sm font-semibold text-white">Referred Accounts</h3>
          <span className="text-[11px] font-mono tabular-nums text-slate-400">{referrals.length} total</span>
        </div>
        {referrals.length === 0 ? (
          <div className="px-3 py-5 text-center text-xs text-slate-400">
            No referred users yet. Share your link to earn 5% bonuses.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[38vh] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#07060A] text-[10px] font-medium text-slate-400 border-b border-slate-800 sticky top-0">
                <tr>
                  <th className="px-3 py-2">User</th>
                  <th className="px-2.5 py-2">Cur</th>
                  <th className="px-2.5 py-2">Status</th>
                  <th className="px-2.5 py-2 text-right">Locked Bonus</th>
                  <th className="px-3 py-2 text-right">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {referrals.map((r) => (
                  <tr key={r.referralId}>
                    <td className="px-3 py-2 font-medium text-white whitespace-nowrap">{r.referredDisplayName}</td>
                    <td className="px-2.5 py-2 font-mono text-[11px] text-slate-300">{r.currency}</td>
                    <td className="px-2.5 py-2 text-[11px] text-slate-300">{r.status}</td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-emerald-400">
                      {formatMinor(r.bonusAmountMinor, r.currency, false)}
                    </td>
                    <td className="px-3 py-2 text-right text-[11px] text-slate-400 whitespace-nowrap">
                      {r.deviceRiskFlag ? 'Shared device' : 'Clear'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

interface ProfileViewProps {
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  currency: CurrencyCode;
  currencies?: CurrencyConfig[];
  onChangeCurrency?: (code: CurrencyCode) => void;
  wallet: Wallet | null;
  demoCreditsMinor: number;
  isAdmin: boolean;
  adminEmailSessionActive?: boolean;
  userPermissions?: AdminPermissionKey[];
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
  onOpenP2P?: () => void;
  onOpenAdmin: () => void;
  onOpenAdminTab?: (tab: AdminMaintenanceTab) => void;
  onSignOut: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
  onRequireAuth: () => void;
  emailSessionUser?: { uid: string; email: string; displayName: string; role?: 'USER' | 'ADMIN'; provider: 'email' } | null;
  emailSessionToken?: string | null;
  autoJoinEnabled?: boolean;
  onToggleAutoJoin?: (next: boolean) => void;
}

export function ProfileView({
  profile,
  privateInfo,
  currency,
  currencies = [],
  onChangeCurrency,
  wallet,
  demoCreditsMinor,
  isAdmin,
  adminEmailSessionActive = false,
  userPermissions = [],
  onOpenDeposit,
  onOpenWithdraw,
  onOpenP2P,
  onOpenAdmin,
  onOpenAdminTab,
  onSignOut,
  onNotify,
  onRequireAuth,
  emailSessionUser,
  emailSessionToken,
  autoJoinEnabled = false,
  onToggleAutoJoin,
}: ProfileViewProps) {
  const [copiedId, setCopiedId] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [selectedLang, setSelectedLang] = useState<string>(() => getSavedSiteLanguage());
  const [langBusy, setLangBusy] = useState(false);
  const [audioPrefs, setAudioPrefs] = useState<UserAudioPrefs>(() => getUserAudioPrefs());
  const [globalAudioCfg, setGlobalAudioCfg] = useState<AudioGlobalConfig | null>(() => getGlobalAudioConfig());
  const [showMoreAudio, setShowMoreAudio] = useState(false);
  const [showMusicModal, setShowMusicModal] = useState(false);
  const [previewingSlot, setPreviewingSlot] = useState<AudioSlotKey | null>(null);
  const [voiceTick, setVoiceTick] = useState(0);

  useEffect(() => {
    ensureSpeechVoicesWarmed();
    const onAudioCfg = (e: Event) => {
      setGlobalAudioCfg((e as CustomEvent<AudioGlobalConfig | null>).detail);
    };
    const onAudioPrefs = (e: Event) => {
      const next = (e as CustomEvent<UserAudioPrefs>).detail;
      if (next) setAudioPrefs(next);
    };
    const onVoicesChanged = () => {
      setVoiceTick((v) => v + 1);
    };
    window.addEventListener('ep-audio-config-updated', onAudioCfg);
    window.addEventListener('ep-audio-prefs-updated', onAudioPrefs);
    window.addEventListener('ep-speech-voices-changed', onVoicesChanged);
    return () => {
      window.removeEventListener('ep-audio-config-updated', onAudioCfg);
      window.removeEventListener('ep-audio-prefs-updated', onAudioPrefs);
      window.removeEventListener('ep-speech-voices-changed', onVoicesChanged);
      stopPreviewAudio();
    };
  }, []);

  const normAnnouncementLang = useMemo(
    () => normalizeAnnouncementLang(selectedLang),
    [selectedLang]
  );
  const matchingVoices = useMemo(
    () => getVoicesForLanguage(selectedLang),
    [selectedLang, voiceTick]
  );
  const activeVoiceURI = audioPrefs.voiceByLang?.[normAnnouncementLang] || '';

  const [savedCountry, setSavedCountry] = useState<string>(() => {
    try {
      return (localStorage.getItem('ep_selected_country_v1') || '').trim();
    } catch {
      return '';
    }
  });

  useEffect(() => {
    const onCountryChange = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (typeof next === 'string' && next.trim()) {
        setSavedCountry(next.trim());
      }
    };
    window.addEventListener('ep-country-change', onCountryChange);
    return () => window.removeEventListener('ep-country-change', onCountryChange);
  }, []);

  useEffect(() => {
    const onLangChange = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (typeof next === 'string' && next) {
        setSelectedLang(next);
      }
    };
    window.addEventListener('ep-language-change', onLangChange);
    return () => window.removeEventListener('ep-language-change', onLangChange);
  }, []);

  const languageOptions: SearchableOption[] = useMemo(
    () =>
      GOOGLE_TRANSLATE_LANGUAGES.map((l) => ({
        value: l.code,
        badge: l.code.toUpperCase(),
        label: l.name,
        sublabel: l.nativeName,
        searchText: `${l.code} ${l.name} ${l.nativeName}`,
      })),
    []
  );

  const handleSelectLanguage = async (code: string) => {
    setSelectedLang(code);
    setLangBusy(true);
    try {
      const applied = await applySiteLanguage(code);
      const found = GOOGLE_TRANSLATE_LANGUAGES.find((l) => l.code === code);
      if (applied || code === 'en') {
        onNotify(
          'ok',
          code === 'en'
            ? 'Language & announcement voice reset to English.'
            : `Site language & announcement voice switched to ${found ? `${found.name} (${found.nativeName})` : code}.`
        );
      } else {
        onNotify(
          'ok',
          `Selected ${found ? `${found.name} (${found.nativeName})` : code}. If translation does not appear in this preview, reload once or open in a full browser tab.`
        );
      }
    } catch {
      onNotify('err', 'Could not load translation service right now. Please try again.');
    } finally {
      setLangBusy(false);
    }
  };

  const userId = profile?.uid || emailSessionUser?.uid || 'GUEST_DEMO';
  const totalBalanceMinor = profile
    ? (wallet?.availableCashMinor ?? 0) +
      (wallet?.escrowLockedMinor ?? 0) +
      (wallet?.lockedRefBonusMinor ?? 0)
    : demoCreditsMinor;
  const showStaffAccess =
    !isUserAppOnly() && (isAdmin || adminEmailSessionActive || userPermissions.length > 0);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [policies, setPolicies] = useState<PlatformPoliciesConfig>(DEFAULT_POLICIES);
  const [refRates, setRefRates] = useState<ReferralTierRates>(DEFAULT_REFERRAL_RATES);
  const [directParentCode, setDirectParentCode] = useState<string>('');
  const [mlmReferralCode, setMlmReferralCode] = useState<string>('');

  const hasSignedInIdentity = Boolean(profile || emailSessionUser);
  const activeReferralCode = mlmReferralCode || profile?.referralCode || '';
  const apkDownloadUrl = getApkDownloadUrl();
  const referralUrl = getReferralWebUrl(activeReferralCode);
  const referralApkUrl = activeReferralCode ? getApkDownloadUrl(activeReferralCode) : '';
  const [apkBusy, setApkBusy] = useState(false);
  const [apkConfig, setApkConfig] = useState<ApkDownloadConfig>(DEFAULT_APK_CONFIG);
  const resolvedExternalApkUrl =
    apkConfig.available && (apkConfig.mode === 'admin_url' || apkConfig.mode === 'env_url') && apkConfig.url
      ? apkConfig.url
      : '';

  const handleApkDownload = async (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetUrl: string
  ) => {
    e.preventDefault();
    if (apkBusy) return;
    setApkBusy(true);
    try {
      const statusRes = await fetch('/api/apk/status', { cache: 'no-store' });
      if (!statusRes.ok) {
        onNotify('err', 'Could not reach the server to check APK download status. Please try again.');
        return;
      }
      const status = (await statusRes.json()) as {
        available?: boolean;
        mode?: 'admin_url' | 'env_url' | 'file' | 'none';
        url?: string;
        versionLabel?: string;
      };
      if (!status.available) {
        onNotify(
          'err',
          'Android APK download link is not configured yet. Admin can set it in Admin Panel → Config → Android APK Download Link (or upload public/download/EarningPool.apk).'
        );
        return;
      }
      const isExternal =
        (status.mode === 'admin_url' || status.mode === 'env_url') &&
        typeof status.url === 'string' &&
        /^https?:\/\//i.test(status.url);
      const a = document.createElement('a');
      if (isExternal && status.url) {
        a.href = status.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      } else {
        a.href = targetUrl;
        a.setAttribute('download', 'EarningPool.apk');
        a.rel = 'noopener';
      }
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      onNotify('err', 'Could not reach the server to check APK download status. Please try again.');
    } finally {
      setApkBusy(false);
    }
  };
  const referralInviteText = buildReferralInviteMessage(activeReferralCode);
  const referralDisplayText =
    referralUrl || (hasSignedInIdentity ? 'Generating referral link...' : 'Sign in to get your link');
  const countryOptions: SearchableOption[] = useMemo(() => {
    const seen = new Set<string>();
    const out: SearchableOption[] = [];
    for (const c of WORLD_CURRENCIES) {
      if (c.region === 'Crypto') continue;
      if (seen.has(c.country)) continue;
      seen.add(c.country);
      out.push({
        value: c.country,
        badge: c.code,
        label: c.country,
        sublabel: `${c.code} — ${c.name} (${c.symbol})`,
        searchText: `${c.country} ${c.code} ${c.name} ${c.region}`,
      });
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  }, []);

  const handleSelectCountry = (countryName: string) => {
    setSavedCountry(countryName);
    try {
      localStorage.setItem('ep_country_manual_v1', '1');
      localStorage.setItem('ep_selected_country_v1', countryName);
      window.dispatchEvent(new CustomEvent('ep-country-change', { detail: countryName }));
    } catch {
      // ignore storage errors
    }
    const match = WORLD_CURRENCIES.find((c) => c.country === countryName && c.region !== 'Crypto');
    if (match && onChangeCurrency) {
      const core = currencies.find((c) => c.code === match.code);
      if (core) onChangeCurrency(core.code);
    }
    onNotify('ok', `Country set to ${countryName}.`);
  };

  const displayCountry =
    savedCountry ||
    (privateInfo?.country || '').trim() ||
    getWorldCurrency(currency).country ||
    'United States';
  const shareRewardAmt = Number.isFinite(Number(refRates.shareRewardUsd))
    ? Math.max(0, Number(refRates.shareRewardUsd))
    : 20;
  const formattedShareReward =
    shareRewardAmt % 1 === 0 ? String(shareRewardAmt) : shareRewardAmt.toFixed(2);
  const shareUrlForSocial = referralUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  const shareTextForSocial =
    referralInviteText ||
    `Play Earning Pool & win $${formattedShareReward} by sharing! ${shareUrlForSocial}`;

  const copyText = async (text: string, which: 'id' | 'ref') => {
    if (which === 'ref' && !text) {
      if (!hasSignedInIdentity) onRequireAuth();
      return;
    }
    const ok = await copyTextToClipboard(text);
    if (ok) {
      if (which === 'id') {
        setCopiedId(true);
        onNotify('ok', 'User ID copied.');
        setTimeout(() => setCopiedId(false), 1600);
      } else {
        setCopiedRef(true);
        onNotify('ok', `Copied referral link, APK download link & code (${activeReferralCode}).`);
        setTimeout(() => setCopiedRef(false), 1800);
      }
    } else {
      onNotify('err', 'Could not copy automatically. Select the text and copy it manually.');
    }
  };

  const handleShareReferral = async () => {
    if (!referralInviteText) {
      if (!hasSignedInIdentity) onRequireAuth();
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join Earning Pool',
          text: referralInviteText,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    await copyText(referralInviteText, 'ref');
  };

  useEffect(() => {
    let active = true;
    const hasIdentity = Boolean(profile || emailSessionUser);
    void Promise.all([
      fetchPlatformPolicies(),
      fetchReferralRates(),
      fetchApkConfig(),
      hasIdentity
        ? fetchReferralChain(emailSessionToken || null, { defaultCode: profile?.referralCode }).catch(() => null)
        : Promise.resolve(null),
    ]).then(([pol, rates, apk, chain]) => {
      if (!active) return;
      setPolicies(pol);
      setRefRates(rates);
      setApkConfig(apk);
      if (chain?.myNode?.parentCode) setDirectParentCode(chain.myNode.parentCode);
      if (chain?.myNode?.referralCode) setMlmReferralCode(chain.myNode.referralCode);
    });
    const onPoliciesUpdated = (e: Event) => {
      const next = (e as CustomEvent<PlatformPoliciesConfig>).detail;
      if (next) setPolicies(next);
    };
    const onRatesUpdated = (e: Event) => {
      const next = (e as CustomEvent<ReferralTierRates>).detail;
      if (next) setRefRates(next);
    };
    const onApkUpdated = (e: Event) => {
      const next = (e as CustomEvent<ApkDownloadConfig>).detail;
      if (next) setApkConfig(next);
    };
    window.addEventListener(POLICIES_UPDATED_EVENT, onPoliciesUpdated);
    window.addEventListener(REFERRAL_RATES_UPDATED_EVENT, onRatesUpdated);
    window.addEventListener(APK_CONFIG_UPDATED_EVENT, onApkUpdated);
    return () => {
      active = false;
      window.removeEventListener(POLICIES_UPDATED_EVENT, onPoliciesUpdated);
      window.removeEventListener(REFERRAL_RATES_UPDATED_EVENT, onRatesUpdated);
      window.removeEventListener(APK_CONFIG_UPDATED_EVENT, onApkUpdated);
    };
  }, [profile?.uid, profile?.referralCode, emailSessionUser?.uid, emailSessionToken]);

  return (
    <div className="space-y-2 sm:space-y-2.5 pb-1">
      {/* COMPACT SINGLE-SCREEN PROFILE CARD */}
      <section className="bg-gradient-to-br from-[#0F3325] via-[#0F1815] to-[#0F1014] border border-[#C5912C]/55 rounded-2xl p-2.5 sm:p-4 space-y-2 sm:space-y-3 shadow-xl">
        {/* Row 1: Identity + Sign Out / Sign In */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-xl font-extrabold text-[#FFF7DC] leading-tight flex flex-wrap items-center gap-1.5">
              <span className="truncate notranslate" translate="no">
                {profile ? profile.displayName : emailSessionUser ? emailSessionUser.displayName : 'Guest Player'}
              </span>
              {profile?.isSystemAccount && (
                <span
                  className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                    profile.systemAccountStatus === 'APPROVED'
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-600/60'
                      : 'bg-amber-950 text-amber-300 border-amber-600/60'
                  }`}
                >
                  System · {profile.systemAccountStatus || 'PENDING'}
                </span>
              )}
            </h2>
            {(profile || emailSessionUser) && (
              <p className="text-[10.5px] sm:text-xs text-slate-300 truncate notranslate" translate="no">
                {profile ? privateInfo?.email || privateInfo?.phone || '' : emailSessionUser?.email || ''}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="shrink-0">
              <SearchableSelect
                value={displayCountry}
                options={countryOptions}
                onChange={handleSelectCountry}
                ariaLabel="Select country"
                dropdownTitle="Select Country"
                searchPlaceholder="Search country..."
                align="right"
                noTranslateButton
                maxPopupWidth={248}
                buttonDisplay={
                  <span
                    className="inline-flex items-center gap-1 max-w-[104px] sm:max-w-[144px] truncate notranslate"
                    translate="no"
                    title={displayCountry}
                  >
                    <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span className="truncate">{displayCountry}</span>
                  </span>
                }
                buttonClassName="min-h-[30px] sm:min-h-[34px] px-2 py-1 rounded-lg bg-[#0A2218]/95 border border-emerald-500/45 hover:border-emerald-400 text-[10.5px] sm:text-xs font-bold text-emerald-200 flex items-center justify-between gap-1 cursor-pointer transition-colors"
              />
            </div>

            {profile || emailSessionUser ? (
              <button
                type="button"
                onClick={onSignOut}
                className="shrink-0 min-h-[30px] sm:min-h-[34px] px-2.5 sm:px-3 rounded-lg bg-[#1A1314] border border-red-500/45 text-[11px] font-bold text-red-300 hover:bg-red-950/60 cursor-pointer flex items-center gap-1"
              >
                <LogOut className="w-3 h-3" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onRequireAuth()}
                className="shrink-0 min-h-[30px] sm:min-h-[34px] px-3.5 rounded-lg bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-[11px] font-black hover:brightness-105 cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Row 2: APK Download + Language Switcher (Side by Side) */}
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
          <a
            href={resolvedExternalApkUrl || apkDownloadUrl}
            target={resolvedExternalApkUrl ? '_blank' : undefined}
            rel={resolvedExternalApkUrl ? 'noopener noreferrer' : undefined}
            download={resolvedExternalApkUrl ? undefined : 'EarningPool.apk'}
            onClick={(e) => void handleApkDownload(e, apkDownloadUrl)}
            className="min-h-[32px] sm:min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-950/75 hover:bg-emerald-900/80 border border-emerald-500/50 hover:border-emerald-400 text-[11px] font-bold text-emerald-200 flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow whitespace-nowrap"
            title={
              apkConfig.versionLabel
                ? `Download Earning Pool Android APK (${apkConfig.versionLabel})`
                : 'Download Earning Pool Android APK'
            }
          >
            <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">
              {apkBusy
                ? 'Checking...'
                : apkConfig.versionLabel
                  ? `Download APK (${apkConfig.versionLabel})`
                  : 'Download APK'}
            </span>
          </a>

          <div className="min-w-0">
            <SearchableSelect
              value={selectedLang}
              options={languageOptions}
              onChange={(code) => void handleSelectLanguage(code)}
              dropdownTitle={`Languages (${GOOGLE_TRANSLATE_LANGUAGES.length})`}
              searchPlaceholder="Search English, বাংলা, हिन्दी, العربية..."
              ariaLabel="Select site language"
              align="right"
              noTranslateButton
              noTranslateDropdown
              prefix={
                <Globe
                  className={`w-3.5 h-3.5 text-sky-400 shrink-0 ${langBusy ? 'animate-spin' : ''}`}
                />
              }
              buttonClassName="w-full min-h-[32px] sm:min-h-[36px] px-2.5 py-1 rounded-lg bg-[#0B1117]/95 border border-[#C5912C]/55 hover:border-[#EAB308] text-[11px] font-bold text-[#FFF7DC] flex items-center justify-between gap-1 cursor-pointer transition-colors shadow"
            />
          </div>
        </div>

        {/* Row 3: User ID + Total Balance + Referral Link */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-1.5 sm:gap-2 pt-2 border-t border-white/10">
          {/* USER ID */}
          <div className="bg-[#07060A]/80 border border-slate-800 rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 space-y-0.5 min-w-0">
            <div className="text-[9.5px] font-semibold text-slate-400 uppercase tracking-wider leading-none">
              User ID
            </div>
            <div className="flex items-center justify-between gap-1">
              <code className="text-[11px] font-mono font-bold text-white truncate notranslate" translate="no">
                {userId}
              </code>
              <button
                type="button"
                onClick={() => void copyText(userId, 'id')}
                className="p-1 rounded-md bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer shrink-0"
                aria-label="Copy User ID"
              >
                {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          </div>

          {/* TOTAL BALANCE */}
          <div className="bg-[#07060A]/80 border border-emerald-500/35 rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 space-y-0.5 min-w-0 flex flex-col justify-center">
            <div className="text-[9.5px] font-semibold text-emerald-300 uppercase tracking-wider leading-none truncate">
              Balance (<span className="notranslate" translate="no">{currency}</span>)
            </div>
            <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#FFF7DC] leading-tight truncate notranslate" translate="no">
              {formatMinor(totalBalanceMinor, currency)}
            </div>
          </div>

          {/* REFERRAL LINK */}
          <div className="col-span-2 md:col-span-1 bg-[#07060A]/80 border border-[#C5912C]/40 rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 space-y-0.5 min-w-0">
            <div className="flex items-center justify-between gap-1.5 leading-none">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[9.5px] font-semibold text-[#F5D377] uppercase tracking-wider shrink-0">
                  Referral
                </span>
                {activeReferralCode && (
                  <span className="text-[9.5px] font-mono font-bold text-emerald-300 truncate notranslate" translate="no">
                    {activeReferralCode}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between gap-1">
              <code
                onClick={() => void copyText(referralInviteText, 'ref')}
                title={referralInviteText || referralDisplayText}
                className="text-[11px] font-mono text-slate-200 truncate notranslate cursor-pointer select-all"
                translate="no"
              >
                {referralDisplayText}
              </code>
              <button
                type="button"
                disabled={!referralInviteText && hasSignedInIdentity}
                onClick={() => void copyText(referralInviteText, 'ref')}
                className="p-1 rounded-md bg-[#241B0A] border border-[#C5912C]/50 text-[#FDE08D] hover:bg-[#33270F] cursor-pointer disabled:opacity-50 shrink-0"
                aria-label="Copy Referral Link & Code"
                title={copiedRef ? 'Copied!' : 'Copy Referral Link & Code'}
              >
                {copiedRef ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          </div>
        </div>

        {/* Row 4: DEPOSIT & WITHDRAW (Side by Side) */}
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <button
            type="button"
            onClick={onOpenDeposit}
            className="min-h-[38px] sm:min-h-[42px] px-3 py-1.5 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 hover:brightness-105 text-slate-950 text-xs sm:text-sm font-black shadow-md shadow-emerald-950/50 cursor-pointer flex items-center justify-center gap-1.5 transition-all"
          >
            <ArrowDownLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Deposit</span>
          </button>
          <button
            type="button"
            onClick={onOpenWithdraw}
            className="min-h-[38px] sm:min-h-[42px] px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] hover:brightness-105 text-slate-950 text-xs sm:text-sm font-black shadow-md shadow-amber-950/50 cursor-pointer flex items-center justify-center gap-1.5 transition-all"
          >
            <ArrowUpRight className="w-4 h-4 stroke-[2.5]" />
            <span>Withdraw</span>
          </button>
        </div>
      </section>

      {/* SINGLE COMPACT ACTION BAR: P2P · Music · Auto Join */}
      <section className="grid grid-cols-3 gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={() => onOpenP2P?.()}
          className="min-h-[40px] sm:min-h-[44px] px-2 py-1.5 rounded-xl bg-[#0F1014] hover:bg-[#171922] border border-[#C5912C]/50 hover:border-[#EAB308] text-xs sm:text-sm font-extrabold text-[#FDE08D] flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow"
        >
          <ArrowLeftRight className="w-3.5 h-3.5 text-[#FDE047] shrink-0" />
          <span>P2P</span>
        </button>

        <button
          type="button"
          onClick={() => setShowMusicModal(true)}
          className="min-h-[40px] sm:min-h-[44px] px-2 py-1.5 rounded-xl bg-[#0F1014] hover:bg-[#141D1A] border border-emerald-500/45 hover:border-emerald-400 text-xs sm:text-sm font-extrabold text-emerald-200 flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow"
        >
          <Music className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Music</span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={autoJoinEnabled}
          onClick={() => onToggleAutoJoin?.(!autoJoinEnabled)}
          className={`min-h-[40px] sm:min-h-[44px] px-2 py-1.5 rounded-xl border text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1 cursor-pointer transition-colors shadow ${
            autoJoinEnabled
              ? 'bg-emerald-950/85 border-emerald-400/75 text-emerald-200'
              : 'bg-[#0F1014] hover:bg-[#171922] border-slate-700 text-slate-300'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${autoJoinEnabled ? 'text-emerald-400' : 'text-slate-400'}`} />
          <span className="truncate">Auto Join</span>
          <span
            className={`px-1 py-[1px] rounded text-[8.5px] font-mono font-bold border shrink-0 ${
              autoJoinEnabled
                ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            {autoJoinEnabled ? 'ON' : 'OFF'}
          </span>
        </button>
      </section>

      {/* Bottom Compact Action Links Row: Privacy & Policy · Parent Code · Admin Console */}
      <section className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={() => setShowPolicyModal(true)}
          className="min-h-[32px] px-3 py-1 rounded-xl bg-[#0F1824] border border-sky-500/45 hover:border-sky-400 text-[11px] font-bold text-sky-200 cursor-pointer flex items-center gap-1.5"
        >
          <FileText className="w-3.5 h-3.5 text-sky-300" />
          <span>Privacy &amp; Policy</span>
          <ChevronRight className="w-3 h-3" />
        </button>
        {directParentCode && (
          <div className="min-h-[32px] px-2.5 py-1 rounded-xl bg-[#11151F] border border-[#C5912C]/40 text-[11px] text-slate-300 flex items-center gap-1.5">
            <span>Parent:</span>
            <span className="font-mono font-bold text-[#FDE08D] notranslate" translate="no">
              {directParentCode}
            </span>
          </div>
        )}
        {showStaffAccess && (
          <>
            {(isAdmin || adminEmailSessionActive) && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="min-h-[32px] px-3 py-1 rounded-xl bg-[#1D1708] border border-[#EAB308]/55 hover:bg-[#2A210B] text-[11px] font-bold text-[#FDE08D] cursor-pointer flex items-center gap-1.5"
              >
                <Shield className="w-3.5 h-3.5 text-[#FDE047]" />
                <span>Admin Console</span>
                <ChevronRight className="w-3 h-3" />
              </button>
            )}
            {!isAdmin &&
              !adminEmailSessionActive &&
              onOpenAdminTab &&
              ALL_ADMIN_PERMISSIONS.filter((p) => userPermissions.includes(p.key)).map((perm) => (
                <button
                  key={perm.key}
                  type="button"
                  onClick={() => onOpenAdminTab(PERMISSION_TO_TAB[perm.key])}
                  className="min-h-[32px] px-2.5 py-1 rounded-xl bg-[#0B1422] border border-sky-500/45 hover:border-sky-400 text-[11px] font-semibold text-sky-200 cursor-pointer flex items-center gap-1"
                >
                  <Shield className="w-3 h-3 text-sky-300" />
                  <span>{perm.label}</span>
                </button>
              ))}
          </>
        )}
      </section>

      {/* Win $X by Share (centered) + APK Link + Social Media Share Bar */}
      <section className="bg-gradient-to-r from-[#171308] via-[#0F1815] to-[#0F1014] border border-[#C5912C]/50 rounded-2xl p-2.5 sm:p-3 space-y-2">
        <div className="relative flex items-center justify-center min-h-[28px]">
          <div className="inline-flex items-center justify-center gap-1.5 px-14 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-[#EAB308]/20 border border-[#EAB308]/55 flex items-center justify-center shrink-0">
              <Gift className="w-3.5 h-3.5 text-[#FDE047]" />
            </div>
            <span className="text-xs sm:text-sm font-extrabold text-[#FEF08A] text-center whitespace-nowrap">
              Win ${formattedShareReward} by Share
            </span>
          </div>

          <a
            href={resolvedExternalApkUrl || referralApkUrl || apkDownloadUrl}
            target={resolvedExternalApkUrl ? '_blank' : undefined}
            rel={resolvedExternalApkUrl ? 'noopener noreferrer' : undefined}
            download={resolvedExternalApkUrl ? undefined : 'EarningPool.apk'}
            onClick={(e) => void handleApkDownload(e, referralApkUrl || apkDownloadUrl)}
            className="absolute right-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-950/85 hover:bg-emerald-900 border border-emerald-500/50 text-[10px] font-bold text-emerald-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title={
              apkConfig.versionLabel
                ? `Download Earning Pool APK (${apkConfig.versionLabel})`
                : 'Download Earning Pool APK'
            }
          >
            <Download className="w-3 h-3 text-emerald-400" />
            <span>APK</span>
          </a>
        </div>

        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300 text-center">
            Share with
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 sm:gap-2.5 place-items-center py-1">
            {/* #1 Yellow — WhatsApp */}
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareTextForSocial)}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Share on WhatsApp"
              title="WhatsApp (Ball #1)"
              className="ep-social-ball"
              style={{ background: 'radial-gradient(circle at 32% 28%, #4ade80 0%, #16a34a 52%, #064e3b 100%)' }}
            >
              <span className="ep-social-ball-inner text-[#128c45]">
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
                  <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.52 14.07c-.23.65-1.34 1.24-1.85 1.32-.48.07-1.08.1-1.74-.11-.4-.13-.92-.3-1.58-.58-2.79-1.2-4.6-4.01-4.74-4.2-.14-.19-1.13-1.5-1.13-2.86 0-1.36.71-2.03.97-2.31.25-.28.55-.35.73-.35h.53c.17 0 .4-.06.62.48.23.56.78 1.91.85 2.05.07.14.11.3.02.49-.09.19-.14.3-.28.47-.14.16-.29.36-.42.49-.14.14-.28.29-.12.57.16.28.71 1.18 1.53 1.9 1.05.94 1.94 1.23 2.22 1.37.28.14.44.12.6-.07.16-.19.69-.8.87-1.08.18-.28.37-.23.62-.14.25.09 1.61.76 1.88.9.28.14.46.21.53.32.07.12.07.68-.16 1.33z" />
                </svg>
              </span>
            </a>

            {/* #2 Royal Blue — Facebook */}
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrlForSocial)}&quote=${encodeURIComponent(shareTextForSocial)}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Share on Facebook"
              title="Facebook (Ball #2)"
              className="ep-social-ball"
              style={{ background: 'radial-gradient(circle at 32% 28%, #60a5fa 0%, #1d4ed8 55%, #0f172a 100%)' }}
            >
              <span className="ep-social-ball-inner text-[#1877f2]">
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
                  <path d="M13.5 22v-8.2h2.75l.41-3.2H13.5V8.55c0-.93.26-1.56 1.59-1.56h1.7V4.12c-.3-.04-1.3-.12-2.47-.12-2.45 0-4.12 1.49-4.12 4.23v2.37H7.44v3.2h2.76V22h3.3z" />
                </svg>
              </span>
            </a>

            {/* #3 Cyan Sky — Telegram */}
            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(shareUrlForSocial)}&text=${encodeURIComponent(shareTextForSocial)}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Share on Telegram"
              title="Telegram (Ball #3)"
              className="ep-social-ball"
              style={{ background: 'radial-gradient(circle at 32% 28%, #67e8f9 0%, #0284c7 55%, #082f49 100%)' }}
            >
              <span className="ep-social-ball-inner text-[#0284c7]">
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
                  <path d="M21.9 4.6a1 1 0 0 0-1.08-.14L2.9 11.44a1 1 0 0 0 .06 1.88l4.53 1.42 1.74 5.38a1 1 0 0 0 1.67.38l2.53-2.44 4.78 3.5a1 1 0 0 0 1.57-.6l3.2-15.16a1 1 0 0 0-1.08-1.2zM9.4 13.7l8.58-5.3-6.8 6.45-.25 3.12-1.53-4.27z" />
                </svg>
              </span>
            </a>

            {/* #8 Obsidian Black — X (Twitter) */}
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareTextForSocial)}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Share on X"
              title="X / Twitter (8-Ball)"
              className="ep-social-ball"
              style={{ background: 'radial-gradient(circle at 32% 28%, #64748b 0%, #1e293b 45%, #020617 100%)' }}
            >
              <span className="ep-social-ball-inner text-slate-950">
                <svg viewBox="0 0 24 24" className="w-3 h-3 fill-current" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </span>
            </a>

            {/* #4 Purple — LinkedIn */}
            <a
              href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrlForSocial)}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Share on LinkedIn"
              title="LinkedIn (Ball #4)"
              className="ep-social-ball"
              style={{ background: 'radial-gradient(circle at 32% 28%, #c084fc 0%, #7e22ce 55%, #3b0764 100%)' }}
            >
              <span className="ep-social-ball-inner text-[#0a66c2]">
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
                  <path d="M6.94 8.5a1.56 1.56 0 1 1 0-3.12 1.56 1.56 0 0 1 0 3.12zM5.6 9.8h2.68V19H5.6V9.8zm4.45 0h2.57v1.26h.04c.36-.68 1.24-1.4 2.55-1.4 2.72 0 3.23 1.79 3.23 4.12V19h-2.68v-4.58c0-1.09-.02-2.5-1.52-2.5-1.53 0-1.76 1.19-1.76 2.42V19h-2.53V9.8z" />
                </svg>
              </span>
            </a>

            {/* #5 Orange — SMS */}
            <a
              href={`sms:?body=${encodeURIComponent(shareTextForSocial)}`}
              aria-label="Share via SMS"
              title="SMS (Ball #5)"
              className="ep-social-ball"
              style={{ background: 'radial-gradient(circle at 32% 28%, #fdba74 0%, #ea580c 55%, #7c2d12 100%)' }}
            >
              <span className="ep-social-ball-inner text-[#c2410c]">
                <MessageSquare className="w-3.5 h-3.5 stroke-[2.4]" />
              </span>
            </a>

            {/* #7 Crimson Red — Email */}
            <a
              href={`mailto:?subject=${encodeURIComponent(`Join Earning Pool & Win $${formattedShareReward}`)}&body=${encodeURIComponent(shareTextForSocial)}`}
              aria-label="Share via Email"
              title="Email (Ball #7)"
              className="ep-social-ball"
              style={{ background: 'radial-gradient(circle at 32% 28%, #fca5a5 0%, #dc2626 55%, #7f1d1d 100%)' }}
            >
              <span className="ep-social-ball-inner text-[#b91c1c]">
                <Mail className="w-3.5 h-3.5 stroke-[2.4]" />
              </span>
            </a>

            {/* #9 Golden Stripe — More / Share */}
            <button
              type="button"
              onClick={() => void handleShareReferral()}
              aria-label="More share options"
              title="More / Copy Link (Ball #9)"
              className="ep-social-ball cursor-pointer"
              style={{ background: 'radial-gradient(circle at 32% 28%, #fef08a 0%, #eab308 55%, #713f12 100%)' }}
            >
              <span className="ep-social-ball-inner text-[#92400e]">
                <Share2 className="w-3.5 h-3.5 stroke-[2.4]" />
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Music & Sound Centered Popup Modal */}
      {showMusicModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3"
          role="dialog"
          aria-modal="true"
          aria-label="Music and Sound Settings"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              stopPreviewAudio();
              setPreviewingSlot(null);
              setShowMusicModal(false);
            }
          }}
        >
          <div className="w-full max-w-md max-h-[85vh] overflow-y-auto bg-[#0F1014] border border-[#C5912C]/60 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
                  <Music className="w-4 h-4 text-emerald-400" />
                </div>
                <h3 className="text-sm font-extrabold text-[#FFF7DC] truncate">
                  Music &amp; Sound
                </h3>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const reset = resetUserAudioPrefs();
                    setAudioPrefs(reset);
                    stopPreviewAudio();
                    setPreviewingSlot(null);
                    onNotify('ok', 'Audio preferences reset to default.');
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-[10px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopPreviewAudio();
                    setPreviewingSlot(null);
                    setShowMusicModal(false);
                  }}
                  className="p-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  aria-label="Close music dialog"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Background Music Control */}
              <div className="rounded-xl bg-[#07060A]/85 border border-emerald-500/30 p-2.5 space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5 min-w-0 truncate">
                    <Music className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">BG Music</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (previewingSlot === 'backgroundMusic') {
                          stopPreviewAudio();
                          setPreviewingSlot(null);
                        } else {
                          setPreviewingSlot('backgroundMusic');
                          previewAudioSlot('backgroundMusic');
                        }
                      }}
                      aria-label="Preview background music"
                      className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 flex items-center justify-center cursor-pointer"
                    >
                      {previewingSlot === 'backgroundMusic' ? (
                        <Square className="w-2.5 h-2.5 fill-current" />
                      ) : (
                        <Play className="w-2.5 h-2.5 fill-current" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = updateUserAudioPrefs({ bgEnabled: !audioPrefs.bgEnabled });
                        setAudioPrefs(next);
                      }}
                      className={`px-1.5 py-[1px] rounded text-[9.5px] font-bold border cursor-pointer ${
                        audioPrefs.bgEnabled
                          ? 'bg-emerald-950 border-emerald-500/60 text-emerald-300'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {audioPrefs.bgEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {audioPrefs.bgEnabled && audioPrefs.bgVolume > 0 ? (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  )}
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(audioPrefs.bgVolume * 100)}
                    onChange={(e) => {
                      const next = updateUserAudioPrefs({ bgVolume: Number(e.target.value) / 100 });
                      setAudioPrefs(next);
                    }}
                    aria-label="Background Music Volume"
                    className="flex-1 min-w-0 accent-emerald-400 cursor-pointer"
                  />
                  <span className="text-[10px] font-mono text-white w-8 text-right shrink-0">
                    {Math.round(audioPrefs.bgVolume * 100)}%
                  </span>
                </div>
              </div>

              {/* Game Effects Control */}
              <div className="rounded-xl bg-[#07060A]/85 border border-[#C5912C]/35 p-2.5 space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5 min-w-0 truncate">
                    <Volume2 className="w-3.5 h-3.5 text-[#FDE047] shrink-0" />
                    <span className="truncate">Effects</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = updateUserAudioPrefs({ sfxEnabled: !audioPrefs.sfxEnabled });
                      setAudioPrefs(next);
                    }}
                    className={`px-1.5 py-[1px] rounded text-[9.5px] font-bold border cursor-pointer shrink-0 ${
                      audioPrefs.sfxEnabled
                        ? 'bg-amber-950/70 border-[#EAB308]/60 text-[#FDE08D]'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {audioPrefs.sfxEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  {audioPrefs.sfxEnabled && audioPrefs.sfxVolume > 0 ? (
                    <Volume2 className="w-3.5 h-3.5 text-[#FDE047] shrink-0" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  )}
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(audioPrefs.sfxVolume * 100)}
                    onChange={(e) => {
                      const next = updateUserAudioPrefs({ sfxVolume: Number(e.target.value) / 100 });
                      setAudioPrefs(next);
                    }}
                    aria-label="Effects Volume"
                    className="flex-1 min-w-0 accent-[#EAB308] cursor-pointer"
                  />
                  <span className="text-[10px] font-mono text-white w-8 text-right shrink-0">
                    {Math.round(audioPrefs.sfxVolume * 100)}%
                  </span>
                </div>
              </div>
            </div>

            {/* Per-User Language-Synced Voice Announcement Card */}
            <div className="rounded-xl bg-[#07060A]/85 border border-sky-500/35 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="text-xs font-bold text-white truncate">
                    Voice Announcement
                  </span>
                  <span
                    className="text-[10px] font-semibold text-sky-300 bg-sky-950/70 border border-sky-500/35 px-1.5 py-[1px] rounded truncate max-w-[130px] notranslate"
                    translate="no"
                    title={getLanguageLabel(selectedLang)}
                  >
                    {getLanguageLabel(selectedLang)}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => previewVoiceAnnouncement(selectedLang, currency)}
                    aria-label="Test voice announcement"
                    title="Test voice announcement in your selected language"
                    className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 flex items-center justify-center cursor-pointer"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = updateUserAudioPrefs({
                        voiceAnnouncementEnabled: audioPrefs.voiceAnnouncementEnabled === false,
                      });
                      setAudioPrefs(next);
                    }}
                    className={`px-1.5 py-[1px] rounded text-[9.5px] font-bold border cursor-pointer ${
                      audioPrefs.voiceAnnouncementEnabled !== false
                        ? 'bg-sky-950/80 border-sky-500/60 text-sky-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {audioPrefs.voiceAnnouncementEnabled !== false ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={activeVoiceURI}
                  onChange={(e) => {
                    const next = updateUserVoiceForLanguage(selectedLang, e.target.value);
                    setAudioPrefs(next);
                  }}
                  aria-label="Announcement voice"
                  className="flex-1 min-w-0 h-8 rounded-lg bg-[#0B1117] border border-slate-700 text-[11px] font-medium text-slate-100 px-2 focus:outline-none focus:border-sky-400 cursor-pointer notranslate"
                  translate="no"
                >
                  <option value="">
                    {matchingVoices.length > 0
                      ? `Auto (${matchingVoices[0].name})`
                      : `Auto (${normAnnouncementLang.toUpperCase()} Default)`}
                  </option>
                  {matchingVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
              {matchingVoices.length === 0 && (
                <p className="text-[10px] text-amber-300/90 leading-snug">
                  No local {getLanguageLabel(selectedLang)} voice detected on this device; browser default speech routing will be used.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowMoreAudio((v) => !v)}
              className="w-full py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/15 border border-[#C5912C]/35 text-[11px] font-bold text-[#F5D377] flex items-center justify-center gap-1 cursor-pointer"
            >
              {showMoreAudio ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>{showMoreAudio ? 'Hide Extra Sound Effects' : 'More Sound Effects'}</span>
            </button>

            {showMoreAudio && (
              <div className="grid grid-cols-2 gap-1.5">
                {AUDIO_SLOT_META.filter((m) => m.group === 'effects').map((meta) => {
                  const slotOverride = audioPrefs.slotOverrides[meta.key];
                  const enabled = slotOverride?.enabled !== false;
                  const vol = slotOverride?.volume ?? 1;
                  return (
                    <div
                      key={meta.key}
                      className="rounded-lg bg-[#07060A]/75 border border-slate-800 p-2 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-semibold text-white truncate">{meta.label}</span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => previewAudioSlot(meta.key)}
                            aria-label={`Preview ${meta.label}`}
                            className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5 fill-current" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = updateUserSlotPref(meta.key, { enabled: !enabled });
                              setAudioPrefs(next);
                            }}
                            className={`px-1.5 py-[1px] rounded text-[8.5px] font-bold border cursor-pointer ${
                              enabled
                                ? 'bg-emerald-950/70 border-emerald-600/50 text-emerald-300'
                                : 'bg-slate-900 border-slate-700 text-slate-500'
                            }`}
                          >
                            {enabled ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(vol * 100)}
                          onChange={(e) => {
                            const next = updateUserSlotPref(meta.key, { volume: Number(e.target.value) / 100 });
                            setAudioPrefs(next);
                          }}
                          aria-label={`${meta.label} volume`}
                          className="flex-1 min-w-0 accent-[#EAB308] cursor-pointer"
                        />
                        <span className="text-[9px] font-mono text-slate-300 w-6 text-right">
                          {Math.round(vol * 100)}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Privacy & Policy Modal */}
      {showPolicyModal && (
        <div
          className="ep-modal-backdrop fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Privacy and Policy"
        >
          <div className="ep-modal-panel w-full max-w-2xl max-h-full overflow-y-auto bg-[#0E1118] border border-[#C5912C]/60 rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3 sticky top-0 bg-[#0E1118] pb-2 border-b border-slate-800 z-10">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-extrabold text-white">Privacy &amp; Policy</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPolicyModal(false)}
                className="p-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                aria-label="Close policy dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Organizational Framework & MLM Bonus Structure */}
            <div className="rounded-2xl bg-[#111926] border border-sky-800/50 p-4 space-y-3">
              <h4 className="text-sm font-bold text-sky-200">
                Organizational Framework &amp; Referral Bonus Structure
              </h4>
              <div className="text-xs text-slate-300 font-mono bg-[#080B10] border border-slate-800 rounded-xl p-3 text-center">
                Admin → Moderator → Editor → User → Referred User
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Each member sees only their direct parent referral code in the app (Moderators see Admin&apos;s code; Editors see their Moderator&apos;s code; Users see their Editor&apos;s or referrer&apos;s code). When a User refers another User, the full original chain back to Admin is preserved in the protected audit log, which only the Admin can delete.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-[#0B1018] border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">Moderator → Admin</div>
                  <div className="text-base font-mono font-black text-emerald-300">{refRates.adminToModeratorPct}%</div>
                </div>
                <div className="rounded-xl bg-[#0B1018] border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">Editor → Moderator</div>
                  <div className="text-base font-mono font-black text-sky-300">{refRates.moderatorToEditorPct}%</div>
                </div>
                <div className="rounded-xl bg-[#0B1018] border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">User → Editor</div>
                  <div className="text-base font-mono font-black text-violet-300">{refRates.editorToUserPct}%</div>
                </div>
                <div className="rounded-xl bg-[#0B1018] border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">User → User</div>
                  <div className="text-base font-mono font-black text-[#FDE047]">{refRates.userToUserPct}%</div>
                </div>
              </div>
            </div>

            {/* Game Policy */}
            <div className="rounded-2xl bg-[#12141D] border border-slate-800 p-4 space-y-2">
              <h4 className="text-sm font-bold text-[#FDE08D]">{policies.gamePolicyTitle}</h4>
              <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                {policies.gamePolicyBody}
              </p>
            </div>

            {/* Privacy Policy */}
            <div className="rounded-2xl bg-[#12141D] border border-slate-800 p-4 space-y-2">
              <h4 className="text-sm font-bold text-emerald-300">Privacy Policy</h4>
              <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                {policies.privacyPolicyBody}
              </p>
            </div>

            {/* Game Merchant Policy */}
            <div className="rounded-2xl bg-[#12141D] border border-amber-800/45 p-4 space-y-2">
              <h4 className="text-sm font-bold text-amber-300">{policies.merchantPolicyTitle}</h4>
              <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                {policies.merchantPolicyBody}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
