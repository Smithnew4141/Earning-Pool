import type { CapacitorConfig } from '@capacitor/cli';

// Optional live-server URL mode:
// Set CAPACITOR_SERVER_URL="https://your-domain.com" when building so the Android APK
// loads your live VPS frontend + backend directly (auto-updates without rebuilding APK,
// zero CORS issues, full Firebase Auth & Camera/Mic support).
// Leave unset for bundled offline-asset mode (requires VITE_API_BASE_URL pointing to your VPS).
const liveServerUrl = process.env.CAPACITOR_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: 'com.earningpool.app',
  appName: 'Earning Pool',
  webDir: 'dist',
  backgroundColor: '#070E16',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ...(liveServerUrl
    ? {
        server: {
          url: liveServerUrl,
          cleartext: liveServerUrl.startsWith('http://'),
          androidScheme: 'https',
        },
      }
    : {
        server: {
          androidScheme: 'https',
        },
      }),
};

export default config;
