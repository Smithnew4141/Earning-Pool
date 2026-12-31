import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { GripVertical, Maximize2, Palette, RotateCcw, Save, Sliders, X } from 'lucide-react';
import {
  ADMIN_LAYOUT_UPDATED_EVENT,
  cacheAndBroadcastAdminLayout,
  DEFAULT_ADMIN_LAYOUT,
  fetchAdminLayout,
  getCachedAdminLayout,
  saveAdminLayout,
} from '../lib/platformApi';
import type { AdminElementStyle, AdminLayoutConfig } from '../types/platform';

interface AdminLayoutContextValue {
  layout: AdminLayoutConfig;
  editMode: boolean;
  setEditMode: (next: boolean) => void;
  selectedId: string | null;
  selectedLabel: string;
  selectElement: (id: string | null, label?: string) => void;
  updateGlobal: (patch: Partial<AdminLayoutConfig>) => void;
  updateElement: (id: string, patch: Partial<AdminElementStyle>) => void;
  resetElement: (id: string) => void;
  resetAll: () => void;
  saveToServer: () => Promise<void>;
  saving: boolean;
  canEdit: boolean;
}

const AdminLayoutContext = createContext<AdminLayoutContextValue | null>(null);

export function useAdminLayout(): AdminLayoutContextValue | null {
  return useContext(AdminLayoutContext);
}

interface AdminLayoutProviderProps {
  canEdit: boolean;
  adminSessionToken?: string | null;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
  children: ReactNode;
}

export function AdminLayoutProvider({
  canEdit,
  adminSessionToken = null,
  onNotify,
  children,
}: AdminLayoutProviderProps) {
  const [layout, setLayout] = useState<AdminLayoutConfig>(() => getCachedAdminLayout());
  const [editMode, setEditMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLabel, setSelectedLabel] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchAdminLayout().then((cfg) => {
      if (active) setLayout(cfg);
    });
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<AdminLayoutConfig>).detail;
      if (detail) setLayout(detail);
    };
    window.addEventListener(ADMIN_LAYOUT_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.removeEventListener(ADMIN_LAYOUT_UPDATED_EVENT, onUpdated);
    };
  }, []);

  const updateGlobal = useCallback((patch: Partial<AdminLayoutConfig>) => {
    setLayout((prev) => {
      const next = { ...prev, ...patch };
      cacheAndBroadcastAdminLayout(next);
      return next;
    });
  }, []);

  const updateElement = useCallback((id: string, patch: Partial<AdminElementStyle>) => {
    setLayout((prev) => {
      const next: AdminLayoutConfig = {
        ...prev,
        elements: {
          ...prev.elements,
          [id]: { ...(prev.elements[id] || {}), ...patch },
        },
      };
      cacheAndBroadcastAdminLayout(next);
      return next;
    });
  }, []);

  const resetElement = useCallback((id: string) => {
    setLayout((prev) => {
      const copy = { ...prev.elements };
      delete copy[id];
      const next: AdminLayoutConfig = { ...prev, elements: copy };
      cacheAndBroadcastAdminLayout(next);
      return next;
    });
  }, []);

  const resetAll = useCallback(() => {
    const fresh: AdminLayoutConfig = {
      ...DEFAULT_ADMIN_LAYOUT,
      updatedAt: new Date().toISOString(),
    };
    setLayout(fresh);
    setSelectedId(null);
    setSelectedLabel('');
    cacheAndBroadcastAdminLayout(fresh);
    onNotify('ok', 'Backend layout reset to default.');
  }, [onNotify]);

  const selectElement = useCallback((id: string | null, label = '') => {
    setSelectedId(id);
    setSelectedLabel(label || id || '');
  }, []);

  const saveToServer = useCallback(async () => {
    setSaving(true);
    try {
      const saved = await saveAdminLayout(layout, adminSessionToken);
      setLayout(saved);
      onNotify('ok', 'Backend layout, colors, and sizes saved.');
    } catch (e) {
      // Local cache already saved immediately for instant UX
      onNotify(
        'err',
        e instanceof Error
          ? `${e.message} (Changes kept locally in this browser.)`
          : 'Could not sync layout to server.'
      );
    } finally {
      setSaving(false);
    }
  }, [adminSessionToken, layout, onNotify]);

  return (
    <AdminLayoutContext.Provider
      value={{
        layout,
        editMode,
        setEditMode,
        selectedId,
        selectedLabel,
        selectElement,
        updateGlobal,
        updateElement,
        resetElement,
        resetAll,
        saveToServer,
        saving,
        canEdit,
      }}
    >
      {children}
    </AdminLayoutContext.Provider>
  );
}

/**
 * Wraps any Admin Console section/card so it can be dragged left/right to resize
 * and customized with its own background color, border color, text color, padding,
 * border radius, and font size when Customize Mode is enabled.
 */
export function CustomAdminElement({
  id,
  label,
  className = '',
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ctx = useAdminLayout();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<'left' | 'right' | null>(null);

  if (!ctx) return <div className={className}>{children}</div>;

  const { layout, editMode, selectedId, selectElement, updateElement } = ctx;
  const el = layout.elements[id] || {};
  const isSelected = editMode && selectedId === id;

  const startResize = (side: 'left' | 'right', e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const node = wrapperRef.current;
    const parent = node?.parentElement;
    if (!node || !parent) return;

    const startX = e.clientX;
    const parentWidth = Math.max(300, parent.getBoundingClientRect().width);
    const startPct = el.widthPct ?? 100;
    setDragging(side);
    selectElement(id, label);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      // Symmetric resize from center: dragging outward increases width, inward shrinks it
      const signed = side === 'right' ? dx : -dx;
      const deltaPct = (signed * 2 / parentWidth) * 100;
      const nextPct = Math.round(Math.max(35, Math.min(100, startPct + deltaPct)));
      updateElement(id, { widthPct: nextPct });
    };

    const onUp = () => {
      setDragging(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const hasCustomWidth = el.widthPct !== undefined && el.widthPct < 100;
  const hasCustomBg = Boolean(el.bgHex);
  const hasCustomBorder = Boolean(el.borderHex);
  const hasCustomText = Boolean(el.textHex);

  return (
    <div
      ref={wrapperRef}
      style={{
        width: el.widthPct !== undefined ? `${el.widthPct}%` : '100%',
        marginLeft: hasCustomWidth ? 'auto' : undefined,
        marginRight: hasCustomWidth ? 'auto' : undefined,
        backgroundColor: hasCustomBg ? el.bgHex : undefined,
        borderColor: hasCustomBorder ? el.borderHex : undefined,
        borderWidth: hasCustomBorder ? '2px' : undefined,
        borderStyle: hasCustomBorder ? 'solid' : undefined,
        borderRadius: el.borderRadiusPx !== undefined ? `${el.borderRadiusPx}px` : undefined,
        padding: el.paddingPx !== undefined ? `${el.paddingPx}px` : undefined,
        color: hasCustomText ? el.textHex : undefined,
        fontSize: el.fontScale !== undefined ? `${Math.round(el.fontScale * 100)}%` : undefined,
      }}
      className={`relative transition-shadow ${
        editMode
          ? isSelected
            ? 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-[#0B1120] rounded-xl'
            : 'ring-1 ring-dashed ring-slate-500/70 hover:ring-sky-400 rounded-xl'
          : ''
      } ${className}`}
      onClick={(e) => {
        if (!editMode) return;
        e.stopPropagation();
        selectElement(id, label);
      }}
    >
      {editMode && (
        <>
          {/* Label & Select Pill */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              selectElement(id, label);
            }}
            className={`absolute -top-3 left-3 z-20 px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 cursor-pointer shadow border ${
              isSelected
                ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                : 'bg-slate-900 text-sky-300 border-sky-500/60 hover:bg-slate-800'
            }`}
          >
            <Palette className="w-3 h-3" />
            <span>{label}</span>
            {el.widthPct !== undefined && <span className="font-mono opacity-80">· {el.widthPct}%</span>}
          </button>

          {/* Left Drag-to-Resize Handle */}
          <button
            type="button"
            onPointerDown={(e) => startResize('left', e)}
            title="Drag left or right to resize this element"
            aria-label={`Resize ${label} from left`}
            className={`hidden sm:flex absolute -left-3 top-1/2 -translate-y-1/2 z-20 w-5 h-12 rounded-full items-center justify-center cursor-ew-resize border shadow-lg transition-colors ${
              dragging === 'left'
                ? 'bg-emerald-400 border-white text-slate-950'
                : 'bg-slate-900/95 hover:bg-emerald-500 border-emerald-400/70 text-emerald-300 hover:text-slate-950'
            }`}
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>

          {/* Right Drag-to-Resize Handle */}
          <button
            type="button"
            onPointerDown={(e) => startResize('right', e)}
            title="Drag left or right to resize this element"
            aria-label={`Resize ${label} from right`}
            className={`hidden sm:flex absolute -right-3 top-1/2 -translate-y-1/2 z-20 w-5 h-12 rounded-full items-center justify-center cursor-ew-resize border shadow-lg transition-colors ${
              dragging === 'right'
                ? 'bg-emerald-400 border-white text-slate-950'
                : 'bg-slate-900/95 hover:bg-emerald-500 border-emerald-400/70 text-emerald-300 hover:text-slate-950'
            }`}
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
        </>
      )}

      {children}
    </div>
  );
}

/**
 * Outer left & right draggable handles on the main Admin container so the user
 * can pull the entire backend wider or narrower right where the red arrows point.
 */
export function AdminOuterResizeHandles() {
  const ctx = useAdminLayout();
  const [dragging, setDragging] = useState<'left' | 'right' | null>(null);

  if (!ctx || !ctx.editMode) return null;

  const { layout, updateGlobal } = ctx;

  const startDrag = (side: 'left' | 'right', e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const viewportW = Math.max(400, window.innerWidth);
    const startPct = layout.contentWidthPct;
    setDragging(side);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const signed = side === 'right' ? dx : -dx;
      const deltaPct = ((signed * 2) / viewportW) * 100;
      const nextPct = Math.round(Math.max(50, Math.min(100, startPct + deltaPct)));
      updateGlobal({ contentWidthPct: nextPct });
    };

    const onUp = () => {
      setDragging(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <>
      <button
        type="button"
        onPointerDown={(e) => startDrag('left', e)}
        title="Drag left/right to expand or shrink backend width"
        aria-label="Drag left edge to resize backend width"
        className={`hidden md:flex fixed top-1/2 -translate-y-1/2 z-30 w-6 h-28 rounded-full items-center justify-center cursor-ew-resize border-2 shadow-2xl transition-colors ${
          dragging === 'left'
            ? 'bg-amber-400 border-white text-slate-950'
            : 'bg-slate-900/95 hover:bg-amber-400 border-amber-400 text-amber-300 hover:text-slate-950'
        }`}
        style={{
          left: `max(6px, calc(${(100 - layout.contentWidthPct) / 2}% - 12px))`,
        }}
      >
        <GripVertical className="w-4 h-4" />
      </button>

      <button
        type="button"
        onPointerDown={(e) => startDrag('right', e)}
        title="Drag left/right to expand or shrink backend width"
        aria-label="Drag right edge to resize backend width"
        className={`hidden md:flex fixed top-1/2 -translate-y-1/2 z-30 w-6 h-28 rounded-full items-center justify-center cursor-ew-resize border-2 shadow-2xl transition-colors ${
          dragging === 'right'
            ? 'bg-amber-400 border-white text-slate-950'
            : 'bg-slate-900/95 hover:bg-amber-400 border-amber-400 text-amber-300 hover:text-slate-950'
        }`}
        style={{
          right: `max(6px, calc(${(100 - layout.contentWidthPct) / 2}% - 12px))`,
        }}
      >
        <GripVertical className="w-4 h-4" />
      </button>

      {dragging && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full bg-amber-400 text-slate-950 font-mono font-black text-xs shadow-2xl">
          Width: {layout.contentWidthPct}%
        </div>
      )}
    </>
  );
}

/**
 * Floating visual customizer panel for dragging/sizing & coloring the entire
 * Admin backend or any individually selected element.
 */
export function AdminCustomizerDrawer() {
  const ctx = useAdminLayout();
  const [drawerTab, setDrawerTab] = useState<'global' | 'element'>('global');

  useEffect(() => {
    if (ctx?.selectedId) setDrawerTab('element');
  }, [ctx?.selectedId]);

  if (!ctx || !ctx.editMode) return null;

  const {
    layout,
    selectedId,
    selectedLabel,
    setEditMode,
    updateGlobal,
    updateElement,
    resetElement,
    resetAll,
    saveToServer,
    saving,
  } = ctx;

  const curEl: AdminElementStyle = selectedId ? layout.elements[selectedId] || {} : {};

  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[360px] max-w-[94vw] max-h-[80vh] flex flex-col bg-[#0E1422]/98 backdrop-blur-md border-2 border-emerald-500/70 rounded-2xl shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="px-4 py-3 bg-[#131C30] border-b border-slate-700/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-extrabold text-white">
          <Sliders className="w-4 h-4 text-emerald-400" />
          <span>Backend UI Customizer</span>
        </div>
        <button
          type="button"
          onClick={() => setEditMode(false)}
          className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          aria-label="Close customizer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switch Tabs */}
      <div className="grid grid-cols-2 gap-1.5 p-2 bg-[#0B101B] border-b border-slate-800">
        <button
          type="button"
          onClick={() => setDrawerTab('global')}
          className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
            drawerTab === 'global'
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          <Maximize2 className="w-3 h-3" />
          Page Width &amp; Theme
        </button>
        <button
          type="button"
          onClick={() => setDrawerTab('element')}
          className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
            drawerTab === 'element'
              ? 'bg-sky-600 text-white'
              : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          <Palette className="w-3 h-3" />
          Selected Element
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {drawerTab === 'global' ? (
          <>
            {/* Quick Width Presets */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Quick Width Presets</div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: '75%', val: 75 },
                  { label: '88%', val: 88 },
                  { label: '96%', val: 96 },
                  { label: '100%', val: 100 },
                ].map((p) => (
                  <button
                    key={p.val}
                    type="button"
                    onClick={() => updateGlobal({ contentWidthPct: p.val })}
                    className={`py-1.5 rounded-lg font-mono font-bold text-[11px] border cursor-pointer ${
                      layout.contentWidthPct === p.val
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : 'bg-slate-950 text-slate-200 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sliders */}
            <SliderRow
              label="Backend Width"
              value={layout.contentWidthPct}
              unit="%"
              min={50}
              max={100}
              onChange={(v) => updateGlobal({ contentWidthPct: v })}
            />
            <SliderRow
              label="Side Padding"
              value={layout.sidePaddingPx}
              unit="px"
              min={8}
              max={64}
              onChange={(v) => updateGlobal({ sidePaddingPx: v })}
            />
            <SliderRow
              label="Section Gap"
              value={layout.sectionGapPx}
              unit="px"
              min={8}
              max={48}
              onChange={(v) => updateGlobal({ sectionGapPx: v })}
            />
            <SliderRow
              label="Top Menu Gap"
              value={layout.navGapPx}
              unit="px"
              min={8}
              max={32}
              onChange={(v) => updateGlobal({ navGapPx: v })}
            />
            <SliderRow
              label="Top Menu Font Size"
              value={layout.navFontSizePx}
              unit="px"
              min={11}
              max={17}
              onChange={(v) => updateGlobal({ navFontSizePx: v })}
            />
            <SliderRow
              label="Card Corner Radius"
              value={layout.cardRadiusPx}
              unit="px"
              min={0}
              max={32}
              onChange={(v) => updateGlobal({ cardRadiusPx: v })}
            />
            <SliderRow
              label="Overall Text Scale"
              value={Math.round(layout.fontScale * 100)}
              unit="%"
              min={85}
              max={125}
              onChange={(v) => updateGlobal({ fontScale: v / 100 })}
            />

            {/* Global Colors */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="text-[11px] font-semibold text-slate-300">Global Backend Colors</div>
              <div className="grid grid-cols-2 gap-2">
                <ColorField
                  label="Page BG"
                  value={layout.bgHex}
                  onChange={(v) => updateGlobal({ bgHex: v })}
                />
                <ColorField
                  label="Header BG"
                  value={layout.headerBgHex}
                  onChange={(v) => updateGlobal({ headerBgHex: v })}
                />
                <ColorField
                  label="Card BG"
                  value={layout.cardBgHex}
                  onChange={(v) => updateGlobal({ cardBgHex: v })}
                />
                <ColorField
                  label="Header Border"
                  value={layout.headerBorderHex}
                  onChange={(v) => updateGlobal({ headerBorderHex: v })}
                />
                <ColorField
                  label="Text Color"
                  value={layout.textHex}
                  onChange={(v) => updateGlobal({ textHex: v })}
                />
                <ColorField
                  label="Accent Color"
                  value={layout.accentHex}
                  onChange={(v) => updateGlobal({ accentHex: v })}
                />
              </div>
            </div>
          </>
        ) : !selectedId ? (
          <div className="py-8 text-center text-slate-400 space-y-2">
            <Palette className="w-7 h-7 mx-auto text-sky-400 opacity-75" />
            <div className="text-xs font-semibold text-slate-200">Click any section to customize</div>
            <div className="text-[11px] text-slate-400 leading-relaxed">
              Click any highlighted block on the page—or drag its left/right side handles—to change its width, padding, corners, text size, and colors.
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 bg-sky-950/50 border border-sky-700/50 rounded-lg px-3 py-2">
              <div className="min-w-0">
                <div className="text-[10px] text-sky-300 uppercase font-bold">Editing Element</div>
                <div className="text-xs font-bold text-white truncate">{selectedLabel}</div>
              </div>
              <button
                type="button"
                onClick={() => resetElement(selectedId)}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-slate-200 cursor-pointer shrink-0"
              >
                Reset
              </button>
            </div>

            <SliderRow
              label="Element Width"
              value={curEl.widthPct ?? 100}
              unit="%"
              min={35}
              max={100}
              onChange={(v) => updateElement(selectedId, { widthPct: v })}
            />
            <SliderRow
              label="Inner Padding"
              value={curEl.paddingPx ?? 0}
              unit="px"
              min={0}
              max={48}
              onChange={(v) => updateElement(selectedId, { paddingPx: v })}
            />
            <SliderRow
              label="Corner Radius"
              value={curEl.borderRadiusPx ?? layout.cardRadiusPx}
              unit="px"
              min={0}
              max={36}
              onChange={(v) => updateElement(selectedId, { borderRadiusPx: v })}
            />
            <SliderRow
              label="Text Size Scale"
              value={Math.round((curEl.fontScale ?? 1) * 100)}
              unit="%"
              min={75}
              max={140}
              onChange={(v) => updateElement(selectedId, { fontScale: v / 100 })}
            />

            <div className="grid grid-cols-1 gap-2 pt-2 border-t border-slate-800">
              <ColorField
                label="Background Color"
                value={curEl.bgHex || layout.cardBgHex}
                onChange={(v) => updateElement(selectedId, { bgHex: v })}
              />
              <ColorField
                label="Border Color"
                value={curEl.borderHex || layout.accentHex}
                onChange={(v) => updateElement(selectedId, { borderHex: v })}
              />
              <ColorField
                label="Text Color"
                value={curEl.textHex || layout.textHex}
                onChange={(v) => updateElement(selectedId, { textHex: v })}
              />
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="p-3 bg-[#0B101B] border-t border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={resetAll}
          className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset All
        </button>
        <button
          type="button"
          onClick={() => void saveToServer()}
          disabled={saving}
          className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Layout'}
        </button>
      </div>
    </div>
  );
}

function SliderRow({
  label,
  value,
  unit,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono font-bold text-emerald-300">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-emerald-500 cursor-pointer"
      />
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5">
      <span className="text-[10px] text-slate-300 truncate">{label}</span>
      <div className="flex items-center gap-1.5 shrink-0">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#0F172A'}
          onChange={(e) => onChange(e.target.value)}
          className="w-6 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
        />
        <span className="font-mono text-[10px] text-slate-400 hidden sm:inline">{value}</span>
      </div>
    </label>
  );
}
