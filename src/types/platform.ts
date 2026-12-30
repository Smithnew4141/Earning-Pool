export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'INR' | 'BRL' | 'BDT' | 'RUB' | 'USDT';

export type LedgerEntryType =
  | 'DEPOSIT_SETTLED'
  | 'POOL_HOLD'
  | 'POOL_WIN'
  | 'POOL_RAKE'
  | 'POOL_REFUND'
  | 'REF_BONUS_LOCK'
  | 'REF_BONUS_UNLOCK'
  | 'WITHDRAW_HOLD'
  | 'P2P_WITHDRAW_FEE'
  | 'WITHDRAW_SETTLED'
  | 'WITHDRAW_REFUND'
  | 'ADMIN_ADJUSTMENT';

export type RoomStatus = 'WAITING' | 'LOCKED_20S' | 'SETTLED' | 'CANCELLED_REFUND';

export type WithdrawalStatus =
  | 'PENDING_APPROVAL'
  | 'ON_HOLD'
  | 'APPROVED'
  | 'SETTLED'
  | 'DISPUTED'
  | 'REJECTED_REFUNDED';

export type AdminPermissionKey =
  | 'manage_deposits'
  | 'manage_withdrawals'
  | 'manage_users'
  | 'manage_config'
  | 'manage_treasury'
  | 'manage_support'
  | 'manage_qa';

export const ALL_ADMIN_PERMISSIONS: ReadonlyArray<{
  key: AdminPermissionKey;
  label: string;
  description: string;
}> = [
  {
    key: 'manage_deposits',
    label: 'Deposit Maintenance',
    description: 'Approve/reject deposits, generate simulated deposits, and toggle deposit switches',
  },
  {
    key: 'manage_withdrawals',
    label: 'Withdrawal Maintenance',
    description: 'Approve/settle/hold/refund withdrawals, resolve disputes, and toggle withdrawal switches',
  },
  {
    key: 'manage_users',
    label: 'Users & System Accounts',
    description: 'View/manage accounts, mark & approve System User Accounts, and adjust balances',
  },
  {
    key: 'manage_config',
    label: 'Configuration',
    description: 'Manage global rules, payment methods, rate spread, and integration setup bars',
  },
  {
    key: 'manage_treasury',
    label: 'Treasury & Reserves',
    description: 'Monitor solvency coverage and update hot/cold reserves',
  },
  {
    key: 'manage_support',
    label: 'Live Chat Support',
    description: 'View and reply to customer live chat support threads',
  },
  {
    key: 'manage_qa',
    label: 'QA Suite',
    description: 'Run platform integrity and solvency verification tests',
  },
];

export type SystemAccountStatus = 'PENDING' | 'APPROVED';

export interface UserProfile {
  uid: string;
  accountId?: string;
  displayName: string;
  photoURL?: string;
  referralCode: string;
  referredByUid?: string;
  defaultCurrency: CurrencyCode;
  role: 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN';
  status: 'ACTIVE' | 'FROZEN' | 'ERASED';
  kycTier: 'BASIC' | 'VERIFIED' | 'ENHANCED';
  withdrawalsEnabled?: boolean;
  isSystemAccount?: boolean;
  systemAccountStatus?: SystemAccountStatus;
  systemAccountNote?: string;
  permissions?: AdminPermissionKey[];
  erased: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone: string;
  address: string;
  country: string;
  ageVerified: boolean;
  updatedAt: string;
}

export interface UserSessionTelemetry {
  sessionId: string;
  uid: string;
  ipAddress: string;
  asn: string;
  geoCountry: string;
  isVpnProxy: boolean;
  deviceId: string;
  userAgent: string;
  status: 'ACTIVE' | 'REVOKED';
  createdAt: string;
  lastSeenAt: string;
}

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  name: string;
  minorUnit: number;
  fxPerUsd: number;
  depositsEnabled: boolean;
  withdrawalsEnabled: boolean;
  minDepositMinor: number;
  minWithdrawMinor: number;
  networkFeeMinor: number;
  platformFeeBps: number;
  updatedAt: string;
}

export interface SlabConfig {
  slabId: string;
  currency: CurrencyCode;
  slabNumber: number;
  stakeMinor: number;
  rakeBps: number;
  timerSeconds: number;
  waitTimeoutSeconds: number;
  maxPoolSize: number;
  enabled: boolean;
  updatedAt: string;
}

export interface Wallet {
  walletId: string;
  uid: string;
  currency: CurrencyCode;
  availableCashMinor: number;
  escrowLockedMinor: number;
  lockedRefBonusMinor: number;
  poolsPlayedCount: number;
  totalTurnoverMinor: number;
  totalRakeContributedMinor: number;
  updatedAt: string;
}

export interface LedgerEntry {
  entryId: string;
  idempotencyKey: string;
  uid: string;
  currency: CurrencyCode;
  entryType: LedgerEntryType;
  availableDeltaMinor: number;
  escrowDeltaMinor: number;
  bonusDeltaMinor: number;
  balanceAfterAvailable: number;
  balanceAfterEscrow: number;
  balanceAfterBonus: number;
  refType: string;
  refId: string;
  memo: string;
  createdAt: string;
}

export interface Room {
  roomId: string;
  currency: CurrencyCode;
  slabId: string;
  slabNumber: number;
  stakeMinor: number;
  rakeBps: number;
  timerSeconds: number;
  cycle: number;
  status: RoomStatus;
  seatCount: number;
  seatUids: string[];
  seatNames: string[];
  seatBalancesMinor?: number[];
  autoRejoinUids: string[];
  commitHash: string;
  commitEnvelope: string;
  serverSeedRevealed: string;
  winnerUid: string;
  winnerName: string;
  winnerPayoutMinor: number;
  houseRakeMinor: number;
  lockStartedAtMs: number;
  drawAtMs: number;
  waitExpiresAtMs: number;
  isSandbox: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DrawRecord {
  drawId: string;
  roomId: string;
  currency: CurrencyCode;
  slabNumber: number;
  cycle: number;
  totalPoolMinor: number;
  winnerPayoutMinor: number;
  houseRakeMinor: number;
  winnerUid: string;
  winnerName: string;
  commitHash: string;
  serverSeed: string;
  clientSeedDigest: string;
  proofDigest: string;
  seatUids: string[];
  settledAt: string;
}

export interface ReferralRecord {
  referralId: string;
  referrerUid: string;
  referredUid: string;
  referredDisplayName: string;
  currency: CurrencyCode;
  firstDepositConfirmed: boolean;
  bonusAmountMinor: number;
  status: 'PENDING_DEPOSIT' | 'LOCKED' | 'UNLOCKED' | 'FLAGGED_ABUSE';
  deviceRiskFlag: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DepositRecord {
  depositId: string;
  idempotencyKey: string;
  uid: string;
  currency: CurrencyCode;
  amountMinor: number;
  address: string;
  txHash: string;
  confirmations: number;
  requiredConfirmations: number;
  status: 'PENDING' | 'SETTLED' | 'REJECTED';
  signatureVerified: boolean;
  isFirstDeposit: boolean;
  usdtEquivalentMinor?: number;
  marketRateUsed?: number;
  binanceNetwork?: 'TRC20' | 'BEP20' | 'ERC20';
  paymentCategory?: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';
  paymentProvider?: string;
  paymentCurrency?: string;
  localAmount?: number;
  cryptoToken?: string;
  cryptoNetwork?: string;
  userPaymentRef?: string;
  isSimulated?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WithdrawalRecord {
  withdrawalId: string;
  idempotencyKey: string;
  uid: string;
  currency: CurrencyCode;
  grossAmountMinor: number;
  platformFeeMinor: number;
  networkFeeMinor: number;
  netPayoutMinor: number;
  destination: string;
  payoutMethod: 'P2P_ESCROW' | 'ON_CHAIN_CRYPTO' | 'BANK_RAIL';
  status: WithdrawalStatus;
  disputeReason: string;
  payoutProvider?: string;
  paymentCategory?: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';
  paymentCurrency?: string;
  localAmount?: number;
  cryptoToken?: string;
  cryptoNetwork?: string;
  usdtEquivalentMinor?: number;
  marketRateUsed?: number;
  createdAt: string;
  updatedAt: string;
}

export interface P2PDispute {
  disputeId: string;
  withdrawalId: string;
  uid: string;
  currency: CurrencyCode;
  amountMinor: number;
  reason: string;
  status: 'OPEN' | 'REFUNDED_TO_USER' | 'SETTLED_TO_MERCHANT';
  resolutionNote: string;
  resolvedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MakerCheckerRequest {
  reqId: string;
  uid: string;
  currency: CurrencyCode;
  bucket: 'AVAILABLE_CASH' | 'LOCKED_REF_BONUS';
  deltaMinor: number;
  reason: string;
  makerUid: string;
  makerEmail: string;
  checkerUid: string;
  checkerEmail: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  updatedAt: string;
}

export interface PrivacyRequest {
  reqId: string;
  uid: string;
  requestType: 'EXPORT' | 'ERASURE';
  status: 'PENDING' | 'COMPLETED';
  note: string;
  processedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TreasuryReserve {
  currency: CurrencyCode;
  hotWalletMinor: number;
  coldWalletMinor: number;
  updatedBy: string;
  updatedAt: string;
}

export interface SystemFlags {
  depositsEnabled: boolean;
  withdrawalsEnabled: boolean;
  poolSpawningEnabled: boolean;
  maintenanceMode: boolean;
  restrictedCountries: string[];
  referralBonusBps: number;
  referralMinPools: number;
  referralMinTurnoverMinor: number;
  defaultRakeBps: number;
  defaultTimerSeconds: number;
  binanceUsdtAddress?: string;
  binanceUsdtNetwork?: 'TRC20' | 'BEP20' | 'ERC20';
  updatedAt: string;
}

export interface AdminAuditLog {
  logId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface QATestResult {
  id: string;
  name: string;
  requirement: string;
  status: 'PASS' | 'FAIL';
  detail: string;
  durationMs: number;
}

export type SupportTopic = 'GENERAL' | 'USERNAME_RESET' | 'PASSWORD_RESET' | 'WITHDRAWAL';
export type ChatSenderRole = 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN';

export interface SupportChatThread {
  threadId: string;
  uid: string;
  displayName: string;
  accountId?: string;
  topic: SupportTopic;
  status: 'OPEN' | 'RESOLVED';
  lastMessage: string;
  lastSenderRole: ChatSenderRole;
  unreadForStaff: boolean;
  unreadForUser: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SupportChatMessage {
  messageId: string;
  threadId: string;
  senderUid: string;
  senderName: string;
  senderRole: ChatSenderRole;
  text: string;
  createdAt: string;
}

export interface PaymentMethodConfig {
  configId: string;
  currencyCode: string; // 'GLOBAL' or any ISO code from WORLD_CURRENCIES
  category: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';
  providerId: string; // e.g. 'bKash', 'Alipay', 'PayPal', 'Wire Transfer (SWIFT)', 'USDT'
  displayName: string;
  direction: 'BOTH' | 'DEPOSIT' | 'WITHDRAW';
  receivingAccount: string;
  network?: string;
  instructions?: string;
  minAmount?: number;
  maxAmount?: number;
  enabled: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface SavedUserPaymentMethod {
  methodId: string;
  uid: string;
  direction: 'DEPOSIT' | 'WITHDRAW' | 'BOTH';
  currencyCode: string;
  category: 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';
  providerId: string;
  accountRef: string;
  holderName?: string;
  cryptoToken?: string;
  cryptoNetwork?: string;
  createdAt: string;
  updatedAt: string;
}

export type DepositRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface DepositRequestRecord {
  orderId: string;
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
  trxId: string; // normalized uppercase for case-insensitive uniqueness
  screenshotUrl?: string;
  rateLockToken?: string;
  binanceVerified?: boolean;
  isSimulated?: boolean;
  accountType?: 'REAL' | 'SYSTEM';
  status: DepositRequestStatus;
  reviewedBy: string;
  reviewedNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTransactionAudit {
  txId: string;
  orderId: string;
  userId: string;
  currency: CurrencyCode;
  amountMinor: number;
  balanceBeforeMinor: number;
  balanceAfterMinor: number;
  source: 'MANUAL_ADMIN' | 'SMS_AUTO_MATCH' | 'BINANCE_AUTO_VERIFY' | 'BINANCE_PAY' | 'SIMULATED_SYSTEM';
  trxId: string;
  actorUid: string;
  isSimulated?: boolean;
  createdAt: string;
}

export interface ReceivedSmsPaymentRecord {
  paymentId: string;
  trxId: string;
  amount: number;
  senderNumber: string;
  provider: string;
  rawSnippet: string;
  status: 'UNUSED' | 'MATCHED';
  matchedOrderId?: string;
  receivedAt: string;
}

export type AudioSlotKey =
  | 'backgroundMusic'
  | 'uiClick'
  | 'joinSeat'
  | 'roundLock'
  | 'countdown'
  | 'spinStart'
  | 'winnerAnnouncement'
  | 'winnerFanfare'
  | 'otherWinner'
  | 'coinsFly'
  | 'coinsArrive'
  | 'newRound';

export interface AudioSlotConfig {
  slot: AudioSlotKey;
  url: string;
  fileName?: string;
  mimeType?: string;
  volume: number; // 0..1
  enabled: boolean;
  loop: boolean;
  updatedAt: string;
}

export interface AudioGlobalConfig {
  slots: Record<AudioSlotKey, AudioSlotConfig>;
  updatedAt: string;
}

export const AUDIO_SLOT_META: ReadonlyArray<{
  key: AudioSlotKey;
  label: string;
  description: string;
  group: 'background' | 'effects';
}> = [
  {
    key: 'backgroundMusic',
    label: 'Background Music',
    description: 'Looping lobby & game table ambient soundtrack',
    group: 'background',
  },
  {
    key: 'uiClick',
    label: 'Button Click',
    description: 'Menu, navigation, and button tap sound',
    group: 'effects',
  },
  {
    key: 'joinSeat',
    label: 'Join Seat / Pool',
    description: 'Plays when a player sits at the table',
    group: 'effects',
  },
  {
    key: 'roundLock',
    label: 'Round Lock (6/6)',
    description: 'Plays when all 6 seats fill and countdown starts',
    group: 'effects',
  },
  {
    key: 'countdown',
    label: 'Countdown Timer',
    description: 'Tick/bell sound during draw & fill countdowns',
    group: 'effects',
  },
  {
    key: 'spinStart',
    label: 'Winner Spin',
    description: 'Plays as the spotlight cycles across seats',
    group: 'effects',
  },
  {
    key: 'winnerAnnouncement',
    label: 'Winner Announcement',
    description: 'Plays when the winning player banner appears',
    group: 'effects',
  },
  {
    key: 'winnerFanfare',
    label: 'You Won Fanfare',
    description: 'Celebration track when the current user wins',
    group: 'effects',
  },
  {
    key: 'otherWinner',
    label: 'Other Winner Sound',
    description: 'Chord played when another player wins the round',
    group: 'effects',
  },
  {
    key: 'coinsFly',
    label: 'Coins Flying',
    description: 'Plays while prize coins fly to the winner seat',
    group: 'effects',
  },
  {
    key: 'coinsArrive',
    label: 'Coins Arrival',
    description: 'Plays when prize coins land on the winner',
    group: 'effects',
  },
  {
    key: 'newRound',
    label: 'New Round / Next Table',
    description: 'Plays when advancing to the next table cycle',
    group: 'effects',
  },
];
