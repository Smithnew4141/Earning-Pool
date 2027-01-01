// Real-time Backend ↔ User App (Web & Android APK) synchronization client.
// Subscribes to Server-Sent Events (/api/realtime/stream) with exponential backoff
// auto-reconnect and version-checked catch-up on reconnect / foreground resume.

import { resolveApiUrl } from './appRuntime';
import { fetchGlobalAudioConfig } from './audio';
import { fetchServerTimeOffsetMs } from './ledgerEngine';
import {
  ADMIN_LAYOUT_UPDATED_EVENT,
  fetchAdminLayout,
  fetchApkConfig,
  fetchBoardAnimations,
  fetchGameModesConfig,
  fetchPlatformAppearance,
  fetchPlatformPolicies,
  fetchPlatformPopups,
  fetchReferralRates,
  MERCHANTS_UPDATED_EVENT,
  NOTIFICATIONS_UPDATED_EVENT,
  PRESENCE_UPDATED_EVENT,
  SYSTEM_CREDIT_UPDATED_EVENT,
} from './platformApi';

type RealtimeTopic =
  | 'audio'
  | 'appearance'
  | 'policies'
  | 'referrals'
  | 'admin_layout'
  | 'merchants'
  | 'notifications'
  | 'animations'
  | 'popups'
  | 'game_modes'
  | 'presence'
  | 'system_credit'
  | 'config';

interface RealtimePayload {
  topic?: RealtimeTopic;
  version?: number;
  serverNowMs?: number;
  topics?: Partial<Record<Exclude<RealtimeTopic, 'config'>, number>>;
}

export interface RealtimeSyncOptions {
  onServerTimeOffset?: (offsetMs: number) => void;
}

const TOPICS: RealtimeTopic[] = [
  'audio',
  'appearance',
  'policies',
  'referrals',
  'admin_layout',
  'merchants',
  'notifications',
  'animations',
  'popups',
  'game_modes',
  'presence',
  'system_credit',
  'config',
];

async function refreshTopic(topic: RealtimeTopic): Promise<void> {
  try {
    switch (topic) {
      case 'audio':
        await fetchGlobalAudioConfig(true);
        break;
      case 'appearance':
        await fetchPlatformAppearance();
        break;
      case 'policies':
        await fetchPlatformPolicies();
        break;
      case 'referrals':
        await fetchReferralRates();
        break;
      case 'admin_layout': {
        const cfg = await fetchAdminLayout();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(ADMIN_LAYOUT_UPDATED_EVENT, { detail: cfg }));
        }
        break;
      }
      case 'merchants':
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(MERCHANTS_UPDATED_EVENT));
        }
        break;
      case 'notifications':
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
        }
        break;
      case 'animations':
        await fetchBoardAnimations();
        break;
      case 'popups':
        await fetchPlatformPopups();
        break;
      case 'game_modes':
        await fetchGameModesConfig();
        break;
      case 'presence':
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(PRESENCE_UPDATED_EVENT));
        }
        break;
      case 'system_credit':
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(SYSTEM_CREDIT_UPDATED_EVENT));
        }
        break;
      case 'config':
        await Promise.allSettled([
          fetchGlobalAudioConfig(true),
          fetchPlatformAppearance(),
          fetchPlatformPolicies(),
          fetchReferralRates(),
          fetchApkConfig(),
          fetchBoardAnimations(),
          fetchPlatformPopups(),
          fetchGameModesConfig(),
        ]);
        break;
    }
  } catch {
    // non-fatal; reconnect/next event will retry
  }
}

export function startRealtimeSync(options?: RealtimeSyncOptions): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  let stopped = false;
  let es: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let retryAttempt = 0;
  let lastKnownVersion = 0;
  let lastTopicVersions: Record<string, number> = {};

  const syncServerClock = () => {
    if (!options?.onServerTimeOffset) return;
    void fetchServerTimeOffsetMs()
      .then((offset) => {
        if (!stopped) options.onServerTimeOffset?.(offset);
      })
      .catch(() => {});
  };

  const applyServerSnapshotVersions = async (payload: RealtimePayload) => {
    const incomingVer = Number(payload.version || 0);
    if (!Number.isFinite(incomingVer) || incomingVer <= 0) return;

    if (lastKnownVersion === 0) {
      lastKnownVersion = incomingVer;
      if (payload.topics && typeof payload.topics === 'object') {
        lastTopicVersions = { ...payload.topics } as Record<string, number>;
      }
      return;
    }

    if (incomingVer <= lastKnownVersion) return;

    const changed: RealtimeTopic[] = [];
    if (payload.topics && typeof payload.topics === 'object') {
      for (const [k, v] of Object.entries(payload.topics)) {
        if (typeof v === 'number' && v > (lastTopicVersions[k] || 0)) {
          changed.push(k as RealtimeTopic);
          lastTopicVersions[k] = v;
        }
      }
    }
    lastKnownVersion = incomingVer;

    if (changed.length === 0) {
      await refreshTopic('config');
    } else {
      await Promise.allSettled(changed.map((t) => refreshTopic(t)));
    }
  };

  const checkMissedUpdates = async () => {
    if (stopped) return;
    try {
      const res = await fetch('/api/realtime/version', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as RealtimePayload;
      await applyServerSnapshotVersions(data);
    } catch {
      // ignore transient network failures
    }
  };

  const clearReconnect = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (stopped) return;
    clearReconnect();
    const delayMs = Math.min(15_000, 1_000 * Math.pow(2, Math.min(retryAttempt, 4)));
    retryAttempt += 1;
    reconnectTimer = window.setTimeout(() => {
      if (!stopped) connect();
    }, delayMs);
  };

  const connect = () => {
    if (stopped) return;
    try {
      if (es) {
        es.close();
        es = null;
      }
      const streamUrl = resolveApiUrl('/api/realtime/stream');
      const nextEs = new EventSource(streamUrl, { withCredentials: true });
      es = nextEs;

      nextEs.onopen = () => {
        const hadConnectedBefore = retryAttempt > 0;
        retryAttempt = 0;
        if (hadConnectedBefore) {
          syncServerClock();
          void checkMissedUpdates();
        }
      };

      nextEs.addEventListener('hello', (evt) => {
        try {
          const data = JSON.parse((evt as MessageEvent).data || '{}') as RealtimePayload;
          void applyServerSnapshotVersions(data);
        } catch {
          // ignore malformed event payload
        }
      });

      for (const topic of TOPICS) {
        nextEs.addEventListener(topic, (evt) => {
          try {
            const data = JSON.parse((evt as MessageEvent).data || '{}') as RealtimePayload;
            const v = Number(data.version || 0);
            if (Number.isFinite(v) && v > lastKnownVersion) {
              lastKnownVersion = v;
              if (topic !== 'config') {
                lastTopicVersions[topic] = v;
              }
            }
            void refreshTopic(topic);
            window.dispatchEvent(new CustomEvent('ep-realtime-event', { detail: { topic, ...data } }));
          } catch {
            void refreshTopic(topic);
          }
        });
      }

      nextEs.onerror = () => {
        try {
          nextEs.close();
        } catch {
          // ignore close errors
        }
        if (es === nextEs) es = null;
        scheduleReconnect();
      };
    } catch {
      scheduleReconnect();
    }
  };

  const onForegroundOrOnline = () => {
    if (stopped) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    syncServerClock();
    void checkMissedUpdates();
    if (!es || es.readyState === EventSource.CLOSED) {
      retryAttempt = 0;
      connect();
    }
  };

  connect();
  document.addEventListener('visibilitychange', onForegroundOrOnline);
  window.addEventListener('online', onForegroundOrOnline);
  window.addEventListener('focus', onForegroundOrOnline);

  return () => {
    stopped = true;
    clearReconnect();
    document.removeEventListener('visibilitychange', onForegroundOrOnline);
    window.removeEventListener('online', onForegroundOrOnline);
    window.removeEventListener('focus', onForegroundOrOnline);
    if (es) {
      try {
        es.close();
      } catch {
        // ignore close errors
      }
      es = null;
    }
  };
}
