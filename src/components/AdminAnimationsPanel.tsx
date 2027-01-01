import { useEffect, useState } from 'react';
import { Eye, EyeOff, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react';
import {
  deleteBoardAnimation,
  fetchBoardAnimations,
  saveBoardAnimation,
} from '../lib/platformApi';
import type { BoardAnimationItem, BoardAnimationType } from '../types/platform';

const ANIMATION_TYPES: Array<{ value: BoardAnimationType; label: string; desc: string }> = [
  { value: 'pulse_orb', label: 'Pulse Orb', desc: 'Soft glowing energy sphere pulsing smoothly' },
  { value: 'rotating_ring', label: 'Rotating Ring', desc: 'Dual-tone spinning neon halo ring' },
  { value: 'floating_spark', label: 'Floating Spark', desc: 'Floating luminous orb drifting vertically' },
  { value: 'glow_wave', label: 'Glow Wave', desc: 'Expanding radar wave ripple effect' },
  { value: 'neon_frame', label: 'Neon Frame', desc: 'Glowing rectangular border aura' },
  { value: 'star_twinkle', label: 'Star Twinkle', desc: 'Crisp twinkling 4-point starlight' },
  { value: 'badge_bounce', label: 'Bouncing Badge', desc: 'Floating label chip with custom text' },
  { value: 'confetti_burst', label: 'Sparkle Burst', desc: 'Radiant multi-dot celebratory burst' },
];

interface DraftState {
  id?: string;
  name: string;
  type: BoardAnimationType;
  color: string;
  secondaryColor: string;
  sizePx: number;
  xPct: number;
  yPct: number;
  speedSec: number;
  opacity: number;
  label: string;
  enabled: boolean;
}

const DEFAULT_DRAFT: DraftState = {
  name: 'Center Gold Ring',
  type: 'rotating_ring',
  color: '#facc15',
  secondaryColor: '#10b981',
  sizePx: 140,
  xPct: 50,
  yPct: 50,
  speedSec: 6,
  opacity: 0.75,
  label: 'VIP',
  enabled: true,
};

function renderPreviewShape(anim: Pick<DraftState, 'type' | 'color' | 'secondaryColor' | 'sizePx' | 'speedSec' | 'opacity' | 'label'>) {
  const s = Math.max(24, Math.min(anim.sizePx, 220));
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
            boxShadow: `0 0 32px ${anim.color}aa`,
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
            boxShadow: `0 0 22px ${anim.color}88, inset 0 0 18px ${anim.secondaryColor}66`,
          }}
        />
      );
    case 'floating_spark':
      return (
        <div
          className="rounded-full ep-anim-floating-spark flex items-center justify-center"
          style={{
            ...style,
            background: `radial-gradient(circle at 32% 32%, #ffffff 0%, ${anim.color} 35%, ${anim.secondaryColor}44 72%, transparent 100%)`,
            boxShadow: `0 0 28px ${anim.color}bb`,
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
            boxShadow: `0 0 20px ${anim.color}aa, inset 0 0 18px ${anim.secondaryColor}66`,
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
          className="ep-anim-badge-bounce px-3 py-1 rounded-full font-extrabold uppercase tracking-wider text-xs border shadow-lg whitespace-nowrap flex items-center justify-center"
          style={{
            opacity: anim.opacity,
            animationDuration: dur,
            fontSize: `${Math.max(10, Math.min(26, Math.round(anim.sizePx / 6)))}px`,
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

export function AdminAnimationsPanel({
  canEdit,
  adminSessionToken,
  onNotify,
}: {
  canEdit: boolean;
  adminSessionToken?: string | null;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}) {
  const [items, setItems] = useState<BoardAnimationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<DraftState>({ ...DEFAULT_DRAFT });

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchBoardAnimations();
      setItems(list);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to load board animations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async () => {
    if (!canEdit) {
      onNotify('err', 'Admin sign-in required to modify board animations.');
      return;
    }
    if (!draft.name.trim()) {
      onNotify('err', 'Please enter an animation name.');
      return;
    }
    setSaving(true);
    try {
      const next = await saveBoardAnimation(
        {
          ...(draft.id ? { id: draft.id } : {}),
          name: draft.name.trim(),
          type: draft.type,
          color: draft.color,
          secondaryColor: draft.secondaryColor,
          sizePx: Math.round(draft.sizePx),
          xPct: Math.round(draft.xPct),
          yPct: Math.round(draft.yPct),
          speedSec: Number(draft.speedSec),
          opacity: Number(draft.opacity),
          label: draft.label.trim(),
          enabled: draft.enabled,
        },
        adminSessionToken
      );
      setItems(next);
      onNotify('ok', draft.id ? `Updated animation "${draft.name}".` : `Added animation "${draft.name}" to the board.`);
      setDraft({ ...DEFAULT_DRAFT });
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Could not save animation.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: BoardAnimationItem) => {
    try {
      const next = await saveBoardAnimation(
        { ...item, enabled: !item.enabled },
        adminSessionToken
      );
      setItems(next);
      onNotify('ok', `${item.name} ${!item.enabled ? 'enabled' : 'disabled'}.`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Could not toggle animation.');
    }
  };

  const handleDelete = async (item: BoardAnimationItem) => {
    try {
      const next = await deleteBoardAnimation(item.id, adminSessionToken);
      setItems(next);
      if (draft.id === item.id) setDraft({ ...DEFAULT_DRAFT });
      onNotify('ok', `Deleted animation "${item.name}".`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Could not delete animation.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Custom Game Board Animations</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Add new animations, modify existing ones, and control exact color, size, position (X/Y), speed, and opacity on the live pool board.
          </p>
        </div>
        {draft.id && (
          <button
            type="button"
            onClick={() => setDraft({ ...DEFAULT_DRAFT })}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel Edit</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Editor Form */}
        <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">
            {draft.id ? 'Edit Board Animation' : 'Create New Animation'}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs text-slate-300">
              <span>Name</span>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Emerald Corner Pulse"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
              />
            </label>
            <label className="space-y-1 text-xs text-slate-300">
              <span>Animation Style</span>
              <select
                value={draft.type}
                onChange={(e) => setDraft((p) => ({ ...p, type: e.target.value as BoardAnimationType }))}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
              >
                {ANIMATION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {draft.type === 'badge_bounce' && (
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Badge Text</span>
              <input
                type="text"
                maxLength={40}
                value={draft.label}
                onChange={(e) => setDraft((p) => ({ ...p, label: e.target.value }))}
                placeholder="VIP / JACKPOT / HOT"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
              />
            </label>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs text-slate-300">
              <span>Primary Color</span>
              <div className="flex items-center gap-2 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5">
                <input
                  type="color"
                  value={draft.color}
                  onChange={(e) => setDraft((p) => ({ ...p, color: e.target.value }))}
                  className="w-7 h-6 rounded border-0 bg-transparent cursor-pointer"
                />
                <span className="font-mono text-[11px] text-slate-200">{draft.color}</span>
              </div>
            </label>
            <label className="space-y-1 text-xs text-slate-300">
              <span>Secondary Color</span>
              <div className="flex items-center gap-2 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5">
                <input
                  type="color"
                  value={draft.secondaryColor}
                  onChange={(e) => setDraft((p) => ({ ...p, secondaryColor: e.target.value }))}
                  className="w-7 h-6 rounded border-0 bg-transparent cursor-pointer"
                />
                <span className="font-mono text-[11px] text-slate-200">{draft.secondaryColor}</span>
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs text-slate-300">
              <div className="flex justify-between"><span>Size</span><span className="font-mono text-emerald-300">{draft.sizePx}px</span></div>
              <input type="range" min={20} max={320} value={draft.sizePx} onChange={(e) => setDraft((p) => ({ ...p, sizePx: Number(e.target.value) }))} className="w-full accent-emerald-400" />
            </label>
            <label className="space-y-1 text-xs text-slate-300">
              <div className="flex justify-between"><span>Speed</span><span className="font-mono text-emerald-300">{draft.speedSec.toFixed(1)}s</span></div>
              <input type="range" min={0.6} max={18} step={0.2} value={draft.speedSec} onChange={(e) => setDraft((p) => ({ ...p, speedSec: Number(e.target.value) }))} className="w-full accent-amber-400" />
            </label>
            <label className="space-y-1 text-xs text-slate-300">
              <div className="flex justify-between"><span>Position X</span><span className="font-mono text-sky-300">{draft.xPct}%</span></div>
              <input type="range" min={0} max={100} value={draft.xPct} onChange={(e) => setDraft((p) => ({ ...p, xPct: Number(e.target.value) }))} className="w-full accent-sky-400" />
            </label>
            <label className="space-y-1 text-xs text-slate-300">
              <div className="flex justify-between"><span>Position Y</span><span className="font-mono text-sky-300">{draft.yPct}%</span></div>
              <input type="range" min={0} max={100} value={draft.yPct} onChange={(e) => setDraft((p) => ({ ...p, yPct: Number(e.target.value) }))} className="w-full accent-sky-400" />
            </label>
          </div>

          <label className="block space-y-1 text-xs text-slate-300">
            <div className="flex justify-between"><span>Opacity</span><span className="font-mono text-purple-300">{Math.round(draft.opacity * 100)}%</span></div>
            <input type="range" min={0.1} max={1} step={0.05} value={draft.opacity} onChange={(e) => setDraft((p) => ({ ...p, opacity: Number(e.target.value) }))} className="w-full accent-purple-400" />
          </label>

          <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft((p) => ({ ...p, enabled: e.target.checked }))}
              className="accent-emerald-500 w-4 h-4"
            />
            <span>Active on game board immediately</span>
          </label>

          <button
            type="button"
            disabled={saving || !canEdit}
            onClick={() => void handleSave()}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Saving...' : draft.id ? 'Update Animation' : 'Add Animation to Board'}</span>
          </button>
        </div>

        {/* Live Board Position Preview */}
        <div className="xl:col-span-7 space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white">Live Board Position Preview</span>
              <span className="text-slate-400 font-mono">X: {draft.xPct}% · Y: {draft.yPct}% · {draft.sizePx}px</span>
            </div>
            <div className="relative w-full aspect-[16/9] rounded-xl overflow-hidden border-2 border-[#C5912C]/70 bg-gradient-to-br from-[#064e3b] via-[#043927] to-[#022c22]">
              <div className="absolute inset-4 rounded-full border border-emerald-400/20 pointer-events-none" />
              {/* Existing enabled animations */}
              {items.filter((it) => it.enabled && it.id !== draft.id).map((it) => (
                <div
                  key={it.id}
                  className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2 opacity-60"
                  style={{ left: `${it.xPct}%`, top: `${it.yPct}%` }}
                >
                  {renderPreviewShape({
                    type: it.type,
                    color: it.color,
                    secondaryColor: it.secondaryColor,
                    sizePx: Math.round(it.sizePx * 0.55),
                    speedSec: it.speedSec,
                    opacity: it.opacity,
                    label: it.label || '',
                  })}
                </div>
              ))}
              {/* Draft preview */}
              <div
                className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${draft.xPct}%`, top: `${draft.yPct}%` }}
              >
                {renderPreviewShape({
                  ...draft,
                  sizePx: Math.round(draft.sizePx * 0.6),
                })}
              </div>
            </div>
          </div>

          {/* Saved List */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Configured Animations ({items.length})
            </h3>
            {loading ? (
              <div className="text-xs text-slate-400 py-4 text-center">Loading animations...</div>
            ) : items.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center">No custom board animations yet. Add one on the left!</div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {items.map((it) => (
                  <div
                    key={it.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl p-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-6 h-6 rounded-full border border-white/30 shrink-0"
                        style={{ background: `linear-gradient(135deg, ${it.color}, ${it.secondaryColor})` }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{it.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {it.type} · {it.sizePx}px · ({it.xPct}%, {it.yPct}%) · {it.speedSec}s
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggle(it)}
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          it.enabled
                            ? 'bg-emerald-950 border-emerald-600/60 text-emerald-300'
                            : 'bg-slate-800 border-slate-700 text-slate-400'
                        }`}
                        title={it.enabled ? 'Disable' : 'Enable'}
                      >
                        {it.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            id: it.id,
                            name: it.name,
                            type: it.type,
                            color: it.color,
                            secondaryColor: it.secondaryColor,
                            sizePx: it.sizePx,
                            xPct: it.xPct,
                            yPct: it.yPct,
                            speedSec: it.speedSec,
                            opacity: it.opacity,
                            label: it.label || '',
                            enabled: it.enabled,
                          })
                        }
                        className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-sky-300 hover:bg-slate-700 cursor-pointer"
                        title="Edit"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(it)}
                        className="p-1.5 rounded-lg bg-red-950/60 border border-red-800/60 text-red-300 hover:bg-red-900/60 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
