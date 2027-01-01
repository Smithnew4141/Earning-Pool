import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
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
import { Bell, Check, CheckCircle2, ClipboardList, Coins, Gamepad2, KeyRound, Landmark, Megaphone, Music, Palette, Pencil, Play, RefreshCw, Search, ShieldAlert, ShieldCheck, Sliders, Sparkles, Trash2, UserPlus, X, XCircle } from 'lucide-react';
import {
  AdminCustomizerDrawer,
  AdminLayoutProvider,
  AdminOuterResizeHandles,
  CustomAdminElement,
  useAdminLayout,
} from './AdminLayoutCustomizer';
import { AdminActivityLogPanel } from './AdminActivityLogPanel';
import { AdminAnimationsPanel } from './AdminAnimationsPanel';
import { AdminCacheCleanerCard } from './AdminCacheCleanerCard';
import { AdminFreeModePanel } from './AdminFreeModePanel';
import { AdminGlobalSearch, type AdminSearchTarget, type UserContactInfo } from './AdminGlobalSearch';
import { AdminLoginPage } from './AdminLoginPage';
import { AdminMerchantPanel } from './AdminMerchantPanel';
import { AdminMusicPanel } from './AdminMusicPanel';
import { AdminNotificationsPanel } from './AdminNotificationsPanel';
import { AdminP2PPanel } from './AdminP2PPanel';
import { AdminPoliciesPanel } from './AdminPoliciesPanel';
import { AdminPopupsPanel } from './AdminPopupsPanel';
import { AdminReferralsPanel } from './AdminReferralsPanel';
import { AdminSystemCreditPanel } from './AdminSystemCreditPanel';
import { AdminThemesPanel } from './AdminThemesPanel';
import { NotificationBell } from './NotificationBell';
import { ConfigurationBarsPanel } from './ConfigurationBarsPanel';
import { DepositAutomationAdminPanel } from './DepositAutomationAdminPanel';
import { WithdrawalMaintenancePanel } from './WithdrawalMaintenancePanel';
import { AdminSupportChatPanel } from './SupportChatView';
import { BOOTSTRAP_ADMIN_EMAIL, countryCodeToName, formatMinor } from '../lib/config';
import {
  deleteServerTelemetrySession,
  fetchServerTelemetrySessions,
} from '../lib/deviceTelemetry';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  deleteBackendRegisteredAccount,
  fetchAdminActivityLogs,
  fetchBackendRegisteredAccounts,
  fetchMerchantsDashboard,
  registerPlatformAccount,
} from '../lib/platformApi';
import { buildAdminHash, navigateHash, parseAppRoute } from '../lib/router';
import {
  adminCreateManagedUser,
  adminDeleteSession,
  adminDeleteUser,
  adminGrantCreditToAllUsers,
  adminGrantCreditToSingleUser,
  adminSeedFakeUsersWithCredit,
  adminSendUserPasswordReset,
  adminSetSystemUserStatus,
  adminSetUserFreeze,
  adminSetUserPermissions,
  adminSetUserWalletBalance,
  adminSetUserWithdrawalEnabled,
  adminSyncBackendAccountsToFirestore,
  adminSyncMissingReferralBonuses,
  adminUpdateManagedUser,
  initializePlatformConfigAsAdmin,
  logAdminAudit,
} from '../lib/ledgerEngine';
import { runMustPassQASuite } from '../lib/qaTests';
import {
  ALL_ADMIN_PERMISSIONS,
  type AdminAuditLog,
  type AdminPermissionKey,
  type CurrencyCode,
  type CurrencyConfig,
  type DepositRequestRecord,
  type MakerCheckerRequest,
  type MerchantRecord,
  type P2PDispute,
  type PaymentMethodConfig,
  type PrivacyRequest,
  type QATestResult,
  type SlabConfig,
  type SystemAccountStatus,
  type SystemFlags,
  type TreasuryReserve,
  type UserProfile,
  type UserSessionTelemetry,
  type Wallet,
  type WalletTransactionAudit,
  type WithdrawalRecord,
} from '../types/platform';

export type AdminTab =
  | 'treasury'
  | 'deposit_withdraw'
  | 'telemetry'
  | 'referrals'
  | 'merchants'
  | 'p2p'
  | 'support'
  | 'customize'
  | 'popups'
  | 'free_mode'
  | 'system_credit'
  | 'config'
  | 'notifications'
  | 'activity_log'
  | 'qa';

interface AdminPanelProps {
  isAdmin: boolean;
  userRole?: UserProfile['role'];
  userPermissions?: AdminPermissionKey[];
  initialTab?: AdminTab;
  onTabChange?: (next: AdminTab) => void;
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

export function AdminPanel({
  isAdmin,
  userRole,
  userPermissions = [],
  initialTab,
  onTabChange,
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
  const hasPerm = (perm: AdminPermissionKey): boolean =>
    isAdmin || userPermissions.includes(perm);

  const visibleTabs = useMemo(() => {
    const all: Array<{ id: AdminTab; label: string; group: 'dashboard' | 'finance' | 'users' | 'communication' | 'system'; allowed: boolean }> = [
      // 1. Dashboard & Overview
      { id: 'treasury', label: 'Treasury', group: 'dashboard', allowed: isAdmin || adminEmailSessionActive || userPermissions.includes('manage_treasury') },

      // 2. Finance & Transactions
      {
        id: 'deposit_withdraw',
        label: 'Deposit & Withdraw',
        group: 'finance',
        allowed:
          isAdmin ||
          adminEmailSessionActive ||
          userPermissions.includes('manage_deposits') ||
          userPermissions.includes('manage_withdrawals'),
      },
      // Payment Merchant Dashboard is EXCLUSIVELY Admin-only
      { id: 'merchants', label: 'Payment Merchants', group: 'finance', allowed: isAdmin || adminEmailSessionActive },
      { id: 'system_credit', label: 'System Credit', group: 'finance', allowed: isAdmin || adminEmailSessionActive || userPermissions.includes('manage_config') },
      {
        id: 'p2p',
        label: 'P2P Marketplace',
        group: 'finance',
        allowed:
          isAdmin ||
          adminEmailSessionActive ||
          userRole === 'MODERATOR' ||
          userPermissions.includes('manage_users'),
      },

      // 3. User Management
      { id: 'telemetry', label: 'Users & Credits', group: 'users', allowed: isAdmin || adminEmailSessionActive || userPermissions.includes('manage_users') },
      { id: 'referrals', label: 'Referrals & MLM', group: 'users', allowed: isAdmin || adminEmailSessionActive || userPermissions.includes('manage_referrals') },

      // 4. Communication & Engagement
      { id: 'support', label: 'Live Chat', group: 'communication', allowed: isAdmin || adminEmailSessionActive || userPermissions.includes('manage_support') },
      {
        id: 'notifications',
        label: 'Notifications',
        group: 'communication',
        allowed:
          isAdmin ||
          adminEmailSessionActive ||
          userRole === 'MODERATOR' ||
          userRole === 'EDITOR' ||
          userPermissions.length > 0,
      },
      { id: 'popups', label: 'Ads & Alerts', group: 'communication', allowed: isAdmin || adminEmailSessionActive || userPermissions.includes('manage_config') },

      // 5. System & Settings
      {
        id: 'customize',
        label: 'Customize',
        group: 'system',
        allowed:
          isAdmin ||
          adminEmailSessionActive ||
          userPermissions.includes('manage_music') ||
          userPermissions.includes('manage_themes'),
      },
      { id: 'free_mode', label: 'Free Mode', group: 'system', allowed: isAdmin || adminEmailSessionActive || userPermissions.includes('manage_config') },
      { id: 'config', label: 'Configuration', group: 'system', allowed: isAdmin || adminEmailSessionActive || userPermissions.includes('manage_config') },
      // Activity Log is EXCLUSIVELY Admin-only
      { id: 'activity_log', label: 'Activity Log', group: 'system', allowed: isAdmin || adminEmailSessionActive },
      { id: 'qa', label: 'QA Suite', group: 'system', allowed: isAdmin || adminEmailSessionActive || userPermissions.includes('manage_qa') },
    ];
    return all.filter((t) => t.allowed).map(({ id, label, group }) => ({ id, label, group }));
  }, [isAdmin, adminEmailSessionActive, userRole, userPermissions]);

  const [dwSection, setDwSection] = useState<'deposits' | 'withdrawals'>(() =>
    userPermissions.includes('manage_deposits') || isAdmin || adminEmailSessionActive ? 'deposits' : 'withdrawals'
  );

  const [tab, setTabState] = useState<AdminTab>(() => {
    const route = parseAppRoute();
    if (route.mode === 'admin' && route.adminTab) return route.adminTab;
    if (initialTab) return initialTab;
    if (isAdmin || adminEmailSessionActive) return 'treasury';
    if (userPermissions.includes('manage_deposits') || userPermissions.includes('manage_withdrawals')) return 'deposit_withdraw';
    if (userPermissions.includes('manage_users')) return 'telemetry';
    if (userPermissions.includes('manage_referrals')) return 'referrals';
    if (userPermissions.includes('manage_themes') || userPermissions.includes('manage_music')) return 'customize';
    if (userPermissions.includes('manage_config')) return 'config';
    if (userPermissions.includes('manage_support')) return 'support';
    if (userPermissions.includes('manage_qa')) return 'qa';
    return 'treasury';
  });

  const visibleTabIdsKey = visibleTabs.map((t) => t.id).join(',');
  const tabRef = useRef<AdminTab>(tab);
  tabRef.current = tab;
  const prevInitialTabRef = useRef<AdminTab | undefined>(initialTab);

  const setTab = (next: AdminTab) => {
    tabRef.current = next;
    setTabState(next);
    onTabChange?.(next);
    navigateHash(buildAdminHash(next));
  };

  // Only follow initialTab when the parent genuinely navigates to a different tab
  useEffect(() => {
    if (initialTab && initialTab !== prevInitialTabRef.current) {
      prevInitialTabRef.current = initialTab;
      if (visibleTabs.some((t) => t.id === initialTab) && tabRef.current !== initialTab) {
        tabRef.current = initialTab;
        setTabState(initialTab);
      }
    }
  }, [initialTab, visibleTabIdsKey]);

  // Fallback only if current tab is no longer permitted; normalize bare #/admin once
  useEffect(() => {
    if (visibleTabs.length === 0) return;
    const isCurrentAllowed = visibleTabs.some((t) => t.id === tabRef.current);
    if (!isCurrentAllowed) {
      const fallback = visibleTabs[0].id;
      tabRef.current = fallback;
      setTabState(fallback);
      onTabChange?.(fallback);
      navigateHash(buildAdminHash(fallback), true);
      return;
    }
    if (isAdmin || userPermissions.length > 0 || adminEmailSessionActive) {
      const currentRoute = parseAppRoute();
      if (currentRoute.mode === 'admin' && !currentRoute.adminTab) {
        navigateHash(buildAdminHash(tabRef.current), true);
      }
    }
  }, [visibleTabIdsKey, isAdmin, userPermissions.length, adminEmailSessionActive]);

  useEffect(() => {
    const onHashChange = () => {
      const route = parseAppRoute();
      if (
        route.mode === 'admin' &&
        route.adminTab &&
        route.adminTab !== tabRef.current &&
        visibleTabs.some((t) => t.id === route.adminTab)
      ) {
        tabRef.current = route.adminTab;
        prevInitialTabRef.current = route.adminTab;
        setTabState(route.adminTab);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [visibleTabIdsKey]);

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

  const [simDepositTargetUid, setSimDepositTargetUid] = useState<string>('');

  // Reserve editor
  const [editReserveCur, setEditReserveCur] = useState<CurrencyCode>('USD');
  const [hotInput, setHotInput] = useState('');
  const [coldInput, setColdInput] = useState('');

  // QA Suite results
  const [qaResults, setQaResults] = useState<QATestResult[] | null>(null);
  const [qaRunning, setQaRunning] = useState(false);

  // Admin Managed User / System Account creation & inline editing state
  const [newRoleInput, setNewRoleInput] = useState<'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN'>('USER');
  const [newAccountIdInput, setNewAccountIdInput] = useState('');
  const [newUserEmailInput, setNewUserEmailInput] = useState('');
  const [newUserPhoneInput, setNewUserPhoneInput] = useState('');
  const [newUserPasswordInput, setNewUserPasswordInput] = useState('');
  const [newUserParentCodeInput, setNewUserParentCodeInput] = useState('');
  const [newIsSystemAccount, setNewIsSystemAccount] = useState(false);
  const [newSystemStatus, setNewSystemStatus] = useState<SystemAccountStatus>('PENDING');
  const [editingUser, setEditingUser] = useState<{
    uid: string;
    displayName: string;
    accountId: string;
    role: 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN';
  } | null>(null);
  const [permModalUser, setPermModalUser] = useState<{
    user: UserProfile;
    selected: AdminPermissionKey[];
  } | null>(null);
  const [resetEmailInput, setResetEmailInput] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [rowResetPw, setRowResetPw] = useState<{ uid: string; email: string } | null>(null);

  // User table filter controls
  const [userSearchFilter, setUserSearchFilter] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN'>('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'ACTIVE' | 'FROZEN' | 'ERASED'>('ALL');
  const [userWithdrawalFilter, setUserWithdrawalFilter] = useState<'ALL' | 'ON' | 'OFF'>('ALL');
  const [userAccountTypeFilter, setUserAccountTypeFilter] = useState<
    'ALL' | 'REAL' | 'SYSTEM' | 'SYSTEM_PENDING' | 'SYSTEM_APPROVED'
  >('ALL');

  // Admin Fake Users & Credit Controls
  const [fakeCurrency, setFakeCurrency] = useState<CurrencyCode>('USD');
  const [fakeAmountMajor, setFakeAmountMajor] = useState('1000');
  const [fakeNameInput, setFakeNameInput] = useState('');
  const [fakeBusy, setFakeBusy] = useState<string | null>(null);
  const [syncingRefRewards, setSyncingRefRewards] = useState(false);

  // Inline balance editing & delete confirmation state
  const [editingBalance, setEditingBalance] = useState<{
    uid: string;
    bucket: 'AVAILABLE_CASH' | 'LOCKED_REF_BONUS';
    value: string;
  } | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);
  const [telemetryFilter, setTelemetryFilter] = useState('');

  const [backendOnlyUids, setBackendOnlyUids] = useState<Set<string>>(() => new Set());
  const [customizeSubTab, setCustomizeSubTab] = useState<'themes' | 'music' | 'animations'>('themes');
  const [usersSubView, setUsersSubView] = useState<'accounts' | 'tracking'>('accounts');
  const [merchantsList, setMerchantsList] = useState<MerchantRecord[]>([]);
  const [merchantSearchSeed, setMerchantSearchSeed] = useState('');
  const [activitySearchSeed, setActivitySearchSeed] = useState('');
  const [backendContactMap, setBackendContactMap] = useState<Record<string, UserContactInfo>>({});
  const hasAnyStaffAccess = isAdmin || userPermissions.length > 0;
  const canUseGlobalSearch = isAdmin || adminEmailSessionActive || userRole === 'MODERATOR';

  const loadAdminData = async () => {
    if (!hasAnyStaffAccess && !adminEmailSessionActive) return;
    setLoading(true);
    try {
      const canUsers = isAdmin || userPermissions.includes('manage_users');
      const canDeposits = isAdmin || userPermissions.includes('manage_deposits');
      const canWithdrawals = isAdmin || userPermissions.includes('manage_withdrawals');
      const canTreasury = isAdmin || userPermissions.includes('manage_treasury');
      const canConfig = isAdmin || userPermissions.includes('manage_config');

      const tasks: Promise<void>[] = [];
      let firestoreUsers: UserProfile[] = [];
      let backendAccounts: Awaited<ReturnType<typeof fetchBackendRegisteredAccounts>> = [];

      if (canUsers || adminEmailSessionActive) {
        tasks.push(
          fetchBackendRegisteredAccounts(adminSessionToken)
            .then((list) => {
              backendAccounts = list;
              const contacts: Record<string, UserContactInfo> = {};
              for (const a of list) {
                if (!a?.uid) continue;
                contacts[a.uid] = { email: a.email || undefined, phone: a.phone || undefined };
              }
              setBackendContactMap(contacts);
            })
            .catch(() => {})
        );
      }
      if (isAdmin || adminEmailSessionActive) {
        tasks.push(
          fetchMerchantsDashboard(adminSessionToken)
            .then((dash) => setMerchantsList(Array.isArray(dash.merchants) ? dash.merchants : []))
            .catch(() => {})
        );
      }

      if (hasAnyStaffAccess && (canUsers || canDeposits || canTreasury)) {
        tasks.push(
          getDocs(query(collection(db, 'users'), limit(300))).then((snap) => {
            firestoreUsers = snap.docs.map((d) => d.data() as UserProfile);
          })
        );
      }
      if (isAdmin || adminEmailSessionActive || canUsers || userRole === 'MODERATOR') {
        const mergedSessionMap = new Map<string, UserSessionTelemetry>();
        const flushMergedSessions = () => {
          const list = Array.from(mergedSessionMap.values()).sort((a, b) =>
            (b.lastSeenAt || '').localeCompare(a.lastSeenAt || '')
          );
          setSessions(list);
        };
        if (isAdmin || (hasAnyStaffAccess && canUsers)) {
          tasks.push(
            getDocs(query(collection(db, 'sessions'), limit(100)))
              .then((snap) => {
                for (const d of snap.docs) {
                  const data = d.data() as UserSessionTelemetry;
                  if (data?.sessionId) mergedSessionMap.set(data.sessionId, data);
                }
                flushMergedSessions();
              })
              .catch(() => {})
          );
        }
        tasks.push(
          fetchServerTelemetrySessions(adminSessionToken)
            .then((srvList) => {
              for (const s of srvList) {
                if (!s?.sessionId) continue;
                const existing = mergedSessionMap.get(s.sessionId);
                mergedSessionMap.set(s.sessionId, existing ? { ...existing, ...s } : s);
              }
              flushMergedSessions();
            })
            .catch(() => {})
        );
      }
      if (hasAnyStaffAccess && (canUsers || canDeposits || canWithdrawals || canTreasury)) {
        tasks.push(
          getDocs(query(collection(db, 'wallets'), limit(1000))).then((snap) =>
            setWallets(snap.docs.map((d) => d.data() as Wallet))
          )
        );
      }
      if (canWithdrawals || canTreasury) {
        tasks.push(
          getDocs(query(collection(db, 'withdrawals'), limit(80))).then((snap) =>
            setWithdrawals(snap.docs.map((d) => d.data() as WithdrawalRecord))
          )
        );
      }
      if (canWithdrawals) {
        tasks.push(
          getDocs(query(collection(db, 'p2pDisputes'), limit(50))).then((snap) =>
            setDisputes(snap.docs.map((d) => d.data() as P2PDispute))
          ),
          getDocs(query(collection(db, 'makerCheckerRequests'), limit(50))).then((snap) =>
            setMcRequests(snap.docs.map((d) => d.data() as MakerCheckerRequest))
          )
        );
      }
      if (canConfig) {
        tasks.push(
          getDocs(query(collection(db, 'privacyRequests'), limit(50))).then((snap) =>
            setPrivacyReqs(snap.docs.map((d) => d.data() as PrivacyRequest))
          )
        );
      }
      if (canConfig || isAdmin || adminEmailSessionActive) {
        const mergedAuditMap = new Map<string, AdminAuditLog>();
        const flushMergedAudit = () => {
          const list = Array.from(mergedAuditMap.values()).sort((a, b) =>
            (b.createdAt || '').localeCompare(a.createdAt || '')
          );
          setAuditLogs(list);
        };
        if (canConfig || isAdmin) {
          tasks.push(
            getDocs(query(collection(db, 'adminAuditLogs'), orderBy('createdAt', 'desc'), limit(150)))
              .then((snap) => {
                for (const d of snap.docs) {
                  const data = d.data() as AdminAuditLog;
                  if (data?.logId) mergedAuditMap.set(data.logId, data);
                }
                flushMergedAudit();
              })
              .catch(() => {})
          );
        }
        if (isAdmin || adminEmailSessionActive) {
          tasks.push(
            fetchAdminActivityLogs(adminSessionToken)
              .then((srvLogs) => {
                for (const entry of srvLogs) {
                  if (entry?.logId) mergedAuditMap.set(entry.logId, entry);
                }
                flushMergedAudit();
              })
              .catch(() => {})
          );
        }
      }
      tasks.push(
        getDocs(query(collection(db, 'paymentConfigs'), limit(100))).then((snap) =>
          setPaymentConfigs(snap.docs.map((d) => d.data() as PaymentMethodConfig))
        )
      );
      if (canDeposits) {
        tasks.push(
          getDocs(query(collection(db, 'depositRequests'), limit(100))).then((snap) =>
            setDepositRequests(snap.docs.map((d) => d.data() as DepositRequestRecord))
          ),
          getDocs(query(collection(db, 'walletTransactions'), limit(100))).then((snap) =>
            setWalletTransactions(
              snap.docs
                .map((d) => d.data() as WalletTransactionAudit)
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            )
          )
        );
      }

      const settled = await Promise.allSettled(tasks);
      const rejected = settled.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
      if (rejected) {
        console.warn('Partial admin fetch skipped:', rejected.reason);
      }

      if (canUsers || canDeposits || canTreasury || adminEmailSessionActive) {
        const existingUids = new Set(firestoreUsers.map((u) => u.uid));
        const missingBackend = backendAccounts.filter((a) => !existingUids.has(a.uid));
        const nextBackendOnly = new Set<string>();
        let mergedUsers = [...firestoreUsers];

        if (missingBackend.length > 0) {
          if (isAdmin && auth.currentUser) {
            const synced = await adminSyncBackendAccountsToFirestore(
              missingBackend,
              existingUids,
              true
            );
            if (synced.length > 0) {
              mergedUsers = [...synced, ...mergedUsers];
              synced.forEach((s) => existingUids.add(s.uid));
              onNotify(
                'ok',
                `Synced ${synced.length} email-registered account${synced.length > 1 ? 's' : ''} into Users & Credits.`
              );
            }
          }
          for (const acct of missingBackend) {
            if (!existingUids.has(acct.uid)) {
              nextBackendOnly.add(acct.uid);
              mergedUsers.unshift({
                uid: acct.uid,
                displayName: acct.displayName || acct.email.split('@')[0] || 'Player',
                photoURL: '',
                referralCode: (acct.referralCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'EPUSER',
                defaultCurrency: 'USD',
                role: acct.role,
                status: 'ACTIVE',
                kycTier: 'BASIC',
                withdrawalsEnabled: true,
                erased: false,
                createdAt: acct.createdAt,
                updatedAt: acct.updatedAt,
              });
            }
          }
        }
        setBackendOnlyUids(nextBackendOnly);
        setUsers(mergedUsers);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin_console');
    } finally {
      setLoading(false);
    }
  };

  const refreshActivityLogs = async () => {
    const mergedAuditMap = new Map<string, AdminAuditLog>();
    const tasks: Promise<unknown>[] = [];
    if (isAdmin || hasPerm('manage_config')) {
      tasks.push(
        getDocs(query(collection(db, 'adminAuditLogs'), orderBy('createdAt', 'desc'), limit(150)))
          .then((snap) => {
            for (const d of snap.docs) {
              const data = d.data() as AdminAuditLog;
              if (data?.logId) mergedAuditMap.set(data.logId, data);
            }
          })
          .catch(() => {})
      );
    }
    if (isAdmin || adminEmailSessionActive) {
      tasks.push(
        fetchAdminActivityLogs(adminSessionToken)
          .then((srvLogs) => {
            for (const entry of srvLogs) {
              if (entry?.logId) mergedAuditMap.set(entry.logId, entry);
            }
          })
          .catch(() => {})
      );
    }
    await Promise.allSettled(tasks);
    if (mergedAuditMap.size > 0) {
      setAuditLogs(
        Array.from(mergedAuditMap.values()).sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        )
      );
    }
  };

  useEffect(() => {
    if (hasAnyStaffAccess || adminEmailSessionActive) {
      void loadAdminData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, adminEmailSessionActive, adminSessionToken, userPermissions.join(',')]);

  useEffect(() => {
    const r = reserves.find((x) => x.currency === editReserveCur);
    if (r) {
      setHotInput(String(r.hotWalletMinor));
      setColdInput(String(r.coldWalletMinor));
    }
  }, [editReserveCur, reserves]);

  // Solvency calculation per currency (excluding simulated System User Accounts)
  const solvencyRows = useMemo(() => {
    const systemUidSet = new Set(users.filter((u) => u.isSystemAccount).map((u) => u.uid));
    return currencies.map((c) => {
      const r = reserves.find((res) => res.currency === c.code);
      const hotColdMinor = (r?.hotWalletMinor ?? 0) + (r?.coldWalletMinor ?? 0);
      const curWallets = wallets.filter((w) => w.currency === c.code && !systemUidSet.has(w.uid));
      const liabilityMinor = curWallets.reduce(
        (acc, w) => acc + w.availableCashMinor + w.escrowLockedMinor + w.lockedRefBonusMinor,
        0
      );
      const pendingPayoutMinor = withdrawals
        .filter((wd) => wd.currency === c.code && !systemUidSet.has(wd.uid) && ['PENDING_APPROVAL', 'ON_HOLD', 'APPROVED', 'DISPUTED'].includes(wd.status))
        .reduce((acc, wd) => acc + wd.grossAmountMinor, 0);
      const totalRequired = liabilityMinor + pendingPayoutMinor;
      const deficit = totalRequired > 0 && hotColdMinor < totalRequired;
      const divisor = Math.pow(10, c.minorUnit);
      return {
        currency: c.code,
        reservesMajor: Math.round(hotColdMinor / divisor),
        liabilitiesMajor: Math.round(totalRequired / divisor),
        hotColdMinor,
        liabilityMinor,
        pendingPayoutMinor,
        totalRequired,
        coveragePct: totalRequired > 0 ? Math.round((hotColdMinor / totalRequired) * 100) : 100,
        deficit,
      };
    });
  }, [currencies, reserves, wallets, withdrawals, users]);

  const deficitRows = useMemo(() => solvencyRows.filter((r) => r.deficit), [solvencyRows]);
  const anyDeficit = configPersisted && deficitRows.length > 0;

  const userContactsByUid = useMemo(() => {
    const map: Record<string, UserContactInfo> = { ...backendContactMap };
    for (const s of sessions) {
      if (!s?.uid) continue;
      const cur = map[s.uid] || {};
      map[s.uid] = {
        email: cur.email || s.email || undefined,
        phone: cur.phone || s.phone || undefined,
      };
    }
    return map;
  }, [backendContactMap, sessions]);

  const filteredUsers = useMemo(() => {
    const q = userSearchFilter.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'ALL' && u.role !== userRoleFilter) return false;
      if (userStatusFilter !== 'ALL' && u.status !== userStatusFilter) return false;
      const withdrawalsOn = u.withdrawalsEnabled !== false;
      if (userWithdrawalFilter === 'ON' && !withdrawalsOn) return false;
      if (userWithdrawalFilter === 'OFF' && withdrawalsOn) return false;
      if (userAccountTypeFilter === 'REAL' && u.isSystemAccount) return false;
      if (userAccountTypeFilter === 'SYSTEM' && !u.isSystemAccount) return false;
      if (
        userAccountTypeFilter === 'SYSTEM_PENDING' &&
        (!u.isSystemAccount || u.systemAccountStatus === 'APPROVED')
      ) {
        return false;
      }
      if (
        userAccountTypeFilter === 'SYSTEM_APPROVED' &&
        (!u.isSystemAccount || u.systemAccountStatus !== 'APPROVED')
      ) {
        return false;
      }
      if (q) {
        const contact = userContactsByUid[u.uid];
        const fallbackId = `EP-${u.uid.slice(-6).toUpperCase()}`;
        const hay = `${u.displayName} ${u.accountId || ''} ${fallbackId} ${u.uid} ${contact?.email || ''} ${contact?.phone || ''} ${u.referralCode || ''} ${u.defaultCurrency} ${u.role} ${u.isSystemAccount ? 'system' : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, userContactsByUid, userSearchFilter, userRoleFilter, userStatusFilter, userWithdrawalFilter, userAccountTypeFilter]);

  const hasActiveUserFilters =
    userSearchFilter.trim().length > 0 ||
    userRoleFilter !== 'ALL' ||
    userStatusFilter !== 'ALL' ||
    userWithdrawalFilter !== 'ALL' ||
    userAccountTypeFilter !== 'ALL';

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
      console.error('Reserve update error:', e);
      onNotify('err', e instanceof Error ? e.message : 'Failed to update treasury reserves.');
    }
  };

  const handleSaveGlobalConfigPatch = async (patch: Partial<SystemFlags>) => {
    if (!hasPerm('manage_config')) {
      onNotify('err', 'Configuration permission required to update global rules.');
      return;
    }
    if (!configPersisted) {
      onNotify('err', 'Initialize platform config first.');
      return;
    }
    try {
      await updateDoc(doc(db, 'systemFlags', 'global'), {
        ...patch,
        updatedAt: new Date().toISOString(),
      });
      await logAdminAudit('CONFIG_UPDATED', 'systemFlags', 'global', `Updated flags: ${Object.keys(patch).join(', ')}`);
      onRefreshConfig();
      await loadAdminData();
      onNotify('ok', 'Platform configuration saved.');
    } catch (e) {
      console.error('Config update error:', e);
      onNotify('err', e instanceof Error ? e.message : 'Failed to save platform configuration.');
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

  if (!hasAnyStaffAccess && !adminEmailSessionActive) {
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
    <AdminLayoutProvider
      canEdit={isAdmin || adminEmailSessionActive || hasPerm('manage_themes')}
      adminSessionToken={adminSessionToken}
      onNotify={onNotify}
    >
      <AdminLayoutShell
        isAdmin={isAdmin}
        adminEmailSessionActive={adminEmailSessionActive}
        userPermissions={userPermissions}
        visibleTabs={visibleTabs}
        tab={tab}
        setTab={setTab}
        onExitAdmin={onExitAdmin}
        searchSlot={
          canUseGlobalSearch ? (
            <AdminGlobalSearch
              allowedTabs={visibleTabs}
              users={users}
              userContactsByUid={userContactsByUid}
              merchants={merchantsList}
              wallets={wallets}
              depositRequests={depositRequests}
              withdrawals={withdrawals}
              sessions={sessions}
              paymentConfigs={paymentConfigs}
              disputes={disputes}
              mcRequests={mcRequests}
              privacyReqs={privacyReqs}
              auditLogs={auditLogs}
              currencies={currencies}
              slabs={slabs}
              reserves={reserves}
              onNavigate={(target: AdminSearchTarget) => {
                if (target.externalHash) {
                  navigateHash(target.externalHash);
                  return;
                }
                if (target.dwSection) setDwSection(target.dwSection);
                if (target.usersSubView) setUsersSubView(target.usersSubView);
                if (target.customizeSection) setCustomizeSubTab(target.customizeSection);
                setTab(target.tab);
                if (target.queryText) {
                  if (target.tab === 'telemetry' && target.usersSubView === 'tracking') {
                    setTelemetryFilter(target.queryText);
                  } else if (target.tab === 'telemetry') {
                    setUserSearchFilter(target.queryText);
                  } else if (target.tab === 'merchants') {
                    setMerchantSearchSeed(target.queryText);
                  } else if (target.tab === 'activity_log') {
                    setActivitySearchSeed(target.queryText);
                  }
                }
                window.setTimeout(() => {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  const main = document.querySelector('main');
                  if (main) {
                    main.classList.add('ring-2', 'ring-emerald-400/70', 'rounded-2xl', 'transition-shadow');
                    window.setTimeout(() => {
                      main.classList.remove('ring-2', 'ring-emerald-400/70', 'rounded-2xl', 'transition-shadow');
                    }, 1500);
                  }
                }, 80);
              }}
            />
          ) : null
        }
        notificationSlot={
          <NotificationBell
            enabled={Boolean(hasAnyStaffAccess || adminEmailSessionActive)}
            adminToken={adminSessionToken}
            onOpenFullCenter={() => setTab('notifications')}
            onLiveToast={onNotify}
          />
        }
      >
        {/* Read-only admin password session notice */}
        {!isAdmin && adminEmailSessionActive && (
          <CustomAdminElement id="admin-session-notice" label="Session Notice">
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
          </CustomAdminElement>
        )}

        {/* Init Banner if fresh Firestore */}
        {isAdmin && !configPersisted && (
          <CustomAdminElement id="admin-init-banner" label="Init Config Banner">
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
          </CustomAdminElement>
        )}

        {anyDeficit && (
          <CustomAdminElement id="admin-solvency-alert" label="Solvency Alert">
          <div className="bg-red-950/70 border border-red-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-red-200">
            <div className="space-y-0.5">
              <div className="font-semibold">
                Solvency Alert ({deficitRows.map((d) => `${d.currency}: ${d.coveragePct}%`).join(', ')})
              </div>
              <div className="text-xs text-red-200/80">
                Real-user liabilities + pending payouts exceed recorded reserves (simulated System User Accounts are excluded).
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(isAdmin || userPermissions.includes('manage_treasury')) && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      for (const row of deficitRows) {
                        const existing = reserves.find((x) => x.currency === row.currency);
                        const coldMinor = existing?.coldWalletMinor ?? 0;
                        const targetHotMinor = Math.max(existing?.hotWalletMinor ?? 0, row.totalRequired - coldMinor);
                        await setDoc(
                          doc(db, 'treasuryReserves', row.currency),
                          {
                            currency: row.currency,
                            hotWalletMinor: targetHotMinor,
                            coldWalletMinor: coldMinor,
                            updatedBy: auth.currentUser?.uid || 'admin',
                            updatedAt: new Date().toISOString(),
                          },
                          { merge: true }
                        );
                        await logAdminAudit(
                          'RESERVE_SYNCED',
                          'treasuryReserve',
                          row.currency,
                          `Synced ${row.currency} reserve to cover liabilities (${row.totalRequired})`
                        );
                      }
                      onRefreshConfig();
                      await loadAdminData();
                      onNotify('ok', `Synced treasury reserves for ${deficitRows.map((d) => d.currency).join(', ')}.`);
                    } catch (e) {
                      onNotify('err', e instanceof Error ? e.message : 'Could not sync reserves.');
                    }
                  }}
                  className="px-3.5 py-2 text-xs font-semibold bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 cursor-pointer whitespace-nowrap"
                >
                  Sync Reserves to Cover
                </button>
              )}
              {tab !== 'treasury' && (isAdmin || userPermissions.includes('manage_treasury')) && (
                <button
                  type="button"
                  onClick={() => setTab('treasury')}
                  className="px-3 py-2 text-xs font-semibold bg-red-900/70 border border-red-700 text-red-100 rounded-lg hover:bg-red-800 cursor-pointer whitespace-nowrap"
                >
                  Open Treasury
                </button>
              )}
            </div>
          </div>
          </CustomAdminElement>
        )}

        {loading && (
          <div className="text-xs text-slate-400 font-mono">Syncing control plane records...</div>
        )}

        {/* TAB 1: TREASURY & SOLVENCY GAUGE */}
        {tab === 'treasury' && (
          <CustomAdminElement id="tab-treasury" label="Treasury Panel">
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
          </CustomAdminElement>
        )}

        {/* TAB 2: USER & TELEMETRY MONITOR */}
        {tab === 'telemetry' && (
          <CustomAdminElement id="tab-telemetry" label="Users & Credits Panel">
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
                  <label className="block text-[11px] text-slate-400 mb-1">Email</label>
                  <input
                    type="email"
                    value={newUserEmailInput}
                    onChange={(e) => setNewUserEmailInput(e.target.value)}
                    placeholder="editor@example.com"
                    className="w-full min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={newUserPhoneInput}
                    onChange={(e) => setNewUserPhoneInput(e.target.value)}
                    placeholder="+1 555 010 9999"
                    className="w-full min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Password (8+ chars)</label>
                  <input
                    type="password"
                    value={newUserPasswordInput}
                    onChange={(e) => setNewUserPasswordInput(e.target.value)}
                    placeholder="Min 8 chars/digits"
                    className="w-full min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Parent Ref Code</label>
                  <input
                    type="text"
                    value={newUserParentCodeInput}
                    onChange={(e) => setNewUserParentCodeInput(e.target.value.toUpperCase())}
                    placeholder="e.g. EPADMIN01"
                    className="w-full min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg px-3 text-xs font-mono text-white"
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
                        if (newUserEmailInput.trim() && newUserPhoneInput.trim() && newUserPasswordInput.length > 0 && newUserPasswordInput.length < 8) {
                          onNotify('err', 'Password must be at least 8 characters or digits.');
                          setFakeBusy(null);
                          return;
                        }
                        if (newUserEmailInput.trim() && newUserPhoneInput.trim() && newUserPasswordInput.length >= 8 && newRoleInput !== 'ADMIN') {
                          await registerPlatformAccount(
                            {
                              email: newUserEmailInput.trim(),
                              phone: newUserPhoneInput.trim(),
                              password: newUserPasswordInput,
                              displayName: fakeNameInput.trim(),
                              role: newRoleInput,
                              parentCode: newUserParentCodeInput.trim().toUpperCase() || undefined,
                            },
                            adminSessionToken
                          );
                        }
                        await adminCreateManagedUser({
                          displayName: fakeNameInput.trim(),
                          accountId: newAccountIdInput.trim() || undefined,
                          email: newUserEmailInput.trim() || undefined,
                          role: isAdmin ? newRoleInput : 'USER',
                          currency: fakeCurrency,
                          initialCreditMinor: amountMinor,
                          isSystemAccount: newIsSystemAccount,
                          systemAccountStatus: newSystemStatus,
                        });
                        setFakeNameInput('');
                        setNewAccountIdInput('');
                        setNewUserEmailInput('');
                        setNewUserPhoneInput('');
                        setNewUserPasswordInput('');
                        setNewUserParentCodeInput('');
                        await loadAdminData();
                        onNotify(
                          'ok',
                          `Created ${newIsSystemAccount ? `System User (${newSystemStatus})` : newRoleInput} account${amountMinor > 0 ? ` with +${formatMinor(amountMinor, fakeCurrency)}` : ''}.`
                        );
                      } catch (e) {
                        onNotify('err', e instanceof Error ? e.message : 'Failed to create account.');
                      } finally {
                        setFakeBusy(null);
                      }
                    }}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {fakeBusy === 'single'
                      ? 'Creating...'
                      : newIsSystemAccount
                        ? 'Create System User'
                        : `Create ${newRoleInput}`}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-800/80 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer text-amber-200 font-semibold">
                  <input
                    type="checkbox"
                    checked={newIsSystemAccount}
                    onChange={(e) => setNewIsSystemAccount(e.target.checked)}
                    className="accent-amber-500 w-4 h-4 rounded"
                  />
                  Mark as System User Account
                </label>
                {newIsSystemAccount && (
                  <select
                    value={newSystemStatus}
                    onChange={(e) => setNewSystemStatus(e.target.value as SystemAccountStatus)}
                    className="px-2.5 py-1.5 bg-slate-950 border border-amber-700/70 rounded-lg text-amber-200 text-xs font-semibold"
                  >
                    <option value="PENDING">PENDING (Requires Admin Approval)</option>
                    <option value="APPROVED">APPROVED (Active System Account)</option>
                  </select>
                )}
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
                      const method = await adminSendUserPasswordReset(resetEmailInput);
                      onNotify(
                        'ok',
                        method === 'code'
                          ? `Sent 6-digit reset code to ${resetEmailInput.trim()}.`
                          : `Sent Firebase password reset link to ${resetEmailInput.trim()} (open only the newest email).`
                      );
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
              <div className="px-5 py-3.5 border-b border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm font-semibold text-white">Registered Accounts</h2>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void loadAdminData()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer disabled:opacity-50"
                      title="Refresh & sync registered accounts"
                    >
                      <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                    <button
                      type="button"
                      disabled={syncingRefRewards || loading}
                      onClick={async () => {
                        setSyncingRefRewards(true);
                        try {
                          const res = await adminSyncMissingReferralBonuses({
                            bonusBpsFallback: flags.referralBonusBps,
                            adminToken: adminSessionToken ?? undefined,
                          });
                          await loadAdminData();
                          onNotify('ok', res.summary);
                        } catch (err) {
                          onNotify('err', err instanceof Error ? err.message : 'Failed to sync referral rewards.');
                        } finally {
                          setSyncingRefRewards(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/40 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer disabled:opacity-50"
                      title="Backfill missing first-deposit referral rewards into Registered Accounts"
                    >
                      <Sparkles className={`w-3 h-3 ${syncingRefRewards ? 'animate-pulse' : ''}`} />
                      {syncingRefRewards ? 'Syncing...' : 'Sync Ref Rewards'}
                    </button>
                    <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-700/80 p-0.5 ml-1">
                      <button
                        type="button"
                        onClick={() => setUsersSubView('accounts')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          usersSubView === 'accounts'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Accounts ({users.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setUsersSubView('tracking')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          usersSubView === 'tracking'
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Tracking ({sessions.length})
                      </button>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    {usersSubView === 'accounts'
                      ? `${filteredUsers.length} of ${users.length} users · Showing ${fakeCurrency} Main Wallet & Rewards`
                      : `${sessions.length} telemetry sessions`}
                  </span>
                </div>
                {usersSubView === 'accounts' && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearchFilter}
                      onChange={(e) => setUserSearchFilter(e.target.value)}
                      placeholder="Filter by username, User ID (EP-...), email, phone, UID, or currency..."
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
                  <select
                    aria-label="Filter by account type"
                    value={userAccountTypeFilter}
                    onChange={(e) =>
                      setUserAccountTypeFilter(
                        e.target.value as 'ALL' | 'REAL' | 'SYSTEM' | 'SYSTEM_PENDING' | 'SYSTEM_APPROVED'
                      )
                    }
                    className="min-h-[36px] px-2.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  >
                    <option value="ALL">All Account Types</option>
                    <option value="REAL">Real Accounts</option>
                    <option value="SYSTEM">All System Accounts</option>
                    <option value="SYSTEM_PENDING">System · Pending</option>
                    <option value="SYSTEM_APPROVED">System · Approved</option>
                  </select>
                  {hasActiveUserFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserSearchFilter('');
                        setUserRoleFilter('ALL');
                        setUserStatusFilter('ALL');
                        setUserWithdrawalFilter('ALL');
                        setUserAccountTypeFilter('ALL');
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                )}
              </div>
              {usersSubView === 'accounts' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-3 py-2.5 whitespace-nowrap">Username</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Password</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">User ID / UID</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Currency</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Main ({fakeCurrency})</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Rewards ({fakeCurrency})</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Status</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Withdrawal</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Control</th>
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
                      const otherRewardWallets = wallets.filter(
                        (w) => w.uid === u.uid && w.currency !== fakeCurrency && (w.lockedRefBonusMinor || 0) > 0
                      );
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
                      const userContact = userContactsByUid[u.uid];
                      const displayUserId = u.accountId || `EP-${u.uid.slice(-6).toUpperCase()}`;
                      return (
                        <tr key={u.uid} className="hover:bg-slate-800/25">
                          <td className="px-3 py-2.5 font-medium text-white whitespace-nowrap">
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
                              <div>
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
                                  {u.isSystemAccount && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                        u.systemAccountStatus === 'APPROVED'
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                          : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                      }`}
                                    >
                                      SYSTEM · {u.systemAccountStatus || 'PENDING'}
                                    </span>
                                  )}
                                  {u.permissions && u.permissions.length > 0 && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-950 text-sky-300 border border-sky-700">
                                      {u.permissions.length} perm{u.permissions.length > 1 ? 's' : ''}
                                    </span>
                                  )}
                                  {u.uid.startsWith('fake_') && (
                                    <span className="text-[10px] font-mono text-amber-400">(FAKE)</span>
                                  )}
                                  {backendOnlyUids.has(u.uid) && (
                                    <span
                                      title="Registered via Email/Phone fallback. Sign in with Firebase Admin to sync this user to Firestore."
                                      className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-700"
                                    >
                                      BACKEND
                                    </span>
                                  )}
                                </div>
                                {(userContact?.email || userContact?.phone) && (
                                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                                    {[userContact.email, userContact.phone].filter(Boolean).join(' · ')}
                                  </div>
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
                                      const method = await adminSendUserPasswordReset(targetEmail);
                                      setRowResetPw(null);
                                      onNotify(
                                        'ok',
                                        method === 'code'
                                          ? `6-digit reset code sent to ${targetEmail}.`
                                          : `Password reset link sent to ${targetEmail} (open only the newest email).`
                                      );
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
                                      const method = await adminSendUserPasswordReset(storedEmail);
                                      onNotify(
                                        'ok',
                                        method === 'code'
                                          ? `6-digit reset code sent to ${storedEmail} (${u.displayName}).`
                                          : `Password reset link sent to ${storedEmail} (${u.displayName}).`
                                      );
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
                                <div className="text-emerald-300 font-semibold">{displayUserId}</div>
                                <div className="text-[10px] text-slate-500">{u.uid.slice(0, 14)}</div>
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-2.5 font-mono text-slate-300 whitespace-nowrap">{u.defaultCurrency}</td>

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
                              <div className="flex flex-col items-start gap-0.5">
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
                                {otherRewardWallets.length > 0 && (
                                  <div className="text-[10px] font-mono text-amber-400/85 leading-tight">
                                    {otherRewardWallets
                                      .map((ow) => `+${formatMinor(ow.lockedRefBonusMinor, ow.currency)} ${ow.currency}`)
                                      .join(' · ')}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          <td
                            className={`px-2.5 py-2.5 font-mono whitespace-nowrap ${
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
                          <td className="px-2.5 py-2.5 whitespace-nowrap">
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
                          <td className="px-3 py-2.5 text-right space-x-2 whitespace-nowrap">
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
                                disabled={fakeBusy !== null}
                                onClick={async () => {
                                  setFakeBusy(`sys_${u.uid}`);
                                  try {
                                    if (!u.isSystemAccount) {
                                      await adminSetSystemUserStatus({
                                        uid: u.uid,
                                        isSystemAccount: true,
                                        systemAccountStatus: 'PENDING',
                                      });
                                      onNotify('ok', `Marked ${u.displayName} as System User Account (PENDING).`);
                                    } else if (u.systemAccountStatus !== 'APPROVED') {
                                      await adminSetSystemUserStatus({
                                        uid: u.uid,
                                        isSystemAccount: true,
                                        systemAccountStatus: 'APPROVED',
                                      });
                                      onNotify('ok', `Approved System User Account: ${u.displayName}.`);
                                    } else {
                                      await adminSetSystemUserStatus({
                                        uid: u.uid,
                                        isSystemAccount: false,
                                        systemAccountStatus: 'PENDING',
                                      });
                                      onNotify('ok', `Reverted ${u.displayName} to standard account.`);
                                    }
                                    await loadAdminData();
                                  } catch (e) {
                                    onNotify('err', e instanceof Error ? e.message : 'System status update failed.');
                                  } finally {
                                    setFakeBusy(null);
                                  }
                                }}
                                className="text-xs font-semibold text-amber-300 hover:text-amber-200 underline cursor-pointer disabled:opacity-50"
                              >
                                {!u.isSystemAccount
                                  ? 'Mark System'
                                  : u.systemAccountStatus !== 'APPROVED'
                                    ? 'Approve System'
                                    : 'Revoke System'}
                              </button>
                            )}
                            {u.status !== 'ERASED' && hasPerm('manage_deposits') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSimDepositTargetUid(u.uid);
                                  setDwSection('deposits');
                                  setTab('deposit_withdraw');
                                }}
                                className="inline-flex items-center gap-0.5 text-xs font-semibold text-purple-300 hover:text-purple-200 underline cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                Sim Deposit
                              </button>
                            )}
                            {isAdmin && u.status !== 'ERASED' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPermModalUser({
                                    user: u,
                                    selected: Array.isArray(u.permissions) ? [...u.permissions] : [],
                                  })
                                }
                                className="inline-flex items-center gap-0.5 text-xs font-semibold text-sky-300 hover:text-sky-200 underline cursor-pointer"
                              >
                                <ShieldCheck className="w-3 h-3" />
                                Permissions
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
                                      if (backendOnlyUids.has(u.uid)) {
                                        await deleteBackendRegisteredAccount(u.uid, adminSessionToken);
                                      } else {
                                        await adminDeleteUser(u.uid);
                                        await deleteBackendRegisteredAccount(u.uid, adminSessionToken).catch(() => {});
                                      }
                                      setConfirmDeleteUid(null);
                                      await loadAdminData();
                                      onNotify('ok', `Deleted account ${u.displayName} & purged server history (logged in Activity Log).`);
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
              )}
              {usersSubView === 'tracking' && (
              <div>
              <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-950/30">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Session Telemetry (User · Device &amp; Model · IP · MAC · Country · Location · ASN · VPN · Cam/Mic)
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Tracks Google, Email, Email OTP, Phone &amp; Referral sign-ins. Hardware MAC addresses are blocked by web browsers for privacy.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={telemetryFilter}
                      onChange={(e) => setTelemetryFilter(e.target.value)}
                      placeholder="Filter IP, device, user, ref..."
                      className="h-8 pl-8 pr-7 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-52"
                    />
                    {telemetryFilter && (
                      <button
                        type="button"
                        onClick={() => setTelemetryFilter('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadAdminData()}
                    className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 flex items-center gap-1 cursor-pointer"
                    title="Refresh telemetry"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono text-slate-400 whitespace-nowrap">
                    {sessions.length} sessions
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-4 py-3 whitespace-nowrap">User / Method</th>
                      <th className="px-4 py-3 whitespace-nowrap">Device Name &amp; Model</th>
                      <th className="px-4 py-3 whitespace-nowrap">Device ID</th>
                      <th className="px-4 py-3 whitespace-nowrap">IP Address</th>
                      <th className="px-4 py-3 whitespace-nowrap">MAC Address</th>
                      <th className="px-4 py-3 whitespace-nowrap">Country</th>
                      <th className="px-4 py-3 whitespace-nowrap">Location / Geo</th>
                      <th className="px-4 py-3 whitespace-nowrap">ASN / ISP</th>
                      <th className="px-4 py-3 whitespace-nowrap">VPN/Proxy</th>
                      <th className="px-4 py-3 whitespace-nowrap">Cam / Mic</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Status</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {(() => {
                      const q = telemetryFilter.trim().toLowerCase();
                      const filteredSessions = q
                        ? sessions.filter((s) =>
                            [
                              s.sessionId,
                              s.uid,
                              s.displayName,
                              s.email,
                              s.phone,
                              s.authMethod,
                              s.referredByCode,
                              s.deviceId,
                              s.deviceName,
                              s.deviceModel,
                              s.osName,
                              s.browserName,
                              s.ipAddress,
                              s.geoCountry,
                              s.countryName,
                              s.location,
                              s.geoCoords,
                              s.asn,
                              s.isp,
                              s.cameraPermission,
                              s.micPermission,
                              s.isVpnProxy ? 'vpn proxy flagged' : 'clean',
                            ]
                              .filter(Boolean)
                              .join(' ')
                              .toLowerCase()
                              .includes(q)
                          )
                        : sessions;

                      if (filteredSessions.length === 0) {
                        return (
                          <tr>
                            <td colSpan={12} className="px-6 py-6 text-center text-slate-500">
                              {q
                                ? `No telemetry sessions match "${telemetryFilter.trim()}".`
                                : 'No session telemetry records found yet. New sign-ins will appear here automatically.'}
                            </td>
                          </tr>
                        );
                      }

                      const permBadge = (label: string, val?: string) => {
                        const v = val || 'prompt';
                        const cls =
                          v === 'granted'
                            ? 'text-emerald-400'
                            : v === 'denied'
                            ? 'text-rose-400'
                            : v === 'skipped'
                            ? 'text-amber-300'
                            : 'text-slate-400';
                        return (
                          <span className={`font-mono text-[10px] ${cls}`}>
                            {label}:{v}
                          </span>
                        );
                      };

                      return filteredSessions.map((s) => {
                        const linkedUser = users.find((u) => u.uid === s.uid);
                        const labelName = s.displayName || linkedUser?.displayName || s.uid.slice(0, 10);
                        const labelContact = s.email || s.phone || s.uid.slice(0, 14);
                        return (
                          <tr key={s.sessionId} className="hover:bg-slate-800/35 align-top">
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="font-semibold text-white">{labelName}</div>
                              <div className="text-[11px] text-slate-400 font-mono">{labelContact}</div>
                              <div className="flex items-center gap-1.5 mt-1">
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-mono text-sky-300">
                                  {s.authMethod || 'SESSION'}
                                </span>
                                {s.referredByCode && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-950 border border-amber-700/60 text-[9px] font-mono text-amber-300">
                                    REF:{s.referredByCode}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="font-medium text-slate-100">
                                {s.deviceName || s.deviceModel || 'Unknown Device'}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {[s.osName, s.browserName].filter(Boolean).join(' · ') || s.userAgent.slice(0, 42)}
                              </div>
                              {(s.screenResolution || s.timezone) && (
                                <div className="text-[10px] text-slate-500 font-mono">
                                  {[s.screenResolution, s.timezone].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-200 whitespace-nowrap">{s.deviceId}</td>
                            <td className="px-4 py-3 font-mono text-slate-200 whitespace-nowrap">{s.ipAddress}</td>
                            <td className="px-4 py-3 text-[11px] text-slate-500 whitespace-nowrap" title="Web browsers block hardware MAC addresses for security and privacy.">
                              {s.macAddress || 'Blocked by browser'}
                            </td>
                            <td className="px-4 py-3 text-slate-200 whitespace-nowrap">
                              <div>{s.countryName || countryCodeToName(s.geoCountry)}</div>
                              <div className="text-[10px] font-mono text-slate-400">{s.geoCountry}</div>
                            </td>
                            <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                              <div>{s.location || 'Unknown'}</div>
                              {s.geoCoords && (
                                <div className="text-[10px] font-mono text-slate-500">{s.geoCoords}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="font-mono text-slate-300">{s.asn}</div>
                              {s.isp && s.isp !== 'Unknown' && (
                                <div className="text-[10px] text-slate-400 max-w-[160px] truncate" title={s.isp}>
                                  {s.isp}
                                </div>
                              )}
                            </td>
                            <td
                              className={`px-4 py-3 font-mono whitespace-nowrap ${
                                s.isVpnProxy ? 'text-amber-400 font-semibold' : 'text-emerald-400'
                              }`}
                            >
                              {s.isVpnProxy ? 'Flagged' : 'Clean'}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="flex flex-col gap-0.5">
                                {permBadge('CAM', s.cameraPermission)}
                                {permBadge('MIC', s.micPermission)}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="font-mono text-emerald-300">{s.status}</div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                {s.lastSeenAt ? new Date(s.lastSeenAt).toLocaleString() : ''}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {confirmDeleteSessionId === s.sessionId ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={fakeBusy !== null}
                                    onClick={async () => {
                                      setFakeBusy(`del_ses_${s.sessionId}`);
                                      try {
                                        await Promise.allSettled([
                                          isAdmin ? adminDeleteSession(s.sessionId) : Promise.resolve(),
                                          deleteServerTelemetrySession(s.sessionId, adminSessionToken),
                                        ]);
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
                                  disabled={fakeBusy !== null || (!isAdmin && !adminEmailSessionActive)}
                                  title="Delete telemetry session"
                                  onClick={() => setConfirmDeleteSessionId(s.sessionId)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-400 hover:text-red-300 cursor-pointer disabled:opacity-40"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Delete
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
              </div>
              )}
            </section>
          </div>
          </CustomAdminElement>
        )}

        {/* TAB: MERGED DEPOSIT & WITHDRAW MENU */}
        {tab === 'deposit_withdraw' && (
          <CustomAdminElement id="tab-deposit-withdraw" label="Deposit & Withdraw Panel">
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2 w-fit">
              {hasPerm('manage_deposits') && (
                <button
                  type="button"
                  onClick={() => setDwSection('deposits')}
                  className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    dwSection === 'deposits'
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  Deposits
                </button>
              )}
              {hasPerm('manage_withdrawals') && (
                <button
                  type="button"
                  onClick={() => setDwSection('withdrawals')}
                  className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    dwSection === 'withdrawals'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  Withdrawals
                </button>
              )}
            </div>

            {dwSection === 'deposits' && hasPerm('manage_deposits') ? (
              <DepositAutomationAdminPanel
                isAdmin={isAdmin}
                canWrite={hasPerm('manage_deposits')}
                adminSessionToken={adminSessionToken}
                flags={flags}
                currencies={currencies}
                users={users}
                preselectedUserId={simDepositTargetUid || undefined}
                depositRequests={depositRequests}
                walletTransactions={walletTransactions}
                onToggleGlobalDeposits={() => handleToggleGlobalFlag('depositsEnabled')}
                onToggleCurrencyDeposits={(cur) => handleToggleCurrencyFlag(cur, 'depositsEnabled')}
                onOpenConfig={() => setTab('config')}
                onRefreshFirestore={loadAdminData}
                onNotify={onNotify}
              />
            ) : hasPerm('manage_withdrawals') ? (
              <WithdrawalMaintenancePanel
                canWrite={hasPerm('manage_withdrawals')}
                flags={flags}
                currencies={currencies}
                withdrawals={withdrawals}
                disputes={disputes}
                mcRequests={mcRequests}
                onToggleGlobalWithdrawals={() => handleToggleGlobalFlag('withdrawalsEnabled')}
                onToggleCurrencyWithdrawals={(cur) => handleToggleCurrencyFlag(cur, 'withdrawalsEnabled')}
                onOpenConfig={() => setTab('config')}
                onRefresh={loadAdminData}
                onNotify={onNotify}
              />
            ) : null}
          </div>
          </CustomAdminElement>
        )}

        {/* TAB: HIERARCHICAL REFERRALS & MLM */}
        {tab === 'referrals' && (
          <CustomAdminElement id="tab-referrals" label="Referrals & MLM Panel">
          <AdminReferralsPanel
            isAdmin={isAdmin || adminEmailSessionActive}
            adminSessionToken={adminSessionToken}
            onActivityChanged={() => void refreshActivityLogs()}
            onNotify={onNotify}
          />
          </CustomAdminElement>
        )}

        {/* TAB: ADMIN-EXCLUSIVE PAYMENT MERCHANT DASHBOARD */}
        {tab === 'merchants' && (
          <AdminMerchantPanel
            isAdmin={isAdmin || adminEmailSessionActive}
            adminSessionToken={adminSessionToken}
            initialSearch={merchantSearchSeed}
            onActivityChanged={() => void refreshActivityLogs()}
            onNotify={onNotify}
          />
        )}

        {/* TAB: P2P MARKETPLACE, ESCROW & DISPUTE CONSOLE */}
        {tab === 'p2p' && (
          <CustomAdminElement id="tab-p2p" label="P2P Marketplace Panel">
            <AdminP2PPanel
              isAdmin={isAdmin || adminEmailSessionActive}
              adminSessionToken={adminSessionToken}
              onNotify={onNotify}
            />
          </CustomAdminElement>
        )}

        {/* TAB: ADS & ANNOUNCEMENTS POP-UPS */}
        {tab === 'popups' && (
          <CustomAdminElement id="tab-popups" label="Ads & Announcements Panel">
            <AdminPopupsPanel
              canEdit={isAdmin || adminEmailSessionActive || hasPerm('manage_config')}
              adminSessionToken={adminSessionToken}
              onNotify={onNotify}
            />
          </CustomAdminElement>
        )}

        {/* TAB: DEDICATED FREE MODE / DEMO CURRENCY BACKEND PANEL */}
        {tab === 'free_mode' && (
          <CustomAdminElement id="tab-free-mode" label="Free Mode Panel">
            <AdminFreeModePanel
              canEdit={isAdmin || adminEmailSessionActive || hasPerm('manage_config')}
              adminSessionToken={adminSessionToken}
              onNotify={onNotify}
            />
          </CustomAdminElement>
        )}

        {/* TAB: SYSTEM CREDIT ACCOUNT & BOARD ESCROW */}
        {tab === 'system_credit' && (
          <CustomAdminElement id="tab-system-credit" label="System Credit Account">
            <AdminSystemCreditPanel
              canEdit={isAdmin || adminEmailSessionActive || hasPerm('manage_config')}
              adminSessionToken={adminSessionToken}
              onNotify={onNotify}
            />
          </CustomAdminElement>
        )}

        {/* TAB: UNIFIED CUSTOMIZE (THEMES & MARGINS + CUSTOM MUSIC + BOARD ANIMATIONS) */}
        {tab === 'customize' && (
          <CustomAdminElement id="tab-customize" label="Customize Panel">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2 w-fit">
                {(isAdmin || adminEmailSessionActive || userPermissions.includes('manage_themes')) && (
                  <button
                    type="button"
                    onClick={() => setCustomizeSubTab('themes')}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      customizeSubTab === 'themes'
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Palette className="w-3.5 h-3.5" />
                    Themes &amp; Margins
                  </button>
                )}
                {(isAdmin || adminEmailSessionActive || userPermissions.includes('manage_music')) && (
                  <button
                    type="button"
                    onClick={() => setCustomizeSubTab('music')}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      customizeSubTab === 'music'
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5" />
                    Custom Music
                  </button>
                )}
                {(isAdmin || adminEmailSessionActive || userPermissions.includes('manage_themes')) && (
                  <button
                    type="button"
                    onClick={() => setCustomizeSubTab('animations')}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      customizeSubTab === 'animations'
                        ? 'bg-sky-500 text-slate-950 shadow'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Board Animations
                  </button>
                )}
              </div>

              {customizeSubTab === 'music' &&
              (isAdmin || adminEmailSessionActive || userPermissions.includes('manage_music')) ? (
                <AdminMusicPanel
                  isAdmin={isAdmin || hasPerm('manage_music')}
                  adminEmailSessionActive={adminEmailSessionActive}
                  adminSessionToken={adminSessionToken}
                  onActivityChanged={() => void refreshActivityLogs()}
                  onNotify={onNotify}
                />
              ) : customizeSubTab === 'animations' &&
                (isAdmin || adminEmailSessionActive || userPermissions.includes('manage_themes')) ? (
                <AdminAnimationsPanel
                  canEdit={isAdmin || adminEmailSessionActive || hasPerm('manage_themes')}
                  adminSessionToken={adminSessionToken}
                  onNotify={onNotify}
                />
              ) : (
                <AdminThemesPanel
                  canEdit={isAdmin || adminEmailSessionActive || hasPerm('manage_themes')}
                  adminSessionToken={adminSessionToken}
                  onNotify={onNotify}
                />
              )}
            </div>
          </CustomAdminElement>
        )}

        {/* TAB: ADMIN-ONLY ACTIVITY LOG */}
        {tab === 'activity_log' && (
          <CustomAdminElement id="tab-activity-log" label="Activity Log Panel">
            <AdminActivityLogPanel
              isAdmin={isAdmin}
              adminEmailSessionActive={adminEmailSessionActive}
              adminSessionToken={adminSessionToken}
              logs={auditLogs}
              initialSearch={activitySearchSeed}
              onLogCreated={(entry) =>
                setAuditLogs((prev) =>
                  [entry, ...prev.filter((l) => l.logId !== entry.logId)].sort((a, b) =>
                    (b.createdAt || '').localeCompare(a.createdAt || '')
                  )
                )
              }
              onRefresh={loadAdminData}
              onNotify={onNotify}
            />
          </CustomAdminElement>
        )}

        {/* TAB: CONFIGURATION (QUICK PAYMENT SETUP + POLICIES + SETTINGS) */}
        {tab === 'config' && (
          <CustomAdminElement id="tab-config" label="Configuration Panel">
          <div className="space-y-6">
            <AdminCacheCleanerCard
              canClean={isAdmin || adminEmailSessionActive || hasPerm('manage_config')}
              adminSessionToken={adminSessionToken}
              onNotify={onNotify}
            />
            <AdminPoliciesPanel
              isAdmin={isAdmin || adminEmailSessionActive}
              canEditConfig={hasPerm('manage_config')}
              adminSessionToken={adminSessionToken}
              onRefresh={loadAdminData}
              onNotify={onNotify}
            />
            <ConfigurationBarsPanel
              isAdmin={isAdmin}
              canEditConfig={hasPerm('manage_config')}
              adminEmailSessionActive={adminEmailSessionActive}
              adminSessionToken={adminSessionToken}
              flags={flags}
              currencies={currencies}
              slabs={slabs}
              paymentConfigs={paymentConfigs}
              privacyReqs={privacyReqs}
              auditLogs={auditLogs}
              onRefresh={loadAdminData}
              onRefreshConfig={onRefreshConfig}
              onSaveGlobalConfig={handleSaveGlobalConfigPatch}
              onToggleCurrency={handleToggleCurrencyFlag}
              onOpenAuthModal={onOpenAuthModal}
              onGoogleSignIn={onGoogleSignIn}
              onAdminSessionRotated={onAdminSessionRotated}
              onNotify={onNotify}
            />
          </div>
          </CustomAdminElement>
        )}

        {/* TAB: NOTIFICATIONS (ROLE SETTINGS + MANUAL SENDER + INBOX) */}
        {tab === 'notifications' && (
          <CustomAdminElement id="tab-notifications" label="Notifications Panel">
            <AdminNotificationsPanel
              isAdmin={isAdmin || adminEmailSessionActive}
              adminSessionToken={adminSessionToken}
              firestoreUsers={users}
              onNotify={onNotify}
            />
          </CustomAdminElement>
        )}

        {/* TAB 5: MUST-PASS QA SUITE */}
        {tab === 'qa' && (
          <CustomAdminElement id="tab-qa" label="QA Suite Panel">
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
          </CustomAdminElement>
        )}
        {/* (Deposits moved into merged Deposit & Withdraw tab above) */}

        {/* TAB: LIVE SUPPORT CHAT INBOX */}
        {tab === 'support' && (
          <CustomAdminElement id="tab-support" label="Live Chat Panel">
          <AdminSupportChatPanel
            isAdmin={hasPerm('manage_support')}
            onJumpToUser={(targetUid) => {
              setUserSearchFilter(targetUid);
              setUserRoleFilter('ALL');
              setUserStatusFilter('ALL');
              setUserWithdrawalFilter('ALL');
              setTab('telemetry');
            }}
            onNotify={onNotify}
          />
          </CustomAdminElement>
        )}

      {/* Delegated User Panel Permissions Modal (Full Admin Only) */}
      {isAdmin && permModalUser && (
        <div className="ep-modal-backdrop fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="ep-modal-panel bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full max-h-full overflow-y-auto p-4 sm:p-6 space-y-3 sm:space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-400" />
                  Delegated Maintenance Permissions
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Grant <strong className="text-white">{permModalUser.user.displayName}</strong> access to maintain selected options from their User Panel.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPermModalUser(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close permissions modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
              {ALL_ADMIN_PERMISSIONS.map((p) => {
                const checked = permModalUser.selected.includes(p.key);
                return (
                  <label
                    key={p.key}
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-sky-950/40 border-sky-600/70'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? Array.from(new Set([...permModalUser.selected, p.key]))
                          : permModalUser.selected.filter((x) => x !== p.key);
                        setPermModalUser({ ...permModalUser, selected: next });
                      }}
                      className="mt-0.5 accent-sky-500 w-4 h-4"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-white">{p.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{p.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPermModalUser(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={fakeBusy !== null}
                onClick={async () => {
                  setFakeBusy('save_perms');
                  try {
                    let storedEmail = '';
                    try {
                      const privSnap = await getDoc(doc(db, 'users', permModalUser.user.uid, 'private', 'info'));
                      if (privSnap.exists()) {
                        storedEmail = String((privSnap.data() as { email?: string }).email || '');
                      }
                    } catch {
                      // optional email lookup
                    }
                    await adminSetUserPermissions({
                      uid: permModalUser.user.uid,
                      email: storedEmail || undefined,
                      currentRole: permModalUser.user.role,
                      permissions: permModalUser.selected,
                    });
                    setPermModalUser(null);
                    await loadAdminData();
                    onNotify('ok', `Saved permissions for ${permModalUser.user.displayName}.`);
                  } catch (e) {
                    onNotify('err', e instanceof Error ? e.message : 'Failed to update permissions.');
                  } finally {
                    setFakeBusy(null);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-sky-600 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer disabled:opacity-50"
              >
                {fakeBusy === 'save_perms' ? 'Saving...' : 'Save Permissions'}
              </button>
            </div>
          </div>
        </div>
      )}
      </AdminLayoutShell>
    </AdminLayoutProvider>
  );
}

function AdminLayoutShell({
  isAdmin,
  adminEmailSessionActive,
  userPermissions,
  visibleTabs,
  tab,
  setTab,
  onExitAdmin,
  searchSlot,
  notificationSlot,
  children,
}: {
  isAdmin: boolean;
  adminEmailSessionActive: boolean;
  userPermissions: AdminPermissionKey[];
  visibleTabs: Array<{ id: AdminTab; label: string; group?: 'dashboard' | 'finance' | 'users' | 'communication' | 'system' }>;
  tab: AdminTab;
  setTab: (next: AdminTab) => void;
  onExitAdmin: () => void;
  searchSlot?: React.ReactNode;
  notificationSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  const ctx = useAdminLayout();
  const layout = ctx?.layout;
  const editMode = Boolean(ctx?.editMode);
  const contentWidthPct = layout?.contentWidthPct ?? 96;
  const sidePaddingPx = layout?.sidePaddingPx ?? 20;
  const sectionGapPx = layout?.sectionGapPx ?? 20;
  const navGapPx = layout?.navGapPx ?? 14;
  const navFontSizePx = layout?.navFontSizePx ?? 13;

  return (
    <div
      className="min-h-screen transition-colors"
      style={{
        backgroundColor: layout?.bgHex || '#0B1120',
        color: layout?.textHex || '#F1F5F9',
        fontSize: `${Math.round((layout?.fontScale ?? 1) * 100)}%`,
      }}
    >
      {/* Full-width responsive header with live customizable width, gaps, colors & Customize UI button */}
      <header
        className="border-b sticky top-0 z-20 backdrop-blur"
        style={{
          backgroundColor: layout?.headerBgHex || '#0F172A',
          borderColor: layout?.headerBorderHex || '#1E293B',
        }}
      >
        <div
          className="mx-auto min-h-16 py-2 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 transition-[width]"
          style={{
            width: `${contentWidthPct}%`,
            maxWidth: '100%',
            paddingLeft: `${sidePaddingPx}px`,
            paddingRight: `${sidePaddingPx}px`,
          }}
        >
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
              {isAdmin || adminEmailSessionActive ? (
                <>
                  <span className="notranslate" translate="no">Earning Pool</span> Admin
                </>
              ) : (
                'Maintenance Console'
              )}
            </span>
            {!isAdmin && !adminEmailSessionActive && userPermissions.length > 0 && (
              <span className="px-2 py-0.5 rounded bg-sky-950 border border-sky-700 font-mono text-[10px] font-bold text-sky-300">
                DELEGATED
              </span>
            )}
          </div>

          {(() => {
            const GROUP_DEFS: Array<{
              key: 'dashboard' | 'finance' | 'users' | 'communication' | 'system';
              label: string;
            }> = [
              { key: 'dashboard', label: 'Dashboard & Overview' },
              { key: 'finance', label: 'Finance & Transactions' },
              { key: 'users', label: 'User Management' },
              { key: 'communication', label: 'Communication & Engagement' },
              { key: 'system', label: 'System & Settings' },
            ];
            const activeTabEntry = visibleTabs.find((t) => t.id === tab);
            const activeGroup = activeTabEntry?.group || 'dashboard';
            const visibleGroups = GROUP_DEFS.filter((g) =>
              visibleTabs.some((t) => t.group === g.key)
            );
            return (
              <nav
                className="flex flex-nowrap items-center font-medium bg-slate-950/85 border border-slate-700/80 rounded-xl px-2 py-1.5 mx-1 overflow-x-auto max-w-full shadow-inner"
                style={{
                  gap: `${Math.min(navGapPx, 8)}px`,
                  fontSize: `${Math.min(navFontSizePx, 13)}px`,
                }}
                aria-label="Admin menu sections"
              >
                {visibleGroups.map((g) => {
                  const isActiveGroup = activeGroup === g.key;
                  const firstInGroup = visibleTabs.find((t) => t.group === g.key);
                  return (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => {
                        if (firstInGroup) setTab(firstInGroup.id);
                      }}
                      className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                        isActiveGroup
                          ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-200 font-bold'
                          : 'border-transparent text-slate-300 hover:text-white hover:bg-slate-800/70'
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </nav>
            );
          })()}

          <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap justify-end">
            {searchSlot}
            {notificationSlot}
            {(isAdmin || adminEmailSessionActive || userPermissions.includes('manage_config')) && (
              <button
                type="button"
                onClick={() => setTab('free_mode')}
                className={`px-3 py-2 text-xs font-bold rounded-lg border flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  tab === 'free_mode'
                    ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-lg'
                    : 'bg-amber-950/70 hover:bg-amber-900/70 text-amber-200 border-amber-500/60'
                }`}
                title="Open dedicated Free Version & Demo Currency backend panel"
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>Free Mode Panel</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => ctx?.setEditMode(!editMode)}
              className={`px-3 py-2 text-xs font-bold rounded-lg border flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                editMode
                  ? 'bg-emerald-500 text-slate-950 border-emerald-200 shadow-lg'
                  : 'bg-slate-800/90 hover:bg-slate-700 text-emerald-300 border-emerald-500/50'
              }`}
              title="Drag left/right edges and customize colors & sizes of every element"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{editMode ? 'Done Editing' : 'Customize UI'}</span>
            </button>
            <button
              type="button"
              onClick={onExitAdmin}
              className="px-3.5 py-2 text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 whitespace-nowrap cursor-pointer"
            >
              User App
            </button>
          </div>
        </div>
        {/* Second-tier sub-menu strip for the active category group */}
        {(() => {
          const activeGroup = visibleTabs.find((t) => t.id === tab)?.group || 'dashboard';
          const groupTabs = visibleTabs.filter((t) => t.group === activeGroup);
          if (groupTabs.length === 0) return null;
          return (
            <div className="border-t border-slate-800/80 bg-slate-950/60">
              <div
                className="mx-auto py-1.5 flex flex-nowrap items-center gap-1.5 overflow-x-auto"
                style={{
                  width: `${contentWidthPct}%`,
                  maxWidth: '100%',
                  paddingLeft: `${sidePaddingPx}px`,
                  paddingRight: `${sidePaddingPx}px`,
                }}
              >
                {groupTabs.map(({ id, label }) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTab(id)}
                      className={`whitespace-nowrap shrink-0 px-3 py-1 rounded-lg border text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-300 font-bold'
                          : 'border-transparent text-slate-300 hover:text-white hover:bg-slate-800/80'
                      }`}
                    >
                      {label === 'Activity Log' && (
                        <ClipboardList className="w-3.5 h-3.5 inline-block mr-1 -mt-0.5" />
                      )}
                      {label === 'Notifications' && (
                        <Bell className="w-3.5 h-3.5 inline-block mr-1 -mt-0.5" />
                      )}
                      {label === 'Ads & Alerts' && (
                        <Megaphone className="w-3.5 h-3.5 inline-block mr-1 -mt-0.5" />
                      )}
                      {label === 'Free Mode' && (
                        <Gamepad2 className="w-3.5 h-3.5 inline-block mr-1 -mt-0.5" />
                      )}
                      {label === 'System Credit' && (
                        <Landmark className="w-3.5 h-3.5 inline-block mr-1 -mt-0.5" />
                      )}
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </header>

      <AdminOuterResizeHandles />

      <main
        className="mx-auto py-6 flex flex-col transition-[width]"
        style={{
          width: `${contentWidthPct}%`,
          maxWidth: '100%',
          paddingLeft: `${sidePaddingPx}px`,
          paddingRight: `${sidePaddingPx}px`,
          gap: `${sectionGapPx}px`,
        }}
      >
        {children}
      </main>

      <AdminCustomizerDrawer />
    </div>
  );
}
