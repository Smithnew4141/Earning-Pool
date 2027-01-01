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

const ADMIN_TAB_TO_SLUG: Record<AdminTab, string> = {
  treasury: 'treasury',
  deposit_withdraw: 'deposit-withdraw',
  telemetry: 'users',
  referrals: 'referrals',
  merchants: 'merchants',
  p2p: 'p2p',
  support: 'support',
  customize: 'customize',
  popups: 'popups',
  free_mode: 'free-mode',
  system_credit: 'system-credit',
  config: 'config',
  notifications: 'notifications',
  activity_log: 'activity-log',
  qa: 'qa',
};

const SLUG_TO_ADMIN_TAB: Record<string, AdminTab> = {
  treasury: 'treasury',
  'deposit-withdraw': 'deposit_withdraw',
  deposit_withdraw: 'deposit_withdraw',
  deposits: 'deposit_withdraw',
  withdrawals: 'deposit_withdraw',
  users: 'telemetry',
  telemetry: 'telemetry',
  referrals: 'referrals',
  mlm: 'referrals',
  merchants: 'merchants',
  merchant: 'merchants',
  p2p: 'p2p',
  marketplace: 'p2p',
  support: 'support',
  chat: 'support',
  customize: 'customize',
  music: 'customize',
  audio: 'customize',
  themes: 'customize',
  margins: 'customize',
  popups: 'popups',
  ads: 'popups',
  announcements: 'popups',
  'free-mode': 'free_mode',
  free_mode: 'free_mode',
  demo: 'free_mode',
  'system-credit': 'system_credit',
  system_credit: 'system_credit',
  'system-account': 'system_credit',
  config: 'config',
  configuration: 'config',
  settings: 'config',
  notifications: 'notifications',
  notification: 'notifications',
  alerts: 'notifications',
  'activity-log': 'activity_log',
  activity_log: 'activity_log',
  activity: 'activity_log',
  logs: 'activity_log',
  qa: 'qa',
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
  return `#/admin/${ADMIN_TAB_TO_SLUG[tab] || 'treasury'}`;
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

  // Admin routes: #/admin, #/admin/music, /admin/config, etc.
  if (segments[0] === 'admin') {
    const slug = segments[1] || '';
    const mappedTab = slug ? SLUG_TO_ADMIN_TAB[slug] : undefined;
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
