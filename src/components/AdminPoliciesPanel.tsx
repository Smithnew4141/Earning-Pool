import { useEffect, useState } from 'react';
import { CreditCard, FileText, Save, Zap } from 'lucide-react';
import { adminSavePaymentMethodConfig } from '../lib/ledgerEngine';
import { DEFAULT_POLICIES, fetchPlatformPolicies, savePlatformPolicies } from '../lib/platformApi';
import type { PaymentMethodConfig, PlatformPoliciesConfig } from '../types/platform';

interface AdminPoliciesPanelProps {
  isAdmin: boolean;
  canEditConfig: boolean;
  adminSessionToken?: string | null;
  onRefresh: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

export function AdminPoliciesPanel({
  isAdmin,
  canEditConfig,
  adminSessionToken = null,
  onRefresh,
  onNotify,
}: AdminPoliciesPanelProps) {
  const [policies, setPolicies] = useState<PlatformPoliciesConfig>(DEFAULT_POLICIES);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Simplified 1-step payment method quick setup
  const [payForm, setPayForm] = useState({
    category: 'MOBILE_BANKING' as PaymentMethodConfig['category'],
    providerName: '',
    receivingAccount: '',
    currencyCode: 'GLOBAL',
    network: '',
    minAmount: '5',
    maxAmount: '5000',
    direction: 'BOTH' as PaymentMethodConfig['direction'],
  });
  const [savingPay, setSavingPay] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchPlatformPolicies().then((data) => {
      if (active) setPolicies(data);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSavePolicies = async () => {
    if (!isAdmin) {
      onNotify('err', 'Only Admin can edit formal platform policies.');
      return;
    }
    setSavingPolicy(true);
    try {
      const saved = await savePlatformPolicies(
        {
          gamePolicyTitle: policies.gamePolicyTitle,
          gamePolicyBody: policies.gamePolicyBody,
          privacyPolicyBody: policies.privacyPolicyBody,
          merchantPolicyTitle: policies.merchantPolicyTitle,
          merchantPolicyBody: policies.merchantPolicyBody,
        },
        adminSessionToken
      );
      setPolicies(saved);
      onNotify('ok', 'Game, Privacy, and Merchant policies updated.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to save policies.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleQuickAddPayment = async () => {
    if (!canEditConfig) {
      onNotify('err', 'Configuration permission required.');
      return;
    }
    if (!payForm.providerName.trim() || !payForm.receivingAccount.trim()) {
      onNotify('err', 'Enter provider name and receiving account/wallet address.');
      return;
    }
    setSavingPay(true);
    try {
      const safeCur = payForm.currencyCode.trim().toUpperCase() || 'GLOBAL';
      const safeName = payForm.providerName.trim();
      const slug = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32) || 'custom';
      const configId = `cfg_${safeCur}_${payForm.category}_${slug}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      const minVal = Number(payForm.minAmount);
      const maxVal = Number(payForm.maxAmount);
      const record = await adminSavePaymentMethodConfig({
        configId,
        currencyCode: safeCur,
        category: payForm.category,
        providerId: safeName,
        displayName: safeName,
        direction: payForm.direction,
        receivingAccount: payForm.receivingAccount.trim(),
        network: payForm.network.trim() || undefined,
        minAmount: Number.isFinite(minVal) && minVal >= 0 ? minVal : undefined,
        maxAmount: Number.isFinite(maxVal) && maxVal >= 0 ? maxVal : undefined,
        enabled: true,
      });
      setPayForm((p) => ({ ...p, providerName: '', receivingAccount: '', network: '' }));
      onNotify('ok', `${record.displayName} integrated in one step and enabled.`);
      onRefresh();
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Could not save payment method.');
    } finally {
      setSavingPay(false);
    }
  };

  return (
    <div className="space-y-6 mt-6">
      {/* Simplified 1-Step Payment Method Integration */}
      <section className="bg-slate-900 border border-emerald-700/50 rounded-xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Zap className="w-4 h-4 text-emerald-400" />
            Quick Payment Method Integration (1-Step Setup)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Add and activate any mobile banking, e-wallet, bank, or crypto payment method in seconds.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            value={payForm.category}
            onChange={(e) => setPayForm((p) => ({ ...p, category: e.target.value as PaymentMethodConfig['category'] }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          >
            <option value="MOBILE_BANKING">Mobile Banking</option>
            <option value="EWALLET">E-Wallet</option>
            <option value="BANK_AND_CARD">Bank & Card</option>
            <option value="CRYPTO">Crypto</option>
          </select>
          <input
            type="text"
            placeholder="Provider Name (e.g. bKash, USDT)"
            value={payForm.providerName}
            onChange={(e) => setPayForm((p) => ({ ...p, providerName: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <input
            type="text"
            placeholder="Receiving Account / Wallet Address"
            value={payForm.receivingAccount}
            onChange={(e) => setPayForm((p) => ({ ...p, receivingAccount: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
          />
          <select
            value={payForm.direction}
            onChange={(e) => setPayForm((p) => ({ ...p, direction: e.target.value as PaymentMethodConfig['direction'] }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          >
            <option value="BOTH">Deposit & Withdraw</option>
            <option value="DEPOSIT">Deposit Only</option>
            <option value="WITHDRAW">Withdraw Only</option>
          </select>
          <input
            type="text"
            placeholder="Currency Code (e.g. GLOBAL, USD, BDT)"
            value={payForm.currencyCode}
            onChange={(e) => setPayForm((p) => ({ ...p, currencyCode: e.target.value.toUpperCase() }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
          />
          <input
            type="text"
            placeholder="Network (optional, e.g. TRC20)"
            value={payForm.network}
            onChange={(e) => setPayForm((p) => ({ ...p, network: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <input
            type="number"
            placeholder="Min Amount"
            value={payForm.minAmount}
            onChange={(e) => setPayForm((p) => ({ ...p, minAmount: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
          />
          <input
            type="number"
            placeholder="Max Amount"
            value={payForm.maxAmount}
            onChange={(e) => setPayForm((p) => ({ ...p, maxAmount: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleQuickAddPayment()}
          disabled={savingPay || !canEditConfig}
          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <CreditCard className="w-3.5 h-3.5" />
          {savingPay ? 'Integrating...' : 'Integrate & Enable Payment Method'}
        </button>
      </section>

      {/* Formal Policies Editor (Admin Only) */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-amber-400" />
              Formal Policies (Game Policy, Privacy Policy & Game Merchant Policy)
            </h3>
            <p className="text-xs text-slate-400">
              Displayed inside Profile → Privacy & Policy. Editable by Admin only.
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => void handleSavePolicies()}
              disabled={savingPolicy}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {savingPolicy ? 'Saving...' : 'Save All Policies'}
            </button>
          )}
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Game Policy Title</label>
            <input
              type="text"
              readOnly={!isAdmin}
              value={policies.gamePolicyTitle}
              onChange={(e) => setPolicies((p) => ({ ...p, gamePolicyTitle: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Game Policy Content</label>
            <textarea
              rows={5}
              readOnly={!isAdmin}
              value={policies.gamePolicyBody}
              onChange={(e) => setPolicies((p) => ({ ...p, gamePolicyBody: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200 leading-relaxed"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Privacy Policy Content</label>
            <textarea
              rows={4}
              readOnly={!isAdmin}
              value={policies.privacyPolicyBody}
              onChange={(e) => setPolicies((p) => ({ ...p, privacyPolicyBody: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200 leading-relaxed"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Game Merchant Policy Content</label>
            <textarea
              rows={5}
              readOnly={!isAdmin}
              value={policies.merchantPolicyBody}
              onChange={(e) => setPolicies((p) => ({ ...p, merchantPolicyBody: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200 leading-relaxed"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
