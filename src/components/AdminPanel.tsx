import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, CheckCircle2, Coins, KeyRound, Pencil, Play, Search, ShieldAlert, Trash2, UserPlus, X, XCircle } from 'lucide-react';
import { AdminLoginPage } from './AdminLoginPage';
import { DepositAutomationAdminPanel } from './DepositAutomationAdminPanel';
import { PaymentMethodsConfigPanel } from './PaymentMethodsConfigPanel';
import { AdminSupportChatPanel } from './SupportChatView';
import { BOOTSTRAP_ADMIN_EMAIL, countryCodeToName, formatMinor } from '../lib/config';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  adminApproveMakerChecker,
  adminCreateFakeUser,
  adminCreateManagedUser,
  adminCreateMakerCheckerRequest,
  adminDeleteSession,
  adminDeleteUser,
  adminExecutePrivacyErasure,
  adminGrantCreditToAllUsers,
  adminGrantCreditToSingleUser,
  adminProcessWithdrawal,
  adminResolveDispute,
  adminSeedFakeUsersWithCredit,
  adminSendUserPasswordReset,
  adminSetUserFreeze,
  adminSetUserWalletBalance,
  adminSetUserWithdrawalEnabled,
  adminUpdateManagedUser,
  initializePlatformConfigAsAdmin,
  logAdminAudit,
} from '../lib/ledgerEngine';
import { runMustPassQASuite } from '../lib/qaTests';
import type {
  AdminAuditLog,
  CurrencyCode,
  CurrencyConfig,
  DepositRequestRecord,
  MakerCheckerRequest,
  P2PDispute,
  PaymentMethodConfig,
  PrivacyRequest,
  QATestResult,
  SlabConfig,
  SystemFlags,
  TreasuryReserve,
  UserProfile,
  UserSessionTelemetry,
  Wallet,
  WalletTransactionAudit,
  WithdrawalRecord,
} from '../types/platform';

interface AdminPanelProps {
  isAdmin: boolean;
  adminEmailSessionActive?: boolean;
  adminSessionToken?: string | null;
  onAdminSessionRotated?: (session: {
    token: string;
    expiresAtMs: number;
    user: { uid: string; email: string; displayName: string; role?: 'USER' | 'ADMIN'; provider: 'email' };
  }) => void;
  configPersisted: boolean;
  currencies: CurrencyConfig[];
  slabs: SlabConfig[];
  flags: SystemFlags;
  reserves: TreasuryReserve[];
  onAdminAuthenticated?: (session: {
    token: string;
    expiresAtMs: number;
    user: { uid: string; email: string; displayName: string; role?: 'USER' | 'ADMIN'; provider: 'email' };
  }) => void;
  onOpenAuthModal?: (tab?: 'password' | 'phone') => void;
  onGoogleSignIn?: () => Promise<void>;
  onExitAdmin: () => void;
  onRefreshConfig: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

type AdminTab = 'telemetry' | 'treasury' | 'deposits' | 'operations' | 'support' | 'config' | 'qa';

export function AdminPanel({
  isAdmin,
  adminEmailSessionActive = false,
  adminSessionToken = null,
  onAdminSessionRotated,
  configPersisted,
  currencies,
  slabs,
  flags,
  reserves,
  onAdminAuthenticated,
  onOpenAuthModal,
  onGoogleSignIn,
  onExitAdmin,
  onRefreshConfig,
  onNotify,
}: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>('treasury');
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [sessions, setSessions] = useState<UserSessionTelemetry[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [disputes, setDisputes] = useState<P2PDispute[]>([]);
  const [mcRequests, setMcRequests] = useState<MakerCheckerRequest[]>([]);
  const [privacyReqs, setPrivacyReqs] = useState<PrivacyRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [paymentConfigs, setPaymentConfigs] = useState<PaymentMethodConfig[]>([]);
  const [depositRequests, setDepositRequests] = useState<DepositRequestRecord[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransactionAudit[]>([]);

  // Maker-checker form
  const [mcUid, setMcUid] = useState('');
  const [mcCurrency, setMcCurrency] = useState<CurrencyCode>('USD');
  const [mcBucket, setMcBucket] = useState<'AVAILABLE_CASH' | 'LOCKED_REF_BONUS'>('AVAILABLE_CASH');
  const [mcDelta, setMcDelta] = useState('1000');
  const [mcReason, setMcReason] = useState('Goodwill reconciliation credit');

  // Config form
  const [restrictedText, setRestrictedText] = useState(flags.restrictedCountries.join(', '));
  const [rakeBpsInput, setRakeBpsInput] = useState(String(flags.defaultRakeBps));
  const [timerSecInput, setTimerSecInput] = useState(String(flags.defaultTimerSeconds));
  const [refPoolsInput, setRefPoolsInput] = useState(String(flags.referralMinPools));
  const [binanceAddrInput, setBinanceAddrInput] = useState(flags.binanceUsdtAddress || '');
  const [binanceNetInput, setBinanceNetInput] = useState<'TRC20' | 'BEP20' | 'ERC20'>(
    flags.binanceUsdtNetwork || 'TRC20'
  );
  useEffect(() => {
    setBinanceAddrInput(flags.binanceUsdtAddress || '');
    setBinanceNetInput(flags.binanceUsdtNetwork || 'TRC20');
  }, [flags.binanceUsdtAddress, flags.binanceUsdtNetwork]);

  // Reserve editor
  const [editReserveCur, setEditReserveCur] = useState<CurrencyCode>('USD');
  const [hotInput, setHotInput] = useState('');
  const [coldInput, setColdInput] = useState('');

  // QA Suite results
  const [qaResults, setQaResults] = useState<QATestResult[] | null>(null);
  const [qaRunning, setQaRunning] = useState(false);

  // Admin Managed User / Editor / Moderator creation & inline editing state
  const [newRoleInput, setNewRoleInput] = useState<'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN'>('EDITOR');
  const [newAccountIdInput, setNewAccountIdInput] = useState('');
  const [newUserEmailInput, setNewUserEmailInput] = useState('');
  const [editingUser, setEditingUser] = useState<{
    uid: string;
    displayName: string;
    accountId: string;
    role: 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN';
  } | null>(null);
  const [resetEmailInput, setResetEmailInput] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [rowResetPw, setRowResetPw] = useState<{ uid: string; email: string } | null>(null);

  // User table filter controls (for support lookups)
  const [userSearchFilter, setUserSearchFilter] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN'>('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'ACTIVE' | 'FROZEN' | 'ERASED'>('ALL');
  const [userWithdrawalFilter, setUserWithdrawalFilter] = useState<'ALL' | 'ON' | 'OFF'>('ALL');

  // Admin Fake Users & Credit Controls
  const [fakeCurrency, setFakeCurrency] = useState<CurrencyCode>('USD');
  const [fakeAmountMajor, setFakeAmountMajor] = useState('1000');
  const [fakeNameInput, setFakeNameInput] = useState('');
  const [fakeBusy, setFakeBusy] = useState<string | null>(null);

  // Inline balance editing & delete confirmation state
  const [editingBalance, setEditingBalance] = useState<{
    uid: string;
    bucket: 'AVAILABLE_CASH' | 'LOCKED_REF_BONUS';
    value: string;
  } | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);

  // Admin password change state (for server admin session)
  const [curAdminPw, setCurAdminPw] = useState('');
  const [newAdminPw, setNewAdminPw] = useState('');
  const [pwChangeBusy, setPwChangeBusy] = useState(false);

  const handleChangeAdminPassword = async () => {
    if (!adminSessionToken) {
      onNotify('err', 'Sign in on the Admin tab first.');
      return;
    }
    if (!curAdminPw) {
      onNotify('err', 'Enter your current admin password.');
      return;
    }
    if (newAdminPw.length < 8) {
      onNotify('err', 'New password must be at least 8 characters.');
      return;
    }
    setPwChangeBusy(true);
    try {
      const res = await fetch('/api/auth/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminSessionToken}`,
        },
        body: JSON.stringify({ currentPassword: curAdminPw, newPassword: newAdminPw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.user) {
        onNotify('err', data.error || 'Could not update admin password.');
        return;
      }
      onAdminSessionRotated?.({
        token: data.token,
        expiresAtMs: data.expiresAtMs,
        user: data.user,
      });
      setCurAdminPw('');
      setNewAdminPw('');
      onNotify('ok', 'Admin password updated successfully.');
    } catch {
      onNotify('err', 'Network error while updating admin password.');
    } finally {
      setPwChangeBusy(false);
    }
  };

  const loadAdminData = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [uSnap, sSnap, wSnap, wdSnap, dSnap, mcSnap, pSnap, aSnap, pcSnap, drSnap, wtSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(50))),
        getDocs(query(collection(db, 'sessions'), limit(50))),
        getDocs(query(collection(db, 'wallets'), limit(100))),
        getDocs(query(collection(db, 'withdrawals'), limit(50))),
        getDocs(query(collection(db, 'p2pDisputes'), limit(50))),
        getDocs(query(collection(db, 'makerCheckerRequests'), limit(50))),
        getDocs(query(collection(db, 'privacyRequests'), limit(50))),
        getDocs(query(collection(db, 'adminAuditLogs'), orderBy('createdAt', 'desc'), limit(40))),
        getDocs(query(collection(db, 'paymentConfigs'), limit(100))),
        getDocs(query(collection(db, 'depositRequests'), limit(80))),
        getDocs(query(collection(db, 'walletTransactions'), limit(80))),
      ]);
      const loadedUsers = uSnap.docs.map((d) => d.data() as UserProfile);
      setUsers(loadedUsers);
      if (!mcUid && loadedUsers.length > 0) setMcUid(loadedUsers[0].uid);
      setSessions(sSnap.docs.map((d) => d.data() as UserSessionTelemetry));
      setWallets(wSnap.docs.map((d) => d.data() as Wallet));
      setWithdrawals(wdSnap.docs.map((d) => d.data() as WithdrawalRecord));
      setDisputes(dSnap.docs.map((d) => d.data() as P2PDispute));
      setMcRequests(mcSnap.docs.map((d) => d.data() as MakerCheckerRequest));
      setPrivacyReqs(pSnap.docs.map((d) => d.data() as PrivacyRequest));
      setAuditLogs(aSnap.docs.map((d) => d.data() as AdminAuditLog));
      setPaymentConfigs(pcSnap.docs.map((d) => d.data() as PaymentMethodConfig));
      setDepositRequests(drSnap.docs.map((d) => d.data() as DepositRequestRecord));
      setWalletTransactions(
        wtSnap.docs
          .map((d) => d.data() as WalletTransactionAudit)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin_console');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      void loadAdminData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  useEffect(() => {
    const r = reserves.find((x) => x.currency === editReserveCur);
    if (r) {
      setHotInput(String(r.hotWalletMinor));
      setColdInput(String(r.coldWalletMinor));
    }
  }, [editReserveCur, reserves]);

  // Solvency calculation per currency
  const solvencyRows = useMemo(() => {
    return currencies.map((c) => {
      const r = reserves.find((res) => res.currency === c.code);
      const hotColdMinor = (r?.hotWalletMinor ?? 0) + (r?.coldWalletMinor ?? 0);
      const curWallets = wallets.filter((w) => w.currency === c.code);
      const liabilityMinor = curWallets.reduce(
        (acc, w) => acc + w.availableCashMinor + w.escrowLockedMinor + w.lockedRefBonusMinor,
        0
      );
      const pendingPayoutMinor = withdrawals
        .filter((wd) => wd.currency === c.code && ['PENDING_APPROVAL', 'ON_HOLD', 'APPROVED', 'DISPUTED'].includes(wd.status))
        .reduce((acc, wd) => acc + wd.grossAmountMinor, 0);
      const totalRequired = liabilityMinor + pendingPayoutMinor;
      const deficit = hotColdMinor < totalRequired;
      const divisor = Math.pow(10, c.minorUnit);
      return {
        currency: c.code,
        reservesMajor: Math.round(hotColdMinor / divisor),
        liabilitiesMajor: Math.round(totalRequired / divisor),
        hotColdMinor,
        liabilityMinor,
        pendingPayoutMinor,
        coveragePct: totalRequired > 0 ? Math.round((hotColdMinor / totalRequired) * 100) : 100,
        deficit,
      };
    });
  }, [currencies, reserves, wallets, withdrawals]);

  const anyDeficit = solvencyRows.some((r) => r.deficit);

  const filteredUsers = useMemo(() => {
    const q = userSearchFilter.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'ALL' && u.role !== userRoleFilter) return false;
      if (userStatusFilter !== 'ALL' && u.status !== userStatusFilter) return false;
      const withdrawalsOn = u.withdrawalsEnabled !== false;
      if (userWithdrawalFilter === 'ON' && !withdrawalsOn) return false;
      if (userWithdrawalFilter === 'OFF' && withdrawalsOn) return false;
      if (q) {
        const hay = `${u.displayName} ${u.accountId || ''} ${u.uid} ${u.defaultCurrency} ${u.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, userSearchFilter, userRoleFilter, userStatusFilter, userWithdrawalFilter]);

  const hasActiveUserFilters =
    userSearchFilter.trim().length > 0 ||
    userRoleFilter !== 'ALL' ||
    userStatusFilter !== 'ALL' ||
    userWithdrawalFilter !== 'ALL';

  const handleToggleGlobalFlag = async (key: keyof Pick<SystemFlags, 'depositsEnabled' | 'withdrawalsEnabled' | 'poolSpawningEnabled' | 'maintenanceMode'>) => {
    if (!configPersisted) {
      onNotify('err', 'Click "Initialize Platform Config" first to persist system flags.');
      return;
    }
    const nextVal = !flags[key];
    try {
      await updateDoc(doc(db, 'systemFlags', 'global'), {
        [key]: nextVal,
        updatedAt: new Date().toISOString(),
      });
      await logAdminAudit('FLAG_TOGGLED', 'systemFlags', 'global', `Set ${key} = ${String(nextVal)}`);
      onRefreshConfig();
      await loadAdminData();
      onNotify('ok', `Updated ${key} to ${String(nextVal)}.`);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, 'systemFlags/global');
    }
  };

  const handleToggleCurrencyFlag = async (c: CurrencyConfig, key: 'depositsEnabled' | 'withdrawalsEnabled') => {
    if (!configPersisted) {
      onNotify('err', 'Initialize platform config first.');
      return;
    }
    try {
      await updateDoc(doc(db, 'currencies', c.code), {
        [key]: !c[key],
        updatedAt: new Date().toISOString(),
      });
      await logAdminAudit('CURRENCY_FLAG_TOGGLED', 'currency', c.code, `Set ${c.code}.${key} = ${String(!c[key])}`);
      onRefreshConfig();
      onNotify('ok', `Updated ${c.code} ${key}.`);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `currencies/${c.code}`);
    }
  };

  const handleSaveReserve = async () => {
    if (!isAdmin) {
      onNotify('err', `Sign in with Google or Firebase Auth (${BOOTSTRAP_ADMIN_EMAIL}) to modify live reserves.`);
      return;
    }
    if (!configPersisted) {
      onNotify('err', 'Initialize platform config first.');
      return;
    }
    const hot = Math.max(0, Math.round(Number(hotInput) || 0));
    const cold = Math.max(0, Math.round(Number(coldInput) || 0));
    try {
      await updateDoc(doc(db, 'treasuryReserves', editReserveCur), {
        hotWalletMinor: hot,
        coldWalletMinor: cold,
        updatedBy: auth.currentUser?.uid || 'admin',
        updatedAt: new Date().toISOString(),
      });
      await logAdminAudit('RESERVE_UPDATED', 'treasuryReserve', editReserveCur, `Updated ${editReserveCur} hot=${hot}, cold=${cold}`);
      // Auto-pause check on deficit
      const row = solvencyRows.find((x) => x.currency === editReserveCur);
      if (row && hot + cold < row.liabilityMinor + row.pendingPayoutMinor) {
        await updateDoc(doc(db, 'systemFlags', 'global'), {
          withdrawalsEnabled: false,
          poolSpawningEnabled: false,
          updatedAt: new Date().toISOString(),
        });
        await logAdminAudit('SOLVENCY_AUTO_PAUSE', 'systemFlags', 'global', `Deficit detected in ${editReserveCur}; auto-paused payouts and pool spawns.`);
        onNotify('err', `Deficit detected in ${editReserveCur}! Payouts and pool spawning auto-paused.`);
      } else {
        onNotify('ok', `Updated ${editReserveCur} treasury reserves.`);
      }
      onRefreshConfig();
      await loadAdminData();
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `treasuryReserves/${editReserveCur}`);
    }
  };

  const handleSaveGlobalConfig = async () => {
    if (!isAdmin) {
      onNotify('err', `Sign in with Google or Firebase Auth (${BOOTSTRAP_ADMIN_EMAIL}) to save rules.`);
      return;
    }
    if (!configPersisted) {
      onNotify('err', 'Initialize platform config first.');
      return;
    }
    const restrictedCountries = restrictedText
      .split(',')
      .map((s) => s.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2))
      .filter(Boolean);
    try {
      await updateDoc(doc(db, 'systemFlags', 'global'), {
        restrictedCountries,
        defaultRakeBps: Math.min(2000, Math.max(0, Math.round(Number(rakeBpsInput) || 500))),
        defaultTimerSeconds: Math.min(300, Math.max(5, Math.round(Number(timerSecInput) || 20))),
        referralMinPools: Math.min(1000, Math.max(0, Math.round(Number(refPoolsInput) || 3))),
        binanceUsdtAddress: binanceAddrInput.trim().slice(0, 160),
        binanceUsdtNetwork: binanceNetInput,
        updatedAt: new Date().toISOString(),
      });
      await logAdminAudit(
        'CONFIG_UPDATED',
        'systemFlags',
        'global',
        `Updated rake=${rakeBpsInput}bps, timer=${timerSecInput}s, binance=${binanceNetInput}, geo=${restrictedCountries.join(',')}`
      );
      onRefreshConfig();
      await loadAdminData();
      onNotify('ok', 'Global rules & Binance USDT wallet saved.');
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, 'systemFlags/global');
    }
  };

  const handleRunQA = async () => {
    setQaRunning(true);
    try {
      const usd = currencies.find((c) => c.code === 'USD') || currencies[0];
      const out = await runMustPassQASuite(usd);
      setQaResults(out);
      const passed = out.filter((r) => r.status === 'PASS').length;
      onNotify(passed === out.length ? 'ok' : 'err', `QA Suite completed: ${passed}/${out.length} tests passed.`);
    } finally {
      setQaRunning(false);
    }
  };

  if (!isAdmin && !adminEmailSessionActive) {
    return (
      <AdminLoginPage
        onAdminAuthenticated={(session) => onAdminAuthenticated?.(session)}
        onGoogleSignIn={onGoogleSignIn}
        onOpenFirebaseSignIn={onOpenAuthModal ? () => onOpenAuthModal('password') : undefined}
        onExitAdmin={onExitAdmin}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      {/* Separated Admin Header (Strict 3-zone contract) */}
      <header className="border-b border-slate-800 bg-[#0F172A]/95 sticky top-0 z-20 backdrop-blur">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Earning Pool Admin
          </span>

          <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
            {([
              ['treasury', 'Treasury'],
              ['deposits', 'Deposits & API'],
              ['telemetry', 'Users & Credits'],
              ['support', 'Live Chat'],
              ['operations', 'Operations'],
              ['config', 'Config'],
              ['qa', 'QA Suite'],
            ] as [AdminTab, string][]).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`whitespace-nowrap shrink-0 pb-1 border-b-2 transition-colors cursor-pointer ${
                  tab === id
                    ? 'border-emerald-400 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={onExitAdmin}
            className="px-4 py-2 text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            User App
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8 space-y-8">
        {/* Read-only admin password session notice */}
        {!isAdmin && adminEmailSessionActive && (
          <div className="bg-amber-950/60 border border-amber-700/80 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="text-sm font-semibold text-amber-200 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Admin password session active — connect Firebase to manage live records</span>
              </div>
              <div className="text-xs text-amber-100/80 leading-relaxed">
                You are signed into the Admin Console via your server admin password. To read and edit live Firestore records (users, wallets, payouts, configs), connect your verified <span className="font-mono">{BOOTSTRAP_ADMIN_EMAIL}</span> Google or Firebase account.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onGoogleSignIn && (
                <button
                  type="button"
                  onClick={() => void onGoogleSignIn()}
                  className="px-4 py-2 text-xs font-semibold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 cursor-pointer whitespace-nowrap"
                >
                  Connect with Google
                </button>
              )}
              {onOpenAuthModal && (
                <button
                  type="button"
                  onClick={() => onOpenAuthModal('password')}
                  className="px-4 py-2 text-xs font-semibold bg-slate-900 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  Firebase Email Sign-In
                </button>
              )}
              <button
                type="button"
                onClick={() => setTab('config')}
                className="px-4 py-2 text-xs font-semibold bg-slate-800 text-amber-200 border border-amber-700/60 rounded-lg hover:bg-slate-700 cursor-pointer whitespace-nowrap"
              >
                Firebase &amp; Password Settings
              </button>
            </div>
          </div>
        )}

        {/* Init Banner if fresh Firestore */}
        {isAdmin && !configPersisted && (
          <div className="bg-amber-950/60 border border-amber-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-amber-200">Platform config not persisted yet</div>
              <div className="text-xs text-amber-300/80 mt-0.5">
                Initialize default currencies (5), slabs (10–100 per currency), system flags, and treasury reserves in Firestore.
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await initializePlatformConfigAsAdmin();
                  onRefreshConfig();
                  await loadAdminData();
                  onNotify('ok', 'Initialized all currencies, slabs, flags, and treasury reserves.');
                } catch (e) {
                  onNotify('err', e instanceof Error ? e.message : 'Init failed.');
                }
              }}
              className="px-4 py-2 text-xs font-semibold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 cursor-pointer whitespace-nowrap"
            >
              Initialize Platform Config
            </button>
          </div>
        )}

        {anyDeficit && (
          <div className="bg-red-950/70 border border-red-800 rounded-xl p-4 text-sm text-red-200 font-medium">
            Solvency Alert: One or more currency reserves are below liabilities + pending payouts. Auto-pause safeguards recommended.
          </div>
        )}

        {loading && (
          <div className="text-xs text-slate-400 font-mono">Syncing control plane records...</div>
        )}

        {/* TAB 1: TREASURY & SOLVENCY GAUGE */}
        {tab === 'treasury' && (
          <div className="space-y-6">
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-white">Treasury & Solvency Comparison</h2>
                    <p className="text-xs text-slate-400 mt-0.5">Hot + Cold Reserves vs. User Liabilities + Pending Payouts</p>
                  </div>
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={solvencyRows} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                      <XAxis dataKey="currency" stroke="#94A3B8" fontSize={12} />
                      <YAxis stroke="#94A3B8" fontSize={12} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0F172A',
                          borderColor: '#334155',
                          color: '#F8FAFC',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="reservesMajor" name="Hot + Cold Reserves" fill="#10B981" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="liabilitiesMajor" name="Liabilities + Pending" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="text-base font-semibold text-white">Update Reserves (Minor Units)</h3>
                <p className="text-xs text-slate-400">
                  Lowering Hot + Cold below liabilities automatically pauses payouts and pool spawning.
                </p>
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="text-slate-400 block mb-1">Currency</label>
                    <select
                      value={editReserveCur}
                      onChange={(e) => setEditReserveCur(e.target.value as CurrencyCode)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
                    >
                      {currencies.map((c) => (
                        <option key={c.code} value={c.code}>{c.code}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Hot wallet (minor units)</label>
                    <input
                      type="number"
                      value={hotInput}
                      onChange={(e) => setHotInput(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Cold wallet (minor units)</label>
                    <input
                      type="number"
                      value={coldInput}
                      onChange={(e) => setColdInput(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveReserve}
                    className="w-full px-4 py-2.5 text-sm font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 cursor-pointer"
                  >
                    Save Reserve Snapshot
                  </button>
                </div>
              </div>
            </section>

            <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-800">
                <h3 className="text-sm font-semibold text-white">Per-Currency Coverage Ledger</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-6 py-3">Currency</th>
                      <th className="px-4 py-3 text-right">Hot + Cold</th>
                      <th className="px-4 py-3 text-right">User Liabilities</th>
                      <th className="px-4 py-3 text-right">Pending Payouts</th>
                      <th className="px-4 py-3 text-right">Coverage</th>
                      <th className="px-6 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {solvencyRows.map((r) => (
                      <tr key={r.currency}>
                        <td className="px-6 py-3 font-mono font-semibold text-white">{r.currency}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-400">
                          {formatMinor(r.hotColdMinor, r.currency, false)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                          {formatMinor(r.liabilityMinor, r.currency, false)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-300">
                          {formatMinor(r.pendingPayoutMinor, r.currency, false)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-white">
                          {r.coveragePct}%
                        </td>
                        <td className={`px-6 py-3 text-right font-semibold ${r.deficit ? 'text-red-400' : 'text-emerald-400'}`}>
                          {r.deficit ? 'Deficit' : 'Solvent'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: USER & TELEMETRY MONITOR */}
        {tab === 'telemetry' && (
          <div className="space-y-6">
            {/* ADMIN FAKE USERS & BACKEND CREDIT MANAGER */}
            <section className="bg-slate-900 border border-amber-500/35 rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-amber-200 flex items-center gap-2">
                    <Coins className="w-4 h-4 text-amber-400" />
                    Fake Users & Admin Backend Credit Manager
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Create persisted QA user accounts and credit fake test balances into Firestore wallets for every user using double-entry ADMIN_ADJUSTMENT ledger records.
                  </p>
                </div>
                <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300">
                  Admin Only · Audited
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Role</label>
                  <select
                    value={newRoleInput}
                    onChange={(e) => setNewRoleInput(e.target.value as 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN')}
                    className="w-full min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg px-3 text-xs text-white"
                  >
                    <option value="USER">USER</option>
                    <option value="EDITOR">EDITOR</option>
                    <option value="MODERATOR">MODERATOR</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Display Name</label>
                  <input
                    type="text"
                    value={fakeNameInput}
                    onChange={(e) => setFakeNameInput(e.target.value)}
                    placeholder="e.g. Tariq Editor"
                    className="w-full min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Custom User ID</label>
                  <input
                    type="text"
                    value={newAccountIdInput}
                    onChange={(e) => setNewAccountIdInput(e.target.value)}
                    placeholder="e.g. ED-001"
                    className="w-full min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg px-3 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Email (optional)</label>
                  <input
                    type="email"
                    value={newUserEmailInput}
                    onChange={(e) => setNewUserEmailInput(e.target.value)}
                    placeholder="editor@example.com"
                    className="w-full min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Currency &amp; Credit</label>
                  <div className="flex gap-1.5">
                    <select
                      value={fakeCurrency}
                      onChange={(e) => setFakeCurrency(e.target.value as CurrencyCode)}
                      className="w-20 min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg px-2 text-xs text-white"
                    >
                      {currencies.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={fakeAmountMajor}
                      onChange={(e) => setFakeAmountMajor(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 text-xs font-mono text-white"
                    />
                  </div>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={fakeBusy !== null}
                    onClick={async () => {
                      if (!isAdmin) {
                        onNotify('err', `Connect Firebase Auth (${BOOTSTRAP_ADMIN_EMAIL}) first to create accounts.`);
                        return;
                      }
                      const curCfg = currencies.find((c) => c.code === fakeCurrency) || currencies[0];
                      const amountMinor = Math.max(0, Math.round((Number(fakeAmountMajor) || 0) * Math.pow(10, curCfg.minorUnit)));
                      if (!fakeNameInput.trim()) {
                        onNotify('err', 'Enter a display name first.');
                        return;
                      }
                      setFakeBusy('single');
                      try {
                        await adminCreateManagedUser({
                          displayName: fakeNameInput.trim(),
                          accountId: newAccountIdInput.trim() || undefined,
                          email: newUserEmailInput.trim() || undefined,
                          role: newRoleInput,
                          currency: fakeCurrency,
                          initialCreditMinor: amountMinor,
                        });
                        setFakeNameInput('');
                        setNewAccountIdInput('');
                        setNewUserEmailInput('');
                        await loadAdminData();
                        onNotify('ok', `Created ${newRoleInput} account${amountMinor > 0 ? ` with +${formatMinor(amountMinor, fakeCurrency)}` : ''}.`);
                      } catch (e) {
                        onNotify('err', e instanceof Error ? e.message : 'Failed to create account.');
                      } finally {
                        setFakeBusy(null);
                      }
                    }}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {fakeBusy === 'single' ? 'Creating...' : `Create ${newRoleInput}`}
                  </button>
                </div>
              </div>

              {/* Send Firebase Password Reset Link */}
              <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-2.5 text-xs">
                <span className="text-slate-400 font-medium">Password Reset Link:</span>
                <input
                  type="email"
                  value={resetEmailInput}
                  onChange={(e) => setResetEmailInput(e.target.value)}
                  placeholder="User or Editor email address"
                  className="flex-1 min-w-[200px] max-w-xs min-h-[36px] bg-slate-950 border border-slate-700 rounded-lg px-3 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={async () => {
                    setResetBusy(true);
                    try {
                      await adminSendUserPasswordReset(resetEmailInput);
                      onNotify('ok', `Sent Firebase password reset email to ${resetEmailInput.trim()}.`);
                      setResetEmailInput('');
                    } catch (e) {
                      onNotify('err', e instanceof Error ? e.message : 'Could not send reset email.');
                    } finally {
                      setResetBusy(false);
                    }
                  }}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-slate-100 font-semibold hover:bg-slate-700 cursor-pointer disabled:opacity-50"
                >
                  {resetBusy ? 'Sending...' : 'Send Reset Email'}
                </button>
                <span className="text-[11px] text-slate-500">
                  Note: Direct server-side password overrides require a user-owned Firebase project with IAM (<span className="font-mono">roles/firebaseauth.admin</span>).
                </span>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={fakeBusy !== null}
                  onClick={async () => {
                    const curCfg = currencies.find((c) => c.code === fakeCurrency) || currencies[0];
                    const amountMinor = Math.round((Number(fakeAmountMajor) || 0) * Math.pow(10, curCfg.minorUnit));
                    if (amountMinor <= 0) {
                      onNotify('err', 'Enter a positive credit amount first.');
                      return;
                    }
                    setFakeBusy('seed');
                    try {
                      const res = await adminSeedFakeUsersWithCredit({
                        currency: fakeCurrency,
                        initialCreditMinor: amountMinor,
                      });
                      await loadAdminData();
                      onNotify(
                        'ok',
                        `Created/updated ${res.createdCount} fake users (Ananya, Rohan, Vikram, Priya, Kabir, Nadia) with +${formatMinor(amountMinor, fakeCurrency)} each.`
                      );
                    } catch (e) {
                      onNotify('err', e instanceof Error ? e.message : 'Failed to seed fake users.');
                    } finally {
                      setFakeBusy(null);
                    }
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold hover:bg-amber-300 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <UserPlus className="w-4 h-4" />
                  {fakeBusy === 'seed' ? 'Seeding 6 Users...' : `Create 6 Fake Users (+${fakeAmountMajor || '0'} ${fakeCurrency})`}
                </button>

                <button
                  type="button"
                  disabled={fakeBusy !== null || users.length === 0}
                  onClick={async () => {
                    const curCfg = currencies.find((c) => c.code === fakeCurrency) || currencies[0];
                    const amountMinor = Math.round((Number(fakeAmountMajor) || 0) * Math.pow(10, curCfg.minorUnit));
                    if (amountMinor <= 0) {
                      onNotify('err', 'Enter a positive credit amount first.');
                      return;
                    }
                    setFakeBusy('bulk');
                    try {
                      const res = await adminGrantCreditToAllUsers({
                        users,
                        currency: fakeCurrency,
                        amountMinor,
                        memo: `Admin bulk fake credit grant (${fakeCurrency})`,
                      });
                      await loadAdminData();
                      onNotify(
                        'ok',
                        `Granted +${formatMinor(amountMinor, fakeCurrency)} to ALL ${res.creditedCount} active users in Firestore.`
                      );
                    } catch (e) {
                      onNotify('err', e instanceof Error ? e.message : 'Bulk credit failed.');
                    } finally {
                      setFakeBusy(null);
                    }
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold hover:bg-emerald-400 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Coins className="w-4 h-4" />
                  {fakeBusy === 'bulk' ? 'Crediting All...' : `Give +${fakeAmountMajor || '0'} ${fakeCurrency} to ALL Users`}
                </button>
              </div>
            </section>

            <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <h2 className="text-sm font-semibold text-white">Registered Accounts</h2>
                  <span className="text-xs font-mono text-slate-400">
                    {filteredUsers.length} of {users.length} users · Showing {fakeCurrency} Main Wallet &amp; Rewards
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearchFilter}
                      onChange={(e) => setUserSearchFilter(e.target.value)}
                      placeholder="Filter by username, User ID, UID, or currency..."
                      className="w-full min-h-[36px] pl-8 pr-3 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <select
                    aria-label="Filter by role"
                    value={userRoleFilter}
                    onChange={(e) => setUserRoleFilter(e.target.value as 'ALL' | 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN')}
                    className="min-h-[36px] px-2.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  >
                    <option value="ALL">All Roles</option>
                    <option value="USER">USER</option>
                    <option value="EDITOR">EDITOR</option>
                    <option value="MODERATOR">MODERATOR</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                  <select
                    aria-label="Filter by status"
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'FROZEN' | 'ERASED')}
                    className="min-h-[36px] px-2.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  >
                    <option value="ALL">All Status</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="FROZEN">FROZEN</option>
                    <option value="ERASED">ERASED</option>
                  </select>
                  <select
                    aria-label="Filter by withdrawal"
                    value={userWithdrawalFilter}
                    onChange={(e) => setUserWithdrawalFilter(e.target.value as 'ALL' | 'ON' | 'OFF')}
                    className="min-h-[36px] px-2.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  >
                    <option value="ALL">All Withdrawals</option>
                    <option value="ON">Withdraw ON</option>
                    <option value="OFF">Withdraw OFF</option>
                  </select>
                  {hasActiveUserFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserSearchFilter('');
                        setUserRoleFilter('ALL');
                        setUserStatusFilter('ALL');
                        setUserWithdrawalFilter('ALL');
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-5 py-3">Username</th>
                      <th className="px-3 py-3">Password</th>
                      <th className="px-3 py-3">User ID / UID</th>
                      <th className="px-3 py-3">Currency</th>
                      <th className="px-3 py-3">Main Wallet ({fakeCurrency})</th>
                      <th className="px-3 py-3">Rewards Balance ({fakeCurrency})</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3">Withdrawal</th>
                      <th className="px-5 py-3 text-right">Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-6 py-8 text-center text-slate-400">
                          No accounts match your current filter.
                        </td>
                      </tr>
                    ) : null}
                    {filteredUsers.map((u) => {
                      const userWallet = wallets.find(
                        (w) => w.uid === u.uid && w.currency === fakeCurrency
                      );
                      const curCfg = currencies.find((c) => c.code === fakeCurrency) || currencies[0];
                      const divisor = Math.pow(10, curCfg.minorUnit);
                      const mainMinor = userWallet?.availableCashMinor ?? 0;
                      const rewardsMinor = userWallet?.lockedRefBonusMinor ?? 0;
                      const withdrawalsOn = u.withdrawalsEnabled !== false;
                      const isSelf = auth.currentUser?.uid === u.uid;
                      const editingMain =
                        editingBalance?.uid === u.uid && editingBalance.bucket === 'AVAILABLE_CASH';
                      const editingRewards =
                        editingBalance?.uid === u.uid && editingBalance.bucket === 'LOCKED_REF_BONUS';

                      const saveEditedBalance = async () => {
                        if (!editingBalance) return;
                        const parsed = Number(editingBalance.value);
                        if (!Number.isFinite(parsed) || parsed < 0) {
                          onNotify('err', 'Enter a valid non-negative balance amount.');
                          return;
                        }
                        const targetMinor = Math.round(parsed * divisor);
                        setFakeBusy(`edit_${u.uid}_${editingBalance.bucket}`);
                        try {
                          await adminSetUserWalletBalance({
                            uid: u.uid,
                            currency: fakeCurrency,
                            bucket: editingBalance.bucket,
                            targetMinor,
                          });
                          setEditingBalance(null);
                          await loadAdminData();
                          onNotify(
                            'ok',
                            `Updated ${u.displayName}'s ${
                              editingBalance.bucket === 'LOCKED_REF_BONUS' ? 'Rewards Balance' : 'Main Wallet'
                            } to ${formatMinor(targetMinor, fakeCurrency)}.`
                          );
                        } catch (e) {
                          onNotify('err', e instanceof Error ? e.message : 'Balance edit failed.');
                        } finally {
                          setFakeBusy(null);
                        }
                      };

                      const isEditingUserRow = editingUser?.uid === u.uid;
                      return (
                        <tr key={u.uid}>
                          <td className="px-5 py-3 font-medium text-white whitespace-nowrap">
                            {isEditingUserRow ? (
                              <div className="flex flex-col gap-1.5">
                                <input
                                  type="text"
                                  value={editingUser.displayName}
                                  onChange={(e) => setEditingUser({ ...editingUser, displayName: e.target.value })}
                                  className="w-36 px-2 py-1 bg-slate-950 border border-emerald-500 rounded text-xs text-white"
                                />
                                <select
                                  value={editingUser.role}
                                  onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value as 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN' })}
                                  className="w-28 px-2 py-1 bg-slate-950 border border-slate-600 rounded text-[11px] text-white"
                                >
                                  <option value="USER">USER</option>
                                  <option value="EDITOR">EDITOR</option>
                                  <option value="MODERATOR">MODERATOR</option>
                                  <option value="ADMIN">ADMIN</option>
                                </select>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>{u.displayName}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                                    u.role === 'ADMIN'
                                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                      : u.role === 'EDITOR'
                                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                                        : u.role === 'MODERATOR'
                                          ? 'bg-violet-500/15 text-violet-300 border-violet-500/40'
                                          : 'bg-slate-800 text-slate-400 border-slate-700'
                                  }`}
                                >
                                  {u.role}
                                </span>
                                {u.uid.startsWith('fake_') && (
                                  <span className="text-[10px] font-mono text-amber-400">(FAKE)</span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            {u.status === 'ERASED' ? (
                              <span className="text-slate-500 font-mono">—</span>
                            ) : rowResetPw?.uid === u.uid ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="email"
                                  autoFocus
                                  value={rowResetPw.email}
                                  onChange={(e) => setRowResetPw({ ...rowResetPw, email: e.target.value })}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') setRowResetPw(null);
                                  }}
                                  placeholder="user@email.com"
                                  className="w-36 px-2 py-1 bg-slate-950 border border-amber-500 rounded text-[11px] text-white"
                                />
                                <button
                                  type="button"
                                  title="Send password reset link"
                                  disabled={fakeBusy !== null}
                                  onClick={async () => {
                                    const targetEmail = rowResetPw.email.trim().toLowerCase();
                                    setFakeBusy(`rst_${u.uid}`);
                                    try {
                                      await adminSendUserPasswordReset(targetEmail);
                                      setRowResetPw(null);
                                      onNotify('ok', `Password reset link sent to ${targetEmail}.`);
                                    } catch (e) {
                                      onNotify('err', e instanceof Error ? e.message : 'Failed to send reset link.');
                                    } finally {
                                      setFakeBusy(null);
                                    }
                                  }}
                                  className="p-1 rounded bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Cancel"
                                  onClick={() => setRowResetPw(null)}
                                  className="p-1 rounded bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={fakeBusy !== null}
                                onClick={async () => {
                                  if (!isAdmin) {
                                    onNotify('err', `Connect Firebase Auth (${BOOTSTRAP_ADMIN_EMAIL}) first to reset user passwords.`);
                                    return;
                                  }
                                  setFakeBusy(`rst_${u.uid}`);
                                  try {
                                    const privSnap = await getDoc(doc(db, 'users', u.uid, 'private', 'info'));
                                    const storedEmail = privSnap.exists()
                                      ? String((privSnap.data() as { email?: string }).email || '').trim().toLowerCase()
                                      : '';
                                    if (storedEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(storedEmail)) {
                                      await adminSendUserPasswordReset(storedEmail);
                                      onNotify('ok', `Password reset link sent to ${storedEmail} (${u.displayName}).`);
                                    } else {
                                      setRowResetPw({ uid: u.uid, email: '' });
                                      onNotify('err', `No email saved for ${u.displayName}. Enter an email to send a reset link.`);
                                    }
                                  } catch (e) {
                                    onNotify('err', e instanceof Error ? e.message : 'Failed to reset password.');
                                  } finally {
                                    setFakeBusy(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-500/40 bg-amber-500/10 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 cursor-pointer disabled:opacity-50"
                              >
                                <KeyRound className="w-3 h-3" />
                                {fakeBusy === `rst_${u.uid}` ? 'Sending...' : 'Reset PW'}
                              </button>
                            )}
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-400 whitespace-nowrap">
                            {isEditingUserRow ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={editingUser.accountId}
                                  onChange={(e) => setEditingUser({ ...editingUser, accountId: e.target.value })}
                                  placeholder="Custom ID"
                                  className="w-28 px-2 py-1 bg-slate-950 border border-emerald-500 rounded text-xs text-white font-mono"
                                />
                                <button
                                  type="button"
                                  title="Save user"
                                  disabled={fakeBusy !== null}
                                  onClick={async () => {
                                    setFakeBusy(`upd_${u.uid}`);
                                    try {
                                      await adminUpdateManagedUser({
                                        uid: editingUser.uid,
                                        displayName: editingUser.displayName,
                                        accountId: editingUser.accountId,
                                        role: editingUser.role,
                                      });
                                      setEditingUser(null);
                                      await loadAdminData();
                                      onNotify('ok', `Updated ${editingUser.displayName} (${editingUser.role}).`);
                                    } catch (e) {
                                      onNotify('err', e instanceof Error ? e.message : 'Update failed.');
                                    } finally {
                                      setFakeBusy(null);
                                    }
                                  }}
                                  className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Cancel"
                                  onClick={() => setEditingUser(null)}
                                  className="p-1 rounded bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div>
                                {u.accountId && (
                                  <div className="text-emerald-300 font-semibold">{u.accountId}</div>
                                )}
                                <div className="text-[11px] text-slate-500">{u.uid.slice(0, 16)}</div>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-300">{u.defaultCurrency}</td>

                          {/* Editable Main Wallet */}
                          <td className="px-3 py-3 font-mono tabular-nums whitespace-nowrap">
                            {editingMain ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  autoFocus
                                  value={editingBalance.value}
                                  onChange={(e) =>
                                    setEditingBalance({ ...editingBalance, value: e.target.value })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') void saveEditedBalance();
                                    if (e.key === 'Escape') setEditingBalance(null);
                                  }}
                                  className="w-24 px-2 py-1 bg-slate-950 border border-emerald-500 rounded text-xs text-white font-mono"
                                />
                                <button
                                  type="button"
                                  title="Save balance"
                                  disabled={fakeBusy !== null}
                                  onClick={() => void saveEditedBalance()}
                                  className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Cancel"
                                  onClick={() => setEditingBalance(null)}
                                  className="p-1 rounded bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-emerald-400">
                                  {formatMinor(mainMinor, fakeCurrency)}
                                </span>
                                {u.status !== 'ERASED' && (
                                  <button
                                    type="button"
                                    title="Edit Main Wallet balance"
                                    onClick={() =>
                                      setEditingBalance({
                                        uid: u.uid,
                                        bucket: 'AVAILABLE_CASH',
                                        value: (mainMinor / divisor).toFixed(curCfg.minorUnit),
                                      })
                                    }
                                    className="p-1 rounded text-slate-400 hover:text-emerald-300 hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Editable Rewards Balance */}
                          <td className="px-3 py-3 font-mono tabular-nums whitespace-nowrap">
                            {editingRewards ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  autoFocus
                                  value={editingBalance.value}
                                  onChange={(e) =>
                                    setEditingBalance({ ...editingBalance, value: e.target.value })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') void saveEditedBalance();
                                    if (e.key === 'Escape') setEditingBalance(null);
                                  }}
                                  className="w-24 px-2 py-1 bg-slate-950 border border-amber-500 rounded text-xs text-white font-mono"
                                />
                                <button
                                  type="button"
                                  title="Save rewards balance"
                                  disabled={fakeBusy !== null}
                                  onClick={() => void saveEditedBalance()}
                                  className="p-1 rounded bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Cancel"
                                  onClick={() => setEditingBalance(null)}
                                  className="p-1 rounded bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-amber-300">
                                  {formatMinor(rewardsMinor, fakeCurrency)}
                                </span>
                                {u.status !== 'ERASED' && (
                                  <button
                                    type="button"
                                    title="Edit Rewards balance"
                                    onClick={() =>
                                      setEditingBalance({
                                        uid: u.uid,
                                        bucket: 'LOCKED_REF_BONUS',
                                        value: (rewardsMinor / divisor).toFixed(curCfg.minorUnit),
                                      })
                                    }
                                    className="p-1 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          <td
                            className={`px-3 py-3 font-mono whitespace-nowrap ${
                              u.status === 'FROZEN'
                                ? 'text-red-400'
                                : u.status === 'ERASED'
                                  ? 'text-slate-500'
                                  : 'text-emerald-400'
                            }`}
                          >
                            {u.status}
                          </td>

                          {/* Per-User Withdrawal Control Toggle */}
                          <td className="px-3 py-3 whitespace-nowrap">
                            {u.status !== 'ERASED' ? (
                              <button
                                type="button"
                                disabled={fakeBusy !== null}
                                onClick={async () => {
                                  setFakeBusy(`wdr_${u.uid}`);
                                  try {
                                    await adminSetUserWithdrawalEnabled(u.uid, !withdrawalsOn);
                                    await loadAdminData();
                                    onNotify(
                                      'ok',
                                      `Withdrawals ${!withdrawalsOn ? 'enabled' : 'paused'} for ${u.displayName}.`
                                    );
                                  } catch (e) {
                                    onNotify('err', e instanceof Error ? e.message : 'Update failed.');
                                  } finally {
                                    setFakeBusy(null);
                                  }
                                }}
                                className={`px-2.5 py-1 rounded border text-[11px] font-mono font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                                  withdrawalsOn
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                                    : 'bg-red-500/15 border-red-500/40 text-red-300 hover:bg-red-500/25'
                                }`}
                              >
                                {withdrawalsOn ? 'Withdraw ON' : 'Withdraw OFF'}
                              </button>
                            ) : (
                              <span className="text-slate-500 font-mono">—</span>
                            )}
                          </td>

                          {/* Controls: Edit, +Credit, Freeze, Delete */}
                          <td className="px-5 py-3 text-right space-x-2.5 whitespace-nowrap">
                            {u.status !== 'ERASED' && (
                              <button
                                type="button"
                                disabled={fakeBusy !== null}
                                onClick={() =>
                                  setEditingUser({
                                    uid: u.uid,
                                    displayName: u.displayName,
                                    accountId: u.accountId || '',
                                    role: u.role,
                                  })
                                }
                                className="text-xs font-semibold text-sky-300 hover:text-sky-200 underline cursor-pointer disabled:opacity-50"
                              >
                                Edit
                              </button>
                            )}
                            {u.status !== 'ERASED' && (
                              <button
                                type="button"
                                disabled={fakeBusy !== null}
                                onClick={async () => {
                                  const amountMinor = Math.round((Number(fakeAmountMajor) || 0) * divisor);
                                  if (amountMinor <= 0) {
                                    onNotify('err', 'Enter a positive credit amount.');
                                    return;
                                  }
                                  setFakeBusy(`row_${u.uid}`);
                                  try {
                                    await adminGrantCreditToSingleUser({
                                      uid: u.uid,
                                      currency: fakeCurrency,
                                      amountMinor,
                                      memo: `Admin quick credit grant (${fakeCurrency})`,
                                    });
                                    await loadAdminData();
                                    onNotify('ok', `Credited +${formatMinor(amountMinor, fakeCurrency)} to ${u.displayName}.`);
                                  } catch (e) {
                                    onNotify('err', e instanceof Error ? e.message : 'Credit failed.');
                                  } finally {
                                    setFakeBusy(null);
                                  }
                                }}
                                className="text-xs font-semibold text-amber-300 hover:text-amber-200 underline cursor-pointer disabled:opacity-50"
                              >
                                +Credit
                              </button>
                            )}
                            {u.status !== 'ERASED' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await adminSetUserFreeze(u.uid, u.status !== 'FROZEN');
                                  await loadAdminData();
                                  onNotify('ok', `${u.displayName} ${u.status === 'FROZEN' ? 'unfrozen' : 'frozen'}.`);
                                }}
                                className="text-xs underline text-slate-300 hover:text-white cursor-pointer"
                              >
                                {u.status === 'FROZEN' ? 'Unfreeze' : 'Freeze'}
                              </button>
                            )}
                            {confirmDeleteUid === u.uid ? (
                              <span className="inline-flex items-center gap-1.5 ml-1">
                                <button
                                  type="button"
                                  disabled={fakeBusy !== null}
                                  onClick={async () => {
                                    setFakeBusy(`del_${u.uid}`);
                                    try {
                                      await adminDeleteUser(u.uid);
                                      setConfirmDeleteUid(null);
                                      await loadAdminData();
                                      onNotify('ok', `Deleted account ${u.displayName}.`);
                                    } catch (e) {
                                      onNotify('err', e instanceof Error ? e.message : 'Delete failed.');
                                    } finally {
                                      setFakeBusy(null);
                                    }
                                  }}
                                  className="px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-semibold hover:bg-red-500 cursor-pointer disabled:opacity-50"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUid(null)}
                                  className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={isSelf || fakeBusy !== null}
                                title={isSelf ? 'Cannot delete current admin account' : 'Delete user'}
                                onClick={() => setConfirmDeleteUid(u.uid)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-red-400 hover:text-red-300 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Session Telemetry (IP · Country · ASN · VPN · Geo · Device)</h2>
                <span className="text-xs font-mono text-slate-400">{sessions.length} sessions</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-6 py-3">Device ID</th>
                      <th className="px-4 py-3">IP Address</th>
                      <th className="px-4 py-3">Country</th>
                      <th className="px-4 py-3">ASN</th>
                      <th className="px-4 py-3">Geo</th>
                      <th className="px-4 py-3">VPN/Proxy</th>
                      <th className="px-4 py-3 text-right">Status</th>
                      <th className="px-6 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {sessions.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-6 py-6 text-center text-slate-500">
                          No session telemetry records found.
                        </td>
                      </tr>
                    ) : (
                      sessions.map((s) => (
                        <tr key={s.sessionId}>
                          <td className="px-6 py-3 font-mono text-white whitespace-nowrap">{s.deviceId}</td>
                          <td className="px-4 py-3 font-mono text-slate-300 whitespace-nowrap">{s.ipAddress}</td>
                          <td className="px-4 py-3 text-slate-200 whitespace-nowrap">
                            {countryCodeToName(s.geoCountry)}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">{s.asn}</td>
                          <td className="px-4 py-3 font-mono text-slate-300 whitespace-nowrap">{s.geoCountry}</td>
                          <td className={`px-4 py-3 font-mono whitespace-nowrap ${s.isVpnProxy ? 'text-amber-400' : 'text-emerald-400'}`}>
                            {s.isVpnProxy ? 'Flagged' : 'Clean'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-400 whitespace-nowrap">{s.status}</td>
                          <td className="px-6 py-3 text-right whitespace-nowrap">
                            {confirmDeleteSessionId === s.sessionId ? (
                              <span className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={fakeBusy !== null}
                                  onClick={async () => {
                                    setFakeBusy(`del_ses_${s.sessionId}`);
                                    try {
                                      await adminDeleteSession(s.sessionId);
                                      setConfirmDeleteSessionId(null);
                                      await loadAdminData();
                                      onNotify('ok', `Deleted session ${s.deviceId}.`);
                                    } catch (e) {
                                      onNotify('err', e instanceof Error ? e.message : 'Session delete failed.');
                                    } finally {
                                      setFakeBusy(null);
                                    }
                                  }}
                                  className="px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-semibold hover:bg-red-500 cursor-pointer disabled:opacity-50"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSessionId(null)}
                                  className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={fakeBusy !== null}
                                title="Delete telemetry session"
                                onClick={() => setConfirmDeleteSessionId(s.sessionId)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-red-400 hover:text-red-300 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: FINANCIAL CONTROLS & MAKER-CHECKER */}
        {tab === 'operations' && (
          <div className="space-y-6">
            {/* Global Kill Switches */}
            <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {([
                ['depositsEnabled', 'Global Deposits'],
                ['withdrawalsEnabled', 'Global Withdrawals'],
                ['poolSpawningEnabled', 'Pool Auto-Spawning'],
                ['maintenanceMode', 'Maintenance Mode'],
              ] as const).map(([key, label]) => {
                const active = flags[key];
                const isDanger = key === 'maintenanceMode' ? active : !active;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleToggleGlobalFlag(key)}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                      isDanger
                        ? 'bg-red-950/50 border-red-800 text-red-100'
                        : 'bg-slate-900 border-slate-800 text-white hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs text-slate-400">{label}</div>
                    <div className={`text-base font-semibold mt-1 ${isDanger ? 'text-red-300' : 'text-emerald-400'}`}>
                      {active ? 'Enabled' : 'Paused'}
                    </div>
                  </button>
                );
              })}
            </section>

            {/* Per-Currency Switches */}
            <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-800">
                <h3 className="text-sm font-semibold text-white">Per-Currency Kill Switches</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-6 py-3">Currency</th>
                      <th className="px-4 py-3">Deposits</th>
                      <th className="px-4 py-3">Withdrawals</th>
                      <th className="px-6 py-3 text-right">Fees</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {currencies.map((c) => (
                      <tr key={c.code}>
                        <td className="px-6 py-3 font-mono font-semibold text-white">{c.code}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => handleToggleCurrencyFlag(c, 'depositsEnabled')}
                            className={`underline cursor-pointer ${c.depositsEnabled ? 'text-emerald-400' : 'text-red-400'}`}
                          >
                            {c.depositsEnabled ? 'Active' : 'Paused'}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => handleToggleCurrencyFlag(c, 'withdrawalsEnabled')}
                            className={`underline cursor-pointer ${c.withdrawalsEnabled ? 'text-emerald-400' : 'text-red-400'}`}
                          >
                            {c.withdrawalsEnabled ? 'Active' : 'Paused'}
                          </button>
                        </td>
                        <td className="px-6 py-3 text-right font-mono text-slate-400">
                          {(c.platformFeeBps / 100).toFixed(2)}% + {formatMinor(c.networkFeeMinor, c.code, false)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Withdrawals Queue */}
            <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-800">
                <h3 className="text-sm font-semibold text-white">Withdrawal Approval Queue</h3>
              </div>
              {withdrawals.length === 0 ? (
                <div className="p-6 text-xs text-slate-400">No withdrawal requests recorded.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="px-6 py-3">ID</th>
                        <th className="px-4 py-3">Method &amp; Destination</th>
                        <th className="px-4 py-3 text-right">Local Payout</th>
                        <th className="px-4 py-3 text-right">USDT Equiv.</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-6 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {withdrawals.map((w) => (
                        <tr key={w.withdrawalId}>
                          <td className="px-6 py-3 font-mono text-white">{w.withdrawalId}</td>
                          <td className="px-4 py-3 text-slate-300 max-w-[260px]">
                            <div className="font-semibold text-slate-100 flex flex-wrap items-center gap-1.5">
                              <span>{w.payoutProvider || w.payoutMethod}</span>
                              {w.paymentCategory && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                                  {w.paymentCategory}
                                </span>
                              )}
                            </div>
                            {(w.cryptoToken || w.cryptoNetwork) && (
                              <div className="text-[10px] font-mono text-amber-300 mt-0.5">
                                {w.cryptoToken || 'CRYPTO'} · {w.cryptoNetwork || ''}
                              </div>
                            )}
                            <div className="font-mono text-[11px] text-slate-400 truncate">
                              {w.destination}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                            <div>{formatMinor(w.netPayoutMinor, w.currency)}</div>
                            {typeof w.localAmount === 'number' &&
                              w.paymentCurrency &&
                              w.paymentCurrency !== w.currency && (
                                <div className="text-[10px] text-sky-300">
                                  ≈ {w.localAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })} {w.paymentCurrency}
                                </div>
                              )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-300 whitespace-nowrap">
                            {typeof w.usdtEquivalentMinor === 'number'
                              ? formatMinor(w.usdtEquivalentMinor, 'USDT')
                              : '—'}
                            {typeof w.marketRateUsed === 'number' && w.currency !== 'USDT' && (
                              <div className="text-[10px] text-slate-400">
                                1₮ = {w.marketRateUsed} {w.currency}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-300">{w.status}</td>
                          <td className="px-6 py-3 text-right space-x-2 whitespace-nowrap">
                            {!['SETTLED', 'REJECTED_REFUNDED'].includes(w.status) && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminProcessWithdrawal(w, 'APPROVE');
                                    await loadAdminData();
                                  }}
                                  className="text-emerald-400 underline cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminProcessWithdrawal(w, 'SETTLE');
                                    await loadAdminData();
                                  }}
                                  className="text-sky-400 underline cursor-pointer"
                                >
                                  Settle
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminProcessWithdrawal(w, 'HOLD');
                                    await loadAdminData();
                                  }}
                                  className="text-amber-400 underline cursor-pointer"
                                >
                                  Hold
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminProcessWithdrawal(w, 'REJECT_REFUND');
                                    await loadAdminData();
                                  }}
                                  className="text-red-400 underline cursor-pointer"
                                >
                                  Reject & Refund
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* P2P Disputes & Maker-Checker */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-white">P2P Escrow Disputes</h3>
                {disputes.length === 0 ? (
                  <p className="text-xs text-slate-400">No open disputes.</p>
                ) : (
                  <div className="divide-y divide-slate-800 text-xs">
                    {disputes.map((d) => (
                      <div key={d.disputeId} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-mono text-white">{d.disputeId} · {formatMinor(d.amountMinor, d.currency)}</div>
                          <div className="text-slate-400 truncate">{d.reason}</div>
                          <div className="text-slate-500 mt-0.5">Status: {d.status}</div>
                        </div>
                        {d.status === 'OPEN' && (
                          <div className="flex flex-col gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                await adminResolveDispute(d, 'REFUNDED_TO_USER', 'Escrow refunded atomically.');
                                await loadAdminData();
                              }}
                              className="text-emerald-400 underline cursor-pointer"
                            >
                              Refund User
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await adminResolveDispute(d, 'SETTLED_TO_MERCHANT', 'Merchant proof verified.');
                                await loadAdminData();
                              }}
                              className="text-amber-400 underline cursor-pointer"
                            >
                              Settle Merchant
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-white">Maker-Checker Ledger Adjustments</h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <input
                    value={mcUid}
                    onChange={(e) => setMcUid(e.target.value)}
                    placeholder="Target UID"
                    className="col-span-2 px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                  />
                  <select
                    value={mcCurrency}
                    onChange={(e) => setMcCurrency(e.target.value as CurrencyCode)}
                    className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
                  >
                    {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                  </select>
                  <select
                    value={mcBucket}
                    onChange={(e) => setMcBucket(e.target.value as 'AVAILABLE_CASH' | 'LOCKED_REF_BONUS')}
                    className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
                  >
                    <option value="AVAILABLE_CASH">AVAILABLE_CASH</option>
                    <option value="LOCKED_REF_BONUS">LOCKED_REF_BONUS</option>
                  </select>
                  <input
                    type="number"
                    value={mcDelta}
                    onChange={(e) => setMcDelta(e.target.value)}
                    placeholder="Delta (minor)"
                    className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                  />
                  <input
                    value={mcReason}
                    onChange={(e) => setMcReason(e.target.value)}
                    placeholder="Reason"
                    className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const delta = Math.round(Number(mcDelta) || 0);
                    if (!mcUid || delta === 0) return;
                    await adminCreateMakerCheckerRequest({
                      uid: mcUid.trim(),
                      currency: mcCurrency,
                      bucket: mcBucket,
                      deltaMinor: delta,
                      reason: mcReason,
                    });
                    await loadAdminData();
                    onNotify('ok', 'Maker adjustment proposal queued for Checker approval.');
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 cursor-pointer"
                >
                  Submit Maker Proposal
                </button>
                <div className="divide-y divide-slate-800 text-xs pt-2">
                  {mcRequests.map((mc) => (
                    <div key={mc.reqId} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-white">
                          {mc.deltaMinor > 0 ? `+${mc.deltaMinor}` : mc.deltaMinor} {mc.currency} · {mc.bucket}
                        </div>
                        <div className="text-slate-400">{mc.status} · {mc.reason}</div>
                      </div>
                      {mc.status === 'PENDING' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await adminApproveMakerChecker(mc, true);
                              await loadAdminData();
                              onNotify('ok', `Checker approved ${mc.reqId}.`);
                            }}
                            className="text-emerald-400 underline cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminApproveMakerChecker(mc, false);
                              await loadAdminData();
                            }}
                            className="text-red-400 underline cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: CONFIG, PRIVACY & AUDIT LOGS */}
        {tab === 'config' && (
          <div className="space-y-6">
            {/* Firebase Connection Summary & Admin Password */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-white">Firebase Connection &amp; Admin Access</h3>
                  <span
                    className={`text-[11px] font-mono px-2 py-0.5 rounded-md border ${
                      isAdmin
                        ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                        : 'bg-amber-950 text-amber-300 border-amber-700'
                    }`}
                  >
                    {isAdmin ? 'Connected' : 'Link Required'}
                  </span>
                </div>
                <dl className="grid grid-cols-1 gap-2 text-xs">
                  <div className="flex justify-between gap-4 border-b border-slate-800 pb-2">
                    <dt className="text-slate-400">Project ID</dt>
                    <dd className="font-mono text-slate-100 truncate">{firebaseConfig.projectId}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-800 pb-2">
                    <dt className="text-slate-400">Firestore Database</dt>
                    <dd className="font-mono text-slate-100 truncate">{firebaseConfig.firestoreDatabaseId}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-800 pb-2">
                    <dt className="text-slate-400">Auth Domain</dt>
                    <dd className="font-mono text-slate-100 truncate">{firebaseConfig.authDomain}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-800 pb-2">
                    <dt className="text-slate-400">Bootstrap Admin Email</dt>
                    <dd className="font-mono text-emerald-300 truncate">{BOOTSTRAP_ADMIN_EMAIL}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-400">Active Firebase User</dt>
                    <dd className="font-mono text-slate-200 truncate">
                      {auth.currentUser?.email || 'Not signed in'}
                    </dd>
                  </div>
                </dl>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  For security, Firebase credentials cannot be edited directly from the browser UI. To switch projects, reconfigure Firebase in AI Studio&apos;s project setup or replace <span className="font-mono text-slate-300">firebase-applet-config.json</span>.
                </p>
                <div className="flex flex-wrap gap-2">
                  {onGoogleSignIn && (
                    <button
                      type="button"
                      onClick={() => void onGoogleSignIn()}
                      className="px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 cursor-pointer"
                    >
                      {auth.currentUser ? 'Switch Google Account' : 'Connect Google Account'}
                    </button>
                  )}
                  {onOpenAuthModal && (
                    <button
                      type="button"
                      onClick={() => onOpenAuthModal('password')}
                      className="px-3.5 py-2 text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 cursor-pointer"
                    >
                      Firebase Email Sign-In
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-white">Server Admin Password</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Change the server admin password used on the <span className="font-semibold text-slate-200">Sign In → Admin</span> tab. For permanent storage across server restarts, set <span className="font-mono text-slate-200">ADMIN_PASSWORD</span> in Settings → Secrets.
                </p>
                {adminEmailSessionActive && adminSessionToken ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleChangeAdminPassword();
                    }}
                    className="space-y-3"
                  >
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={curAdminPw}
                      onChange={(e) => setCurAdminPw(e.target.value)}
                      placeholder="Current admin password"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-emerald-500"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={newAdminPw}
                      onChange={(e) => setNewAdminPw(e.target.value)}
                      placeholder="New admin password (8+ chars)"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={pwChangeBusy}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                    >
                      {pwChangeBusy ? 'Updating Password...' : 'Update Admin Password'}
                    </button>
                  </form>
                ) : (
                  <div className="text-xs text-slate-400 bg-slate-950/60 border border-slate-800 rounded-lg p-3.5 space-y-2">
                    <p>
                      To change the server admin password, sign in with your administrator email and password on the dedicated <span className="font-mono text-amber-300">#/admin</span> login portal.
                    </p>
                  </div>
                )}
              </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-white">Global Parameters & Geo-Fencing</h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-slate-400 block mb-1">Default Rake (bps, 500 = 5%)</label>
                    <input
                      type="number"
                      value={rakeBpsInput}
                      onChange={(e) => setRakeBpsInput(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Draw Timer (seconds)</label>
                    <input
                      type="number"
                      value={timerSecInput}
                      onChange={(e) => setTimerSecInput(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Referral Min Pools</label>
                    <input
                      type="number"
                      value={refPoolsInput}
                      onChange={(e) => setRefPoolsInput(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Restricted Countries (ISO-2)</label>
                    <input
                      value={restrictedText}
                      onChange={(e) => setRestrictedText(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono uppercase"
                    />
                  </div>
                  <div className="col-span-2 pt-2 border-t border-slate-800">
                    <label className="text-amber-300 font-semibold block mb-1">
                      Binance USDT Receiving Address (Auto-used on all customer deposits)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        value={binanceAddrInput}
                        onChange={(e) => setBinanceAddrInput(e.target.value)}
                        placeholder="T... or 0x... Binance USDT address"
                        className="sm:col-span-2 w-full px-3 py-2 bg-slate-950 border border-amber-500/40 rounded-lg text-white font-mono"
                      />
                      <select
                        value={binanceNetInput}
                        onChange={(e) =>
                          setBinanceNetInput(e.target.value as 'TRC20' | 'BEP20' | 'ERC20')
                        }
                        className="w-full px-3 py-2 bg-slate-950 border border-amber-500/40 rounded-lg text-white font-mono"
                      >
                        <option value="TRC20">TRC20 (Tron)</option>
                        <option value="BEP20">BEP20 (BNB)</option>
                        <option value="ERC20">ERC20 (ETH)</option>
                      </select>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSaveGlobalConfig}
                  className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 cursor-pointer"
                >
                  Save Rules &amp; Wallet
                </button>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-white">Privacy & PII Erasure Queue</h3>
                <p className="text-xs text-slate-400">
                  Anonymizes email, phone, address, and display name while retaining immutable financial ledger records.
                </p>
                {privacyReqs.length === 0 ? (
                  <div className="text-xs text-slate-500">No privacy requests pending.</div>
                ) : (
                  <div className="divide-y divide-slate-800 text-xs">
                    {privacyReqs.map((p) => (
                      <div key={p.reqId} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-white">{p.requestType} · {p.uid.slice(0, 12)}</div>
                          <div className="text-slate-400">{p.status} · {p.note}</div>
                        </div>
                        {p.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminExecutePrivacyErasure(p);
                              await loadAdminData();
                              onNotify('ok', `Executed ${p.requestType} while preserving financial ledger.`);
                            }}
                            className="text-red-400 underline cursor-pointer shrink-0"
                          >
                            Execute
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Global 184-Currency Payment Methods Configuration */}
            <PaymentMethodsConfigPanel
              isAdmin={isAdmin}
              configs={paymentConfigs}
              onChanged={loadAdminData}
              onNotify={onNotify}
            />

            {/* Slab Overview */}
            <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Configured Currency Slabs</h3>
                <span className="text-xs font-mono text-slate-400">{slabs.length} slabs active</span>
              </div>
              <p className="text-xs text-slate-400">
                10 slabs (10–100) are isolated per currency to avoid FX distortion.
              </p>
            </section>

            {/* Audit Logs */}
            <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-800">
                <h3 className="text-sm font-semibold text-white">Immutable Admin Audit Trail</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-6 py-3">Action</th>
                      <th className="px-4 py-3">Actor</th>
                      <th className="px-4 py-3">Summary</th>
                      <th className="px-6 py-3 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {auditLogs.map((l) => (
                      <tr key={l.logId}>
                        <td className="px-6 py-3 font-mono text-emerald-400 whitespace-nowrap">{l.action}</td>
                        <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{l.actorEmail}</td>
                        <td className="px-4 py-3 text-slate-300">{l.summary}</td>
                        <td className="px-6 py-3 text-right font-mono text-slate-500 whitespace-nowrap">
                          {new Date(l.createdAt).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 5: MUST-PASS QA SUITE */}
        {tab === 'qa' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">Must-Pass QA & Solvency Verification Suite</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Executes the 7 required platform integrity assertions (concurrency, idempotency, clock skew, auto-rejoin, bonus isolation, dispute rollback, solvency auto-pause).
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunQA}
                disabled={qaRunning}
                className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{qaRunning ? 'Running...' : 'Run All 7 Tests'}</span>
              </button>
            </div>

            {!qaResults ? (
              <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-800 rounded-lg">
                Click "Run All 7 Tests" to verify core invariants live against the server clock and ledger engine math.
              </div>
            ) : (
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg overflow-hidden">
                {qaResults.map((t) => (
                  <div key={t.id} className="p-4 flex items-start justify-between gap-4 bg-slate-950/40">
                    <div className="flex items-start gap-3">
                      {t.status === 'PASS' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="text-sm font-medium text-white">{t.name}</div>
                        <div className="text-xs text-slate-400 mt-0.5">{t.requirement}</div>
                        <div className="text-xs font-mono text-emerald-300 mt-1">{t.detail}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`text-xs font-mono font-semibold ${t.status === 'PASS' ? 'text-emerald-400' : 'text-red-400'}`}>
                        {t.status}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">{t.durationMs} ms</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {/* TAB: DEPOSITS, BINANCE API & SMS WEBHOOK */}
        {tab === 'deposits' && (
          <DepositAutomationAdminPanel
            isAdmin={isAdmin}
            adminSessionToken={adminSessionToken}
            depositRequests={depositRequests}
            walletTransactions={walletTransactions}
            onRefreshFirestore={loadAdminData}
            onNotify={onNotify}
          />
        )}

        {/* TAB: LIVE SUPPORT CHAT INBOX */}
        {tab === 'support' && (
          <AdminSupportChatPanel
            isAdmin={isAdmin}
            onJumpToUser={(targetUid) => {
              setUserSearchFilter(targetUid);
              setUserRoleFilter('ALL');
              setUserStatusFilter('ALL');
              setUserWithdrawalFilter('ALL');
              setTab('telemetry');
            }}
            onNotify={onNotify}
          />
        )}
      </main>
    </div>
  );
}
