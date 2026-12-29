import { useState } from 'react';
import { Settings2, ShieldAlert } from 'lucide-react';
import { formatMinor } from '../lib/config';
import {
  adminApproveMakerChecker,
  adminCreateMakerCheckerRequest,
  adminProcessWithdrawal,
  adminResolveDispute,
} from '../lib/ledgerEngine';
import type {
  CurrencyCode,
  CurrencyConfig,
  MakerCheckerRequest,
  P2PDispute,
  SystemFlags,
  WithdrawalRecord,
} from '../types/platform';

interface WithdrawalMaintenancePanelProps {
  canWrite: boolean;
  flags: SystemFlags;
  currencies: CurrencyConfig[];
  withdrawals: WithdrawalRecord[];
  disputes: P2PDispute[];
  mcRequests: MakerCheckerRequest[];
  onToggleGlobalWithdrawals: () => Promise<void>;
  onToggleCurrencyWithdrawals: (cur: CurrencyConfig) => Promise<void>;
  onOpenConfig: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

export function WithdrawalMaintenancePanel({
  canWrite,
  flags,
  currencies,
  withdrawals,
  disputes,
  mcRequests,
  onToggleGlobalWithdrawals,
  onToggleCurrencyWithdrawals,
  onOpenConfig,
  onRefresh,
  onNotify,
}: WithdrawalMaintenancePanelProps) {
  const [mcUid, setMcUid] = useState('');
  const [mcCurrency, setMcCurrency] = useState<CurrencyCode>('USD');
  const [mcBucket, setMcBucket] = useState<'AVAILABLE_CASH' | 'LOCKED_REF_BONUS'>('AVAILABLE_CASH');
  const [mcDelta, setMcDelta] = useState('1000');
  const [mcReason, setMcReason] = useState('Goodwill reconciliation credit');
  const [busyId, setBusyId] = useState<string | null>(null);

  const pendingCount = withdrawals.filter(
    (w) => w.status === 'PENDING_APPROVAL' || w.status === 'ON_HOLD' || w.status === 'APPROVED'
  ).length;
  const openDisputes = disputes.filter((d) => d.status === 'OPEN').length;

  const handleWithdrawalAction = async (
    w: WithdrawalRecord,
    action: 'APPROVE' | 'HOLD' | 'SETTLE' | 'REJECT_REFUND'
  ) => {
    setBusyId(`${w.withdrawalId}_${action}`);
    try {
      await adminProcessWithdrawal(w, action);
      await onRefresh();
      onNotify('ok', `Withdrawal ${w.withdrawalId} -> ${action}`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Withdrawal update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveDispute = async (
    d: P2PDispute,
    resolution: 'REFUNDED_TO_USER' | 'SETTLED_TO_MERCHANT',
    note: string
  ) => {
    setBusyId(`${d.disputeId}_${resolution}`);
    try {
      await adminResolveDispute(d, resolution, note);
      await onRefresh();
      onNotify('ok', `Dispute ${d.disputeId} resolved (${resolution}).`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Dispute resolution failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitMakerChecker = async () => {
    if (!mcUid.trim()) {
      onNotify('err', 'Enter target User UID.');
      return;
    }
    const delta = Math.round(Number(mcDelta));
    if (!delta) {
      onNotify('err', 'Delta must be a non-zero integer in minor units.');
      return;
    }
    setBusyId('mc_submit');
    try {
      await adminCreateMakerCheckerRequest({
        uid: mcUid.trim(),
        currency: mcCurrency,
        bucket: mcBucket,
        deltaMinor: delta,
        reason: mcReason,
      });
      await onRefresh();
      onNotify('ok', 'Maker adjustment queued for Checker approval.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to create Maker request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveMc = async (m: MakerCheckerRequest, approve: boolean) => {
    setBusyId(`mc_${m.reqId}`);
    try {
      await adminApproveMakerChecker(m, approve);
      await onRefresh();
      onNotify('ok', `Maker-Checker ${m.reqId} ${approve ? 'approved' : 'rejected'}.`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Checker action failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Withdrawal Switches Bar */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              <span>Withdrawal Maintenance &amp; Payout Switches</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Control global and per-currency withdrawal availability, review payout requests, resolve P2P disputes, and manage Maker-Checker ledger adjustments.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canWrite}
              onClick={() => void onToggleGlobalWithdrawals()}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold border cursor-pointer disabled:opacity-50 ${
                flags.withdrawalsEnabled
                  ? 'bg-emerald-950 text-emerald-300 border-emerald-700 hover:bg-emerald-900'
                  : 'bg-red-950 text-red-300 border-red-700 hover:bg-red-900'
              }`}
            >
              Global Withdrawals: {flags.withdrawalsEnabled ? 'ACTIVE' : 'PAUSED'}
            </button>
            <button
              type="button"
              onClick={onOpenConfig}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-xs font-semibold text-slate-100 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Configuration
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {currencies.map((cur) => (
            <button
              key={cur.code}
              type="button"
              disabled={!canWrite}
              onClick={() => void onToggleCurrencyWithdrawals(cur)}
              className={`px-2.5 py-2 rounded-lg border text-xs font-mono font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                cur.withdrawalsEnabled
                  ? 'bg-slate-950 border-emerald-700/70 text-emerald-300 hover:bg-emerald-950/60'
                  : 'bg-slate-950 border-red-700/70 text-red-300 hover:bg-red-950/60'
              }`}
            >
              {cur.code}: {cur.withdrawalsEnabled ? 'ON' : 'OFF'}
            </button>
          ))}
        </div>
      </section>

      {/* Withdrawal Approval Queue */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Withdrawal Approval Queue</h3>
          <span className="text-xs font-mono text-amber-300">
            {pendingCount} active / {withdrawals.length} total
          </span>
        </div>
        {withdrawals.length === 0 ? (
          <div className="p-6 text-xs text-slate-400">No withdrawal requests yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">User / Dest</th>
                  <th className="px-3 py-3 text-right">Gross</th>
                  <th className="px-3 py-3 text-right">Net Payout</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {withdrawals.map((w) => (
                  <tr key={w.withdrawalId}>
                    <td className="px-4 py-3">
                      <div className="font-mono text-white">
                        {w.payoutProvider || w.payoutMethod}
                        {w.cryptoNetwork ? ` · ${w.cryptoNetwork}` : ''}
                      </div>
                      <div className="text-slate-400 text-[11px] truncate max-w-[260px]">{w.destination}</div>
                      <div className="font-mono text-[10px] text-slate-500">UID: {w.uid}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-white whitespace-nowrap">
                      {formatMinor(w.grossAmountMinor, w.currency)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                      <div>{formatMinor(w.netPayoutMinor, w.currency)}</div>
                      {w.paymentCurrency && w.localAmount ? (
                        <div className="text-[10px] text-amber-300">
                          {w.localAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })} {w.paymentCurrency}
                        </div>
                      ) : null}
                      {typeof w.usdtEquivalentMinor === 'number' && w.usdtEquivalentMinor > 0 && w.currency !== 'USDT' && (
                        <div className="text-[10px] text-sky-300">
                          ≈ {formatMinor(w.usdtEquivalentMinor, 'USDT')}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-amber-300">{w.status}</td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {(w.status === 'PENDING_APPROVAL' || w.status === 'ON_HOLD' || w.status === 'APPROVED') && (
                        <>
                          {w.status !== 'APPROVED' && (
                            <button
                              type="button"
                              disabled={!canWrite || busyId !== null}
                              onClick={() => void handleWithdrawalAction(w, 'APPROVE')}
                              className="px-2 py-1 rounded bg-sky-700 text-white hover:bg-sky-600 cursor-pointer disabled:opacity-50"
                            >
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!canWrite || busyId !== null}
                            onClick={() => void handleWithdrawalAction(w, 'SETTLE')}
                            className="px-2 py-1 rounded bg-emerald-700 text-white hover:bg-emerald-600 cursor-pointer disabled:opacity-50"
                          >
                            Settle
                          </button>
                          <button
                            type="button"
                            disabled={!canWrite || busyId !== null}
                            onClick={() => void handleWithdrawalAction(w, 'HOLD')}
                            className="px-2 py-1 rounded bg-amber-700 text-white hover:bg-amber-600 cursor-pointer disabled:opacity-50"
                          >
                            Hold
                          </button>
                          <button
                            type="button"
                            disabled={!canWrite || busyId !== null}
                            onClick={() => void handleWithdrawalAction(w, 'REJECT_REFUND')}
                            className="px-2 py-1 rounded bg-red-800 text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                          >
                            Refund
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* P2P Escrow Disputes */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">P2P Escrow Disputes</h3>
          <span className="text-xs font-mono text-amber-300">{openDisputes} open</span>
        </div>
        {disputes.length === 0 ? (
          <div className="text-xs text-slate-400">No open disputes.</div>
        ) : (
          <div className="space-y-2 text-xs">
            {disputes.map((d) => (
              <div
                key={d.disputeId}
                className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/60 border border-slate-800 rounded-lg p-3"
              >
                <div>
                  <span className="font-mono text-amber-300">{d.disputeId}</span> · {d.reason} ·{' '}
                  <span className="font-mono text-white">{formatMinor(d.amountMinor, d.currency)}</span>
                </div>
                {d.status === 'OPEN' ? (
                  <div className="space-x-2">
                    <button
                      type="button"
                      disabled={!canWrite || busyId !== null}
                      onClick={() => void handleResolveDispute(d, 'REFUNDED_TO_USER', 'No payment proof')}
                      className="px-2.5 py-1 rounded bg-emerald-700 text-white hover:bg-emerald-600 cursor-pointer disabled:opacity-50"
                    >
                      Refund User
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite || busyId !== null}
                      onClick={() => void handleResolveDispute(d, 'SETTLED_TO_MERCHANT', 'Proof verified')}
                      className="px-2.5 py-1 rounded bg-slate-700 text-white hover:bg-slate-600 cursor-pointer disabled:opacity-50"
                    >
                      Settle Merchant
                    </button>
                  </div>
                ) : (
                  <span className="font-mono text-emerald-400">{d.status}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Maker-Checker Ledger Adjustments */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-white">Maker-Checker Ledger Adjustments</h3>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-2 text-xs">
          <input
            type="text"
            placeholder="Target User UID"
            value={mcUid}
            onChange={(e) => setMcUid(e.target.value)}
            className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
          />
          <select
            value={mcCurrency}
            onChange={(e) => setMcCurrency(e.target.value as CurrencyCode)}
            className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
          >
            {currencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>
          <select
            value={mcBucket}
            onChange={(e) => setMcBucket(e.target.value as 'AVAILABLE_CASH' | 'LOCKED_REF_BONUS')}
            className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
          >
            <option value="AVAILABLE_CASH">AVAILABLE_CASH</option>
            <option value="LOCKED_REF_BONUS">LOCKED_REF_BONUS</option>
          </select>
          <input
            type="number"
            placeholder="Delta minor (+/-)"
            value={mcDelta}
            onChange={(e) => setMcDelta(e.target.value)}
            className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
          />
          <button
            type="button"
            disabled={!canWrite || busyId !== null}
            onClick={() => void handleSubmitMakerChecker()}
            className="px-3 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
          >
            Submit Maker Request
          </button>
        </div>
        <input
          type="text"
          value={mcReason}
          onChange={(e) => setMcReason(e.target.value)}
          placeholder="Adjustment reason"
          className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
        />

        {mcRequests.length > 0 && (
          <div className="space-y-2 text-xs pt-2">
            {mcRequests.map((m) => (
              <div
                key={m.reqId}
                className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/60 border border-slate-800 rounded-lg p-3"
              >
                <div>
                  <span className="font-mono text-white">{m.uid.slice(0, 14)}</span> ·{' '}
                  <span className="font-mono text-emerald-400">
                    {m.deltaMinor > 0 ? `+${m.deltaMinor}` : m.deltaMinor} {m.currency} ({m.bucket})
                  </span>{' '}
                  · {m.reason}
                </div>
                {m.status === 'PENDING' ? (
                  <div className="space-x-2">
                    <button
                      type="button"
                      disabled={!canWrite || busyId !== null}
                      onClick={() => void handleApproveMc(m, true)}
                      className="px-2.5 py-1 rounded bg-emerald-700 text-white hover:bg-emerald-600 cursor-pointer disabled:opacity-50"
                    >
                      Checker Approve
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite || busyId !== null}
                      onClick={() => void handleApproveMc(m, false)}
                      className="px-2.5 py-1 rounded bg-red-800 text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <span className="font-mono text-slate-400">{m.status}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
