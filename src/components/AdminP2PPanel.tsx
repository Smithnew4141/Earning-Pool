import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import type {
  P2PAd,
  P2PAsset,
  P2PAuditLog,
  P2PBalanceBucket,
  P2PKycDocuments,
  P2POrder,
  P2POrderMessage,
  P2PRiskAlert,
  P2PSecurityProfile,
  P2PSettings,
} from '../types/platform';

interface AdminP2PPanelProps {
  isAdmin: boolean;
  adminSessionToken?: string | null;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

interface AdminP2PUserRow extends P2PSecurityProfile {
  balances: Record<string, P2PBalanceBucket>;
}

export function AdminP2PPanel({
  isAdmin,
  adminSessionToken = null,
  onNotify,
}: AdminP2PPanelProps) {
  const [settings, setSettings] = useState<P2PSettings>({
    enabled: true,
    feeBps: 25,
    defaultPaymentWindowMin: 15,
    cooldownMinutes: 15,
    minMerchantDepositUsd: 500,
    require2FaForRelease: false,
    updatedAt: '',
  });
  const [orders, setOrders] = useState<P2POrder[]>([]);
  const [ads, setAds] = useState<P2PAd[]>([]);
  const [riskAlerts, setRiskAlerts] = useState<P2PRiskAlert[]>([]);
  const [auditLogs, setAuditLogs] = useState<P2PAuditLog[]>([]);
  const [users, setUsers] = useState<AdminP2PUserRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const [selectedOrder, setSelectedOrder] = useState<P2POrder | null>(null);
  const [orderMsgs, setOrderMsgs] = useState<P2POrderMessage[]>([]);
  const [resolutionNote, setResolutionNote] = useState('');

  // Individual section search boxes
  const [orderSearch, setOrderSearch] = useState('');
  const [riskSearch, setRiskSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [logSearch, setLogSearch] = useState('');

  // KYC Document Verification Review Modal state
  const [kycModalUser, setKycModalUser] = useState<P2PSecurityProfile | null>(null);
  const [kycModalDocs, setKycModalDocs] = useState<P2PKycDocuments | null>(null);
  const [kycLoading, setKycLoading] = useState(false);
  const [kycRejectReason, setKycRejectReason] = useState('');

  // Admin P2P wallet credit form
  const [creditUid, setCreditUid] = useState('');
  const [creditAsset, setCreditAsset] = useState<P2PAsset>('USDT');
  const [creditAmount, setCreditAmount] = useState('500');

  const getHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (adminSessionToken) return { Authorization: `Bearer ${adminSessionToken}` };
    if (auth.currentUser) {
      const tok = await auth.currentUser.getIdToken().catch(() => '');
      if (tok) return { Authorization: `Bearer ${tok}` };
    }
    return {};
  }, [adminSessionToken]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getHeaders();
      const res = await fetch('/api/p2p/admin/overview', { headers });
      if (!res.ok) return;
      const json = (await res.json()) as {
        settings: P2PSettings;
        orders: P2POrder[];
        ads: P2PAd[];
        riskAlerts: P2PRiskAlert[];
        auditLogs: P2PAuditLog[];
        users: AdminP2PUserRow[];
      };
      if (json.settings) setSettings(json.settings);
      setOrders(json.orders || []);
      setAds(json.ads || []);
      setRiskAlerts(json.riskAlerts || []);
      setAuditLogs(json.auditLogs || []);
      setUsers(json.users || []);
    } finally {
      setLoading(false);
    }
  }, [getHeaders]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) =>
      `${o.orderId} ${o.asset} ${o.fiatCurrency} ${o.buyerName} ${o.buyerUid} ${o.sellerName} ${o.sellerUid} ${o.status} ${o.paymentMethod}`.toLowerCase().includes(q)
    );
  }, [orders, orderSearch]);

  const filteredRiskAlerts = useMemo(() => {
    const q = riskSearch.trim().toLowerCase();
    if (!q) return riskAlerts;
    return riskAlerts.filter((a) =>
      `${a.alertId} ${a.uid} ${a.severity} ${a.reason} ${a.orderId || ''}`.toLowerCase().includes(q)
    );
  }, [riskAlerts, riskSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      `${u.uid} ${u.p2pNickname || ''} ${u.kycFullName || ''} ${u.country || ''} ${u.kycStatus} ${u.idDocNumberMasked || ''}`.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredAuditLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((l) =>
      `${l.action} ${l.summary} ${l.actorEmail} ${l.actorUid} ${l.ipAddress} ${l.deviceId} ${l.targetId}`.toLowerCase().includes(q)
    );
  }, [auditLogs, logSearch]);

  const openOrderEvidence = async (order: P2POrder) => {
    setSelectedOrder(order);
    const headers = await getHeaders();
    const res = await fetch(`/api/p2p/orders/${encodeURIComponent(order.orderId)}`, { headers });
    if (res.ok) {
      const json = (await res.json()) as { messages?: P2POrderMessage[] };
      setOrderMsgs(json.messages || []);
    }
  };

  const openKycReview = async (userRow: AdminP2PUserRow) => {
    setKycModalUser(userRow);
    setKycModalDocs(null);
    setKycRejectReason(userRow.kycRejectionReason || '');
    setKycLoading(true);
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/p2p/admin/users/${encodeURIComponent(userRow.uid)}/kyc`, { headers });
      if (res.ok) {
        const json = (await res.json()) as {
          profile?: P2PSecurityProfile;
          documents?: P2PKycDocuments | null;
        };
        if (json.profile) setKycModalUser(json.profile);
        setKycModalDocs(json.documents || null);
      } else {
        onNotify('err', 'Could not load KYC verification documents.');
      }
    } finally {
      setKycLoading(false);
    }
  };

  const handleKycDecision = async (status: 'VERIFIED' | 'REJECTED') => {
    if (!kycModalUser) return;
    if (status === 'REJECTED' && kycRejectReason.trim().length < 4) {
      onNotify('err', 'Please provide a clear rejection reason for the user.');
      return;
    }
    setBusy(`kyc_${status}`);
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/p2p/admin/users/${encodeURIComponent(kycModalUser.uid)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          kycStatus: status,
          ...(status === 'REJECTED' ? { kycRejectionReason: kycRejectReason.trim() } : {}),
        }),
      });
      if (!res.ok) {
        onNotify('err', 'Failed to update KYC verification status.');
        return;
      }
      onNotify('ok', status === 'VERIFIED' ? 'User KYC approved & verified.' : 'User KYC rejected with reason.');
      setKycModalUser(null);
      setKycModalDocs(null);
      setKycRejectReason('');
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const handleResolve = async (decision: 'FORCE_RELEASE_TO_BUYER' | 'FORCE_REFUND_TO_SELLER') => {
    if (!selectedOrder) return;
    setBusy(decision);
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/p2p/admin/orders/${encodeURIComponent(selectedOrder.orderId)}/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-idempotency-key': `adm_res_${selectedOrder.orderId}_${decision}`,
          ...headers,
        },
        body: JSON.stringify({
          decision,
          note: resolutionNote.trim() || `Moderator executed ${decision}.`,
        }),
      });
      const json = (await res.json()) as { order?: P2POrder; messages?: P2POrderMessage[]; error?: string };
      if (!res.ok) {
        onNotify('err', json.error || 'Resolution failed.');
        return;
      }
      if (json.order) setSelectedOrder(json.order);
      if (json.messages) setOrderMsgs(json.messages);
      setResolutionNote('');
      onNotify('ok', `Order resolved (${decision}).`);
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const handleSaveSettings = async () => {
    setBusy('settings');
    try {
      const headers = await getHeaders();
      const res = await fetch('/api/p2p/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(settings),
      });
      if (!res.ok) {
        onNotify('err', 'Failed to save P2P settings.');
        return;
      }
      onNotify('ok', 'P2P marketplace settings saved.');
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const handleCreditUser = async () => {
    if (!creditUid.trim()) {
      onNotify('err', 'Enter user UID first.');
      return;
    }
    setBusy('credit');
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/p2p/admin/users/${encodeURIComponent(creditUid.trim())}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          adjustAsset: creditAsset,
          adjustDelta: Number(creditAmount),
        }),
      });
      if (!res.ok) {
        onNotify('err', 'Failed to adjust P2P wallet balance.');
        return;
      }
      onNotify('ok', `Credited ${creditAmount} ${creditAsset} to ${creditUid.trim()}.`);
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const disputedCount = orders.filter((o) => o.status === 'DISPUTED').length;

  return (
    <div className="space-y-6">
      {/* Header & KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <span>P2P Marketplace Dispute &amp; Risk Console</span>
          </h2>
          <p className="text-xs text-slate-400">
            Review disputes &amp; receipts, force-release/refund escrow atomically, manage merchants, fees &amp; immutable audit trails.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Active Ads</div>
          <div className="text-2xl font-bold font-mono text-white mt-1">{ads.filter((a) => a.status === 'ACTIVE').length}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Total Orders</div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-1">{orders.length}</div>
        </div>
        <div className="bg-slate-900 border border-sky-800/70 rounded-xl p-4">
          <div className="text-xs text-sky-300">Pending KYC</div>
          <div className="text-2xl font-bold font-mono text-sky-300 mt-1">
            {users.filter((u) => u.kycStatus === 'PENDING').length}
          </div>
        </div>
        <div className="bg-slate-900 border border-amber-800/70 rounded-xl p-4">
          <div className="text-xs text-amber-300">Open Disputes</div>
          <div className="text-2xl font-bold font-mono text-amber-300 mt-1">{disputedCount}</div>
        </div>
        <div className="bg-slate-900 border border-rose-800/70 rounded-xl p-4">
          <div className="text-xs text-rose-300">Risk Alerts</div>
          <div className="text-2xl font-bold font-mono text-rose-300 mt-1">{riskAlerts.length}</div>
        </div>
      </div>

      {/* Settings & Admin Liquidity Credit */}
      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Marketplace Settings &amp; Fees</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Fee (BPS, 100 = 1%)</label>
                <input
                  type="number"
                  value={settings.feeBps}
                  onChange={(e) => setSettings((s) => ({ ...s, feeBps: Number(e.target.value) }))}
                  className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Security Cooldown (min)</label>
                <input
                  type="number"
                  value={settings.cooldownMinutes}
                  onChange={(e) => setSettings((s) => ({ ...s, cooldownMinutes: Number(e.target.value) }))}
                  className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
                />
              </div>
              <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
                />
                P2P Enabled
              </label>
              <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.require2FaForRelease}
                  onChange={(e) => setSettings((s) => ({ ...s, require2FaForRelease: e.target.checked }))}
                />
                Require 2FA for Release
              </label>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleSaveSettings()}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
            >
              Save P2P Settings
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Credit User P2P Escrow Balance (Admin Only)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <input
                type="text"
                value={creditUid}
                onChange={(e) => setCreditUid(e.target.value)}
                placeholder="User UID..."
                className="h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
              />
              <select
                value={creditAsset}
                onChange={(e) => setCreditAsset(e.target.value as P2PAsset)}
                className="h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white"
              >
                {(['USDT', 'USD', 'BDT', 'INR', 'EUR', 'GBP', 'BRL', 'RUB'] as P2PAsset[]).map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
              <input
                type="number"
                value={creditAmount}
                onChange={(e) => setCreditAmount(e.target.value)}
                placeholder="Amount"
                className="h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
              />
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleCreditUser()}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 cursor-pointer"
            >
              Apply P2P Balance Adjustment
            </button>
          </div>
        </div>
      )}

      {/* Orders & Dispute Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-white">
            Orders &amp; Dispute Resolution Queue ({filteredOrders.length}{orderSearch ? ` / ${orders.length}` : ''})
          </span>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search order ID, buyer, seller..."
              className="h-8 pl-8 pr-7 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-52"
            />
            {orderSearch && (
              <button type="button" onClick={() => setOrderSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Pair</th>
                <th className="px-4 py-3">Buyer / Seller</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    {orderSearch ? 'No matching P2P orders found.' : 'No P2P orders created yet.'}
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o) => (
                  <tr key={o.orderId} className={o.status === 'DISPUTED' ? 'bg-amber-950/20' : ''}>
                    <td className="px-4 py-3 font-mono text-white">{o.orderId}</td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {o.assetAmount} {o.asset} / {o.fiatAmount} {o.fiatCurrency}
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      B: {o.buyerName} · S: {o.sellerName}
                    </td>
                    <td className="px-4 py-3 font-mono text-amber-300">{o.status}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void openOrderEvidence(o)}
                        className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Review / Resolve
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Risk Alerts + P2P Users */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              <span>Risk Alerts ({filteredRiskAlerts.length})</span>
            </h3>
            <div className="relative">
              <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={riskSearch}
                onChange={(e) => setRiskSearch(e.target.value)}
                placeholder="Search alerts..."
                className="h-7 pl-7 pr-6 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-36"
              />
              {riskSearch && (
                <button type="button" onClick={() => setRiskSearch('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          {filteredRiskAlerts.length === 0 ? (
            <div className="text-xs text-slate-500">{riskSearch ? 'No matching alerts.' : 'No suspicious activity alerts recorded.'}</div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {filteredRiskAlerts.map((a) => (
                <div key={a.alertId} className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-rose-300 font-bold">{a.severity}</span>
                    <span className="font-mono text-[10px] text-slate-500">{new Date(a.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="text-slate-200 mt-1">{a.reason}</div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">UID: {a.uid}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <BadgeCheck className="w-4 h-4 text-amber-400" />
              <span>P2P Users, KYC &amp; Merchant Controls ({filteredUsers.length})</span>
            </h3>
            <div className="relative">
              <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search user, KYC, ID..."
                className="h-7 pl-7 pr-6 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-40"
              />
              {userSearch && (
                <button type="button" onClick={() => setUserSearch('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          {filteredUsers.length === 0 ? (
            <div className="text-xs text-slate-500">{userSearch ? 'No matching P2P users.' : 'No P2P user profiles yet.'}</div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {filteredUsers.map((u) => (
                <div key={u.uid} className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-white">{u.p2pNickname || u.uid}</span>
                      <span className="font-mono text-[10px] text-slate-500">({u.uid.slice(0, 8)}…)</span>
                      {u.country && <span className="text-[10px] text-sky-300">{u.country}</span>}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      KYC:{' '}
                      <span className={
                        u.kycStatus === 'VERIFIED'
                          ? 'text-emerald-400 font-bold'
                          : u.kycStatus === 'PENDING'
                          ? 'text-amber-300 font-bold'
                          : u.kycStatus === 'REJECTED'
                          ? 'text-rose-400 font-bold'
                          : 'text-slate-400'
                      }>
                        {u.kycStatus}
                      </span>{' '}
                      · Docs: {u.hasKycDocuments ? 'UPLOADED' : 'NONE'} · NameMatch: {u.nameMatched ? 'YES' : 'NO'} · Trades: {u.completedOrders} ok / {u.cancelledOrders} cancel
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void openKycReview(u)}
                      className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                        u.kycStatus === 'PENDING'
                          ? 'bg-sky-600 hover:bg-sky-500 text-white'
                          : 'bg-slate-800 hover:bg-slate-700 text-sky-300'
                      }`}
                    >
                      Review KYC
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={async () => {
                          const headers = await getHeaders();
                          await fetch(`/api/p2p/admin/users/${encodeURIComponent(u.uid)}`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', ...headers },
                            body: JSON.stringify({ verifiedMerchant: !u.verifiedMerchant }),
                          });
                          await loadAll();
                        }}
                        className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          u.verifiedMerchant ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {u.verifiedMerchant ? 'Verified' : 'Verify Merchant'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        const headers = await getHeaders();
                        await fetch(`/api/p2p/admin/users/${encodeURIComponent(u.uid)}`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', ...headers },
                          body: JSON.stringify({ frozen: !u.frozen }),
                        });
                        await loadAll();
                      }}
                      className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                        u.frozen ? 'bg-rose-600 text-white' : 'bg-slate-800 text-rose-300'
                      }`}
                    >
                      {u.frozen ? 'Unfreeze' : 'Freeze'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Immutable Audit Log */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-white">
            Immutable P2P Audit Log ({filteredAuditLogs.length}{logSearch ? ` / ${auditLogs.length}` : ''})
          </span>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Search action, actor, IP, device..."
              className="h-8 pl-8 pr-7 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-52"
            />
            {logSearch && (
              <button type="button" onClick={() => setLogSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Summary</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">IP / Device</th>
                <th className="px-4 py-2.5 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredAuditLogs.map((l) => (
                <tr key={l.logId}>
                  <td className="px-4 py-2 font-mono text-emerald-300 whitespace-nowrap">{l.action}</td>
                  <td className="px-4 py-2 text-slate-200">{l.summary}</td>
                  <td className="px-4 py-2 font-mono text-slate-400 whitespace-nowrap">{l.actorEmail}</td>
                  <td className="px-4 py-2 font-mono text-slate-400 whitespace-nowrap">{l.ipAddress} · {l.deviceId}</td>
                  <td className="px-4 py-2 font-mono text-slate-500 text-right whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Moderator Dispute Evidence Modal (Top-Middle!) */}
      {selectedOrder && (
        <div className="ep-modal-backdrop fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="ep-modal-panel bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full max-h-full overflow-y-auto p-4 sm:p-5 space-y-3 sm:space-y-4 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-white">Order Evidence: {selectedOrder.orderId}</h3>
                <p className="text-xs text-slate-400">
                  {selectedOrder.assetAmount} {selectedOrder.asset} = {selectedOrder.fiatAmount} {selectedOrder.fiatCurrency} · Status: {selectedOrder.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="text-slate-400 hover:text-white cursor-pointer text-sm"
              >
                Close
              </button>
            </div>

            {selectedOrder.receiptUrl && (
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <div className="text-xs text-amber-300 font-semibold mb-2">Attached Payment Receipt ({selectedOrder.receiptName}):</div>
                <img src={selectedOrder.receiptUrl} alt="Receipt" className="max-h-56 rounded-lg object-contain mx-auto" />
              </div>
            )}

            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 max-h-48 overflow-y-auto space-y-2 text-xs">
              {orderMsgs.map((m) => (
                <div key={m.messageId} className="text-slate-200">
                  <span className="font-mono text-[10px] text-sky-300 mr-1.5">[{m.senderRole}]</span>
                  <strong className="mr-1.5">{m.senderName}:</strong>
                  <span>{m.text}</span>
                </div>
              ))}
            </div>

            {(selectedOrder.status === 'DISPUTED' || selectedOrder.status === 'PAID_CONFIRMING') && (
              <div className="space-y-2.5 pt-2 border-t border-slate-800">
                <input
                  type="text"
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Moderator resolution note (logged in audit trail)..."
                  className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleResolve('FORCE_RELEASE_TO_BUYER')}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Force Release to Buyer
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleResolve('FORCE_REFUND_TO_SELLER')}
                    className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" /> Force Refund to Seller
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {/* KYC Document Verification Review Modal (Top-Middle!) */}
      {kycModalUser && (
        <div className="ep-modal-backdrop fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="ep-modal-panel bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full max-h-full overflow-y-auto p-4 sm:p-5 space-y-3 sm:space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <BadgeCheck className="w-4 h-4 text-sky-400" />
                  <span>KYC Verification Review: {kycModalUser.p2pNickname || kycModalUser.uid}</span>
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  UID: {kycModalUser.uid} · Status: {kycModalUser.kycStatus}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setKycModalUser(null); setKycModalDocs(null); }}
                className="text-slate-400 hover:text-white cursor-pointer text-sm"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-slate-950 border border-slate-800 rounded-xl p-3.5">
              <div><span className="text-slate-500 block">Legal Name (ID)</span><strong className="text-white">{kycModalUser.kycFullName || '—'}</strong></div>
              <div><span className="text-slate-500 block">Linked Account Name</span><strong className="text-white">{kycModalUser.linkedAccountName || '—'}</strong></div>
              <div>
                <span className="text-slate-500 block">AML Name Match</span>
                <strong className={kycModalUser.nameMatched ? 'text-emerald-400' : 'text-rose-400'}>
                  {kycModalUser.nameMatched ? 'MATCHED' : 'MISMATCH'}
                </strong>
              </div>
              <div><span className="text-slate-500 block">Country / Fiat</span><strong className="text-slate-200">{kycModalUser.country || '—'} ({kycModalUser.defaultFiatCurrency || '—'})</strong></div>
              <div><span className="text-slate-500 block">Date of Birth</span><strong className="text-slate-200">{kycModalUser.dateOfBirth || '—'}</strong></div>
              <div><span className="text-slate-500 block">Address</span><strong className="text-slate-200">{kycModalUser.address || '—'}</strong></div>
              <div><span className="text-slate-500 block">Document Type</span><strong className="text-amber-300 font-mono">{kycModalDocs?.idDocType || kycModalUser.idDocType || '—'}</strong></div>
              <div className="col-span-2"><span className="text-slate-500 block">Document Number</span><strong className="text-amber-300 font-mono">{kycModalDocs?.idDocNumber || kycModalUser.idDocNumberMasked || '—'}</strong></div>
            </div>

            {kycLoading ? (
              <div className="text-center py-6 text-xs text-slate-400">Loading submitted verification images...</div>
            ) : !kycModalDocs ? (
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 text-xs text-slate-400 text-center">
                No ID or selfie verification documents uploaded by this user yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">ID Front</div>
                  <img src={kycModalDocs.idFrontUrl} alt="ID Front" className="w-full h-44 object-contain rounded-lg bg-black" />
                </div>
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">ID Back</div>
                  {kycModalDocs.idBackUrl ? (
                    <img src={kycModalDocs.idBackUrl} alt="ID Back" className="w-full h-44 object-contain rounded-lg bg-black" />
                  ) : (
                    <div className="h-44 flex items-center justify-center text-[11px] text-slate-500 bg-black/40 rounded-lg">Not required / omitted</div>
                  )}
                </div>
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">Liveness Selfie</div>
                  <img src={kycModalDocs.selfieUrl} alt="Liveness Selfie" className="w-full h-44 object-contain rounded-lg bg-black" />
                </div>
              </div>
            )}

            <div className="space-y-2.5 pt-2 border-t border-slate-800">
              <input
                type="text"
                value={kycRejectReason}
                onChange={(e) => setKycRejectReason(e.target.value)}
                placeholder="Rejection reason (required if rejecting, e.g., blurry ID photo or name mismatch)..."
                className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleKycDecision('VERIFIED')}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Verify KYC
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleKycDecision('REJECTED')}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5" /> Reject KYC
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
