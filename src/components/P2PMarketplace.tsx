import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  Clock,
  FileImage,
  KeyRound,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  BANK_AND_CARD_METHODS,
  EWALLET_GAMING_METHODS,
  GLOBAL_MOBILE_BANKING,
  WORLD_CURRENCIES,
} from '../lib/globalPayments';
import type {
  P2PAd,
  P2PAdSide,
  P2PAsset,
  P2PBalanceBucket,
  P2POrder,
  P2POrderMessage,
  P2PSecurityProfile,
  P2PSettings,
} from '../types/platform';

const P2P_ASSETS: P2PAsset[] = ['USDT', 'USD', 'BDT', 'INR', 'EUR', 'GBP', 'BRL', 'RUB'];

interface P2PMarketplaceProps {
  uid: string | null;
  displayName: string;
  bearerToken?: string | null;
  onBack: () => void;
  onRequireAuth: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

function getMethodsForCountryFiat(country: string, fiat: string): string[] {
  const cLower = country.toLowerCase();
  const fUpper = fiat.toUpperCase();
  const all = [...GLOBAL_MOBILE_BANKING, ...BANK_AND_CARD_METHODS, ...EWALLET_GAMING_METHODS];
  const matched = all.filter(
    (m) =>
      m.currencies?.includes(fUpper) ||
      (cLower && m.country?.toLowerCase().includes(cLower))
  );
  const labels = Array.from(new Set(matched.map((m) => m.label)));
  if (labels.length > 0) return labels.slice(0, 12);
  return ['Bank Transfer', 'Wise', 'PayPal', 'Cash Deposit'];
}

function makeIdemKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function formatTimer(msLeft: number): string {
  if (msLeft <= 0) return '00:00';
  const totalSec = Math.floor(msLeft / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function P2PMarketplace({
  uid,
  displayName,
  bearerToken = null,
  onBack,
  onRequireAuth,
  onNotify,
}: P2PMarketplaceProps) {
  const [subTab, setSubTab] = useState<'market' | 'orders' | 'my_ads' | 'security'>('market');
  const [sideFilter, setSideFilter] = useState<P2PAdSide>('SELL'); // User wants to BUY -> show SELL ads
  const [assetFilter, setAssetFilter] = useState<P2PAsset>('USDT');
  const [countryFilter, setCountryFilter] = useState<string>('All');
  const [amountFilter, setAmountFilter] = useState<string>('');
  const [paymentFilter, setPaymentFilter] = useState<string>('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  const [settings, setSettings] = useState<P2PSettings>({
    enabled: true,
    feeBps: 25,
    defaultPaymentWindowMin: 15,
    cooldownMinutes: 15,
    minMerchantDepositUsd: 500,
    require2FaForRelease: false,
    updatedAt: '',
  });
  const [ads, setAds] = useState<P2PAd[]>([]);
  const [myAds, setMyAds] = useState<P2PAd[]>([]);
  const [myOrders, setMyOrders] = useState<P2POrder[]>([]);
  const [balances, setBalances] = useState<Record<string, P2PBalanceBucket>>({});
  const [security, setSecurity] = useState<P2PSecurityProfile | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [tickNowMs, setTickNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Selected ad modal (to place order)
  const [selectedAd, setSelectedAd] = useState<P2PAd | null>(null);
  const [orderFiatAmt, setOrderFiatAmt] = useState('');
  const [orderMethod, setOrderMethod] = useState('');

  // Active Order Room
  const [activeOrder, setActiveOrder] = useState<P2POrder | null>(null);
  const [orderMessages, setOrderMessages] = useState<P2POrderMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [receiptName, setReceiptName] = useState('');
  const [releaseTotp, setReleaseTotp] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [showDisputeForm, setShowDisputeForm] = useState(false);

  // Post Ad form
  const [adForm, setAdForm] = useState({
    side: 'SELL' as P2PAdSide,
    asset: 'USDT' as P2PAsset,
    country: 'Bangladesh',
    fiatCurrency: 'BDT',
    unitPrice: '122',
    totalAmount: '100',
    minLimitFiat: '1000',
    maxLimitFiat: '12200',
    paymentWindowMin: 15,
    paymentMethods: ['bKash'] as string[],
    terms: 'Fast release after payment confirmation. Send from your verified account name only.',
  });

  // Security / 2FA state
  const [antiPhishingInput, setAntiPhishingInput] = useState('');
  const [kycNameInput, setKycNameInput] = useState('');
  const [linkedNameInput, setLinkedNameInput] = useState('');
  const [pending2FaSecret, setPending2FaSecret] = useState('');
  const [totpVerifyInput, setTotpVerifyInput] = useState('');

  const countryList = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ country: string; code: string }> = [];
    for (const c of WORLD_CURRENCIES) {
      if (c.region === 'Crypto' || seen.has(c.country)) continue;
      seen.add(c.country);
      list.push({ country: c.country, code: c.code });
    }
    return list.sort((a, b) => a.country.localeCompare(b.country));
  }, []);

  const adAvailableMethods = useMemo(
    () => getMethodsForCountryFiat(adForm.country, adForm.fiatCurrency),
    [adForm.country, adForm.fiatCurrency]
  );

  const getAuthHeader = useCallback(async (): Promise<Record<string, string>> => {
    if (bearerToken) return { Authorization: `Bearer ${bearerToken}` };
    if (auth.currentUser) {
      const tok = await auth.currentUser.getIdToken().catch(() => '');
      if (tok) return { Authorization: `Bearer ${tok}` };
    }
    return {};
  }, [bearerToken]);

  const loadMarket = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('side', sideFilter);
      params.set('asset', assetFilter);
      if (countryFilter && countryFilter !== 'All') params.set('country', countryFilter);
      if (amountFilter.trim()) params.set('amount', amountFilter.trim());
      if (paymentFilter.trim()) params.set('paymentMethod', paymentFilter.trim());
      if (verifiedOnly) params.set('verifiedOnly', 'true');
      const res = await fetch(`/api/p2p/summary?${params.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as {
          settings: P2PSettings;
          ads: P2PAd[];
          serverNowMs?: number;
        };
        if (json.settings) setSettings(json.settings);
        setAds(Array.isArray(json.ads) ? json.ads : []);
        if (typeof json.serverNowMs === 'number') {
          setServerOffsetMs(json.serverNowMs - Date.now());
        }
      }
    } finally {
      setLoading(false);
    }
  }, [sideFilter, assetFilter, countryFilter, amountFilter, paymentFilter, verifiedOnly]);

  const loadMe = useCallback(async () => {
    if (!uid) return;
    const headers = await getAuthHeader();
    if (!headers.Authorization) return;
    const res = await fetch('/api/p2p/me', { headers });
    if (res.ok) {
      const json = (await res.json()) as {
        balances: Record<string, P2PBalanceBucket>;
        security: P2PSecurityProfile;
        myAds: P2PAd[];
        myOrders: P2POrder[];
      };
      setBalances(json.balances || {});
      if (json.security) {
        setSecurity(json.security);
        setAntiPhishingInput(json.security.antiPhishingCode || '');
        setKycNameInput(json.security.kycFullName || '');
        setLinkedNameInput(json.security.linkedAccountName || '');
      }
      setMyAds(Array.isArray(json.myAds) ? json.myAds : []);
      setMyOrders(Array.isArray(json.myOrders) ? json.myOrders : []);
    }
  }, [uid, getAuthHeader]);

  const loadOrderRoom = useCallback(
    async (orderId: string) => {
      const headers = await getAuthHeader();
      if (!headers.Authorization) return;
      const res = await fetch(`/api/p2p/orders/${encodeURIComponent(orderId)}`, { headers });
      if (res.ok) {
        const json = (await res.json()) as {
          order: P2POrder;
          messages: P2POrderMessage[];
          serverNowMs?: number;
        };
        setActiveOrder(json.order);
        setOrderMessages(Array.isArray(json.messages) ? json.messages : []);
        if (typeof json.serverNowMs === 'number') {
          setServerOffsetMs(json.serverNowMs - Date.now());
        }
      }
    },
    [getAuthHeader]
  );

  useEffect(() => {
    void loadMarket();
  }, [loadMarket]);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  // Live countdown ticker
  useEffect(() => {
    const id = window.setInterval(() => setTickNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Poll active order chat & escrow state every 3.5s
  useEffect(() => {
    if (!activeOrder) return;
    if (
      activeOrder.status !== 'PENDING_PAYMENT' &&
      activeOrder.status !== 'PAID_CONFIRMING' &&
      activeOrder.status !== 'DISPUTED'
    ) {
      return;
    }
    const id = window.setInterval(() => {
      void loadOrderRoom(activeOrder.orderId);
    }, 3500);
    return () => window.clearInterval(id);
  }, [activeOrder, loadOrderRoom]);

  const handleReceiptFileChange = (file: File | null) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onNotify('err', 'Only PNG, JPEG, or WEBP receipt images are allowed.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onNotify('err', 'Receipt image must be smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptUrl(reader.result);
        setReceiptName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePlaceOrder = async () => {
    if (!uid) {
      onRequireAuth();
      return;
    }
    if (!selectedAd) return;
    const fiatAmt = Number(orderFiatAmt);
    if (!Number.isFinite(fiatAmt) || fiatAmt <= 0) {
      onNotify('err', 'Enter a valid order amount.');
      return;
    }
    setBusy('place_order');
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/p2p/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-idempotency-key': makeIdemKey('p2p_ord'),
          ...headers,
        },
        body: JSON.stringify({
          adId: selectedAd.adId,
          fiatAmount: fiatAmt,
          paymentMethod: orderMethod || selectedAd.paymentMethods[0],
          takerName: displayName,
        }),
      });
      const json = (await res.json()) as { order?: P2POrder; error?: string };
      if (!res.ok || !json.order) {
        onNotify('err', json.error || 'Could not place order.');
        return;
      }
      setSelectedAd(null);
      setOrderFiatAmt('');
      setActiveOrder(json.order);
      await loadOrderRoom(json.order.orderId);
      await Promise.all([loadMarket(), loadMe()]);
      setSubTab('orders');
      onNotify('ok', 'Order placed & seller balance locked safely in Escrow.');
    } finally {
      setBusy(null);
    }
  };

  const handlePostAd = async () => {
    if (!uid) {
      onRequireAuth();
      return;
    }
    setBusy('post_ad');
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/p2p/ads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...adForm,
          unitPrice: Number(adForm.unitPrice),
          totalAmount: Number(adForm.totalAmount),
          minLimitFiat: Number(adForm.minLimitFiat),
          maxLimitFiat: Number(adForm.maxLimitFiat),
          ownerName: displayName,
        }),
      });
      const json = (await res.json()) as { ad?: P2PAd; error?: string };
      if (!res.ok || !json.ad) {
        onNotify('err', json.error || 'Failed to post P2P ad.');
        return;
      }
      onNotify('ok', 'P2P advertisement posted.');
      await Promise.all([loadMarket(), loadMe()]);
    } finally {
      setBusy(null);
    }
  };

  const handleOrderAction = async (
    action: 'mark-paid' | 'release' | 'cancel' | 'dispute',
    extra?: Record<string, unknown>
  ) => {
    if (!activeOrder) return;
    setBusy(action);
    try {
      const headers = await getAuthHeader();
      const res = await fetch(`/api/p2p/orders/${encodeURIComponent(activeOrder.orderId)}/${action}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(action === 'release' ? { 'x-idempotency-key': makeIdemKey('p2p_rel') } : {}),
          ...headers,
        },
        body: JSON.stringify(extra || {}),
      });
      const json = (await res.json()) as {
        order?: P2POrder;
        messages?: P2POrderMessage[];
        error?: string;
      };
      if (!res.ok || !json.order) {
        onNotify('err', json.error || 'Order action failed.');
        return;
      }
      setActiveOrder(json.order);
      if (json.messages) setOrderMessages(json.messages);
      if (action === 'mark-paid') {
        setReceiptUrl('');
        setReceiptName('');
        onNotify('ok', 'Marked as Paid. Waiting for seller confirmation.');
      } else if (action === 'release') {
        setReleaseTotp('');
        onNotify('ok', 'Escrow released to buyer successfully.');
      } else if (action === 'cancel') {
        onNotify('ok', 'Order cancelled and escrow unlocked.');
      } else if (action === 'dispute') {
        setShowDisputeForm(false);
        setDisputeReason('');
        onNotify('ok', 'Dispute opened. Moderator will review your chat & receipt.');
      }
      await Promise.all([loadMe(), loadMarket()]);
    } finally {
      setBusy(null);
    }
  };

  const handleSendChat = async () => {
    if (!activeOrder || (!chatText.trim() && !receiptUrl)) return;
    setBusy('chat');
    try {
      const headers = await getAuthHeader();
      const res = await fetch(`/api/p2p/orders/${encodeURIComponent(activeOrder.orderId)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          text: chatText.trim(),
          senderName: displayName,
          ...(receiptUrl ? { attachmentUrl: receiptUrl, attachmentName: receiptName } : {}),
        }),
      });
      const json = (await res.json()) as { messages?: P2POrderMessage[]; error?: string };
      if (!res.ok) {
        onNotify('err', json.error || 'Failed to send message.');
        return;
      }
      setChatText('');
      setReceiptUrl('');
      setReceiptName('');
      if (json.messages) setOrderMessages(json.messages);
    } finally {
      setBusy(null);
    }
  };

  const handleSecurityAction = async (payload: Record<string, unknown>, okMsg: string) => {
    if (!uid) {
      onRequireAuth();
      return;
    }
    setBusy('sec');
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/p2p/security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        security?: P2PSecurityProfile;
        secret?: string;
        error?: string;
      };
      if (!res.ok) {
        onNotify('err', json.error || 'Security update failed.');
        return;
      }
      if (json.secret) setPending2FaSecret(json.secret);
      if (json.security) {
        setSecurity(json.security);
        if (payload.action === 'enable_2fa') {
          setPending2FaSecret('');
          setTotpVerifyInput('');
        }
      }
      onNotify('ok', okMsg);
    } finally {
      setBusy(null);
    }
  };

  const activeAssetBal = balances[assetFilter] || { available: 0, escrowLocked: 0 };

  return (
    <div className="space-y-5 pb-12">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F5D377] hover:text-[#FEF08A] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <span>P2P Marketplace</span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono text-emerald-300">
                ESCROW
              </span>
            </h1>
            <p className="text-[11px] text-slate-400">
              Peer-to-peer trading protected by atomic escrow, 2FA release &amp; dispute moderation · Fee {(settings.feeBps / 100).toFixed(2)}%
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void loadMarket();
              void loadMe();
            }}
            className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* P2P Wallet Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-[#0F1014] border border-[#C5912C]/40 px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">P2P Available ({assetFilter})</div>
          <div className="text-xl font-extrabold font-mono text-emerald-400 mt-0.5">
            {activeAssetBal.available.toLocaleString(undefined, { maximumFractionDigits: 4 })} {assetFilter}
          </div>
        </div>
        <div className="rounded-2xl bg-[#0F1014] border border-amber-500/35 px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Escrow Locked ({assetFilter})</div>
          <div className="text-xl font-extrabold font-mono text-amber-300 mt-0.5">
            {activeAssetBal.escrowLocked.toLocaleString(undefined, { maximumFractionDigits: 4 })} {assetFilter}
          </div>
        </div>
        <div className="rounded-2xl bg-[#0F1014] border border-slate-800 px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Security Status</div>
            <div className="text-xs font-bold mt-1 flex items-center gap-1.5">
              {security?.twoFaEnabled ? (
                <span className="text-emerald-400 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> 2FA ON</span>
              ) : (
                <span className="text-amber-300 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Enable 2FA</span>
              )}
              {security?.antiPhishingCode && (
                <span className="text-[10px] font-mono text-sky-300 bg-sky-950/60 px-1.5 py-0.5 rounded">
                  Code: {security.antiPhishingCode}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('security')}
            className="text-[11px] font-bold text-[#FDE08D] hover:underline cursor-pointer"
          >
            Manage
          </button>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-2 bg-[#0F1014] border border-slate-800 rounded-2xl p-1.5 w-fit">
        {[
          { id: 'market', label: 'Marketplace' },
          { id: 'orders', label: `My Orders (${myOrders.length})` },
          { id: 'my_ads', label: `Post & My Ads (${myAds.length})` },
          { id: 'security', label: 'Security & KYC' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              subTab === t.id
                ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: BINANCE-STYLE MARKETPLACE */}
      {subTab === 'market' && (
        <div className="space-y-4">
          {!settings.enabled && (
            <div className="rounded-xl bg-amber-950/50 border border-amber-700 px-4 py-3 text-xs text-amber-200">
              P2P Marketplace is currently paused by platform administration. Existing escrow orders remain protected.
            </div>
          )}

          {/* Filter Bar */}
          <div className="rounded-2xl bg-[#0F1014] border border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {/* Buy / Sell toggle */}
              <div className="inline-flex rounded-xl bg-[#07060A] border border-slate-700 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSideFilter('SELL')}
                  className={`px-5 py-2 text-xs font-extrabold cursor-pointer ${
                    sideFilter === 'SELL' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Buy {assetFilter}
                </button>
                <button
                  type="button"
                  onClick={() => setSideFilter('BUY')}
                  className={`px-5 py-2 text-xs font-extrabold cursor-pointer ${
                    sideFilter === 'BUY' ? 'bg-rose-500 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Sell {assetFilter}
                </button>
              </div>

              {/* Asset tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {P2P_ASSETS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAssetFilter(a)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      assetFilter === a
                        ? 'bg-[#FDE047]/20 border border-[#FDE047] text-[#FDE08D]'
                        : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <select
                value={countryFilter}
                onChange={(e) => setCountryFilter(e.target.value)}
                className="h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
              >
                <option value="All">All Countries</option>
                {countryList.map((c) => (
                  <option key={c.country} value={c.country}>
                    {c.country} ({c.code})
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={amountFilter}
                onChange={(e) => setAmountFilter(e.target.value)}
                placeholder="Enter fiat amount..."
                className="h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white placeholder:text-slate-500"
              />
              <input
                type="text"
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                placeholder="Payment (bKash, UPI, Wise...)"
                className="h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white placeholder:text-slate-500"
              />
              <label className="h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-slate-200 flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                />
                <span>Verified Merchants Only</span>
              </label>
            </div>
          </div>

          {/* Ads Table */}
          <div className="rounded-2xl bg-[#0F1014] border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-5 py-3">Advertiser</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Available / Limit</th>
                    <th className="px-4 py-3">Payment Method</th>
                    <th className="px-4 py-3">Country</th>
                    <th className="px-5 py-3 text-right">Trade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {ads.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center space-y-3">
                        <div className="text-slate-400 text-xs">
                          No active P2P {sideFilter === 'SELL' ? 'Sell' : 'Buy'} ads for {assetFilter} matching your filters yet.
                        </div>
                        <button
                          type="button"
                          onClick={() => setSubTab('my_ads')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-xs cursor-pointer hover:bg-emerald-400"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Post First P2P Ad
                        </button>
                      </td>
                    </tr>
                  ) : (
                    ads.map((ad) => (
                      <tr key={ad.adId} className="hover:bg-slate-800/35">
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="font-bold text-white flex items-center gap-1.5">
                            <span>{ad.ownerName}</span>
                            {ad.ownerVerifiedMerchant && (
                              <BadgeCheck className="w-4 h-4 text-amber-400" />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {ad.ownerCompletedOrders} orders · {ad.ownerCompletionRate}% completion
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono font-extrabold text-sm text-white whitespace-nowrap">
                          {ad.unitPrice.toLocaleString()} {ad.fiatCurrency}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="font-mono text-slate-200">
                            {ad.availableAmount} {ad.asset}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {ad.minLimitFiat.toLocaleString()} – {ad.maxLimitFiat.toLocaleString()} {ad.fiatCurrency}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap gap-1">
                            {ad.paymentMethods.map((pm) => (
                              <span
                                key={pm}
                                className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-semibold text-amber-200"
                              >
                                {pm}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-300 whitespace-nowrap">
                          <div>{ad.country}</div>
                          <div className="text-[10px] text-slate-500">{ad.paymentWindowMin} min window</div>
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              if (!uid) {
                                onRequireAuth();
                                return;
                              }
                              setSelectedAd(ad);
                              setOrderFiatAmt(String(ad.minLimitFiat));
                              setOrderMethod(ad.paymentMethods[0] || '');
                            }}
                            className={`px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                              ad.side === 'SELL'
                                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                                : 'bg-rose-500 hover:bg-rose-400 text-white'
                            }`}
                          >
                            {ad.side === 'SELL' ? `Buy ${ad.asset}` : `Sell ${ad.asset}`}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MY ORDERS + ACTIVE ESCROW ROOM */}
      {subTab === 'orders' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 space-y-2.5">
            <h2 className="text-sm font-bold text-white">Your Escrow Orders</h2>
            {myOrders.length === 0 ? (
              <div className="rounded-2xl bg-[#0F1014] border border-slate-800 p-6 text-center text-xs text-slate-500">
                No P2P orders yet. Pick an offer in the Marketplace to trade safely with Escrow.
              </div>
            ) : (
              myOrders.map((o) => {
                const isSelected = activeOrder?.orderId === o.orderId;
                const isBuyer = o.buyerUid === uid;
                return (
                  <button
                    key={o.orderId}
                    type="button"
                    onClick={() => void loadOrderRoom(o.orderId)}
                    className={`w-full text-left rounded-2xl p-4 border transition cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-950/30 border-emerald-500'
                        : 'bg-[#0F1014] border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-extrabold ${isBuyer ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isBuyer ? 'BUY' : 'SELL'} {o.assetAmount} {o.asset}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-amber-200">
                        {o.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 font-mono mt-1">
                      {o.fiatAmount.toLocaleString()} {o.fiatCurrency} · {o.paymentMethod}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1 flex items-center justify-between">
                      <span>{o.orderId}</span>
                      <span>{new Date(o.createdAt).toLocaleString()}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-7">
            {!activeOrder ? (
              <div className="rounded-2xl bg-[#0F1014] border border-slate-800 p-10 text-center text-xs text-slate-500">
                Select an order on the left to open the Escrow Room &amp; live chat.
              </div>
            ) : (
              <div className="rounded-2xl bg-[#0F1014] border border-[#C5912C]/45 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-extrabold text-white flex items-center gap-2">
                      <Lock className="w-4 h-4 text-emerald-400" />
                      <span>Order {activeOrder.orderId}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {activeOrder.assetAmount} {activeOrder.asset} = {activeOrder.fiatAmount.toLocaleString()} {activeOrder.fiatCurrency} ({activeOrder.paymentMethod})
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="px-2.5 py-1 rounded-lg bg-slate-800 text-[11px] font-mono font-bold text-amber-300">
                      {activeOrder.status}
                    </div>
                    {activeOrder.status === 'PENDING_PAYMENT' && (
                      <div className="text-xs font-mono text-emerald-400 mt-1 flex items-center justify-end gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {formatTimer(activeOrder.expiresAtMs - (tickNowMs + serverOffsetMs))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Escrow Action Controls */}
                <div className="p-4 border-b border-slate-800 space-y-3 bg-slate-950/40">
                  {activeOrder.status === 'PENDING_PAYMENT' && activeOrder.buyerUid === uid && (
                    <div className="space-y-2.5">
                      <div className="text-xs text-slate-300">
                        Send exactly <strong className="text-white">{activeOrder.fiatAmount.toLocaleString()} {activeOrder.fiatCurrency}</strong> via <strong>{activeOrder.paymentMethod}</strong>, attach receipt (optional), then click <strong>I Have Paid</strong>.
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-slate-200 cursor-pointer hover:bg-slate-700">
                          <FileImage className="w-3.5 h-3.5 text-amber-300" />
                          <span>{receiptName ? receiptName.slice(0, 20) : 'Attach Receipt (PNG/JPG)'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => handleReceiptFileChange(e.target.files?.[0] || null)}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() =>
                            void handleOrderAction('mark-paid', receiptUrl ? { receiptUrl, receiptName } : undefined)
                          }
                          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-50"
                        >
                          I Have Paid
                        </button>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void handleOrderAction('cancel')}
                          className="px-3.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-rose-300 text-xs font-semibold hover:bg-slate-700 cursor-pointer disabled:opacity-50"
                        >
                          Cancel Order
                        </button>
                      </div>
                    </div>
                  )}

                  {activeOrder.status === 'PAID_CONFIRMING' && activeOrder.sellerUid === uid && (
                    <div className="space-y-2.5">
                      <div className="text-xs text-amber-200">
                        Buyer marked paid. Verify the money actually arrived in your bank/app BEFORE releasing Escrow!
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {(security?.twoFaEnabled || settings.require2FaForRelease) && (
                          <input
                            type="text"
                            value={releaseTotp}
                            onChange={(e) => setReleaseTotp(e.target.value)}
                            placeholder="6-digit 2FA code"
                            className="h-9 px-3 rounded-xl bg-slate-950 border border-amber-500/60 text-xs font-mono text-white w-40"
                          />
                        )}
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() =>
                            void handleOrderAction('release', releaseTotp ? { totpCode: releaseTotp } : undefined)
                          }
                          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-50"
                        >
                          Confirm Receipt &amp; Release
                        </button>
                      </div>
                    </div>
                  )}

                  {activeOrder.receiptUrl && (
                    <div className="text-[11px] text-slate-300 flex items-center gap-2">
                      <FileImage className="w-4 h-4 text-emerald-400" />
                      <span>Payment receipt attached: {activeOrder.receiptName || 'receipt.png'}</span>
                    </div>
                  )}

                  {(activeOrder.status === 'PENDING_PAYMENT' || activeOrder.status === 'PAID_CONFIRMING') && (
                    <div>
                      {!showDisputeForm ? (
                        <button
                          type="button"
                          onClick={() => setShowDisputeForm(true)}
                          className="text-[11px] font-semibold text-amber-300 hover:underline cursor-pointer"
                        >
                          Having a problem? Open Appeal / Dispute
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={disputeReason}
                            onChange={(e) => setDisputeReason(e.target.value)}
                            placeholder="Describe the issue for Moderator..."
                            className="flex-1 min-w-[180px] h-9 px-3 rounded-xl bg-slate-950 border border-amber-600 text-xs text-white"
                          />
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void handleOrderAction('dispute', { reason: disputeReason })}
                            className="px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
                          >
                            Submit Appeal
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowDisputeForm(false)}
                            className="text-xs text-slate-400 hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Per-Order Realtime Chat */}
                <div className="h-72 overflow-y-auto p-4 space-y-2.5 bg-[#09080C]">
                  {orderMessages.map((m) => (
                    <div
                      key={m.messageId}
                      className={`rounded-xl px-3 py-2 text-xs max-w-[85%] ${
                        m.senderRole === 'SYSTEM'
                          ? 'bg-slate-800/80 text-amber-200 mx-auto text-center max-w-[95%]'
                          : m.senderUid === uid
                          ? 'bg-emerald-900/40 border border-emerald-700/50 text-slate-100 ml-auto'
                          : 'bg-slate-900 border border-slate-700 text-slate-100'
                      }`}
                    >
                      <div className="text-[10px] font-bold opacity-75 mb-0.5 flex items-center gap-1.5">
                        <span>{m.senderName}</span>
                        <span className="font-mono uppercase">{m.senderRole}</span>
                      </div>
                      <div className="whitespace-pre-wrap break-words">{m.text}</div>
                      {m.attachmentUrl && (
                        <img
                          src={m.attachmentUrl}
                          alt={m.attachmentName || 'Receipt'}
                          className="mt-2 rounded-lg max-h-40 border border-slate-700 object-contain"
                        />
                      )}
                    </div>
                  ))}
                </div>

                <div className="p-3 border-t border-slate-800 flex items-center gap-2 bg-[#0F1014]">
                  <MessageSquare className="w-4 h-4 text-slate-500 shrink-0" />
                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSendChat();
                    }}
                    placeholder="Write a message in order chat..."
                    className="flex-1 h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleSendChat()}
                    className="h-9 px-3.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: POST & MANAGE MY ADS */}
      {subTab === 'my_ads' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-2xl bg-[#0F1014] border border-slate-800 p-5 space-y-3.5">
            <h2 className="text-sm font-extrabold text-white">Post New P2P Advertisement</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={adForm.side}
                onChange={(e) => setAdForm((p) => ({ ...p, side: e.target.value as P2PAdSide }))}
                className="h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white font-bold"
              >
                <option value="SELL">I Want to SELL</option>
                <option value="BUY">I Want to BUY</option>
              </select>
              <select
                value={adForm.asset}
                onChange={(e) => setAdForm((p) => ({ ...p, asset: e.target.value as P2PAsset }))}
                className="h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white font-bold"
              >
                {P2P_ASSETS.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Country (auto-selects currency &amp; local methods)</label>
              <select
                value={adForm.country}
                onChange={(e) => {
                  const found = countryList.find((c) => c.country === e.target.value);
                  const nextFiat = found?.code || 'USD';
                  const methods = getMethodsForCountryFiat(e.target.value, nextFiat);
                  setAdForm((p) => ({
                    ...p,
                    country: e.target.value,
                    fiatCurrency: nextFiat,
                    paymentMethods: methods.slice(0, 1),
                  }));
                }}
                className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
              >
                {countryList.map((c) => (
                  <option key={c.country} value={c.country}>
                    {c.country} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Price ({adForm.fiatCurrency} / {adForm.asset})</label>
                <input
                  type="number"
                  value={adForm.unitPrice}
                  onChange={(e) => setAdForm((p) => ({ ...p, unitPrice: e.target.value }))}
                  className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Total Amount ({adForm.asset})</label>
                <input
                  type="number"
                  value={adForm.totalAmount}
                  onChange={(e) => setAdForm((p) => ({ ...p, totalAmount: e.target.value }))}
                  className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Min Order ({adForm.fiatCurrency})</label>
                <input
                  type="number"
                  value={adForm.minLimitFiat}
                  onChange={(e) => setAdForm((p) => ({ ...p, minLimitFiat: e.target.value }))}
                  className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Max Order ({adForm.fiatCurrency})</label>
                <input
                  type="number"
                  value={adForm.maxLimitFiat}
                  onChange={(e) => setAdForm((p) => ({ ...p, maxLimitFiat: e.target.value }))}
                  className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs font-mono text-white"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Payment Window</label>
              <select
                value={adForm.paymentWindowMin}
                onChange={(e) => setAdForm((p) => ({ ...p, paymentWindowMin: Number(e.target.value) }))}
                className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
              >
                <option value={15}>15 Minutes</option>
                <option value={30}>30 Minutes</option>
                <option value={45}>45 Minutes</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Payment Methods ({adForm.country})</label>
              <div className="flex flex-wrap gap-1.5">
                {adAvailableMethods.map((m) => {
                  const selected = adForm.paymentMethods.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setAdForm((p) => ({
                          ...p,
                          paymentMethods: selected
                            ? p.paymentMethods.filter((x) => x !== m)
                            : [...p.paymentMethods, m].slice(0, 5),
                        }))
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border ${
                        selected
                          ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                          : 'bg-[#07060A] border-slate-700 text-slate-400'
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Trading Terms</label>
              <textarea
                rows={2}
                value={adForm.terms}
                onChange={(e) => setAdForm((p) => ({ ...p, terms: e.target.value }))}
                className="w-full p-2.5 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
              />
            </div>

            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handlePostAd()}
              className="w-full py-2.5 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {busy === 'post_ad' ? 'Posting...' : 'Publish P2P Ad'}
            </button>
          </div>

          <div className="lg:col-span-7 space-y-2.5">
            <h2 className="text-sm font-extrabold text-white">Your Active Advertisements</h2>
            {myAds.length === 0 ? (
              <div className="rounded-2xl bg-[#0F1014] border border-slate-800 p-8 text-center text-xs text-slate-500">
                You have not posted any P2P ads yet.
              </div>
            ) : (
              myAds.map((ad) => (
                <div
                  key={ad.adId}
                  className="rounded-2xl bg-[#0F1014] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs font-extrabold">
                      <span className={ad.side === 'SELL' ? 'text-rose-400' : 'text-emerald-400'}>
                        {ad.side} {ad.asset}
                      </span>
                      <span className="text-white">@ {ad.unitPrice} {ad.fiatCurrency}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-amber-200">
                        {ad.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Remaining: {ad.availableAmount}/{ad.totalAmount} {ad.asset} · {ad.country} · {ad.paymentMethods.join(', ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const headers = await getAuthHeader();
                        await fetch(`/api/p2p/ads/${encodeURIComponent(ad.adId)}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json', ...headers },
                          body: JSON.stringify({ status: ad.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' }),
                        });
                        await Promise.all([loadMe(), loadMarket()]);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      {ad.status === 'ACTIVE' ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const headers = await getAuthHeader();
                        await fetch(`/api/p2p/ads/${encodeURIComponent(ad.adId)}`, {
                          method: 'DELETE',
                          headers,
                        });
                        await Promise.all([loadMe(), loadMarket()]);
                      }}
                      className="p-1.5 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SECURITY, 2FA (TOTP) & KYC NAME MATCH */}
      {subTab === 'security' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl bg-[#0F1014] border border-slate-800 p-5 space-y-4">
            <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-400" />
              <span>Two-Factor Authentication (TOTP 2FA)</span>
            </h2>
            <p className="text-xs text-slate-400">
              Protect escrow fund releases with a real RFC 6238 authenticator app (Google Authenticator / Authy).
            </p>
            {security?.twoFaEnabled ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-emerald-950/40 border border-emerald-700 px-3.5 py-2.5 text-xs text-emerald-300 font-semibold">
                  2FA is currently ENABLED on your P2P account.
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={totpVerifyInput}
                    onChange={(e) => setTotpVerifyInput(e.target.value)}
                    placeholder="6-digit code to disable"
                    className="h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs font-mono text-white"
                  />
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void handleSecurityAction(
                        { action: 'disable_2fa', totpCode: totpVerifyInput },
                        '2FA disabled. Security cooldown applied.'
                      )
                    }
                    className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Disable 2FA
                  </button>
                </div>
              </div>
            ) : pending2FaSecret ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-slate-950 border border-amber-500/40 p-3 text-xs">
                  <div className="text-slate-400">Add this secret key to Google Authenticator:</div>
                  <div className="font-mono font-bold text-[#FDE08D] break-all mt-1 select-all">{pending2FaSecret}</div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={totpVerifyInput}
                    onChange={(e) => setTotpVerifyInput(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs font-mono text-white"
                  />
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void handleSecurityAction(
                        { action: 'enable_2fa', totpCode: totpVerifyInput },
                        '2FA enabled successfully!'
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    Verify &amp; Enable
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void handleSecurityAction({ action: 'generate_2fa' }, '2FA secret generated. Scan or enter it in your app.')
                }
                className="px-4 py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                Setup TOTP 2FA
              </button>
            )}
          </div>

          <div className="rounded-2xl bg-[#0F1014] border border-slate-800 p-5 space-y-3.5">
            <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FDE08D]" />
              <span>Anti-Phishing &amp; KYC Name Matching</span>
            </h2>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Anti-Phishing Code</label>
              <input
                type="text"
                value={antiPhishingInput}
                onChange={(e) => setAntiPhishingInput(e.target.value)}
                placeholder="e.g. SAFE-2026"
                className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">KYC Legal Full Name</label>
              <input
                type="text"
                value={kycNameInput}
                onChange={(e) => setKycNameInput(e.target.value)}
                placeholder="As shown on National ID / Passport"
                className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Linked Bank / Mobile Wallet Account Name</label>
              <input
                type="text"
                value={linkedNameInput}
                onChange={(e) => setLinkedNameInput(e.target.value)}
                placeholder="Must match KYC name strictly"
                className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
              />
            </div>
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-slate-400">
                KYC Status: <strong className="text-amber-300">{security?.kycStatus || 'UNVERIFIED'}</strong>
              </span>
              <span className={security?.nameMatched ? 'text-emerald-400 font-bold' : 'text-rose-300'}>
                {security?.nameMatched ? 'Name Matched' : 'Name Not Matched'}
              </span>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void handleSecurityAction(
                  {
                    action: 'update_profile',
                    antiPhishingCode: antiPhishingInput,
                    kycFullName: kycNameInput,
                    linkedAccountName: linkedNameInput,
                  },
                  'P2P security & KYC profile updated.'
                )
              }
              className="w-full py-2.5 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-xs font-extrabold cursor-pointer"
            >
              Save Security Profile
            </button>
          </div>
        </div>
      )}

      {/* Order Creation Modal */}
      {selectedAd && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center pt-14 px-4 pb-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-2xl bg-[#0F1014] border border-[#C5912C]/55 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  {selectedAd.side === 'SELL' ? 'Buy' : 'Sell'} {selectedAd.asset}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Price: <strong className="text-amber-300">{selectedAd.unitPrice} {selectedAd.fiatCurrency}</strong> · Advertiser: {selectedAd.ownerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAd(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                Amount in {selectedAd.fiatCurrency} ({selectedAd.minLimitFiat} – {selectedAd.maxLimitFiat})
              </label>
              <input
                type="number"
                value={orderFiatAmt}
                onChange={(e) => setOrderFiatAmt(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-sm font-mono text-white"
              />
              <div className="text-[11px] text-emerald-400 font-mono mt-1">
                You will {selectedAd.side === 'SELL' ? 'receive' : 'send'}: ~{selectedAd.unitPrice > 0 ? (Number(orderFiatAmt || 0) / selectedAd.unitPrice).toFixed(4) : '0'} {selectedAd.asset}
              </div>
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Payment Method</label>
              <select
                value={orderMethod}
                onChange={(e) => setOrderMethod(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
              >
                {selectedAd.paymentMethods.map((pm) => (
                  <option key={pm} value={pm}>{pm}</option>
                ))}
              </select>
            </div>

            {selectedAd.terms && (
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-[11px] text-slate-300">
                <strong className="text-slate-200 block mb-0.5">Merchant Terms:</strong>
                {selectedAd.terms}
              </div>
            )}

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handlePlaceOrder()}
                className={`flex-1 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                  selectedAd.side === 'SELL'
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'bg-rose-500 text-white hover:bg-rose-400'
                }`}
              >
                {busy === 'place_order' ? 'Locking Escrow...' : 'Confirm Order (Escrow Protected)'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedAd(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
