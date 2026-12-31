import { type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, X } from 'lucide-react';

const STORAGE_KEY = 'ep_support_fab_pos_v1';
const EDGE_MARGIN = 12;
const DRAG_THRESHOLD_PX = 6;
const FLING_TIME_MS = 140;

interface StoredRatio {
  xRatio: number;
  yRatio: number;
}

interface FloatingSupportButtonProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  children: ReactNode;
}

function getButtonSize(): number {
  if (typeof window === 'undefined') return 56;
  const compact =
    window.innerWidth <= 639 || (window.innerHeight <= 540 && window.innerWidth <= 1023);
  return compact ? 38 : 56;
}

function clampPos(left: number, top: number, size: number) {
  const maxLeft = Math.max(EDGE_MARGIN, window.innerWidth - size - EDGE_MARGIN);
  const maxTop = Math.max(EDGE_MARGIN, window.innerHeight - size - EDGE_MARGIN);
  return {
    left: Math.min(maxLeft, Math.max(EDGE_MARGIN, left)),
    top: Math.min(maxTop, Math.max(EDGE_MARGIN, top)),
  };
}

function loadInitialPos(size: number): { left: number; top: number } {
  const fallback = clampPos(
    window.innerWidth - size - (size <= 40 ? 12 : 24),
    window.innerHeight - size - (size <= 40 ? 12 : 24),
    size
  );
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredRatio>;
    if (
      typeof parsed.xRatio === 'number' &&
      typeof parsed.yRatio === 'number' &&
      Number.isFinite(parsed.xRatio) &&
      Number.isFinite(parsed.yRatio)
    ) {
      const availW = Math.max(1, window.innerWidth - size - EDGE_MARGIN * 2);
      const availH = Math.max(1, window.innerHeight - size - EDGE_MARGIN * 2);
      return clampPos(
        EDGE_MARGIN + Math.min(1, Math.max(0, parsed.xRatio)) * availW,
        EDGE_MARGIN + Math.min(1, Math.max(0, parsed.yRatio)) * availH,
        size
      );
    }
  } catch {
    // ignore invalid stored position
  }
  return fallback;
}

function savePos(left: number, top: number, size: number) {
  try {
    const availW = Math.max(1, window.innerWidth - size - EDGE_MARGIN * 2);
    const availH = Math.max(1, window.innerHeight - size - EDGE_MARGIN * 2);
    const payload: StoredRatio = {
      xRatio: Math.min(1, Math.max(0, (left - EDGE_MARGIN) / availW)),
      yRatio: Math.min(1, Math.max(0, (top - EDGE_MARGIN) / availH)),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota / privacy errors
  }
}

export function FloatingSupportButton({
  open,
  onToggle,
  onClose,
  children,
}: FloatingSupportButtonProps) {
  const [size, setSize] = useState<number>(() =>
    typeof window === 'undefined' ? 56 : getButtonSize()
  );
  const [pos, setPos] = useState<{ left: number; top: number }>(() =>
    typeof window === 'undefined' ? { left: 24, top: 24 } : loadInitialPos(getButtonSize())
  );
  const [dragging, setDragging] = useState(false);
  const [flinging, setFlinging] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    moved: boolean;
    samples: Array<{ x: number; y: number; t: number }>;
  } | null>(null);
  const justDraggedRef = useRef(false);
  const flingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncViewport = useCallback(() => {
    const nextSize = getButtonSize();
    setSize(nextSize);
    setPos((prev) => {
      const clamped = clampPos(prev.left, prev.top, nextSize);
      return clamped;
    });
  }, []);

  useEffect(() => {
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      if (flingTimerRef.current) clearTimeout(flingTimerRef.current);
    };
  }, [syncViewport]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (flingTimerRef.current) {
      clearTimeout(flingTimerRef.current);
      flingTimerRef.current = null;
      setFlinging(false);
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: pos.left,
      origTop: pos.top,
      moved: false,
      samples: [{ x: e.clientX, y: e.clientY, t: performance.now() }],
    };
    justDraggedRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      drag.moved = true;
      setDragging(true);
    }
    if (!drag.moved) return;
    const now = performance.now();
    drag.samples.push({ x: e.clientX, y: e.clientY, t: now });
    if (drag.samples.length > 8) drag.samples.shift();
    setPos(clampPos(drag.origLeft + dx, drag.origTop + dy, size));
  };

  const finishDrag = (e: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    setDragging(false);

    if (!drag.moved || cancelled) return;
    justDraggedRef.current = true;
    setTimeout(() => {
      justDraggedRef.current = false;
    }, 150);

    // Gentle fling momentum when released quickly
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const current = clampPos(drag.origLeft + dx, drag.origTop + dy, size);
    const now = performance.now();
    const recent = drag.samples.find((s) => now - s.t <= 100) || drag.samples[0];
    const dt = Math.max(16, now - recent.t);
    const vx = (e.clientX - recent.x) / dt; // px per ms
    const vy = (e.clientY - recent.y) / dt;
    const speed = Math.hypot(vx, vy);

    if (speed > 0.25) {
      const target = clampPos(
        current.left + vx * FLING_TIME_MS,
        current.top + vy * FLING_TIME_MS,
        size
      );
      setFlinging(true);
      setPos(target);
      savePos(target.left, target.top, size);
      flingTimerRef.current = setTimeout(() => {
        setFlinging(false);
        flingTimerRef.current = null;
      }, 300);
    } else {
      setPos(current);
      savePos(current.left, current.top, size);
    }
  };

  const handleClick = () => {
    if (justDraggedRef.current) {
      justDraggedRef.current = false;
      return;
    }
    onToggle();
  };

  // Position chat drawer smartly relative to the floating button without clipping offscreen
  const getDrawerStyle = (): CSSProperties | undefined => {
    if (typeof window === 'undefined') return undefined;
    const isNarrow = window.innerWidth <= 639;
    if (isNarrow) return undefined;
    const drawerW = Math.min(window.innerWidth - 24, 400);
    const drawerH = Math.min(window.innerHeight - 96, 540);
    const centerX = pos.left + size / 2;
    const centerY = pos.top + size / 2;
    const gap = 12;

    const rawLeft =
      centerX > window.innerWidth / 2 ? pos.left + size - drawerW : pos.left;
    const rawTop =
      centerY > window.innerHeight / 2 ? pos.top - drawerH - gap : pos.top + size + gap;

    return {
      left: Math.min(Math.max(12, rawLeft), Math.max(12, window.innerWidth - drawerW - 12)),
      top: Math.min(Math.max(12, rawTop), Math.max(12, window.innerHeight - drawerH - 12)),
      right: 'auto',
      bottom: 'auto',
      width: drawerW,
      height: drawerH,
    };
  };

  return (
    <>
      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px] sm:hidden"
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label="Customer Service Live Chat"
            style={getDrawerStyle()}
            className="ep-support-drawer fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] z-50 w-[min(calc(100vw-1.5rem),400px)] h-[min(calc(100dvh-6.5rem),540px)]"
          >
            {children}
          </div>
        </>
      )}

      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        onClick={handleClick}
        aria-label={open ? 'Close Customer Service (drag to move)' : 'Open Customer Service (drag to move)'}
        title="Customer Service — drag to move anywhere"
        style={{
          left: `${pos.left}px`,
          top: `${pos.top}px`,
          right: 'auto',
          bottom: 'auto',
          transition: dragging
            ? 'none'
            : flinging
            ? 'left 280ms cubic-bezier(0.22, 1, 0.36, 1), top 280ms cubic-bezier(0.22, 1, 0.36, 1), transform 120ms ease'
            : 'transform 120ms ease',
        }}
        className={`ep-support-fab fixed z-50 w-14 h-14 rounded-full bg-gradient-to-b from-emerald-400 to-emerald-600 border-2 border-[#FDE047]/80 text-slate-950 shadow-[0_10px_30px_rgba(16,185,129,0.45)] flex items-center justify-center touch-none select-none ${
          dragging ? 'cursor-grabbing scale-110 shadow-[0_14px_34px_rgba(16,185,129,0.65)]' : 'cursor-grab hover:scale-105 active:scale-95'
        }`}
      >
        {open ? (
          <X className="ep-fab-icon w-6 h-6 stroke-[2.5] pointer-events-none" />
        ) : (
          <Headphones className="ep-fab-icon w-6 h-6 stroke-[2.4] pointer-events-none" />
        )}
      </button>
    </>
  );
}
