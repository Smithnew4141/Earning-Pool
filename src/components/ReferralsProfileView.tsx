import { useMemo, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  Coins,
  Copy,
  Download,
  FastForward,
  Gift,
  Globe,
  LogOut,
  MessageCircle,
  Play,
  RotateCcw,
  Shield,
  ShieldAlert,
  Trophy,
  UserPlus,
  Wallet as WalletIcon,
} from 'lucide-react';
import { SearchableSelect, type SearchableOption } from './SearchableSelect';
import { CURRENCY_ORDER, formatMinor, isHighUnitCurrency } from '../lib/config';
import {
  applySiteLanguage,
  getSavedSiteLanguage,
  GOOGLE_TRANSLATE_LANGUAGES,
} from '../lib/languages';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  creditReferralBonusLockDemo,
  submitPrivacyRequest,
  unlockReferralBonusIfEligible,
} from '../lib/ledgerEngine';
import type {
  CurrencyCode,
  LedgerEntry,
  ReferralRecord,
  SlabConfig,
  SystemFlags,
  UserPrivateInfo,
  UserProfile,
  UserSessionTelemetry,
  Wallet,
} from '../types/platform';

interface ReferralsViewProps {
  profile: UserProfile | null;
  currency: CurrencyCode;
  wallet: Wallet | null;
  referrals: ReferralRecord[];
  flags: SystemFlags;
  onBackToProfile: () => void;
  onRequireAuth: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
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
}: ReferralsViewProps) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const referralUrl = profile
    ? `${window.location.origin}/?ref=${profile.referralCode}`
    : `${window.location.origin}/?ref=SIGNIN`;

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

  const handleCopy = () => {
    navigator.clipboard?.writeText(referralUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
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
            <div className="text-xs font-medium text-slate-400">Your referral link</div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono bg-[#07060A] border border-slate-800 rounded-xl px-3.5 py-3 truncate text-slate-200">
                {referralUrl}
              </code>
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-slate-800 border border-slate-700 rounded-xl text-white hover:bg-slate-700 cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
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
  slabs: SlabConfig[];
  selectedSlabNum: number;
  autoRejoin: boolean;
  wallet: Wallet | null;
  demoCreditsMinor: number;
  isAdmin: boolean;
  adminEmailSessionActive?: boolean;
  sessions: UserSessionTelemetry[];
  ledgerEntries: LedgerEntry[];
  busyAction: string | null;
  onChangeCurrency: (code: CurrencyCode) => void;
  onChangeSlab: (slabNum: number) => void;
  onToggleAutoRejoin: (val: boolean) => void;
  onSpawnFakePlayers: () => void;
  onAddTestCredit: () => void;
  onSkipTimer: () => void;
  onNavigate: (tab: 'pools' | 'wallet' | 'referrals' | 'winners' | 'support') => void;
  onOpenAdmin: () => void;
  onSignOut: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
  onRequireAuth: () => void;
  hasRealDeposit?: boolean;
  onOpenHowToPlay?: () => void;
  emailSessionUser?: { uid: string; email: string; displayName: string; role?: 'USER' | 'ADMIN'; provider: 'email' } | null;
}

export function ProfileView({
  profile,
  privateInfo,
  currency,
  slabs,
  selectedSlabNum,
  autoRejoin,
  wallet,
  demoCreditsMinor,
  isAdmin,
  adminEmailSessionActive = false,
  sessions,
  ledgerEntries,
  busyAction,
  onChangeCurrency,
  onChangeSlab,
  onToggleAutoRejoin,
  onSpawnFakePlayers,
  onAddTestCredit,
  onSkipTimer,
  onNavigate,
  onOpenAdmin,
  onSignOut,
  onNotify,
  onRequireAuth,
  hasRealDeposit = false,
  onOpenHowToPlay,
  emailSessionUser,
}: ProfileViewProps) {
  const [phone, setPhone] = useState(privateInfo?.phone || '');
  const [address, setAddress] = useState(privateInfo?.address || '');
  const [country, setCountry] = useState(privateInfo?.country || 'US');
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [selectedLang, setSelectedLang] = useState<string>(() => getSavedSiteLanguage());
  const [langBusy, setLangBusy] = useState(false);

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
  const referralUrl = profile
    ? `${window.location.origin}/?ref=${profile.referralCode}`
    : `${window.location.origin}/?ref=SIGNIN`;

  const currencySlabs = slabs
    .filter((s) => s.currency === currency)
    .sort((a, b) => a.slabNumber - b.slabNumber);

  const copyText = (text: string, which: 'id' | 'ref') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    if (which === 'id') {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1600);
    } else {
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1600);
    }
  };

  const handleSave = async () => {
    if (!profile) return;
    setBusy('save');
    try {
      await updateDoc(doc(db, 'users', profile.uid, 'private', 'info'), {
        phone: phone.trim().slice(0, 32),
        address: address.trim().slice(0, 240),
        country: country.trim().toUpperCase().slice(0, 8),
        ageVerified: true,
        updatedAt: new Date().toISOString(),
      });
      onNotify('ok', 'Private profile details saved.');
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `users/${profile.uid}/private/info`);
    } finally {
      setBusy(null);
    }
  };

  const handleExport = () => {
    if (!profile) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      profile,
      privateInfo,
      sessions,
      ledgerCount: ledgerEntries.length,
      ledgerEntries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `earning-pool-export-${profile.uid.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('ok', 'Downloaded JSON archive of your account.');
  };

  const handleRequestErasure = async () => {
    if (!profile) return;
    setBusy('erasure');
    try {
      await submitPrivacyRequest(
        profile.uid,
        'ERASURE',
        'User requested PII anonymization while retaining immutable financial ledger.'
      );
      onNotify('ok', 'PII erasure request submitted.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        status: 'REVOKED',
        lastSeenAt: new Date().toISOString(),
      });
      onNotify('ok', `Revoked session ${sessionId}.`);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `sessions/${sessionId}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* CORE PROFILE IDENTITY CARD: USER ID · TOTAL BALANCE · REFERRAL LINK */}
      <section className="bg-gradient-to-br from-[#0F3325] via-[#0F1815] to-[#0F1014] border border-[#C5912C]/55 rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-[#FFF7DC]">
              {profile ? profile.displayName : emailSessionUser ? emailSessionUser.displayName : 'Guest Player'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {profile
                ? privateInfo?.email || privateInfo?.phone || 'Verified account'
                : emailSessionUser
                ? `${emailSessionUser.email} · ${emailSessionUser.role === 'ADMIN' ? 'Admin password session' : 'Verified by code'}`
                : 'Sign in with email code, phone SMS, or Google'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-[152px] sm:w-[168px]">
              <SearchableSelect
                value={selectedLang}
                options={languageOptions}
                onChange={(code) => void handleSelectLanguage(code)}
                dropdownTitle={`Languages (${GOOGLE_TRANSLATE_LANGUAGES.length})`}
                searchPlaceholder="Search English, বাংলা, हिन्दी, العربية..."
                ariaLabel="Select site language"
                align="right"
                noTranslateButton
                prefix={
                  <Globe
                    className={`w-3.5 h-3.5 text-sky-400 shrink-0 ${langBusy ? 'animate-spin' : ''}`}
                  />
                }
                buttonClassName="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#0B1117]/95 border border-[#C5912C]/55 hover:border-[#EAB308] text-xs font-bold text-[#FFF7DC] flex items-center justify-between gap-1.5 cursor-pointer transition-colors shadow"
              />
            </div>
            {(profile || emailSessionUser) && (
              <button
                type="button"
                onClick={() => onNavigate('pools')}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer flex items-center gap-1.5 shadow"
              >
                <Play className="w-3.5 h-3.5 fill-slate-950" />
                <span>{hasRealDeposit ? 'Play Live' : 'Play Demo'}</span>
              </button>
            )}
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
                Create Account / Sign In
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-white/10">
          {/* USER ID */}
          <div className="bg-[#07060A]/80 border border-slate-800 rounded-2xl p-4 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">User ID</div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs font-mono font-bold text-white truncate">{userId}</code>
              <button
                type="button"
                onClick={() => copyText(userId, 'id')}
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
              Total Balance ({currency})
            </div>
            <div className="text-xl font-extrabold font-mono tabular-nums text-[#FFF7DC]">
              {formatMinor(totalBalanceMinor, currency)}
            </div>
          </div>

          {/* REFERRAL LINK */}
          <div className="bg-[#07060A]/80 border border-[#C5912C]/40 rounded-2xl p-4 space-y-1.5">
            <div className="text-[11px] font-semibold text-[#F5D377] uppercase tracking-wider">
              Referral Link
            </div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs font-mono text-slate-200 truncate">{referralUrl}</code>
              <button
                type="button"
                onClick={() => copyText(referralUrl, 'ref')}
                className="p-1.5 rounded-lg bg-[#241B0A] border border-[#C5912C]/50 text-[#FDE08D] hover:bg-[#33270F] cursor-pointer shrink-0"
                aria-label="Copy Referral Link"
              >
                {copiedRef ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* PROFILE MENU (All secondary options live cleanly here!) */}
      <section className="space-y-3">
        <h3 className="text-sm font-extrabold text-[#F5D377] uppercase tracking-wider px-1">
          Profile Menu
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('wallet')}
            className="text-left p-4 rounded-2xl bg-[#0F1014] border border-[#C5912C]/40 hover:border-[#EAB308] transition-all cursor-pointer flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
                <WalletIcon className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">Wallet</div>
                <div className="text-[11px] text-slate-400 truncate">Deposit, withdraw & history</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#E5C15E] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('referrals')}
            className="text-left p-4 rounded-2xl bg-[#0F1014] border border-[#C5912C]/40 hover:border-[#EAB308] transition-all cursor-pointer flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
                <Gift className="w-5 h-5 text-amber-400" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">Referrals</div>
                <div className="text-[11px] text-slate-400 truncate">5% bonus & unlock progress</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#E5C15E] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('winners')}
            className="text-left p-4 rounded-2xl bg-[#0F1014] border border-[#C5912C]/40 hover:border-[#EAB308] transition-all cursor-pointer flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#EAB308]/15 border border-[#EAB308]/35 flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5 text-[#FDE047]" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">Winners Board</div>
                <div className="text-[11px] text-slate-400 truncate">Top winners & fair proofs</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#E5C15E] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('support')}
            className="text-left p-4 rounded-2xl bg-[#0F1014] border border-emerald-500/45 hover:border-emerald-400 transition-all cursor-pointer flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
                <MessageCircle className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">Live Chat Support</div>
                <div className="text-[11px] text-slate-400 truncate">Customer service &amp; resets</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-emerald-400 shrink-0" />
          </button>

          {onOpenHowToPlay && (
            <button
              type="button"
              onClick={onOpenHowToPlay}
              className="text-left p-4 rounded-2xl bg-[#0F1014] border border-[#C5912C]/40 hover:border-[#EAB308] transition-all cursor-pointer flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-[#C5912C]/45 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5 text-[#FDE047]" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white">How to Play Guide</div>
                  <div className="text-[11px] text-slate-400 truncate">Step-by-step manual &amp; demo</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#E5C15E] shrink-0" />
            </button>
          )}

          {(isAdmin || adminEmailSessionActive) && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-left p-4 rounded-2xl bg-[#1D1708] border border-[#EAB308]/60 hover:bg-[#2A210B] transition-all cursor-pointer flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#EAB308]/20 border border-[#EAB308]/50 flex items-center justify-center shrink-0">
                  <Shield className="w-5 h-5 text-[#FDE047]" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#FDE08D]">Admin Console</div>
                  <div className="text-[11px] text-amber-200/75 truncate">Portrait & landscape allowed</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#FDE08D] shrink-0" />
            </button>
          )}
        </div>
      </section>

      {/* TABLE & GAME SETTINGS (Moved out of Play board so the board stays pure!) */}
      <section className="bg-[#0F1014] border border-[#2C2D33] rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-white">Game Table Settings</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Choose your currency and stake slab before opening the fullscreen board.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('pools')}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-xs font-black cursor-pointer hover:brightness-105"
          >
            Go to Board
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-400">Active Currency</label>
            <div className="flex flex-wrap gap-1.5">
              {CURRENCY_ORDER.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangeCurrency(c)}
                  className={`min-h-[38px] px-3.5 py-1.5 text-xs font-extrabold rounded-xl cursor-pointer transition-all ${
                    currency === c
                      ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950'
                      : 'bg-[#07060A] border border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-400">Table Stake Slab ({currency})</label>
            <select
              value={selectedSlabNum}
              onChange={(e) => onChangeSlab(Number(e.target.value))}
              className="w-full min-h-[40px] px-3.5 py-2 text-xs font-bold bg-[#07060A] border border-slate-700 text-white rounded-xl cursor-pointer"
            >
              {currencySlabs.map((s) => (
                <option key={s.slabId} value={s.slabNumber}>
                  Slab {s.slabNumber} · {formatMinor(s.stakeMinor, currency)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#F5D377] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoRejoin}
              onChange={(e) => onToggleAutoRejoin(e.target.checked)}
              className="w-4 h-4 rounded accent-[#EAB308]"
            />
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Auto-Rejoin next round after winning</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onSpawnFakePlayers}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1D1708] border border-[#C5912C]/55 text-xs font-bold text-[#FDE08D] hover:bg-[#2B220B] cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{busyAction === 'sandbox' ? 'Spawning...' : 'Spawn Fake Players'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onAddTestCredit}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0A261B] border border-emerald-500/50 text-xs font-bold text-emerald-200 hover:bg-[#0F3828] cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <Coins className="w-3.5 h-3.5" />
              <span>{busyAction === 'credit' ? 'Adding...' : 'Add Test Credit'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onSkipTimer}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer flex items-center gap-1.5"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Skip Timer</span>
            </button>
          </div>
        </div>
      </section>

      {/* ACCOUNT PII & PRIVACY (when signed in) */}
      {profile && privateInfo && (
        <>
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-[#0F1014] border border-[#2C2D33] rounded-3xl p-5 sm:p-6 space-y-4">
              <h3 className="text-base font-semibold text-white">Account Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Display name</label>
                  <input value={profile.displayName} readOnly className="w-full min-h-[44px] px-3.5 py-2 bg-[#07060A] border border-slate-800 rounded-xl text-slate-300" />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Verified email</label>
                  <input value={privateInfo.email} readOnly className="w-full min-h-[44px] px-3.5 py-2 bg-[#07060A] border border-slate-800 rounded-xl text-slate-300" />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Phone</label>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2 bg-[#07060A] border border-slate-700 text-white rounded-xl" placeholder="+1 555 0100" />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Country code</label>
                  <input value={country} onChange={(e) => setCountry(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2 bg-[#07060A] border border-slate-700 text-white rounded-xl font-mono uppercase" maxLength={2} />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-slate-400 block mb-1">Residential address</label>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full min-h-[44px] px-3.5 py-2 bg-[#07060A] border border-slate-700 text-white rounded-xl" placeholder="Optional for enhanced KYC" />
                </div>
              </div>
              <button
                type="button"
                onClick={handleSave}
                disabled={busy !== null}
                className="min-h-[44px] px-6 py-2 text-sm font-bold bg-emerald-400 text-slate-950 rounded-xl hover:bg-emerald-300 cursor-pointer disabled:opacity-50"
              >
                {busy === 'save' ? 'Saving...' : 'Save Changes'}
              </button>
            </div>

            <div className="lg:col-span-5 bg-[#0F1014] border border-[#2C2D33] rounded-3xl p-5 sm:p-6 space-y-4">
              <h3 className="text-base font-semibold text-white">Privacy & Retention</h3>
              <div className="text-xs text-slate-300 space-y-2 border-y border-slate-800 py-4">
                <div className="flex justify-between">
                  <span className="text-slate-400">Account status</span>
                  <span className="font-mono font-semibold text-emerald-400">{profile.status}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">KYC tier</span>
                  <span className="font-mono font-semibold text-white">{profile.kycTier}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Withdrawals</span>
                  <span className={`font-mono font-semibold ${profile.withdrawalsEnabled === false ? 'text-red-400' : 'text-emerald-400'}`}>
                    {profile.withdrawalsEnabled === false ? 'PAUSED' : 'ENABLED'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleExport}
                className="w-full min-h-[44px] px-4 py-2 text-sm font-semibold bg-slate-800 text-white border border-slate-700 rounded-xl hover:bg-slate-700 cursor-pointer flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Export Data (JSON)</span>
              </button>
              <button
                type="button"
                onClick={handleRequestErasure}
                disabled={busy !== null}
                className="w-full min-h-[44px] px-4 py-2 text-sm font-semibold bg-red-950/60 text-red-200 border border-red-800/80 rounded-xl hover:bg-red-900/60 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>{busy === 'erasure' ? 'Submitting...' : 'Request PII Erasure'}</span>
              </button>
            </div>
          </section>

          <section className="bg-[#0F1014] border border-[#2C2D33] rounded-3xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800">
              <h3 className="text-base font-semibold text-white">Active Devices & Sessions</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#07060A] text-slate-400 font-medium border-b border-slate-800">
                  <tr>
                    <th className="px-5 py-3">Device ID</th>
                    <th className="px-4 py-3">IP / ASN</th>
                    <th className="px-4 py-3">Region</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {sessions.map((s) => (
                    <tr key={s.sessionId}>
                      <td className="px-5 py-3 font-mono text-white">{s.deviceId}</td>
                      <td className="px-4 py-3 font-mono text-slate-300">{s.ipAddress} · {s.asn}</td>
                      <td className="px-4 py-3 font-mono text-slate-300">{s.geoCountry}{s.isVpnProxy ? ' (VPN)' : ''}</td>
                      <td className="px-4 py-3 font-mono text-emerald-400">{s.status}</td>
                      <td className="px-5 py-3 text-right">
                        {s.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() => handleRevokeSession(s.sessionId)}
                            className="min-h-[36px] text-red-400 hover:text-red-300 underline cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
