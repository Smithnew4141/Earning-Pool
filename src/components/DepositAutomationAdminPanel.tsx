import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { formatMinor } from '../lib/config';
import {
  adminApproveDepositRequestAtomic,
  adminRejectDepositRequestAtomic,
} from '../lib/ledgerEngine';
import type {
  DepositRequestRecord,
  ReceivedSmsPaymentRecord,
  WalletTransactionAudit,
} from '../types/platform';

interface DepositAutomationAdminPanelProps {
  isAdmin: boolean;
  adminSessionToken?: string | null;
  depositRequests: DepositRequestRecord[];
  walletTransactions: WalletTransactionAudit[];
  onRefreshFirestore: () => Promise<void>;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

interface IntegrationStatus {
  spotApiConfigured: boolean;
  binancePayConfigured: boolean;
  smsWebhookConfigured: boolean;
  rateApiConfigured: boolean;
  databaseUrlConfigured: boolean;
  jwtSecretConfigured: boolean;
  storageConfigured: boolean;
}

interface RateAdminInfo {
  source: string;
  cacheTtlMs: number;
  updatedAt: string;
  spreadBps: number;
  overrides: Record<string, number>;
  sampleRates: Record<string, number>;
  envConfigured: boolean;
}

interface BinanceRecentDeposit {
  txId: string;
  coin: string;
  network: string;
  amount: number;
  status: number;
  insertTime: number;
}

function isSafeHttpsHref(url?: string): boolean {
  if (!url) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function DepositAutomationAdminPanel({
  isAdmin,
  adminSessionToken,
  depositRequests,
  walletTransactions,
  onRefreshFirestore,
  onNotify,
}: DepositAutomationAdminPanelProps) {
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [rateInfo, setRateInfo] = useState<RateAdminInfo | null>(null);
  const [smsQueue, setSmsQueue] = useState<ReceivedSmsPaymentRecord[]>([]);
  const [binanceDeposits, setBinanceDeposits] = useState<BinanceRecentDeposit[]>([]);
  const [spreadInput, setSpreadInput] = useState('0');
  const [overrideCur, setOverrideCur] = useState('BDT');
  const [overrideVal, setOverrideVal] = useState('');
  const [testSmsInput, setTestSmsInput] = useState(
    'You have received Tk 1,200.00 from 01712345678. TrxID BKS99283746 at 10:15'
  );
  const [testParsed, setTestParsed] = useState<{
    trxId: string | null;
    amount: number | null;
    senderNumber: string | null;
    provider: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});

  const getAuthHeader = useCallback(async (): Promise<Record<string, string>> => {
    if (adminSessionToken) {
      return { Authorization: `Bearer ${adminSessionToken}` };
    }
    const fbTok = await auth.currentUser?.getIdToken().catch(() => '');
    if (fbTok) {
      return { Authorization: `Bearer ${fbTok}` };
    }
    return {};
  }, [adminSessionToken]);

  const loadBackendState = useCallback(async () => {
    try {
      const sRes = await fetch('/api/binance/status');
      if (sRes.ok) {
        setStatus((await sRes.json()) as IntegrationStatus);
      }
    } catch {
      // ignore transient error
    }

    const headers = await getAuthHeader();
    if (!headers.Authorization) return;

    try {
      const [rRes, smsRes] = await Promise.all([
        fetch('/api/rates/admin', { headers }),
        fetch('/api/webhooks/sms/queue', { headers }),
      ]);
      if (rRes.ok) {
        const info = (await rRes.json()) as RateAdminInfo;
        setRateInfo(info);
        setSpreadInput(String(info.spreadBps));
      }
      if (smsRes.ok) {
        const smsJson = (await smsRes.json()) as { items?: ReceivedSmsPaymentRecord[] };
        setSmsQueue(Array.isArray(smsJson.items) ? smsJson.items : []);
      }
    } catch {
      // keep existing UI state
    }
  }, [getAuthHeader]);

  useEffect(() => {
    void loadBackendState();
  }, [loadBackendState]);

  const handleSaveSpread = async () => {
    const spreadBps = Math.round(Number(spreadInput));
    if (!Number.isFinite(spreadBps) || spreadBps < -1000 || spreadBps > 1500) {
      onNotify('err', 'Spread must be between -1000 and 1500 bps (-10% to +15%).');
      return;
    }
    setBusyId('spread');
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeader()) };
      const res = await fetch('/api/rates/admin-override', {
        method: 'POST',
        headers,
        body: JSON.stringify({ spreadBps }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'Could not update spread.');
        return;
      }
      onNotify('ok', `Conversion spread updated to ${(spreadBps / 100).toFixed(2)}%.`);
      await loadBackendState();
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveOverride = async (clear = false) => {
    const cur = overrideCur.trim().toUpperCase();
    const val = clear ? null : Number(overrideVal);
    if (!clear && (!val || !Number.isFinite(val) || val <= 0)) {
      onNotify('err', 'Enter a positive manual rate per 1 USD/USDT.');
      return;
    }
    setBusyId('override');
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeader()) };
      const res = await fetch('/api/rates/admin-override', {
        method: 'POST',
        headers,
        body: JSON.stringify({ currency: cur, overridePerUsd: val }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'Could not save manual rate override.');
        return;
      }
      setOverrideVal('');
      onNotify('ok', clear ? `Cleared manual override for ${cur}.` : `Set ${cur} override to ${val} per USD.`);
      await loadBackendState();
    } finally {
      setBusyId(null);
    }
  };

  const handleTestSmsParse = async () => {
    setBusyId('test_sms');
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeader()) };
      const res = await fetch('/api/webhooks/sms/test-parse', {
        method: 'POST',
        headers,
        body: JSON.stringify({ message: testSmsInput }),
      });
      if (res.ok) {
        const json = await res.json();
        setTestParsed(json.parsed || null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleLoadBinanceDeposits = async () => {
    setBusyId('binance_hist');
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/binance/recent-deposits', { headers });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'Could not load Binance deposit history.');
        return;
      }
      setBinanceDeposits(Array.isArray(data.deposits) ? data.deposits : []);
      onNotify('ok', `Loaded ${(data.deposits || []).length} recent Binance Spot deposits.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (
    req: DepositRequestRecord,
    source: 'MANUAL_ADMIN' | 'SMS_AUTO_MATCH' | 'BINANCE_AUTO_VERIFY'
  ) => {
    if (!isAdmin) {
      onNotify('err', 'Connect your Firebase Admin account first to execute atomic Firestore approvals.');
      return;
    }
    setBusyId(`approve_${req.orderId}`);
    try {
      const result = await adminApproveDepositRequestAtomic({
        orderId: req.orderId,
        source,
      });
      await Promise.all([onRefreshFirestore(), loadBackendState()]);
      onNotify(
        'ok',
        `Approved ${req.orderId} (${source}). New balance: ${formatMinor(result.balanceAfterMinor, req.ledgerCurrency)}.`
      );
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Approval transaction rolled back.');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyBinanceAndApprove = async (req: DepositRequestRecord) => {
    setBusyId(`bverify_${req.orderId}`);
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeader()) };
      const res = await fetch('/api/binance/verify-txid', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          txId: req.trxId,
          coin: 'USDT',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.verified) {
        onNotify('err', data.error || 'Binance TxID not confirmed yet.');
        return;
      }
      await handleApprove(req, 'BINANCE_AUTO_VERIFY');
    } catch {
      onNotify('err', 'Network error while verifying Binance TxID.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: DepositRequestRecord) => {
    if (!isAdmin) {
      onNotify('err', 'Connect your Firebase Admin account first.');
      return;
    }
    setBusyId(`reject_${req.orderId}`);
    try {
      await adminRejectDepositRequestAtomic(req.orderId, rejectNotes[req.orderId] || 'Rejected by admin');
      await onRefreshFirestore();
      onNotify('ok', `Rejected order ${req.orderId}.`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Rejection failed.');
    } finally {
      setBusyId(null);
    }
  };

  const smsWebhookUrl = `${window.location.origin}/api/webhooks/sms`;
  const binanceWebhookUrl = `${window.location.origin}/api/webhooks/binance-pay`;

  const unusedSmsByTrx = new Map(
    smsQueue.filter((s) => s.status === 'UNUSED').map((s) => [s.trxId.toUpperCase(), s])
  );

  const envItems = [
    {
      label: 'Binance Spot API',
      vars: 'BINANCE_API_KEY / BINANCE_API_SECRET',
      ok: Boolean(status?.spotApiConfigured),
    },
    {
      label: 'Binance Pay Merchant',
      vars: 'BINANCE_PAY_API_KEY / BINANCE_PAY_SECRET_KEY',
      ok: Boolean(status?.binancePayConfigured),
    },
    {
      label: 'SMS Webhook Secret',
      vars: 'SMS_WEBHOOK_SECRET',
      ok: Boolean(status?.smsWebhookConfigured),
    },
    {
      label: 'Custom Rate API',
      vars: 'RATE_API_URL / RATE_API_KEY',
      ok: Boolean(status?.rateApiConfigured),
    },
    {
      label: 'JWT / Session Secret',
      vars: 'JWT_SECRET',
      ok: Boolean(status?.jwtSecretConfigured),
    },
    {
      label: 'Storage Credentials',
      vars: 'STORAGE_BUCKET_NAME / ACCESS_KEY / SECRET_KEY',
      ok: Boolean(status?.storageConfigured),
    },
  ];

  const sortedRequests = [...depositRequests].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="space-y-6">
      {/* Credential Readiness & Webhook Endpoints */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Binance API, SMS Webhook &amp; Server Secrets</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Set keys in server environment variables (Settings → Secrets). Never store API secrets in frontend code.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void Promise.all([loadBackendState(), onRefreshFirestore()])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-100 hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {envItems.map((item) => (
            <div
              key={item.label}
              className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-semibold text-white">{item.label}</div>
                <div className="font-mono text-[10px] text-slate-400 truncate mt-0.5">{item.vars}</div>
              </div>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${
                  item.ok
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                    : 'bg-amber-950 text-amber-300 border border-amber-700'
                }`}
              >
                {item.ok ? 'READY' : 'SETUP'}
              </span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-3 space-y-1">
            <div className="font-semibold text-amber-300 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" />
              Android SMS Forwarder Webhook (Header: x-webhook-secret)
            </div>
            <code className="block font-mono text-[11px] text-slate-300 break-all">{smsWebhookUrl}</code>
          </div>
          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-3 space-y-1">
            <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              Binance Pay Callback Webhook (HMAC-SHA512 Verified)
            </div>
            <code className="block font-mono text-[11px] text-slate-300 break-all">{binanceWebhookUrl}</code>
          </div>
        </div>
      </section>

      {/* Rate Engine Cache, Spread & Manual Override */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Rate-Fetching Cache, Spread &amp; Override</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Source: <span className="font-mono text-emerald-300">{rateInfo?.source || 'loading...'}</span> · TTL:{' '}
              <span className="font-mono">{rateInfo ? Math.round(rateInfo.cacheTtlMs / 1000) : 45}s</span>
              {rateInfo?.updatedAt ? ` · Updated ${new Date(rateInfo.updatedAt).toLocaleTimeString()}` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-4 space-y-3">
            <label className="text-slate-300 font-semibold block">
              Conversion Spread (bps, 100 = 1.00% margin)
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                value={spreadInput}
                onChange={(e) => setSpreadInput(e.target.value)}
                min={-1000}
                max={1500}
                className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono"
              />
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleSaveSpread()}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                Save Spread
              </button>
            </div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-4 space-y-3">
            <label className="text-slate-300 font-semibold block">Manual Currency Override (per 1 USD/USDT)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={overrideCur}
                onChange={(e) => setOverrideCur(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="BDT"
                className="w-20 px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono uppercase"
              />
              <input
                type="number"
                step="any"
                value={overrideVal}
                onChange={(e) => setOverrideVal(e.target.value)}
                placeholder="e.g. 122.5"
                className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono"
              />
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleSaveOverride(false)}
                className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
              >
                Set
              </button>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleSaveOverride(true)}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer disabled:opacity-50"
              >
                Clear
              </button>
            </div>
            {rateInfo && Object.keys(rateInfo.overrides).length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {Object.entries(rateInfo.overrides).map(([code, val]) => (
                  <span
                    key={code}
                    className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-700/60 font-mono text-[10px] text-amber-200"
                  >
                    1 USD = {val} {code}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Pending Deposit Requests Approval Queue (Atomic Transaction) */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Deposit Requests Queue (Atomic Double-Spend Protected)</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Unique normalized TrxID enforced via sentinel lock. Approval credits wallet &amp; writes immutable audit record atomically.
            </p>
          </div>
          <span className="text-xs font-mono text-amber-300">
            {sortedRequests.filter((r) => r.status === 'PENDING').length} pending / {sortedRequests.length} total
          </span>
        </div>

        {sortedRequests.length === 0 ? (
          <div className="p-6 text-xs text-slate-400">No deposit requests submitted yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">Order &amp; User</th>
                  <th className="px-3 py-3">Method &amp; Sender</th>
                  <th className="px-3 py-3">TrxID</th>
                  <th className="px-3 py-3 text-right">Local / Rate</th>
                  <th className="px-3 py-3 text-right">Credit</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {sortedRequests.map((req) => {
                  const matchedSms = req.status === 'PENDING' ? unusedSmsByTrx.get(req.trxId.toUpperCase()) : undefined;
                  return (
                    <tr key={req.orderId} className={matchedSms ? 'bg-emerald-950/20' : ''}>
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-white">{req.orderId}</div>
                        <div className="font-mono text-[10px] text-slate-400 truncate max-w-[140px]">{req.userId}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="text-slate-100 font-semibold">{req.paymentMethod}</div>
                        <div className="font-mono text-[10px] text-slate-400">{req.senderNumber || '—'}</div>
                        {isSafeHttpsHref(req.screenshotUrl) && (
                          <a
                            href={req.screenshotUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] text-sky-300 hover:underline mt-0.5"
                          >
                            <ExternalLink className="w-2.5 h-2.5" /> Screenshot
                          </a>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-mono font-bold text-amber-300">{req.trxId}</div>
                        {matchedSms && (
                          <div className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 mt-0.5">
                            <Sparkles className="w-3 h-3" /> SMS Matched ({matchedSms.amount})
                          </div>
                        )}
                        {req.binanceVerified && (
                          <div className="text-[10px] font-bold text-emerald-400 mt-0.5">Binance Verified</div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-white">
                          {req.amountLocal.toLocaleString(undefined, { maximumFractionDigits: 2 })} {req.paymentCurrency}
                        </div>
                        <div className="text-[10px] text-slate-400">Rate: {req.rateSnapshot}</div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                        {formatMinor(req.expectedCreditMinor, req.ledgerCurrency)}
                      </td>
                      <td className="px-3 py-3 font-mono">
                        <span
                          className={
                            req.status === 'APPROVED'
                              ? 'text-emerald-400'
                              : req.status === 'REJECTED'
                              ? 'text-red-400'
                              : 'text-amber-300'
                          }
                        >
                          {req.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {req.status === 'PENDING' && (
                          <div className="flex flex-col items-end gap-1.5">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              {matchedSms && (
                                <button
                                  type="button"
                                  disabled={busyId !== null}
                                  onClick={() => void handleApprove(req, 'SMS_AUTO_MATCH')}
                                  className="px-2 py-1 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold hover:bg-emerald-400 cursor-pointer disabled:opacity-50"
                                >
                                  Approve (SMS)
                                </button>
                              )}
                              {req.paymentCategory === 'CRYPTO' && status?.spotApiConfigured && (
                                <button
                                  type="button"
                                  disabled={busyId !== null}
                                  onClick={() => void handleVerifyBinanceAndApprove(req)}
                                  className="px-2 py-1 rounded bg-amber-400 text-slate-950 text-[10px] font-bold hover:bg-amber-300 cursor-pointer disabled:opacity-50"
                                >
                                  Verify Binance
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => void handleApprove(req, 'MANUAL_ADMIN')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => void handleReject(req)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-900/80 hover:bg-red-800 text-red-100 text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3 h-3" /> Reject
                              </button>
                            </div>
                            <input
                              type="text"
                              value={rejectNotes[req.orderId] || ''}
                              onChange={(e) =>
                                setRejectNotes((prev) => ({ ...prev, [req.orderId]: e.target.value }))
                              }
                              placeholder="Optional note..."
                              className="w-36 px-2 py-0.5 text-[10px] bg-slate-950 border border-slate-700 rounded text-slate-200"
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* SMS Received Payments + Regex Parser Tester */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">Received SMS Payments Queue</h3>
          <div className="space-y-2 text-xs">
            <label className="text-slate-400 block">Test Regex Parser (no funds credited)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={testSmsInput}
                onChange={(e) => setTestSmsInput(e.target.value)}
                className="flex-1 px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white text-[11px]"
              />
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleTestSmsParse()}
                className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-slate-100 font-semibold hover:bg-slate-700 cursor-pointer"
              >
                Parse
              </button>
            </div>
            {testParsed && (
              <div className="font-mono text-[10px] bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-emerald-300">
                Provider: {testParsed.provider} · TrxID: {testParsed.trxId || 'none'} · Amount:{' '}
                {testParsed.amount ?? 'none'} · Sender: {testParsed.senderNumber || 'none'}
              </div>
            )}
          </div>
          {smsQueue.length === 0 ? (
            <div className="text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg p-4 text-center">
              No SMS webhook payloads received yet. Configure <span className="font-mono">SMS_WEBHOOK_SECRET</span> and point your Android forwarder to <span className="font-mono">/api/webhooks/sms</span>.
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-800 text-xs">
              {smsQueue.map((s) => (
                <div key={s.paymentId} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-amber-300">
                      {s.trxId} · {s.amount} ({s.provider})
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{s.senderNumber || s.rawSnippet}</div>
                  </div>
                  <span
                    className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                      s.status === 'MATCHED' ? 'bg-slate-800 text-slate-400' : 'bg-emerald-950 text-emerald-300'
                    }`}
                  >
                    {s.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Binance Spot Deposits */}
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Recent Binance Spot Deposits</h3>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void handleLoadBinanceDeposits()}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {busyId === 'binance_hist' ? 'Loading...' : 'Fetch Live History'}
            </button>
          </div>
          {binanceDeposits.length === 0 ? (
            <div className="text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg p-4 text-center">
              Click Fetch Live History once <span className="font-mono">BINANCE_API_KEY</span> &amp;{' '}
              <span className="font-mono">BINANCE_API_SECRET</span> (Read-Only permission) are added in Settings → Secrets.
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-800 text-xs">
              {binanceDeposits.map((d, i) => (
                <div key={`${d.txId}_${i}`} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-white truncate">
                      {d.amount} {d.coin} ({d.network})
                    </div>
                    <div className="font-mono text-[10px] text-slate-400 truncate">{d.txId}</div>
                  </div>
                  <span
                    className={`font-mono text-[10px] font-bold shrink-0 ${
                      d.status === 1 ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {d.status === 1 ? 'CREDITED' : `STATUS_${d.status}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Immutable walletTransactions Audit Log */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800">
          <h3 className="text-sm font-semibold text-white">Immutable Wallet Transactions Audit Log</h3>
        </div>
        {walletTransactions.length === 0 ? (
          <div className="p-6 text-xs text-slate-400">No atomic deposit approvals recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">TxID / Order</th>
                  <th className="px-3 py-2.5">Trx Reference</th>
                  <th className="px-3 py-2.5">Source</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5 text-right">Before → After</th>
                  <th className="px-4 py-2.5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {walletTransactions.slice(0, 40).map((t) => (
                  <tr key={t.txId}>
                    <td className="px-4 py-2.5 font-mono text-white">
                      <div>{t.txId}</div>
                      <div className="text-[10px] text-slate-400">{t.orderId}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-amber-300">{t.trxId}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-300">{t.source}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-400">
                      +{formatMinor(t.amountMinor, t.currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300 whitespace-nowrap">
                      {formatMinor(t.balanceBeforeMinor, t.currency, false)} →{' '}
                      {formatMinor(t.balanceAfterMinor, t.currency, false)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-500 whitespace-nowrap">
                      {new Date(t.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
