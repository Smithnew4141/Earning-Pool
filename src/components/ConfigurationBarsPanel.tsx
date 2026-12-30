import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Check,
  Coins,
  Copy,
  CreditCard,
  Database,
  ExternalLink,
  Flame,
  KeyRound,
  Link2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { PaymentMethodsConfigPanel } from './PaymentMethodsConfigPanel';
import { auth, db } from '../lib/firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import { adminExecutePrivacyErasure } from '../lib/ledgerEngine';
import { doc, updateDoc } from 'firebase/firestore';
import type {
  AdminAuditLog,
  CurrencyConfig,
  PaymentMethodConfig,
  PrivacyRequest,
  SlabConfig,
  SystemFlags,
} from '../types/platform';

interface ConfigurationBarsPanelProps {
  isAdmin: boolean;
  canEditConfig: boolean;
  adminEmailSessionActive: boolean;
  adminSessionToken: string | null;
  flags: SystemFlags;
  currencies: CurrencyConfig[];
  slabs: SlabConfig[];
  paymentConfigs: PaymentMethodConfig[];
  privacyReqs: PrivacyRequest[];
  auditLogs: AdminAuditLog[];
  onDeleteAuditLog?: (logId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onRefreshConfig: () => void;
  onSaveGlobalConfig: (patch: Partial<SystemFlags>) => Promise<void>;
  onToggleCurrency: (cur: CurrencyConfig, field: 'depositsEnabled' | 'withdrawalsEnabled') => Promise<void>;
  onOpenAuthModal?: (tab?: 'password' | 'phone') => void;
  onGoogleSignIn?: () => Promise<void>;
  onAdminSessionRotated?: (session: {
    token: string;
    expiresAtMs: number;
    user: { uid: string; email: string; displayName: string; role?: 'USER' | 'ADMIN'; provider: 'email' };
  }) => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

interface IntegrationStatus {
  spotApiConfigured: boolean;
  binancePayConfigured: boolean;
  smsWebhookConfigured: boolean;
  rateApiConfigured: boolean;
  rateCacheTtlMs?: number;
  emailOtpConfigured?: boolean;
  adminPasswordConfigured?: boolean;
  depositWebhookConfigured?: boolean;
  fairnessSecretConfigured?: boolean;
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
}

function ConfigBar({
  number,
  title,
  subtitle,
  icon,
  statusLabel,
  statusOk,
  envVars,
  webhookUrl,
  setupLinks,
  children,
}: {
  number: number;
  title: string;
  subtitle: string;
  icon: ReactNode;
  statusLabel: string;
  statusOk: boolean;
  envVars?: string[];
  webhookUrl?: { label: string; url: string; hint?: string };
  setupLinks?: Array<{ label: string; href: string }>;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (val: string) => {
    void navigator.clipboard?.writeText(val).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
      <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/50 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 text-amber-300 font-mono text-xs font-bold">
            {String(number).padStart(2, '0')}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              {icon}
              <span>{title}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
          </div>
        </div>
        <span
          className={`px-2.5 py-1 rounded-md font-mono text-[10px] font-bold border shrink-0 ${
            statusOk
              ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700'
              : 'bg-amber-950/80 text-amber-300 border-amber-700'
          }`}
        >
          {statusLabel}
        </span>
      </div>

      <div className="p-5 space-y-4 text-xs">
        {(envVars && envVars.length > 0) || (setupLinks && setupLinks.length > 0) ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {envVars?.map((v) => (
                <code
                  key={v}
                  className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 font-mono text-[10px] text-slate-300"
                >
                  {v}
                </code>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {setupLinks?.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 hover:border-amber-500/60 hover:text-amber-200 text-[11px] font-semibold text-slate-100 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  {link.label}
                </a>
              ))}
            </div>
          </div>
        ) : null}

        {webhookUrl && (
          <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold text-emerald-300">{webhookUrl.label}</div>
              <code className="block font-mono text-[11px] text-slate-200 break-all mt-0.5">{webhookUrl.url}</code>
              {webhookUrl.hint && <div className="text-[10px] text-slate-400 mt-0.5">{webhookUrl.hint}</div>}
            </div>
            <button
              type="button"
              onClick={() => handleCopy(webhookUrl.url)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-[11px] font-semibold text-white cursor-pointer shrink-0"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Copied' : 'Copy URL'}
            </button>
          </div>
        )}

        {children}
      </div>
    </section>
  );
}

export function ConfigurationBarsPanel({
  isAdmin,
  canEditConfig,
  adminEmailSessionActive,
  adminSessionToken,
  flags,
  currencies,
  slabs,
  paymentConfigs,
  privacyReqs,
  auditLogs,
  onDeleteAuditLog,
  onRefresh,
  onRefreshConfig,
  onSaveGlobalConfig,
  onToggleCurrency,
  onOpenAuthModal,
  onGoogleSignIn,
  onAdminSessionRotated,
  onNotify,
}: ConfigurationBarsPanelProps) {
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [rateInfo, setRateInfo] = useState<RateAdminInfo | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Rules & flags local inputs
  const [rakeBpsInput, setRakeBpsInput] = useState(String(flags.defaultRakeBps));
  const [timerSecInput, setTimerSecInput] = useState(String(flags.defaultTimerSeconds));
  const [refPoolsInput, setRefPoolsInput] = useState(String(flags.referralMinPools));
  const [restrictedText, setRestrictedText] = useState(flags.restrictedCountries.join(', '));

  // Binance receiving wallet
  const [binanceAddrInput, setBinanceAddrInput] = useState(flags.binanceUsdtAddress || '');
  const [binanceNetInput, setBinanceNetInput] = useState<'TRC20' | 'BEP20' | 'ERC20'>(
    flags.binanceUsdtNetwork || 'TRC20'
  );

  // Rate spread & override
  const [spreadInput, setSpreadInput] = useState('0');
  const [overrideCur, setOverrideCur] = useState('BDT');
  const [overrideVal, setOverrideVal] = useState('');

  // Server admin password change
  const [curAdminPw, setCurAdminPw] = useState('');
  const [newAdminPw, setNewAdminPw] = useState('');

  useEffect(() => {
    setRakeBpsInput(String(flags.defaultRakeBps));
    setTimerSecInput(String(flags.defaultTimerSeconds));
    setRefPoolsInput(String(flags.referralMinPools));
    setRestrictedText(flags.restrictedCountries.join(', '));
    setBinanceAddrInput(flags.binanceUsdtAddress || '');
    setBinanceNetInput(flags.binanceUsdtNetwork || 'TRC20');
  }, [flags]);

  const getAuthHeader = useCallback(async (): Promise<Record<string, string>> => {
    if (adminSessionToken) return { Authorization: `Bearer ${adminSessionToken}` };
    const fbTok = await auth.currentUser?.getIdToken().catch(() => '');
    if (fbTok) return { Authorization: `Bearer ${fbTok}` };
    return {};
  }, [adminSessionToken]);

  const loadBackendStatus = useCallback(async () => {
    try {
      const sRes = await fetch('/api/binance/status');
      if (sRes.ok) setStatus((await sRes.json()) as IntegrationStatus);
    } catch {
      // ignore transient error
    }
    const headers = await getAuthHeader();
    if (!headers.Authorization) return;
    try {
      const rRes = await fetch('/api/rates/admin', { headers });
      if (rRes.ok) {
        const info = (await rRes.json()) as RateAdminInfo;
        setRateInfo(info);
        setSpreadInput(String(info.spreadBps));
      }
    } catch {
      // ignore
    }
  }, [getAuthHeader]);

  useEffect(() => {
    void loadBackendStatus();
  }, [loadBackendStatus]);

  const handleSaveRules = async () => {
    setBusyId('rules');
    try {
      const restrictedCountries = restrictedText
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c.length >= 2 && c.length <= 4);
      await onSaveGlobalConfig({
        defaultRakeBps: Math.max(0, Math.min(2000, Math.round(Number(rakeBpsInput) || 500))),
        defaultTimerSeconds: Math.max(5, Math.min(300, Math.round(Number(timerSecInput) || 20))),
        referralMinPools: Math.max(0, Math.min(1000, Math.round(Number(refPoolsInput) || 3))),
        restrictedCountries,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveBinanceWallet = async () => {
    setBusyId('binance_wallet');
    try {
      await updateDoc(doc(db, 'systemFlags', 'global'), {
        binanceUsdtAddress: binanceAddrInput.trim().slice(0, 160),
        binanceUsdtNetwork: binanceNetInput,
        updatedAt: new Date().toISOString(),
      });
      onRefreshConfig();
      onNotify('ok', `Saved Binance USDT (${binanceNetInput}) receiving address.`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to save Binance wallet.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSpread = async () => {
    const spreadBps = Math.round(Number(spreadInput));
    if (!Number.isFinite(spreadBps) || spreadBps < -1000 || spreadBps > 1500) {
      onNotify('err', 'Spread must be between -1000 and 1500 bps.');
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
      onNotify('ok', `Updated conversion spread to ${(spreadBps / 100).toFixed(2)}%.`);
      await loadBackendStatus();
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
        onNotify('err', data.error || 'Could not save override.');
        return;
      }
      setOverrideVal('');
      onNotify('ok', clear ? `Cleared ${cur} manual rate override.` : `Set ${cur} = ${val} per USD.`);
      await loadBackendStatus();
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeAdminPassword = async () => {
    if (!adminSessionToken) {
      onNotify('err', 'Sign in with your server Admin password session first.');
      return;
    }
    if (newAdminPw.length < 8) {
      onNotify('err', 'New password must be at least 8 characters.');
      return;
    }
    setBusyId('admin_pw');
    try {
      const res = await fetch('/api/auth/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminSessionToken}`,
        },
        body: JSON.stringify({ currentPassword: curAdminPw, newPassword: newAdminPw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.user) {
        onNotify('err', data.error || 'Could not update password.');
        return;
      }
      onAdminSessionRotated?.({ token: data.token, expiresAtMs: data.expiresAtMs, user: data.user });
      setCurAdminPw('');
      setNewAdminPw('');
      onNotify('ok', 'Admin password updated.');
    } finally {
      setBusyId(null);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const smsWebhookUrl = `${origin}/api/webhooks/sms`;
  const binanceWebhookUrl = `${origin}/api/webhooks/binance-pay`;
  const depositWebhookUrl = `${origin}/api/deposit/verify-webhook`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-xl px-5 py-3.5">
        <div>
          <h2 className="text-base font-semibold text-white">Platform Configuration Bars</h2>
          <p className="text-xs text-slate-400">
            Every integration, rule, secret, and payment setup lives in its own separated bar with direct official setup links and callback URLs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void Promise.all([loadBackendStatus(), onRefresh()])}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Status
        </button>
      </div>

      {/* BAR 01: Firebase Connection & Auth */}
      <ConfigBar
        number={1}
        title="Firebase Connection & Authentication"
        subtitle="Project, Firestore Enterprise database, and OAuth / Email auth provider configuration."
        icon={<Flame className="w-4 h-4 text-orange-400" />}
        statusLabel={isAdmin || adminEmailSessionActive ? 'CONNECTED' : 'CHECK AUTH'}
        statusOk={Boolean(firebaseConfig.projectId)}
        envVars={[`PROJECT: ${firebaseConfig.projectId}`, `DB: ${firebaseConfig.firestoreDatabaseId}`]}
        setupLinks={[
          { label: 'Firebase Console', href: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/overview` },
          { label: 'Firestore Data', href: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data` },
          { label: 'Auth Providers', href: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers` },
        ]}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="font-mono text-[11px] text-slate-300">
            Auth Domain: <span className="text-white">{firebaseConfig.authDomain}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {onGoogleSignIn && (
              <button
                type="button"
                onClick={() => void onGoogleSignIn()}
                className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-white font-semibold cursor-pointer"
              >
                Connect Google Admin
              </button>
            )}
            {onOpenAuthModal && (
              <button
                type="button"
                onClick={() => onOpenAuthModal('password')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-white font-semibold cursor-pointer"
              >
                Email / Phone Auth
              </button>
            )}
          </div>
        </div>
      </ConfigBar>

      {/* BAR 02: Server Admin Password & Session Security */}
      <ConfigBar
        number={2}
        title="Server Admin Password & Session Security"
        subtitle="Protect server-side admin routes with HMAC session signing and rotating password credentials."
        icon={<KeyRound className="w-4 h-4 text-sky-400" />}
        statusLabel={status?.jwtSecretConfigured ? 'READY' : 'SETUP NEEDED'}
        statusOk={Boolean(status?.jwtSecretConfigured)}
        envVars={['ADMIN_EMAIL', 'ADMIN_PASSWORD', 'AUTH_SESSION_SECRET', 'JWT_SECRET']}
        setupLinks={[
          { label: 'OWASP Session Guide', href: 'https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html' },
        ]}
      >
        {adminEmailSessionActive && adminSessionToken ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <input
              type="password"
              value={curAdminPw}
              onChange={(e) => setCurAdminPw(e.target.value)}
              placeholder="Current admin password"
              className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
            />
            <input
              type="password"
              value={newAdminPw}
              onChange={(e) => setNewAdminPw(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
            />
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void handleChangeAdminPassword()}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              Update Admin Password
            </button>
          </div>
        ) : (
          <div className="text-[11px] text-slate-400">
            Configure <code className="text-slate-200">ADMIN_EMAIL</code> / <code className="text-slate-200">ADMIN_PASSWORD</code> in server secrets. Sign in via server admin password to rotate password here.
          </div>
        )}
      </ConfigBar>

      {/* BAR 03: Platform Rules, Draw Timer, Global Switches & Geo-Fencing */}
      <ConfigBar
        number={3}
        title="Platform Rules, Switches & Geo-Fencing"
        subtitle="Global kill switches, default house rake, countdown timer, referral unlock threshold, and blocked country codes."
        icon={<Sliders className="w-4 h-4 text-emerald-400" />}
        statusLabel={flags.maintenanceMode ? 'MAINTENANCE' : 'ACTIVE'}
        statusOk={!flags.maintenanceMode}
        setupLinks={[
          { label: 'ISO Country Codes', href: 'https://www.iso.org/iso-3166-country-codes.html' },
        ]}
      >
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['depositsEnabled', 'Deposits'],
              ['withdrawalsEnabled', 'Withdrawals'],
              ['poolSpawningEnabled', 'Pool Spawning'],
              ['maintenanceMode', 'Maintenance Mode'],
            ] as const
          ).map(([key, label]) => {
            const val = flags[key];
            const isDanger = key === 'maintenanceMode' ? val : !val;
            return (
              <button
                key={key}
                type="button"
                disabled={!canEditConfig}
                onClick={() => void onSaveGlobalConfig({ [key]: !val })}
                className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer disabled:opacity-50 ${
                  isDanger
                    ? 'bg-red-950/80 text-red-200 border-red-700'
                    : 'bg-emerald-950/80 text-emerald-200 border-emerald-700'
                }`}
              >
                {label}: {val ? 'ON' : 'OFF'}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Default Rake (bps)</label>
            <input
              type="number"
              value={rakeBpsInput}
              onChange={(e) => setRakeBpsInput(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Draw Timer (sec)</label>
            <input
              type="number"
              value={timerSecInput}
              onChange={(e) => setTimerSecInput(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Ref Unlock Min Pools</label>
            <input
              type="number"
              value={refPoolsInput}
              onChange={(e) => setRefPoolsInput(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Blocked Countries (CSV)</label>
            <input
              type="text"
              value={restrictedText}
              onChange={(e) => setRestrictedText(e.target.value)}
              placeholder="e.g. KP, IR"
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono uppercase"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            disabled={!canEditConfig || busyId !== null}
            onClick={() => void handleSaveRules()}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            Save Platform Rules
          </button>
        </div>
      </ConfigBar>

      {/* BAR 04: Binance Spot API */}
      <ConfigBar
        number={4}
        title="Binance Spot API (Deposit TxID Verification)"
        subtitle="Read-only API credentials used to verify incoming crypto deposits and pull recent deposit history."
        icon={<Coins className="w-4 h-4 text-amber-400" />}
        statusLabel={status?.spotApiConfigured ? 'READY' : 'SETUP NEEDED'}
        statusOk={Boolean(status?.spotApiConfigured)}
        envVars={['BINANCE_API_KEY', 'BINANCE_API_SECRET', 'BINANCE_API_BASE_URL']}
        setupLinks={[
          { label: 'Binance API Management', href: 'https://www.binance.com/en/my/settings/api-management' },
          { label: 'Spot API Docs', href: 'https://developers.binance.com/docs/binance-spot-api-docs/rest-api' },
        ]}
      />

      {/* BAR 05: Binance Pay Merchant & USDT Receiving Wallet */}
      <ConfigBar
        number={5}
        title="Binance Pay Merchant & USDT Receiving Wallet"
        subtitle="Automated Binance Pay merchant webhook verification plus direct USDT receiving wallet displayed to users."
        icon={<Wallet className="w-4 h-4 text-amber-300" />}
        statusLabel={status?.binancePayConfigured ? 'READY' : flags.binanceUsdtAddress ? 'WALLET SET' : 'SETUP NEEDED'}
        statusOk={Boolean(status?.binancePayConfigured || flags.binanceUsdtAddress)}
        envVars={['BINANCE_PAY_API_KEY', 'BINANCE_PAY_SECRET_KEY', 'BINANCE_PAY_CERT_SN', 'BINANCE_PAY_BASE_URL']}
        webhookUrl={{
          label: 'Binance Pay Callback Webhook (HMAC-SHA512 Verified)',
          url: binanceWebhookUrl,
        }}
        setupLinks={[
          { label: 'Binance Pay Merchant Portal', href: 'https://merchant.binance.com/' },
          { label: 'Pay API Docs', href: 'https://developers.binance.com/docs/binance-pay/introduction' },
        ]}
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <select
            value={binanceNetInput}
            onChange={(e) => setBinanceNetInput(e.target.value as 'TRC20' | 'BEP20' | 'ERC20')}
            className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-semibold"
          >
            <option value="TRC20">TRC20 (Tron)</option>
            <option value="BEP20">BEP20 (BSC)</option>
            <option value="ERC20">ERC20 (Ethereum)</option>
          </select>
          <input
            type="text"
            value={binanceAddrInput}
            onChange={(e) => setBinanceAddrInput(e.target.value)}
            placeholder="Receiving USDT Wallet Address"
            className="md:col-span-2 px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
          />
          <button
            type="button"
            disabled={!canEditConfig || busyId !== null}
            onClick={() => void handleSaveBinanceWallet()}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
          >
            Save USDT Wallet
          </button>
        </div>
      </ConfigBar>

      {/* BAR 06: Android SMS Forwarder Webhook */}
      <ConfigBar
        number={6}
        title="Android SMS Forwarder Webhook"
        subtitle="Automatically parse mobile banking SMS receipts (bKash, Nagad, Rocket, UPI) for instant TrxID matching."
        icon={<Smartphone className="w-4 h-4 text-emerald-300" />}
        statusLabel={status?.smsWebhookConfigured ? 'READY' : 'SETUP NEEDED'}
        statusOk={Boolean(status?.smsWebhookConfigured)}
        envVars={['SMS_WEBHOOK_SECRET']}
        webhookUrl={{
          label: 'SMS Webhook Endpoint',
          url: smsWebhookUrl,
          hint: 'POST JSON { "message": "raw sms text" } with header x-webhook-secret: <SMS_WEBHOOK_SECRET>',
        }}
        setupLinks={[
          { label: 'SMS Forwarder Guide (MacroDroid)', href: 'https://www.macrodroid.com/' },
          { label: 'Tasker Docs', href: 'https://tasker.joaoapps.com/userguide/en/' },
        ]}
      />

      {/* BAR 07: Exchange Rate API, Spread & Manual Overrides */}
      <ConfigBar
        number={7}
        title="Exchange Rate API, Spread & Overrides"
        subtitle={`Live FX conversion cache for 184+ currencies. Source: ${rateInfo?.source || 'loading...'} · TTL: ${Math.round(((rateInfo?.cacheTtlMs ?? status?.rateCacheTtlMs ?? 45000) / 1000))}s.`}
        icon={<Link2 className="w-4 h-4 text-sky-300" />}
        statusLabel={status?.rateApiConfigured ? 'CUSTOM API' : 'PUBLIC FALLBACK'}
        statusOk={true}
        envVars={['RATE_API_URL', 'RATE_API_KEY', 'RATE_API_SECRET', 'RATE_CACHE_TTL_MS']}
        setupLinks={[
          { label: 'Open Exchange Rates', href: 'https://openexchangerates.org/signup' },
          { label: 'ExchangeRate-API', href: 'https://www.exchangerate-api.com/' },
        ]}
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="flex gap-2">
            <input
              type="number"
              value={spreadInput}
              onChange={(e) => setSpreadInput(e.target.value)}
              min={-1000}
              max={1500}
              placeholder="Spread bps (100 = 1%)"
              className="flex-1 px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
            />
            <button
              type="button"
              disabled={!canEditConfig || busyId !== null}
              onClick={() => void handleSaveSpread()}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              Save Spread
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={overrideCur}
              onChange={(e) => setOverrideCur(e.target.value.toUpperCase())}
              maxLength={6}
              placeholder="BDT"
              className="w-20 px-2.5 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono uppercase"
            />
            <input
              type="number"
              step="any"
              value={overrideVal}
              onChange={(e) => setOverrideVal(e.target.value)}
              placeholder="Rate per 1 USD"
              className="flex-1 px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
            />
            <button
              type="button"
              disabled={!canEditConfig || busyId !== null}
              onClick={() => void handleSaveOverride(false)}
              className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
            >
              Set
            </button>
            <button
              type="button"
              disabled={!canEditConfig || busyId !== null}
              onClick={() => void handleSaveOverride(true)}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer disabled:opacity-50"
            >
              Clear
            </button>
          </div>
        </div>
        {rateInfo && Object.keys(rateInfo.overrides).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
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
      </ConfigBar>

      {/* BAR 08: Email OTP / Resend Credentials */}
      <ConfigBar
        number={8}
        title="Email OTP & Transactional Mail (Resend)"
        subtitle="Configure sender domain and API key for Email OTP verification and notifications."
        icon={<Mail className="w-4 h-4 text-pink-300" />}
        statusLabel={status?.emailOtpConfigured ? 'READY' : 'SETUP NEEDED'}
        statusOk={Boolean(status?.emailOtpConfigured)}
        envVars={['RESEND_API_KEY', 'AUTH_FROM_EMAIL']}
        setupLinks={[
          { label: 'Resend API Keys', href: 'https://resend.com/api-keys' },
          { label: 'Verify Sending Domain', href: 'https://resend.com/domains' },
        ]}
      />

      {/* BAR 09: Storage, Deposit Webhook, Fairness & Database Secrets */}
      <ConfigBar
        number={9}
        title="Object Storage, Deposit Webhook & Fairness Secrets"
        subtitle="Receipt screenshot bucket credentials, HMAC deposit webhook secret, CSPRNG fairness seed key, and external DB URL."
        icon={<Database className="w-4 h-4 text-purple-300" />}
        statusLabel={
          status?.storageConfigured && status?.depositWebhookConfigured && status?.fairnessSecretConfigured
            ? 'READY'
            : 'CHECK SECRETS'
        }
        statusOk={Boolean(status?.depositWebhookConfigured || status?.fairnessSecretConfigured)}
        envVars={[
          'STORAGE_BUCKET_NAME',
          'STORAGE_ACCESS_KEY',
          'STORAGE_SECRET_KEY',
          'DEPOSIT_WEBHOOK_SECRET',
          'FAIRNESS_SECRET',
          'DATABASE_URL',
        ]}
        webhookUrl={{
          label: 'Deposit HMAC Verification Webhook',
          url: depositWebhookUrl,
        }}
        setupLinks={[
          { label: 'Cloud Storage Console', href: `https://console.cloud.google.com/storage/browser?project=${firebaseConfig.projectId}` },
          { label: 'Secret Manager', href: `https://console.cloud.google.com/security/secret-manager?project=${firebaseConfig.projectId}` },
        ]}
      />

      {/* BAR 10: Global 184-Currency Receiving & Sending Payment Methods */}
      <ConfigBar
        number={10}
        title="Global 184-Currency Receiving & Sending Methods"
        subtitle="Configure merchant receiving accounts and payout routing across Mobile Banking, Bank & Card, E-Wallets, and Crypto."
        icon={<CreditCard className="w-4 h-4 text-emerald-400" />}
        statusLabel={`${paymentConfigs.length} RULES`}
        statusOk={paymentConfigs.length > 0}
        setupLinks={[
          { label: 'Wise Business', href: 'https://wise.com/business/' },
          { label: 'PayPal Developer', href: 'https://developer.paypal.com/dashboard/' },
          { label: 'Stripe Dashboard', href: 'https://dashboard.stripe.com/apikeys' },
        ]}
      >
        <PaymentMethodsConfigPanel
          isAdmin={canEditConfig}
          configs={paymentConfigs}
          onChanged={onRefresh}
          onNotify={onNotify}
        />
      </ConfigBar>

      {/* BAR 11: Currency Limits, Fees & Slab Overview */}
      <ConfigBar
        number={11}
        title="Currency Limits, Fees & Slab Matrix"
        subtitle={`Enable/disable deposits & withdrawals per ledger currency. Active slab matrix: ${slabs.length} configured pool slabs.`}
        icon={<Coins className="w-4 h-4 text-sky-400" />}
        statusLabel={`${currencies.length} CURRENCIES`}
        statusOk={currencies.length > 0}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-3 py-2">Currency</th>
                <th className="px-3 py-2 text-right">Fee (bps)</th>
                <th className="px-3 py-2 text-right">Slabs</th>
                <th className="px-3 py-2 text-center">Deposits</th>
                <th className="px-3 py-2 text-center">Withdrawals</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {currencies.map((c) => {
                const count = slabs.filter((s) => s.currency === c.code).length;
                return (
                  <tr key={c.code}>
                    <td className="px-3 py-2 font-mono font-bold text-white">
                      {c.symbol} {c.code}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-300">{c.platformFeeBps}</td>
                    <td className="px-3 py-2 text-right font-mono text-slate-400">{count}</td>
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        disabled={!canEditConfig}
                        onClick={() => void onToggleCurrency(c, 'depositsEnabled')}
                        className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                          c.depositsEnabled ? 'bg-emerald-950 text-emerald-300' : 'bg-red-950 text-red-300'
                        }`}
                      >
                        {c.depositsEnabled ? 'ON' : 'OFF'}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        disabled={!canEditConfig}
                        onClick={() => void onToggleCurrency(c, 'withdrawalsEnabled')}
                        className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                          c.withdrawalsEnabled ? 'bg-emerald-950 text-emerald-300' : 'bg-red-950 text-red-300'
                        }`}
                      >
                        {c.withdrawalsEnabled ? 'ON' : 'OFF'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ConfigBar>

      {/* BAR 12: Privacy / PII Erasure Queue & Immutable Audit Trail */}
      <ConfigBar
        number={12}
        title="Privacy / PII Erasure Queue & Audit Trail"
        subtitle="Execute GDPR/CCPA erasure requests while preserving immutable financial ledger history, and inspect admin audit logs."
        icon={<ShieldCheck className="w-4 h-4 text-emerald-300" />}
        statusLabel={`${auditLogs.length} LOGS`}
        statusOk={true}
      >
        <div className="space-y-4">
          {privacyReqs.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">Pending Privacy Requests</div>
              {privacyReqs.map((r) => (
                <div
                  key={r.reqId}
                  className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-lg p-2.5"
                >
                  <div>
                    <span className="font-mono text-amber-300">{r.requestType}</span> · {r.uid} · {r.note}
                  </div>
                  {r.status === 'PENDING' && isAdmin ? (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={async () => {
                        setBusyId(r.reqId);
                        try {
                          await adminExecutePrivacyErasure(r);
                          await onRefresh();
                          onNotify('ok', `Completed ${r.requestType} for ${r.uid}.`);
                        } catch (e) {
                          onNotify('err', e instanceof Error ? e.message : 'Failed to execute privacy request.');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="px-2.5 py-1 rounded bg-red-800 hover:bg-red-700 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Execute
                    </button>
                  ) : (
                    <span className="font-mono text-[10px] text-emerald-400">{r.status}</span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-950/60">
            {auditLogs.length === 0 ? (
              <div className="p-3 text-slate-500">No audit entries yet.</div>
            ) : (
              auditLogs.slice(0, 30).map((a) => (
                <div key={a.logId} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-amber-300 font-semibold">{a.action}</span>{' '}
                    <span className="text-slate-300">{a.summary}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="font-mono text-[10px] text-slate-500 whitespace-nowrap">
                      {new Date(a.createdAt).toLocaleString()}
                    </div>
                    {isAdmin && onDeleteAuditLog && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await onDeleteAuditLog(a.logId);
                          } catch (e) {
                            onNotify('err', e instanceof Error ? e.message : 'Failed to delete audit log.');
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-rose-950/70 hover:bg-rose-900 border border-rose-800 text-[10px] font-semibold text-rose-200 cursor-pointer"
                        title="Delete audit log (Admin only)"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </ConfigBar>
    </div>
  );
}
