import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import type {
  MediaPermissionState,
  TelemetryAuthMethod,
  UserSessionTelemetry,
} from '../types/platform';

const DEVICE_ID_STORAGE_KEY = 'ep_device_id_v1';

export interface DetectedDeviceInfo {
  deviceId: string;
  deviceName: string;
  deviceModel: string;
  osName: string;
  browserName: string;
  screenResolution: string;
  timezone: string;
  userAgent: string;
}

interface NavigatorUAData {
  brands?: Array<{ brand: string; version: string }>;
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?: (
    hints: string[]
  ) => Promise<{
    model?: string;
    platform?: string;
    platformVersion?: string;
    architecture?: string;
    fullVersionList?: Array<{ brand: string; version: string }>;
  }>;
}

function getPersistentDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const next = `dev_${rand}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, next);
    return next;
  } catch {
    return `dev_${Math.random().toString(36).slice(2, 14)}`;
  }
}

function parseBrowserFromUA(ua: string): string {
  if (/EdgA?\/([\d.]+)/.test(ua)) return `Edge ${RegExp.$1.split('.')[0]}`;
  if (/OPR\/([\d.]+)/.test(ua)) return `Opera ${RegExp.$1.split('.')[0]}`;
  if (/SamsungBrowser\/([\d.]+)/.test(ua)) return `Samsung Internet ${RegExp.$1.split('.')[0]}`;
  if (/UCBrowser\/([\d.]+)/.test(ua)) return `UC Browser ${RegExp.$1.split('.')[0]}`;
  if (/Firefox\/([\d.]+)/.test(ua)) return `Firefox ${RegExp.$1.split('.')[0]}`;
  if (/CriOS\/([\d.]+)/.test(ua)) return `Chrome iOS ${RegExp.$1.split('.')[0]}`;
  if (/Chrome\/([\d.]+)/.test(ua)) return `Chrome ${RegExp.$1.split('.')[0]}`;
  if (/Version\/([\d.]+).*Safari/.test(ua)) return `Safari ${RegExp.$1.split('.')[0]}`;
  if (/Safari\//.test(ua)) return 'Safari';
  return 'Unknown Browser';
}

function parseOsFromUA(ua: string): string {
  if (/Windows NT 10\.0/.test(ua)) return 'Windows 10/11';
  if (/Windows NT 6\.3/.test(ua)) return 'Windows 8.1';
  if (/Windows NT 6\.1/.test(ua)) return 'Windows 7';
  if (/Android ([\d.]+)/.test(ua)) return `Android ${RegExp.$1}`;
  if (/iPhone OS ([\d_]+)/.test(ua)) return `iOS ${RegExp.$1.replace(/_/g, '.')}`;
  if (/iPad; CPU OS ([\d_]+)/.test(ua)) return `iPadOS ${RegExp.$1.replace(/_/g, '.')}`;
  if (/Mac OS X ([\d_]+)/.test(ua)) return `macOS ${RegExp.$1.replace(/_/g, '.')}`;
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Unknown OS';
}

function parseDeviceModelFromUA(ua: string): { deviceName: string; deviceModel: string } {
  // Android device model pattern: "Android 13; SM-S918B Build/..."
  const androidMatch = ua.match(/Android [^;]+;\s*([^;)]+?)(?:\s+Build\/|\))/i);
  if (androidMatch?.[1]) {
    const raw = androidMatch[1].trim();
    if (raw && raw.toLowerCase() !== 'k' && raw.toLowerCase() !== 'mobile') {
      const brandLabel = raw.startsWith('SM-')
        ? `Samsung Galaxy (${raw})`
        : raw.startsWith('Pixel')
        ? `Google ${raw}`
        : raw.startsWith('RMX')
        ? `Realme (${raw})`
        : raw.startsWith('CPH')
        ? `Oppo (${raw})`
        : raw.startsWith('V2') || raw.startsWith('vivo')
        ? `Vivo (${raw})`
        : raw.startsWith('M2') || raw.startsWith('22') || raw.startsWith('23') || raw.startsWith('24')
        ? `Xiaomi / Redmi (${raw})`
        : raw;
      return { deviceName: brandLabel.slice(0, 120), deviceModel: raw.slice(0, 120) };
    }
  }
  if (/iPhone/i.test(ua)) {
    return { deviceName: 'Apple iPhone', deviceModel: 'iPhone' };
  }
  if (/iPad/i.test(ua)) {
    return { deviceName: 'Apple iPad', deviceModel: 'iPad' };
  }
  if (/Macintosh/i.test(ua)) {
    return { deviceName: 'Apple Mac', deviceModel: 'Mac Desktop/Laptop' };
  }
  if (/Windows NT/i.test(ua)) {
    return { deviceName: 'Windows PC', deviceModel: 'Desktop/Laptop' };
  }
  if (/CrOS/i.test(ua)) {
    return { deviceName: 'Chromebook', deviceModel: 'ChromeOS Device' };
  }
  if (/Linux/i.test(ua)) {
    return { deviceName: 'Linux Device', deviceModel: 'Linux PC' };
  }
  return { deviceName: 'Unknown Device', deviceModel: 'Unknown' };
}

export async function detectDeviceInfo(): Promise<DetectedDeviceInfo> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || 'Unknown Browser' : 'Unknown Browser';
  const parsed = parseDeviceModelFromUA(ua);
  let deviceName = parsed.deviceName;
  let deviceModel = parsed.deviceModel;
  let osName = parseOsFromUA(ua);
  let browserName = parseBrowserFromUA(ua);

  try {
    const navWithHints = navigator as Navigator & { userAgentData?: NavigatorUAData };
    const uaData = navWithHints.userAgentData;
    if (uaData?.getHighEntropyValues) {
      const hints = await uaData.getHighEntropyValues([
        'model',
        'platform',
        'platformVersion',
        'architecture',
        'fullVersionList',
      ]);
      if (hints.model && hints.model.trim().length > 0) {
        deviceModel = hints.model.trim().slice(0, 120);
        deviceName = hints.platform
          ? `${hints.platform} · ${deviceModel}`.slice(0, 120)
          : deviceModel;
      } else if (hints.platform) {
        const majorVer = hints.platformVersion ? hints.platformVersion.split('.')[0] : '';
        if (hints.platform === 'Windows' && Number(majorVer) >= 13) {
          osName = 'Windows 11';
        } else if (hints.platform === 'Windows' && majorVer) {
          osName = 'Windows 10';
        } else if (hints.platformVersion) {
          osName = `${hints.platform} ${hints.platformVersion}`.slice(0, 80);
        }
        if (deviceName === 'Unknown Device') {
          deviceName = hints.architecture
            ? `${hints.platform} (${hints.architecture})`
            : hints.platform;
        }
      }
      if (Array.isArray(hints.fullVersionList)) {
        const primary = hints.fullVersionList.find(
          (b) => !/Not.*Brand/i.test(b.brand) && !/Chromium/i.test(b.brand)
        );
        if (primary) {
          browserName = `${primary.brand} ${primary.version.split('.')[0]}`.slice(0, 80);
        }
      }
    }
  } catch {
    // High-entropy hints unsupported or blocked — fall back to UA parsing
  }

  const screenResolution =
    typeof window !== 'undefined' && window.screen
      ? `${window.screen.width}x${window.screen.height}`
      : '';
  let timezone = '';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    timezone = '';
  }

  return {
    deviceId: getPersistentDeviceId(),
    deviceName: deviceName.slice(0, 120),
    deviceModel: deviceModel.slice(0, 120),
    osName: osName.slice(0, 80),
    browserName: browserName.slice(0, 80),
    screenResolution: screenResolution.slice(0, 40),
    timezone: timezone.slice(0, 64),
    userAgent: ua.slice(0, 280),
  };
}

export async function queryMediaPermissionStates(): Promise<{
  cameraPermission: MediaPermissionState;
  micPermission: MediaPermissionState;
}> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return { cameraPermission: 'unsupported', micPermission: 'unsupported' };
  }
  const mapState = (state: PermissionState): MediaPermissionState => {
    if (state === 'granted') return 'granted';
    if (state === 'denied') return 'denied';
    return 'prompt';
  };
  let cameraPermission: MediaPermissionState = 'prompt';
  let micPermission: MediaPermissionState = 'prompt';
  try {
    if (navigator.permissions?.query) {
      const cam = await navigator.permissions.query({ name: 'camera' as PermissionName });
      cameraPermission = mapState(cam.state);
    }
  } catch {
    // Browser does not support querying camera permission directly
  }
  try {
    if (navigator.permissions?.query) {
      const mic = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      micPermission = mapState(mic.state);
    }
  } catch {
    // Browser does not support querying microphone permission directly
  }
  return { cameraPermission, micPermission };
}

export interface RecordTelemetryInput {
  uid: string;
  bearerToken?: string | null;
  displayName?: string;
  email?: string;
  phone?: string;
  authMethod?: TelemetryAuthMethod;
  referredByCode?: string;
  cameraPermission?: MediaPermissionState;
  micPermission?: MediaPermissionState;
  syncFirestore?: boolean;
}

export async function recordClientTelemetry(
  input: RecordTelemetryInput
): Promise<UserSessionTelemetry | null> {
  if (!input.uid) return null;

  try {
    const device = await detectDeviceInfo();
    const detectedMedia =
      input.cameraPermission && input.micPermission
        ? { cameraPermission: input.cameraPermission, micPermission: input.micPermission }
        : await queryMediaPermissionStates();
    const cameraPermission = input.cameraPermission || detectedMedia.cameraPermission;
    const micPermission = input.micPermission || detectedMedia.micPermission;

    let token = input.bearerToken || null;
    if (!token && auth.currentUser) {
      try {
        token = await auth.currentUser.getIdToken();
      } catch {
        token = null;
      }
    }

    let serverSession: UserSessionTelemetry | null = null;
    if (token) {
      const resp = await fetch('/api/telemetry/record', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          deviceId: device.deviceId,
          deviceName: device.deviceName,
          deviceModel: device.deviceModel,
          osName: device.osName,
          browserName: device.browserName,
          screenResolution: device.screenResolution,
          timezone: device.timezone,
          userAgent: device.userAgent,
          displayName: input.displayName || '',
          email: input.email || '',
          phone: input.phone || '',
          authMethod: input.authMethod || 'UNKNOWN',
          referredByCode: input.referredByCode || '',
          cameraPermission,
          micPermission,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { ok?: boolean; session?: UserSessionTelemetry };
        if (json?.session) {
          serverSession = json.session;
        }
      }
    }

    // Mirror to Firestore sessions collection when Firebase Auth user matches
    if (input.syncFirestore !== false && auth.currentUser && auth.currentUser.uid === input.uid) {
      try {
        const nowIso = new Date().toISOString();
        const sessionId =
          serverSession?.sessionId ||
          `ses_${input.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12)}_${device.deviceId.slice(0, 16)}`;
        const sesDoc: UserSessionTelemetry = {
          sessionId,
          uid: input.uid,
          ipAddress: (serverSession?.ipAddress || 'Unknown').slice(0, 64),
          asn: (serverSession?.asn || 'Unknown').slice(0, 64),
          geoCountry: (serverSession?.geoCountry || 'ZZ').slice(0, 8),
          isVpnProxy: Boolean(serverSession?.isVpnProxy),
          deviceId: device.deviceId.slice(0, 128),
          userAgent: device.userAgent.slice(0, 280),
          status: 'ACTIVE',
          createdAt: serverSession?.createdAt || nowIso,
          lastSeenAt: nowIso,
          displayName: (input.displayName || serverSession?.displayName || '').slice(0, 80),
          email: (input.email || serverSession?.email || '').slice(0, 254),
          phone: (input.phone || serverSession?.phone || '').slice(0, 40),
          authMethod: input.authMethod || serverSession?.authMethod || 'UNKNOWN',
          referredByCode: (input.referredByCode || serverSession?.referredByCode || '').slice(0, 40),
          deviceName: device.deviceName.slice(0, 120),
          deviceModel: device.deviceModel.slice(0, 120),
          osName: device.osName.slice(0, 80),
          browserName: device.browserName.slice(0, 80),
          screenResolution: device.screenResolution.slice(0, 40),
          timezone: device.timezone.slice(0, 64),
          countryName: (serverSession?.countryName || '').slice(0, 80),
          location: (serverSession?.location || '').slice(0, 140),
          geoCoords: (serverSession?.geoCoords || '').slice(0, 64),
          isp: (serverSession?.isp || '').slice(0, 120),
          macAddress: 'Unavailable (browser security)',
          cameraPermission,
          micPermission,
        };
        const sesRef = doc(db, 'sessions', sessionId);
        const snap = await getDoc(sesRef);
        if (!snap.exists()) {
          await setDoc(sesRef, sesDoc);
        } else {
          const { createdAt: _ignoreCreatedAt, ...updateFields } = sesDoc;
          await updateDoc(sesRef, updateFields);
        }
      } catch (fsErr) {
        console.warn('Firestore telemetry mirror skipped:', fsErr instanceof Error ? fsErr.message : fsErr);
      }
    }

    return serverSession;
  } catch (err) {
    console.warn('Client telemetry record skipped:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function fetchServerTelemetrySessions(
  adminSessionToken?: string | null
): Promise<UserSessionTelemetry[]> {
  let token = adminSessionToken || null;
  if (!token && auth.currentUser) {
    try {
      token = await auth.currentUser.getIdToken();
    } catch {
      token = null;
    }
  }
  if (!token) return [];
  const res = await fetch('/api/telemetry/sessions', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return [];
  const json = (await res.json()) as { sessions?: UserSessionTelemetry[] };
  return Array.isArray(json?.sessions) ? json.sessions : [];
}

export async function deleteServerTelemetrySession(
  sessionId: string,
  adminSessionToken?: string | null
): Promise<boolean> {
  let token = adminSessionToken || null;
  if (!token && auth.currentUser) {
    try {
      token = await auth.currentUser.getIdToken();
    } catch {
      token = null;
    }
  }
  if (!token) return false;
  const res = await fetch(`/api/telemetry/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok;
}
