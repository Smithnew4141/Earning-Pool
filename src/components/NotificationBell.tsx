import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Info,
  XCircle,
} from 'lucide-react';
import {
  fetchNotificationInbox,
  markNotificationRead,
  NOTIFICATIONS_UPDATED_EVENT,
} from '../lib/platformApi';
import type { NotificationRecord, NotificationSeverity } from '../types/platform';

function playSubtleChime(severity: NotificationSeverity): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = severity === 'error' ? 'triangle' : 'sine';
    const baseFreq = severity === 'error' ? 392 : severity === 'warning' ? 523.25 : 659.25;
    osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
    window.setTimeout(() => void ctx.close().catch(() => {}), 360);
  } catch {
    // autoplay or audio blocked
  }
}

function severityBadge(sev: NotificationSeverity): {
  icon: typeof Info;
  cls: string;
  ring: string;
} {
  switch (sev) {
    case 'success':
      return {
        icon: CheckCircle2,
        cls: 'text-emerald-300',
        ring: 'border-emerald-500/40 bg-emerald-950/35',
      };
    case 'warning':
      return {
        icon: AlertTriangle,
        cls: 'text-amber-300',
        ring: 'border-amber-500/40 bg-amber-950/35',
      };
    case 'error':
      return {
        icon: XCircle,
        cls: 'text-rose-300',
        ring: 'border-rose-500/40 bg-rose-950/35',
      };
    default:
      return {
        icon: Info,
        cls: 'text-sky-300',
        ring: 'border-sky-500/40 bg-sky-950/35',
      };
  }
}

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function NotificationBell({
  enabled,
  adminToken = null,
  onOpenFullCenter,
  onLiveToast,
  compact = false,
}: {
  enabled: boolean;
  adminToken?: string | null;
  onOpenFullCenter?: () => void;
  onLiveToast?: (kind: 'ok' | 'err', msg: string) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const loadInbox = useCallback(
    async (notifyNew = false) => {
      if (!enabled) return;
      try {
        const res = await fetchNotificationInbox({ scope: 'mine', limit: 35 }, adminToken);
        setItems(res.items || []);
        setUnreadCount(Number(res.unreadCount || 0));

        if (!initializedRef.current) {
          seenIdsRef.current = new Set((res.items || []).map((i) => i.id));
          initializedRef.current = true;
          return;
        }

        if (notifyNew) {
          const fresh = (res.items || []).filter((i) => !i.isRead && !seenIdsRef.current.has(i.id));
          if (fresh.length > 0) {
            const newest = fresh[0];
            if (res.rolePrefs?.soundEnabled) {
              playSubtleChime(newest.severity);
            }
            if (res.rolePrefs?.toastEnabled && onLiveToast) {
              onLiveToast(
                newest.severity === 'error' ? 'err' : 'ok',
                `${newest.title}: ${newest.message.slice(0, 120)}`
              );
            }
          }
        }
        seenIdsRef.current = new Set((res.items || []).map((i) => i.id));
      } catch {
        // non-fatal when unauthenticated or offline
      }
    },
    [enabled, adminToken, onLiveToast]
  );

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      setUnreadCount(0);
      initializedRef.current = false;
      seenIdsRef.current.clear();
      return;
    }
    void loadInbox(false);
    const onUpdated = () => {
      void loadInbox(true);
    };
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated);
    };
  }, [enabled, loadInbox]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  if (!enabled) return null;

  const handleMarkRead = async (id: string) => {
    try {
      await markNotificationRead({ id }, adminToken);
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, isRead: true } : it)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const handleMarkAll = async () => {
    if (busy || unreadCount === 0) return;
    setBusy(true);
    try {
      await markNotificationRead({ all: true }, adminToken);
      setItems((prev) => prev.map((it) => ({ ...it, isRead: true })));
      setUnreadCount(0);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadInbox(false);
        }}
        aria-label="Notifications"
        title="Notifications"
        className={`relative flex items-center justify-center rounded-xl border transition-colors cursor-pointer ${
          compact
            ? 'min-h-[30px] w-[30px] sm:min-h-[34px] sm:w-[34px] bg-[#14131A] border-[#C5912C]/40 text-[#FDE08D] hover:bg-[#1E1C26]'
            : 'min-h-[36px] w-[36px] bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-200'
        }`}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none flex items-center justify-center border border-slate-950 shadow">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute right-2 sm:right-0 top-14 sm:top-full sm:mt-2 w-[calc(100vw-16px)] sm:w-[360px] max-w-[380px] rounded-2xl bg-[#0D111A] border border-slate-700/90 shadow-2xl z-[80] overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900/90">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-300" />
              <span className="text-xs font-extrabold text-white">Notifications</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[10px] font-bold text-rose-200">
                  {unreadCount} new
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={busy || unreadCount === 0}
              onClick={() => void handleMarkAll()}
              className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all</span>
            </button>
          </div>

          <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-800/80">
            {items.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-400">
                No notifications yet.
              </div>
            ) : (
              items.slice(0, 20).map((it) => {
                const { icon: Icon, cls, ring } = severityBadge(it.severity);
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      if (!it.isRead) void handleMarkRead(it.id);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors hover:bg-slate-800/60 cursor-pointer flex items-start gap-2.5 ${
                      it.isRead ? 'opacity-70' : 'bg-slate-900/50'
                    }`}
                  >
                    <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${ring}`}>
                      <Icon className={`w-3.5 h-3.5 ${cls}`} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">{it.title}</span>
                        {!it.isRead && <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-300 leading-snug break-words">{it.message}</p>
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 pt-0.5">
                        <span className="truncate">
                          {it.kind === 'ADMIN_MESSAGE' ? `From ${it.senderName}` : 'System Alert'}
                        </span>
                        <span className="shrink-0">{formatShortTime(it.createdAt)}</span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {onOpenFullCenter && (
            <div className="px-3.5 py-2 border-t border-slate-800 bg-slate-900/80 text-center">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenFullCenter();
                }}
                className="text-xs font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
              >
                Open Notification Settings &amp; Sender →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
