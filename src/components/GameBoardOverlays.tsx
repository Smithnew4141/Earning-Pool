import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Megaphone, Sparkles, X } from 'lucide-react';
import {
  ANIMATIONS_UPDATED_EVENT,
  fetchBoardAnimations,
  fetchGameModesConfig,
  fetchPlatformPopups,
  GAME_MODES_UPDATED_EVENT,
  getCachedBoardAnimations,
  getCachedGameModes,
  getCachedPlatformPopups,
  POPUPS_UPDATED_EVENT,
} from '../lib/platformApi';
import type {
  BoardAnimationItem,
  GameModeConfig,
  PlatformPopupItem,
} from '../types/platform';

const DISMISSED_KEY = 'ep_dismissed_popups_v1';

function readDismissedIds(): Set<string> {
  try {
    const raw = sessionStorage.getItem(DISMISSED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveDismissedIds(set: Set<string>): void {
  try {
    sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(Array.from(set).slice(-120)));
  } catch {
    // ignore storage quota errors
  }
}

function sanitizeSafeHref(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function renderAnimationElement(anim: BoardAnimationItem) {
  const s = Math.max(20, Math.min(360, anim.sizePx));
  const dur = `${Math.max(0.6, anim.speedSec)}s`;
  const style: React.CSSProperties = {
    width: s,
    height: s,
    opacity: anim.opacity,
    animationDuration: dur,
  };

  switch (anim.type) {
    case 'pulse_orb':
      return (
        <div
          className="rounded-full ep-anim-pulse-orb"
          style={{
            ...style,
            background: `radial-gradient(circle, ${anim.color} 0%, ${anim.secondaryColor}88 45%, transparent 72%)`,
            boxShadow: `0 0 34px ${anim.color}aa`,
          }}
        />
      );
    case 'rotating_ring':
      return (
        <div
          className="rounded-full ep-anim-rotating-ring"
          style={{
            ...style,
            border: `3px dashed ${anim.color}`,
            boxShadow: `0 0 24px ${anim.color}88, inset 0 0 18px ${anim.secondaryColor}66`,
          }}
        />
      );
    case 'floating_spark':
      return (
        <div
          className="rounded-full ep-anim-floating-spark"
          style={{
            ...style,
            background: `radial-gradient(circle at 32% 32%, #ffffff 0%, ${anim.color} 35%, ${anim.secondaryColor}44 72%, transparent 100%)`,
            boxShadow: `0 0 30px ${anim.color}bb`,
          }}
        />
      );
    case 'glow_wave':
      return (
        <div
          className="rounded-full ep-anim-glow-wave"
          style={{
            ...style,
            border: `3px solid ${anim.color}`,
            boxShadow: `0 0 24px ${anim.color}aa`,
          }}
        />
      );
    case 'neon_frame':
      return (
        <div
          className="rounded-2xl ep-anim-neon-frame"
          style={{
            ...style,
            height: Math.round(s * 0.62),
            border: `2.5px solid ${anim.color}`,
            boxShadow: `0 0 22px ${anim.color}aa, inset 0 0 18px ${anim.secondaryColor}66`,
          }}
        />
      );
    case 'star_twinkle':
      return (
        <svg viewBox="0 0 100 100" style={style} className="ep-anim-star-twinkle drop-shadow-lg" aria-hidden="true">
          <path
            d="M50 4 L60 40 L96 50 L60 60 L50 96 L40 60 L4 50 L40 40 Z"
            fill={anim.color}
            stroke={anim.secondaryColor}
            strokeWidth="3"
          />
        </svg>
      );
    case 'badge_bounce':
      return (
        <div
          className="ep-anim-badge-bounce px-3 py-1 rounded-full font-extrabold uppercase tracking-wider border shadow-lg whitespace-nowrap"
          style={{
            opacity: anim.opacity,
            animationDuration: dur,
            fontSize: `${Math.max(10, Math.min(26, Math.round(s / 6)))}px`,
            background: `linear-gradient(135deg, ${anim.color}, ${anim.secondaryColor})`,
            borderColor: '#ffffffaa',
            color: '#0f172a',
            boxShadow: `0 0 22px ${anim.color}99`,
          }}
        >
          {anim.label || 'LIVE'}
        </div>
      );
    case 'confetti_burst':
    default:
      return (
        <div className="relative ep-anim-star-twinkle" style={style}>
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, idx) => (
            <span
              key={deg}
              className="absolute top-1/2 left-1/2 rounded-full"
              style={{
                width: Math.max(6, Math.round(s * 0.14)),
                height: Math.max(6, Math.round(s * 0.14)),
                backgroundColor: idx % 2 === 0 ? anim.color : anim.secondaryColor,
                boxShadow: `0 0 12px ${idx % 2 === 0 ? anim.color : anim.secondaryColor}`,
                transform: `translate(-50%, -50%) rotate(${deg}deg) translateY(-${Math.round(s * 0.34)}px)`,
              }}
            />
          ))}
        </div>
      );
  }
}

export function BoardCustomAnimationsLayer() {
  const [items, setItems] = useState<BoardAnimationItem[]>(() => getCachedBoardAnimations());

  useEffect(() => {
    void fetchBoardAnimations().then(setItems).catch(() => {});
    const onUpd = (e: Event) => {
      const detail = (e as CustomEvent<BoardAnimationItem[]>).detail;
      if (Array.isArray(detail)) setItems(detail);
    };
    window.addEventListener(ANIMATIONS_UPDATED_EVENT, onUpd);
    return () => window.removeEventListener(ANIMATIONS_UPDATED_EVENT, onUpd);
  }, []);

  const active = useMemo(() => items.filter((it) => it.enabled), [items]);
  if (active.length === 0) return null;

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-[6]" aria-hidden="true">
      {active.map((it) => (
        <div
          key={it.id}
          className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{ left: `${it.xPct}%`, top: `${it.yPct}%` }}
        >
          {renderAnimationElement(it)}
        </div>
      ))}
    </div>
  );
}

function buildSafeHtmlSrcDoc(rawHtml: string, textHex?: string, bgHex?: string): string {
  const safeBg = bgHex && /^#[0-9a-fA-F]{6}$/.test(bgHex) ? bgHex : 'transparent';
  const safeText = textHex && /^#[0-9a-fA-F]{6}$/.test(textHex) ? textHex : '#f8fafc';
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data: /; media-src https: /; style-src 'unsafe-inline'; font-src https: data:;" />
<style>
  html, body { margin: 0; padding: 0; background: ${safeBg}; color: ${safeText}; font-family: system-ui, -apple-system, sans-serif; overflow-x: hidden; }
  img, video, svg { max-width: 100%; height: auto; }
  a { color: #fde047; }
</style>
</head>
<body>${rawHtml}</body>
</html>`;
}

function getPopupAnimClass(style?: PlatformPopupItem['animationStyle']): string {
  switch (style) {
    case 'none':
      return '';
    case 'pulse':
      return 'ep-popup-anim-pulse';
    case 'float':
      return 'ep-popup-anim-float';
    case 'glow':
      return 'ep-popup-anim-glow';
    case 'bounce':
      return 'ep-popup-anim-bounce';
    case 'slide':
      return 'ep-popup-anim-slide';
    case 'zoom':
    default:
      return 'ep-popup-anim-zoom';
  }
}

function getPopupSizeClass(size?: PlatformPopupItem['displaySize']): string {
  switch (size) {
    case 'compact':
      return 'max-w-sm';
    case 'large':
      return 'max-w-xl';
    case 'medium':
    default:
      return 'max-w-md';
  }
}

export function PlatformPopupOverlay({
  surface,
  isFreeMode,
  currentUid,
  currentAccountId,
}: {
  surface: 'board' | 'global';
  isFreeMode: boolean;
  currentUid?: string | null;
  currentAccountId?: string | null;
}) {
  const [items, setItems] = useState<PlatformPopupItem[]>(() => getCachedPlatformPopups());
  const [gameModes, setGameModes] = useState<GameModeConfig>(() => getCachedGameModes());
  const [dismissed, setDismissed] = useState<Set<string>>(() => readDismissedIds());
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    void fetchPlatformPopups().then(setItems).catch(() => {});
    void fetchGameModesConfig().then(setGameModes).catch(() => {});

    const onPopups = (e: Event) => {
      const detail = (e as CustomEvent<PlatformPopupItem[]>).detail;
      if (Array.isArray(detail)) setItems(detail);
    };
    const onModes = (e: Event) => {
      const detail = (e as CustomEvent<GameModeConfig>).detail;
      if (detail) setGameModes(detail);
    };
    window.addEventListener(POPUPS_UPDATED_EVENT, onPopups);
    window.addEventListener(GAME_MODES_UPDATED_EVENT, onModes);
    return () => {
      window.removeEventListener(POPUPS_UPDATED_EVENT, onPopups);
      window.removeEventListener(GAME_MODES_UPDATED_EVENT, onModes);
    };
  }, []);

  const activePopup = useMemo(() => {
    const uidLower = (currentUid || '').trim().toLowerCase();
    const accLower = (currentAccountId || '').trim().toLowerCase();
    return (
      items.find((it) => {
        if (!it.enabled) return false;
        if (dismissed.has(it.id)) return false;
        if (surface === 'board' && it.target !== 'board') return false;
        if (surface === 'global' && it.target !== 'all') return false;
        if (Array.isArray(it.targetUserIds) && it.targetUserIds.length > 0) {
          const targets = it.targetUserIds.map((x) => x.trim().toLowerCase()).filter(Boolean);
          if (targets.length > 0) {
            const matched =
              (uidLower && targets.includes(uidLower)) ||
              (accLower && targets.includes(accLower));
            if (!matched) return false;
          }
        }
        if (it.kind === 'ad') {
          if (it.onlyFreeMode && (!isFreeMode || !gameModes.freeModeAdsEnabled)) return false;
        }
        return true;
      }) || null
    );
  }, [items, dismissed, surface, isFreeMode, gameModes.freeModeAdsEnabled, currentUid, currentAccountId]);

  const dismissById = (id: string) => {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(id);
      saveDismissedIds(next);
      return next;
    });
  };

  // Auto-close timer when admin sets durationSec > 0
  useEffect(() => {
    if (!activePopup) {
      setSecondsLeft(null);
      return;
    }
    const dur = Math.max(0, Math.round(activePopup.durationSec || 0));
    if (dur <= 0) {
      setSecondsLeft(null);
      return;
    }
    setSecondsLeft(dur);
    const id = activePopup.id;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(interval);
          dismissById(id);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activePopup?.id, activePopup?.durationSec]);

  if (!activePopup) return null;

  const dismiss = () => dismissById(activePopup.id);

  const safeImg = sanitizeSafeHref(activePopup.imageUrl);
  const safeVideo = sanitizeSafeHref(activePopup.videoUrl);
  const safeCta = sanitizeSafeHref(activePopup.ctaUrl);
  const hasHtml = Boolean(activePopup.customHtml && activePopup.customHtml.trim().length > 0);
  const isAd = activePopup.kind === 'ad';
  const totalDur = Math.max(0, Math.round(activePopup.durationSec || 0));
  const progressPct =
    totalDur > 0 && secondsLeft !== null ? Math.max(0, Math.min(100, (secondsLeft / totalDur) * 100)) : 0;

  const customBg = activePopup.bgHex && /^#[0-9a-fA-F]{6}$/.test(activePopup.bgHex) ? activePopup.bgHex : undefined;
  const customAccent =
    activePopup.accentHex && /^#[0-9a-fA-F]{6}$/.test(activePopup.accentHex) ? activePopup.accentHex : undefined;
  const customText =
    activePopup.textHex && /^#[0-9a-fA-F]{6}$/.test(activePopup.textHex) ? activePopup.textHex : undefined;

  return (
    <div
      className={`${
        surface === 'board' ? 'absolute' : 'fixed'
      } inset-0 z-[80] flex items-center justify-center p-3 bg-black/58 backdrop-blur-[2px]`}
      role="dialog"
      aria-modal="true"
      aria-label={activePopup.title}
    >
      <div
        className={`relative w-full ${getPopupSizeClass(activePopup.displaySize)} ${getPopupAnimClass(
          activePopup.animationStyle
        )} rounded-2xl border shadow-2xl overflow-hidden max-h-[88dvh] flex flex-col ${
          customBg
            ? ''
            : isAd
            ? 'bg-gradient-to-b from-[#1f1708] to-[#0f1016]'
            : 'bg-gradient-to-b from-[#0a1e18] to-[#0f1016]'
        } ${customAccent ? '' : isAd ? 'border-amber-400/80' : 'border-emerald-400/80'}`}
        style={{
          ...(customBg ? { backgroundColor: customBg } : {}),
          ...(customAccent ? { borderColor: customAccent, boxShadow: `0 0 32px ${customAccent}44` } : {}),
        }}
      >
        {totalDur > 0 && secondsLeft !== null && (
          <div className="w-full h-1 bg-black/40 shrink-0">
            <div
              className="h-full transition-all duration-1000 linear"
              style={{
                width: `${progressPct}%`,
                backgroundColor: customAccent || (isAd ? '#fbbf24' : '#34d399'),
              }}
            />
          </div>
        )}

        <button
          type="button"
          onClick={dismiss}
          aria-label="Close popup"
          title="Close"
          className="absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-full bg-black/75 hover:bg-black text-white border border-white/30 flex items-center justify-center cursor-pointer transition-transform active:scale-95"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="overflow-y-auto flex-1 min-h-0">
          {safeVideo && (
            <video
              src={safeVideo}
              controls
              autoPlay
              muted
              loop
              playsInline
              className="w-full max-h-56 object-cover bg-black"
            />
          )}

          {!safeVideo && safeImg && (
            <img
              src={safeImg}
              alt={activePopup.title}
              className="w-full max-h-52 object-cover bg-slate-950"
              referrerPolicy="no-referrer"
            />
          )}

          <div className="p-4 sm:p-5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 pr-8">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                  customAccent
                    ? 'text-slate-950'
                    : isAd
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-emerald-400 text-slate-950'
                }`}
                style={customAccent ? { backgroundColor: customAccent } : undefined}
              >
                {isAd ? <Sparkles className="w-3 h-3" /> : <Megaphone className="w-3 h-3" />}
                {isAd ? 'Advertisement' : 'Announcement'}
              </span>
              {totalDur > 0 && secondsLeft !== null && (
                <span className="px-2 py-0.5 rounded-full bg-black/50 border border-white/15 text-[10px] font-mono text-slate-200 tabular-nums">
                  {secondsLeft}s
                </span>
              )}
            </div>

            <h3
              className="text-base sm:text-lg font-extrabold leading-snug"
              style={{ color: customText || '#ffffff' }}
            >
              {activePopup.title}
            </h3>

            {activePopup.message && (
              <p
                className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap"
                style={{ color: customText ? `${customText}e6` : '#e2e8f0' }}
              >
                {activePopup.message}
              </p>
            )}

            {hasHtml && (
              <div className="rounded-xl overflow-hidden border border-white/15 bg-black/25">
                <iframe
                  title={activePopup.title}
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  srcDoc={buildSafeHtmlSrcDoc(activePopup.customHtml || '', customText, customBg)}
                  className="w-full h-44 border-0 block"
                />
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={dismiss}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-100 cursor-pointer"
              >
                Close
              </button>
              {safeCta && activePopup.ctaLabel && (
                <a
                  href={safeCta}
                  target={safeCta.startsWith('http') ? '_blank' : undefined}
                  rel={safeCta.startsWith('http') ? 'noopener noreferrer' : undefined}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold ${
                    customAccent
                      ? 'text-slate-950 hover:brightness-110'
                      : isAd
                      ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  }`}
                  style={customAccent ? { backgroundColor: customAccent } : undefined}
                >
                  <span>{activePopup.ctaLabel}</span>
                  {safeCta.startsWith('http') && <ExternalLink className="w-3.5 h-3.5" />}
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
