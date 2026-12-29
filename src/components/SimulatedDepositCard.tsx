import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Send, Sparkles, UserCheck } from 'lucide-react';
import { SearchableSelect, type SearchableOption } from './SearchableSelect';
import { formatMinor } from '../lib/config';
import {
  BANK_AND_CARD_METHODS,
  convertBetweenCurrencies,
  CRYPTO_NETWORKS,
  CRYPTO_TOKENS,
  EWALLET_GAMING_METHODS,
  getWalletLedgerCurrencyFor,
  getWorldCurrency,
  GLOBAL_MOBILE_BANKING,
  WORLD_CURRENCIES,
  type CryptoToken,
  type PaymentCategoryKey,
} from '../lib/globalPayments';
import { adminCreateSimulatedDeposit, generateRealisticFakeTrxId } from '../lib/ledgerEngine';
import type { CurrencyCode, UserProfile } from '../types/platform';

interface SimulatedDepositCardProps {
  users: UserProfile[];
  preselectedUserId?: string;
  canWrite: boolean;
  onCreated: () => Promise<void>;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

const CATEGORY_LABELS: Record<PaymentCategoryKey, string> = {
  MOBILE_BANKING: 'Mobile Banking',
  BANK_AND_CARD: 'Bank & Card',
  EWALLET: 'E-Wallet / Pay',
  CRYPTO: 'Crypto',
};

export function SimulatedDepositCard({
  users,
  preselectedUserId,
  canWrite,
  onCreated,
  onNotify,
}: SimulatedDepositCardProps) {
  const sortedUsers = useMemo(() => {
    return [...users]
      .filter((u) => u.status !== 'ERASED')
      .sort((a, b) => {
        const aSys = a.isSystemAccount ? 0 : 1;
        const bSys = b.isSystemAccount ? 0 : 1;
        if (aSys !== bSys) return aSys - bSys;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [users]);

  const [selectedUid, setSelectedUid] = useState<string>(preselectedUserId || sortedUsers[0]?.uid || '');
  const [category, setCategory] = useState<PaymentCategoryKey>('MOBILE_BANKING');
  const [paymentCurrency, setPaymentCurrency] = useState<string>('BDT');
  const [providerId, setProviderId] = useState<string>('bKash');
  const [cryptoToken, setCryptoToken] = useState<CryptoToken>('USDT');
  const [cryptoNetwork, setCryptoNetwork] = useState<string>('TRC20');
  const [amountLocal, setAmountLocal] = useState<string>('5000');
  const [senderRef, setSenderRef] = useState<string>('');
  const [trxId, setTrxId] = useState<string>(() =>
    generateRealisticFakeTrxId('bKash', 'MOBILE_BANKING')
  );
  const [note, setNote] = useState<string>('');
  const [mode, setMode] = useState<'AUTO_APPROVE' | 'PENDING'>('AUTO_APPROVE');
  const [ratesPerUsd, setRatesPerUsd] = useState<Record<string, number>>({});
  const [rateSource, setRateSource] = useState<string>('fallback');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (preselectedUserId) {
      setSelectedUid(preselectedUserId);
    } else if (!selectedUid && sortedUsers.length > 0) {
      setSelectedUid(sortedUsers[0].uid);
    }
  }, [preselectedUserId, sortedUsers, selectedUid]);

  useEffect(() => {
    let active = true;
    fetch('/api/market/usdt-rates')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.rates && typeof data.rates === 'object') {
          setRatesPerUsd(data.rates as Record<string, number>);
          setRateSource(String(data.source || 'live'));
        }
      })
      .catch(() => {
        // fallback rates will apply
      });
    return () => {
      active = false;
    };
  }, []);

  const targetUser = useMemo(
    () => sortedUsers.find((u) => u.uid === selectedUid) || null,
    [sortedUsers, selectedUid]
  );

  const userOptions: SearchableOption[] = useMemo(
    () =>
      sortedUsers.map((u) => ({
        value: u.uid,
        badge: u.isSystemAccount
          ? u.systemAccountStatus === 'APPROVED'
            ? 'SYS✓'
            : 'SYS'
          : u.role === 'USER'
            ? 'USR'
            : u.role.slice(0, 3),
        label: u.displayName,
        sublabel: `${u.uid}${u.accountId ? ` · ID: ${u.accountId}` : ''}`,
      })),
    [sortedUsers]
  );

  const currencyOptions: SearchableOption[] = useMemo(
    () =>
      WORLD_CURRENCIES.map((c) => ({
        value: c.code,
        badge: c.symbol,
        label: `${c.code} — ${c.name}`,
        sublabel: `${c.country} · ${c.region}`,
      })),
    []
  );

  const providerOptions: SearchableOption[] = useMemo(() => {
    if (category === 'CRYPTO') {
      return CRYPTO_TOKENS.map((t) => ({
        value: t,
        badge: t,
        label: `${t} (${cryptoNetwork})`,
        sublabel: 'Simulated on-chain deposit',
      }));
    }
    const list =
      category === 'MOBILE_BANKING'
        ? GLOBAL_MOBILE_BANKING
        : category === 'BANK_AND_CARD'
          ? BANK_AND_CARD_METHODS
          : EWALLET_GAMING_METHODS;
    return list.map((p) => ({
      value: p.id,
      badge: p.region.slice(0, 3).toUpperCase(),
      label: p.label,
      sublabel: p.country,
    }));
  }, [category, cryptoNetwork]);

  const effectivePaymentCurrency = category === 'CRYPTO' ? cryptoToken : paymentCurrency;
  const effectiveProvider = category === 'CRYPTO' ? `${cryptoToken} (${cryptoNetwork})` : providerId;
  const ledgerCurrency: CurrencyCode = getWalletLedgerCurrencyFor(effectivePaymentCurrency);

  const numericLocal = Number(amountLocal);
  const effectiveRatePerUsd = useMemo(() => {
    const r = ratesPerUsd[effectivePaymentCurrency.toUpperCase()];
    return r && r > 0 ? r : getWorldCurrency(effectivePaymentCurrency).fallbackRatePerUsd;
  }, [ratesPerUsd, effectivePaymentCurrency]);

  const expectedCreditMajor = useMemo(() => {
    if (!Number.isFinite(numericLocal) || numericLocal <= 0) return 0;
    return convertBetweenCurrencies(numericLocal, effectivePaymentCurrency, ledgerCurrency, ratesPerUsd);
  }, [numericLocal, effectivePaymentCurrency, ledgerCurrency, ratesPerUsd]);

  const expectedCreditMinor = Math.max(0, Math.round(expectedCreditMajor * 100));

  const rerollTrxId = (nextProvider = effectiveProvider, nextCat = category, nextNet = cryptoNetwork) => {
    setTrxId(generateRealisticFakeTrxId(nextProvider, nextCat, nextNet));
  };

  const handleCategoryChange = (next: PaymentCategoryKey) => {
    setCategory(next);
    if (next === 'MOBILE_BANKING') {
      setProviderId('bKash');
      setPaymentCurrency('BDT');
      rerollTrxId('bKash', next, '');
    } else if (next === 'BANK_AND_CARD') {
      setProviderId('Wire Transfer (SWIFT)');
      setPaymentCurrency('USD');
      rerollTrxId('Wire Transfer (SWIFT)', next, '');
    } else if (next === 'EWALLET') {
      setProviderId('PayPal');
      setPaymentCurrency('USD');
      rerollTrxId('PayPal', next, '');
    } else {
      setCryptoToken('USDT');
      setCryptoNetwork('TRC20');
      rerollTrxId('USDT', next, 'TRC20');
    }
  };

  const handleSubmit = async () => {
    if (!canWrite) {
      onNotify('err', 'Deposit maintenance permission required.');
      return;
    }
    if (!selectedUid) {
      onNotify('err', 'Select a target user or System Account first.');
      return;
    }
    if (!Number.isFinite(numericLocal) || numericLocal <= 0 || expectedCreditMinor <= 0) {
      onNotify('err', 'Enter a positive local deposit amount.');
      return;
    }
    setBusy(true);
    try {
      const result = await adminCreateSimulatedDeposit({
        userId: selectedUid,
        isSystemAccount: Boolean(targetUser?.isSystemAccount),
        ledgerCurrency,
        paymentCurrency: effectivePaymentCurrency,
        amountLocal: numericLocal,
        rateSnapshot: effectiveRatePerUsd,
        expectedCreditMinor,
        paymentCategory: category,
        paymentMethod: effectiveProvider,
        cryptoNetwork: category === 'CRYPTO' ? cryptoNetwork : undefined,
        senderNumber: senderRef || undefined,
        trxId,
        autoApprove: mode === 'AUTO_APPROVE',
        note: note || undefined,
      });
      await onCreated();
      rerollTrxId();
      setNote('');
      onNotify(
        'ok',
        result.status === 'APPROVED'
          ? `Simulated deposit APPROVED! TrxID: ${result.trxId} · Credited ${formatMinor(expectedCreditMinor, ledgerCurrency)}.`
          : `Simulated deposit QUEUED (PENDING)! TrxID: ${result.trxId} · Order: ${result.orderId}.`
      );
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to create simulated deposit.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-slate-900 border border-amber-500/35 rounded-xl p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Simulated Deposit Generator (Fake / System User Accounts)</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Create realistic simulated deposits through any platform (Mobile Banking, Bank &amp; Card, E-Wallet, Crypto) with a unique fake Transaction ID, TrxClaim lock, and audit tag (<span className="font-mono text-amber-300">SIMULATED_SYSTEM</span>).
          </p>
        </div>
        <span className="px-2.5 py-1 rounded bg-amber-950/70 border border-amber-700/70 font-mono text-[10px] font-bold text-amber-300 uppercase">
          Rate: {rateSource}
        </span>
      </div>

      {sortedUsers.length === 0 ? (
        <div className="p-4 rounded-lg border border-dashed border-slate-700 text-xs text-slate-400">
          No active users loaded yet. Create a fake / System User Account from the <strong>Users &amp; Credits</strong> menu first.
        </div>
      ) : (
        <div className="space-y-4 text-xs">
          {/* Category tabs */}
          <div className="flex flex-wrap gap-2">
            {(Object.keys(CATEGORY_LABELS) as PaymentCategoryKey[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleCategoryChange(cat)}
                className={`px-3 py-1.5 rounded-lg font-semibold border transition-colors cursor-pointer ${
                  category === cat
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Target Account</label>
              <SearchableSelect
                value={selectedUid}
                options={userOptions}
                onChange={setSelectedUid}
                placeholder="Choose user..."
                searchPlaceholder="Search name or UID..."
                dropdownTitle="Select Account"
              />
              {targetUser && (
                <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                  <UserCheck className="w-3 h-3 text-emerald-400" />
                  <span className={targetUser.isSystemAccount ? 'text-amber-300 font-semibold' : 'text-slate-400'}>
                    {targetUser.isSystemAccount
                      ? `System User (${targetUser.systemAccountStatus || 'PENDING'})`
                      : 'Standard User Account'}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                {category === 'CRYPTO' ? 'Crypto Token' : 'Payment Platform'}
              </label>
              <SearchableSelect
                value={category === 'CRYPTO' ? cryptoToken : providerId}
                options={providerOptions}
                onChange={(val) => {
                  if (category === 'CRYPTO') {
                    const tok = val as CryptoToken;
                    setCryptoToken(tok);
                    const matchNet = CRYPTO_NETWORKS.find((n) => n.tokens.includes(tok));
                    const netId = matchNet?.id || 'TRC20';
                    setCryptoNetwork(netId);
                    rerollTrxId(tok, 'CRYPTO', netId);
                  } else {
                    setProviderId(val);
                    rerollTrxId(val, category, '');
                  }
                }}
                placeholder="Select platform..."
                searchPlaceholder="Search bKash, UPI, PayPal, Pix..."
                dropdownTitle={CATEGORY_LABELS[category]}
              />
            </div>

            {category === 'CRYPTO' ? (
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Network</label>
                <select
                  value={cryptoNetwork}
                  onChange={(e) => {
                    const nextNet = e.target.value;
                    setCryptoNetwork(nextNet);
                    rerollTrxId(cryptoToken, 'CRYPTO', nextNet);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white font-semibold"
                >
                  {CRYPTO_NETWORKS.filter((n) => n.tokens.includes(cryptoToken)).map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Payment Currency (184+)</label>
                <SearchableSelect
                  value={paymentCurrency}
                  options={currencyOptions}
                  onChange={setPaymentCurrency}
                  placeholder="Currency..."
                  searchPlaceholder="Search USD, BDT, INR, EUR..."
                  dropdownTitle="Select Currency"
                />
              </div>
            )}

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                Amount ({effectivePaymentCurrency})
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={amountLocal}
                onChange={(e) => setAmountLocal(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Fake Transaction ID (TrxID)</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={trxId}
                  onChange={(e) => setTrxId(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                  className="flex-1 min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-amber-300 font-mono font-bold uppercase"
                />
                <button
                  type="button"
                  onClick={() => rerollTrxId()}
                  title="Generate new fake TrxID"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Sender Number / Wallet Ref (optional)</label>
              <input
                type="text"
                value={senderRef}
                onChange={(e) => setSenderRef(e.target.value)}
                placeholder={category === 'CRYPTO' ? 'Auto-generated 0x/T...' : 'Auto-generated phone/ref'}
                className="w-full min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
              />
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Settlement Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as 'AUTO_APPROVE' | 'PENDING')}
                className="w-full min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white font-semibold"
              >
                <option value="AUTO_APPROVE">Auto-Approve &amp; Credit Wallet Immediately</option>
                <option value="PENDING">Create as PENDING (Deposit Review Queue)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <div className="space-y-0.5">
              <div className="text-xs text-slate-300">
                Estimated Credit:{' '}
                <span className="font-mono font-bold text-emerald-400">
                  {formatMinor(expectedCreditMinor, ledgerCurrency)}
                </span>{' '}
                <span className="text-slate-500 font-mono text-[10px]">
                  (1 USD = {effectiveRatePerUsd.toFixed(4)} {effectivePaymentCurrency} → Wallet: {ledgerCurrency})
                </span>
              </div>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional audit note..."
                className="w-full sm:w-80 px-2.5 py-1 text-[11px] bg-slate-950 border border-slate-800 rounded text-slate-200 mt-1"
              />
            </div>

            <button
              type="button"
              disabled={busy || !canWrite || !selectedUid || expectedCreditMinor <= 0}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {busy
                ? 'Creating...'
                : mode === 'AUTO_APPROVE'
                  ? 'Generate & Credit Deposit'
                  : 'Queue Simulated Deposit'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
