import { auth } from './firebase';
import type {
  AdminLayoutConfig,
  BoardFeltTheme,
  BoardRailTheme,
  MerchantAccountStatus,
  MerchantKycStatus,
  MerchantRecord,
  MerchantRewardConfig,
  PlatformAppearanceConfig,
  PlatformPoliciesConfig,
  ReferralAuditLogEntry,
  ReferralHierarchyNode,
  ReferralTierRates,
} from '../types/platform';

const APPEARANCE_CACHE_KEY = 'ep_platform_appearance_v1';
export const APPEARANCE_UPDATED_EVENT = 'ep-appearance-updated';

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
  roleToggles: {
    adminCustomThemesEnabled: true,
    editorPortalEnabled: true,
    editorCanSetUserBonus: true,
    moderatorPortalEnabled: true,
    moderatorCanSetEditorBonus: true,
    userCanReferUsers: true,
  },
  updatedAt: new Date(0).toISOString(),
};

export const FELT_THEME_STYLES: Record<
  BoardFeltTheme,
  { label: string; feltGradient: string; ambientGlow: string; outerGlow: string }
> = {
  emerald: {
    label: 'Classic Emerald',
    feltGradient: 'radial-gradient(ellipse at 50% 42%, #168259 0%, #0B5B3C 52%, #042D1D 100%)',
    ambientGlow: 'rgba(16,92,62,0.36)',
    outerGlow: 'rgba(16,185,129,0.28)',
  },
  royal_blue: {
    label: 'Royal Sapphire',
    feltGradient: 'radial-gradient(ellipse at 50% 42%, #1D5B9E 0%, #103A6E 52%, #071E3B 100%)',
    ambientGlow: 'rgba(37,99,235,0.34)',
    outerGlow: 'rgba(56,189,248,0.28)',
  },
  crimson: {
    label: 'Imperial Crimson',
    feltGradient: 'radial-gradient(ellipse at 50% 42%, #9B2335 0%, #681421 52%, #330810 100%)',
    ambientGlow: 'rgba(185,28,28,0.34)',
    outerGlow: 'rgba(244,63,94,0.26)',
  },
  imperial_purple: {
    label: 'Velvet Amethyst',
    feltGradient: 'radial-gradient(ellipse at 50% 42%, #6D28D9 0%, #4C1D95 52%, #230D47 100%)',
    ambientGlow: 'rgba(124,58,237,0.35)',
    outerGlow: 'rgba(168,85,247,0.28)',
  },
  obsidian: {
    label: 'Obsidian Slate',
    feltGradient: 'radial-gradient(ellipse at 50% 42%, #2E3846 0%, #18202B 52%, #090C11 100%)',
    ambientGlow: 'rgba(71,85,105,0.32)',
    outerGlow: 'rgba(148,163,184,0.22)',
  },
};

export const RAIL_THEME_STYLES: Record<
  BoardRailTheme,
  { label: string; railGradient: string; bezelGradient: string }
> = {
  walnut_gold: {
    label: 'Walnut & Gold',
    railGradient: 'linear-gradient(155deg, #8B5A2B 0%, #3B210C 28%, #9A6430 54%, #281506 82%, #663E1B 100%)',
    bezelGradient: 'linear-gradient(180deg, #FEF08A 0%, #C5912C 45%, #845911 76%, #F2CF6B 100%)',
  },
  obsidian_gold: {
    label: 'Obsidian & Gold',
    railGradient: 'linear-gradient(155deg, #2C303A 0%, #111318 35%, #3A3F4B 60%, #090B0E 100%)',
    bezelGradient: 'linear-gradient(180deg, #FDE68A 0%, #D97706 48%, #78350F 80%, #FACC15 100%)',
  },
  rose_gold: {
    label: 'Mahogany & Rose Gold',
    railGradient: 'linear-gradient(155deg, #6E2C2E 0%, #331114 35%, #873A3C 58%, #21090B 100%)',
    bezelGradient: 'linear-gradient(180deg, #FECDD3 0%, #E19885 45%, #9A554A 78%, #FBCFE8 100%)',
  },
  platinum: {
    label: 'Brushed Platinum',
    railGradient: 'linear-gradient(155deg, #525B69 0%, #1F242C 34%, #6A7585 58%, #12151B 100%)',
    bezelGradient: 'linear-gradient(180deg, #F8FAFC 0%, #94A3B8 48%, #475569 80%, #E2E8F0 100%)',
  },
};

export const DEFAULT_REFERRAL_RATES: ReferralTierRates = {
  adminToModeratorPct: 3,
  moderatorToEditorPct: 2,
  editorToUserPct: 4,
  userToUserPct: 5,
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

async function getBearerHeaders(explicitToken?: string | null): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (explicitToken && explicitToken.trim().length > 10) {
    headers.Authorization = `Bearer ${explicitToken.trim()}`;
    return headers;
  }
  try {
    const user = auth.currentUser;
    if (user) {
      const idToken = await user.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
        return headers;
      }
    }
  } catch {
    // ignore
  }
  return headers;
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
    const res = await fetch('/api/platform/appearance');
    if (!res.ok) return getCachedAppearance();
    const data = (await res.json()) as PlatformAppearanceConfig;
    const merged: PlatformAppearanceConfig = {
      ...DEFAULT_APPEARANCE_CONFIG,
      ...data,
      roleToggles: {
        ...DEFAULT_APPEARANCE_CONFIG.roleToggles,
        ...(data.roleToggles || {}),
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
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch('/api/platform/appearance', {
    method: 'POST',
    headers,
    body: JSON.stringify(patch),
  });
  const saved = await parseJsonOrThrow<PlatformAppearanceConfig>(res);
  cacheAndBroadcastAppearance(saved);
  return saved;
}

// ---------- Policies ----------
export async function fetchPlatformPolicies(): Promise<PlatformPoliciesConfig> {
  try {
    const res = await fetch('/api/platform/policies');
    if (!res.ok) return DEFAULT_POLICIES;
    const data = (await res.json()) as PlatformPoliciesConfig;
    return { ...DEFAULT_POLICIES, ...data };
  } catch {
    return DEFAULT_POLICIES;
  }
}

export async function savePlatformPolicies(
  patch: Partial<PlatformPoliciesConfig>,
  adminToken?: string | null
): Promise<PlatformPoliciesConfig> {
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch('/api/platform/policies', {
    method: 'POST',
    headers,
    body: JSON.stringify(patch),
  });
  return parseJsonOrThrow<PlatformPoliciesConfig>(res);
}

// ---------- Hierarchical Referral MLM ----------
export async function fetchReferralRates(): Promise<ReferralTierRates> {
  try {
    const res = await fetch('/api/referral/config');
    if (!res.ok) return DEFAULT_REFERRAL_RATES;
    const data = (await res.json()) as ReferralTierRates;
    return { ...DEFAULT_REFERRAL_RATES, ...data };
  } catch {
    return DEFAULT_REFERRAL_RATES;
  }
}

export async function saveReferralRates(
  rates: Partial<Pick<ReferralTierRates, 'adminToModeratorPct' | 'moderatorToEditorPct' | 'editorToUserPct' | 'userToUserPct'>>,
  token?: string | null
): Promise<ReferralTierRates> {
  const headers = await getBearerHeaders(token);
  const res = await fetch('/api/referral/config', {
    method: 'POST',
    headers,
    body: JSON.stringify(rates),
  });
  return parseJsonOrThrow<ReferralTierRates>(res);
}

export async function fetchReferralChain(token?: string | null): Promise<{
  role: 'ADMIN' | 'MODERATOR' | 'EDITOR' | 'USER';
  nodes: ReferralHierarchyNode[];
  myNode: ReferralHierarchyNode | null;
}> {
  const headers = await getBearerHeaders(token);
  const res = await fetch('/api/referral/chain', { headers });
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
  const headers = await getBearerHeaders(token);
  const res = await fetch('/api/referral/link', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function fetchReferralAuditLogs(token?: string | null): Promise<ReferralAuditLogEntry[]> {
  const headers = await getBearerHeaders(token);
  const res = await fetch('/api/referral/audit-logs', { headers });
  const data = await parseJsonOrThrow<{ logs: ReferralAuditLogEntry[] }>(res);
  return data.logs || [];
}

export async function deleteReferralAuditLog(logId: string, adminToken?: string | null): Promise<void> {
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch(`/api/referral/audit-logs/${encodeURIComponent(logId)}`, {
    method: 'DELETE',
    headers,
  });
  await parseJsonOrThrow(res);
}

export async function clearAllReferralAuditLogs(adminToken?: string | null): Promise<void> {
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch('/api/referral/audit-logs', {
    method: 'DELETE',
    headers,
  });
  await parseJsonOrThrow(res);
}

// ---------- Admin-Only Payment Merchants ----------
export async function fetchMerchantsDashboard(adminToken?: string | null): Promise<{
  merchants: MerchantRecord[];
  config: MerchantRewardConfig;
}> {
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch('/api/merchants', { headers });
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
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch('/api/merchants', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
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
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch(`/api/merchants/${encodeURIComponent(merchantId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{ merchant: MerchantRecord }>(res);
  return data.merchant;
}

export async function closeMerchantAccount(merchantId: string, token?: string | null): Promise<MerchantRecord> {
  const headers = await getBearerHeaders(token);
  const res = await fetch(`/api/merchants/${encodeURIComponent(merchantId)}/close`, {
    method: 'POST',
    headers,
  });
  const data = await parseJsonOrThrow<{ merchant: MerchantRecord }>(res);
  return data.merchant;
}

export async function deleteMerchant(merchantId: string, adminToken?: string | null): Promise<void> {
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch(`/api/merchants/${encodeURIComponent(merchantId)}`, {
    method: 'DELETE',
    headers,
  });
  await parseJsonOrThrow(res);
}

export async function saveMerchantRewardConfig(
  cfg: Partial<MerchantRewardConfig>,
  adminToken?: string | null
): Promise<MerchantRewardConfig> {
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch('/api/merchants/config', {
    method: 'POST',
    headers,
    body: JSON.stringify(cfg),
  });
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
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch('/api/auth/account/register', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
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
  return parseJsonOrThrow(res);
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
export const ADMIN_LAYOUT_UPDATED_EVENT = 'ep-admin-layout-updated';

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
    const res = await fetch('/api/platform/admin-layout');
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
  const headers = await getBearerHeaders(adminToken);
  const res = await fetch('/api/platform/admin-layout', {
    method: 'POST',
    headers,
    body: JSON.stringify(nextLocal),
  });
  const saved = await parseJsonOrThrow<AdminLayoutConfig>(res);
  cacheAndBroadcastAdminLayout(saved);
  return saved;
}

