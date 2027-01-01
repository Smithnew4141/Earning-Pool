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
  | 'manage_referrals'
  | 'manage_config'
  | 'manage_themes'
  | 'manage_music'
  | 'manage_treasury'
  | 'manage_support'
  | 'manage_qa';

export const ALL_ADMIN_PERMISSIONS: ReadonlyArray<{
  key: AdminPermissionKey;
  label: string;
  description: string;
}> = [
  {
    key: 'manage_treasury',
    label: 'Treasury & Reserves',
    description: 'Monitor solvency coverage and update hot/cold reserves',
  },
  {
    key: 'manage_deposits',
    label: 'Deposit & Withdraw (Deposits)',
    description: 'Operate the Deposit section inside Deposit & Withdraw menu',
  },
  {
    key: 'manage_withdrawals',
    label: 'Deposit & Withdraw (Withdrawals)',
    description: 'Operate the Withdrawal section inside Deposit & Withdraw menu',
  },
  {
    key: 'manage_users',
    label: 'Users, Roles & Permissions',
    description: 'Create/manage Moderators, Editors, and Users, and adjust balances',
  },
  {
    key: 'manage_referrals',
    label: 'Referrals & MLM Chain',
    description: 'View referral hierarchy, bonus rates, and chain audit entries',
  },
  {
    key: 'manage_support',
    label: 'Live Chat Support',
    description: 'View and reply to customer live chat support threads',
  },
  {
    key: 'manage_music',
    label: 'Custom Music',
    description: 'Upload and assign custom background and effect audio slots',
  },
  {
    key: 'manage_themes',
    label: 'Themes & Margins',
    description: 'Customize board themes, rail thickness, spacing, and role toggles',
  },
  {
    key: 'manage_config',
    label: 'Configuration & Policies',
    description: 'Manage global rules, quick payment integration, and policies',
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

export type TelemetryAuthMethod = 'GOOGLE' | 'EMAIL' | 'EMAIL_OTP' | 'PHONE' | 'REFERRAL' | 'UNKNOWN';
export type MediaPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported' | 'skipped';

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
  // Enhanced tracking metadata (optional for backward compatibility)
  displayName?: string;
  email?: string;
  phone?: string;
  authMethod?: TelemetryAuthMethod;
  referredByCode?: string;
  deviceName?: string;
  deviceModel?: string;
  osName?: string;
  browserName?: string;
  screenResolution?: string;
  timezone?: string;
  countryName?: string;
  location?: string;
  geoCoords?: string;
  isp?: string;
  macAddress?: string;
  cameraPermission?: MediaPermissionState;
  micPermission?: MediaPermissionState;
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
  qrCodeUrl?: string; // Safe https:// URL or compressed data:image/(png|jpeg|jpg|webp);base64,... string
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
  | 'openingMusic'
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

export type CountdownAudioStyle = 'heartbeat_bell' | 'intense_heartbeat' | 'classic_bell';

export interface CountdownAudioConfig {
  enabled: boolean;
  thresholdSec: number; // 5..30, default 15
  heartbeatEnabled: boolean;
  bellEnabled: boolean;
  heartbeatVolume: number; // 0..1
  bellVolume: number; // 0..1
  style: CountdownAudioStyle;
  bpmStart: number; // 50..120
  bpmEnd: number; // 80..180
  updatedAt: string;
}

export interface AudioGlobalConfig {
  slots: Record<AudioSlotKey, AudioSlotConfig>;
  countdownConfig?: CountdownAudioConfig;
  updatedAt: string;
}

export const AUDIO_SLOT_META: ReadonlyArray<{
  key: AudioSlotKey;
  label: string;
  description: string;
  group: 'background' | 'effects';
}> = [
  {
    key: 'openingMusic',
    label: 'Game Opening Music',
    description: 'Welcome fanfare played when the game opens and user signs in',
    group: 'background',
  },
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

export type BoardFeltTheme = 'emerald' | 'royal_blue' | 'crimson' | 'imperial_purple' | 'obsidian';
export type BoardRailTheme = 'walnut_gold' | 'obsidian_gold' | 'rose_gold' | 'platinum';

export interface RoleToggleSettings {
  adminCustomThemesEnabled: boolean;
  editorPortalEnabled: boolean;
  editorCanSetUserBonus: boolean;
  moderatorPortalEnabled: boolean;
  moderatorCanSetEditorBonus: boolean;
  userCanReferUsers: boolean;
}

export type BoardCharacterAnimationStyle = 'float' | 'bounce' | 'sway' | 'pulse' | 'spin' | 'none';

export interface BoardCharacterConfig {
  enabled: boolean;
  label: string;
  images: string[];
  randomizeImage: boolean;
  changeIntervalSec: number;
  animationStyle: BoardCharacterAnimationStyle;
  showCaption: boolean;
}

export interface PlatformAppearanceConfig {
  feltTheme: BoardFeltTheme;
  railTheme: BoardRailTheme;
  accentHex: string;
  boardBackgroundHex: string;
  outerRailPaddingPx: number;
  innerBezelPaddingPx: number;
  boardOuterMarginPx: number;
  buttonGapPx: number;
  buttonRowGapPx: number;
  bottomSafeMarginPx: number;
  profileTopMarginPx?: number;
  roleToggles: RoleToggleSettings;
  boardCharacter?: BoardCharacterConfig;
  updatedAt: string;
}

export interface ReferralTierRates {
  adminToModeratorPct: number;
  moderatorToEditorPct: number;
  editorToUserPct: number;
  userToUserPct: number;
  shareRewardUsd?: number;
  updatedByRole: 'ADMIN' | 'MODERATOR' | 'EDITOR';
  updatedAt: string;
}

export interface ReferralHierarchyNode {
  uid: string;
  displayName: string;
  email?: string;
  phone?: string;
  role: 'ADMIN' | 'MODERATOR' | 'EDITOR' | 'USER';
  referralCode: string;
  parentUid: string;
  parentCode: string;
  parentRole: 'ADMIN' | 'MODERATOR' | 'EDITOR' | 'USER' | '';
  chainCodes: string[];
  chainUids: string[];
  createdAt: string;
}

export interface ReferralAuditLogEntry {
  logId: string;
  eventType: 'ACCOUNT_LINKED' | 'USER_REFERRED' | 'BONUS_RATE_UPDATED' | 'ROLE_CREATED';
  actorUid: string;
  actorName: string;
  actorRole: 'ADMIN' | 'MODERATOR' | 'EDITOR' | 'USER';
  targetUid: string;
  targetName: string;
  targetRole: 'ADMIN' | 'MODERATOR' | 'EDITOR' | 'USER';
  directParentCode: string;
  fullChainCodes: string[];
  note: string;
  createdAt: string;
}

export type MerchantKycStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';
export type MerchantAccountStatus = 'ACTIVE' | 'CLOSED' | 'REMOVED';

export interface MerchantRecord {
  merchantId: string;
  fullName: string;
  businessName: string;
  email: string;
  phone: string;
  country: string;
  kycDocType: 'NATIONAL_ID' | 'PASSPORT' | 'DRIVING_LICENSE' | 'BUSINESS_REG';
  kycDocNumber: string;
  kycStatus: MerchantKycStatus;
  agreedToMerchantPolicy: boolean;
  status: MerchantAccountStatus;
  commissionBonusPct: number;
  flatRewardMinor: number;
  totalRewardsEarnedMinor: number;
  retainedPersonalData: boolean;
  closedAt?: string;
  closedBy?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MerchantRewardConfig {
  defaultCommissionPct: number;
  defaultFlatRewardMinor: number;
  kycRequired: boolean;
  updatedAt: string;
}

export interface PlatformPoliciesConfig {
  gamePolicyTitle: string;
  gamePolicyBody: string;
  privacyPolicyBody: string;
  merchantPolicyTitle: string;
  merchantPolicyBody: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AdminElementStyle {
  widthPct?: number; // 30..100
  paddingPx?: number; // 4..64
  borderRadiusPx?: number; // 0..40
  fontScale?: number; // 0.75..1.45
  bgHex?: string;
  borderHex?: string;
  textHex?: string;
}

export interface AdminLayoutConfig {
  contentWidthPct: number; // 50..100
  sidePaddingPx: number; // 8..64
  sectionGapPx: number; // 8..56
  navGapPx: number; // 8..36
  navFontSizePx: number; // 11..18
  cardRadiusPx: number; // 0..32
  cardPaddingPx: number; // 8..48
  fontScale: number; // 0.85..1.25
  bgHex: string;
  headerBgHex: string;
  headerBorderHex: string;
  cardBgHex: string;
  textHex: string;
  accentHex: string;
  elements: Record<string, AdminElementStyle>;
  updatedAt: string;
}

// ===== SECURE P2P MARKETPLACE (BINANCE P2P-STYLE) =====

export type P2PAsset = 'USDT' | 'USD' | 'EUR' | 'GBP' | 'INR' | 'BRL' | 'BDT' | 'RUB';
export type P2PAdSide = 'BUY' | 'SELL';
export type P2POrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID_CONFIRMING'
  | 'RELEASED'
  | 'CANCELLED'
  | 'EXPIRED_REFUNDED'
  | 'DISPUTED'
  | 'RESOLVED_BUYER'
  | 'RESOLVED_SELLER';

export interface P2PAd {
  adId: string;
  ownerUid: string;
  ownerName: string;
  ownerVerifiedMerchant: boolean;
  ownerCompletedOrders: number;
  ownerCompletionRate: number; // 0..100
  side: P2PAdSide; // Advertiser wants to BUY or SELL asset
  asset: P2PAsset;
  fiatCurrency: string; // e.g. BDT, INR, USD
  country: string;
  unitPrice: number; // fiat per 1 unit of asset
  totalAmount: number;
  availableAmount: number;
  minLimitFiat: number;
  maxLimitFiat: number;
  paymentMethods: string[];
  paymentWindowMin: number; // 15, 30, 45
  terms: string;
  status: 'ACTIVE' | 'PAUSED' | 'CLOSED';
  createdAt: string;
  updatedAt: string;
}

export interface P2POrderMessage {
  messageId: string;
  orderId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'BUYER' | 'SELLER' | 'ADMIN' | 'MODERATOR' | 'SYSTEM';
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
  createdAt: string;
}

export interface P2POrder {
  orderId: string;
  adId: string;
  asset: P2PAsset;
  fiatCurrency: string;
  country: string;
  unitPrice: number;
  assetAmount: number;
  fiatAmount: number;
  feeAmount: number;
  buyerUid: string;
  buyerName: string;
  sellerUid: string;
  sellerName: string;
  paymentMethod: string;
  paymentWindowMin: number;
  status: P2POrderStatus;
  escrowLocked: boolean;
  escrowAmount: number;
  receiptUrl?: string;
  receiptName?: string;
  disputeReason?: string;
  disputeOpenedBy?: string;
  resolutionNote?: string;
  resolvedBy?: string;
  expiresAtMs: number;
  paidAt?: string;
  releasedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface P2PBalanceBucket {
  available: number;
  escrowLocked: number;
}

export type P2PKycDocumentType = 'NATIONAL_ID' | 'PASSPORT' | 'DRIVERS_LICENSE';

export interface P2PKycDocuments {
  idDocType: P2PKycDocumentType;
  idDocNumber: string;
  idFrontUrl: string;
  idFrontName: string;
  idBackUrl?: string;
  idBackName?: string;
  selfieUrl: string;
  selfieName: string;
  submittedAt: string;
}

export interface P2PSecurityProfile {
  uid: string;
  profileCreated?: boolean;
  p2pNickname?: string;
  bio?: string;
  country?: string;
  defaultFiatCurrency?: string;
  dateOfBirth?: string;
  address?: string;
  idDocType?: P2PKycDocumentType;
  idDocNumberMasked?: string;
  twoFaEnabled: boolean;
  antiPhishingCode: string;
  kycFullName: string;
  kycStatus: 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  kycSubmittedAt?: string;
  kycReviewedAt?: string;
  kycReviewedBy?: string;
  kycRejectionReason?: string;
  hasKycDocuments?: boolean;
  kycFrontUploaded?: boolean;
  kycBackUploaded?: boolean;
  kycSelfieUploaded?: boolean;
  linkedAccountName: string;
  nameMatched: boolean;
  verifiedMerchant: boolean;
  merchantDepositUsd: number;
  cooldownUntilMs: number;
  completedOrders: number;
  cancelledOrders: number;
  disputeCount: number;
  frozen: boolean;
  updatedAt: string;
}

export interface P2PAuditLog {
  logId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: 'ORDER' | 'AD' | 'SECURITY' | 'SETTINGS' | 'WALLET' | 'KYC';
  targetId: string;
  summary: string;
  ipAddress: string;
  deviceId: string;
  createdAt: string;
}

export interface P2PRiskAlert {
  alertId: string;
  uid: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  reason: string;
  orderId?: string;
  createdAt: string;
}

export interface P2PSettings {
  enabled: boolean;
  feeBps: number; // e.g. 25 = 0.25%
  defaultPaymentWindowMin: number;
  cooldownMinutes: number;
  minMerchantDepositUsd: number;
  require2FaForRelease: boolean;
  updatedAt: string;
}

// ---------- Notification Settings & Dispatch System ----------
export type NotificationEventKey =
  | 'user_registration'
  | 'referral'
  | 'deposit_request'
  | 'deposit_complete'
  | 'withdrawal_request'
  | 'withdraw_complete'
  | 'live_chat_request'
  | 'live_chat_message'
  | 'merchant_registration'
  | 'system_error_warning';

export type StaffNotificationRole = 'ADMIN' | 'MODERATOR' | 'EDITOR';
export type NotificationRecipientRole = StaffNotificationRole | 'USER';
export type NotificationSeverity = 'info' | 'success' | 'warning' | 'error';
export type NotificationTargetMode = 'USERNAME' | 'USER_ID' | 'REFERRAL_CODE' | 'ROLE';
export type NotificationBroadcastGroup =
  | 'ALL_USERS'
  | 'ALL_MODERATORS'
  | 'ALL_EDITORS'
  | 'ALL_STAFF'
  | 'EVERYONE';

export const NOTIFICATION_EVENTS_META: ReadonlyArray<{
  key: NotificationEventKey;
  label: string;
  description: string;
  defaultSeverity: NotificationSeverity;
  group: 'Users' | 'Finance' | 'Support' | 'System';
}> = [
  {
    key: 'user_registration',
    label: 'User Registration',
    description: 'Triggered when a new user signs up or creates an account.',
    defaultSeverity: 'info',
    group: 'Users',
  },
  {
    key: 'referral',
    label: 'Referral',
    description: 'Triggered when a referral code is linked or a referral signup occurs.',
    defaultSeverity: 'success',
    group: 'Users',
  },
  {
    key: 'deposit_request',
    label: 'Deposit Request',
    description: 'Triggered when a user submits a new deposit request for verification.',
    defaultSeverity: 'warning',
    group: 'Finance',
  },
  {
    key: 'deposit_complete',
    label: 'Deposit Complete',
    description: 'Triggered when a deposit is verified, approved, and credited.',
    defaultSeverity: 'success',
    group: 'Finance',
  },
  {
    key: 'withdrawal_request',
    label: 'Withdrawal Request',
    description: 'Triggered when a user requests a new withdrawal payout.',
    defaultSeverity: 'warning',
    group: 'Finance',
  },
  {
    key: 'withdraw_complete',
    label: 'Withdraw Complete',
    description: 'Triggered when a withdrawal payout is approved or settled.',
    defaultSeverity: 'success',
    group: 'Finance',
  },
  {
    key: 'live_chat_request',
    label: 'Live Chat Request',
    description: 'Triggered when a user opens a new live support chat thread.',
    defaultSeverity: 'info',
    group: 'Support',
  },
  {
    key: 'live_chat_message',
    label: 'Live Chat Message',
    description: 'Triggered when a user sends a new message in live support chat.',
    defaultSeverity: 'info',
    group: 'Support',
  },
  {
    key: 'merchant_registration',
    label: 'Merchant Registration',
    description: 'Triggered when a merchant submits a registration application.',
    defaultSeverity: 'warning',
    group: 'Users',
  },
  {
    key: 'system_error_warning',
    label: 'System Error / Warning',
    description: 'Triggered on system errors, security warnings, or failed critical actions.',
    defaultSeverity: 'error',
    group: 'System',
  },
];

export interface RoleNotificationPrefs {
  events: Record<NotificationEventKey, boolean>;
  toastEnabled: boolean;
  soundEnabled: boolean;
}

export interface NotificationSettingsConfig {
  roles: Record<StaffNotificationRole, RoleNotificationPrefs>;
  updatedAt: string;
  updatedBy: string;
}

export interface NotificationRecord {
  id: string;
  kind: 'SYSTEM_EVENT' | 'ADMIN_MESSAGE';
  eventKey?: NotificationEventKey;
  severity: NotificationSeverity;
  title: string;
  message: string;
  targetRoles: NotificationRecipientRole[];
  targetUserIds: string[];
  targetSummary: string;
  senderUid: string;
  senderName: string;
  senderRole: NotificationRecipientRole | 'SYSTEM';
  isRead?: boolean;
  createdAt: string;
}

export interface NotificationTargetUser {
  uid: string;
  displayName: string;
  email: string;
  role: NotificationRecipientRole;
  referralCode: string;
  parentCode: string;
  chainCodes: string[];
}

export interface NotificationReferralCodeTarget {
  code: string;
  ownerUid: string;
  ownerName: string;
  ownerRole: NotificationRecipientRole;
  downlineCount: number;
}

export interface NotificationInboxResponse {
  items: NotificationRecord[];
  unreadCount: number;
  callerRole: NotificationRecipientRole;
  rolePrefs: {
    toastEnabled: boolean;
    soundEnabled: boolean;
  };
}

// ---------- Custom Board Animations ----------
export type BoardAnimationType =
  | 'pulse_orb'
  | 'floating_spark'
  | 'rotating_ring'
  | 'glow_wave'
  | 'neon_frame'
  | 'star_twinkle'
  | 'badge_bounce'
  | 'confetti_burst';

export interface BoardAnimationItem {
  id: string;
  name: string;
  type: BoardAnimationType;
  color: string;
  secondaryColor: string;
  sizePx: number;
  xPct: number;
  yPct: number;
  speedSec: number;
  opacity: number;
  label?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---------- Board Advertisements & Global Announcements ----------
export type PlatformPopupKind = 'ad' | 'announcement';
export type PlatformPopupTarget = 'board' | 'all';
export type PlatformPopupAnimation = 'none' | 'pulse' | 'float' | 'glow' | 'bounce' | 'slide' | 'zoom';
export type PlatformPopupSize = 'compact' | 'medium' | 'large';

export interface PlatformPopupItem {
  id: string;
  kind: PlatformPopupKind;
  title: string;
  message: string;
  imageUrl?: string;
  videoUrl?: string;
  customHtml?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  target: PlatformPopupTarget;
  targetUserIds?: string[];
  animationStyle?: PlatformPopupAnimation;
  displaySize?: PlatformPopupSize;
  durationSec?: number; // 0 = manual close only; >0 = auto-close timer
  bgHex?: string;
  accentHex?: string;
  textHex?: string;
  onlyFreeMode: boolean;
  enabled: boolean;
  priority: number;
  createdAt: string;
  updatedAt: string;
}

// ---------- Free Mode (Demo) vs Premium (Real-Money) ----------
export interface GameModeConfig {
  freeModeEnabled: boolean;
  freeModeAdsEnabled: boolean;
  defaultDemoCreditsMinor: number;
  dailyDemoRefillMinor: number;
  maxDemoStakeMinor: number;
  demoRefillEnabled: boolean;
  freeModeLabel: string;
  premiumModeLabel: string;
  freeModeNotice: string;
  updatedAt: string;
  updatedBy: string;
}

export interface DemoWalletRecord {
  uid: string;
  displayName: string;
  balanceMinor: number;
  lastRefillDate: string;
  totalRefills: number;
  updatedAt: string;
}

// ---------- Live Session Presence & Offline Rejoin Lock ----------
export interface PlayerPresenceEntry {
  uid: string;
  displayName: string;
  roomId: string;
  roundKey: string;
  status: 'online' | 'offline';
  lastSeenMs: number;
  offlineSinceMs?: number;
  lockedUntilRoundEnds: boolean;
}

// ---------- System Credit Account (Board Escrow & System Charge Ledger) ----------
export type SystemCreditEntryType =
  | 'STAKE_COLLECTED'
  | 'SYSTEM_CHARGE_CREDIT'
  | 'PRIZE_DISBURSED'
  | 'ADMIN_CREDIT'
  | 'ADMIN_DEBIT';

export interface SystemCreditConfig {
  accountName: string;
  accountId: string;
  defaultCurrency: CurrencyCode;
  systemChargeBps: number; // e.g. 1000 = 10%
  autoCollectStakes: boolean;
  autoCreditCharges: boolean;
  minReserveMinor: number;
  notes: string;
  updatedAt: string;
  updatedBy: string;
}

export interface SystemCreditCurrencySummary {
  currency: CurrencyCode;
  totalStakesCollectedMinor: number;
  totalChargesEarnedMinor: number;
  totalPrizesDisbursedMinor: number;
  adminNetAdjustmentMinor: number;
  netBalanceMinor: number;
}

export interface SystemCreditLedgerEntry {
  entryId: string;
  idempotencyKey: string;
  type: SystemCreditEntryType;
  currency: CurrencyCode;
  amountMinor: number; // signed: positive = credit to system account, negative = debit from system account
  roomId?: string;
  cycle?: number;
  actorUid?: string;
  note: string;
  balanceAfterMinor: number;
  createdAt: string;
}

export interface SystemCreditState {
  config: SystemCreditConfig;
  summaries: Record<string, SystemCreditCurrencySummary>;
  ledger: SystemCreditLedgerEntry[];
}
