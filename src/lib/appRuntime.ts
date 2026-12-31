// Runtime helper for packaging the User App separately from the web backend (e.g. Android APK).
// On web hosting (normal VPS/preview), VITE_API_BASE_URL is empty and fetch('/api/...') works identically.
// In a bundled Capacitor Android build, setting VITE_API_BASE_URL="https://your-domain.com"
// transparently routes all /api/* calls to your hosted VPS backend.

export const IS_USER_ONLY_BUILD: boolean =
  import.meta.env.VITE_APP_MODE === 'user';

export const API_BASE_URL: string = String(
  import.meta.env.VITE_API_BASE_URL || ''
)
  .trim()
  .replace(/\/+$/, '');

export function isNativeAppRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  return Boolean(w.Capacitor?.isNativePlatform?.());
}

export function isUserAppOnly(): boolean {
  return IS_USER_ONLY_BUILD || isNativeAppRuntime();
}

export function resolveApiUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed || !API_BASE_URL) return trimmed;
  if (trimmed.startsWith('/api/')) {
    return `${API_BASE_URL}${trimmed}`;
  }
  return trimmed;
}

let fetchPatched = false;

export function installApiBaseInterceptor(): void {
  if (fetchPatched || typeof window === 'undefined' || !API_BASE_URL) return;
  fetchPatched = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const nextInit: RequestInit | undefined =
        !init?.credentials || init.credentials === 'same-origin'
          ? { ...(init || {}), credentials: 'include' }
          : init;
      if (typeof input === 'string' && input.startsWith('/api/')) {
        return originalFetch(`${API_BASE_URL}${input}`, nextInit);
      }
      if (input instanceof URL && input.origin === window.location.origin && input.pathname.startsWith('/api/')) {
        return originalFetch(`${API_BASE_URL}${input.pathname}${input.search}`, nextInit);
      }
    } catch {
      // fall through to native fetch
    }
    return originalFetch(input, init);
  };
}
