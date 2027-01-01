import { useEffect, useState } from 'react';
import { ImagePlus, Palette, Plus, RotateCcw, Save, Shuffle, Sliders, Sparkles, ToggleLeft, ToggleRight, Trash2 } from 'lucide-react';
import poolGirlHostImg from '../assets/images/pool_girl_host_1798753463805.jpg';
import { resolveApiUrl } from '../lib/appRuntime';
import {
  DEFAULT_APPEARANCE_CONFIG,
  DEFAULT_BOARD_CHARACTER_CONFIG,
  deleteBoardCharacterImage,
  FELT_THEME_STYLES,
  fetchPlatformAppearance,
  RAIL_THEME_STYLES,
  savePlatformAppearance,
  uploadBoardCharacterImage,
} from '../lib/platformApi';
import type {
  BoardCharacterAnimationStyle,
  BoardCharacterConfig,
  BoardFeltTheme,
  BoardRailTheme,
  PlatformAppearanceConfig,
} from '../types/platform';

interface AdminThemesPanelProps {
  canEdit: boolean;
  adminSessionToken?: string | null;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

export function AdminThemesPanel({
  canEdit,
  adminSessionToken = null,
  onNotify,
}: AdminThemesPanelProps) {
  const [cfg, setCfg] = useState<PlatformAppearanceConfig>(DEFAULT_APPEARANCE_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingChar, setUploadingChar] = useState(false);
  const [charUrlDraft, setCharUrlDraft] = useState('');
  const [previewImgIdx, setPreviewImgIdx] = useState(0);

  const charCfg: BoardCharacterConfig = {
    ...DEFAULT_BOARD_CHARACTER_CONFIG,
    ...(cfg.boardCharacter || {}),
    images: Array.isArray(cfg.boardCharacter?.images) ? cfg.boardCharacter.images : [],
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchPlatformAppearance()
      .then((data) => {
        if (active) setCfg(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!charCfg.randomizeImage || charCfg.images.length <= 1) {
      setPreviewImgIdx(0);
      return;
    }
    const intervalMs = Math.max(2, Math.min(60, charCfg.changeIntervalSec || 6)) * 1000;
    const id = setInterval(() => {
      setPreviewImgIdx((prev) => {
        if (charCfg.images.length <= 1) return 0;
        let next = Math.floor(Math.random() * charCfg.images.length);
        if (next === prev) next = (prev + 1) % charCfg.images.length;
        return next;
      });
    }, intervalMs);
    return () => clearInterval(id);
  }, [charCfg.randomizeImage, charCfg.changeIntervalSec, charCfg.images.length]);

  const updateCharCfg = (patch: Partial<BoardCharacterConfig>) => {
    setCfg((prev) => ({
      ...prev,
      boardCharacter: {
        ...DEFAULT_BOARD_CHARACTER_CONFIG,
        ...(prev.boardCharacter || {}),
        images: Array.isArray(prev.boardCharacter?.images) ? prev.boardCharacter.images : [],
        ...patch,
      },
    }));
  };

  const handleUploadCharacterImages = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!canEdit) {
      onNotify('err', 'Admin access is required to upload character images.');
      return;
    }
    setUploadingChar(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of Array.from(fileList)) {
        if (charCfg.images.length + uploadedUrls.length >= 20) break;
        const res = await uploadBoardCharacterImage(file, adminSessionToken);
        uploadedUrls.push(res.url);
      }
      if (uploadedUrls.length > 0) {
        updateCharCfg({ images: [...charCfg.images, ...uploadedUrls].slice(0, 20) });
        onNotify('ok', `Uploaded ${uploadedUrls.length} character image(s). Click "Save & Apply Live" to publish.`);
      }
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to upload image.');
    } finally {
      setUploadingChar(false);
    }
  };

  const handleAddCharacterUrl = () => {
    const trimmed = charUrlDraft.trim();
    if (!/^https:\/\/[^\s]+$/i.test(trimmed)) {
      onNotify('err', 'Enter a valid https:// image URL.');
      return;
    }
    if (charCfg.images.length >= 20) {
      onNotify('err', 'Maximum 20 character images allowed.');
      return;
    }
    if (charCfg.images.includes(trimmed)) {
      setCharUrlDraft('');
      return;
    }
    updateCharCfg({ images: [...charCfg.images, trimmed] });
    setCharUrlDraft('');
  };

  const handleRemoveCharacterImage = async (url: string) => {
    const nextImages = charCfg.images.filter((u) => u !== url);
    updateCharCfg({ images: nextImages });
    setPreviewImgIdx(0);
    if (url.startsWith('/api/platform/character/files/')) {
      try {
        await deleteBoardCharacterImage(url, adminSessionToken);
      } catch {
        // Ignore if file was already removed
      }
    }
  };

  const handleSave = async () => {
    if (!canEdit) {
      onNotify('err', 'Admin access is required to save theme and margin changes.');
      return;
    }
    setSaving(true);
    try {
      const saved = await savePlatformAppearance(
        {
          feltTheme: cfg.feltTheme,
          railTheme: cfg.railTheme,
          accentHex: cfg.accentHex,
          boardBackgroundHex: cfg.boardBackgroundHex,
          outerRailPaddingPx: cfg.outerRailPaddingPx,
          innerBezelPaddingPx: cfg.innerBezelPaddingPx,
          boardOuterMarginPx: cfg.boardOuterMarginPx,
          buttonGapPx: cfg.buttonGapPx,
          buttonRowGapPx: cfg.buttonRowGapPx,
          bottomSafeMarginPx: cfg.bottomSafeMarginPx,
          profileTopMarginPx: cfg.profileTopMarginPx ?? 12,
          roleToggles: cfg.roleToggles,
          boardCharacter: charCfg,
        },
        adminSessionToken
      );
      setCfg(saved);
      onNotify('ok', 'Themes, margins, board character, and role toggles saved and applied live.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to save theme settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setCfg({ ...DEFAULT_APPEARANCE_CONFIG, updatedAt: new Date().toISOString() });
  };

  const toggleItems: Array<{ key: keyof PlatformAppearanceConfig['roleToggles']; label: string; desc: string }> = [
    { key: 'adminCustomThemesEnabled', label: 'Admin Custom Themes', desc: 'Enable live theme & margin customization controls for Admins.' },
    { key: 'moderatorPortalEnabled', label: 'Moderator Portal', desc: 'Enable Moderator hierarchy tools and dashboard access.' },
    { key: 'moderatorCanSetEditorBonus', label: 'Moderator Sets Editor Bonus', desc: 'Allow Moderators to configure bonus rates for Editors.' },
    { key: 'editorPortalEnabled', label: 'Editor Portal', desc: 'Enable Editor referral & management portal access.' },
    { key: 'editorCanSetUserBonus', label: 'Editor Sets User Bonus', desc: 'Allow Editors to configure bonus rates for Users.' },
    { key: 'userCanReferUsers', label: 'User-to-User Referrals', desc: 'Allow Users to invite other Users while preserving the full audit chain.' },
  ];

  const sliders: Array<{
    key: 'outerRailPaddingPx' | 'innerBezelPaddingPx' | 'boardOuterMarginPx' | 'buttonGapPx' | 'buttonRowGapPx' | 'bottomSafeMarginPx' | 'profileTopMarginPx';
    label: string;
    min: number;
    max: number;
  }> = [
    { key: 'outerRailPaddingPx', label: 'Main Board Outer Rail Thickness (px)', min: 8, max: 36 },
    { key: 'innerBezelPaddingPx', label: 'Inner Gold Bezel Thickness (px)', min: 2, max: 16 },
    { key: 'boardOuterMarginPx', label: 'Board Side Margin (px)', min: 0, max: 40 },
    { key: 'buttonGapPx', label: 'Button Horizontal Gap (px)', min: 6, max: 32 },
    { key: 'buttonRowGapPx', label: 'Button Row Vertical Gap (px)', min: 6, max: 32 },
    { key: 'bottomSafeMarginPx', label: 'Bottom Screen Margin (px)', min: 6, max: 48 },
    { key: 'profileTopMarginPx', label: 'Profile Top Margin Gap (px)', min: 0, max: 160 },
  ];

  if (loading) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
        Loading appearance settings...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Palette className="w-4 h-4 text-amber-400" />
            Custom Themes, Margins & Role Toggles
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Adjust board border thickness, screen margins, button spacing, theme colors, and toggles for Admins, Editors, and Moderators.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Defaults
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !canEdit}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save & Apply Live'}
          </button>
        </div>
      </div>

      {/* Live Miniature Board Preview */}
      <div
        className="rounded-xl border border-slate-800 p-6 flex flex-col items-center justify-center"
        style={{ backgroundColor: cfg.boardBackgroundHex }}
      >
        <div
          className="ep-rail-sheen w-full max-w-md h-36 rounded-[999px] shadow-2xl"
          style={{
            padding: `${Math.min(cfg.outerRailPaddingPx, 24)}px`,
            background: RAIL_THEME_STYLES[cfg.railTheme].railGradient,
          }}
        >
          <div
            className="w-full h-full rounded-[999px]"
            style={{
              padding: `${Math.min(cfg.innerBezelPaddingPx, 10)}px`,
              background: RAIL_THEME_STYLES[cfg.railTheme].bezelGradient,
            }}
          >
            <div
              className="ep-felt-weave relative w-full h-full rounded-[999px] flex items-center justify-center overflow-hidden"
              style={{ background: FELT_THEME_STYLES[cfg.feltTheme].feltGradient }}
            >
              <div className="absolute inset-2 rounded-[999px] border border-dashed border-[#F5D377]/35 pointer-events-none" />
              <span className="font-serif font-extrabold uppercase tracking-[0.2em] text-[#FDE68A]/35 text-lg notranslate" translate="no">
                Earning Pool
              </span>
            </div>
          </div>
        </div>
        <div className="mt-3 text-[11px] text-slate-400">
          Live Preview · Rail {cfg.outerRailPaddingPx}px · Bezel {cfg.innerBezelPaddingPx}px · Button Gap {cfg.buttonGapPx}px
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Theme Presets & Colors */}
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-5">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Palette className="w-4 h-4 text-emerald-400" />
            Table Felt & Rail Themes
          </h3>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-300">Board Felt Color</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(Object.keys(FELT_THEME_STYLES) as BoardFeltTheme[]).map((key) => {
                const active = cfg.feltTheme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCfg((prev) => ({ ...prev, feltTheme: key }))}
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all ${
                      active ? 'border-emerald-400 bg-emerald-950/40' : 'border-slate-700 bg-slate-950 hover:border-slate-500'
                    }`}
                  >
                    <div
                      className="h-6 rounded-md border border-white/15 mb-1.5"
                      style={{ background: FELT_THEME_STYLES[key].feltGradient }}
                    />
                    <div className="text-[11px] font-semibold text-slate-200 truncate">
                      {FELT_THEME_STYLES[key].label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-300">Border Rail Material</div>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(RAIL_THEME_STYLES) as BoardRailTheme[]).map((key) => {
                const active = cfg.railTheme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCfg((prev) => ({ ...prev, railTheme: key }))}
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all ${
                      active ? 'border-amber-400 bg-amber-950/30' : 'border-slate-700 bg-slate-950 hover:border-slate-500'
                    }`}
                  >
                    <div
                      className="h-5 rounded-md border border-white/15 mb-1.5"
                      style={{ background: RAIL_THEME_STYLES[key].railGradient }}
                    />
                    <div className="text-[11px] font-semibold text-slate-200 truncate">
                      {RAIL_THEME_STYLES[key].label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <label className="space-y-1">
              <span className="text-xs text-slate-300">Board Background Hex</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={cfg.boardBackgroundHex}
                  onChange={(e) => setCfg((p) => ({ ...p, boardBackgroundHex: e.target.value }))}
                  className="w-9 h-9 rounded border border-slate-700 bg-transparent cursor-pointer"
                />
                <input
                  type="text"
                  value={cfg.boardBackgroundHex}
                  onChange={(e) => setCfg((p) => ({ ...p, boardBackgroundHex: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                />
              </div>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-slate-300">Accent Hex</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={cfg.accentHex}
                  onChange={(e) => setCfg((p) => ({ ...p, accentHex: e.target.value }))}
                  className="w-9 h-9 rounded border border-slate-700 bg-transparent cursor-pointer"
                />
                <input
                  type="text"
                  value={cfg.accentHex}
                  onChange={(e) => setCfg((p) => ({ ...p, accentHex: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                />
              </div>
            </label>
          </div>
        </section>

        {/* Margins & Border Thickness Sliders */}
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-sky-400" />
            Margin & Border Thickness Controls
          </h3>
          <div className="space-y-4">
            {sliders.map((s) => {
              const sliderVal =
                s.key === 'profileTopMarginPx'
                  ? (cfg.profileTopMarginPx ?? 12)
                  : cfg[s.key];
              return (
              <div key={s.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">{s.label}</span>
                  <span className="font-mono font-bold text-emerald-300">{sliderVal}px</span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  value={sliderVal}
                  onChange={(e) => setCfg((p) => ({ ...p, [s.key]: Number(e.target.value) }))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Board Animated Character & Random Image Switcher */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              Board Animated Character & Random Images
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Upload any images (PNG, JPG, WebP, GIF) or add HTTPS links to animate on the pool board, with an option to change randomly.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updateCharCfg({ enabled: !charCfg.enabled })}
              className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                charCfg.enabled
                  ? 'bg-emerald-950/50 border-emerald-500/70 text-emerald-300'
                  : 'bg-slate-950 border-slate-700 text-slate-400'
              }`}
            >
              {charCfg.enabled ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
              {charCfg.enabled ? 'Character On' : 'Character Off'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Live Character Preview */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 flex flex-col items-center justify-center gap-3">
            {charCfg.enabled ? (
              <div className="flex flex-col items-center">
                <div
                  className={`w-24 h-28 rounded-t-full overflow-hidden border-t-2 border-x-2 border-amber-400/80 shadow-xl bg-slate-900 ${
                    charCfg.animationStyle === 'float'
                      ? 'ep-char-float'
                      : charCfg.animationStyle === 'bounce'
                      ? 'ep-char-bounce'
                      : charCfg.animationStyle === 'sway'
                      ? 'ep-char-sway'
                      : charCfg.animationStyle === 'pulse'
                      ? 'ep-char-pulse'
                      : charCfg.animationStyle === 'spin'
                      ? 'ep-char-spin'
                      : ''
                  }`}
                >
                  <img
                    src={
                      charCfg.images.length > 0
                        ? resolveApiUrl(charCfg.images[previewImgIdx % charCfg.images.length])
                        : poolGirlHostImg
                    }
                    alt={charCfg.label || 'Board Character'}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                {charCfg.showCaption && (
                  <span className="-mt-3 px-3 py-0.5 rounded-full bg-slate-900 border border-amber-500/70 text-[10px] font-bold text-amber-200">
                    {charCfg.label || 'Pool Host'}
                  </span>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-500 py-8">Character is hidden on the board.</div>
            )}
            <div className="text-[11px] text-slate-400 text-center">
              {charCfg.images.length > 0
                ? `${charCfg.images.length} custom image(s) · ${charCfg.randomizeImage ? `Random every ${charCfg.changeIntervalSec}s` : 'Fixed first image'}`
                : 'Using default host image'}
            </div>
          </div>

          {/* Animation & Randomization Settings */}
          <div className="lg:col-span-2 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-300">Character Label</span>
                <input
                  type="text"
                  maxLength={40}
                  value={charCfg.label}
                  onChange={(e) => updateCharCfg({ label: e.target.value })}
                  placeholder="Pool Host"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </label>

              <div className="space-y-1">
                <span className="text-xs font-semibold text-slate-300">Animation Style</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['float', 'bounce', 'sway', 'pulse', 'spin', 'none'] as BoardCharacterAnimationStyle[]).map((style) => {
                    const active = charCfg.animationStyle === style;
                    return (
                      <button
                        key={style}
                        type="button"
                        onClick={() => updateCharCfg({ animationStyle: style })}
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold capitalize cursor-pointer ${
                          active
                            ? 'bg-cyan-950/60 border-cyan-400 text-cyan-200'
                            : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {style}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => updateCharCfg({ randomizeImage: !charCfg.randomizeImage })}
                className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                  charCfg.randomizeImage
                    ? 'bg-cyan-950/35 border-cyan-500/70'
                    : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Shuffle className="w-4 h-4 text-cyan-400 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">Random Image Rotation</div>
                    <div className="text-[10px] text-slate-400">Randomly swap between uploaded images</div>
                  </div>
                </div>
                {charCfg.randomizeImage ? (
                  <ToggleRight className="w-5 h-5 text-cyan-400 shrink-0" />
                ) : (
                  <ToggleLeft className="w-5 h-5 text-slate-500 shrink-0" />
                )}
              </button>

              <button
                type="button"
                onClick={() => updateCharCfg({ showCaption: !charCfg.showCaption })}
                className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                  charCfg.showCaption
                    ? 'bg-emerald-950/30 border-emerald-700/70'
                    : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div>
                  <div className="text-xs font-bold text-white">Show Status Ribbon</div>
                  <div className="text-[10px] text-slate-400">Display caption pill under character</div>
                </div>
                {charCfg.showCaption ? (
                  <ToggleRight className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : (
                  <ToggleLeft className="w-5 h-5 text-slate-500 shrink-0" />
                )}
              </button>
            </div>

            {charCfg.randomizeImage && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Random Change Interval</span>
                  <span className="font-mono font-bold text-cyan-300">{charCfg.changeIntervalSec}s</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={30}
                  value={charCfg.changeIntervalSec}
                  onChange={(e) => updateCharCfg({ changeIntervalSec: Number(e.target.value) })}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>
            )}

            {/* Upload or Add URL */}
            <div className="flex flex-wrap items-center gap-2">
              <label
                className={`px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer ${
                  uploadingChar || !canEdit ? 'opacity-50 pointer-events-none' : ''
                }`}
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {uploadingChar ? 'Uploading...' : 'Upload Image(s)'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  disabled={uploadingChar || !canEdit}
                  onChange={(e) => {
                    void handleUploadCharacterImages(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              <div className="flex-1 min-w-[200px] flex items-center gap-1.5">
                <input
                  type="url"
                  value={charUrlDraft}
                  onChange={(e) => setCharUrlDraft(e.target.value)}
                  placeholder="https://example.com/character.png"
                  className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleAddCharacterUrl}
                  disabled={!canEdit}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </div>

            {/* Uploaded Image Pool */}
            {charCfg.images.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2.5 pt-1">
                {charCfg.images.map((url, idx) => (
                  <div
                    key={`${url}_${idx}`}
                    className="relative group rounded-lg overflow-hidden border border-slate-700 bg-slate-950 aspect-square"
                  >
                    <img
                      src={resolveApiUrl(url)}
                      alt={`Character ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRemoveCharacterImage(url)}
                      title="Remove image"
                      className="absolute top-1 right-1 p-1 rounded-md bg-rose-950/90 border border-rose-500/70 text-rose-200 hover:bg-rose-800 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Role Toggles for Admin, Moderator, Editor & User */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-white">Role Feature Toggles (Admin / Moderator / Editor / User)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {toggleItems.map((item) => {
            const on = cfg.roleToggles[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() =>
                  setCfg((p) => ({
                    ...p,
                    roleToggles: { ...p.roleToggles, [item.key]: !p.roleToggles[item.key] },
                  }))
                }
                className={`p-3.5 rounded-xl border text-left flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                  on ? 'bg-emerald-950/30 border-emerald-700/70' : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-white">{item.label}</div>
                  <div className="text-[11px] text-slate-400 leading-snug">{item.desc}</div>
                </div>
                {on ? (
                  <ToggleRight className="w-6 h-6 text-emerald-400 shrink-0" />
                ) : (
                  <ToggleLeft className="w-6 h-6 text-slate-500 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
