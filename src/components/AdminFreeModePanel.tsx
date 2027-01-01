import { useEffect, useState } from 'react';
import { Coins, Gamepad2, RefreshCw, Save, ShieldCheck, ToggleLeft, ToggleRight } from 'lucide-react';
import {
  fetchAdminDemoWallets,
  fetchGameModesConfig,
  manageDemoWallet,
  saveGameModesConfig,
} from '../lib/platformApi';
import type { DemoWalletRecord, GameModeConfig } from '../types/platform';

export function AdminFreeModePanel({
  canEdit,
  adminSessionToken,
  onNotify,
}: {
  canEdit: boolean;
  adminSessionToken?: string | null;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}) {
  const [cfg, setCfg] = useState<GameModeConfig>({
    freeModeEnabled: true,
    freeModeAdsEnabled: true,
    defaultDemoCreditsMinor: 100000,
    dailyDemoRefillMinor: 25000,
    maxDemoStakeMinor: 10000,
    demoRefillEnabled: true,
    freeModeLabel: 'Free Play (Demo)',
    premiumModeLabel: 'Premium (Real Money)',
    freeModeNotice: 'Practice free with virtual demo credits. Switch to Premium for real-money tables.',
    updatedAt: '',
    updatedBy: 'SYSTEM',
  });
  const [wallets, setWallets] = useState<DemoWalletRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetAmountMajor, setResetAmountMajor] = useState('1000');
  const [editUid, setEditUid] = useState('');
  const [editMajor, setEditMajor] = useState('1000');

  const load = async () => {
    setLoading(true);
    try {
      const [modeCfg, list] = await Promise.all([
        fetchGameModesConfig(),
        fetchAdminDemoWallets(adminSessionToken).catch(() => [] as DemoWalletRecord[]),
      ]);
      setCfg(modeCfg);
      setWallets(list);
      setResetAmountMajor(String(Math.round(modeCfg.defaultDemoCreditsMinor / 100)));
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to load Free Mode settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const persistPatch = async (patch: Partial<GameModeConfig>, msg: string) => {
    if (!canEdit) {
      onNotify('err', 'Admin sign-in required to update Free Mode settings.');
      return;
    }
    setSaving(true);
    try {
      const next = await saveGameModesConfig(patch, adminSessionToken);
      setCfg(next);
      onNotify('ok', msg);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Could not save Free Mode settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetAllDemoWallets = async () => {
    const major = Number(resetAmountMajor);
    if (!Number.isFinite(major) || major < 0) {
      onNotify('err', 'Enter a valid demo reset amount.');
      return;
    }
    setSaving(true);
    try {
      const res = await manageDemoWallet(
        {
          uid: 'all',
          action: 'reset_all',
          amountMinor: Math.round(major * 100),
        },
        adminSessionToken
      );
      onNotify('ok', `Reset ${res.count ?? 0} demo wallets to $${major.toFixed(2)}.`);
      await load();
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Reset failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetSingleDemoWallet = async () => {
    if (!editUid.trim()) {
      onNotify('err', 'Enter a user ID for demo balance update.');
      return;
    }
    const major = Number(editMajor);
    if (!Number.isFinite(major) || major < 0) {
      onNotify('err', 'Enter a valid virtual balance amount.');
      return;
    }
    setSaving(true);
    try {
      await manageDemoWallet(
        {
          uid: editUid.trim(),
          action: 'set',
          amountMinor: Math.round(major * 100),
        },
        adminSessionToken
      );
      onNotify('ok', `Updated demo balance for ${editUid.trim()} to $${major.toFixed(2)}.`);
      setEditUid('');
      await load();
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Demo wallet update failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-950/80 via-slate-900 to-sky-950/70 border border-emerald-700/60 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Gamepad2 className="w-5 h-5 text-emerald-400" />
            <span>Free Version &amp; Demo Currency Backend Panel</span>
          </h2>
          <p className="text-xs text-slate-300">
            Dedicated control panel for the Free (Demo) version, virtual currency economy, daily refills, and free-mode advertisements.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Master Toggles */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          disabled={saving || !canEdit}
          onClick={() =>
            void persistPatch(
              { freeModeEnabled: !cfg.freeModeEnabled },
              `Free Version ${!cfg.freeModeEnabled ? 'enabled' : 'disabled'}.`
            )
          }
          className={`p-4 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 ${
            cfg.freeModeEnabled
              ? 'bg-emerald-950/50 border-emerald-500/70 text-emerald-100'
              : 'bg-red-950/40 border-red-700/70 text-red-100'
          }`}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold uppercase tracking-wider">Free Version</span>
            {cfg.freeModeEnabled ? (
              <ToggleRight className="w-6 h-6 text-emerald-400" />
            ) : (
              <ToggleLeft className="w-6 h-6 text-red-400" />
            )}
          </div>
          <div className="text-lg font-extrabold">{cfg.freeModeEnabled ? 'ENABLED' : 'DISABLED'}</div>
          <p className="text-[11px] opacity-80 mt-1">
            When off, players must play Premium (real-money) tables.
          </p>
        </button>

        <button
          type="button"
          disabled={saving || !canEdit}
          onClick={() =>
            void persistPatch(
              { freeModeAdsEnabled: !cfg.freeModeAdsEnabled },
              `Free Mode Advertisements ${!cfg.freeModeAdsEnabled ? 'enabled' : 'disabled'}.`
            )
          }
          className={`p-4 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 ${
            cfg.freeModeAdsEnabled
              ? 'bg-amber-950/40 border-amber-500/70 text-amber-100'
              : 'bg-slate-900 border-slate-700 text-slate-300'
          }`}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold uppercase tracking-wider">Free-Mode Ads</span>
            {cfg.freeModeAdsEnabled ? (
              <ToggleRight className="w-6 h-6 text-amber-400" />
            ) : (
              <ToggleLeft className="w-6 h-6 text-slate-500" />
            )}
          </div>
          <div className="text-lg font-extrabold">{cfg.freeModeAdsEnabled ? 'ADS ON' : 'ADS OFF'}</div>
          <p className="text-[11px] opacity-80 mt-1">
            Controls pop-up advertisements tagged for Free Mode players.
          </p>
        </button>

        <button
          type="button"
          disabled={saving || !canEdit}
          onClick={() =>
            void persistPatch(
              { demoRefillEnabled: !cfg.demoRefillEnabled },
              `Daily Demo Refill ${!cfg.demoRefillEnabled ? 'enabled' : 'disabled'}.`
            )
          }
          className={`p-4 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 ${
            cfg.demoRefillEnabled
              ? 'bg-sky-950/40 border-sky-500/70 text-sky-100'
              : 'bg-slate-900 border-slate-700 text-slate-300'
          }`}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold uppercase tracking-wider">Daily Refill</span>
            {cfg.demoRefillEnabled ? (
              <ToggleRight className="w-6 h-6 text-sky-400" />
            ) : (
              <ToggleLeft className="w-6 h-6 text-slate-500" />
            )}
          </div>
          <div className="text-lg font-extrabold">{cfg.demoRefillEnabled ? 'REFILL ON' : 'REFILL OFF'}</div>
          <p className="text-[11px] opacity-80 mt-1">
            Allow free-mode players to claim daily virtual credit top-ups.
          </p>
        </button>
      </div>

      {/* Economy & Labels Form */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Coins className="w-4 h-4 text-amber-400" />
          <span>Virtual (Demo) Currency Rules &amp; Mode Labels</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 text-xs text-slate-300">
            <span>Starting Demo Credits ($)</span>
            <input
              type="number"
              min={0}
              value={Math.round(cfg.defaultDemoCreditsMinor / 100)}
              onChange={(e) =>
                setCfg((p) => ({ ...p, defaultDemoCreditsMinor: Math.max(0, Math.round((Number(e.target.value) || 0) * 100)) }))
              }
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-mono outline-none focus:border-emerald-500"
            />
          </label>
          <label className="space-y-1 text-xs text-slate-300">
            <span>Daily Refill Amount ($)</span>
            <input
              type="number"
              min={0}
              value={Math.round(cfg.dailyDemoRefillMinor / 100)}
              onChange={(e) =>
                setCfg((p) => ({ ...p, dailyDemoRefillMinor: Math.max(0, Math.round((Number(e.target.value) || 0) * 100)) }))
              }
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-mono outline-none focus:border-emerald-500"
            />
          </label>
          <label className="space-y-1 text-xs text-slate-300">
            <span>Max Demo Stake ($)</span>
            <input
              type="number"
              min={1}
              value={Math.round(cfg.maxDemoStakeMinor / 100)}
              onChange={(e) =>
                setCfg((p) => ({ ...p, maxDemoStakeMinor: Math.max(100, Math.round((Number(e.target.value) || 1) * 100)) }))
              }
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-mono outline-none focus:border-emerald-500"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs text-slate-300">
            <span>Free Mode Label</span>
            <input
              type="text"
              value={cfg.freeModeLabel}
              onChange={(e) => setCfg((p) => ({ ...p, freeModeLabel: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
            />
          </label>
          <label className="space-y-1 text-xs text-slate-300">
            <span>Premium Mode Label</span>
            <input
              type="text"
              value={cfg.premiumModeLabel}
              onChange={(e) => setCfg((p) => ({ ...p, premiumModeLabel: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs text-slate-300">
          <span>Free Mode Banner Notice</span>
          <input
            type="text"
            value={cfg.freeModeNotice}
            onChange={(e) => setCfg((p) => ({ ...p, freeModeNotice: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
          />
        </label>

        <button
          type="button"
          disabled={saving || !canEdit}
          onClick={() =>
            void persistPatch(
              {
                defaultDemoCreditsMinor: cfg.defaultDemoCreditsMinor,
                dailyDemoRefillMinor: cfg.dailyDemoRefillMinor,
                maxDemoStakeMinor: cfg.maxDemoStakeMinor,
                freeModeLabel: cfg.freeModeLabel,
                premiumModeLabel: cfg.premiumModeLabel,
                freeModeNotice: cfg.freeModeNotice,
              },
              'Saved Free Mode virtual currency rules.'
            )
          }
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Free Mode Rules'}</span>
        </button>
      </div>

      {/* Demo Currency Management */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-400" />
            <span>Bulk Reset All Demo Wallets</span>
          </h3>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              value={resetAmountMajor}
              onChange={(e) => setResetAmountMajor(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-mono outline-none focus:border-sky-500"
            />
            <button
              type="button"
              disabled={saving || !canEdit}
              onClick={() => void handleResetAllDemoWallets()}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              Reset All ($)
            </button>
          </div>

          <h3 className="text-sm font-bold text-white pt-3">Adjust Single User Demo Balance</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              placeholder="User UID"
              value={editUid}
              onChange={(e) => setEditUid(e.target.value)}
              className="sm:col-span-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
            />
            <input
              type="number"
              min={0}
              placeholder="Amount ($)"
              value={editMajor}
              onChange={(e) => setEditMajor(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-mono outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              disabled={saving || !canEdit}
              onClick={() => void handleSetSingleDemoWallet()}
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Set Balance
            </button>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Tracked Demo Wallets ({wallets.length})</h3>
          {wallets.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">No server demo wallets recorded yet.</div>
          ) : (
            <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
              {wallets.map((w) => (
                <div
                  key={w.uid}
                  className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{w.displayName}</div>
                    <div className="text-[10px] font-mono text-slate-500 truncate">{w.uid}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-bold text-amber-300">
                      ${(w.balanceMinor / 100).toFixed(2)}
                    </div>
                    <div className="text-[10px] text-slate-500">Refills: {w.totalRefills}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
