import firebaseConfig from '../../firebase-applet-config.json';

interface GisCredentialResponse {
  credential?: string;
  select_by?: string;
}

interface GisPromptNotification {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
  getNotDisplayedReason?: () => string;
  getSkippedReason?: () => string;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GisCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    context?: 'signin' | 'signup' | 'use';
    ux_mode?: 'popup' | 'redirect';
    use_fedcm_for_prompt?: boolean;
    itp_support?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      logo_alignment?: 'left' | 'center';
      width?: number;
    }
  ) => void;
  prompt: (momentListener?: (notification: GisPromptNotification) => void) => void;
  cancel: () => void;
}

function getGoogleAccountsId(): GoogleAccountsId | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { google?: { accounts?: { id?: GoogleAccountsId } } }).google?.accounts?.id;
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const OAUTH_CLIENT_ID = String((firebaseConfig as { oAuthClientId?: string }).oAuthClientId || '').trim();

let scriptLoadPromise: Promise<boolean> | null = null;
let initializedClientId: string | null = null;
let activeCredentialCallback: ((idToken: string) => void) | null = null;

function isInsideIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function canUseFedCmInDocument(): boolean {
  if (typeof document === 'undefined') return false;
  const docWithPolicy = document as Document & {
    permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
    featurePolicy?: { allowsFeature?: (feature: string) => boolean };
  };
  const policy = docWithPolicy.permissionsPolicy || docWithPolicy.featurePolicy;
  if (policy && typeof policy.allowsFeature === 'function') {
    try {
      return policy.allowsFeature('identity-credentials-get');
    } catch {
      return !isInsideIframe();
    }
  }
  return !isInsideIframe();
}

export function hasGoogleOAuthClientId(): boolean {
  return OAUTH_CLIENT_ID.length > 10 && OAUTH_CLIENT_ID.includes('.apps.googleusercontent.com');
}

/**
 * Google Identity Services (One Tap / inline renderButton) requires every
 * serving origin (e.g. https://bulkchat.store, preview URL, APK localhost)
 * to be explicitly registered under Authorized JavaScript origins in Google
 * Cloud Console; otherwise Google displays "Error 400: origin_mismatch".
 * Keep it opt-in so default sign-in uses Firebase Auth popup reliably everywhere.
 */
export function isGoogleOneTapEnabled(): boolean {
  const flag = String(import.meta.env.VITE_ENABLE_GOOGLE_ONE_TAP || '').trim().toLowerCase();
  return flag === 'true' && hasGoogleOAuthClientId();
}

function loadGoogleIdentityScript(): Promise<boolean> {
  if (typeof window === 'undefined' || !hasGoogleOAuthClientId()) {
    return Promise.resolve(false);
  }
  if (getGoogleAccountsId()) {
    return Promise.resolve(true);
  }
  if (scriptLoadPromise) return scriptLoadPromise;

  scriptLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existing) {
      if (getGoogleAccountsId()) {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(Boolean(getGoogleAccountsId())), { once: true });
      existing.addEventListener('error', () => {
        scriptLoadPromise = null;
        resolve(false);
      }, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(getGoogleAccountsId()));
    script.onerror = () => {
      scriptLoadPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

export async function initializeGoogleIdentity(
  onCredential: (idToken: string) => void
): Promise<boolean> {
  activeCredentialCallback = onCredential;
  const loaded = await loadGoogleIdentityScript();
  const gis = getGoogleAccountsId();
  if (!loaded || !gis || !hasGoogleOAuthClientId()) return false;

  if (initializedClientId !== OAUTH_CLIENT_ID) {
    const allowFedCm = canUseFedCmInDocument();
    gis.initialize({
      client_id: OAUTH_CLIENT_ID,
      callback: (response) => {
        if (response?.credential && activeCredentialCallback) {
          activeCredentialCallback(response.credential);
        }
      },
      auto_select: false,
      cancel_on_tap_outside: false,
      context: 'signin',
      ux_mode: 'popup',
      use_fedcm_for_prompt: allowFedCm,
      itp_support: true,
    });
    initializedClientId = OAUTH_CLIENT_ID;
  }
  return true;
}

export async function renderGoogleInAppButton(
  container: HTMLElement,
  onCredential: (idToken: string) => void,
  widthPx = 320
): Promise<boolean> {
  const ready = await initializeGoogleIdentity(onCredential);
  const gis = getGoogleAccountsId();
  if (!ready || !gis) return false;
  try {
    container.innerHTML = '';
    gis.renderButton(container, {
      type: 'standard',
      theme: 'filled_black',
      size: 'large',
      text: 'continue_with',
      shape: 'pill',
      logo_alignment: 'left',
      width: Math.max(220, Math.min(400, Math.round(widthPx))),
    });
    return true;
  } catch {
    return false;
  }
}

export async function promptGoogleInAppOverlay(
  onCredential: (idToken: string) => void
): Promise<'shown' | 'unavailable'> {
  if (!canUseFedCmInDocument()) {
    return 'unavailable';
  }
  const ready = await initializeGoogleIdentity(onCredential);
  const gis = getGoogleAccountsId();
  if (!ready || !gis) return 'unavailable';

  return new Promise<'shown' | 'unavailable'>((resolve) => {
    let settled = false;
    const finish = (status: 'shown' | 'unavailable') => {
      if (settled) return;
      settled = true;
      resolve(status);
    };
    const timer = window.setTimeout(() => finish('shown'), 1200);
    try {
      gis.prompt((notification) => {
        if (notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.()) {
          window.clearTimeout(timer);
          finish('unavailable');
        }
      });
    } catch {
      window.clearTimeout(timer);
      finish('unavailable');
    }
  });
}

export function cancelGoogleInAppOverlay(): void {
  try {
    getGoogleAccountsId()?.cancel();
  } catch {
    // ignore cleanup errors
  }
}
