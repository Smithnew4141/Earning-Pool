import type { AdminTab } from '../components/AdminPanel';

export type UserRouteTab = 'pools' | 'p2p' | 'profile' | 'wallet' | 'referrals' | 'winners' | 'support';
export type WalletFocusRoute = 'deposit' | 'withdraw' | null;

export interface ParsedAppRoute {
  mode: 'user' | 'admin';
  adminTab?: AdminTab;
  userTab: UserRouteTab;
  walletFocus: WalletFocusRoute;
  authMode?: 'signup' | 'signin';
  normalizedHash: string;
}

export type AdminMenuGroupId =
  | 'dashboard'
  | 'finance'
  | 'users'
  | 'communication'
  | 'system';

const ADMIN_TAB_TO_SLUG: Record<AdminTab, string> = {
  // 1. Dashboard & Overview
  treasury: 'dashboard/treasury',
  // 2. Finance & Transactions
  deposit_withdraw: 'finance/deposit-withdraw',
  merchants: 'finance/merchants',
  system_credit: 'finance/system-credit',
  p2p: 'finance/p2p',
  // 3. User Management
  telemetry: 'users/accounts',
  referrals: 'users/referrals',
  // 4. Communication & Engagement
  support: 'communication/support',
  notifications: 'communication/notifications',
  popups: 'communication/popups',
  // 5. System & Settings
  customize: 'system/customize',
  free_mode: 'system/free-mode',
  config: 'system/config',
  activity_log: 'system/activity-log',
  qa: 'system/qa',
};

const ADMIN_GROUP_DEFAULT_TAB: Record<AdminMenuGroupId, AdminTab> = {
  dashboard: 'treasury',
  finance: 'deposit_withdraw',
  users: 'telemetry',
  communication: 'support',
  system: 'customize',
};

const SLUG_TO_ADMIN_TAB: Record<string, AdminTab> = {
  // Group defaults (for #/admin/<group>)
  dashboard: 'treasury',
  overview: 'treasury',
  finance: 'deposit_withdraw',
  transactions: 'deposit_withdraw',
  'user-management': 'telemetry',
  communication: 'support',
  engagement: 'support',
  system: 'customize',
  // 1. Dashboard & Overview
  treasury: 'treasury',
  // 2. Finance & Transactions
  'deposit-withdraw': 'deposit_withdraw',
  deposit_withdraw: 'deposit_withdraw',
  deposits: 'deposit_withdraw',
  withdrawals: 'deposit_withdraw',
  merchants: 'merchants',
  merchant: 'merchants',
  'payment-merchants': 'merchants',
  'system-credit': 'system_credit',
  system_credit: 'system_credit',
  'system-account': 'system_credit',
  p2p: 'p2p',
  marketplace: 'p2p',
  // 3. User Management
  users: 'telemetry',
  accounts: 'telemetry',
  telemetry: 'telemetry',
  referrals: 'referrals',
  mlm: 'referrals',
  // 4. Communication & Engagement
  support: 'support',
  chat: 'support',
  'live-chat': 'support',
  notifications: 'notifications',
  notification: 'notifications',
  alerts: 'notifications',
  popups: 'popups',
  ads: 'popups',
  'ads-alerts': 'popups',
  announcements: 'popups',
  // 5. System & Settings
  customize: 'customize',
  music: 'customize',
  audio: 'customize',
  themes: 'customize',
  margins: 'customize',
  'free-mode': 'free_mode',
  free_mode: 'free_mode',
  demo: 'free_mode',
  config: 'config',
  configuration: 'config',
  settings: 'config',
  'activity-log': 'activity_log',
  activity_log: 'activity_log',
  activity: 'activity_log',
  logs: 'activity_log',
  qa: 'qa',
  'qa-suite': 'qa',
};

const USER_TAB_TO_SLUG: Record<UserRouteTab, string> = {
  pools: 'play',
  p2p: 'p2p',
  profile: 'profile',
  wallet: 'wallet',
  referrals: 'referrals',
  winners: 'winners',
  support: 'support',
};

export function buildAdminHash(tab: AdminTab): string {
  return `#/admin/${ADMIN_TAB_TO_SLUG[tab] || 'dashboard/treasury'}`;
}

export function buildUserHash(tab: UserRouteTab, walletFocus: WalletFocusRoute = null): string {
  if (tab === 'wallet' && (walletFocus === 'deposit' || walletFocus === 'withdraw')) {
    return `#/wallet/${walletFocus}`;
  }
  return `#/${USER_TAB_TO_SLUG[tab] || 'play'}`;
}

export function buildAuthHash(authMode: 'signup' | 'signin'): string {
  return `#/${authMode}`;
}

function getRawRoutePath(): string {
  if (typeof window === 'undefined') return '/';
  const rawHash = window.location.hash || '';
  if (rawHash.startsWith('#/')) {
    return rawHash.slice(1).split('?')[0].replace(/\/+$/, '') || '/';
  }
  if (rawHash === '#') return '/';
  const pathname = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  if (pathname !== '/' && pathname !== '/index.html') {
    return pathname;
  }
  return '/';
}

export function parseAppRoute(): ParsedAppRoute {
  const path = getRawRoutePath().toLowerCase();
  const segments = path.split('/').filter(Boolean);

  // Admin routes: support both hierarchical (#/admin/finance/system-credit) and flat aliases (#/admin/system-credit)
  if (segments[0] === 'admin') {
    const seg1 = segments[1] || '';
    const seg2 = segments[2] || '';
    const mappedTab =
      (seg2 && SLUG_TO_ADMIN_TAB[seg2]) ||
      (seg1 && SLUG_TO_ADMIN_TAB[seg1]) ||
      (seg1 in ADMIN_GROUP_DEFAULT_TAB
        ? ADMIN_GROUP_DEFAULT_TAB[seg1 as AdminMenuGroupId]
        : undefined);
    return {
      mode: 'admin',
      adminTab: mappedTab,
      userTab: 'pools',
      walletFocus: null,
      normalizedHash: mappedTab ? buildAdminHash(mappedTab) : '#/admin',
    };
  }

  // Auth routes: #/signup, #/register, #/login, #/signin
  if (segments[0] === 'signup' || segments[0] === 'register') {
    return {
      mode: 'user',
      userTab: 'pools',
      walletFocus: null,
      authMode: 'signup',
      normalizedHash: '#/signup',
    };
  }
  if (segments[0] === 'login' || segments[0] === 'signin') {
    return {
      mode: 'user',
      userTab: 'pools',
      walletFocus: null,
      authMode: 'signin',
      normalizedHash: '#/login',
    };
  }

  // User App routes
  switch (segments[0]) {
    case 'p2p':
    case 'marketplace':
      return {
        mode: 'user',
        userTab: 'p2p',
        walletFocus: null,
        normalizedHash: '#/p2p',
      };
    case 'profile':
      return {
        mode: 'user',
        userTab: 'profile',
        walletFocus: null,
        normalizedHash: '#/profile',
      };
    case 'wallet': {
      const sub = segments[1];
      const focus: WalletFocusRoute = sub === 'deposit' || sub === 'withdraw' ? sub : null;
      return {
        mode: 'user',
        userTab: 'wallet',
        walletFocus: focus,
        normalizedHash: buildUserHash('wallet', focus),
      };
    }
    case 'deposit':
      return {
        mode: 'user',
        userTab: 'wallet',
        walletFocus: 'deposit',
        normalizedHash: '#/wallet/deposit',
      };
    case 'withdraw':
      return {
        mode: 'user',
        userTab: 'wallet',
        walletFocus: 'withdraw',
        normalizedHash: '#/wallet/withdraw',
      };
    case 'referrals':
    case 'referral':
      return {
        mode: 'user',
        userTab: 'referrals',
        walletFocus: null,
        normalizedHash: '#/referrals',
      };
    case 'winners':
    case 'history':
      return {
        mode: 'user',
        userTab: 'winners',
        walletFocus: null,
        normalizedHash: '#/winners',
      };
    case 'support':
    case 'chat':
      return {
        mode: 'user',
        userTab: 'support',
        walletFocus: null,
        normalizedHash: '#/support',
      };
    case 'play':
    case 'pools':
    case 'board':
    case 'game':
    case undefined:
    default:
      return {
        mode: 'user',
        userTab: 'pools',
        walletFocus: null,
        normalizedHash: '#/play',
      };
  }
}

export function navigateHash(hash: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const target = hash.startsWith('#') ? hash : `#${hash}`;
  const currentPathname = window.location.pathname || '/';
  const isRootPath = currentPathname === '/' || currentPathname === '/index.html';

  if (window.location.hash === target && (!replace || isRootPath)) {
    return;
  }

  if (replace) {
    try {
      const search = window.location.search || '';
      const nextUrl = isRootPath ? `${currentPathname}${search}${target}` : `/${search}${target}`;
      window.history.replaceState(null, '', nextUrl);
      return;
    } catch {
      // fall back to hash assignment below
    }
  }

  if (window.location.hash !== target) {
    try {
      window.location.hash = target;
    } catch {
      // ignore navigation errors inside restricted sandboxes
    }
  }
}
