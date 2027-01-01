import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, HardDrive, Loader2, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import {
  cleanAdminCache,
  fetchAdminCacheStats,
  type AdminCacheCleanResult,
  type AdminCacheStats,
} from '../lib/platformApi';

interface AdminCacheCleanerCardProps {
  canClean: boolean;
  adminSessionToken?: string | null;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

const PRESERVED_LOCAL_KEYS = new Set([
  'ep_lang',
  'ep_language',
  'ep_country',
  'ep_user_country',
  'ep_audio_settings',
  'ep_music_enabled',
  'ep_sfx_enabled',
  'ep_spinnable_ball_pos_v3',
  'ep_tutorial_done',
]);

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function clearSafeBrowserCaches(): Promise<{ cacheBuckets: number; storageKeys: number }> {
  let cacheBuckets = 0;
  let storageKeys = 0;

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const names = await window.caches.keys();
      for (const name of names) {
        const deleted = await window.caches.delete(name);
        if (deleted) cacheBuckets += 1;
      }
    } catch {
      // CacheStorage may be blocked in restricted WebViews
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        if (PRESERVED_LOCAL_KEYS.has(key)) continue;
        // Only clear temporary platform/appearance/layout caches; never touch auth/Firebase keys
        if (
          key.startsWith('ep_platform_') ||
          key.startsWith('ep_admin_layout_') ||
          key.startsWith('ep_cache_') ||
          key.startsWith('ep_tmp_') ||
          key.startsWith('ep_appearance_')
        ) {
          toRemove.push(key);
        }
      }
      for (const key of toRemove) {
        window.localStorage.removeItem(key);
        storageKeys += 1;
      }
    } catch {
      // Ignore storage access errors
    }
  }

  return { cacheBuckets, storageKeys };
}

export function AdminCacheCleanerCard({
  canClean,
  adminSessionToken,
  onNotify,
}: AdminCacheCleanerCardProps) {
  const [stats, setStats] = useState<AdminCacheStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [includeOldNotifications, setIncludeOldNotifications] = useState(false);
  const [includeBrowserCache, setIncludeBrowserCache] = useState(true);
  const [lastSummary, setLastSummary] = useState<string | null>(null);

  const handleScan = useCallback(async () => {
    if (!canClean) return;
    setLoading(true);
    try {
      const next = await fetchAdminCacheStats(adminSessionToken);
      setStats(next);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to scan cache & junk files');
    } finally {
      setLoading(false);
    }
  }, [canClean, adminSessionToken, onNotify]);

  useEffect(() => {
    void handleScan();
  }, [handleScan]);

  const handleClean = async () => {
    if (!canClean || cleaning) return;
    setCleaning(true);
    setLastSummary(null);
    try {
      const res: AdminCacheCleanResult = await cleanAdminCache(
        { includeOldNotifications },
        adminSessionToken
      );
      let browserInfo = '';
      if (includeBrowserCache) {
        const cleared = await clearSafeBrowserCaches();
        if (cleared.cacheBuckets > 0 || cleared.storageKeys > 0) {
          browserInfo = ` + ${cleared.cacheBuckets} browser cache(s), ${cleared.storageKeys} stale key(s)`;
        }
      }
      setStats(res.remaining);
      const summary = `Cleaned ${res.totalRemoved} server item(s) (${formatBytes(res.freedBytes)} freed)${browserInfo}.`;
      setLastSummary(summary);
      onNotify('ok', summary);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to clean cache & junk files');
    } finally {
      setCleaning(false);
    }
  };

  if (!canClean) return null;

  return (
    <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-100">Cache &amp; Junk File Cleaner</h3>
            <p className="text-xs text-slate-400">
              Safely remove expired OTPs, stale rate-limit caches, temp/junk files, and optional old notifications.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleScan()}
          disabled={loading || cleaning}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-50 cursor-pointer transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Scan Now
        </button>
      </div>

      {/* Live metrics grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-700/70 bg-slate-950/60 p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Expired OTPs</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-300">
            {stats ? stats.expiredOtps : '—'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-700/70 bg-slate-950/60 p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Rate Cache</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-cyan-300">
            {stats ? stats.expiredRateBuckets : '—'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-700/70 bg-slate-950/60 p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Junk / Temp Files</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-rose-300">
            {stats ? stats.junkFileCount : '—'}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">
            {stats ? formatBytes(stats.junkBytes) : '0 B'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-700/70 bg-slate-950/60 p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Old Alerts (&gt;30d)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-200">
            {stats ? stats.oldNotifications : '—'}
          </div>
        </div>
      </div>

      {/* Options */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
        <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeBrowserCache}
            onChange={(e) => setIncludeBrowserCache(e.target.checked)}
            className="w-4 h-4 rounded border-slate-600 bg-slate-950 accent-emerald-500"
          />
          Also clear Browser / APK CacheStorage &amp; stale UI cache keys
        </label>

        <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeOldNotifications}
            onChange={(e) => setIncludeOldNotifications(e.target.checked)}
            className="w-4 h-4 rounded border-slate-600 bg-slate-950 accent-amber-500"
          />
          Remove notifications older than 30 days
        </label>
      </div>

      {/* Safety guarantee + Clean action */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
        <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300/90">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Protected: users, wallets, ledger, active sessions &amp; configs are never touched.
        </div>

        <button
          type="button"
          onClick={() => void handleClean()}
          disabled={cleaning || loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50 cursor-pointer transition-colors"
        >
          {cleaning ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Trash2 className="w-4 h-4" />
          )}
          Clean Cache &amp; Junk
        </button>
      </div>

      {lastSummary && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{lastSummary}</span>
        </div>
      )}
    </div>
  );
}
