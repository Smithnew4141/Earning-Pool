import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Globe,
  LogOut,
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
  resetUserAudioPrefs,
  stopPreviewAudio,
  updateUserAudioPrefs,
  updateUserSlotPref,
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
import {
  applySiteLanguage,
  getSavedSiteLanguage,
  GOOGLE_TRANSLATE_LANGUAGES,
} from '../lib/languages';
import {
  creditReferralBonusLockDemo,
  unlockReferralBonusIfEligible,
} from '../lib/ledgerEngine';
import {
  DEFAULT_POLICIES,
  DEFAULT_REFERRAL_RATES,
  fetchPlatformPolicies,
  fetchReferralChain,
  fetchReferralRates,
} from '../lib/platformApi';
import {
  ALL_ADMIN_PERMISSIONS,
  AUDIO_SLOT_META,
  type AdminPermissionKey,
  type AudioGlobalConfig,
  type AudioSlotKey,
  type CurrencyCode,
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
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBackToProfile}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F5D377] hover:text-[#FEF08A] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Profile</span>
      </button>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 bg-[#0F1014] border border-[#C5912C]/40 rounded-3xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-lg font-extrabold text-white">5% Referral Bonus</h2>
            <p className="text-sm text-slate-400 mt-1">
              Confirmed first deposits credit 5% to your locked referral bonus balance.
            </p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-400">
              <span>Your referral link (includes APK link &amp; code)</span>
              {activeReferralCode && (
                <span className="font-mono font-bold text-emerald-300 notranslate" translate="no">
                  {activeReferralCode}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono bg-[#07060A] border border-slate-800 rounded-xl px-3.5 py-3 truncate text-slate-200">
                {referralDisplayText}
              </code>
              <button
                type="button"
                disabled={!referralInviteText && hasSignedInIdentity}
                onClick={() => void handleCopy()}
                className="min-h-[44px] px-3.5 py-2 text-xs font-semibold bg-slate-800 border border-slate-700 rounded-xl text-white hover:bg-slate-700 cursor-pointer flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                disabled={!referralInviteText && hasSignedInIdentity}
                onClick={() => void handleShare()}
                className="min-h-[44px] px-3.5 py-2 text-xs font-bold bg-emerald-500/15 border border-emerald-500/45 rounded-xl text-emerald-300 hover:bg-emerald-500/25 cursor-pointer flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                title="Share Referral & APK Link"
              >
                <Share2 className="w-4 h-4" />
                <span className="hidden sm:inline">Share</span>
              </button>
            </div>
            {referralApkUrl && (
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="shrink-0">APK Link:</span>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCreditTestBonus}
              disabled={busy !== null}
              className="min-h-[46px] px-4 py-2 text-xs font-semibold bg-amber-500/10 text-amber-200 border border-amber-400/30 rounded-xl hover:bg-amber-500/20 cursor-pointer disabled:opacity-50"
            >
              {busy === 'credit' ? 'Crediting...' : 'Test 5% Bonus Lock'}
            </button>
            <button
              type="button"
              onClick={handleUnlock}
              disabled={busy !== null || !canUnlock}
              className="min-h-[46px] px-4 py-2 text-xs font-bold bg-emerald-400 text-slate-950 rounded-xl hover:bg-emerald-300 cursor-pointer disabled:opacity-40"
            >
              {busy === 'unlock' ? 'Unlocking...' : 'Unlock to Withdrawable'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0F1014] border border-[#2C2D33] rounded-3xl p-5 sm:p-6 space-y-5">
          <div>
            <div className="text-xs font-medium text-slate-400">Locked Bonus ({currency})</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
              {formatMinor(wallet?.lockedRefBonusMinor ?? 0, currency)}
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300">Rounds played</span>
                <span className="font-mono tabular-nums text-white">
                  {poolsPlayed} / {flags.referralMinPools}
                </span>
              </div>
              <div className="h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-amber-400 transition-all" style={{ width: `${poolProgress}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300">Turnover threshold</span>
                <span className="font-mono tabular-nums text-white">
                  {formatMinor(turnover, currency, false)} / {formatMinor(flags.referralMinTurnoverMinor, currency, false)}
                </span>
              </div>
              <div className="h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-400 transition-all" style={{ width: `${turnoverProgress}%` }} />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#0F1014] border border-[#2C2D33] rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">Referred Accounts</h3>
          <span className="text-xs font-mono tabular-nums text-slate-400">{referrals.length} total</span>
        </div>
        {referrals.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-400">
            No referred users yet. Share your link to earn 5% bonuses.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#07060A] text-xs font-medium text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-4 py-3">Currency</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Locked Bonus</th>
                  <th className="px-5 py-3 text-right">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {referrals.map((r) => (
                  <tr key={r.referralId}>
                    <td className="px-5 py-3 font-medium text-white">{r.referredDisplayName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-300">{r.currency}</td>
                    <td className="px-4 py-3 text-xs text-slate-300">{r.status}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-400">
                      {formatMinor(r.bonusAmountMinor, r.currency, false)}
                    </td>
                    <td className="px-5 py-3 text-right text-xs text-slate-400">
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
  wallet: Wallet | null;
  demoCreditsMinor: number;
  isAdmin: boolean;
  adminEmailSessionActive?: boolean;
  userPermissions?: AdminPermissionKey[];
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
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
  wallet,
  demoCreditsMinor,
  isAdmin,
  adminEmailSessionActive = false,
  userPermissions = [],
  onOpenDeposit,
  onOpenWithdraw,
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
  const [previewingSlot, setPreviewingSlot] = useState<AudioSlotKey | null>(null);

  useEffect(() => {
    const onAudioCfg = (e: Event) => {
      setGlobalAudioCfg((e as CustomEvent<AudioGlobalConfig | null>).detail);
    };
    const onAudioPrefs = (e: Event) => {
      const next = (e as CustomEvent<UserAudioPrefs>).detail;
      if (next) setAudioPrefs(next);
    };
    window.addEventListener('ep-audio-config-updated', onAudioCfg);
    window.addEventListener('ep-audio-prefs-updated', onAudioPrefs);
    return () => {
      window.removeEventListener('ep-audio-config-updated', onAudioCfg);
      window.removeEventListener('ep-audio-prefs-updated', onAudioPrefs);
      stopPreviewAudio();
    };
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
            ? 'Language reset to English.'
            : `Site language switched to ${found ? `${found.name} (${found.nativeName})` : code}.`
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
  const referralInviteText = buildReferralInviteMessage(activeReferralCode);
  const referralDisplayText =
    referralUrl || (hasSignedInIdentity ? 'Generating referral link...' : 'Sign in to get your link');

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
      hasIdentity
        ? fetchReferralChain(emailSessionToken || null, { defaultCode: profile?.referralCode }).catch(() => null)
        : Promise.resolve(null),
    ]).then(([pol, rates, chain]) => {
      if (!active) return;
      setPolicies(pol);
      setRefRates(rates);
      if (chain?.myNode?.parentCode) setDirectParentCode(chain.myNode.parentCode);
      if (chain?.myNode?.referralCode) setMlmReferralCode(chain.myNode.referralCode);
    });
    return () => {
      active = false;
    };
  }, [profile?.uid, profile?.referralCode, emailSessionUser?.uid, emailSessionToken]);

  return (
    <div className="space-y-5 pb-16">
      {/* SIMPLIFIED USER PROFILE: Username · Language · Sign In/Out · User ID · Total Balance · Referral Link · Deposit & Withdraw */}
      <section className="bg-gradient-to-br from-[#0F3325] via-[#0F1815] to-[#0F1014] border border-[#C5912C]/55 rounded-3xl p-5 sm:p-7 space-y-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#FFF7DC] flex flex-wrap items-center gap-2">
              <span className="notranslate" translate="no">
                {profile ? profile.displayName : emailSessionUser ? emailSessionUser.displayName : 'Guest Player'}
              </span>
              {profile?.isSystemAccount && (
                <span
                  className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-md border ${
                    profile.systemAccountStatus === 'APPROVED'
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-600/60'
                      : 'bg-amber-950 text-amber-300 border-amber-600/60'
                  }`}
                >
                  System Account · {profile.systemAccountStatus || 'PENDING'}
                </span>
              )}
            </h2>
            {(profile || emailSessionUser) && (
              <p className="text-xs text-slate-300 mt-0.5 truncate notranslate" translate="no">
                {profile ? privateInfo?.email || privateInfo?.phone || '' : emailSessionUser?.email || ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={apkDownloadUrl}
              download="EarningPool.apk"
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-950/75 hover:bg-emerald-900/80 border border-emerald-500/50 hover:border-emerald-400 text-xs font-bold text-emerald-200 flex items-center gap-1.5 cursor-pointer transition-colors shadow whitespace-nowrap shrink-0"
              title="Download Earning Pool Android APK"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Download APK</span>
            </a>

            <div className="w-[156px] sm:w-[172px]">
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
                buttonClassName="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#0B1117]/95 border border-[#C5912C]/55 hover:border-[#EAB308] text-xs font-bold text-[#FFF7DC] flex items-center justify-between gap-1.5 cursor-pointer transition-colors shadow"
              />
            </div>

            {profile || emailSessionUser ? (
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[42px] px-4 py-1.5 rounded-xl bg-[#1A1314] border border-red-500/40 text-xs font-bold text-red-300 hover:bg-red-950/60 cursor-pointer flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onRequireAuth()}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-xs font-black hover:brightness-105 cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5 border-t border-white/10">
          {/* USER ID */}
          <div className="bg-[#07060A]/80 border border-slate-800 rounded-2xl p-4 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">User ID</div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs font-mono font-bold text-white truncate notranslate" translate="no">{userId}</code>
              <button
                type="button"
                onClick={() => void copyText(userId, 'id')}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer shrink-0"
                aria-label="Copy User ID"
              >
                {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* TOTAL BALANCE */}
          <div className="bg-[#07060A]/80 border border-emerald-500/35 rounded-2xl p-4 space-y-1">
            <div className="text-[11px] font-semibold text-emerald-300 uppercase tracking-wider">
              Total Balance (<span className="notranslate" translate="no">{currency}</span>)
            </div>
            <div className="text-xl font-extrabold font-mono tabular-nums text-[#FFF7DC] notranslate" translate="no">
              {formatMinor(totalBalanceMinor, currency)}
            </div>
          </div>

          {/* REFERRAL LINK */}
          <div className="bg-[#07060A]/80 border border-[#C5912C]/40 rounded-2xl p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold text-[#F5D377] uppercase tracking-wider">
                Referral Link
              </div>
              {activeReferralCode && (
                <span className="text-[10px] font-mono font-bold text-emerald-300 notranslate" translate="no">
                  {activeReferralCode}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-1.5">
              <code
                onClick={() => void copyText(referralInviteText, 'ref')}
                title={referralInviteText || referralDisplayText}
                className="text-xs font-mono text-slate-200 truncate notranslate cursor-pointer select-all"
                translate="no"
              >
                {referralDisplayText}
              </code>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={!referralInviteText && hasSignedInIdentity}
                  onClick={() => void copyText(referralInviteText, 'ref')}
                  className="p-1.5 rounded-lg bg-[#241B0A] border border-[#C5912C]/50 text-[#FDE08D] hover:bg-[#33270F] cursor-pointer disabled:opacity-50"
                  aria-label="Copy Referral Link, APK Link & Code"
                  title={copiedRef ? 'Copied!' : 'Copy Referral Link + APK Link + Code'}
                >
                  {copiedRef ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  disabled={!referralInviteText && hasSignedInIdentity}
                  onClick={() => void handleShareReferral()}
                  className="p-1.5 rounded-lg bg-emerald-950/75 border border-emerald-500/45 text-emerald-300 hover:bg-emerald-900/80 cursor-pointer disabled:opacity-50"
                  aria-label="Share Referral Link & APK"
                  title="Share Referral Link + APK Link + Code"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {referralApkUrl && (
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 pt-0.5">
                <span className="truncate">Copy/Share sends Web + APK + Code</span>
                <a
                  href={referralApkUrl}
                  download="EarningPool.apk"
                  className="inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200 font-semibold whitespace-nowrap shrink-0 underline underline-offset-2"
                >
                  <Download className="w-2.5 h-2.5" />
                  <span>APK</span>
                </a>
              </div>
            )}
          </div>
        </div>

        {/* DEPOSIT & WITHDRAW ACTION BUTTONS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
          <button
            type="button"
            onClick={onOpenDeposit}
            className="min-h-[52px] px-6 py-3 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 hover:brightness-105 text-slate-950 text-sm font-black shadow-lg shadow-emerald-950/50 cursor-pointer flex items-center justify-center gap-2 transition-all"
          >
            <ArrowDownLeft className="w-5 h-5" />
            <span>Deposit</span>
          </button>
          <button
            type="button"
            onClick={onOpenWithdraw}
            className="min-h-[52px] px-6 py-3 rounded-2xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] hover:brightness-105 text-slate-950 text-sm font-black shadow-lg shadow-amber-950/50 cursor-pointer flex items-center justify-center gap-2 transition-all"
          >
            <ArrowUpRight className="w-5 h-5" />
            <span>Withdraw</span>
          </button>
        </div>
      </section>

      {/* AUTO JOIN NEXT ROUND (AVAILABLE FOR EVERY USER) */}
      <section className="bg-[#0F1014] border border-[#C5912C]/40 rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                autoJoinEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-400'
                  : 'bg-slate-800/80 border-slate-700 text-slate-400'
              }`}
            >
              <RefreshCw className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-extrabold text-[#FFF7DC]">
                  Auto Join Next Round
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                    autoJoinEnabled
                      ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {autoJoinEnabled ? 'ON' : 'OFF'}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                Automatically join the next pool table in the same slab after a round ends when your Pool Balance covers the stake.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={autoJoinEnabled}
            aria-label="Toggle Auto Join Next Round"
            onClick={() => onToggleAutoJoin?.(!autoJoinEnabled)}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              autoJoinEnabled
                ? 'bg-emerald-500 border-emerald-400'
                : 'bg-slate-800 border-slate-600'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${
                autoJoinEnabled ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* SEPARATE BACKGROUND MUSIC & OTHER MUSIC / SOUND CUSTOMIZATION */}
      <section className="bg-[#0F1014] border border-[#C5912C]/40 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
              <Music className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#FFF7DC]">Music &amp; Sound Settings</h3>
              <p className="text-[11px] text-slate-400">
                Customize Background Music and other game sounds separately
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const reset = resetUserAudioPrefs();
              setAudioPrefs(reset);
              stopPreviewAudio();
              setPreviewingSlot(null);
              onNotify('ok', 'Audio preferences reset to default.');
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Background Music Control */}
          <div className="rounded-2xl bg-[#07060A]/85 border border-emerald-500/30 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Background Music</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  {globalAudioCfg?.slots.backgroundMusic?.url
                    ? globalAudioCfg.slots.backgroundMusic.fileName || 'Custom admin track'
                    : 'Built-in studio lounge piano'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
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
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 flex items-center justify-center cursor-pointer"
                >
                  {previewingSlot === 'backgroundMusic' ? (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = updateUserAudioPrefs({ bgEnabled: !audioPrefs.bgEnabled });
                    setAudioPrefs(next);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    audioPrefs.bgEnabled
                      ? 'bg-emerald-950 border-emerald-500/60 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {audioPrefs.bgEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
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
                className="flex-1 accent-emerald-400 cursor-pointer"
              />
              <span className="text-[11px] font-mono text-white w-9 text-right">
                {Math.round(audioPrefs.bgVolume * 100)}%
              </span>
            </div>
          </div>

          {/* Other Music & Game Effects Control */}
          <div className="rounded-2xl bg-[#07060A]/85 border border-[#C5912C]/35 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-[#FDE047]" />
                  <span>Other Music &amp; Effects</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  Clicks, seat joins, countdown, coins &amp; winner sounds
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = updateUserAudioPrefs({ sfxEnabled: !audioPrefs.sfxEnabled });
                  setAudioPrefs(next);
                }}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer shrink-0 ${
                  audioPrefs.sfxEnabled
                    ? 'bg-amber-950/70 border-[#EAB308]/60 text-[#FDE08D]'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                {audioPrefs.sfxEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="flex items-center gap-2.5">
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
                className="flex-1 accent-[#EAB308] cursor-pointer"
              />
              <span className="text-[11px] font-mono text-white w-9 text-right">
                {Math.round(audioPrefs.sfxVolume * 100)}%
              </span>
            </div>
          </div>
        </div>

        {/* Expandable Per-Component Sound Customizer */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowMoreAudio((v) => !v)}
            className="text-xs font-semibold text-[#F5D377] hover:text-[#FEF08A] flex items-center gap-1 cursor-pointer"
          >
            {showMoreAudio ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showMoreAudio ? 'Hide individual sound controls' : 'Customize each sound component'}</span>
          </button>

          {showMoreAudio && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {AUDIO_SLOT_META.filter((m) => m.group === 'effects').map((meta) => {
                const slotOverride = audioPrefs.slotOverrides[meta.key];
                const enabled = slotOverride?.enabled !== false;
                const vol = slotOverride?.volume ?? 1;
                const hasCustom = Boolean(globalAudioCfg?.slots[meta.key]?.url);
                return (
                  <div
                    key={meta.key}
                    className="rounded-xl bg-[#07060A]/75 border border-slate-800 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{meta.label}</div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {hasCustom ? 'Custom track active' : 'Studio sound'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => previewAudioSlot(meta.key)}
                          aria-label={`Preview ${meta.label}`}
                          className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = updateUserSlotPref(meta.key, { enabled: !enabled });
                            setAudioPrefs(next);
                          }}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                            enabled
                              ? 'bg-emerald-950/70 border-emerald-600/50 text-emerald-300'
                              : 'bg-slate-900 border-slate-700 text-slate-500'
                          }`}
                        >
                          {enabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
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
                        className="flex-1 accent-[#EAB308] cursor-pointer"
                      />
                      <span className="text-[10px] font-mono text-slate-300 w-8 text-right">
                        {Math.round(vol * 100)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Privacy & Policy Button (shows Game Policy, Bonus Structure, Org Hierarchy, Merchant Policy) */}
      <section className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => setShowPolicyModal(true)}
          className="px-4 py-2.5 rounded-xl bg-[#0F1824] border border-sky-500/45 hover:border-sky-400 text-xs font-bold text-sky-200 cursor-pointer flex items-center gap-2"
        >
          <FileText className="w-4 h-4 text-sky-300" />
          <span>Privacy &amp; Policy</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        {directParentCode && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#11151F] border border-[#C5912C]/40 text-xs text-slate-300 flex items-center gap-2">
            <span>Parent Code:</span>
            <span className="font-mono font-bold text-[#FDE08D] notranslate" translate="no">
              {directParentCode}
            </span>
          </div>
        )}
      </section>

      {/* Hidden from regular users — shown strictly to Admins / delegated staff */}
      {showStaffAccess && (
        <section className="flex flex-wrap items-center gap-2.5">
          {(isAdmin || adminEmailSessionActive) && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="px-4 py-2.5 rounded-xl bg-[#1D1708] border border-[#EAB308]/55 hover:bg-[#2A210B] text-xs font-bold text-[#FDE08D] cursor-pointer flex items-center gap-2"
            >
              <Shield className="w-4 h-4 text-[#FDE047]" />
              <span>Admin Console</span>
              <ChevronRight className="w-3.5 h-3.5" />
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
                className="px-3.5 py-2 rounded-xl bg-[#0B1422] border border-sky-500/45 hover:border-sky-400 text-xs font-semibold text-sky-200 cursor-pointer flex items-center gap-1.5"
              >
                <Shield className="w-3.5 h-3.5 text-sky-300" />
                <span>{perm.label}</span>
              </button>
            ))}
        </section>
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
