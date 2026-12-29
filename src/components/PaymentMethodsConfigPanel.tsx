import { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { SearchableSelect, type SearchableOption } from './SearchableSelect';
import {
  BANK_AND_CARD_METHODS,
  CRYPTO_NETWORKS,
  CRYPTO_TOKENS,
  EWALLET_GAMING_METHODS,
  GLOBAL_MOBILE_BANKING,
  WORLD_CURRENCIES,
  type PaymentCategoryKey,
} from '../lib/globalPayments';
import { adminDeletePaymentMethodConfig, adminSavePaymentMethodConfig } from '../lib/ledgerEngine';
import type { PaymentMethodConfig } from '../types/platform';

interface PaymentMethodsConfigPanelProps {
  isAdmin: boolean;
  configs: PaymentMethodConfig[];
  onChanged: () => Promise<void>;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

const CATEGORY_LABELS: Record<PaymentCategoryKey, string> = {
  MOBILE_BANKING: 'Mobile Banking',
  BANK_AND_CARD: 'Bank & Card',
  EWALLET: 'E-Wallet / Pay',
  CRYPTO: 'Crypto',
};

export function PaymentMethodsConfigPanel({
  isAdmin,
  configs,
  onChanged,
  onNotify,
}: PaymentMethodsConfigPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [currencyCode, setCurrencyCode] = useState<string>('GLOBAL');
  const [category, setCategory] = useState<PaymentCategoryKey>('MOBILE_BANKING');
  const [providerId, setProviderId] = useState<string>('bKash');
  const [displayName, setDisplayName] = useState<string>('');
  const [direction, setDirection] = useState<'BOTH' | 'DEPOSIT' | 'WITHDRAW'>('BOTH');
  const [receivingAccount, setReceivingAccount] = useState<string>('');
  const [network, setNetwork] = useState<string>('TRC20');
  const [instructions, setInstructions] = useState<string>('');
  const [minAmount, setMinAmount] = useState<string>('');
  const [maxAmount, setMaxAmount] = useState<string>('');
  const [enabled, setEnabled] = useState<boolean>(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [filterText, setFilterText] = useState<string>('');

  const currencyOptions: SearchableOption[] = useMemo(
    () => [
      {
        value: 'GLOBAL',
        badge: 'ALL',
        label: 'GLOBAL (Default for all 184 currencies)',
        sublabel: 'Used when no currency-specific override exists',
      },
      ...WORLD_CURRENCIES.map((c) => ({
        value: c.code,
        badge: c.symbol,
        label: `${c.code} — ${c.name}`,
        sublabel: `${c.country} · ${c.region}`,
      })),
    ],
    []
  );

  const providerOptions: SearchableOption[] = useMemo(() => {
    if (category === 'CRYPTO') {
      const combos: SearchableOption[] = [
        { value: 'DEFAULT', badge: 'ALL', label: 'DEFAULT (All Crypto)' },
        ...CRYPTO_TOKENS.map((t) => ({ value: t, badge: t, label: `${t} (Any network)` })),
      ];
      for (const n of CRYPTO_NETWORKS) {
        for (const t of n.tokens) {
          combos.push({ value: `${t}-${n.id}`, badge: n.id, label: `${t} on ${n.label}` });
        }
      }
      return combos;
    }
    const list =
      category === 'MOBILE_BANKING'
        ? GLOBAL_MOBILE_BANKING
        : category === 'BANK_AND_CARD'
        ? BANK_AND_CARD_METHODS
        : EWALLET_GAMING_METHODS;
    return [
      { value: 'DEFAULT', badge: 'ALL', label: `DEFAULT (${CATEGORY_LABELS[category]})` },
      ...list.map((p) => ({
        value: p.id,
        badge: p.region.slice(0, 3).toUpperCase(),
        label: p.label,
        sublabel: p.country,
      })),
    ];
  }, [category]);

  const filteredConfigs = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return [...configs]
      .sort((a, b) => a.currencyCode.localeCompare(b.currencyCode) || a.providerId.localeCompare(b.providerId))
      .filter((c) => {
        if (!q) return true;
        return `${c.currencyCode} ${c.category} ${c.providerId} ${c.displayName} ${c.receivingAccount}`
          .toLowerCase()
          .includes(q);
      });
  }, [configs, filterText]);

  const resetForm = () => {
    setEditingId(null);
    setCurrencyCode('GLOBAL');
    setCategory('MOBILE_BANKING');
    setProviderId('DEFAULT');
    setDisplayName('');
    setDirection('BOTH');
    setReceivingAccount('');
    setNetwork('TRC20');
    setInstructions('');
    setMinAmount('');
    setMaxAmount('');
    setEnabled(true);
  };

  const loadIntoForm = (c: PaymentMethodConfig) => {
    setEditingId(c.configId);
    setCurrencyCode(c.currencyCode);
    setCategory(c.category);
    setProviderId(c.providerId);
    setDisplayName(c.displayName);
    setDirection(c.direction);
    setReceivingAccount(c.receivingAccount);
    setNetwork(c.network || 'TRC20');
    setInstructions(c.instructions || '');
    setMinAmount(typeof c.minAmount === 'number' ? String(c.minAmount) : '');
    setMaxAmount(typeof c.maxAmount === 'number' ? String(c.maxAmount) : '');
    setEnabled(c.enabled);
  };

  const handleSave = async () => {
    if (!isAdmin) {
      onNotify('err', 'Sign in as Admin with Firebase Auth to save payment configs.');
      return;
    }
    if (!providerId.trim()) {
      onNotify('err', 'Select a payment provider.');
      return;
    }
    if (direction !== 'WITHDRAW' && receivingAccount.trim().length < 3) {
      onNotify('err', 'Enter the receiving account, wallet address, or merchant handle.');
      return;
    }
    setBusy('save');
    try {
      await adminSavePaymentMethodConfig({
        configId: editingId || undefined,
        currencyCode,
        category,
        providerId,
        displayName: displayName.trim() || providerId,
        direction,
        receivingAccount,
        network: category === 'CRYPTO' ? network : undefined,
        instructions,
        minAmount: minAmount.trim() ? Number(minAmount) : undefined,
        maxAmount: maxAmount.trim() ? Number(maxAmount) : undefined,
        enabled,
      });
      resetForm();
      await onChanged();
      onNotify('ok', `Saved ${currencyCode} ${providerId} configuration.`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to save payment config.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Payment Methods &amp; 184-Currency Receiving / Sending Config
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure Mobile Banking, Bank &amp; Card, E-Wallet, and Crypto receiving/sending accounts for GLOBAL or any specific currency.
          </p>
        </div>
        <span className="text-xs font-mono text-emerald-400">{configs.length} rules configured</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs bg-slate-950/60 border border-slate-800 rounded-xl p-4">
        <div>
          <label className="text-slate-400 block mb-1">Currency (184+ or GLOBAL)</label>
          <SearchableSelect
            value={currencyCode}
            options={currencyOptions}
            onChange={setCurrencyCode}
            dropdownTitle="Select Currency Scope"
            searchPlaceholder="Search USD, BDT, CNY, RUB..."
            buttonClassName="w-full min-h-[38px] px-3 py-1.5 text-xs font-semibold bg-slate-950 border border-slate-700 text-white rounded-lg flex items-center justify-between gap-2 cursor-pointer"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Category</label>
          <select
            value={category}
            onChange={(e) => {
              const nextCat = e.target.value as PaymentCategoryKey;
              setCategory(nextCat);
              setProviderId('DEFAULT');
            }}
            className="w-full min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white"
          >
            {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Provider / Rail</label>
          <SearchableSelect
            value={providerId}
            options={providerOptions}
            onChange={setProviderId}
            dropdownTitle="Select Provider"
            searchPlaceholder="Search bKash, PayPal, Alipay, USDT..."
            buttonClassName="w-full min-h-[38px] px-3 py-1.5 text-xs font-semibold bg-slate-950 border border-slate-700 text-white rounded-lg flex items-center justify-between gap-2 cursor-pointer"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Direction</label>
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as 'BOTH' | 'DEPOSIT' | 'WITHDRAW')}
            className="w-full min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white"
          >
            <option value="BOTH">Deposit &amp; Withdraw</option>
            <option value="DEPOSIT">Deposit Only</option>
            <option value="WITHDRAW">Withdraw Only</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="text-slate-400 block mb-1">
            Receiving Account / Wallet / Merchant ID / Bank IBAN
          </label>
          <input
            type="text"
            value={receivingAccount}
            onChange={(e) => setReceivingAccount(e.target.value)}
            placeholder="e.g. 017XXXXXXXX, merchant@paypal.com, T... TRC20 wallet, or IBAN"
            className="w-full min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Display Label (optional)</label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. bKash Personal (BD)"
            className="w-full min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-slate-400 block mb-1">Min (local)</label>
            <input
              type="number"
              min="0"
              step="any"
              value={minAmount}
              onChange={(e) => setMinAmount(e.target.value)}
              placeholder="Optional"
              className="w-full min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Max (local)</label>
            <input
              type="number"
              min="0"
              step="any"
              value={maxAmount}
              onChange={(e) => setMaxAmount(e.target.value)}
              placeholder="Optional"
              className="w-full min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
            />
          </div>
        </div>

        <div className="flex items-end gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer pb-2">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>Enabled</span>
          </label>
        </div>

        <div className="md:col-span-3">
          <label className="text-slate-400 block mb-1">Instructions shown to customer (optional)</label>
          <input
            type="text"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="e.g. Send Money (not Cash Out) and paste the 10-digit TrxID below."
            className="w-full min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white"
          />
        </div>

        <div className="md:col-span-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{busy === 'save' ? 'Saving...' : editingId ? 'Update Rule' : 'Save Payment Rule'}</span>
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>
      </div>

      {/* Existing Configured Rules Table */}
      <div className="space-y-2">
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter rules by currency, provider, or account..."
          className="w-full sm:w-80 px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
        />
        {filteredConfigs.length === 0 ? (
          <div className="text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg py-6 text-center">
            No custom payment method rules saved yet. Global Binance USDT address is used as fallback for Crypto.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Currency</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5">Provider</th>
                  <th className="px-3 py-2.5">Direction</th>
                  <th className="px-3 py-2.5">Receiving Account / Address</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredConfigs.map((c) => (
                  <tr key={c.configId}>
                    <td className="px-4 py-2.5 font-mono font-bold text-amber-300">{c.currencyCode}</td>
                    <td className="px-3 py-2.5 text-slate-300">{CATEGORY_LABELS[c.category]}</td>
                    <td className="px-3 py-2.5 text-white font-semibold">{c.displayName}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-300">{c.direction}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-400 max-w-[220px] truncate">{c.receivingAccount}</td>
                    <td className={`px-3 py-2.5 font-mono font-semibold ${c.enabled ? 'text-emerald-400' : 'text-red-400'}`}>
                      {c.enabled ? 'ACTIVE' : 'OFF'}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => loadIntoForm(c)}
                        className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 underline cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={async () => {
                          setBusy(c.configId);
                          try {
                            await adminDeletePaymentMethodConfig(c.configId);
                            await onChanged();
                            onNotify('ok', `Deleted rule ${c.configId}.`);
                          } catch (e) {
                            onNotify('err', e instanceof Error ? e.message : 'Delete failed.');
                          } finally {
                            setBusy(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 text-red-400 hover:text-red-300 underline cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3" /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
