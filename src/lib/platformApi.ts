import { auth } from './firebase';
import type {
  AdminAuditLog,
  AdminLayoutConfig,
  AudioGlobalConfig,
  BoardAnimationItem,
  BoardCharacterConfig,
  BoardFeltTheme,
  BoardRailTheme,
  CountdownAudioConfig,
  DemoWalletRecord,
  GameModeConfig,
  MerchantAccountStatus,
  MerchantKycStatus,
  MerchantRecord,
  MerchantRewardConfig,
  NotificationBroadcastGroup,
  NotificationEventKey,
  NotificationInboxResponse,
  NotificationRecord,
  NotificationReferralCodeTarget,
  NotificationSettingsConfig,
  NotificationSeverity,
  NotificationTargetMode,
  NotificationTargetUser,
  PlatformAppearanceConfig,
  PlatformPoliciesConfig,
  PlatformPopupItem,
  PlayerPresenceEntry,
  ReferralAuditLogEntry,
  ReferralHierarchyNode,
  ReferralTierRates,
  StaffNotificationRole,
  SystemCreditConfig,
  SystemCreditEntryType,
  SystemCreditState,
} from '../types/platform';

const APPEARANCE_CACHE_KEY = 'ep_platform_appearance_v1';
export const APPEARANCE_UPDATED_EVENT = 'ep-appearance-updated';
export const POLICIES_UPDATED_EVENT = 'ep-policies-updated';
export const APK_CONFIG_UPDATED_EVENT = 'ep-apk-config-updated';
export const REFERRAL_RATES_UPDATED_EVENT = 'ep-referral-rates-updated';
export const ADMIN_LAYOUT_UPDATED_EVENT = 'ep-admin-layout-updated';
export const MERCHANTS_UPDATED_EVENT = 'ep-merchants-updated';
export const NOTIFICATIONS_UPDATED_EVENT = 'ep-notifications-updated';

export const DEFAULT_BOARD_CHARACTER_CONFIG: BoardCharacterConfig = {
  enabled: true,
  label: 'Pool Host',
  images: [],
  randomizeImage: false,
  changeIntervalSec: 6,
  animationStyle: 'float',
  showCaption: true,
};

export const DEFAULT_APPEARANCE_CONFIG: PlatformAppearanceConfig = {
  feltTheme: 'emerald',
  railTheme: 'walnut_gold',
  accentHex: '#EAB308',
  boardBackgroundHex: '#060509',
  outerRailPaddingPx: 18,
  innerBezelPaddingPx: 6,
  boardOuterMarginPx: 12,
  buttonGapPx: 14,
  buttonRowGapPx: 14,
  bottomSafeMarginPx: 16,
  profileTopMarginPx: 12,
  roleToggles: {
    adminCustomThemesEnabled: true,
    editorPortalEnabled: true,
    editorCanSetUserBonus: true,
    moderatorPortalEnabled: true,
    moderatorCanSetEditorBonus: true,
    userCanReferUsers: true,
  },
  boardCharacter: DEFAULT_BOARD_CHARACTER_CONFIG,
  updatedAt: new Date(0).toISOString(),
};

export const FELT_THEME_STYLES: Record<
  BoardFeltTheme,
  { label: string; feltGradient: string; ambientGlow: string; outerGlow: string }
> = {
  emerald: {
    label: 'Classic Emerald',
    feltGradient: 'radial-gradient(ellipse 75% 65% at 50% 38%, #1E9E6E 0%, #0F6E48 44%, #07422A 78%, #032114 100%)',
    ambientGlow: 'rgba(16,130,86,0.42)',
    outerGlow: 'rgba(16,185,129,0.34)',
  },
  royal_blue: {
    label: 'Royal Sapphire',
    feltGradient: 'radial-gradient(ellipse 75% 65% at 50% 38%, #2670C2 0%, #144987 44%, #0A294E 78%, #05152A 100%)',
    ambientGlow: 'rgba(37,99,235,0.4)',
    outerGlow: 'rgba(56,189,248,0.32)',
  },
  crimson: {
    label: 'Imperial Crimson',
    feltGradient: 'radial-gradient(ellipse 75% 65% at 50% 38%, #B52A40 0%, #7C1829 44%, #450C17 78%, #24050B 100%)',
    ambientGlow: 'rgba(185,28,28,0.4)',
    outerGlow: 'rgba(244,63,94,0.3)',
  },
  imperial_purple: {
    label: 'Velvet Amethyst',
    feltGradient: 'radial-gradient(ellipse 75% 65% at 50% 38%, #8338EC 0%, #5821AB 44%, #2F115E 78%, #180833 100%)',
    ambientGlow: 'rgba(124,58,237,0.4)',
    outerGlow: 'rgba(168,85,247,0.32)',
  },
  obsidian: {
    label: 'Obsidian Slate',
    feltGradient: 'radial-gradient(ellipse 75% 65% at 50% 38%, #3A475A 0%, #1F2836 44%, #10161F 78%, #070A0F 100%)',
    ambientGlow: 'rgba(71,85,105,0.38)',
    outerGlow: 'rgba(148,163,184,0.26)',
  },
};

export const RAIL_THEME_STYLES: Record<
  BoardRailTheme,
  { label: string; railGradient: string; bezelGradient: string }
> = {
  walnut_gold: {
    label: 'Walnut & Gold',
    railGradient: 'linear-gradient(155deg, #A46D35 0%, #573114 22%, #B67D40 46%, #3A1F0B 72%, #7D4D20 100%)',
    bezelGradient: 'linear-gradient(180deg, #FFF3B0 0%, #D4A135 38%, #7F5510 72%, #F6D87B 100%)',
  },
  obsidian_gold: {
    label: 'Obsidian & Gold',
    railGradient: 'linear-gradient(155deg, #3D4352 0%, #151820 28%, #4A5161 54%, #0C0E13 82%, #2B303B 100%)',
    bezelGradient: 'linear-gradient(180deg, #FEF08A 0%, #D97706 44%, #713209 78%, #FACC15 100%)',
  },
  rose_gold: {
    label: 'Mahogany & Rose Gold',
    railGradient: 'linear-gradient(155deg, #8A393B 0%, #41161A 28%, #A34749 54%, #280B0E 82%, #6B2A2C 100%)',
    bezelGradient: 'linear-gradient(180deg, #FFE4E6 0%, #E7A18E 42%, #8F4E44 76%, #FECDD3 100%)',
  },
  platinum: {
    label: 'Brushed Platinum',
    railGradient: 'linear-gradient(155deg, #6E798A 0%, #272D38 28%, #8591A3 54%, #151920 82%, #4C5563 100%)',
    bezelGradient: 'linear-gradient(180deg, #FFFFFF 0%, #A8B5C7 42%, #475569 78%, #E2E8F0 100%)',
  },
};

export const DEFAULT_REFERRAL_RATES: ReferralTierRates = {
  adminToModeratorPct: 3,
  moderatorToEditorPct: 2,
  editorToUserPct: 4,
  userToUserPct: 5,
  shareRewardUsd: 20,
  updatedByRole: 'ADMIN',
  updatedAt: new Date(0).toISOString(),
};

export const DEFAULT_POLICIES: PlatformPoliciesConfig = {
  gamePolicyTitle: 'Earning Pool Game Policy',
  gamePolicyBody:
    '1. Fair Draw Integrity: Every 6-seat pool table locks automatically once all seats are filled and uses a verifiable commit-reveal draw mechanism.\n2. Pool & Main Balance Separation: Players transfer funds (minimum $5) from Main Balance to Pool Balance before joining a slab table. Funds may be returned to Main Balance at any time when not locked in an active round.\n3. Account Eligibility: Every Moderator, Editor, and User account must register with a verified email address, valid phone number, and a password of at least 8 characters or digits.\n4. Referral Hierarchy & Audit Protection: Each role displays its direct parent referral code (Admin -> Moderator -> Editor -> User). User-to-user referrals preserve the complete upstream chain in the protected audit log, which only the Admin can delete.\n5. Responsible Participation: Duplicate accounts, collusion, or automated abuse will result in suspension and forfeiture of unverified bonuses.',
  privacyPolicyBody:
    'We collect only essential account details (username, email address, phone number, and optional payment/KYC records for merchants) to operate accounts, process deposits and withdrawals, verify password resets via 6-digit email codes, and maintain auditable referral chains. Personal information is protected server-side, never sold to third parties, and merchant records are retained for compliance and audit integrity even after an account is closed.',
  merchantPolicyTitle: 'Game Merchant Policy',
  merchantPolicyBody:
    '1. Mandatory KYC & Approval: All Payment Merchants must complete identity verification (KYC) and agree to this policy before processing platform liquidity.\n2. Exclusive Admin Oversight: The Payment Merchant Dashboard is strictly operated by the platform Admin, who may add, verify, reject, reward, or remove merchant accounts.\n3. Account Closure & Data Retention: A merchant may request closure of their account at any time. Upon closure, trading privileges stop immediately, while personal and KYC information remains securely stored in the system for financial audit and dispute resolution.\n4. Rewards & Commissions: Merchant bonus percentages and flat rewards are configured solely by the Admin from the backend.',
  updatedAt: new Date(0).toISOString(),
  updatedBy: 'SYSTEM',
};

export function getCachedAppearance(): PlatformAppearanceConfig {
  try {
    const raw = localStorage.getItem(APPEARANCE_CACHE_KEY);
    if (!raw) return DEFAULT_APPEARANCE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PlatformAppearanceConfig>;
    return {
      ...DEFAULT_APPEARANCE_CONFIG,
      ...parsed,
      roleToggles: {
        ...DEFAULT_APPEARANCE_CONFIG.roleToggles,
        ...(parsed.roleToggles || {}),
      },
      boardCharacter: {
        ...DEFAULT_BOARD_CHARACTER_CONFIG,
        ...(parsed.boardCharacter || {}),
        images: Array.isArray(parsed.boardCharacter?.images) ? parsed.boardCharacter.images : [],
      },
    };
  } catch {
    return DEFAULT_APPEARANCE_CONFIG;
  }
}

function cacheAndBroadcastAppearance(cfg: PlatformAppearanceConfig): void {
  try {
    localStorage.setItem(APPEARANCE_CACHE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<PlatformAppearanceConfig>(APPEARANCE_UPDATED_EVENT, { detail: cfg }));
}

export async function fetchWithAdminAuth(
  input: string,
  init: RequestInit = {},
  explicitToken?: string | null
): Promise<Response> {
  const baseHeaders = new Headers(init.headers);
  const candidates: Array<() => Promise<string | null>> = [];
  const trimmedExplicit = explicitToken?.trim() || '';

  if (auth.currentUser) {
    candidates.push(async () => {
      try {
        return (await auth.currentUser?.getIdToken()) || null;
      } catch {
        return null;
      }
    });
  }
  if (trimmedExplicit.length > 10) {
    candidates.push(async () => trimmedExplicit);
  }

  let lastRes: Response | null = null;
  let usedTokens = new Set<string>();

  for (const getTok of candidates) {
    const tok = await getTok();
    if (!tok || usedTokens.has(tok)) continue;
    usedTokens.add(tok);
    const h = new Headers(baseHeaders);
    h.set('Authorization', `Bearer ${tok}`);
    const res = await fetch(input, { ...init, headers: h });
    if (res.status !== 401 && res.status !== 403) {
      return res;
    }
    lastRes = res;
  }

  // Final attempt: force-refresh Firebase ID token in case cached token claims/expiry changed
  if (auth.currentUser) {
    try {
      const freshTok = await auth.currentUser.getIdToken(true);
      if (freshTok && !usedTokens.has(freshTok)) {
        const h = new Headers(baseHeaders);
        h.set('Authorization', `Bearer ${freshTok}`);
        const res = await fetch(input, { ...init, headers: h });
        return res;
      }
    } catch {
      // return lastRes below
    }
  }

  if (lastRes) return lastRes;
  return fetch(input, { ...init, headers: baseHeaders });
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    throw new Error(typeof json.error === 'string' ? json.error : `Request failed (${res.status})`);
  }
  return json as T;
}

// ---------- Appearance / Themes / Margins / Toggles ----------
export async function fetchPlatformAppearance(): Promise<PlatformAppearanceConfig> {
  try {
    const res = await fetch('/api/platform/appearance', { cache: 'no-store' });
    if (!res.ok) return getCachedAppearance();
    const data = (await res.json()) as PlatformAppearanceConfig;
    const merged: PlatformAppearanceConfig = {
      ...DEFAULT_APPEARANCE_CONFIG,
      ...data,
      roleToggles: {
        ...DEFAULT_APPEARANCE_CONFIG.roleToggles,
        ...(data.roleToggles || {}),
      },
      boardCharacter: {
        ...DEFAULT_BOARD_CHARACTER_CONFIG,
        ...(data.boardCharacter || {}),
        images: Array.isArray(data.boardCharacter?.images) ? data.boardCharacter.images : [],
      },
    };
    cacheAndBroadcastAppearance(merged);
    return merged;
  } catch {
    return getCachedAppearance();
  }
}

export async function savePlatformAppearance(
  patch: Partial<PlatformAppearanceConfig>,
  adminToken?: string | null
): Promise<PlatformAppearanceConfig> {
  const res = await fetchWithAdminAuth(
    '/api/platform/appearance',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    },
    adminToken
  );
  const saved = await parseJsonOrThrow<PlatformAppearanceConfig>(res);
  cacheAndBroadcastAppearance(saved);
  return saved;
}

export async function uploadBoardCharacterImage(
  file: File,
  adminToken?: string | null
): Promise<{ url: string; fileName: string }> {
  const res = await fetchWithAdminAuth(
    `/api/platform/character/upload?fileName=${encodeURIComponent(file.name)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
      },
      body: file,
    },
    adminToken
  );
  return parseJsonOrThrow<{ url: string; fileName: string }>(res);
}

export async function deleteBoardCharacterImage(
  fileUrlOrName: string,
  adminToken?: string | null
): Promise<void> {
  const raw = fileUrlOrName.startsWith('/api/platform/character/files/')
    ? fileUrlOrName.slice('/api/platform/character/files/'.length)
    : fileUrlOrName;
  const cleanName = raw.split('/').pop() || '';
  if (!cleanName) return;
  const res = await fetchWithAdminAuth(
    `/api/platform/character/files/${encodeURIComponent(cleanName)}`,
    { method: 'DELETE' },
    adminToken
  );
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

// ---------- Policies ----------
export async function fetchPlatformPolicies(): Promise<PlatformPoliciesConfig> {
  try {
    const res = await fetch('/api/platform/policies', { cache: 'no-store' });
    if (!res.ok) return DEFAULT_POLICIES;
    const data = (await res.json()) as PlatformPoliciesConfig;
    const merged = { ...DEFAULT_POLICIES, ...data };
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(POLICIES_UPDATED_EVENT, { detail: merged }));
    }
    return merged;
  } catch {
    return DEFAULT_POLICIES;
  }
}

export async function savePlatformPolicies(
  patch: Partial<PlatformPoliciesConfig>,
  adminToken?: string | null
): Promise<PlatformPoliciesConfig> {
  const res = await fetchWithAdminAuth(
    '/api/platform/policies',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    },
    adminToken
  );
  const saved = await parseJsonOrThrow<PlatformPoliciesConfig>(res);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POLICIES_UPDATED_EVENT, { detail: saved }));
  }
  return saved;
}

// ---------- Android APK Download Link Config ----------
export interface ApkDownloadConfig {
  available: boolean;
  mode: 'admin_url' | 'env_url' | 'file' | 'none';
  url: string;
  downloadUrl: string;
  versionLabel: string;
  fileSizeBytes?: number;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_APK_CONFIG: ApkDownloadConfig = {
  available: false,
  mode: 'none',
  url: '/download/EarningPool.apk',
  downloadUrl: '',
  versionLabel: '',
};

export async function fetchApkConfig(): Promise<ApkDownloadConfig> {
  try {
    const res = await fetch('/api/platform/apk-config', { cache: 'no-store' });
    if (!res.ok) return DEFAULT_APK_CONFIG;
    const data = (await res.json()) as Partial<ApkDownloadConfig>;
    const merged: ApkDownloadConfig = { ...DEFAULT_APK_CONFIG, ...data };
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(APK_CONFIG_UPDATED_EVENT, { detail: merged }));
    }
    return merged;
  } catch {
    return DEFAULT_APK_CONFIG;
  }
}

export async function saveApkConfig(
  payload: { downloadUrl: string; versionLabel?: string },
  adminToken?: string | null
): Promise<ApkDownloadConfig> {
  const res = await fetchWithAdminAuth(
    '/api/platform/apk-config',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    adminToken
  );
  const saved = await parseJsonOrThrow<ApkDownloadConfig>(res);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APK_CONFIG_UPDATED_EVENT, { detail: saved }));
  }
  return saved;
}

// ---------- Hierarchical Referral MLM ----------
export async function fetchReferralRates(): Promise<ReferralTierRates> {
  try {
    const res = await fetch('/api/referral/config', { cache: 'no-store' });
    if (!res.ok) return DEFAULT_REFERRAL_RATES;
    const data = (await res.json()) as ReferralTierRates;
    const merged = { ...DEFAULT_REFERRAL_RATES, ...data };
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(REFERRAL_RATES_UPDATED_EVENT, { detail: merged }));
    }
    return merged;
  } catch {
    return DEFAULT_REFERRAL_RATES;
  }
}

export async function saveReferralRates(
  rates: Partial<Pick<ReferralTierRates, 'adminToModeratorPct' | 'moderatorToEditorPct' | 'editorToUserPct' | 'userToUserPct' | 'shareRewardUsd'>>,
  token?: string | null
): Promise<ReferralTierRates> {
  const res = await fetchWithAdminAuth(
    '/api/referral/config',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rates),
    },
    token
  );
  const saved = await parseJsonOrThrow<ReferralTierRates>(res);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(REFERRAL_RATES_UPDATED_EVENT, { detail: saved }));
  }
  return saved;
}

const PENDING_REF_STORAGE_KEY = 'ep_pending_ref_code';

function sanitizeRefCode(raw?: string | null): string {
  if (!raw) return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
}

export function captureReferralCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const code = sanitizeRefCode(params.get('ref'));
    if (code.length >= 3 && code !== 'SIGNIN') {
      sessionStorage.setItem(PENDING_REF_STORAGE_KEY, code);
      return code;
    }
  } catch {
    // ignore storage errors
  }
  return getPendingReferralCode();
}

export function getPendingReferralCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const saved = sanitizeRefCode(sessionStorage.getItem(PENDING_REF_STORAGE_KEY));
    return saved.length >= 3 && saved !== 'SIGNIN' ? saved : '';
  } catch {
    return '';
  }
}

export function clearPendingReferralCode(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(PENDING_REF_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function fetchReferralChain(
  token?: string | null,
  opts?: { defaultCode?: string; parentCode?: string }
): Promise<{
  role: 'ADMIN' | 'MODERATOR' | 'EDITOR' | 'USER';
  nodes: ReferralHierarchyNode[];
  myNode: ReferralHierarchyNode | null;
}> {
  const qs = new URLSearchParams();
  const defCode = sanitizeRefCode(opts?.defaultCode);
  const parCode = sanitizeRefCode(opts?.parentCode);
  if (defCode.length >= 3) qs.set('defaultCode', defCode);
  if (parCode.length >= 3) qs.set('parentCode', parCode);
  const url = qs.toString() ? `/api/referral/chain?${qs.toString()}` : '/api/referral/chain';
  const res = await fetchWithAdminAuth(url, {}, token);
  return parseJsonOrThrow(res);
}

export async function linkReferralNode(
  payload: {
    uid: string;
    displayName: string;
    email?: string;
    phone?: string;
    role: 'ADMIN' | 'MODERATOR' | 'EDITOR' | 'USER';
    referralCode: string;
    parentCode?: string;
  },
  token?: string | null
): Promise<{ node: ReferralHierarchyNode }> {
  const res = await fetchWithAdminAuth(
    '/api/referral/link',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    token
  );
  return parseJsonOrThrow(res);
}

export interface ResolvedReferrerInfo {
  found: boolean;
  referrerUid: string;
  referrerCode: string;
  referrerName: string;
  referrerRole: 'ADMIN' | 'MODERATOR' | 'EDITOR' | 'USER';
  ratePct: number;
  depositorName: string;
}

export async function resolveReferrerForUser(
  uid: string,
  refCode?: string,
  adminToken?: string | null
): Promise<ResolvedReferrerInfo | null> {
  try {
    const qs = refCode ? `?refCode=${encodeURIComponent(refCode)}` : '';
    const res = await fetchWithAdminAuth(
      `/api/referral/resolve-referrer/${encodeURIComponent(uid)}${qs}`,
      { cache: 'no-store' },
      adminToken
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<ResolvedReferrerInfo> & { ok?: boolean };
    if (!data.found || !data.referrerUid) return null;
    return {
      found: true,
      referrerUid: data.referrerUid,
      referrerCode: data.referrerCode || '',
      referrerName: data.referrerName || '',
      referrerRole: data.referrerRole || 'USER',
      ratePct: typeof data.ratePct === 'number' ? data.ratePct : 5,
      depositorName: data.depositorName || 'Player',
    };
  } catch {
    return null;
  }
}

export async function fetchReferralPayoutMap(adminToken?: string | null): Promise<{
  rates: ReferralTierRates;
  map: Record<string, Omit<ResolvedReferrerInfo, 'found'>>;
}> {
  const res = await fetchWithAdminAuth('/api/referral/payout-map', { cache: 'no-store' }, adminToken);
  return parseJsonOrThrow(res);
}

export async function fetchReferralAuditLogs(token?: string | null): Promise<ReferralAuditLogEntry[]> {
  const res = await fetchWithAdminAuth('/api/referral/audit-logs', {}, token);
  const data = await parseJsonOrThrow<{ logs: ReferralAuditLogEntry[] }>(res);
  return data.logs || [];
}

export async function deleteReferralAuditLog(logId: string, adminToken?: string | null): Promise<void> {
  const res = await fetchWithAdminAuth(
    `/api/referral/audit-logs/${encodeURIComponent(logId)}`,
    { method: 'DELETE' },
    adminToken
  );
  await parseJsonOrThrow(res);
}

export async function deleteReferralNode(
  uid: string,
  adminToken?: string | null
): Promise<{
  ok: boolean;
  removedUid: string;
  reparentedCount: number;
  purgedLogsCount: number;
}> {
  const res = await fetchWithAdminAuth(
    `/api/referral/nodes/${encodeURIComponent(uid)}`,
    { method: 'DELETE' },
    adminToken
  );
  return parseJsonOrThrow(res);
}

export async function clearAllReferralAuditLogs(adminToken?: string | null): Promise<void> {
  const res = await fetchWithAdminAuth('/api/referral/audit-logs', { method: 'DELETE' }, adminToken);
  await parseJsonOrThrow(res);
}

// ---------- Admin-Only Server Activity Log ----------
export async function fetchAdminActivityLogs(adminToken?: string | null): Promise<AdminAuditLog[]> {
  const res = await fetchWithAdminAuth('/api/admin/activity-logs', {}, adminToken);
  const data = await parseJsonOrThrow<{ ok: boolean; logs?: AdminAuditLog[] }>(res);
  return Array.isArray(data.logs) ? data.logs : [];
}

export async function createAdminActivityLog(
  payload: {
    action: string;
    targetType: string;
    targetId: string;
    summary: string;
  },
  adminToken?: string | null
): Promise<AdminAuditLog> {
  const res = await fetchWithAdminAuth(
    '/api/admin/activity-logs',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    adminToken
  );
  const data = await parseJsonOrThrow<{ ok: boolean; log: AdminAuditLog }>(res);
  return data.log;
}

// ---------- Admin-Only Payment Merchants ----------
export async function fetchMerchantsDashboard(adminToken?: string | null): Promise<{
  merchants: MerchantRecord[];
  config: MerchantRewardConfig;
}> {
  const res = await fetchWithAdminAuth('/api/merchants', {}, adminToken);
  return parseJsonOrThrow(res);
}

export async function createMerchant(
  payload: {
    fullName: string;
    businessName: string;
    email: string;
    phone: string;
    country: string;
    kycDocType: MerchantRecord['kycDocType'];
    kycDocNumber: string;
    agreedToMerchantPolicy: boolean;
    commissionBonusPct?: number;
    flatRewardMinor?: number;
    notes?: string;
  },
  adminToken?: string | null
): Promise<MerchantRecord> {
  const res = await fetchWithAdminAuth(
    '/api/merchants',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    adminToken
  );
  const data = await parseJsonOrThrow<{ merchant: MerchantRecord }>(res);
  return data.merchant;
}

export async function updateMerchant(
  merchantId: string,
  patch: {
    kycStatus?: MerchantKycStatus;
    status?: MerchantAccountStatus;
    commissionBonusPct?: number;
    flatRewardMinor?: number;
    totalRewardsEarnedMinor?: number;
    notes?: string;
  },
  adminToken?: string | null
): Promise<MerchantRecord> {
  const res = await fetchWithAdminAuth(
    `/api/merchants/${encodeURIComponent(merchantId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    },
    adminToken
  );
  const data = await parseJsonOrThrow<{ merchant: MerchantRecord }>(res);
  return data.merchant;
}

export async function closeMerchantAccount(merchantId: string, token?: string | null): Promise<MerchantRecord> {
  const res = await fetchWithAdminAuth(
    `/api/merchants/${encodeURIComponent(merchantId)}/close`,
    { method: 'POST' },
    token
  );
  const data = await parseJsonOrThrow<{ merchant: MerchantRecord }>(res);
  return data.merchant;
}

export async function deleteMerchant(merchantId: string, adminToken?: string | null): Promise<void> {
  const res = await fetchWithAdminAuth(
    `/api/merchants/${encodeURIComponent(merchantId)}`,
    { method: 'DELETE' },
    adminToken
  );
  await parseJsonOrThrow(res);
}

export async function saveMerchantRewardConfig(
  cfg: Partial<MerchantRewardConfig>,
  adminToken?: string | null
): Promise<MerchantRewardConfig> {
  const res = await fetchWithAdminAuth(
    '/api/merchants/config',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cfg),
    },
    adminToken
  );
  const data = await parseJsonOrThrow<{ config: MerchantRewardConfig }>(res);
  return data.config;
}

// ---------- Accounts & 6-Digit Email Password Reset ----------
export async function registerPlatformAccount(
  payload: {
    email: string;
    phone: string;
    password: string;
    displayName?: string;
    role?: 'USER' | 'EDITOR' | 'MODERATOR';
    parentCode?: string;
  },
  adminToken?: string | null
): Promise<{
  ok: boolean;
  uid: string;
  referralCode: string;
  parentCode: string;
  role: 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN';
  token?: string;
  expiresAtMs?: number;
  user?: {
    uid: string;
    email: string;
    displayName: string;
    role: 'USER';
    provider: 'email';
  };
}> {
  const res = await fetchWithAdminAuth(
    '/api/auth/account/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    adminToken
  );
  return parseJsonOrThrow(res);
}

export async function loginPlatformAccount(payload: {
  email: string;
  password: string;
}): Promise<{
  ok: boolean;
  token: string;
  expiresAtMs: number;
  user: {
    uid: string;
    email: string;
    displayName: string;
    role: 'USER';
    provider: 'email';
  };
}> {
  const res = await fetch('/api/auth/account/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export interface BackendRegisteredAccount {
  uid: string;
  email: string;
  phone: string;
  displayName: string;
  role: 'USER' | 'EDITOR' | 'MODERATOR' | 'ADMIN';
  referralCode: string;
  parentCode: string;
  createdAt: string;
  updatedAt: string;
}

export async function fetchBackendRegisteredAccounts(
  adminToken?: string | null
): Promise<BackendRegisteredAccount[]> {
  const res = await fetchWithAdminAuth('/api/auth/admin/accounts', {}, adminToken);
  const data = await parseJsonOrThrow<{ ok: boolean; accounts?: BackendRegisteredAccount[] }>(res);
  return Array.isArray(data.accounts) ? data.accounts : [];
}

export async function deleteBackendRegisteredAccount(
  uid: string,
  adminToken?: string | null
): Promise<void> {
  const res = await fetchWithAdminAuth(
    `/api/auth/admin/accounts/${encodeURIComponent(uid)}`,
    { method: 'DELETE' },
    adminToken
  );
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function requestPasswordResetCode(email: string): Promise<{
  ok: boolean;
  message: string;
  emailSent?: boolean;
  needsConfig?: boolean;
}> {
  const res = await fetch('/api/auth/password/forgot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    if (res.status === 503 && json.needsConfig) {
      return {
        ok: false,
        needsConfig: true,
        message: typeof json.error === 'string' ? json.error : 'Email delivery not configured.',
      };
    }
    throw new Error(typeof json.error === 'string' ? json.error : `Request failed (${res.status})`);
  }
  return json as {
    ok: boolean;
    message: string;
    emailSent?: boolean;
    needsConfig?: boolean;
  };
}

export async function verifyPasswordResetCode(email: string, code: string): Promise<{
  ok: boolean;
  resetToken: string;
}> {
  const res = await fetch('/api/auth/password/verify-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code }),
  });
  return parseJsonOrThrow(res);
}

export async function completePasswordReset(email: string, resetToken: string, newPassword: string): Promise<{
  ok: boolean;
  message: string;
}> {
  const res = await fetch('/api/auth/password/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, resetToken, newPassword }),
  });
  return parseJsonOrThrow(res);
}

// ---------- Admin Backend Live Layout & Element Customizer ----------
const ADMIN_LAYOUT_CACHE_KEY = 'ep_admin_layout_v1';

export const DEFAULT_ADMIN_LAYOUT: AdminLayoutConfig = {
  contentWidthPct: 96,
  sidePaddingPx: 20,
  sectionGapPx: 20,
  navGapPx: 14,
  navFontSizePx: 13,
  cardRadiusPx: 12,
  cardPaddingPx: 20,
  fontScale: 1,
  bgHex: '#0B1120',
  headerBgHex: '#0F172A',
  headerBorderHex: '#1E293B',
  cardBgHex: '#0F172A',
  textHex: '#F1F5F9',
  accentHex: '#10B981',
  elements: {},
  updatedAt: new Date(0).toISOString(),
};

export function getCachedAdminLayout(): AdminLayoutConfig {
  try {
    const raw = localStorage.getItem(ADMIN_LAYOUT_CACHE_KEY);
    if (!raw) return DEFAULT_ADMIN_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<AdminLayoutConfig>;
    return {
      ...DEFAULT_ADMIN_LAYOUT,
      ...parsed,
      elements: parsed.elements && typeof parsed.elements === 'object' ? parsed.elements : {},
    };
  } catch {
    return DEFAULT_ADMIN_LAYOUT;
  }
}

export function cacheAndBroadcastAdminLayout(cfg: AdminLayoutConfig): void {
  try {
    localStorage.setItem(ADMIN_LAYOUT_CACHE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<AdminLayoutConfig>(ADMIN_LAYOUT_UPDATED_EVENT, { detail: cfg }));
}

export async function fetchAdminLayout(): Promise<AdminLayoutConfig> {
  try {
    const res = await fetch('/api/platform/admin-layout', { cache: 'no-store' });
    if (!res.ok) return getCachedAdminLayout();
    const data = (await res.json()) as Partial<AdminLayoutConfig>;
    const merged: AdminLayoutConfig = {
      ...DEFAULT_ADMIN_LAYOUT,
      ...data,
      elements: data.elements && typeof data.elements === 'object' ? data.elements : {},
    };
    cacheAndBroadcastAdminLayout(merged);
    return merged;
  } catch {
    return getCachedAdminLayout();
  }
}

export async function saveAdminLayout(
  layout: AdminLayoutConfig,
  adminToken?: string | null
): Promise<AdminLayoutConfig> {
  const nextLocal: AdminLayoutConfig = { ...layout, updatedAt: new Date().toISOString() };
  cacheAndBroadcastAdminLayout(nextLocal);
  const res = await fetchWithAdminAuth(
    '/api/platform/admin-layout',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextLocal),
    },
    adminToken
  );
  const saved = await parseJsonOrThrow<AdminLayoutConfig>(res);
  cacheAndBroadcastAdminLayout(saved);
  return saved;
}

// ---------- Notifications: Role Settings, Real-Time Inbox & Admin Sender ----------
export const DEFAULT_NOTIFICATION_EVENTS: Record<NotificationEventKey, boolean> = {
  user_registration: true,
  referral: true,
  deposit_request: true,
  deposit_complete: true,
  withdrawal_request: true,
  withdraw_complete: true,
  live_chat_request: true,
  live_chat_message: true,
  merchant_registration: true,
  system_error_warning: true,
};

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettingsConfig = {
  roles: {
    ADMIN: { events: { ...DEFAULT_NOTIFICATION_EVENTS }, toastEnabled: true, soundEnabled: true },
    MODERATOR: {
      events: {
        ...DEFAULT_NOTIFICATION_EVENTS,
        merchant_registration: false,
        system_error_warning: false,
      },
      toastEnabled: true,
      soundEnabled: true,
    },
    EDITOR: {
      events: {
        user_registration: false,
        referral: true,
        deposit_request: false,
        deposit_complete: false,
        withdrawal_request: false,
        withdraw_complete: false,
        live_chat_request: true,
        live_chat_message: true,
        merchant_registration: false,
        system_error_warning: false,
      },
      toastEnabled: true,
      soundEnabled: false,
    },
  },
  updatedAt: '',
  updatedBy: 'SYSTEM',
};

export async function fetchNotificationSettings(
  adminToken?: string | null
): Promise<{ settings: NotificationSettingsConfig; callerRole: StaffNotificationRole | 'USER' }> {
  const res = await fetchWithAdminAuth('/api/notifications/settings', { cache: 'no-store' }, adminToken);
  return parseJsonOrThrow(res);
}

export async function saveNotificationSettings(
  settings: NotificationSettingsConfig,
  adminToken?: string | null
): Promise<NotificationSettingsConfig> {
  const res = await fetchWithAdminAuth(
    '/api/notifications/settings',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    },
    adminToken
  );
  const data = await parseJsonOrThrow<{ ok: boolean; settings: NotificationSettingsConfig }>(res);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
  }
  return data.settings;
}

export async function fetchNotificationInbox(
  options?: { scope?: 'mine' | 'all'; limit?: number },
  adminToken?: string | null
): Promise<NotificationInboxResponse> {
  const params = new URLSearchParams();
  if (options?.scope) params.set('scope', options.scope);
  if (options?.limit) params.set('limit', String(options.limit));
  const qs = params.toString();
  const res = await fetchWithAdminAuth(
    `/api/notifications/inbox${qs ? `?${qs}` : ''}`,
    { cache: 'no-store' },
    adminToken
  );
  return parseJsonOrThrow<NotificationInboxResponse>(res);
}

export async function fetchNotificationTargets(adminToken?: string | null): Promise<{
  users: NotificationTargetUser[];
  referralCodes: NotificationReferralCodeTarget[];
}> {
  const res = await fetchWithAdminAuth('/api/notifications/targets', { cache: 'no-store' }, adminToken);
  return parseJsonOrThrow(res);
}

export async function sendAdminNotification(
  payload: {
    targetMode: NotificationTargetMode;
    targetValue: string;
    broadcastGroup?: NotificationBroadcastGroup;
    includeDownline?: boolean;
    fallbackTargetUids?: string[];
    fallbackTargetLabel?: string;
    severity: NotificationSeverity;
    title: string;
    message: string;
  },
  adminToken?: string | null
): Promise<{ ok: boolean; notification: NotificationRecord; matchedCount: number }> {
  const res = await fetchWithAdminAuth(
    '/api/notifications/send',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    adminToken
  );
  const data = await parseJsonOrThrow<{ ok: boolean; notification: NotificationRecord; matchedCount: number }>(res);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
  }
  return data;
}

export async function markNotificationRead(
  payload: { id?: string; all?: boolean },
  adminToken?: string | null
): Promise<void> {
  const res = await fetchWithAdminAuth(
    '/api/notifications/mark-read',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    adminToken
  );
  await parseJsonOrThrow<{ ok: boolean }>(res);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
  }
}

export async function deleteAdminNotification(id: string, adminToken?: string | null): Promise<void> {
  const res = await fetchWithAdminAuth(
    `/api/notifications/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    adminToken
  );
  await parseJsonOrThrow<{ ok: boolean }>(res);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
  }
}

/**
 * Best-effort event emitter used by client-side Firestore mutations (deposits,
 * withdrawals, live chat, registration, referrals, and system warnings) so
 * Admin, Moderator, and Editor receive live real-time notifications.
 */
export function reportNotificationEvent(payload: {
  eventKey: NotificationEventKey;
  title: string;
  message: string;
  severity?: NotificationSeverity;
}): void {
  void (async () => {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const tok = await auth.currentUser?.getIdToken().catch(() => null);
      if (tok) headers.Authorization = `Bearer ${tok}`;
      await fetch('/api/notifications/event', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify(payload),
      });
    } catch {
      // non-fatal; never block financial/chat actions
    }
  })();
}

// ---------- Admin Cache & Junk File Cleaner ----------
export interface AdminCacheStats {
  ok: boolean;
  expiredOtps: number;
  expiredRateBuckets: number;
  junkFileCount: number;
  junkBytes: number;
  oldNotifications: number;
  totalItems: number;
  sseClients: number;
  scannedAt: string;
}

export interface AdminCacheCleanResult {
  ok: boolean;
  removedOtps: number;
  removedRateBuckets: number;
  removedJunkFiles: number;
  freedBytes: number;
  removedOldNotifications: number;
  totalRemoved: number;
  remaining: AdminCacheStats;
}

export async function fetchAdminCacheStats(adminToken?: string | null): Promise<AdminCacheStats> {
  const res = await fetchWithAdminAuth('/api/admin/cache/stats', { cache: 'no-store' }, adminToken);
  return parseJsonOrThrow<AdminCacheStats>(res);
}

export async function cleanAdminCache(
  options: { includeOldNotifications?: boolean },
  adminToken?: string | null
): Promise<AdminCacheCleanResult> {
  const res = await fetchWithAdminAuth(
    '/api/admin/cache/clean',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        includeOldNotifications: Boolean(options.includeOldNotifications),
      }),
    },
    adminToken
  );
  return parseJsonOrThrow<AdminCacheCleanResult>(res);
}

// ---------- Custom Board Animations ----------
export const ANIMATIONS_UPDATED_EVENT = 'ep-animations-updated';
export const POPUPS_UPDATED_EVENT = 'ep-popups-updated';
export const GAME_MODES_UPDATED_EVENT = 'ep-game-modes-updated';
export const PRESENCE_UPDATED_EVENT = 'ep-presence-updated';

const DEFAULT_GAME_MODES_CLIENT: GameModeConfig = {
  freeModeEnabled: true,
  freeModeAdsEnabled: true,
  defaultDemoCreditsMinor: 100000,
  dailyDemoRefillMinor: 25000,
  maxDemoStakeMinor: 10000,
  demoRefillEnabled: true,
  freeModeLabel: 'Free Play (Demo)',
  premiumModeLabel: 'Premium (Real Money)',
  freeModeNotice: 'Practice free with virtual demo credits. Switch to Premium for real-money tables.',
  updatedAt: '',
  updatedBy: 'SYSTEM',
};

let cachedAnimations: BoardAnimationItem[] = [];
let cachedPopups: PlatformPopupItem[] = [];
let cachedGameModes: GameModeConfig = { ...DEFAULT_GAME_MODES_CLIENT };

export function getCachedBoardAnimations(): BoardAnimationItem[] {
  return cachedAnimations;
}

export function getCachedPlatformPopups(): PlatformPopupItem[] {
  return cachedPopups;
}

export function getCachedGameModes(): GameModeConfig {
  return cachedGameModes;
}

export async function fetchBoardAnimations(): Promise<BoardAnimationItem[]> {
  const res = await fetch('/api/platform/animations', { cache: 'no-store' });
  const data = await parseJsonOrThrow<{ items: BoardAnimationItem[] }>(res);
  cachedAnimations = Array.isArray(data.items) ? data.items : [];
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ANIMATIONS_UPDATED_EVENT, { detail: cachedAnimations }));
  }
  return cachedAnimations;
}

export async function saveBoardAnimation(
  item: Omit<BoardAnimationItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  adminToken?: string | null
): Promise<BoardAnimationItem[]> {
  const res = await fetchWithAdminAuth(
    '/api/platform/animations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    },
    adminToken
  );
  const data = await parseJsonOrThrow<{ items: BoardAnimationItem[] }>(res);
  cachedAnimations = Array.isArray(data.items) ? data.items : [];
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ANIMATIONS_UPDATED_EVENT, { detail: cachedAnimations }));
  }
  return cachedAnimations;
}

export async function deleteBoardAnimation(
  id: string,
  adminToken?: string | null
): Promise<BoardAnimationItem[]> {
  const res = await fetchWithAdminAuth(
    `/api/platform/animations/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    adminToken
  );
  const data = await parseJsonOrThrow<{ items: BoardAnimationItem[] }>(res);
  cachedAnimations = Array.isArray(data.items) ? data.items : [];
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ANIMATIONS_UPDATED_EVENT, { detail: cachedAnimations }));
  }
  return cachedAnimations;
}

export async function fetchPlatformPopups(): Promise<PlatformPopupItem[]> {
  const res = await fetch('/api/platform/popups', { cache: 'no-store' });
  const data = await parseJsonOrThrow<{ items: PlatformPopupItem[] }>(res);
  cachedPopups = Array.isArray(data.items) ? data.items : [];
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POPUPS_UPDATED_EVENT, { detail: cachedPopups }));
  }
  return cachedPopups;
}

export async function savePlatformPopup(
  item: Omit<PlatformPopupItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  adminToken?: string | null
): Promise<PlatformPopupItem[]> {
  const res = await fetchWithAdminAuth(
    '/api/platform/popups',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    },
    adminToken
  );
  const data = await parseJsonOrThrow<{ items: PlatformPopupItem[] }>(res);
  cachedPopups = Array.isArray(data.items) ? data.items : [];
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POPUPS_UPDATED_EVENT, { detail: cachedPopups }));
  }
  return cachedPopups;
}

export async function deletePlatformPopup(
  id: string,
  adminToken?: string | null
): Promise<PlatformPopupItem[]> {
  const res = await fetchWithAdminAuth(
    `/api/platform/popups/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    adminToken
  );
  const data = await parseJsonOrThrow<{ items: PlatformPopupItem[] }>(res);
  cachedPopups = Array.isArray(data.items) ? data.items : [];
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POPUPS_UPDATED_EVENT, { detail: cachedPopups }));
  }
  return cachedPopups;
}

export async function saveCountdownAudioConfig(
  patch: Partial<Omit<CountdownAudioConfig, 'updatedAt'>>,
  adminToken?: string | null
): Promise<AudioGlobalConfig> {
  const res = await fetchWithAdminAuth(
    '/api/audio/countdown-config',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    },
    adminToken
  );
  return parseJsonOrThrow<AudioGlobalConfig>(res);
}

export async function fetchGameModesConfig(): Promise<GameModeConfig> {
  const res = await fetch('/api/platform/game-modes', { cache: 'no-store' });
  const data = await parseJsonOrThrow<{ config: GameModeConfig }>(res);
  cachedGameModes = { ...DEFAULT_GAME_MODES_CLIENT, ...(data.config || {}) };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GAME_MODES_UPDATED_EVENT, { detail: cachedGameModes }));
  }
  return cachedGameModes;
}

export async function saveGameModesConfig(
  patch: Partial<GameModeConfig>,
  adminToken?: string | null
): Promise<GameModeConfig> {
  const res = await fetchWithAdminAuth(
    '/api/platform/game-modes',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    },
    adminToken
  );
  const data = await parseJsonOrThrow<{ config: GameModeConfig }>(res);
  cachedGameModes = { ...DEFAULT_GAME_MODES_CLIENT, ...(data.config || {}) };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GAME_MODES_UPDATED_EVENT, { detail: cachedGameModes }));
  }
  return cachedGameModes;
}

export async function fetchAdminDemoWallets(adminToken?: string | null): Promise<DemoWalletRecord[]> {
  const res = await fetchWithAdminAuth('/api/platform/game-modes/demo-wallets', { cache: 'no-store' }, adminToken);
  const data = await parseJsonOrThrow<{ wallets: DemoWalletRecord[] }>(res);
  return Array.isArray(data.wallets) ? data.wallets : [];
}

export async function manageDemoWallet(
  payload: {
    uid: string;
    displayName?: string;
    action: 'get' | 'refill' | 'set' | 'reset_all';
    amountMinor?: number;
  },
  adminToken?: string | null
): Promise<{ ok: boolean; wallet?: DemoWalletRecord; count?: number; balanceMinor?: number }> {
  const isAdminAction = payload.action === 'set' || payload.action === 'reset_all';
  const res = isAdminAction
    ? await fetchWithAdminAuth(
        '/api/platform/game-modes/demo-wallet',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        adminToken
      )
    : await fetch('/api/platform/game-modes/demo-wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
  return parseJsonOrThrow(res);
}

// ---------- Public Merchant Registration Application ----------
export async function submitMerchantApplication(payload: {
  fullName: string;
  businessName: string;
  email: string;
  phone: string;
  country: string;
  kycDocType: 'NATIONAL_ID' | 'PASSPORT' | 'DRIVING_LICENSE' | 'BUSINESS_REG';
  kycDocNumber: string;
  agreedToMerchantPolicy: boolean;
  notes?: string;
}): Promise<{ ok: boolean; merchantId: string; kycStatus: string; createdAt: string }> {
  const res = await fetch('/api/merchants/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

// ---------- Presence & Offline Rejoin Lock ----------
export async function fetchRoomPresence(roomId: string): Promise<PlayerPresenceEntry[]> {
  const res = await fetch(`/api/presence/status?roomId=${encodeURIComponent(roomId)}`, {
    cache: 'no-store',
  });
  const data = await parseJsonOrThrow<{ entries: PlayerPresenceEntry[] }>(res);
  return Array.isArray(data.entries) ? data.entries : [];
}

export async function sendPresenceHeartbeat(payload: {
  uid: string;
  displayName: string;
  roomId: string;
  roundKey: string;
  isSeated: boolean;
}): Promise<{ ok: boolean; locked: boolean; entry?: PlayerPresenceEntry }> {
  const res = await fetch('/api/presence/heartbeat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export function sendPresenceOfflineBeacon(payload: {
  uid: string;
  roomId: string;
  roundKey: string;
  isSeated: boolean;
}): void {
  try {
    const body = JSON.stringify(payload);
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon('/api/presence/offline', blob);
      return;
    }
    void fetch('/api/presence/offline', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    });
  } catch {
    // non-fatal
  }
}

export async function notifyPresenceRoundEnd(roomId: string, roundKey: string): Promise<void> {
  try {
    await fetch('/api/presence/round-end', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, roundKey }),
    });
  } catch {
    // non-fatal
  }
}

// ---------- System Credit Account (Board Escrow & System Charge Ledger) ----------
export const SYSTEM_CREDIT_UPDATED_EVENT = 'ep-system-credit-updated';

export interface SystemCreditPublicConfig {
  accountName: string;
  accountId: string;
  systemChargeBps: number;
  autoCollectStakes: boolean;
  autoCreditCharges: boolean;
}

export async function fetchSystemCreditPublicConfig(): Promise<SystemCreditPublicConfig> {
  const res = await fetch('/api/platform/system-credit/public', { cache: 'no-store' });
  return parseJsonOrThrow<SystemCreditPublicConfig>(res);
}

export async function fetchSystemCreditState(adminToken?: string | null): Promise<SystemCreditState> {
  const res = await fetchWithAdminAuth('/api/platform/system-credit', { cache: 'no-store' }, adminToken);
  return parseJsonOrThrow<SystemCreditState>(res);
}

export async function saveSystemCreditConfig(
  patch: Partial<Pick<
    SystemCreditConfig,
    | 'accountName'
    | 'accountId'
    | 'defaultCurrency'
    | 'systemChargeBps'
    | 'autoCollectStakes'
    | 'autoCreditCharges'
    | 'minReserveMinor'
    | 'notes'
  >>,
  adminToken?: string | null
): Promise<SystemCreditState> {
  const res = await fetchWithAdminAuth(
    '/api/platform/system-credit/config',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    },
    adminToken
  );
  const state = await parseJsonOrThrow<SystemCreditState>(res);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SYSTEM_CREDIT_UPDATED_EVENT, { detail: state.config }));
  }
  return state;
}

export async function adjustSystemCredit(
  payload: {
    direction: 'credit' | 'debit';
    currency: string;
    amountMinor: number;
    note: string;
  },
  adminToken?: string | null
): Promise<{ ok: boolean; state: SystemCreditState }> {
  const res = await fetchWithAdminAuth(
    '/api/platform/system-credit/adjust',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    adminToken
  );
  return parseJsonOrThrow<{ ok: boolean; state: SystemCreditState }>(res);
}

export async function recordSystemCreditEvent(payload: {
  idempotencyKey: string;
  type: Extract<SystemCreditEntryType, 'STAKE_COLLECTED' | 'SYSTEM_CHARGE_CREDIT' | 'PRIZE_DISBURSED'>;
  currency: string;
  amountMinor: number;
  roomId?: string;
  cycle?: number;
  note?: string;
}): Promise<void> {
  try {
    if (!Number.isFinite(payload.amountMinor) || payload.amountMinor <= 0) return;
    await fetch('/api/platform/system-credit/record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        amountMinor: Math.round(payload.amountMinor),
      }),
    });
  } catch {
    // Non-fatal: never block live gameplay if telemetry/accounting sync retries
  }
}
