import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  RefreshCw,
  Save,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { formatMinor } from '../lib/config';
import {
  adjustSystemCredit,
  fetchSystemCreditState,
  saveSystemCreditConfig,
  SYSTEM_CREDIT_UPDATED_EVENT,
} from '../lib/platformApi';
import type { CurrencyCode, SystemCreditConfig, SystemCreditState } from '../types/platform';

const DEFAULT_CONFIG: SystemCreditConfig = {
  accountName: 'Earning Pool Master System Credit Account',
  accountId: 'SYS-CREDIT-001',
  defaultCurrency: 'USD',
  systemChargeBps: 1000,
  autoCollectStakes: true,
  autoCreditCharges: true,
  minReserveMinor: 100000,
  notes: 'Collects board stakes during rounds and automatically receives deducted system charges.',
  updatedAt: '',
  updatedBy: 'SYSTEM',
};

const ENTRY_TYPE_LABELS: Record<string, { label: string; color: string }> = {
  STAKE_COLLECTED: { label: 'Stake Collected', color: 'text-sky-300 bg-sky-950/60 border-sky-700/60' },
  SYSTEM_CHARGE_CREDIT: { label: 'System Charge', color: 'text-emerald-300 bg-emerald-950/60 border-emerald-700/60' },
  PRIZE_DISBURSED: { label: 'Prize Disbursed', color: 'text-amber-300 bg-amber-950/60 border-amber-700/60' },
  ADMIN_CREDIT: { label: 'Admin Credit', color: 'text-teal-300 bg-teal-950/60 border-teal-700/60' },
  ADMIN_DEBIT: { label: 'Admin Debit', color: 'text-rose-300 bg-rose-950/60 border-rose-700/60' },
};

export function AdminSystemCreditPanel({
  canEdit,
  adminSessionToken,
  onNotify,
}: {
  canEdit: boolean;
  adminSessionToken?: string | null;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}) {
  const [state, setState] = useState<SystemCreditState>({
    config: DEFAULT_CONFIG,
    summaries: {
      USD: {
        currency: 'USD',
        totalStakesCollectedMinor: 0,
        totalChargesEarnedMinor: 0,
        totalPrizesDisbursedMinor: 0,
        adminNetAdjustmentMinor: 0,
        netBalanceMinor: 0,
      },
    },
    ledger: [],
  });
  const [draft, setDraft] = useState<SystemCreditConfig>(DEFAULT_CONFIG);
  const [chargePctInput, setChargePctInput] = useState('10.00');
  const [minReserveMajorInput, setMinReserveMajorInput] = useState('1000');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [adjDirection, setAdjDirection] = useState<'credit' | 'debit'>('credit');
  const [adjCurrency, setAdjCurrency] = useState<string>('USD');
  const [adjAmountMajor, setAdjAmountMajor] = useState('100');
  const [adjNote, setAdjNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchSystemCreditState(adminSessionToken);
      setState(next);
      setDraft(next.config);
      setChargePctInput((next.config.systemChargeBps / 100).toFixed(2));
      setMinReserveMajorInput(String(Math.round(next.config.minReserveMinor / 100)));
      setAdjCurrency(next.config.defaultCurrency || 'USD');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to load System Credit Account.');
    } finally {
      setLoading(false);
    }
  }, [adminSessionToken, onNotify]);

  useEffect(() => {
    void load();
    const handler = () => {
      void load();
    };
    window.addEventListener(SYSTEM_CREDIT_UPDATED_EVENT, handler);
    return () => window.removeEventListener(SYSTEM_CREDIT_UPDATED_EVENT, handler);
  }, [load]);

  const handleSaveConfig = async (patch?: Partial<SystemCreditConfig>, okMsg?: string) => {
    if (!canEdit) {
      onNotify('err', 'Admin sign-in required to update System Credit Account.');
      return;
    }
    const pct = Number(chargePctInput);
    const minRes = Number(minReserveMajorInput);
    if (!patch && (!Number.isFinite(pct) || pct < 0 || pct > 50)) {
      onNotify('err', 'System charge must be between 0% and 50%.');
      return;
    }
    if (!patch && (!Number.isFinite(minRes) || minRes < 0)) {
      onNotify('err', 'Minimum reserve must be 0 or higher.');
      return;
    }
    setSaving(true);
    try {
      const payload = patch || {
        accountName: draft.accountName.trim(),
        accountId: draft.accountId.trim(),
        defaultCurrency: draft.defaultCurrency,
        systemChargeBps: Math.round(pct * 100),
        autoCollectStakes: draft.autoCollectStakes,
        autoCreditCharges: draft.autoCreditCharges,
        minReserveMinor: Math.round(minRes * 100),
        notes: draft.notes.trim(),
      };
      const updated = await saveSystemCreditConfig(payload, adminSessionToken);
      setState(updated);
      setDraft(updated.config);
      setChargePctInput((updated.config.systemChargeBps / 100).toFixed(2));
      setMinReserveMajorInput(String(Math.round(updated.config.minReserveMinor / 100)));
      onNotify('ok', okMsg || 'System Credit Account configuration saved.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to save configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjust = async () => {
    if (!canEdit) {
      onNotify('err', 'Admin sign-in required to adjust System Credit balance.');
      return;
    }
    const amountMajor = Number(adjAmountMajor);
    if (!Number.isFinite(amountMajor) || amountMajor <= 0) {
      onNotify('err', 'Enter a valid positive adjustment amount.');
      return;
    }
    if (adjNote.trim().length < 2) {
      onNotify('err', 'Enter a short reason/note for the ledger entry.');
      return;
    }
    setSaving(true);
    try {
      const res = await adjustSystemCredit(
        {
          direction: adjDirection,
          currency: adjCurrency.trim().toUpperCase() || 'USD',
          amountMinor: Math.round(amountMajor * 100),
          note: adjNote.trim(),
        },
        adminSessionToken
      );
      setState(res.state);
      setAdjNote('');
      onNotify(
        'ok',
        `System Credit ${adjDirection === 'credit' ? 'credited' : 'debited'} ${adjCurrency} ${amountMajor.toFixed(2)}.`
      );
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Adjustment failed.');
    } finally {
      setSaving(false);
    }
  };

  const summaries = Object.values(state.summaries || {});

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 border border-emerald-500/30 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 flex items-center justify-center shadow-lg">
            <Landmark className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-white tracking-tight">
              System Credit Account &amp; Board Escrow
            </h2>
            <p className="text-xs text-slate-400">
              Configure the board credit account that collects stakes per slab, deducts system charges automatically, and records prize payouts.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="px-3.5 py-2 text-xs font-bold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Live Currency Balance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {summaries.map((sum) => {
          const cur = (sum.currency || 'USD') as CurrencyCode;
          const belowReserve = sum.netBalanceMinor < state.config.minReserveMinor;
          return (
            <div
              key={cur}
              className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                  {cur} System Account
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    belowReserve
                      ? 'bg-amber-950/70 text-amber-300 border-amber-700/60'
                      : 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60'
                  }`}
                >
                  {belowReserve ? 'Below Min Reserve' : 'Healthy'}
                </span>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Net System Credit Balance</div>
                <div className="text-2xl font-black text-white tabular-nums">
                  {formatMinor(sum.netBalanceMinor, cur)}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-xs">
                <div>
                  <div className="text-slate-400">Board Stakes Collected</div>
                  <div className="font-bold text-sky-300 tabular-nums">
                    {formatMinor(sum.totalStakesCollectedMinor, cur)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">System Charges Earned</div>
                  <div className="font-bold text-emerald-300 tabular-nums">
                    {formatMinor(sum.totalChargesEarnedMinor, cur)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Total Prizes Paid</div>
                  <div className="font-bold text-amber-300 tabular-nums">
                    {formatMinor(sum.totalPrizesDisbursedMinor, cur)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Admin Adjustments</div>
                  <div className="font-bold text-slate-200 tabular-nums">
                    {formatMinor(sum.adminNetAdjustmentMinor, cur)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Automation Toggles */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          disabled={!canEdit || saving}
          onClick={() =>
            void handleSaveConfig(
              { autoCollectStakes: !draft.autoCollectStakes },
              `Auto-collect board stakes ${!draft.autoCollectStakes ? 'enabled' : 'disabled'}.`
            )
          }
          className={`flex items-center justify-between p-4 rounded-2xl border text-left cursor-pointer transition-colors ${
            draft.autoCollectStakes
              ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-100'
              : 'bg-slate-900 border-slate-800 text-slate-300'
          }`}
        >
          <div>
            <div className="text-sm font-extrabold">Auto-Collect Board Stakes</div>
            <div className="text-xs text-slate-400 mt-0.5">
              Automatically collect each player&apos;s slab stake into the System Credit Account when a match begins.
            </div>
          </div>
          {draft.autoCollectStakes ? (
            <ToggleRight className="w-9 h-9 text-emerald-400 shrink-0" />
          ) : (
            <ToggleLeft className="w-9 h-9 text-slate-500 shrink-0" />
          )}
        </button>

        <button
          type="button"
          disabled={!canEdit || saving}
          onClick={() =>
            void handleSaveConfig(
              { autoCreditCharges: !draft.autoCreditCharges },
              `Auto-credit system charges ${!draft.autoCreditCharges ? 'enabled' : 'disabled'}.`
            )
          }
          className={`flex items-center justify-between p-4 rounded-2xl border text-left cursor-pointer transition-colors ${
            draft.autoCreditCharges
              ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-100'
              : 'bg-slate-900 border-slate-800 text-slate-300'
          }`}
        >
          <div>
            <div className="text-sm font-extrabold">Auto-Credit Deducted System Charges</div>
            <div className="text-xs text-slate-400 mt-0.5">
              Automatically transfer the deducted winner charge ({(draft.systemChargeBps / 100).toFixed(2)}%) to this account on settlement.
            </div>
          </div>
          {draft.autoCreditCharges ? (
            <ToggleRight className="w-9 h-9 text-emerald-400 shrink-0" />
          ) : (
            <ToggleLeft className="w-9 h-9 text-slate-500 shrink-0" />
          )}
        </button>
      </div>

      {/* Config Form + Manual Adjustment */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-white">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Account Setup &amp; Charge Rules
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="space-y-1 text-xs">
              <span className="text-slate-400 font-semibold">System Credit Account Name</span>
              <input
                type="text"
                value={draft.accountName}
                onChange={(e) => setDraft((p) => ({ ...p, accountName: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-400 font-semibold">Account ID / Reference Code</span>
              <input
                type="text"
                value={draft.accountId}
                onChange={(e) => setDraft((p) => ({ ...p, accountId: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-400 font-semibold">Default Currency</span>
              <select
                value={draft.defaultCurrency}
                onChange={(e) => setDraft((p) => ({ ...p, defaultCurrency: e.target.value as CurrencyCode }))}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
              >
                <option value="USD">USD</option>
                <option value="BDT">BDT</option>
                <option value="INR">INR</option>
                <option value="USDT">USDT</option>
                <option value="EUR">EUR</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-400 font-semibold">System Charge / Commission (%)</span>
              <input
                type="number"
                min="0"
                max="50"
                step="0.25"
                value={chargePctInput}
                onChange={(e) => setChargePctInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-400 font-semibold">Minimum Reserve Alert Threshold</span>
              <input
                type="number"
                min="0"
                step="10"
                value={minReserveMajorInput}
                onChange={(e) => setMinReserveMajorInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-400 font-semibold">Last Updated By</span>
              <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-slate-800 text-slate-300 truncate">
                {state.config.updatedBy || 'SYSTEM'}{' '}
                {state.config.updatedAt ? `· ${new Date(state.config.updatedAt).toLocaleString()}` : ''}
              </div>
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="text-slate-400 font-semibold">Internal Policy / Account Notes</span>
            <textarea
              rows={2}
              value={draft.notes}
              onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white resize-none"
            />
          </label>

          <button
            type="button"
            disabled={!canEdit || saving}
            onClick={() => void handleSaveConfig()}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            Save System Credit Configuration
          </button>
        </div>

        {/* Manual Credit / Debit */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3.5">
          <div className="text-sm font-extrabold text-white">Manual Ledger Adjustment</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAdjDirection('credit')}
              className={`py-2 rounded-lg text-xs font-extrabold border inline-flex items-center justify-center gap-1 cursor-pointer ${
                adjDirection === 'credit'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                  : 'bg-slate-950 text-slate-300 border-slate-700'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              Credit (+)
            </button>
            <button
              type="button"
              onClick={() => setAdjDirection('debit')}
              className={`py-2 rounded-lg text-xs font-extrabold border inline-flex items-center justify-center gap-1 cursor-pointer ${
                adjDirection === 'debit'
                  ? 'bg-rose-500 text-white border-rose-300'
                  : 'bg-slate-950 text-slate-300 border-slate-700'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              Debit (-)
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs">
              <span className="text-slate-400">Currency</span>
              <input
                type="text"
                value={adjCurrency}
                onChange={(e) => setAdjCurrency(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-400">Amount</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={adjAmountMajor}
                onChange={(e) => setAdjAmountMajor(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">Audit Note / Reason</span>
            <input
              type="text"
              placeholder="e.g. Opening liquidity reserve"
              value={adjNote}
              onChange={(e) => setAdjNote(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
            />
          </label>
          <button
            type="button"
            disabled={!canEdit || saving}
            onClick={() => void handleAdjust()}
            className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs cursor-pointer disabled:opacity-50"
          >
            Post {adjDirection === 'credit' ? 'Credit' : 'Debit'} Entry
          </button>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-white">
            System Credit Ledger ({state.ledger.length})
          </h3>
          <span className="text-[11px] text-slate-400">Latest 500 idempotent entries</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Room / Cycle</th>
                <th className="py-2 pr-3 text-right">Amount</th>
                <th className="py-2 pr-3 text-right">Balance After</th>
                <th className="py-2">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {state.ledger.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No System Credit ledger entries yet. Entries appear automatically when rounds collect stakes, credit charges, or pay winners.
                  </td>
                </tr>
              ) : (
                state.ledger.slice(0, 80).map((e) => {
                  const meta = ENTRY_TYPE_LABELS[e.type] || {
                    label: e.type,
                    color: 'text-slate-300 bg-slate-800 border-slate-700',
                  };
                  const cur = (e.currency || 'USD') as CurrencyCode;
                  return (
                    <tr key={e.entryId} className="hover:bg-slate-800/30">
                      <td className="py-2 pr-3 text-slate-400 whitespace-nowrap">
                        {new Date(e.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.color}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-slate-300 font-mono whitespace-nowrap">
                        {e.roomId ? `${e.roomId.slice(0, 14)} · #${e.cycle ?? 0}` : '—'}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right font-bold tabular-nums whitespace-nowrap ${
                          e.amountMinor >= 0 ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {e.amountMinor >= 0 ? '+' : ''}
                        {formatMinor(e.amountMinor, cur)}
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-200 tabular-nums whitespace-nowrap">
                        {formatMinor(e.balanceAfterMinor, cur)}
                      </td>
                      <td className="py-2 text-slate-400 max-w-[260px] truncate">{e.note}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
