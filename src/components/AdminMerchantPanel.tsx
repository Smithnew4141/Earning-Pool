import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, CheckCircle2, FileText, Lock, RefreshCw, Search, ShieldCheck, Trash2, UserPlus, X, XCircle } from 'lucide-react';
import { CustomAdminElement } from './AdminLayoutCustomizer';
import {
  closeMerchantAccount,
  createMerchant,
  DEFAULT_POLICIES,
  deleteMerchant,
  fetchMerchantsDashboard,
  fetchPlatformPolicies,
  saveMerchantRewardConfig,
  savePlatformPolicies,
  updateMerchant,
} from '../lib/platformApi';
import type { MerchantRecord, MerchantRewardConfig } from '../types/platform';

interface AdminMerchantPanelProps {
  isAdmin: boolean;
  adminSessionToken?: string | null;
  initialSearch?: string;
  onActivityChanged?: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

export function AdminMerchantPanel({
  isAdmin,
  adminSessionToken = null,
  initialSearch = '',
  onActivityChanged,
  onNotify,
}: AdminMerchantPanelProps) {
  const [merchants, setMerchants] = useState<MerchantRecord[]>([]);
  const [merchantSearch, setMerchantSearch] = useState(initialSearch);
  const [cfg, setCfg] = useState<MerchantRewardConfig>({
    defaultCommissionPct: 1.5,
    defaultFlatRewardMinor: 500,
    kycRequired: true,
    updatedAt: '',
  });
  const [merchantPolicyTitle, setMerchantPolicyTitle] = useState(DEFAULT_POLICIES.merchantPolicyTitle);
  const [merchantPolicyBody, setMerchantPolicyBody] = useState(DEFAULT_POLICIES.merchantPolicyBody);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    businessName: '',
    email: '',
    phone: '',
    country: '',
    kycDocType: 'NATIONAL_ID' as MerchantRecord['kycDocType'],
    kycDocNumber: '',
    agreedToMerchantPolicy: false,
    commissionBonusPct: '',
    flatRewardUsd: '',
    notes: '',
  });

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [dash, policies] = await Promise.all([
        fetchMerchantsDashboard(adminSessionToken),
        fetchPlatformPolicies(),
      ]);
      setMerchants(dash.merchants || []);
      setCfg(dash.config);
      setMerchantPolicyTitle(policies.merchantPolicyTitle);
      setMerchantPolicyBody(policies.merchantPolicyBody);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to load merchant dashboard.');
    } finally {
      setLoading(false);
    }
  }, [adminSessionToken, isAdmin, onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (initialSearch) setMerchantSearch(initialSearch);
  }, [initialSearch]);

  const filteredMerchants = useMemo(() => {
    const q = merchantSearch.trim().toLowerCase();
    if (!q) return merchants;
    return merchants.filter((m) => {
      const hay = `${m.merchantId} ${m.businessName} ${m.fullName} ${m.email} ${m.phone} ${m.country} ${m.kycDocType} ${m.kycDocNumber} ${m.kycStatus} ${m.status}`.toLowerCase();
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    });
  }, [merchants, merchantSearch]);

  if (!isAdmin) {
    return (
      <div className="bg-rose-950/40 border border-rose-800 rounded-xl p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-rose-400 mx-auto" />
        <div className="text-sm font-bold text-rose-200">Admin-Exclusive Payment Merchant Dashboard</div>
        <div className="text-xs text-rose-300/80">Only the platform Admin can access or manage payment merchants.</div>
      </div>
    );
  }

  const handleSaveConfig = async () => {
    setBusy('cfg');
    try {
      const saved = await saveMerchantRewardConfig(cfg, adminSessionToken);
      setCfg(saved);
      onNotify('ok', 'Merchant reward defaults saved.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to save merchant reward config.');
    } finally {
      setBusy(null);
    }
  };

  const handleAddMerchant = async () => {
    if (!form.agreedToMerchantPolicy) {
      onNotify('err', 'Merchant must agree to the Game Merchant Policy.');
      return;
    }
    setBusy('add');
    try {
      await createMerchant(
        {
          fullName: form.fullName,
          businessName: form.businessName,
          email: form.email,
          phone: form.phone,
          country: form.country,
          kycDocType: form.kycDocType,
          kycDocNumber: form.kycDocNumber,
          agreedToMerchantPolicy: true,
          commissionBonusPct: form.commissionBonusPct ? Number(form.commissionBonusPct) : undefined,
          flatRewardMinor: form.flatRewardUsd ? Math.round(Number(form.flatRewardUsd) * 100) : undefined,
          notes: form.notes || undefined,
        },
        adminSessionToken
      );
      setForm({
        fullName: '',
        businessName: '',
        email: '',
        phone: '',
        country: '',
        kycDocType: 'NATIONAL_ID',
        kycDocNumber: '',
        agreedToMerchantPolicy: false,
        commissionBonusPct: '',
        flatRewardUsd: '',
        notes: '',
      });
      onNotify('ok', 'Payment merchant added with KYC record.');
      await loadAll();
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Could not add merchant.');
    } finally {
      setBusy(null);
    }
  };

  const handleSavePolicy = async () => {
    setBusy('policy');
    try {
      await savePlatformPolicies({ merchantPolicyTitle, merchantPolicyBody }, adminSessionToken);
      onNotify('ok', 'Game Merchant Policy updated.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to save merchant policy.');
    } finally {
      setBusy(null);
    }
  };

  const activeCount = merchants.filter((m) => m.status === 'ACTIVE').length;
  const verifiedCount = merchants.filter((m) => m.kycStatus === 'VERIFIED').length;
  const closedRetainedCount = merchants.filter((m) => m.status === 'CLOSED' && m.retainedPersonalData).length;

  return (
    <div className="space-y-6">
      <CustomAdminElement id="merchant-header" label="Merchant Header">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-400" />
              Payment Merchant Dashboard (Admin Exclusive)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Verify merchant KYC, enforce the Game Merchant Policy, configure bonuses/rewards, and retain personal data even after account closure.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </CustomAdminElement>

      {/* KPI Row */}
      <CustomAdminElement id="merchant-kpis" label="Merchant KPI Cards">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-[10px] uppercase font-bold text-slate-400">Total Merchants</div>
            <div className="text-2xl font-mono font-black text-white mt-1">{merchants.length}</div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-[10px] uppercase font-bold text-emerald-400">Active</div>
            <div className="text-2xl font-mono font-black text-emerald-300 mt-1">{activeCount}</div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-[10px] uppercase font-bold text-sky-400">KYC Verified</div>
            <div className="text-2xl font-mono font-black text-sky-300 mt-1">{verifiedCount}</div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-[10px] uppercase font-bold text-amber-400">Closed (Info Retained)</div>
            <div className="text-2xl font-mono font-black text-amber-300 mt-1">{closedRetainedCount}</div>
          </div>
        </div>
      </CustomAdminElement>

      {/* Reward & Commission Config */}
      <CustomAdminElement id="merchant-config" label="Reward Config">
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Default Merchant Bonus & Reward Configuration
          </h3>
          <button
            type="button"
            onClick={() => void handleSaveConfig()}
            disabled={busy === 'cfg'}
            className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {busy === 'cfg' ? 'Saving...' : 'Save Reward Config'}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="text-xs text-slate-300">Default Commission Bonus (%)</span>
            <input
              type="number"
              min={0}
              max={50}
              step={0.1}
              value={cfg.defaultCommissionPct}
              onChange={(e) => setCfg((p) => ({ ...p, defaultCommissionPct: Number(e.target.value) }))}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-slate-300">Default Flat Reward (USD)</span>
            <input
              type="number"
              min={0}
              step={0.5}
              value={(cfg.defaultFlatRewardMinor / 100).toFixed(2)}
              onChange={(e) =>
                setCfg((p) => ({ ...p, defaultFlatRewardMinor: Math.round(Number(e.target.value || 0) * 100) }))
              }
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
            />
          </label>
          <label className="flex items-center gap-2.5 pt-5 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.kycRequired}
              onChange={(e) => setCfg((p) => ({ ...p, kycRequired: e.target.checked }))}
              className="w-4 h-4 accent-emerald-500"
            />
            Require KYC before approval
          </label>
        </div>
      </section>
      </CustomAdminElement>

      {/* Add Merchant KYC Form */}
      <CustomAdminElement id="merchant-add" label="Add Merchant Form">
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-sky-400" />
          Add New Payment Merchant (KYC Required)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            placeholder="Full Name"
            value={form.fullName}
            onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <input
            type="text"
            placeholder="Business / Merchant Name"
            value={form.businessName}
            onChange={(e) => setForm((p) => ({ ...p, businessName: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <input
            type="email"
            placeholder="Email Address"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <input
            type="text"
            placeholder="Phone Number"
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <input
            type="text"
            placeholder="Country"
            value={form.country}
            onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <select
            value={form.kycDocType}
            onChange={(e) => setForm((p) => ({ ...p, kycDocType: e.target.value as MerchantRecord['kycDocType'] }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          >
            <option value="NATIONAL_ID">National ID</option>
            <option value="PASSPORT">Passport</option>
            <option value="DRIVING_LICENSE">Driving License</option>
            <option value="BUSINESS_REG">Business Registration</option>
          </select>
          <input
            type="text"
            placeholder="KYC Document Number"
            value={form.kycDocNumber}
            onChange={(e) => setForm((p) => ({ ...p, kycDocNumber: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
          />
          <input
            type="number"
            placeholder={`Bonus % (default ${cfg.defaultCommissionPct})`}
            value={form.commissionBonusPct}
            onChange={(e) => setForm((p) => ({ ...p, commissionBonusPct: e.target.value }))}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.agreedToMerchantPolicy}
              onChange={(e) => setForm((p) => ({ ...p, agreedToMerchantPolicy: e.target.checked }))}
              className="w-4 h-4 accent-emerald-500"
            />
            Merchant completed KYC and agreed to the Game Merchant Policy
          </label>
          <button
            type="button"
            onClick={() => void handleAddMerchant()}
            disabled={busy === 'add'}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {busy === 'add' ? 'Adding...' : 'Add Merchant'}
          </button>
        </div>
      </section>
      </CustomAdminElement>

      {/* Merchant Records Table */}
      <CustomAdminElement id="merchant-table" label="Merchant Table">
      <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Merchant Accounts &amp; Retained KYC Records ({filteredMerchants.length}{merchantSearch ? ` / ${merchants.length}` : ''})
          </h3>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={merchantSearch}
              onChange={(e) => setMerchantSearch(e.target.value)}
              placeholder="Search merchant, email, phone, ID..."
              aria-label="Search merchant accounts"
              className="h-8 pl-8 pr-7 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-56 sm:w-64"
            />
            {merchantSearch && (
              <button
                type="button"
                onClick={() => setMerchantSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Clear merchant search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
              <tr>
                <th className="px-4 py-2.5">Merchant</th>
                <th className="px-4 py-2.5">Contact & Country</th>
                <th className="px-4 py-2.5">KYC Record</th>
                <th className="px-4 py-2.5">Reward</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredMerchants.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    {merchantSearch ? 'No matching merchants found.' : 'No merchants added yet.'}
                  </td>
                </tr>
              ) : (
                filteredMerchants.map((m) => (
                  <tr key={m.merchantId} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-white">{m.businessName}</div>
                      <div className="text-[10px] text-slate-400">{m.fullName}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">
                      <div>{m.email}</div>
                      <div className="text-[10px] text-slate-400">{m.phone} · {m.country}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-mono text-[10px] text-slate-300">{m.kycDocType}: {m.kycDocNumber}</div>
                      <span
                        className={`inline-block mt-0.5 text-[10px] font-bold ${
                          m.kycStatus === 'VERIFIED'
                            ? 'text-emerald-400'
                            : m.kycStatus === 'REJECTED'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {m.kycStatus}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-emerald-300">
                      {m.commissionBonusPct}% + ${(m.flatRewardMinor / 100).toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className={`font-bold text-[11px] ${m.status === 'ACTIVE' ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {m.status}
                      </div>
                      {m.status === 'CLOSED' && (
                        <div className="text-[9px] text-slate-400">Personal data retained</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {m.kycStatus !== 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateMerchant(m.merchantId, { kycStatus: 'VERIFIED' }, adminSessionToken);
                              await loadAll();
                            }}
                            className="p-1.5 rounded bg-emerald-950 hover:bg-emerald-900 border border-emerald-700 text-emerald-300 cursor-pointer"
                            title="Verify KYC"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {m.kycStatus !== 'REJECTED' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateMerchant(m.merchantId, { kycStatus: 'REJECTED' }, adminSessionToken);
                              await loadAll();
                            }}
                            className="p-1.5 rounded bg-amber-950 hover:bg-amber-900 border border-amber-700 text-amber-300 cursor-pointer"
                            title="Reject KYC"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {m.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await closeMerchantAccount(m.merchantId, adminSessionToken);
                              onNotify('ok', 'Merchant account closed. Personal & KYC records retained.');
                              await loadAll();
                            }}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-semibold text-slate-200 cursor-pointer"
                            title="Close Account (retains personal info)"
                          >
                            Close
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteMerchant(m.merchantId, adminSessionToken);
                            onActivityChanged?.();
                            onNotify('ok', 'Merchant removed from server and logged in Activity Log.');
                            await loadAll();
                          }}
                          className="p-1.5 rounded bg-rose-950 hover:bg-rose-900 border border-rose-800 text-rose-300 cursor-pointer"
                          title="Remove Merchant"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
      </CustomAdminElement>

      {/* Inline Editable Game Merchant Policy */}
      <CustomAdminElement id="merchant-policy" label="Merchant Policy">
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-400" />
            Game Merchant Policy (Editable by Admin)
          </h3>
          <button
            type="button"
            onClick={() => void handleSavePolicy()}
            disabled={busy === 'policy'}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {busy === 'policy' ? 'Saving...' : 'Save Policy'}
          </button>
        </div>
        <input
          type="text"
          value={merchantPolicyTitle}
          onChange={(e) => setMerchantPolicyTitle(e.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-bold text-white"
        />
        <textarea
          rows={5}
          value={merchantPolicyBody}
          onChange={(e) => setMerchantPolicyBody(e.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200 leading-relaxed"
        />
      </section>
      </CustomAdminElement>
    </div>
  );
}
