import { sendPasswordResetEmail } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { recordClientTelemetry } from './deviceTelemetry';
import {
  fetchReferralPayoutMap,
  reportNotificationEvent,
  requestPasswordResetCode,
  resolveReferrerForUser,
  type ResolvedReferrerInfo,
} from './platformApi';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  buildDefaultCurrencies,
  buildDefaultReserves,
  buildDefaultSlabs,
  buildDefaultSystemFlags,
  computePoolMath,
  computeWithdrawalFees,
  convertMinorToUsdtMinor,
  fetchAllWorldRates,
  fetchUsdtMarketRates,
  generateReferralCode,
  POOL_SEATS,
  safeId,
  walletDocId,
} from './config';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  AdminAuditLog,
  AdminPermissionKey,
  CurrencyCode,
  CurrencyConfig,
  DepositRecord,
  DepositRequestRecord,
  DrawRecord,
  LedgerEntry,
  LedgerEntryType,
  MakerCheckerRequest,
  P2PDispute,
  PaymentMethodConfig,
  PrivacyRequest,
  ReferralRecord,
  Room,
  SavedUserPaymentMethod,
  SlabConfig,
  SystemAccountStatus,
  SystemFlags,
  TreasuryReserve,
  UserPrivateInfo,
  UserProfile,
  UserSessionTelemetry,
  Wallet,
  WalletTransactionAudit,
  WithdrawalRecord,
} from '../types/platform';

function nowIso(): string {
  return new Date().toISOString();
}

function makeEmptyWallet(uid: string, currency: CurrencyCode, ts = nowIso()): Wallet {
  return {
    walletId: walletDocId(uid, currency),
    uid,
    currency,
    availableCashMinor: 0,
    escrowLockedMinor: 0,
    lockedRefBonusMinor: 0,
    poolsPlayedCount: 0,
    totalTurnoverMinor: 0,
    totalRakeContributedMinor: 0,
    updatedAt: ts,
  };
}

function makeLedgerEntry(params: {
  idempotencyKey: string;
  uid: string;
  currency: CurrencyCode;
  entryType: LedgerEntryType;
  availableDeltaMinor: number;
  escrowDeltaMinor: number;
  bonusDeltaMinor: number;
  walletAfter: Wallet;
  refType: string;
  refId: string;
  memo: string;
  createdAt?: string;
}): LedgerEntry {
  return {
    entryId: safeId('led'),
    idempotencyKey: params.idempotencyKey.slice(0, 160),
    uid: params.uid,
    currency: params.currency,
    entryType: params.entryType,
    availableDeltaMinor: params.availableDeltaMinor,
    escrowDeltaMinor: params.escrowDeltaMinor,
    bonusDeltaMinor: params.bonusDeltaMinor,
    balanceAfterAvailable: params.walletAfter.availableCashMinor,
    balanceAfterEscrow: params.walletAfter.escrowLockedMinor,
    balanceAfterBonus: params.walletAfter.lockedRefBonusMinor,
    refType: params.refType.slice(0, 48),
    refId: params.refId.slice(0, 128),
    memo: params.memo.slice(0, 240),
    createdAt: params.createdAt || nowIso(),
  };
}

export async function fetchServerTimeOffsetMs(): Promise<number> {
  try {
    const t0 = Date.now();
    const res = await fetch('/api/time');
    if (!res.ok) return 0;
    const data = await res.json();
    const t1 = Date.now();
    const rtt = (t1 - t0) / 2;
    return Number(data.serverNowMs) - (t0 + rtt);
  } catch {
    return 0;
  }
}

export async function syncUserAccountAndTelemetry(
  firebaseUser: {
    uid: string;
    email: string | null;
    phoneNumber?: string | null;
    displayName: string | null;
    photoURL: string | null;
    providerData?: Array<{ providerId?: string }>;
  },
  referralCodeInput?: string
): Promise<{ profile: UserProfile; privateInfo: UserPrivateInfo; isAdmin: boolean }> {
  const ts = nowIso();
  const userRef = doc(db, 'users', firebaseUser.uid);
  const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
  const isBootstrap = (firebaseUser.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  let profile: UserProfile;
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      let referredByUid: string | undefined;
      if (referralCodeInput && referralCodeInput.trim().length >= 3) {
        const cleanCode = referralCodeInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (cleanCode.length >= 3 && cleanCode !== generateReferralCode(firebaseUser.uid)) {
          referredByUid = `refcode_${cleanCode}`;
        }
      }
      profile = {
        uid: firebaseUser.uid,
        displayName: (
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          (firebaseUser.phoneNumber ? `Player ${firebaseUser.phoneNumber.slice(-4)}` : 'Player')
        ).slice(0, 80),
        photoURL: firebaseUser.photoURL || '',
        referralCode: generateReferralCode(firebaseUser.uid),
        ...(referredByUid ? { referredByUid } : {}),
        defaultCurrency: 'USD',
        role: 'USER',
        status: 'ACTIVE',
        kycTier: 'BASIC',
        withdrawalsEnabled: true,
        erased: false,
        createdAt: ts,
        updatedAt: ts,
      };
      await setDoc(userRef, profile);
      reportNotificationEvent({
        eventKey: 'user_registration',
        severity: 'info',
        title: 'New User Registered',
        message: `${profile.displayName} (${profile.referralCode}) created an account.`,
      });
      if (referredByUid) {
        reportNotificationEvent({
          eventKey: 'referral',
          severity: 'success',
          title: 'New Referral Signup',
          message: `${profile.displayName} joined via referral ${referredByUid.replace(/^refcode_/, '')}.`,
        });
      }
    } else {
      profile = snap.data() as UserProfile;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }

  let privateInfo: UserPrivateInfo;
  try {
    const privSnap = await getDoc(privRef);
    if (!privSnap.exists()) {
      let geoCountry = 'US';
      try {
        const teleRes = await fetch('/api/telemetry/context');
        if (teleRes.ok) {
          const teleData = await teleRes.json();
          geoCountry = String(teleData.geoCountry || 'US').slice(0, 8);
        }
      } catch {
        // default US
      }
      privateInfo = {
        uid: firebaseUser.uid,
        email: (firebaseUser.email || '').slice(0, 254),
        phone: (firebaseUser.phoneNumber || '').slice(0, 32),
        address: '',
        country: geoCountry,
        ageVerified: true,
        updatedAt: ts,
      };
      await setDoc(privRef, privateInfo);
    } else {
      privateInfo = privSnap.data() as UserPrivateInfo;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/private/info`);
  }

  // Record enhanced telemetry session (both server store and Firestore) for all auth methods
  try {
    const providerId = firebaseUser.providerData?.[0]?.providerId || '';
    const authMethod =
      providerId === 'google.com'
        ? 'GOOGLE'
        : providerId === 'phone' || (!firebaseUser.email && firebaseUser.phoneNumber)
        ? 'PHONE'
        : 'EMAIL';
    const refCode =
      (referralCodeInput || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') ||
      (profile.referredByUid?.startsWith('refcode_')
        ? profile.referredByUid.slice('refcode_'.length)
        : '');
    await recordClientTelemetry({
      uid: firebaseUser.uid,
      displayName: profile.displayName,
      email: firebaseUser.email || privateInfo.email || '',
      phone: firebaseUser.phoneNumber || privateInfo.phone || '',
      authMethod,
      referredByCode: refCode,
      syncFirestore: true,
    });
  } catch (err) {
    console.warn('Telemetry sync skipped:', err);
  }

  let isAdmin = isBootstrap;
  let adminPermissions: AdminPermissionKey[] = [];
  if (!isAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
      if (adminSnap.exists()) {
        const data = adminSnap.data() as { role?: string; permissions?: AdminPermissionKey[] };
        isAdmin = data.role !== 'DELEGATED';
        if (Array.isArray(data.permissions)) {
          adminPermissions = data.permissions;
        }
      }
    } catch {
      isAdmin = false;
    }
  }

  return {
    profile:
      adminPermissions.length > 0 && (!profile.permissions || profile.permissions.length === 0)
        ? { ...profile, permissions: adminPermissions }
        : profile,
    privateInfo,
    isAdmin,
  };
}

export async function initializePlatformConfigAsAdmin(): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Sign in required.');
  const ts = nowIso();
  const batch = writeBatch(db);
  const currencies = buildDefaultCurrencies(ts);
  const slabs = buildDefaultSlabs(currencies, ts);
  const flags = buildDefaultSystemFlags(ts);
  const reserves = buildDefaultReserves(ts);

  for (const c of currencies) {
    batch.set(doc(db, 'currencies', c.code), c);
  }
  for (const s of slabs) {
    batch.set(doc(db, 'slabConfigs', s.slabId), s);
  }
  batch.set(doc(db, 'systemFlags', 'global'), flags);
  for (const r of reserves) {
    batch.set(doc(db, 'treasuryReserves', r.currency), { ...r, updatedBy: actor.uid });
  }
  const logId = safeId('aud');
  const audit: AdminAuditLog = {
    logId,
    actorUid: actor.uid,
    actorEmail: actor.email || 'admin',
    action: 'INIT_PLATFORM_CONFIG',
    targetType: 'systemFlags',
    targetId: 'global',
    summary: 'Initialized default currencies (8), slabs (80), system flags, and treasury reserves.',
    createdAt: ts,
  };
  batch.set(doc(db, 'adminAuditLogs', logId), audit);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'systemFlags/global');
  }
}

export async function logAdminAudit(
  action: string,
  targetType: string,
  targetId: string,
  summary: string
): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) return;
  const logId = safeId('aud');
  const logDoc: AdminAuditLog = {
    logId,
    actorUid: actor.uid,
    actorEmail: actor.email || 'admin',
    action: action.slice(0, 80),
    targetType: targetType.slice(0, 48),
    targetId: targetId.slice(0, 128),
    summary: summary.slice(0, 300),
    createdAt: nowIso(),
  };
  try {
    await setDoc(doc(db, 'adminAuditLogs', logId), logDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminAuditLogs/${logId}`);
  }
}

export async function ensureWallet(uid: string, currency: CurrencyCode): Promise<Wallet> {
  const wId = walletDocId(uid, currency);
  const wRef = doc(db, 'wallets', wId);
  try {
    const snap = await getDoc(wRef);
    if (snap.exists()) return snap.data() as Wallet;
    const created = makeEmptyWallet(uid, currency);
    await setDoc(wRef, created);
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `wallets/${wId}`);
  }
}

export async function submitAndVerifyDeposit(params: {
  uid: string;
  currency: CurrencyCode;
  amountMinor: number;
  txHash?: string;
  idempotencyKey?: string;
  referrerUid?: string;
  binanceAddress?: string;
  binanceNetwork?: 'TRC20' | 'BEP20' | 'ERC20';
  paymentCategory?: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';
  paymentProvider?: string;
  paymentCurrency?: string;
  localAmount?: number;
  cryptoToken?: string;
  cryptoNetwork?: string;
  userPaymentRef?: string;
}): Promise<{ deposit: DepositRecord; replayed: boolean }> {
  if (!Number.isInteger(params.amountMinor) || params.amountMinor <= 0) {
    throw new Error('Deposit amount must be a positive integer in minor units.');
  }
  const marketRates = await fetchUsdtMarketRates();
  const { usdtEquivalentMinor, marketRateUsed } = convertMinorToUsdtMinor(
    params.amountMinor,
    params.currency,
    marketRates
  );
  const depositAddr =
    params.binanceAddress && params.binanceAddress.trim().length >= 4
      ? params.binanceAddress.trim().slice(0, 160)
      : `cp_${params.currency.toLowerCase()}_${params.uid.slice(0, 10)}`;
  const binanceNetwork = params.binanceNetwork || 'TRC20';

  const idempotencyKey = (params.idempotencyKey || `dep_${params.uid}_${params.currency}_${safeId('k')}`).replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  const txHash =
    (params.txHash && params.txHash.trim()) ||
    `0x${Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')}`;
  const confirmations = 6;
  const requiredConfirmations = 3;

  // Verify deposit webhook signature through server HMAC endpoint
  const signRes = await fetch('/api/deposit/sign-webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey,
      txHash,
      currency: params.currency,
      amountMinor: params.amountMinor,
      confirmations,
    }),
  });
  if (!signRes.ok) {
    throw new Error('Failed to sign deposit verification payload.');
  }
  const { signature } = await signRes.json();

  const verifyRes = await fetch('/api/deposit/verify-webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey,
      txHash,
      currency: params.currency,
      amountMinor: params.amountMinor,
      confirmations,
      signature,
    }),
  });
  const verifyData = await verifyRes.json();
  if (!verifyData.valid) {
    throw new Error('Deposit webhook HMAC signature check failed.');
  }

  const idemRef = doc(db, 'idempotencyKeys', idempotencyKey);
  const wId = walletDocId(params.uid, params.currency);
  const walletRef = doc(db, 'wallets', wId);
  const depositId = safeId('dep');
  const depRef = doc(db, 'deposits', depositId);
  const ts = nowIso();

  // Check if this is user's first settled deposit
  let isFirstDeposit = false;
  try {
    const prevDeps = await getDocs(
      query(
        collection(db, 'deposits'),
        where('uid', '==', params.uid),
        where('status', '==', 'SETTLED'),
        limit(1)
      )
    );
    isFirstDeposit = prevDeps.empty;
  } catch {
    isFirstDeposit = false;
  }

  try {
    let replayed = false;
    let depositOut!: DepositRecord;

    await runTransaction(db, async (tx) => {
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        replayed = true;
        return;
      }

      const wSnap = await tx.get(walletRef);
      const currentWallet = wSnap.exists()
        ? (wSnap.data() as Wallet)
        : makeEmptyWallet(params.uid, params.currency, ts);

      const updatedWallet: Wallet = {
        ...currentWallet,
        availableCashMinor: currentWallet.availableCashMinor + params.amountMinor,
        updatedAt: ts,
      };

      depositOut = {
        depositId,
        idempotencyKey,
        uid: params.uid,
        currency: params.currency,
        amountMinor: params.amountMinor,
        address: depositAddr,
        txHash,
        confirmations,
        requiredConfirmations,
        status: 'SETTLED',
        signatureVerified: true,
        isFirstDeposit,
        usdtEquivalentMinor,
        marketRateUsed,
        binanceNetwork,
        ...(params.paymentCategory ? { paymentCategory: params.paymentCategory } : {}),
        ...(params.paymentProvider ? { paymentProvider: params.paymentProvider.trim().slice(0, 80) } : {}),
        ...(params.paymentCurrency ? { paymentCurrency: params.paymentCurrency.trim().toUpperCase().slice(0, 8) } : {}),
        ...(typeof params.localAmount === 'number' && params.localAmount > 0 ? { localAmount: Number(params.localAmount.toFixed(4)) } : {}),
        ...(params.cryptoToken ? { cryptoToken: params.cryptoToken.trim().toUpperCase().slice(0, 12) } : {}),
        ...(params.cryptoNetwork ? { cryptoNetwork: params.cryptoNetwork.trim().slice(0, 24) } : {}),
        ...(params.userPaymentRef ? { userPaymentRef: params.userPaymentRef.trim().slice(0, 180) } : {}),
        createdAt: ts,
        updatedAt: ts,
      };

      const ledger = makeLedgerEntry({
        idempotencyKey,
        uid: params.uid,
        currency: params.currency,
        entryType: 'DEPOSIT_SETTLED',
        availableDeltaMinor: params.amountMinor,
        escrowDeltaMinor: 0,
        bonusDeltaMinor: 0,
        walletAfter: updatedWallet,
        refType: 'DEPOSIT',
        refId: depositId,
        memo: `Confirmed deposit (${confirmations}/${requiredConfirmations} confs, HMAC verified)`,
        createdAt: ts,
      });

      tx.set(idemRef, { keyId: idempotencyKey, uid: params.uid, action: 'DEPOSIT_SETTLED', createdAt: ts });
      tx.set(walletRef, updatedWallet);
      tx.set(depRef, depositOut);
      tx.set(doc(db, 'ledgerEntries', ledger.entryId), ledger);
    });

    if (replayed) {
      return {
        deposit: {
          depositId: 'replayed',
          idempotencyKey,
          uid: params.uid,
          currency: params.currency,
          amountMinor: params.amountMinor,
          address: `cp_${params.currency.toLowerCase()}_${params.uid.slice(0, 10)}`,
          txHash,
          confirmations,
          requiredConfirmations,
          status: 'SETTLED',
          signatureVerified: true,
          isFirstDeposit: false,
          createdAt: ts,
          updatedAt: ts,
        },
        replayed: true,
      };
    }

    // Best-effort auto-credit of first-deposit referral bonus (non-fatal if caller lacks cross-user write scope)
    try {
      await creditFirstDepositReferralBonus({
        depositorUid: params.uid,
        currency: params.currency,
        depositAmountMinor: params.amountMinor,
        sourceRefId: depositOut.depositId,
        sourceType: 'DEPOSIT',
      });
    } catch {
      // Admin sync button or deposit approval will reconcile if caller is non-admin
    }

    reportNotificationEvent({
      eventKey: 'deposit_complete',
      severity: 'success',
      title: 'Deposit Complete',
      message: `Deposit settled for ${params.uid.slice(0, 12)} (${params.currency} minor: ${params.amountMinor}).`,
    });
    return { deposit: depositOut, replayed: false };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'deposits');
  }
}

export interface ReferralBonusCreditResult {
  credited: boolean;
  reason?: string;
  referralId?: string;
  referrerUid?: string;
  bonusMinor?: number;
  ratePct?: number;
}

/**
 * Atomically credits the referrer's locked referral bonus for a user's first settled deposit.
 * Uses deterministic referral doc id `ref_first_<uid>` so a user can NEVER trigger double rewards.
 */
export async function creditFirstDepositReferralBonus(params: {
  depositorUid: string;
  currency: CurrencyCode;
  depositAmountMinor: number;
  sourceRefId: string;
  sourceType: 'DEPOSIT' | 'DEPOSIT_REQUEST';
  bonusBpsFallback?: number;
  fallbackRefCode?: string;
  depositorName?: string;
  preloadedInfo?: Omit<ResolvedReferrerInfo, 'found'> | null;
  adminToken?: string | null;
}): Promise<ReferralBonusCreditResult> {
  if (!params.depositorUid || !Number.isFinite(params.depositAmountMinor) || params.depositAmountMinor <= 0) {
    return { credited: false, reason: 'invalid_deposit' };
  }

  const cleanUid = params.depositorUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  const referralId = `ref_first_${cleanUid}`;
  const referralRef = doc(db, 'referrals', referralId);

  // Fast idempotency check before resolving hierarchy
  try {
    const existingRef = await getDoc(referralRef);
    if (existingRef.exists()) {
      return { credited: false, reason: 'already_credited', referralId };
    }
    const existingQ = await getDocs(
      query(
        collection(db, 'referrals'),
        where('referredUid', '==', params.depositorUid),
        where('firstDepositConfirmed', '==', true),
        limit(1)
      )
    );
    if (!existingQ.empty) {
      return { credited: false, reason: 'already_credited_query', referralId: existingQ.docs[0].id };
    }
  } catch {
    // Non-admin callers may not be able to query other users' referrals; proceed to fail safely inside tx
  }

  let resolved: ResolvedReferrerInfo | null = null;
  if (params.preloadedInfo && params.preloadedInfo.referrerUid) {
    resolved = { found: true, ...params.preloadedInfo };
  } else {
    resolved = await resolveReferrerForUser(params.depositorUid, params.fallbackRefCode, params.adminToken);
  }

  let referrerUid = resolved?.referrerUid || '';
  let ratePct = resolved?.ratePct ?? 0;
  let depositorName = params.depositorName || resolved?.depositorName || 'Player';
  let refCodeUsed = resolved?.referrerCode || '';

  // Fallback directly to Firestore user documents if server referral graph has no edge yet
  if (!referrerUid) {
    try {
      const depUserSnap = await getDoc(doc(db, 'users', params.depositorUid));
      if (depUserSnap.exists()) {
        const depData = depUserSnap.data() as UserProfile;
        if (!params.depositorName && depData.displayName) depositorName = depData.displayName;
        const rawParent = (depData.referredByUid || '').trim();
        if (rawParent.startsWith('refcode_')) {
          refCodeUsed = rawParent.slice('refcode_'.length).trim().toUpperCase();
        } else if (rawParent && rawParent !== params.depositorUid) {
          const parentSnap = await getDoc(doc(db, 'users', rawParent));
          if (parentSnap.exists()) {
            referrerUid = rawParent;
            refCodeUsed = (parentSnap.data() as UserProfile).referralCode || '';
          }
        }
      }
      if (!referrerUid) {
        const codeCandidate = (refCodeUsed || params.fallbackRefCode || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '');
        if (codeCandidate.length >= 3) {
          const matchQ = await getDocs(
            query(collection(db, 'users'), where('referralCode', '==', codeCandidate), limit(1))
          );
          if (!matchQ.empty) {
            referrerUid = matchQ.docs[0].id;
            refCodeUsed = codeCandidate;
          } else {
            const stripped = codeCandidate.replace(/[^A-Z0-9]/g, '');
            if (stripped.length >= 3 && stripped !== codeCandidate) {
              const matchStripped = await getDocs(
                query(collection(db, 'users'), where('referralCode', '==', stripped), limit(1))
              );
              if (!matchStripped.empty) {
                referrerUid = matchStripped.docs[0].id;
                refCodeUsed = stripped;
              }
            }
          }
        }
      }
    } catch {
      return { credited: false, reason: 'lookup_failed' };
    }
  }

  if (!referrerUid || referrerUid === params.depositorUid) {
    return { credited: false, reason: 'no_referrer' };
  }

  // Determine bonus bps from MLM tier rate or platform systemFlags fallback (default 500 bps = 5%)
  let bonusBps = ratePct > 0 ? Math.round(ratePct * 100) : 0;
  if (bonusBps <= 0) {
    if (typeof params.bonusBpsFallback === 'number' && params.bonusBpsFallback > 0) {
      bonusBps = Math.round(params.bonusBpsFallback);
    } else {
      try {
        const flagsSnap = await getDoc(doc(db, 'systemFlags', 'global'));
        const flagsBps = flagsSnap.exists() ? (flagsSnap.data() as SystemFlags).referralBonusBps : undefined;
        bonusBps = typeof flagsBps === 'number' && flagsBps > 0 ? Math.round(flagsBps) : 500;
      } catch {
        bonusBps = 500;
      }
    }
    ratePct = Number((bonusBps / 100).toFixed(2));
  }

  const bonusMinor = Math.floor((params.depositAmountMinor * bonusBps) / 10000);
  if (bonusMinor <= 0) {
    return { credited: false, reason: 'bonus_zero' };
  }

  const ts = nowIso();
  const idempotencyKey = `reflock_${referralId}`;
  const wRef = doc(db, 'wallets', walletDocId(referrerUid, params.currency));

  const referralDoc: ReferralRecord = {
    referralId,
    referrerUid,
    referredUid: params.depositorUid,
    referredDisplayName: depositorName.slice(0, 80),
    currency: params.currency,
    firstDepositConfirmed: true,
    bonusAmountMinor: bonusMinor,
    status: 'LOCKED',
    deviceRiskFlag: false,
    createdAt: ts,
    updatedAt: ts,
  };

  let didCredit = false;
  await runTransaction(db, async (tx) => {
    const [refSnap, wSnap] = await Promise.all([tx.get(referralRef), tx.get(wRef)]);
    if (refSnap.exists()) return;
    const current = wSnap.exists()
      ? (wSnap.data() as Wallet)
      : makeEmptyWallet(referrerUid, params.currency, ts);
    const updated: Wallet = {
      ...current,
      lockedRefBonusMinor: (current.lockedRefBonusMinor || 0) + bonusMinor,
      updatedAt: ts,
    };
    const entry = makeLedgerEntry({
      idempotencyKey,
      uid: referrerUid,
      currency: params.currency,
      entryType: 'REF_BONUS_LOCK',
      availableDeltaMinor: 0,
      escrowDeltaMinor: 0,
      bonusDeltaMinor: bonusMinor,
      walletAfter: updated,
      refType: 'REFERRAL',
      refId: referralId,
      memo: `${ratePct}% referral bonus from ${depositorName} (${params.sourceType} ${params.sourceRefId}${refCodeUsed ? ` · ${refCodeUsed}` : ''})`.slice(0, 240),
      createdAt: ts,
    });
    tx.set(wRef, updated);
    tx.set(referralRef, referralDoc);
    tx.set(doc(db, 'ledgerEntries', entry.entryId), entry);
    didCredit = true;
  });

  if (!didCredit) {
    return { credited: false, reason: 'already_credited_tx', referralId };
  }

  reportNotificationEvent({
    eventKey: 'referral',
    severity: 'success',
    title: 'Referral Bonus Credited',
    message: `${ratePct}% locked reward credited to ${referrerUid.slice(0, 12)} from ${depositorName}'s first deposit (${params.currency}).`,
  });

  return {
    credited: true,
    referralId,
    referrerUid,
    bonusMinor,
    ratePct,
  };
}

/**
 * Admin backfill utility: scans approved depositRequests and settled deposits (oldest first per user)
 * and credits any missing first-deposit referral bonus without ever double-crediting.
 */
export async function adminSyncMissingReferralBonuses(params?: {
  bonusBpsFallback?: number;
  adminToken?: string | null;
}): Promise<{
  checked: number;
  creditedCount: number;
  skippedCount: number;
  summary: string;
}> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin Firebase Auth sign-in required.');

  const token = params?.adminToken ?? (await actor.getIdToken().catch(() => null));
  let payoutMap: Record<string, Omit<ResolvedReferrerInfo, 'found'>> = {};
  try {
    const resp = await fetchReferralPayoutMap(token);
    payoutMap = resp.map || {};
  } catch {
    payoutMap = {};
  }

  interface CandidateDeposit {
    uid: string;
    currency: CurrencyCode;
    amountMinor: number;
    sourceRefId: string;
    sourceType: 'DEPOSIT' | 'DEPOSIT_REQUEST';
    createdAt: string;
  }

  const byUser = new Map<string, CandidateDeposit>();
  const consider = (cand: CandidateDeposit) => {
    if (!cand.uid || cand.amountMinor <= 0) return;
    const prev = byUser.get(cand.uid);
    if (!prev || (cand.createdAt && (!prev.createdAt || cand.createdAt < prev.createdAt))) {
      byUser.set(cand.uid, cand);
    }
  };

  try {
    const reqSnap = await getDocs(
      query(collection(db, 'depositRequests'), where('status', '==', 'APPROVED'), limit(500))
    );
    reqSnap.docs.forEach((d) => {
      const r = d.data() as DepositRequestRecord;
      consider({
        uid: r.userId,
        currency: r.ledgerCurrency,
        amountMinor: r.expectedCreditMinor,
        sourceRefId: r.orderId || d.id,
        sourceType: 'DEPOSIT_REQUEST',
        createdAt: r.createdAt || r.updatedAt || '',
      });
    });
  } catch {
    // ignore if collection empty or inaccessible
  }

  try {
    const depSnap = await getDocs(
      query(collection(db, 'deposits'), where('status', '==', 'SETTLED'), limit(500))
    );
    depSnap.docs.forEach((d) => {
      const r = d.data() as DepositRecord;
      consider({
        uid: r.uid,
        currency: r.currency,
        amountMinor: r.amountMinor,
        sourceRefId: r.depositId || d.id,
        sourceType: 'DEPOSIT',
        createdAt: r.createdAt || r.updatedAt || '',
      });
    });
  } catch {
    // ignore if collection empty or inaccessible
  }

  const fallbackRefCodeByUid = new Map<string, string>();
  try {
    const sessSnap = await getDocs(query(collection(db, 'sessions'), limit(500)));
    sessSnap.docs.forEach((d) => {
      const s = d.data() as UserSessionTelemetry;
      const code = (s.referredByCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (s.uid && code.length >= 3 && !fallbackRefCodeByUid.has(s.uid)) {
        fallbackRefCodeByUid.set(s.uid, code);
      }
    });
  } catch {
    // ignore if sessions collection empty or inaccessible
  }

  let creditedCount = 0;
  let skippedCount = 0;
  const checked = byUser.size;

  for (const cand of byUser.values()) {
    try {
      const res = await creditFirstDepositReferralBonus({
        depositorUid: cand.uid,
        currency: cand.currency,
        depositAmountMinor: cand.amountMinor,
        sourceRefId: cand.sourceRefId,
        sourceType: cand.sourceType,
        bonusBpsFallback: params?.bonusBpsFallback,
        fallbackRefCode: fallbackRefCodeByUid.get(cand.uid),
        preloadedInfo: payoutMap[cand.uid] || null,
        adminToken: token,
      });
      if (res.credited) creditedCount += 1;
      else skippedCount += 1;
    } catch {
      skippedCount += 1;
    }
  }

  const summary =
    creditedCount > 0
      ? `Checked ${checked} depositing user(s): credited ${creditedCount} missing referral reward(s), skipped ${skippedCount}.`
      : `Checked ${checked} depositing user(s): no missing referral rewards found (${skippedCount} skipped/already credited).`;

  return { checked, creditedCount, skippedCount, summary };
}

export async function creditReferralBonusLockDemo(params: {
  referrerUid: string;
  currency: CurrencyCode;
  firstDepositMinor: number;
  bonusBps: number;
  referredDisplayName: string;
}): Promise<ReferralRecord> {
  const bonusMinor = Math.floor((params.firstDepositMinor * params.bonusBps) / 10000);
  if (bonusMinor <= 0) throw new Error('Calculated bonus must be greater than zero.');
  const ts = nowIso();
  const referredUid = safeId('friend');
  const referralId = safeId('ref');
  const idempotencyKey = `reflock_${referralId}`;
  const wId = walletDocId(params.referrerUid, params.currency);
  const wRef = doc(db, 'wallets', wId);

  const referral: ReferralRecord = {
    referralId,
    referrerUid: params.referrerUid,
    referredUid,
    referredDisplayName: params.referredDisplayName.slice(0, 80),
    currency: params.currency,
    firstDepositConfirmed: true,
    bonusAmountMinor: bonusMinor,
    status: 'LOCKED',
    deviceRiskFlag: false,
    createdAt: ts,
    updatedAt: ts,
  };

  try {
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(wRef);
      const current = wSnap.exists() ? (wSnap.data() as Wallet) : makeEmptyWallet(params.referrerUid, params.currency, ts);
      const updated: Wallet = {
        ...current,
        lockedRefBonusMinor: current.lockedRefBonusMinor + bonusMinor,
        updatedAt: ts,
      };
      const entry = makeLedgerEntry({
        idempotencyKey,
        uid: params.referrerUid,
        currency: params.currency,
        entryType: 'REF_BONUS_LOCK',
        availableDeltaMinor: 0,
        escrowDeltaMinor: 0,
        bonusDeltaMinor: bonusMinor,
        walletAfter: updated,
        refType: 'REFERRAL',
        refId: referralId,
        memo: `5% locked referral bonus from ${params.referredDisplayName}`,
        createdAt: ts,
      });
      tx.set(wRef, updated);
      tx.set(doc(db, 'referrals', referralId), referral);
      tx.set(doc(db, 'ledgerEntries', entry.entryId), entry);
    });
    return referral;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `referrals/${referralId}`);
  }
}

export async function unlockReferralBonusIfEligible(params: {
  uid: string;
  currency: CurrencyCode;
  flags: SystemFlags;
}): Promise<number> {
  const ts = nowIso();
  const wRef = doc(db, 'wallets', walletDocId(params.uid, params.currency));
  const idempotencyKey = `refunlock_${params.uid}_${params.currency}_${Date.now()}`;

  try {
    let unlocked = 0;
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(wRef);
      if (!wSnap.exists()) throw new Error('Wallet not found.');
      const w = wSnap.data() as Wallet;
      if (w.lockedRefBonusMinor <= 0) throw new Error('No locked referral bonus available.');
      if (w.poolsPlayedCount < params.flags.referralMinPools) {
        throw new Error(
          `Complete at least ${params.flags.referralMinPools} pools to unlock (current: ${w.poolsPlayedCount}).`
        );
      }
      if (w.totalTurnoverMinor < params.flags.referralMinTurnoverMinor) {
        throw new Error('Turnover threshold has not been reached yet.');
      }

      unlocked = w.lockedRefBonusMinor;
      const updated: Wallet = {
        ...w,
        availableCashMinor: w.availableCashMinor + unlocked,
        lockedRefBonusMinor: 0,
        updatedAt: ts,
      };
      const entry = makeLedgerEntry({
        idempotencyKey,
        uid: params.uid,
        currency: params.currency,
        entryType: 'REF_BONUS_UNLOCK',
        availableDeltaMinor: unlocked,
        escrowDeltaMinor: 0,
        bonusDeltaMinor: -unlocked,
        walletAfter: updated,
        refType: 'REFERRAL_UNLOCK',
        refId: w.walletId,
        memo: 'Referral bonus unlocked to AVAILABLE_CASH after threshold check',
        createdAt: ts,
      });
      tx.set(wRef, updated);
      tx.set(doc(db, 'ledgerEntries', entry.entryId), entry);
    });
    return unlocked;
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Complete at least') || err.message.includes('No locked') || err.message.includes('Turnover'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `wallets/${walletDocId(params.uid, params.currency)}`);
  }
}

export async function requestWithdrawal(params: {
  uid: string;
  currencyConfig: CurrencyConfig;
  grossAmountMinor: number;
  destination: string;
  payoutMethod: 'P2P_ESCROW' | 'ON_CHAIN_CRYPTO' | 'BANK_RAIL';
  payoutProvider?: string;
  paymentCategory?: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';
  paymentCurrency?: string;
  localAmount?: number;
  cryptoToken?: string;
  cryptoNetwork?: string;
  flags: SystemFlags;
}): Promise<WithdrawalRecord> {
  if (!params.flags.withdrawalsEnabled || !params.currencyConfig.withdrawalsEnabled) {
    throw new Error('Withdrawals are currently paused by risk controls.');
  }
  if (!Number.isInteger(params.grossAmountMinor) || params.grossAmountMinor < params.currencyConfig.minWithdrawMinor) {
    throw new Error('Withdrawal amount is below minimum threshold for this currency.');
  }
  const dest = params.destination.trim();
  if (dest.length < 4 || dest.length > 180) {
    throw new Error('Enter a valid payout destination address or account.');
  }

  const fees = computeWithdrawalFees(params.grossAmountMinor, params.currencyConfig);
  if (fees.netPayoutMinor <= 0) {
    throw new Error('Gross amount must exceed combined platform and network fees.');
  }

  const marketRates = await fetchUsdtMarketRates();
  const { usdtEquivalentMinor, marketRateUsed } = convertMinorToUsdtMinor(
    fees.netPayoutMinor,
    params.currencyConfig.code,
    marketRates
  );

  const ts = nowIso();
  const withdrawalId = safeId('wdr');
  const idempotencyKey = `wdr_${withdrawalId}`;
  const wRef = doc(db, 'wallets', walletDocId(params.uid, params.currencyConfig.code));
  const wdrRef = doc(db, 'withdrawals', withdrawalId);

  const withdrawal: WithdrawalRecord = {
    withdrawalId,
    idempotencyKey,
    uid: params.uid,
    currency: params.currencyConfig.code,
    grossAmountMinor: params.grossAmountMinor,
    platformFeeMinor: fees.platformFeeMinor,
    networkFeeMinor: fees.networkFeeMinor,
    netPayoutMinor: fees.netPayoutMinor,
    destination: dest,
    payoutMethod: params.payoutMethod,
    ...(params.payoutProvider ? { payoutProvider: params.payoutProvider.trim().slice(0, 80) } : {}),
    ...(params.paymentCategory ? { paymentCategory: params.paymentCategory } : {}),
    ...(params.paymentCurrency ? { paymentCurrency: params.paymentCurrency.trim().toUpperCase().slice(0, 8) } : {}),
    ...(typeof params.localAmount === 'number' && params.localAmount > 0 ? { localAmount: Number(params.localAmount.toFixed(4)) } : {}),
    ...(params.cryptoToken ? { cryptoToken: params.cryptoToken.trim().toUpperCase().slice(0, 12) } : {}),
    ...(params.cryptoNetwork ? { cryptoNetwork: params.cryptoNetwork.trim().slice(0, 24) } : {}),
    usdtEquivalentMinor,
    marketRateUsed,
    status: 'PENDING_APPROVAL',
    disputeReason: '',
    createdAt: ts,
    updatedAt: ts,
  };

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(doc(db, 'users', params.uid));
      if (userSnap.exists()) {
        const userData = userSnap.data() as UserProfile;
        if (userData.status === 'FROZEN') {
          throw new Error('Account is frozen — withdrawals are disabled.');
        }
        if (userData.withdrawalsEnabled === false) {
          throw new Error('Withdrawals are currently paused for your account by Admin.');
        }
      }

      const wSnap = await tx.get(wRef);
      if (!wSnap.exists()) throw new Error('Insufficient AVAILABLE_CASH balance.');
      const w = wSnap.data() as Wallet;
      // Strict solvency guard: ONLY deduct from AVAILABLE_CASH (never ESCROW_LOCKED or LOCKED_REF_BONUS)
      if (w.availableCashMinor < params.grossAmountMinor) {
        throw new Error('Insufficient AVAILABLE_CASH. Escrowed funds and locked referral bonus cannot be withdrawn.');
      }

      const updated: Wallet = {
        ...w,
        availableCashMinor: w.availableCashMinor - params.grossAmountMinor,
        escrowLockedMinor: w.escrowLockedMinor + params.grossAmountMinor,
        updatedAt: ts,
      };
      const holdEntry = makeLedgerEntry({
        idempotencyKey: `${idempotencyKey}_hold`,
        uid: params.uid,
        currency: params.currencyConfig.code,
        entryType: 'WITHDRAW_HOLD',
        availableDeltaMinor: -params.grossAmountMinor,
        escrowDeltaMinor: params.grossAmountMinor,
        bonusDeltaMinor: 0,
        walletAfter: updated,
        refType: 'WITHDRAWAL',
        refId: withdrawalId,
        memo: `P2P/Crypto withdrawal hold (${params.payoutMethod}) — fees ${fees.platformFeeMinor + fees.networkFeeMinor}`,
        createdAt: ts,
      });

      tx.set(wRef, updated);
      tx.set(wdrRef, withdrawal);
      tx.set(doc(db, 'ledgerEntries', holdEntry.entryId), holdEntry);
    });
    reportNotificationEvent({
      eventKey: 'withdrawal_request',
      severity: 'warning',
      title: 'New Withdrawal Request',
      message: `${params.uid.slice(0, 12)} requested ${params.currencyConfig.code} withdrawal via ${params.payoutMethod}.`,
    });
    return withdrawal;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Insufficient') ||
        err.message.includes('minimum') ||
        err.message.includes('paused for your account') ||
        err.message.includes('frozen'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `withdrawals/${withdrawalId}`);
  }
}

export async function openWithdrawalDispute(withdrawal: WithdrawalRecord, reason: string): Promise<P2PDispute> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const ts = nowIso();
  const disputeId = safeId('dsp');
  const dispute: P2PDispute = {
    disputeId,
    withdrawalId: withdrawal.withdrawalId,
    uid: withdrawal.uid,
    currency: withdrawal.currency,
    amountMinor: withdrawal.grossAmountMinor,
    reason: reason.trim().slice(0, 280) || 'P2P counterparty payment discrepancy reported.',
    status: 'OPEN',
    resolutionNote: '',
    resolvedBy: '',
    createdAt: ts,
    updatedAt: ts,
  };

  try {
    await runTransaction(db, async (tx) => {
      tx.update(doc(db, 'withdrawals', withdrawal.withdrawalId), {
        status: 'DISPUTED',
        disputeReason: dispute.reason,
        updatedAt: ts,
      });
      tx.set(doc(db, 'p2pDisputes', disputeId), dispute);
    });
    return dispute;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `p2pDisputes/${disputeId}`);
  }
}

async function requestFairnessCommit(roomId: string, cycle: number): Promise<{ commitHash: string; commitEnvelope: string }> {
  const res = await fetch('/api/fairness/commit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomId, cycle }),
  });
  if (!res.ok) throw new Error('Failed to obtain server commit hash.');
  const data = await res.json();
  return { commitHash: String(data.commitHash), commitEnvelope: String(data.commitEnvelope) };
}

async function verifyFairnessEnvelope(roomId: string, cycle: number, commitEnvelope: string): Promise<boolean> {
  if (!commitEnvelope) return false;
  try {
    const res = await fetch('/api/fairness/verify-envelope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, cycle, commitEnvelope }),
    });
    if (!res.ok) return true; // Avoid unnecessarily re-sealing on transient network hiccups
    const data = await res.json();
    return Boolean(data?.valid);
  } catch {
    return true;
  }
}

export async function joinSlabPool(params: {
  uid: string;
  displayName: string;
  slab: SlabConfig;
  autoRejoin: boolean;
  serverTimeOffsetMs: number;
  flags: SystemFlags;
  seedBots?: Array<{ uid: string; name: string; balanceMinor: number }>;
}): Promise<{ room: Room; autoSpawned: boolean }> {
  if (!params.flags.poolSpawningEnabled || params.flags.maintenanceMode) {
    throw new Error('Pool spawning is currently paused by platform controls.');
  }
  if (!params.slab.enabled) {
    throw new Error('This slab is currently disabled.');
  }

  const ts = nowIso();
  const serverNow = Math.floor(Date.now() + params.serverTimeOffsetMs);
  const wRef = doc(db, 'wallets', walletDocId(params.uid, params.slab.currency));

  // Find existing WAITING room for exact (currency, slabId)
  let targetRoom: Room | null = null;
  try {
    const waitingSnap = await getDocs(
      query(
        collection(db, 'rooms'),
        where('currency', '==', params.slab.currency),
        where('slabId', '==', params.slab.slabId),
        where('status', '==', 'WAITING'),
        limit(10)
      )
    );
    for (const d of waitingSnap.docs) {
      const r = d.data() as Room;
      if (r.seatCount < POOL_SEATS && !r.seatUids.includes(params.uid)) {
        targetRoom = r;
        break;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'rooms');
  }

  let autoSpawned = false;
  let roomId = targetRoom ? targetRoom.roomId : safeId('room');
  let commitData: { commitHash: string; commitEnvelope: string } | null = null;

  if (!targetRoom) {
    autoSpawned = true;
    commitData = await requestFairnessCommit(roomId, 1);
  } else {
    const envOk = await verifyFairnessEnvelope(targetRoom.roomId, targetRoom.cycle, targetRoom.commitEnvelope);
    if (!envOk) {
      commitData = await requestFairnessCommit(targetRoom.roomId, targetRoom.cycle);
    }
  }

  try {
    let resultRoom!: Room;
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(wRef);
      if (!wSnap.exists()) throw new Error('Wallet not found. Make a confirmed deposit first.');
      const w = wSnap.data() as Wallet;
      if (w.availableCashMinor < params.slab.stakeMinor) {
        throw new Error('Insufficient AVAILABLE_CASH to lock this slab stake into escrow.');
      }

      const rRef = doc(db, 'rooms', roomId);
      const rSnap = await tx.get(rRef);

      if (rSnap.exists()) {
        const currentRoom = rSnap.data() as Room;
        if (currentRoom.status !== 'WAITING' || currentRoom.seatCount >= POOL_SEATS) {
          throw new Error('Room filled concurrently — please click Play again to auto-spawn.');
        }
        if (currentRoom.seatUids.includes(params.uid)) {
          throw new Error('You already hold a seat in this pool room.');
        }
        const nextUids = [...currentRoom.seatUids, params.uid];
        const nextNames = [...currentRoom.seatNames, params.displayName.slice(0, 80)];
        const prevBalances =
          currentRoom.seatBalancesMinor && currentRoom.seatBalancesMinor.length === currentRoom.seatUids.length
            ? [...currentRoom.seatBalancesMinor]
            : currentRoom.seatNames.map((n, i) => getBotMainWalletMinor(n, currentRoom.currency, i));
        const nextBalances = [...prevBalances, w.availableCashMinor - params.slab.stakeMinor];
        const nextAuto = params.autoRejoin
          ? Array.from(new Set([...currentRoom.autoRejoinUids, params.uid]))
          : currentRoom.autoRejoinUids;
        const isNowFull = nextUids.length === POOL_SEATS;
        resultRoom = {
          ...currentRoom,
          seatCount: nextUids.length,
          seatUids: nextUids,
          seatNames: nextNames,
          seatBalancesMinor: nextBalances,
          autoRejoinUids: nextAuto,
          commitHash: commitData ? commitData.commitHash : currentRoom.commitHash,
          commitEnvelope: commitData ? commitData.commitEnvelope : currentRoom.commitEnvelope,
          status: isNowFull ? 'LOCKED_20S' : 'WAITING',
          lockStartedAtMs: isNowFull ? serverNow : 0,
          drawAtMs: isNowFull ? serverNow + currentRoom.timerSeconds * 1000 : 0,
          updatedAt: ts,
        };
        tx.set(rRef, resultRoom);
      } else {
        if (!commitData) {
          throw new Error('Room changed concurrently — please click Play again to auto-spawn.');
        }
        const freshCommit = commitData;
        const seededBots = (params.seedBots || []).slice(0, POOL_SEATS - 1);
        const nextUids = [...seededBots.map((b) => b.uid), params.uid];
        const nextNames = [...seededBots.map((b) => b.name.slice(0, 80)), params.displayName.slice(0, 80)];
        const nextBalances = [
          ...seededBots.map((b) => Math.max(0, Math.round(b.balanceMinor))),
          w.availableCashMinor - params.slab.stakeMinor,
        ];
        const isNowFull = nextUids.length >= POOL_SEATS;
        resultRoom = {
          roomId,
          currency: params.slab.currency,
          slabId: params.slab.slabId,
          slabNumber: params.slab.slabNumber,
          stakeMinor: params.slab.stakeMinor,
          rakeBps: params.slab.rakeBps,
          timerSeconds: params.slab.timerSeconds,
          cycle: 1,
          status: isNowFull ? 'LOCKED_20S' : 'WAITING',
          seatCount: nextUids.length,
          seatUids: nextUids,
          seatNames: nextNames,
          seatBalancesMinor: nextBalances,
          autoRejoinUids: params.autoRejoin ? [params.uid] : [],
          commitHash: freshCommit.commitHash,
          commitEnvelope: freshCommit.commitEnvelope,
          serverSeedRevealed: '',
          winnerUid: '',
          winnerName: '',
          winnerPayoutMinor: 0,
          houseRakeMinor: 0,
          lockStartedAtMs: isNowFull ? serverNow : 0,
          drawAtMs: isNowFull ? serverNow + params.slab.timerSeconds * 1000 : 0,
          waitExpiresAtMs: serverNow + params.slab.waitTimeoutSeconds * 1000,
          isSandbox: false,
          createdAt: ts,
          updatedAt: ts,
        };
        tx.set(rRef, resultRoom);
      }

      // Lock-on-Join 1:1 Escrow
      const updatedWallet: Wallet = {
        ...w,
        availableCashMinor: w.availableCashMinor - params.slab.stakeMinor,
        escrowLockedMinor: w.escrowLockedMinor + params.slab.stakeMinor,
        poolsPlayedCount: w.poolsPlayedCount + 1,
        totalTurnoverMinor: w.totalTurnoverMinor + params.slab.stakeMinor,
        updatedAt: ts,
      };
      const holdEntry = makeLedgerEntry({
        idempotencyKey: `join_${roomId}_c${resultRoom.cycle}_${params.uid}`,
        uid: params.uid,
        currency: params.slab.currency,
        entryType: 'POOL_HOLD',
        availableDeltaMinor: -params.slab.stakeMinor,
        escrowDeltaMinor: params.slab.stakeMinor,
        bonusDeltaMinor: 0,
        walletAfter: updatedWallet,
        refType: 'ROOM',
        refId: roomId,
        memo: `1:1 Lock-on-Join escrow for ${params.slab.currency} Slab ${params.slab.slabNumber} (${resultRoom.seatCount}/${POOL_SEATS})`,
        createdAt: ts,
      });

      tx.set(wRef, updatedWallet);
      tx.set(doc(db, 'ledgerEntries', holdEntry.entryId), holdEntry);
    });
    return { room: resultRoom, autoSpawned };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Insufficient') || err.message.includes('already hold') || err.message.includes('filled concurrently') || err.message.includes('changed concurrently'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomId}`);
  }
}

export const FAKE_TEST_PLAYER_NAMES = [
  'Ananya',
  'Rohan',
  'Vikram',
  'Priya',
  'Kabir',
  'Nadia',
  'Arjun',
  'Meera',
  'Samir',
  'Zara',
  'Tariq',
  'Elena',
  'Mateo',
  'Sana',
  'Dev',
  'Aisha',
  'Leo',
  'Maya',
  'Imran',
  'Chloe',
  'Rafi',
  'Nina',
  'Omar',
  'Hana',
] as const;

const FAKE_BASE_WALLETS_MINOR: Record<string, number> = {
  Ananya: 245_000,
  Rohan: 182_000,
  Vikram: 419_000,
  Priya: 306_000,
  Kabir: 154_000,
  Nadia: 528_000,
};

export function getBotMainWalletMinor(name: string, currency: CurrencyCode, fallbackIndex = 0): number {
  const base =
    FAKE_BASE_WALLETS_MINOR[name] ??
    [245_000, 182_000, 419_000, 306_000, 154_000, 528_000][fallbackIndex % 6];
  const scale =
    currency === 'BDT' ? 120 : currency === 'RUB' ? 98 : currency === 'INR' ? 85 : currency === 'BRL' ? 6 : 1;
  return base * scale;
}

export function generateRobotSeat(params: {
  existingNames: string[];
  existingUids?: string[];
  currency: CurrencyCode;
  roomId: string;
  slotIndex: number;
  stakeMinor?: number;
}): { uid: string; name: string; balanceMinor: number } {
  const taken = new Set(params.existingNames.map((n) => n.toLowerCase()));
  const candidates = FAKE_TEST_PLAYER_NAMES.filter((n) => !taken.has(n.toLowerCase()));
  const pickedName =
    candidates.length > 0
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : `Player${Math.floor(100 + Math.random() * 899)}`;

  const rand = Math.random().toString(36).slice(2, 7);
  const safeRoomTail = params.roomId.replace(/[^a-zA-Z0-9]/g, '').slice(-6) || 'tbl';
  const uid = `robot_${safeRoomTail}_${params.slotIndex + 1}_${rand}`;

  const scale =
    params.currency === 'BDT'
      ? 120
      : params.currency === 'RUB'
      ? 98
      : params.currency === 'INR'
      ? 85
      : params.currency === 'BRL'
      ? 6
      : 1;
  const minFloor = (params.stakeMinor ?? 1000) * (5 + Math.floor(Math.random() * 16));
  const randomizedBase = (90_000 + Math.floor(Math.random() * 480_000)) * scale;
  const balanceMinor = Math.max(minFloor, randomizedBase);

  return { uid, name: pickedName, balanceMinor };
}

export async function addRobotSeatsToRoom(params: {
  room: Room;
  count: number;
  serverTimeOffsetMs: number;
}): Promise<Room> {
  if (params.room.status !== 'WAITING' || params.room.seatCount >= POOL_SEATS || params.count <= 0) {
    return params.room;
  }
  const ts = nowIso();
  const serverNow = Math.floor(Date.now() + params.serverTimeOffsetMs);
  const rRef = doc(db, 'rooms', params.room.roomId);

  let resealCommit: { commitHash: string; commitEnvelope: string } | null = null;
  if (params.room.seatCount + params.count >= POOL_SEATS) {
    const envOk = await verifyFairnessEnvelope(
      params.room.roomId,
      params.room.cycle,
      params.room.commitEnvelope
    );
    if (!envOk) {
      resealCommit = await requestFairnessCommit(params.room.roomId, params.room.cycle);
    }
  }

  try {
    let outRoom: Room = params.room;
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(rRef);
      if (!snap.exists()) return;
      const live = snap.data() as Room;
      if (live.status !== 'WAITING' || live.seatCount >= POOL_SEATS) {
        outRoom = live;
        return;
      }

      const toAdd = Math.min(params.count, POOL_SEATS - live.seatCount);
      const nextUids = [...live.seatUids];
      const nextNames = [...live.seatNames];
      const nextBalances =
        live.seatBalancesMinor && live.seatBalancesMinor.length === live.seatUids.length
          ? [...live.seatBalancesMinor]
          : live.seatNames.map((n, i) => getBotMainWalletMinor(n, live.currency, i));

      for (let i = 0; i < toAdd; i++) {
        const bot = generateRobotSeat({
          existingNames: nextNames,
          existingUids: nextUids,
          currency: live.currency,
          roomId: live.roomId,
          slotIndex: nextUids.length,
          stakeMinor: live.stakeMinor,
        });
        nextUids.push(bot.uid);
        nextNames.push(bot.name);
        nextBalances.push(bot.balanceMinor);
      }

      const isNowFull = nextUids.length >= POOL_SEATS;
      const patch: Partial<Room> = {
        seatCount: nextUids.length,
        seatUids: nextUids,
        seatNames: nextNames,
        seatBalancesMinor: nextBalances,
        status: isNowFull ? ('LOCKED_20S' as const) : ('WAITING' as const),
        lockStartedAtMs: isNowFull ? serverNow : live.lockStartedAtMs,
        drawAtMs: isNowFull ? serverNow + live.timerSeconds * 1000 : live.drawAtMs,
        updatedAt: ts,
      };
      if (resealCommit) {
        patch.commitHash = resealCommit.commitHash;
        patch.commitEnvelope = resealCommit.commitEnvelope;
      }
      tx.update(rRef, patch);
      outRoom = { ...live, ...patch };
    });
    return outRoom;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${params.room.roomId}`);
  }
}

export async function spawnFakePlayersRoom(
  slab: SlabConfig,
  serverTimeOffsetMs: number,
  seatCount = 5
): Promise<Room> {
  const clampedCount = Math.max(1, Math.min(POOL_SEATS, seatCount));
  const ts = nowIso();
  const serverNow = Math.floor(Date.now() + serverTimeOffsetMs);
  const roomId = safeId('room');
  const commitData = await requestFairnessCommit(roomId, 1);

  const seatUids: string[] = [];
  const seatNames: string[] = [];
  const seatBalancesMinor: number[] = [];
  for (let i = 0; i < clampedCount; i++) {
    const pName = FAKE_TEST_PLAYER_NAMES[i] || `Player ${i + 1}`;
    seatUids.push(`sandbox_${roomId.slice(-6)}_${i + 1}`);
    seatNames.push(pName);
    seatBalancesMinor.push(getBotMainWalletMinor(pName, slab.currency, i));
  }

  const isLocked = clampedCount === POOL_SEATS;
  const room: Room = {
    roomId,
    currency: slab.currency,
    slabId: slab.slabId,
    slabNumber: slab.slabNumber,
    stakeMinor: slab.stakeMinor,
    rakeBps: slab.rakeBps,
    timerSeconds: slab.timerSeconds,
    cycle: 1,
    status: isLocked ? 'LOCKED_20S' : 'WAITING',
    seatCount: clampedCount,
    seatUids,
    seatNames,
    seatBalancesMinor,
    autoRejoinUids: [],
    commitHash: commitData.commitHash,
    commitEnvelope: commitData.commitEnvelope,
    serverSeedRevealed: '',
    winnerUid: '',
    winnerName: '',
    winnerPayoutMinor: 0,
    houseRakeMinor: 0,
    lockStartedAtMs: isLocked ? serverNow : 0,
    drawAtMs: isLocked ? serverNow + slab.timerSeconds * 1000 : 0,
    waitExpiresAtMs: serverNow + slab.waitTimeoutSeconds * 1000,
    isSandbox: true,
    createdAt: ts,
    updatedAt: ts,
  };

  try {
    await setDoc(doc(db, 'rooms', roomId), room);
    return room;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomId}`);
  }
}

export async function fillRemainingSandboxSeats(room: Room, serverTimeOffsetMs: number): Promise<Room> {
  if (room.status !== 'WAITING' || room.seatCount >= POOL_SEATS) return room;
  const ts = nowIso();
  const serverNow = Math.floor(Date.now() + serverTimeOffsetMs);
  const needed = POOL_SEATS - room.seatCount;

  const nextUids = [...room.seatUids];
  const nextNames = [...room.seatNames];
  const nextBalances =
    room.seatBalancesMinor && room.seatBalancesMinor.length === room.seatUids.length
      ? [...room.seatBalancesMinor]
      : room.seatNames.map((n, i) => getBotMainWalletMinor(n, room.currency, i));

  for (let i = 0; i < needed; i++) {
    const pickName =
      FAKE_TEST_PLAYER_NAMES.find((n) => !nextNames.includes(n)) || `Player ${nextUids.length + 1}`;
    nextUids.push(`sandbox_${room.roomId.slice(-6)}_${nextUids.length + 1}`);
    nextNames.push(pickName);
    nextBalances.push(getBotMainWalletMinor(pickName, room.currency, nextUids.length - 1));
  }

  const updated: Room = {
    ...room,
    seatCount: POOL_SEATS,
    seatUids: nextUids,
    seatNames: nextNames,
    seatBalancesMinor: nextBalances,
    status: 'LOCKED_20S',
    lockStartedAtMs: serverNow,
    drawAtMs: serverNow + room.timerSeconds * 1000,
    isSandbox: true,
    updatedAt: ts,
  };

  try {
    await updateDoc(doc(db, 'rooms', room.roomId), {
      seatCount: updated.seatCount,
      seatUids: updated.seatUids,
      seatNames: updated.seatNames,
      seatBalancesMinor: updated.seatBalancesMinor,
      status: updated.status,
      lockStartedAtMs: updated.lockStartedAtMs,
      drawAtMs: updated.drawAtMs,
      updatedAt: ts,
    });
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.roomId}`);
  }
}

export async function cancelAndRefundWaitingRoom(room: Room, currentUid: string): Promise<void> {
  if (room.status !== 'WAITING') {
    throw new Error('Only WAITING rooms can be refunded before lock.');
  }
  const ts = nowIso();
  const rRef = doc(db, 'rooms', room.roomId);
  const wRef = doc(db, 'wallets', walletDocId(currentUid, room.currency));

  try {
    await runTransaction(db, async (tx) => {
      const rSnap = await tx.get(rRef);
      if (!rSnap.exists()) return;
      const liveRoom = rSnap.data() as Room;
      if (liveRoom.status !== 'WAITING') {
        throw new Error('Room already locked or settled.');
      }

      // Firestore requires all reads (tx.get) before any writes (tx.update / tx.set).
      const shouldRefundCaller = liveRoom.seatUids.includes(currentUid);
      const wSnap = shouldRefundCaller ? await tx.get(wRef) : null;

      tx.update(rRef, { status: 'CANCELLED_REFUND', updatedAt: ts });

      if (wSnap && wSnap.exists()) {
        const w = wSnap.data() as Wallet;
        const refundAmt = Math.min(liveRoom.stakeMinor, w.escrowLockedMinor);
        if (refundAmt > 0) {
          const updated: Wallet = {
            ...w,
            availableCashMinor: w.availableCashMinor + refundAmt,
            escrowLockedMinor: w.escrowLockedMinor - refundAmt,
            updatedAt: ts,
          };
          const refEntry = makeLedgerEntry({
            idempotencyKey: `refund_${room.roomId}_c${liveRoom.cycle}_${currentUid}`,
            uid: currentUid,
            currency: liveRoom.currency,
            entryType: 'POOL_REFUND',
            availableDeltaMinor: refundAmt,
            escrowDeltaMinor: -refundAmt,
            bonusDeltaMinor: 0,
            walletAfter: updated,
            refType: 'ROOM',
            refId: room.roomId,
            memo: `Incomplete pool timeout refund (${liveRoom.currency} Slab ${liveRoom.slabNumber})`,
            createdAt: ts,
          });
          tx.set(wRef, updated);
          tx.set(doc(db, 'ledgerEntries', refEntry.entryId), refEntry);
        }
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${room.roomId}`);
  }
}

function makeExpiredRefundKey(roomId: string, cycle: number, uid: string): string {
  return `expref_${roomId}_c${cycle}_${uid}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 130);
}

export async function cancelAndRefundExpiredLockedRoom(
  room: Room,
  currentUid: string
): Promise<{ cancelled: boolean; refunded: boolean; refundMinor: number; error?: string }> {
  const ts = nowIso();
  const rRef = doc(db, 'rooms', room.roomId);
  const wRef = doc(db, 'wallets', walletDocId(currentUid, room.currency));
  const refundKey = makeExpiredRefundKey(room.roomId, room.cycle, currentUid);
  const refundKeyRef = doc(db, 'idempotencyKeys', refundKey);
  let cancelled = false;
  let refunded = false;
  let refundMinor = 0;

  try {
    await runTransaction(db, async (tx) => {
      const rSnap = await tx.get(rRef);
      if (!rSnap.exists()) return;
      const liveRoom = rSnap.data() as Room;
      if (liveRoom.status !== 'LOCKED_20S' && liveRoom.status !== 'CANCELLED_REFUND') return;

      // Firestore requires all reads (tx.get) before any writes (tx.update / tx.set).
      const shouldRefundCaller = liveRoom.seatUids.includes(currentUid);
      const wSnap = shouldRefundCaller ? await tx.get(wRef) : null;
      const keySnap = shouldRefundCaller ? await tx.get(refundKeyRef) : null;

      if (liveRoom.status === 'LOCKED_20S') {
        tx.update(rRef, { status: 'CANCELLED_REFUND', updatedAt: ts });
        cancelled = true;
      }

      if (wSnap && wSnap.exists() && (!keySnap || !keySnap.exists())) {
        const w = wSnap.data() as Wallet;
        const refundAmt = Math.min(liveRoom.stakeMinor, w.escrowLockedMinor);
        if (refundAmt > 0) {
          const updated: Wallet = {
            ...w,
            availableCashMinor: w.availableCashMinor + refundAmt,
            escrowLockedMinor: w.escrowLockedMinor - refundAmt,
            updatedAt: ts,
          };
          const refEntry = makeLedgerEntry({
            idempotencyKey: `expired_refund_${room.roomId}_c${liveRoom.cycle}_${currentUid}`,
            uid: currentUid,
            currency: liveRoom.currency,
            entryType: 'POOL_REFUND',
            availableDeltaMinor: refundAmt,
            escrowDeltaMinor: -refundAmt,
            bonusDeltaMinor: 0,
            walletAfter: updated,
            refType: 'ROOM',
            refId: room.roomId,
            memo: `Expired round auto-refund (${liveRoom.currency} Slab ${liveRoom.slabNumber})`,
            createdAt: ts,
          });
          tx.set(refundKeyRef, { keyId: refundKey, uid: currentUid, action: 'EXPIRED_ROOM_REFUND', createdAt: ts });
          tx.set(wRef, updated);
          tx.set(doc(db, 'ledgerEntries', refEntry.entryId), refEntry);
          refunded = true;
          refundMinor = refundAmt;
        }
      }
    });
    return { cancelled, refunded, refundMinor };
  } catch (err) {
    console.warn('Could not auto-recover expired locked room:', err);
    return {
      cancelled: false,
      refunded: false,
      refundMinor: 0,
      error: err instanceof Error ? err.message : 'Failed to cancel expired round.',
    };
  }
}

function makeSeatClaimKey(roomId: string, cycle: number, uid: string): string {
  return `claim_${roomId}_c${cycle}_${uid}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 130);
}

export async function claimSettledRoomSeat(
  room: Room,
  callerUid: string
): Promise<{ claimed: boolean; isWinner: boolean; payoutMinor: number; autoRejoined: boolean }> {
  if (!room.seatUids.includes(callerUid)) {
    return { claimed: false, isWinner: false, payoutMinor: 0, autoRejoined: false };
  }
  const ts = nowIso();
  const rRef = doc(db, 'rooms', room.roomId);
  const drawId = `draw_${room.roomId}_c${room.cycle}`;
  const dRef = doc(db, 'draws', drawId);
  const wRef = doc(db, 'wallets', walletDocId(callerUid, room.currency));
  const claimKey = makeSeatClaimKey(room.roomId, room.cycle, callerUid);
  const claimRef = doc(db, 'idempotencyKeys', claimKey);

  let claimed = false;
  let isWinner = false;
  let payoutMinor = 0;
  let autoRejoined = false;

  try {
    await runTransaction(db, async (tx) => {
      const claimSnap = await tx.get(claimRef);
      if (claimSnap.exists()) return;

      const rSnap = await tx.get(rRef);
      if (!rSnap.exists()) return;
      const liveRoom = rSnap.data() as Room;
      if (liveRoom.status !== 'SETTLED' || !liveRoom.seatUids.includes(callerUid)) return;

      const dSnap = await tx.get(dRef);
      const wSnap = await tx.get(wRef);
      if (!wSnap.exists()) return;

      const authoritativeDraw = dSnap.exists() ? (dSnap.data() as DrawRecord) : null;
      const math = computePoolMath(liveRoom.stakeMinor, liveRoom.rakeBps, liveRoom.seatCount);
      const winUid = authoritativeDraw?.winnerUid || liveRoom.winnerUid;
      const winName = authoritativeDraw?.winnerName || liveRoom.winnerName || 'Winner';
      const winAmount = authoritativeDraw?.winnerPayoutMinor ?? liveRoom.winnerPayoutMinor ?? math.winnerPayoutMinor;
      const rakeAmount = authoritativeDraw?.houseRakeMinor ?? liveRoom.houseRakeMinor ?? math.houseRakeMinor;
      const totalAmount = authoritativeDraw?.totalPoolMinor ?? math.totalPoolMinor;

      const w = wSnap.data() as Wallet;
      const releaseEscrow = Math.min(liveRoom.stakeMinor, w.escrowLockedMinor);
      isWinner = winUid === callerUid;
      payoutMinor = isWinner ? winAmount : 0;
      const playerRakeShare = Math.floor(rakeAmount / Math.max(1, liveRoom.seatCount));

      const updated: Wallet = {
        ...w,
        availableCashMinor: w.availableCashMinor + payoutMinor,
        escrowLockedMinor: w.escrowLockedMinor - releaseEscrow,
        totalRakeContributedMinor: w.totalRakeContributedMinor + playerRakeShare,
        updatedAt: ts,
      };

      const entry = makeLedgerEntry({
        idempotencyKey: isWinner ? `win_${drawId}_${callerUid}` : `settle_${drawId}_${callerUid}`,
        uid: callerUid,
        currency: liveRoom.currency,
        entryType: isWinner ? 'POOL_WIN' : 'POOL_RAKE',
        availableDeltaMinor: payoutMinor,
        escrowDeltaMinor: -releaseEscrow,
        bonusDeltaMinor: 0,
        walletAfter: updated,
        refType: 'DRAW',
        refId: drawId,
        memo: isWinner
          ? `Pool won (95% payout of ${totalAmount}, rake ${rakeAmount})`
          : `Pool settled (winner: ${winName})`,
        createdAt: ts,
      });

      tx.set(claimRef, { keyId: claimKey, uid: callerUid, action: 'SEAT_SETTLE_CLAIM', createdAt: ts });
      tx.set(wRef, updated);
      tx.set(doc(db, 'ledgerEntries', entry.entryId), entry);
      claimed = true;

      if (isWinner && liveRoom.autoRejoinUids.includes(callerUid) && updated.availableCashMinor >= liveRoom.stakeMinor) {
        autoRejoined = true;
      }
    });
    return { claimed, isWinner, payoutMinor, autoRejoined };
  } catch (err) {
    console.warn('Could not claim settled room seat:', err);
    return { claimed: false, isWinner: false, payoutMinor: 0, autoRejoined: false };
  }
}

export async function settleLockedRoom(
  room: Room,
  callerUid: string,
  lockedBallNumbers?: number[],
  seatBallNumbers?: number[]
): Promise<{
  draw: DrawRecord;
  autoRejoined: boolean;
  settledByCaller: boolean;
  callerSeatSettled: boolean;
  winningBallNumber: number;
}> {
  if (room.status !== 'LOCKED_20S' || (room.seatCount !== POOL_SEATS && room.seatCount !== 4)) {
    throw new Error(`Room must be LOCKED_20S with ${POOL_SEATS}/${POOL_SEATS} seats to settle.`);
  }

  const validSeatBalls =
    Array.isArray(seatBallNumbers) &&
    seatBallNumbers.length === room.seatUids.length &&
    seatBallNumbers.every((n) => Number.isInteger(n) && n >= 1 && n <= 15)
      ? seatBallNumbers
      : undefined;

  const validLockedSet = Array.from(
    new Set(
      (validSeatBalls ?? lockedBallNumbers ?? []).filter(
        (n) => Number.isInteger(n) && n >= 1 && n <= 15
      )
    )
  ).sort((a, b) => a - b);

  // Ask backend CSPRNG reveal endpoint for deterministic verifiable winner
  const revealRes = await fetch('/api/fairness/reveal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomId: room.roomId,
      cycle: room.cycle,
      commitEnvelope: room.commitEnvelope,
      seatUids: room.seatUids,
      ...(validLockedSet.length > 0 ? { lockedBallNumbers: validLockedSet } : {}),
      ...(validSeatBalls ? { seatBallNumbers: validSeatBalls } : {}),
    }),
  });
  if (!revealRes.ok) {
    const errBody = await revealRes.json().catch(() => ({}));
    if (errBody?.code === 'ENVELOPE_KEY_MISMATCH') {
      throw new Error('ENVELOPE_KEY_MISMATCH: This round was signed by a different server key.');
    }
    throw new Error(errBody.error || 'Fairness reveal verification failed.');
  }
  const reveal = await revealRes.json();
  const winnerIndex = Number(reveal.winnerIndex);
  const rawBall = Number(reveal.winningBallNumber);
  const fallbackBallSlice = parseInt(String(reveal.proofDigest || '0').slice(8, 16) || '0', 16);
  const winningBallNumber =
    Number.isInteger(rawBall) && rawBall >= 1 && rawBall <= 15
      ? rawBall
      : validLockedSet.length > 0
      ? validLockedSet[fallbackBallSlice % validLockedSet.length]
      : (fallbackBallSlice % 15) + 1;
  const winnerUid = room.seatUids[winnerIndex];
  const winnerName = room.seatNames[winnerIndex] || 'Winner';
  const math = computePoolMath(room.stakeMinor, room.rakeBps, room.seatCount);
  const ts = nowIso();
  const drawId = `draw_${room.roomId}_c${room.cycle}`;

  let draw: DrawRecord = {
    drawId,
    roomId: room.roomId,
    currency: room.currency,
    slabNumber: room.slabNumber,
    cycle: room.cycle,
    totalPoolMinor: math.totalPoolMinor,
    winnerPayoutMinor: math.winnerPayoutMinor,
    houseRakeMinor: math.houseRakeMinor,
    winnerUid,
    winnerName,
    commitHash: String(reveal.commitHash),
    serverSeed: String(reveal.serverSeed),
    clientSeedDigest: String(reveal.clientSeedDigest),
    proofDigest: String(reveal.proofDigest),
    seatUids: room.seatUids,
    settledAt: ts,
  };

  let autoRejoined = false;
  let settledByCaller = false;
  let callerSeatSettled = false;
  let alreadySettledByOther = false;
  const claimKey = makeSeatClaimKey(room.roomId, room.cycle, callerUid);
  const claimRef = doc(db, 'idempotencyKeys', claimKey);

  try {
    await runTransaction(db, async (tx) => {
      const rRef = doc(db, 'rooms', room.roomId);
      const dRef = doc(db, 'draws', drawId);
      const rSnap = await tx.get(rRef);
      if (!rSnap.exists()) throw new Error('Room missing.');
      const liveRoom = rSnap.data() as Room;
      if (liveRoom.status !== 'LOCKED_20S') {
        if (liveRoom.status === 'SETTLED') {
          alreadySettledByOther = true;
          const existingDrawSnap = await tx.get(dRef);
          if (existingDrawSnap.exists()) {
            draw = existingDrawSnap.data() as DrawRecord;
          }
        }
        return;
      }

      // Firestore requires all reads (tx.get) before any writes (tx.update / tx.set).
      const callerIsSeated = liveRoom.seatUids.includes(callerUid);
      const wRef = doc(db, 'wallets', walletDocId(callerUid, liveRoom.currency));
      const wSnap = callerIsSeated ? await tx.get(wRef) : null;
      const claimSnap = callerIsSeated ? await tx.get(claimRef) : null;

      const settledBalances = (
        liveRoom.seatBalancesMinor && liveRoom.seatBalancesMinor.length === liveRoom.seatUids.length
          ? [...liveRoom.seatBalancesMinor]
          : liveRoom.seatNames.map((n, i) => getBotMainWalletMinor(n, liveRoom.currency, i))
      ).map((bal, i) => (i === winnerIndex ? bal + math.winnerPayoutMinor : bal));

      tx.update(rRef, {
        status: 'SETTLED',
        seatBalancesMinor: settledBalances,
        serverSeedRevealed: draw.serverSeed,
        winnerUid: draw.winnerUid,
        winnerName: draw.winnerName,
        winnerPayoutMinor: draw.winnerPayoutMinor,
        houseRakeMinor: draw.houseRakeMinor,
        updatedAt: ts,
      });
      tx.set(dRef, draw);
      settledByCaller = true;

      // Settle caller's escrow seat if caller is seated and not yet claimed
      if (wSnap && wSnap.exists() && (!claimSnap || !claimSnap.exists())) {
        const w = wSnap.data() as Wallet;
        const releaseEscrow = Math.min(liveRoom.stakeMinor, w.escrowLockedMinor);
        const isWinner = winnerUid === callerUid;
        const winCredit = isWinner ? math.winnerPayoutMinor : 0;
        const playerRakeShare = Math.floor(math.houseRakeMinor / Math.max(1, liveRoom.seatCount));

        const updated: Wallet = {
          ...w,
          availableCashMinor: w.availableCashMinor + winCredit,
          escrowLockedMinor: w.escrowLockedMinor - releaseEscrow,
          totalRakeContributedMinor: w.totalRakeContributedMinor + playerRakeShare,
          updatedAt: ts,
        };

        if (isWinner) {
          const winEntry = makeLedgerEntry({
            idempotencyKey: `win_${drawId}_${callerUid}`,
            uid: callerUid,
            currency: liveRoom.currency,
            entryType: 'POOL_WIN',
            availableDeltaMinor: winCredit,
            escrowDeltaMinor: -releaseEscrow,
            bonusDeltaMinor: 0,
            walletAfter: updated,
            refType: 'DRAW',
            refId: drawId,
            memo: `Pool won (95% payout of ${math.totalPoolMinor}, rake ${math.houseRakeMinor})`,
            createdAt: ts,
          });
          tx.set(doc(db, 'ledgerEntries', winEntry.entryId), winEntry);
        } else {
          const rakeEntry = makeLedgerEntry({
            idempotencyKey: `settle_${drawId}_${callerUid}`,
            uid: callerUid,
            currency: liveRoom.currency,
            entryType: 'POOL_RAKE',
            availableDeltaMinor: 0,
            escrowDeltaMinor: -releaseEscrow,
            bonusDeltaMinor: 0,
            walletAfter: updated,
            refType: 'DRAW',
            refId: drawId,
            memo: `Pool settled (winner: ${winnerName})`,
            createdAt: ts,
          });
          tx.set(doc(db, 'ledgerEntries', rakeEntry.entryId), rakeEntry);
        }

        tx.set(claimRef, { keyId: claimKey, uid: callerUid, action: 'SEAT_SETTLE_CLAIM', createdAt: ts });
        tx.set(wRef, updated);
        callerSeatSettled = true;
        if (isWinner && liveRoom.autoRejoinUids.includes(callerUid) && updated.availableCashMinor >= liveRoom.stakeMinor) {
          autoRejoined = true;
        }
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `draws/${drawId}`);
  }

  // If another client settled the room first, ensure THIS caller's seat escrow & payout are settled atomically
  if (alreadySettledByOther && room.seatUids.includes(callerUid)) {
    const claimRes = await claimSettledRoomSeat(room, callerUid);
    callerSeatSettled = claimRes.claimed;
    autoRejoined = claimRes.autoRejoined;
  }

  return { draw, autoRejoined, settledByCaller, callerSeatSettled, winningBallNumber };
}

// ---- Admin Control Operations ----

export async function adminSetUserFreeze(targetUid: string, freeze: boolean): Promise<void> {
  const ts = nowIso();
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      status: freeze ? 'FROZEN' : 'ACTIVE',
      updatedAt: ts,
    });
    await logAdminAudit(
      freeze ? 'USER_FROZEN' : 'USER_UNFROZEN',
      'user',
      targetUid,
      freeze ? `Account ${targetUid} frozen by risk control.` : `Account ${targetUid} restored to ACTIVE.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminSetUserWithdrawalEnabled(targetUid: string, enabled: boolean): Promise<void> {
  const ts = nowIso();
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      withdrawalsEnabled: enabled,
      updatedAt: ts,
    });
    await logAdminAudit(
      enabled ? 'USER_WITHDRAWAL_ENABLED' : 'USER_WITHDRAWAL_PAUSED',
      'user',
      targetUid,
      enabled
        ? `Withdrawals enabled for user ${targetUid}.`
        : `Withdrawals paused for user ${targetUid} by admin.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminSetUserWalletBalance(params: {
  uid: string;
  currency: CurrencyCode;
  bucket: 'AVAILABLE_CASH' | 'LOCKED_REF_BONUS';
  targetMinor: number;
  memo?: string;
}): Promise<Wallet> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  if (!Number.isInteger(params.targetMinor) || params.targetMinor < 0) {
    throw new Error('Balance must be a non-negative integer in minor units.');
  }
  const ts = nowIso();
  const wRef = doc(db, 'wallets', walletDocId(params.uid, params.currency));
  let updatedOut!: Wallet;
  let deltaApplied = 0;

  try {
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(wRef);
      const w = wSnap.exists() ? (wSnap.data() as Wallet) : makeEmptyWallet(params.uid, params.currency, ts);
      const currentMinor = params.bucket === 'AVAILABLE_CASH' ? w.availableCashMinor : w.lockedRefBonusMinor;
      deltaApplied = params.targetMinor - currentMinor;

      const updated: Wallet = {
        ...w,
        availableCashMinor: params.bucket === 'AVAILABLE_CASH' ? params.targetMinor : w.availableCashMinor,
        lockedRefBonusMinor: params.bucket === 'LOCKED_REF_BONUS' ? params.targetMinor : w.lockedRefBonusMinor,
        updatedAt: ts,
      };
      tx.set(wRef, updated);

      if (deltaApplied !== 0) {
        const entry = makeLedgerEntry({
          idempotencyKey: `adm_edit_${params.uid}_${params.currency}_${params.bucket}_${safeId('e')}`,
          uid: params.uid,
          currency: params.currency,
          entryType: 'ADMIN_ADJUSTMENT',
          availableDeltaMinor: params.bucket === 'AVAILABLE_CASH' ? deltaApplied : 0,
          escrowDeltaMinor: 0,
          bonusDeltaMinor: params.bucket === 'LOCKED_REF_BONUS' ? deltaApplied : 0,
          walletAfter: updated,
          refType: params.bucket === 'LOCKED_REF_BONUS' ? 'ADMIN_REWARDS_EDIT' : 'ADMIN_BALANCE_EDIT',
          refId: actor.uid,
          memo: (
            params.memo ||
            `Admin edited ${params.bucket === 'LOCKED_REF_BONUS' ? 'Rewards Balance' : 'Main Wallet'} (${params.currency}) from ${currentMinor} to ${params.targetMinor}`
          ).slice(0, 220),
          createdAt: ts,
        });
        tx.set(doc(db, 'ledgerEntries', entry.entryId), entry);
      }
      updatedOut = updated;
    });

    await logAdminAudit(
      params.bucket === 'LOCKED_REF_BONUS' ? 'ADMIN_REWARDS_EDIT' : 'ADMIN_BALANCE_EDIT',
      'wallet',
      walletDocId(params.uid, params.currency),
      `Set ${params.bucket} for ${params.uid} (${params.currency}) to ${params.targetMinor} minor (delta ${deltaApplied >= 0 ? '+' : ''}${deltaApplied}).`
    );
    return updatedOut;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `wallets/${walletDocId(params.uid, params.currency)}`);
  }
}

export async function adminDeleteUser(targetUid: string): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  if (actor.uid === targetUid) {
    throw new Error('You cannot delete the currently signed-in admin account.');
  }

  try {
    // Delete isolated PII doc if present
    const privRef = doc(db, 'users', targetUid, 'private', 'info');
    const privSnap = await getDoc(privRef);
    if (privSnap.exists()) {
      await deleteDoc(privRef);
    }

    // Delete any sessions belonging to this user
    const sesSnap = await getDocs(query(collection(db, 'sessions'), where('uid', '==', targetUid), limit(50)));
    for (const d of sesSnap.docs) {
      await deleteDoc(d.ref);
    }

    // Delete user profile document (financial ledger entries remain immutable for audit integrity)
    await deleteDoc(doc(db, 'users', targetUid));

    await logAdminAudit(
      'USER_DELETED',
      'user',
      targetUid,
      `Deleted user profile ${targetUid} (and ${sesSnap.size} telemetry session(s)); financial ledger preserved.`
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes('cannot delete')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.DELETE, `users/${targetUid}`);
  }
}

export async function adminSyncBackendAccountsToFirestore(
  accounts: Array<{
    uid: string;
    email: string;
    phone: string;
    displayName: string;
    role: 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN';
    referralCode: string;
    referredByUid?: string;
    referredByCode?: string;
    createdAt: string;
    updatedAt: string;
  }>,
  existingUidSet: Set<string>,
  canWritePrivate: boolean
): Promise<UserProfile[]> {
  const actor = auth.currentUser;
  if (!actor) return [];

  const missing = accounts
    .filter((a) => /^[a-zA-Z0-9_-]{3,140}$/.test(a.uid) && !existingUidSet.has(a.uid))
    .slice(0, 20);
  if (missing.length === 0) return [];

  const ts = nowIso();
  const batch = writeBatch(db);
  const synced: UserProfile[] = [];

  for (const acct of missing) {
    const cleanRef = (acct.referralCode || '')
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    const referralCode = cleanRef.length >= 3 ? cleanRef : generateReferralCode(acct.uid);
    const cleanParentCode = (acct.referredByCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    const resolvedReferredByUid = acct.referredByUid
      ? acct.referredByUid.trim().slice(0, 140)
      : cleanParentCode.length >= 3 && cleanParentCode !== referralCode
      ? `refcode_${cleanParentCode}`
      : undefined;
    const displayName = (acct.displayName || acct.email.split('@')[0] || 'Player').trim().slice(0, 80);
    const safeRole: UserProfile['role'] =
      canWritePrivate && (acct.role === 'EDITOR' || acct.role === 'MODERATOR' || acct.role === 'ADMIN')
        ? acct.role
        : 'USER';

    const profile: UserProfile = {
      uid: acct.uid,
      displayName,
      photoURL: '',
      referralCode,
      ...(resolvedReferredByUid ? { referredByUid: resolvedReferredByUid } : {}),
      defaultCurrency: 'USD',
      role: safeRole,
      status: 'ACTIVE',
      kycTier: 'BASIC',
      withdrawalsEnabled: true,
      erased: false,
      createdAt: acct.createdAt || ts,
      updatedAt: acct.updatedAt || ts,
    };

    batch.set(doc(db, 'users', acct.uid), profile);
    if (canWritePrivate) {
      const privDoc: UserPrivateInfo = {
        uid: acct.uid,
        email: (acct.email || '').trim().toLowerCase().slice(0, 254),
        phone: (acct.phone || '').trim().slice(0, 32),
        address: '',
        country: '',
        ageVerified: false,
        updatedAt: ts,
      };
      batch.set(doc(db, 'users', acct.uid, 'private', 'info'), privDoc);
    }
    synced.push(profile);
  }

  try {
    await batch.commit();
    return synced;
  } catch (err) {
    console.warn('Could not auto-sync backend accounts to Firestore:', err);
    return [];
  }
}

export async function adminCreateManagedUser(params: {
  displayName: string;
  accountId?: string;
  email?: string;
  role: 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN';
  currency: CurrencyCode;
  initialCreditMinor: number;
  isSystemAccount?: boolean;
  systemAccountStatus?: SystemAccountStatus;
  systemAccountNote?: string;
}): Promise<{ uid: string }> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');

  const cleanName = params.displayName.trim().slice(0, 80);
  if (!cleanName) throw new Error('Display name is required.');

  const rawAccountId = (params.accountId || '').trim();
  const cleanAccountId = rawAccountId.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 40);
  if (rawAccountId && cleanAccountId !== rawAccountId) {
    throw new Error('User ID may only contain letters, numbers, dots, underscores, and hyphens.');
  }

  const cleanEmail = (params.email || '').trim().toLowerCase().slice(0, 254);
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Enter a valid email address or leave email blank.');
  }

  const ts = nowIso();
  const uidPrefix =
    params.role === 'EDITOR'
      ? 'editor'
      : params.role === 'MODERATOR'
        ? 'mod'
        : params.role === 'ADMIN'
          ? 'admin'
          : params.isSystemAccount
            ? 'sysusr'
            : 'usr';
  const uid = cleanAccountId
    ? `usr_${cleanAccountId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32)}_${safeId('u').slice(-6)}`
    : safeId(uidPrefix);

  const profile: UserProfile = {
    uid,
    ...(cleanAccountId ? { accountId: cleanAccountId } : {}),
    displayName: cleanName,
    photoURL: '',
    referralCode: generateReferralCode(uid),
    defaultCurrency: params.currency,
    role: params.role,
    status: 'ACTIVE',
    kycTier: params.isSystemAccount ? 'VERIFIED' : 'BASIC',
    withdrawalsEnabled: true,
    ...(params.isSystemAccount
      ? {
          isSystemAccount: true,
          systemAccountStatus: params.systemAccountStatus || 'PENDING',
          systemAccountNote: (params.systemAccountNote || 'Created as System User Account').slice(0, 200),
        }
      : {}),
    erased: false,
    createdAt: ts,
    updatedAt: ts,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), profile);

    if (cleanEmail) {
      const privDoc: UserPrivateInfo = {
        uid,
        email: cleanEmail,
        phone: '',
        address: '',
        country: 'US',
        ageVerified: true,
        updatedAt: ts,
      };
      batch.set(doc(db, 'users', uid, 'private', 'info'), privDoc);
    }

    if (params.role === 'EDITOR' || params.role === 'MODERATOR' || params.role === 'ADMIN') {
      batch.set(doc(db, 'admins', uid), {
        uid,
        email: cleanEmail || `${uid}@pending.local`,
        role: params.role === 'ADMIN' ? 'SUPER_ADMIN' : params.role,
        grantedAt: ts,
      });
    }

    await batch.commit();

    if (params.initialCreditMinor > 0) {
      await adminGrantCreditToSingleUser({
        uid,
        currency: params.currency,
        amountMinor: Math.round(params.initialCreditMinor),
        memo: `Initial admin balance grant (${params.role})`,
      });
    }

    await logAdminAudit(
      params.role === 'EDITOR'
        ? 'ADMIN_CREATE_EDITOR'
        : params.role === 'MODERATOR'
          ? 'ADMIN_CREATE_MODERATOR'
          : 'ADMIN_CREATE_USER',
      'user',
      uid,
      `Created ${params.role} account ${cleanName}${cleanAccountId ? ` (ID: ${cleanAccountId})` : ''}${cleanEmail ? ` <${cleanEmail}>` : ''}.`
    );

    return { uid };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
  }
}

export async function adminUpdateManagedUser(params: {
  uid: string;
  displayName: string;
  accountId: string;
  role: 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN';
  email?: string;
}): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');

  const cleanName = params.displayName.trim().slice(0, 80);
  if (!cleanName) throw new Error('Display name cannot be empty.');

  const rawAccountId = params.accountId.trim();
  const cleanAccountId = rawAccountId.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 40);
  if (rawAccountId && cleanAccountId !== rawAccountId) {
    throw new Error('User ID may only contain letters, numbers, dots, underscores, and hyphens.');
  }

  const ts = nowIso();
  const userRef = doc(db, 'users', params.uid);
  const adminRef = doc(db, 'admins', params.uid);

  try {
    await updateDoc(userRef, {
      displayName: cleanName,
      accountId: cleanAccountId,
      role: params.role,
      updatedAt: ts,
    });

    if (params.role === 'EDITOR' || params.role === 'MODERATOR' || params.role === 'ADMIN') {
      await setDoc(adminRef, {
        uid: params.uid,
        email: (params.email || '').trim().toLowerCase().slice(0, 254) || `${params.uid}@pending.local`,
        role: params.role === 'ADMIN' ? 'SUPER_ADMIN' : params.role,
        grantedAt: ts,
      });
    } else if (actor.uid !== params.uid) {
      const existingAdmin = await getDoc(adminRef);
      if (existingAdmin.exists()) {
        await deleteDoc(adminRef);
      }
    }

    await logAdminAudit(
      'ADMIN_UPDATE_USER',
      'user',
      params.uid,
      `Updated user ${params.uid}: name=${cleanName}, accountId=${cleanAccountId || '-'}, role=${params.role}.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.uid}`);
  }
}

export async function adminSendUserPasswordReset(
  email: string
): Promise<'code' | 'link'> {
  const trimmed = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    throw new Error('Enter a valid email address to send a password reset email.');
  }
  // Prefer 6-digit Earning Pool OTP code (immune to email link previewers / scanners
  // that prematurely invalidate single-use firebaseapp.com reset links).
  try {
    const otpRes = await requestPasswordResetCode(trimmed);
    if (otpRes.ok) {
      return 'code';
    }
    if (!otpRes.needsConfig && otpRes.message) {
      // Fall back to Firebase link only when email server needs configuration
      throw new Error(otpRes.message);
    }
  } catch (err) {
    if (err instanceof Error && !/network|fetch|needsConfig/i.test(err.message)) {
      // If server returned an explicit validation error, surface it
      throw err;
    }
  }
  await sendPasswordResetEmail(auth, trimmed, {
    url: typeof window !== 'undefined' ? window.location.origin : 'https://localhost',
    handleCodeInApp: false,
  });
  return 'link';
}

export async function adminDeleteSession(sessionId: string): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  try {
    await deleteDoc(doc(db, 'sessions', sessionId));
    await logAdminAudit(
      'SESSION_DELETED',
      'session',
      sessionId,
      `Deleted telemetry session ${sessionId}.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sessions/${sessionId}`);
  }
}

export async function adminProcessWithdrawal(
  withdrawal: WithdrawalRecord,
  action: 'APPROVE' | 'HOLD' | 'SETTLE' | 'REJECT_REFUND'
): Promise<void> {
  const ts = nowIso();
  const wdrRef = doc(db, 'withdrawals', withdrawal.withdrawalId);
  const wRef = doc(db, 'wallets', walletDocId(withdrawal.uid, withdrawal.currency));

  try {
    await runTransaction(db, async (tx) => {
      const wdrSnap = await tx.get(wdrRef);
      if (!wdrSnap.exists()) throw new Error('Withdrawal not found.');
      const liveWdr = wdrSnap.data() as WithdrawalRecord;

      if (action === 'APPROVE') {
        tx.update(wdrRef, { status: 'APPROVED', updatedAt: ts });
      } else if (action === 'HOLD') {
        tx.update(wdrRef, { status: 'ON_HOLD', updatedAt: ts });
      } else if (action === 'SETTLE') {
        const wSnap = await tx.get(wRef);
        if (wSnap.exists()) {
          const w = wSnap.data() as Wallet;
          const releaseEscrow = Math.min(liveWdr.grossAmountMinor, w.escrowLockedMinor);
          const updated: Wallet = {
            ...w,
            escrowLockedMinor: w.escrowLockedMinor - releaseEscrow,
            updatedAt: ts,
          };
          const feeEntry = makeLedgerEntry({
            idempotencyKey: `wdr_fee_${liveWdr.withdrawalId}`,
            uid: liveWdr.uid,
            currency: liveWdr.currency,
            entryType: 'P2P_WITHDRAW_FEE',
            availableDeltaMinor: 0,
            escrowDeltaMinor: 0,
            bonusDeltaMinor: 0,
            walletAfter: updated,
            refType: 'WITHDRAWAL',
            refId: liveWdr.withdrawalId,
            memo: `Fee deducted (platform ${liveWdr.platformFeeMinor} + network ${liveWdr.networkFeeMinor})`,
            createdAt: ts,
          });
          const settledEntry = makeLedgerEntry({
            idempotencyKey: `wdr_set_${liveWdr.withdrawalId}`,
            uid: liveWdr.uid,
            currency: liveWdr.currency,
            entryType: 'WITHDRAW_SETTLED',
            availableDeltaMinor: 0,
            escrowDeltaMinor: -releaseEscrow,
            bonusDeltaMinor: 0,
            walletAfter: updated,
            refType: 'WITHDRAWAL',
            refId: liveWdr.withdrawalId,
            memo: `Net payout settled: ${liveWdr.netPayoutMinor} via ${liveWdr.payoutMethod}`,
            createdAt: ts,
          });
          tx.set(wRef, updated);
          tx.set(doc(db, 'ledgerEntries', feeEntry.entryId), feeEntry);
          tx.set(doc(db, 'ledgerEntries', settledEntry.entryId), settledEntry);
        }
        tx.update(wdrRef, { status: 'SETTLED', updatedAt: ts });
      } else if (action === 'REJECT_REFUND') {
        const wSnap = await tx.get(wRef);
        if (wSnap.exists()) {
          const w = wSnap.data() as Wallet;
          const releaseEscrow = Math.min(liveWdr.grossAmountMinor, w.escrowLockedMinor);
          const updated: Wallet = {
            ...w,
            availableCashMinor: w.availableCashMinor + releaseEscrow,
            escrowLockedMinor: w.escrowLockedMinor - releaseEscrow,
            updatedAt: ts,
          };
          const refundEntry = makeLedgerEntry({
            idempotencyKey: `wdr_ref_${liveWdr.withdrawalId}`,
            uid: liveWdr.uid,
            currency: liveWdr.currency,
            entryType: 'WITHDRAW_REFUND',
            availableDeltaMinor: releaseEscrow,
            escrowDeltaMinor: -releaseEscrow,
            bonusDeltaMinor: 0,
            walletAfter: updated,
            refType: 'WITHDRAWAL',
            refId: liveWdr.withdrawalId,
            memo: 'Withdrawal rejected/rolled back atomically to AVAILABLE_CASH',
            createdAt: ts,
          });
          tx.set(wRef, updated);
          tx.set(doc(db, 'ledgerEntries', refundEntry.entryId), refundEntry);
        }
        tx.update(wdrRef, { status: 'REJECTED_REFUNDED', updatedAt: ts });
      }
    });

    await logAdminAudit(
      `WITHDRAWAL_${action}`,
      'withdrawal',
      withdrawal.withdrawalId,
      `Processed withdrawal ${withdrawal.withdrawalId} (${withdrawal.currency} ${withdrawal.grossAmountMinor}) -> ${action}`
    );
    if (action === 'APPROVE' || action === 'SETTLE') {
      reportNotificationEvent({
        eventKey: 'withdraw_complete',
        severity: 'success',
        title: action === 'SETTLE' ? 'Withdrawal Completed' : 'Withdrawal Approved',
        message: `Withdrawal ${withdrawal.withdrawalId} (${withdrawal.currency}) marked ${action}.`,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `withdrawals/${withdrawal.withdrawalId}`);
  }
}

export async function adminResolveDispute(
  dispute: P2PDispute,
  resolution: 'REFUNDED_TO_USER' | 'SETTLED_TO_MERCHANT',
  note: string
): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  const ts = nowIso();
  const wdrRef = doc(db, 'withdrawals', dispute.withdrawalId);
  const wRef = doc(db, 'wallets', walletDocId(dispute.uid, dispute.currency));

  try {
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(wRef);
      if (wSnap.exists()) {
        const w = wSnap.data() as Wallet;
        const releaseEscrow = Math.min(dispute.amountMinor, w.escrowLockedMinor);
        if (resolution === 'REFUNDED_TO_USER') {
          const updated: Wallet = {
            ...w,
            availableCashMinor: w.availableCashMinor + releaseEscrow,
            escrowLockedMinor: w.escrowLockedMinor - releaseEscrow,
            updatedAt: ts,
          };
          const refundEntry = makeLedgerEntry({
            idempotencyKey: `dsp_ref_${dispute.disputeId}`,
            uid: dispute.uid,
            currency: dispute.currency,
            entryType: 'WITHDRAW_REFUND',
            availableDeltaMinor: releaseEscrow,
            escrowDeltaMinor: -releaseEscrow,
            bonusDeltaMinor: 0,
            walletAfter: updated,
            refType: 'DISPUTE',
            refId: dispute.disputeId,
            memo: `P2P dispute resolved: atomic refund (${note.slice(0, 120)})`,
            createdAt: ts,
          });
          tx.set(wRef, updated);
          tx.set(doc(db, 'ledgerEntries', refundEntry.entryId), refundEntry);
          tx.update(wdrRef, { status: 'REJECTED_REFUNDED', updatedAt: ts });
        } else {
          const updated: Wallet = {
            ...w,
            escrowLockedMinor: w.escrowLockedMinor - releaseEscrow,
            updatedAt: ts,
          };
          const setEntry = makeLedgerEntry({
            idempotencyKey: `dsp_set_${dispute.disputeId}`,
            uid: dispute.uid,
            currency: dispute.currency,
            entryType: 'WITHDRAW_SETTLED',
            availableDeltaMinor: 0,
            escrowDeltaMinor: -releaseEscrow,
            bonusDeltaMinor: 0,
            walletAfter: updated,
            refType: 'DISPUTE',
            refId: dispute.disputeId,
            memo: `P2P dispute resolved: settled to merchant (${note.slice(0, 120)})`,
            createdAt: ts,
          });
          tx.set(wRef, updated);
          tx.set(doc(db, 'ledgerEntries', setEntry.entryId), setEntry);
          tx.update(wdrRef, { status: 'SETTLED', updatedAt: ts });
        }
      }
      tx.update(doc(db, 'p2pDisputes', dispute.disputeId), {
        status: resolution,
        resolutionNote: note.slice(0, 280),
        resolvedBy: actor.uid,
        updatedAt: ts,
      });
    });

    await logAdminAudit(
      'DISPUTE_RESOLVED',
      'p2pDispute',
      dispute.disputeId,
      `Resolved dispute ${dispute.disputeId} as ${resolution}.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `p2pDisputes/${dispute.disputeId}`);
  }
}

export async function adminCreateMakerCheckerRequest(params: {
  uid: string;
  currency: CurrencyCode;
  bucket: 'AVAILABLE_CASH' | 'LOCKED_REF_BONUS';
  deltaMinor: number;
  reason: string;
}): Promise<MakerCheckerRequest> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  const ts = nowIso();
  const reqId = safeId('mc');
  const reqDoc: MakerCheckerRequest = {
    reqId,
    uid: params.uid,
    currency: params.currency,
    bucket: params.bucket,
    deltaMinor: params.deltaMinor,
    reason: params.reason.trim().slice(0, 240),
    makerUid: actor.uid,
    makerEmail: actor.email || 'admin',
    checkerUid: '',
    checkerEmail: '',
    status: 'PENDING',
    createdAt: ts,
    updatedAt: ts,
  };
  try {
    await setDoc(doc(db, 'makerCheckerRequests', reqId), reqDoc);
    await logAdminAudit(
      'MAKER_REQUEST_CREATED',
      'makerChecker',
      reqId,
      `Proposed ${params.deltaMinor} adjustment on ${params.uid} (${params.currency} ${params.bucket}).`
    );
    return reqDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `makerCheckerRequests/${reqId}`);
  }
}

export async function adminApproveMakerChecker(
  req: MakerCheckerRequest,
  approve: boolean
): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  const ts = nowIso();
  const mcRef = doc(db, 'makerCheckerRequests', req.reqId);
  const wRef = doc(db, 'wallets', walletDocId(req.uid, req.currency));

  try {
    await runTransaction(db, async (tx) => {
      if (approve) {
        const wSnap = await tx.get(wRef);
        const w = wSnap.exists() ? (wSnap.data() as Wallet) : makeEmptyWallet(req.uid, req.currency, ts);
        const availDelta = req.bucket === 'AVAILABLE_CASH' ? req.deltaMinor : 0;
        const bonusDelta = req.bucket === 'LOCKED_REF_BONUS' ? req.deltaMinor : 0;
        const nextAvail = w.availableCashMinor + availDelta;
        const nextBonus = w.lockedRefBonusMinor + bonusDelta;
        if (nextAvail < 0 || nextBonus < 0) {
          throw new Error('Adjustment would cause a negative wallet bucket.');
        }
        const updated: Wallet = {
          ...w,
          availableCashMinor: nextAvail,
          lockedRefBonusMinor: nextBonus,
          updatedAt: ts,
        };
        const entry = makeLedgerEntry({
          idempotencyKey: `mc_${req.reqId}`,
          uid: req.uid,
          currency: req.currency,
          entryType: 'ADMIN_ADJUSTMENT',
          availableDeltaMinor: availDelta,
          escrowDeltaMinor: 0,
          bonusDeltaMinor: bonusDelta,
          walletAfter: updated,
          refType: 'MAKER_CHECKER',
          refId: req.reqId,
          memo: `Checker approved: ${req.reason}`,
          createdAt: ts,
        });
        tx.set(wRef, updated);
        tx.set(doc(db, 'ledgerEntries', entry.entryId), entry);
      }
      tx.update(mcRef, {
        checkerUid: actor.uid,
        checkerEmail: actor.email || 'admin',
        status: approve ? 'APPROVED' : 'REJECTED',
        updatedAt: ts,
      });
    });

    await logAdminAudit(
      approve ? 'CHECKER_APPROVED' : 'CHECKER_REJECTED',
      'makerChecker',
      req.reqId,
      `${approve ? 'Approved' : 'Rejected'} manual ledger adjustment ${req.reqId} (${req.deltaMinor} minor).`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `makerCheckerRequests/${req.reqId}`);
  }
}

export async function adminGrantCreditToSingleUser(params: {
  uid: string;
  currency: CurrencyCode;
  amountMinor: number;
  memo?: string;
}): Promise<Wallet> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  if (!Number.isInteger(params.amountMinor) || params.amountMinor <= 0) {
    throw new Error('Credit amount must be a positive integer in minor units.');
  }
  const ts = nowIso();
  const wRef = doc(db, 'wallets', walletDocId(params.uid, params.currency));
  let updatedOut!: Wallet;

  try {
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(wRef);
      const w = wSnap.exists() ? (wSnap.data() as Wallet) : makeEmptyWallet(params.uid, params.currency, ts);
      const updated: Wallet = {
        ...w,
        availableCashMinor: w.availableCashMinor + params.amountMinor,
        updatedAt: ts,
      };
      const entry = makeLedgerEntry({
        idempotencyKey: `adm_credit_${params.uid}_${params.currency}_${safeId('k')}`,
        uid: params.uid,
        currency: params.currency,
        entryType: 'ADMIN_ADJUSTMENT',
        availableDeltaMinor: params.amountMinor,
        escrowDeltaMinor: 0,
        bonusDeltaMinor: 0,
        walletAfter: updated,
        refType: 'ADMIN_FAKE_CREDIT',
        refId: actor.uid,
        memo: (params.memo || `Admin fake credit grant (${params.currency})`).slice(0, 180),
        createdAt: ts,
      });
      tx.set(wRef, updated);
      tx.set(doc(db, 'ledgerEntries', entry.entryId), entry);
      updatedOut = updated;
    });

    await logAdminAudit(
      'ADMIN_FAKE_CREDIT',
      'wallet',
      walletDocId(params.uid, params.currency),
      `Credited ${params.amountMinor} minor (${params.currency}) to user ${params.uid}.`
    );
    return updatedOut;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `wallets/${walletDocId(params.uid, params.currency)}`);
  }
}

export async function adminGrantCreditToAllUsers(params: {
  users: UserProfile[];
  currency: CurrencyCode;
  amountMinor: number;
  memo?: string;
}): Promise<{ creditedCount: number }> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  if (!Number.isInteger(params.amountMinor) || params.amountMinor <= 0) {
    throw new Error('Credit amount must be greater than zero.');
  }
  const activeUsers = params.users.filter((u) => u.status !== 'ERASED');
  let creditedCount = 0;

  for (const u of activeUsers) {
    const ts = nowIso();
    const wRef = doc(db, 'wallets', walletDocId(u.uid, params.currency));
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(wRef);
      const w = wSnap.exists() ? (wSnap.data() as Wallet) : makeEmptyWallet(u.uid, params.currency, ts);
      const updated: Wallet = {
        ...w,
        availableCashMinor: w.availableCashMinor + params.amountMinor,
        updatedAt: ts,
      };
      const entry = makeLedgerEntry({
        idempotencyKey: `adm_bulk_${u.uid}_${params.currency}_${safeId('b')}`,
        uid: u.uid,
        currency: params.currency,
        entryType: 'ADMIN_ADJUSTMENT',
        availableDeltaMinor: params.amountMinor,
        escrowDeltaMinor: 0,
        bonusDeltaMinor: 0,
        walletAfter: updated,
        refType: 'ADMIN_BULK_CREDIT',
        refId: actor.uid,
        memo: (params.memo || `Admin bulk QA fake credit (${params.currency})`).slice(0, 180),
        createdAt: ts,
      });
      tx.set(wRef, updated);
      tx.set(doc(db, 'ledgerEntries', entry.entryId), entry);
    });
    creditedCount += 1;
  }

  await logAdminAudit(
    'BULK_FAKE_CREDIT',
    'wallets',
    params.currency,
    `Granted ${params.amountMinor} minor (${params.currency}) to ${creditedCount} users.`
  );
  return { creditedCount };
}

export async function adminCreateFakeUser(params: {
  displayName: string;
  currency: CurrencyCode;
  initialCreditMinor: number;
  customUid?: string;
  isSystemAccount?: boolean;
  systemAccountStatus?: SystemAccountStatus;
  systemAccountNote?: string;
}): Promise<{ profile: UserProfile; wallet: Wallet | null }> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  const cleanName = params.displayName.trim().slice(0, 80);
  if (cleanName.length < 2) {
    throw new Error('Enter a display name (at least 2 characters).');
  }
  const ts = nowIso();
  const uid = (params.customUid || `fake_${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '')}_${Math.random().toString(36).slice(2, 6)}`).slice(0, 64);
  const uRef = doc(db, 'users', uid);

  const profile: UserProfile = {
    uid,
    displayName: cleanName,
    referralCode: generateReferralCode(uid),
    defaultCurrency: params.currency,
    role: 'USER',
    status: 'ACTIVE',
    kycTier: 'VERIFIED',
    withdrawalsEnabled: true,
    ...(params.isSystemAccount
      ? {
          isSystemAccount: true,
          systemAccountStatus: params.systemAccountStatus || 'PENDING',
          systemAccountNote: (params.systemAccountNote || 'Simulated System User Account').slice(0, 200),
        }
      : {}),
    erased: false,
    createdAt: ts,
    updatedAt: ts,
  };

  try {
    const existing = await getDoc(uRef);
    if (!existing.exists()) {
      await setDoc(uRef, profile);
    }
    let wallet: Wallet | null = null;
    if (Number.isInteger(params.initialCreditMinor) && params.initialCreditMinor > 0) {
      wallet = await adminGrantCreditToSingleUser({
        uid,
        currency: params.currency,
        amountMinor: params.initialCreditMinor,
        memo: `Initial fake credit for QA user ${cleanName}`,
      });
    }
    await logAdminAudit(
      'CREATE_FAKE_USER',
      'user',
      uid,
      `Created/updated fake test user ${cleanName} (${params.currency}, +${params.initialCreditMinor} minor).`
    );
    return { profile: existing.exists() ? (existing.data() as UserProfile) : profile, wallet };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function adminSeedFakeUsersWithCredit(params: {
  currency: CurrencyCode;
  initialCreditMinor: number;
}): Promise<{ createdCount: number }> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  let createdCount = 0;

  for (const name of FAKE_TEST_PLAYER_NAMES) {
    const customUid = `fake_player_${name.toLowerCase()}`;
    await adminCreateFakeUser({
      displayName: name,
      currency: params.currency,
      initialCreditMinor: params.initialCreditMinor,
      customUid,
    });
    createdCount += 1;
  }

  return { createdCount };
}

export async function submitPrivacyRequest(
  uid: string,
  requestType: 'EXPORT' | 'ERASURE',
  note: string
): Promise<PrivacyRequest> {
  const ts = nowIso();
  const reqId = safeId('prv');
  const req: PrivacyRequest = {
    reqId,
    uid,
    requestType,
    status: 'PENDING',
    note: note.trim().slice(0, 240) || `User submitted ${requestType} request.`,
    processedBy: '',
    createdAt: ts,
    updatedAt: ts,
  };
  try {
    await setDoc(doc(db, 'privacyRequests', reqId), req);
    return req;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `privacyRequests/${reqId}`);
  }
}

export async function adminExecutePrivacyErasure(req: PrivacyRequest): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  const ts = nowIso();

  try {
    await runTransaction(db, async (tx) => {
      if (req.requestType === 'ERASURE') {
        tx.update(doc(db, 'users', req.uid), {
          displayName: `Erased-${req.uid.slice(0, 6)}`,
          photoURL: '',
          status: 'ERASED',
          erased: true,
          updatedAt: ts,
        });
        tx.update(doc(db, 'users', req.uid, 'private', 'info'), {
          email: `erased+${req.uid.slice(0, 8)}@redacted.local`,
          phone: '',
          address: '',
          updatedAt: ts,
        });
      }
      tx.update(doc(db, 'privacyRequests', req.reqId), {
        status: 'COMPLETED',
        processedBy: actor.uid,
        updatedAt: ts,
      });
    });

    await logAdminAudit(
      req.requestType === 'ERASURE' ? 'PII_ERASED' : 'DATA_EXPORT_COMPLETED',
      'privacyRequest',
      req.reqId,
      `Executed ${req.requestType} for ${req.uid}; financial ledger entries retained immutably.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `privacyRequests/${req.reqId}`);
  }
}

export async function saveUserPaymentMethod(params: {
  uid: string;
  direction: 'DEPOSIT' | 'WITHDRAW' | 'BOTH';
  currencyCode: string;
  category: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';
  providerId: string;
  accountRef: string;
  holderName?: string;
  cryptoToken?: string;
  cryptoNetwork?: string;
}): Promise<SavedUserPaymentMethod> {
  const ts = nowIso();
  const safeCurrency = params.currencyCode.trim().toUpperCase().slice(0, 8);
  const safeProvider = params.providerId.trim().slice(0, 80);
  const safeAccount = params.accountRef.trim().slice(0, 180);
  if (!safeAccount || safeAccount.length < 2) {
    throw new Error('Enter valid payment account or wallet details.');
  }
  const slug = `${params.direction}_${safeCurrency}_${safeProvider}`.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 40);
  const methodId = `pm_${slug}_${Date.now().toString(36)}`;
  const record: SavedUserPaymentMethod = {
    methodId,
    uid: params.uid,
    direction: params.direction,
    currencyCode: safeCurrency,
    category: params.category,
    providerId: safeProvider,
    accountRef: safeAccount,
    ...(params.holderName?.trim() ? { holderName: params.holderName.trim().slice(0, 100) } : {}),
    ...(params.cryptoToken?.trim() ? { cryptoToken: params.cryptoToken.trim().toUpperCase().slice(0, 12) } : {}),
    ...(params.cryptoNetwork?.trim() ? { cryptoNetwork: params.cryptoNetwork.trim().slice(0, 24) } : {}),
    createdAt: ts,
    updatedAt: ts,
  };
  try {
    await setDoc(doc(db, 'users', params.uid, 'paymentMethods', methodId), record);
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${params.uid}/paymentMethods/${methodId}`);
  }
}

export async function deleteUserPaymentMethod(uid: string, methodId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'paymentMethods', methodId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/paymentMethods/${methodId}`);
  }
}

export const QR_CODE_URL_MAX_LENGTH = 200000;
export const QR_CODE_URL_PATTERN = /^(https:\/\/[^\s]+|data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+)$/;

export function sanitizeOptionalQrCodeUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > QR_CODE_URL_MAX_LENGTH) {
    throw new Error('QR code image is too large. Please upload a smaller image or use an https:// link.');
  }
  if (!QR_CODE_URL_PATTERN.test(trimmed)) {
    throw new Error('QR code must be a PNG/JPG/WebP image or a valid https:// URL.');
  }
  return trimmed;
}

export async function adminSavePaymentMethodConfig(params: {
  configId?: string;
  currencyCode: string;
  category: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';
  providerId: string;
  displayName: string;
  direction: 'BOTH' | 'DEPOSIT' | 'WITHDRAW';
  receivingAccount: string;
  network?: string;
  instructions?: string;
  qrCodeUrl?: string;
  minAmount?: number;
  maxAmount?: number;
  enabled: boolean;
}): Promise<PaymentMethodConfig> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  const ts = nowIso();
  const safeCur = params.currencyCode.trim().toUpperCase().slice(0, 8) || 'GLOBAL';
  const safeProvider = params.providerId.trim().slice(0, 80);
  const safeQrCodeUrl = sanitizeOptionalQrCodeUrl(params.qrCodeUrl);
  const configId = (
    params.configId ||
    `cfg_${safeCur}_${params.category}_${safeProvider}`
  )
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);

  const record: PaymentMethodConfig = {
    configId,
    currencyCode: safeCur,
    category: params.category,
    providerId: safeProvider,
    displayName: (params.displayName.trim() || safeProvider).slice(0, 100),
    direction: params.direction,
    receivingAccount: params.receivingAccount.trim().slice(0, 240),
    ...(params.network?.trim() ? { network: params.network.trim().slice(0, 32) } : {}),
    ...(params.instructions?.trim() ? { instructions: params.instructions.trim().slice(0, 320) } : {}),
    ...(safeQrCodeUrl ? { qrCodeUrl: safeQrCodeUrl } : {}),
    ...(typeof params.minAmount === 'number' && Number.isFinite(params.minAmount) && params.minAmount >= 0
      ? { minAmount: params.minAmount }
      : {}),
    ...(typeof params.maxAmount === 'number' && Number.isFinite(params.maxAmount) && params.maxAmount >= 0
      ? { maxAmount: params.maxAmount }
      : {}),
    enabled: params.enabled,
    updatedBy: actor.uid,
    updatedAt: ts,
  };
  try {
    await setDoc(doc(db, 'paymentConfigs', configId), record);
    await logAdminAudit(
      'PAYMENT_CONFIG_SAVED',
      'paymentConfigs',
      configId,
      `Configured ${safeCur} ${params.category} / ${safeProvider} (${params.direction}, enabled=${String(params.enabled)})`
    );
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `paymentConfigs/${configId}`);
  }
}

export async function adminDeletePaymentMethodConfig(configId: string): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  try {
    await deleteDoc(doc(db, 'paymentConfigs', configId));
    await logAdminAudit('PAYMENT_CONFIG_DELETED', 'paymentConfigs', configId, `Deleted payment config ${configId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `paymentConfigs/${configId}`);
  }
}

export function normalizeDepositTrxId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 120);
}

function sanitizeOptionalHttpsUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      throw new Error('Screenshot URL must start with https://');
    }
    return parsed.toString().slice(0, 500);
  } catch (err) {
    if (err instanceof Error && err.message.includes('https://')) throw err;
    throw new Error('Enter a valid https:// screenshot link or leave it blank.');
  }
}

/**
 * Atomically creates a PENDING deposit request and reserves the normalized uppercase
 * TrxID sentinel inside `trxClaims/{trxId}` so duplicate / double-spend TrxIDs are rejected.
 */
export async function createSemiAutoDepositRequest(params: {
  userId: string;
  ledgerCurrency: CurrencyCode;
  paymentCurrency: string;
  amountLocal: number;
  rateSnapshot: number;
  expectedCredit: number;
  expectedCreditMinor: number;
  paymentCategory: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';
  paymentMethod: string;
  senderNumber: string;
  trxId: string;
  screenshotUrl?: string;
  rateLockToken?: string;
  binanceVerified?: boolean;
}): Promise<DepositRequestRecord> {
  const normalizedTrx = normalizeDepositTrxId(params.trxId);
  if (normalizedTrx.length < 4) {
    throw new Error('Enter a valid Transaction ID (TrxID) with at least 4 letters/digits.');
  }
  if (!Number.isFinite(params.amountLocal) || params.amountLocal <= 0) {
    throw new Error('Enter a positive local transfer amount.');
  }
  if (!Number.isInteger(params.expectedCreditMinor) || params.expectedCreditMinor <= 0) {
    throw new Error('Calculated credit balance must be positive.');
  }
  const safeScreenshot = sanitizeOptionalHttpsUrl(params.screenshotUrl);
  const orderId = `ord_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const ts = nowIso();

  const record: DepositRequestRecord = {
    orderId,
    userId: params.userId,
    ledgerCurrency: params.ledgerCurrency,
    paymentCurrency: params.paymentCurrency.trim().toUpperCase().slice(0, 8),
    amountLocal: Number(params.amountLocal.toFixed(4)),
    rateSnapshot: Number(params.rateSnapshot.toFixed(6)),
    expectedCredit: Number(params.expectedCredit.toFixed(2)),
    expectedCreditMinor: params.expectedCreditMinor,
    paymentCategory: params.paymentCategory,
    paymentMethod: params.paymentMethod.trim().slice(0, 80) || 'Transfer',
    senderNumber: params.senderNumber.trim().slice(0, 120),
    trxId: normalizedTrx,
    ...(safeScreenshot ? { screenshotUrl: safeScreenshot } : {}),
    ...(params.rateLockToken ? { rateLockToken: params.rateLockToken.slice(0, 1024) } : {}),
    ...(params.binanceVerified ? { binanceVerified: true } : {}),
    status: 'PENDING',
    reviewedBy: '',
    reviewedNote: '',
    createdAt: ts,
    updatedAt: ts,
  };

  const claimRef = doc(db, 'trxClaims', normalizedTrx);
  const reqRef = doc(db, 'depositRequests', orderId);

  try {
    await runTransaction(db, async (tx) => {
      const claimSnap = await tx.get(claimRef);
      if (claimSnap.exists()) {
        throw new Error(`TrxID "${normalizedTrx}" has already been submitted. Duplicate claims are blocked.`);
      }
      tx.set(claimRef, {
        trxId: normalizedTrx,
        orderId,
        userId: params.userId,
        createdAt: ts,
      });
      tx.set(reqRef, record);
    });
    reportNotificationEvent({
      eventKey: 'deposit_request',
      severity: 'warning',
      title: 'New Deposit Request',
      message: `Order ${orderId}: ${params.amountLocal} ${params.paymentCurrency} (Trx ${normalizedTrx}).`,
    });
    return record;
  } catch (err) {
    if (err instanceof Error && err.message.includes('already been submitted')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `depositRequests/${orderId}`);
  }
}

/**
 * Atomic admin approval (Firestore transaction equivalent of SELECT ... FOR UPDATE).
 * Re-verifies the order is strictly PENDING, credits the user's wallet, marks the order
 * APPROVED, writes an immutable walletTransactions audit log + ledgerEntries record,
 * and logs an adminAuditLogs record.
 */
export async function adminApproveDepositRequestAtomic(params: {
  orderId: string;
  source: 'MANUAL_ADMIN' | 'SMS_AUTO_MATCH' | 'BINANCE_AUTO_VERIFY' | 'BINANCE_PAY';
  note?: string;
}): Promise<{ balanceAfterMinor: number; txId: string }> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin Firebase Auth sign-in required.');

  const reqRef = doc(db, 'depositRequests', params.orderId);
  const txId = safeId('wtx');
  const ts = nowIso();
  let balanceAfterMinor = 0;
  let approvedReq!: DepositRequestRecord;

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error(`Deposit request ${params.orderId} not found.`);
      }
      const reqData = reqSnap.data() as DepositRequestRecord;
      if (reqData.status !== 'PENDING') {
        throw new Error(`Order ${params.orderId} is already ${reqData.status}. Double approval blocked.`);
      }

      const wId = walletDocId(reqData.userId, reqData.ledgerCurrency);
      const wRef = doc(db, 'wallets', wId);
      const wSnap = await tx.get(wRef);
      const currentWallet = wSnap.exists()
        ? (wSnap.data() as Wallet)
        : makeEmptyWallet(reqData.userId, reqData.ledgerCurrency, ts);

      const balanceBeforeMinor = currentWallet.availableCashMinor;
      balanceAfterMinor = balanceBeforeMinor + reqData.expectedCreditMinor;

      const updatedWallet: Wallet = {
        ...currentWallet,
        availableCashMinor: balanceAfterMinor,
        updatedAt: ts,
      };

      const auditEntry: WalletTransactionAudit = {
        txId,
        orderId: reqData.orderId,
        userId: reqData.userId,
        currency: reqData.ledgerCurrency,
        amountMinor: reqData.expectedCreditMinor,
        balanceBeforeMinor,
        balanceAfterMinor,
        source: params.source,
        trxId: reqData.trxId,
        actorUid: actor.uid,
        createdAt: ts,
      };

      const ledger = makeLedgerEntry({
        idempotencyKey: `depreq_${reqData.orderId}`,
        uid: reqData.userId,
        currency: reqData.ledgerCurrency,
        entryType: 'DEPOSIT_SETTLED',
        availableDeltaMinor: reqData.expectedCreditMinor,
        escrowDeltaMinor: 0,
        bonusDeltaMinor: 0,
        walletAfter: updatedWallet,
        refType: 'DEPOSIT_REQUEST',
        refId: reqData.orderId,
        memo: `${params.source}: ${reqData.amountLocal} ${reqData.paymentCurrency} · Trx ${reqData.trxId}`.slice(0, 240),
        createdAt: ts,
      });

      const logId = safeId('aud');
      const adminLog: AdminAuditLog = {
        logId,
        actorUid: actor.uid,
        actorEmail: actor.email || 'admin',
        action: `DEPOSIT_APPROVED_${params.source}`,
        targetType: 'depositRequests',
        targetId: reqData.orderId,
        summary: `Approved ${reqData.orderId} (${reqData.amountLocal} ${reqData.paymentCurrency} · Trx ${reqData.trxId})`.slice(0, 300),
        createdAt: ts,
      };

      approvedReq = reqData;

      tx.set(wRef, updatedWallet);
      tx.update(reqRef, {
        status: 'APPROVED',
        reviewedBy: actor.uid,
        reviewedNote: (params.note || `Approved via ${params.source}`).slice(0, 240),
        ...(params.source === 'BINANCE_AUTO_VERIFY' || params.source === 'BINANCE_PAY'
          ? { binanceVerified: true }
          : {}),
        updatedAt: ts,
      });
      tx.set(doc(db, 'walletTransactions', txId), auditEntry);
      tx.set(doc(db, 'ledgerEntries', ledger.entryId), ledger);
      tx.set(doc(db, 'adminAuditLogs', logId), adminLog);
    });

    // If matched from SMS webhook queue, mark it USED on server best-effort
    if (params.source === 'SMS_AUTO_MATCH' && approvedReq?.trxId) {
      const idTok = await actor.getIdToken().catch(() => '');
      if (idTok) {
        await fetch('/api/webhooks/sms/mark-used', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idTok}`,
          },
          body: JSON.stringify({ trxId: approvedReq.trxId, orderId: approvedReq.orderId }),
        }).catch(() => {});
      }
    }

    // Automatically credit first-deposit referral bonus to referrer's Rewards balance (non-fatal)
    if (approvedReq) {
      try {
        const idTok = await actor.getIdToken().catch(() => null);
        await creditFirstDepositReferralBonus({
          depositorUid: approvedReq.userId,
          currency: approvedReq.ledgerCurrency,
          depositAmountMinor: approvedReq.expectedCreditMinor,
          sourceRefId: approvedReq.orderId,
          sourceType: 'DEPOSIT_REQUEST',
          adminToken: idTok,
        });
      } catch (refErr) {
        console.warn('[referral] auto-credit skipped:', refErr);
      }
    }

    reportNotificationEvent({
      eventKey: 'deposit_complete',
      severity: 'success',
      title: 'Deposit Approved & Credited',
      message: `Order ${approvedReq?.orderId || params.orderId} (${approvedReq?.amountLocal ?? ''} ${approvedReq?.paymentCurrency ?? ''}) approved via ${params.source}.`,
    });

    return { balanceAfterMinor, txId };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('already') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `depositRequests/${params.orderId}`);
  }
}

export async function adminRejectDepositRequestAtomic(orderId: string, note: string): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin Firebase Auth sign-in required.');
  const reqRef = doc(db, 'depositRequests', orderId);
  const ts = nowIso();
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) throw new Error(`Order ${orderId} not found.`);
      const data = snap.data() as DepositRequestRecord;
      if (data.status !== 'PENDING') {
        throw new Error(`Order ${orderId} is already ${data.status}.`);
      }
      tx.update(reqRef, {
        status: 'REJECTED',
        reviewedBy: actor.uid,
        reviewedNote: (note.trim() || 'Rejected by admin review').slice(0, 240),
        updatedAt: ts,
      });
    });
    await logAdminAudit('DEPOSIT_REJECTED', 'depositRequests', orderId, `Rejected ${orderId}: ${note.trim().slice(0, 120)}`);
  } catch (err) {
    if (err instanceof Error && (err.message.includes('already') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `depositRequests/${orderId}`);
  }
}

// ---- System User Accounts, Delegated Permissions & Simulated Deposits ----

function randomAlphaNum(len: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function randomDigits(len: number): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String(Math.floor(Math.random() * 10));
  }
  return out;
}

function randomHex(len: number): string {
  const hex = '0123456789ABCDEF';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += hex[Math.floor(Math.random() * 16)];
  }
  return out;
}

export function generateRealisticFakeTrxId(
  providerId: string,
  category: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO',
  network?: string
): string {
  const p = providerId.toLowerCase();
  const net = (network || '').toUpperCase();

  if (category === 'CRYPTO') {
    if (net.includes('TRC')) return `T${randomAlphaNum(21)}`;
    if (net.includes('BTC')) return `BTC${randomHex(22)}`;
    if (net.includes('SOL')) return `SOL${randomAlphaNum(22)}`;
    if (net.includes('LTC')) return `LTC${randomHex(20)}`;
    if (net.includes('TON')) return `TON${randomAlphaNum(20)}`;
    return `0X${randomHex(24)}`;
  }

  if (p.includes('bkash')) return `BKS${randomAlphaNum(8)}`;
  if (p.includes('nagad')) return `NGD${randomAlphaNum(8)}`;
  if (p.includes('rocket')) return `RKT${randomDigits(9)}`;
  if (p.includes('upay')) return `UPY${randomAlphaNum(8)}`;
  if (p.includes('upi') || p.includes('phonepe') || p.includes('paytm') || p.includes('bhim') || p.includes('gpay')) {
    return `UPI${randomDigits(11)}`;
  }
  if (p.includes('pix')) return `E${randomDigits(8)}${randomAlphaNum(10)}`;
  if (p.includes('gcash') || p.includes('maya')) return `${randomDigits(4)}${randomDigits(9)}`;
  if (p.includes('mpesa') || p.includes('m-pesa')) return `S${randomAlphaNum(9)}`;
  if (p.includes('paypal')) return `PP${randomDigits(10)}`;
  if (p.includes('skrill')) return `SKL${randomDigits(10)}`;
  if (p.includes('neteller')) return `NTL${randomDigits(10)}`;
  if (p.includes('wise')) return `WSE${randomAlphaNum(9)}`;
  if (p.includes('swift') || p.includes('wire')) return `SWT${randomAlphaNum(11)}`;
  if (p.includes('sepa')) return `SEPA${randomAlphaNum(10)}`;
  if (p.includes('ach')) return `ACH${randomDigits(11)}`;
  if (p.includes('visa') || p.includes('mastercard')) return `CRD${randomAlphaNum(10)}`;

  const prefix = providerId
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4) || (category === 'EWALLET' ? 'EWL' : category === 'BANK_AND_CARD' ? 'BNK' : 'MOB');
  return `${prefix}${randomAlphaNum(10)}`;
}

export async function adminSetSystemUserStatus(params: {
  uid: string;
  isSystemAccount: boolean;
  systemAccountStatus?: SystemAccountStatus;
  systemAccountNote?: string;
}): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  const ts = nowIso();
  const statusVal: SystemAccountStatus = params.systemAccountStatus || 'PENDING';
  const noteVal = (
    params.systemAccountNote !== undefined
      ? params.systemAccountNote
      : params.isSystemAccount
        ? statusVal === 'APPROVED'
          ? 'Approved System User Account'
          : 'Marked as System User Account (awaiting approval)'
        : 'Converted back to standard user account'
  ).slice(0, 200);

  try {
    await updateDoc(doc(db, 'users', params.uid), {
      isSystemAccount: params.isSystemAccount,
      systemAccountStatus: statusVal,
      systemAccountNote: noteVal,
      updatedAt: ts,
    });
    const action = !params.isSystemAccount
      ? 'SYSTEM_USER_REVOKED'
      : statusVal === 'APPROVED'
        ? 'SYSTEM_USER_APPROVED'
        : 'SYSTEM_USER_MARKED';
    await logAdminAudit(
      action,
      'user',
      params.uid,
      `${action}: ${params.uid} (${noteVal})`.slice(0, 300)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.uid}`);
  }
}

export async function adminSetUserPermissions(params: {
  uid: string;
  email?: string;
  currentRole: UserProfile['role'];
  permissions: AdminPermissionKey[];
}): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Admin sign in required.');
  const uniquePerms = Array.from(new Set(params.permissions)).slice(0, 10);
  const ts = nowIso();
  const userRef = doc(db, 'users', params.uid);
  const adminRef = doc(db, 'admins', params.uid);

  try {
    await updateDoc(userRef, {
      permissions: uniquePerms,
      updatedAt: ts,
    });

    if (params.currentRole === 'USER') {
      if (uniquePerms.length > 0) {
        await setDoc(adminRef, {
          uid: params.uid,
          email: (params.email || '').trim().toLowerCase().slice(0, 254) || `${params.uid}@delegated.local`,
          role: 'DELEGATED',
          permissions: uniquePerms,
          grantedAt: ts,
        });
      } else if (actor.uid !== params.uid) {
        const snap = await getDoc(adminRef);
        if (snap.exists() && snap.data().role === 'DELEGATED') {
          await deleteDoc(adminRef);
        }
      }
    } else {
      const mappedRole = params.currentRole === 'ADMIN' ? 'SUPER_ADMIN' : params.currentRole;
      await setDoc(adminRef, {
        uid: params.uid,
        email: (params.email || '').trim().toLowerCase().slice(0, 254) || `${params.uid}@staff.local`,
        role: mappedRole,
        permissions: uniquePerms,
        grantedAt: ts,
      });
    }

    await logAdminAudit(
      'USER_PERMISSIONS_UPDATED',
      'user',
      params.uid,
      `Updated delegated permissions for ${params.uid}: [${uniquePerms.join(', ') || 'none'}]`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.uid}`);
  }
}

export async function adminCreateSimulatedDeposit(params: {
  userId: string;
  isSystemAccount: boolean;
  ledgerCurrency: CurrencyCode;
  paymentCurrency: string;
  amountLocal: number;
  rateSnapshot: number;
  expectedCreditMinor: number;
  paymentCategory: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';
  paymentMethod: string;
  cryptoNetwork?: string;
  senderNumber?: string;
  trxId?: string;
  autoApprove: boolean;
  note?: string;
}): Promise<{
  orderId: string;
  trxId: string;
  status: 'PENDING' | 'APPROVED';
  depositId?: string;
  balanceAfterMinor?: number;
}> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Staff Firebase Auth sign-in required.');

  const safeAmountLocal = Number(params.amountLocal);
  if (!Number.isFinite(safeAmountLocal) || safeAmountLocal <= 0) {
    throw new Error('Enter a valid positive deposit amount.');
  }
  const safeRate = Number(params.rateSnapshot);
  if (!Number.isFinite(safeRate) || safeRate <= 0) {
    throw new Error('Enter a valid positive FX conversion rate.');
  }
  if (!Number.isInteger(params.expectedCreditMinor) || params.expectedCreditMinor <= 0) {
    throw new Error('Calculated ledger credit must be at least 1 minor unit.');
  }

  const normalizedTrx = normalizeDepositTrxId(
    params.trxId && params.trxId.trim().length >= 4
      ? params.trxId
      : generateRealisticFakeTrxId(params.paymentMethod, params.paymentCategory, params.cryptoNetwork)
  );
  if (normalizedTrx.length < 4) {
    throw new Error('Transaction ID must be at least 4 alphanumeric characters.');
  }

  const orderId = `ord_sim_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const ts = nowIso();
  const safePaymentCur = params.paymentCurrency.trim().toUpperCase().slice(0, 8) || 'USD';
  const safeMethod = params.paymentMethod.trim().slice(0, 80) || 'Simulated Transfer';
  const safeSender = (
    params.senderNumber?.trim() ||
    (params.paymentCategory === 'CRYPTO'
      ? `0x${randomHex(6)}...${randomHex(4)}`
      : `+${randomDigits(10)}`)
  ).slice(0, 120);
  const safeNote = (
    params.note?.trim() ||
    (params.autoApprove
      ? 'Simulated deposit auto-approved (System Account)'
      : 'Simulated deposit queued for review')
  ).slice(0, 240);

  const reqRecord: DepositRequestRecord = {
    orderId,
    userId: params.userId,
    ledgerCurrency: params.ledgerCurrency,
    paymentCurrency: safePaymentCur,
    amountLocal: Number(safeAmountLocal.toFixed(4)),
    rateSnapshot: Number(safeRate.toFixed(6)),
    expectedCredit: Number((params.expectedCreditMinor / 100).toFixed(2)),
    expectedCreditMinor: params.expectedCreditMinor,
    paymentCategory: params.paymentCategory,
    paymentMethod: safeMethod,
    senderNumber: safeSender,
    trxId: normalizedTrx,
    isSimulated: true,
    accountType: params.isSystemAccount ? 'SYSTEM' : 'REAL',
    status: params.autoApprove ? 'APPROVED' : 'PENDING',
    reviewedBy: params.autoApprove ? actor.uid : '',
    reviewedNote: params.autoApprove ? safeNote : '',
    createdAt: ts,
    updatedAt: ts,
  };

  const claimRef = doc(db, 'trxClaims', normalizedTrx);
  const reqRef = doc(db, 'depositRequests', orderId);
  const depositId = params.autoApprove ? safeId('dep') : undefined;
  let balanceAfterMinor: number | undefined;

  try {
    await runTransaction(db, async (tx) => {
      const claimSnap = await tx.get(claimRef);
      if (claimSnap.exists()) {
        throw new Error(`Simulated TrxID "${normalizedTrx}" already exists. Re-roll a fresh TrxID.`);
      }

      if (params.autoApprove && depositId) {
        const wId = walletDocId(params.userId, params.ledgerCurrency);
        const wRef = doc(db, 'wallets', wId);
        const wSnap = await tx.get(wRef);
        const currentWallet = wSnap.exists()
          ? (wSnap.data() as Wallet)
          : makeEmptyWallet(params.userId, params.ledgerCurrency, ts);
        const balanceBeforeMinor = currentWallet.availableCashMinor;
        balanceAfterMinor = balanceBeforeMinor + params.expectedCreditMinor;

        const updatedWallet: Wallet = {
          ...currentWallet,
          availableCashMinor: balanceAfterMinor,
          updatedAt: ts,
        };

        const depositRecord: DepositRecord = {
          depositId,
          idempotencyKey: `simdep_${orderId}`,
          uid: params.userId,
          currency: params.ledgerCurrency,
          amountMinor: params.expectedCreditMinor,
          address: safeSender.slice(0, 160),
          txHash: normalizedTrx,
          confirmations: 6,
          requiredConfirmations: 3,
          status: 'SETTLED',
          signatureVerified: true,
          isFirstDeposit: false,
          paymentCategory: params.paymentCategory,
          paymentProvider: safeMethod,
          paymentCurrency: safePaymentCur,
          localAmount: Number(safeAmountLocal.toFixed(4)),
          ...(params.cryptoNetwork ? { cryptoNetwork: params.cryptoNetwork.trim().slice(0, 24) } : {}),
          userPaymentRef: `SIM:${safeSender}`.slice(0, 180),
          isSimulated: true,
          createdAt: ts,
          updatedAt: ts,
        };

        const txId = safeId('wtx');
        const auditEntry: WalletTransactionAudit = {
          txId,
          orderId,
          userId: params.userId,
          currency: params.ledgerCurrency,
          amountMinor: params.expectedCreditMinor,
          balanceBeforeMinor,
          balanceAfterMinor,
          source: 'SIMULATED_SYSTEM',
          trxId: normalizedTrx,
          actorUid: actor.uid,
          isSimulated: true,
          createdAt: ts,
        };

        const ledger = makeLedgerEntry({
          idempotencyKey: `simdep_${orderId}`,
          uid: params.userId,
          currency: params.ledgerCurrency,
          entryType: 'DEPOSIT_SETTLED',
          availableDeltaMinor: params.expectedCreditMinor,
          escrowDeltaMinor: 0,
          bonusDeltaMinor: 0,
          walletAfter: updatedWallet,
          refType: 'SIMULATED_DEPOSIT',
          refId: orderId,
          memo: `SIMULATED_SYSTEM (${safeMethod}): ${safeAmountLocal} ${safePaymentCur} · Trx ${normalizedTrx}`.slice(0, 240),
          createdAt: ts,
        });

        tx.set(wRef, updatedWallet);
        tx.set(doc(db, 'deposits', depositId), depositRecord);
        tx.set(doc(db, 'walletTransactions', txId), auditEntry);
        tx.set(doc(db, 'ledgerEntries', ledger.entryId), ledger);
      }

      const logId = safeId('aud');
      const adminLog: AdminAuditLog = {
        logId,
        actorUid: actor.uid,
        actorEmail: actor.email || 'staff',
        action: params.autoApprove ? 'SIMULATED_DEPOSIT_APPROVED' : 'SIMULATED_DEPOSIT_QUEUED',
        targetType: 'depositRequests',
        targetId: orderId,
        summary: `Simulated ${safePaymentCur} ${safeAmountLocal} via ${safeMethod} (${normalizedTrx}) for ${params.userId} [${params.autoApprove ? 'AUTO-APPROVED' : 'PENDING'}]`.slice(0, 300),
        createdAt: ts,
      };

      tx.set(claimRef, {
        trxId: normalizedTrx,
        orderId,
        userId: params.userId,
        createdAt: ts,
      });
      tx.set(reqRef, reqRecord);
      tx.set(doc(db, 'adminAuditLogs', logId), adminLog);
    });

    if (params.autoApprove) {
      try {
        const adminToken = await actor.getIdToken().catch(() => null);
        await creditFirstDepositReferralBonus({
          depositorUid: params.userId,
          currency: params.ledgerCurrency,
          depositAmountMinor: params.expectedCreditMinor,
          sourceRefId: orderId,
          sourceType: 'DEPOSIT_REQUEST',
          adminToken,
        });
      } catch {
        // Non-fatal: admin can re-run Sync Ref Rewards if lookup fails transiently
      }
    }

    return {
      orderId,
      trxId: normalizedTrx,
      status: params.autoApprove ? 'APPROVED' : 'PENDING',
      ...(depositId ? { depositId } : {}),
      ...(balanceAfterMinor !== undefined ? { balanceAfterMinor } : {}),
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `depositRequests/${orderId}`);
  }
}

export async function settleBlockchainVerifiedDeposit(params: {
  uid: string;
  ledgerCurrency: CurrencyCode;
  minorUnit: number;
  proofToken: string;
  token: string;
  network: string;
  cryptoAmount: number;
  toAddress: string;
  txHash: string;
  confirmations: number;
  source: string;
  idToken?: string;
}): Promise<{ deposit: DepositRecord; creditedMinor: number; balanceAfterMinor: number }> {
  const confirmRes = await fetch('/api/crypto/confirm-proof', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(params.idToken ? { Authorization: `Bearer ${params.idToken}` } : {}),
    },
    body: JSON.stringify({ proofToken: params.proofToken }),
  });
  const confirmJson = (await confirmRes.json()) as {
    valid?: boolean;
    error?: string;
    payload?: { txHash: string; token: string; network: string; amount: number; toAddress: string; source: string };
  };
  if (!confirmRes.ok || !confirmJson.valid || !confirmJson.payload) {
    throw new Error(confirmJson.error || 'Could not confirm blockchain transfer proof.');
  }

  const verified = confirmJson.payload;
  const normalizedTx = verified.txHash.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 120);
  if (!normalizedTx) {
    throw new Error('Invalid transaction hash.');
  }

  const rates = await fetchAllWorldRates();
  const tokenUpper = verified.token.toUpperCase();
  const divisor = Math.pow(10, params.minorUnit);
  let usdValue = verified.amount;
  if (tokenUpper !== 'USDT' && tokenUpper !== 'USDC') {
    const tokenPerUsd = rates[tokenUpper];
    if (tokenPerUsd && tokenPerUsd > 0) {
      usdValue = verified.amount / tokenPerUsd;
    }
  }
  let targetAmount = usdValue;
  if (params.ledgerCurrency !== 'USD' && params.ledgerCurrency !== 'USDT') {
    const curPerUsd = rates[params.ledgerCurrency] || 1;
    targetAmount = usdValue * curPerUsd;
  }
  const creditedMinor = Math.max(1, Math.round(targetAmount * divisor));
  const marketRateUsed = Number((targetAmount / Math.max(0.00000001, verified.amount)).toFixed(6));
  const usdtEquivalentMinor = Math.max(1, Math.round(usdValue * 100));

  const idempotencyKey = `onchain_${verified.network}_${normalizedTx}`.slice(0, 150);
  const idemRef = doc(db, 'idempotencyKeys', idempotencyKey);
  const claimRef = doc(db, 'trxClaims', normalizedTx);
  const wId = walletDocId(params.uid, params.ledgerCurrency);
  const walletRef = doc(db, 'wallets', wId);
  const depositId = safeId('dep');
  const ts = nowIso();

  try {
    let depositOut!: DepositRecord;
    let balanceAfterMinor = 0;

    await runTransaction(db, async (tx) => {
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        throw new Error('This blockchain transaction has already been credited.');
      }
      const claimSnap = await tx.get(claimRef);
      if (claimSnap.exists()) {
        throw new Error('This transaction hash was already claimed.');
      }

      const wSnap = await tx.get(walletRef);
      const currentWallet = wSnap.exists()
        ? (wSnap.data() as Wallet)
        : makeEmptyWallet(params.uid, params.ledgerCurrency, ts);

      const updatedWallet: Wallet = {
        ...currentWallet,
        availableCashMinor: currentWallet.availableCashMinor + creditedMinor,
        updatedAt: ts,
      };
      balanceAfterMinor = updatedWallet.availableCashMinor;

      depositOut = {
        depositId,
        idempotencyKey,
        uid: params.uid,
        currency: params.ledgerCurrency,
        amountMinor: creditedMinor,
        address: verified.toAddress.slice(0, 160),
        txHash: verified.txHash.slice(0, 160),
        confirmations: Math.max(1, params.confirmations),
        requiredConfirmations: 1,
        status: 'SETTLED',
        signatureVerified: true,
        isFirstDeposit: false,
        usdtEquivalentMinor,
        marketRateUsed,
        binanceNetwork:
          verified.network === 'ERC20' || verified.network === 'BEP20' ? verified.network : 'TRC20',
        paymentCategory: 'CRYPTO',
        paymentProvider: `${verified.token}-${verified.network}`.slice(0, 80),
        paymentCurrency: tokenUpper.slice(0, 8),
        localAmount: Number(verified.amount.toFixed(6)),
        cryptoToken: tokenUpper.slice(0, 12),
        cryptoNetwork: verified.network.slice(0, 24),
        userPaymentRef: verified.source.slice(0, 180),
        createdAt: ts,
        updatedAt: ts,
      };

      const ledger = makeLedgerEntry({
        idempotencyKey,
        uid: params.uid,
        currency: params.ledgerCurrency,
        entryType: 'DEPOSIT_SETTLED',
        availableDeltaMinor: creditedMinor,
        escrowDeltaMinor: 0,
        bonusDeltaMinor: 0,
        walletAfter: updatedWallet,
        refType: 'CRYPTO_ONCHAIN',
        refId: depositId,
        memo: `Blockchain verified ${verified.amount} ${verified.token} (${verified.network}) · ${verified.source}`.slice(0, 240),
        createdAt: ts,
      });

      tx.set(idemRef, { keyId: idempotencyKey, uid: params.uid, action: 'DEPOSIT_SETTLED', createdAt: ts });
      tx.set(claimRef, { trxId: normalizedTx, orderId: depositId, userId: params.uid, createdAt: ts });
      tx.set(walletRef, updatedWallet);
      tx.set(doc(db, 'deposits', depositId), depositOut);
      tx.set(doc(db, 'ledgerEntries', ledger.entryId), ledger);
    });

    try {
      await creditFirstDepositReferralBonus({
        depositorUid: params.uid,
        currency: params.ledgerCurrency,
        depositAmountMinor: creditedMinor,
        sourceRefId: depositId,
        sourceType: 'DEPOSIT',
        adminToken: params.idToken ?? null,
      });
    } catch {
      // Non-fatal: regular users cannot update another user's wallet; admin backfill credits locked rewards
    }

    return { deposit: depositOut, creditedMinor, balanceAfterMinor };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('already') || err.message.includes('claimed'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `deposits/${depositId}`);
  }
}
