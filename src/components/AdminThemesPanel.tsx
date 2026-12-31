import { useEffect, useState } from 'react';
import { Palette, RotateCcw, Save, Sliders, ToggleLeft, ToggleRight } from 'lucide-react';
import {
  DEFAULT_APPEARANCE_CONFIG,
  FELT_THEME_STYLES,
  fetchPlatformAppearance,
  RAIL_THEME_STYLES,
  savePlatformAppearance,
} from '../lib/platformApi';
import type { BoardFeltTheme, BoardRailTheme, PlatformAppearanceConfig } from '../types/platform';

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
          roleToggles: cfg.roleToggles,
        },
        adminSessionToken
      );
      setCfg(saved);
      onNotify('ok', 'Custom themes, margins, and role toggles saved and applied live.');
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
    key: 'outerRailPaddingPx' | 'innerBezelPaddingPx' | 'boardOuterMarginPx' | 'buttonGapPx' | 'buttonRowGapPx' | 'bottomSafeMarginPx';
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
            {sliders.map((s) => (
              <div key={s.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">{s.label}</span>
                  <span className="font-mono font-bold text-emerald-300">{cfg[s.key]}px</span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  value={cfg[s.key]}
                  onChange={(e) => setCfg((p) => ({ ...p, [s.key]: Number(e.target.value) }))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>
            ))}
          </div>
        </section>
      </div>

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
