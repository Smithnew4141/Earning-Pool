import { useCallback, useEffect, useMemo, useState } from 'react';
import { GitBranch, Percent, RefreshCw, Search, ShieldAlert, Trash2, UserPlus, X } from 'lucide-react';
import {
  clearAllReferralAuditLogs,
  DEFAULT_REFERRAL_RATES,
  deleteReferralAuditLog,
  deleteReferralNode,
  fetchReferralAuditLogs,
  fetchReferralChain,
  fetchReferralRates,
  linkReferralNode,
  saveReferralRates,
} from '../lib/platformApi';
import type { ReferralAuditLogEntry, ReferralHierarchyNode, ReferralTierRates } from '../types/platform';

interface AdminReferralsPanelProps {
  isAdmin: boolean;
  adminSessionToken?: string | null;
  onActivityChanged?: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

export function AdminReferralsPanel({
  isAdmin,
  adminSessionToken = null,
  onActivityChanged,
  onNotify,
}: AdminReferralsPanelProps) {
  const [rates, setRates] = useState<ReferralTierRates>(DEFAULT_REFERRAL_RATES);
  const [nodes, setNodes] = useState<ReferralHierarchyNode[]>([]);
  const [auditLogs, setAuditLogs] = useState<ReferralAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingRates, setSavingRates] = useState(false);
  const [linking, setLinking] = useState(false);
  const [hierarchySearch, setHierarchySearch] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);
  const [linkForm, setLinkForm] = useState({
    displayName: '',
    email: '',
    phone: '',
    role: 'MODERATOR' as 'MODERATOR' | 'EDITOR' | 'USER',
    referralCode: '',
    parentCode: 'EPADMIN01',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [r, chain] = await Promise.all([
        fetchReferralRates(),
        fetchReferralChain(adminSessionToken).catch(() => ({ role: 'USER' as const, nodes: [], myNode: null })),
      ]);
      setRates(r);
      setNodes(chain.nodes || []);
      if (isAdmin) {
        const logs = await fetchReferralAuditLogs(adminSessionToken).catch(() => []);
        setAuditLogs(logs);
      }
    } finally {
      setLoading(false);
    }
  }, [adminSessionToken, isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredNodes = useMemo(() => {
    const q = hierarchySearch.trim().toLowerCase();
    if (!q) return nodes;
    return nodes.filter((n) => {
      const hay = `${n.displayName} ${n.email || ''} ${n.phone || ''} ${n.uid} ${n.role} ${n.referralCode} ${n.parentCode || ''} ${n.chainCodes.join(' ')}`.toLowerCase();
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    });
  }, [nodes, hierarchySearch]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((l) => {
      const hay = `${l.eventType} ${l.targetName} ${l.targetRole} ${l.directParentCode || ''} ${l.fullChainCodes.join(' ')} ${l.note}`.toLowerCase();
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    });
  }, [auditLogs, auditSearch]);

  const handleSaveRates = async () => {
    setSavingRates(true);
    try {
      const saved = await saveReferralRates(
        {
          adminToModeratorPct: Number(rates.adminToModeratorPct),
          moderatorToEditorPct: Number(rates.moderatorToEditorPct),
          editorToUserPct: Number(rates.editorToUserPct),
          userToUserPct: Number(rates.userToUserPct),
          ...(isAdmin ? { shareRewardUsd: Math.max(0, Number(rates.shareRewardUsd ?? 20)) } : {}),
        },
        adminSessionToken
      );
      setRates(saved);
      onNotify('ok', 'MLM referral bonus rates & share reward updated.');
      if (isAdmin) {
        const logs = await fetchReferralAuditLogs(adminSessionToken).catch(() => []);
        setAuditLogs(logs);
      }
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to update bonus rates.');
    } finally {
      setSavingRates(false);
    }
  };

  const handleLinkNode = async () => {
    if (!linkForm.displayName.trim() || !linkForm.referralCode.trim()) {
      onNotify('err', 'Enter display name and referral code.');
      return;
    }
    setLinking(true);
    try {
      await linkReferralNode(
        {
          uid: `node_${Date.now()}`,
          displayName: linkForm.displayName.trim(),
          email: linkForm.email.trim() || undefined,
          phone: linkForm.phone.trim() || undefined,
          role: linkForm.role,
          referralCode: linkForm.referralCode.trim().toUpperCase(),
          parentCode: linkForm.parentCode.trim().toUpperCase() || undefined,
        },
        adminSessionToken
      );
      setLinkForm({
        displayName: '',
        email: '',
        phone: '',
        role: 'MODERATOR',
        referralCode: '',
        parentCode: 'EPADMIN01',
      });
      onNotify('ok', 'Hierarchy node linked and recorded in audit log.');
      await loadAll();
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to link referral node.');
    } finally {
      setLinking(false);
    }
  };

  const handleDeleteNode = async (node: ReferralHierarchyNode) => {
    if (!isAdmin) return;
    setDeletingUid(node.uid);
    try {
      const res = await deleteReferralNode(node.uid, adminSessionToken);
      setNodes((prev) => prev.filter((n) => n.uid !== node.uid));
      setConfirmDeleteUid(null);
      await loadAll();
      onActivityChanged?.();
      onNotify(
        'ok',
        `Removed ${node.displayName} from Active Referral Hierarchy (purged ${res.purgedLogsCount} history record(s), re-parented ${res.reparentedCount} child(ren)). Logged in Activity Log.`
      );
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to delete hierarchy member.');
    } finally {
      setDeletingUid(null);
    }
  };

  const handleDeleteLog = async (logId: string) => {
    if (!isAdmin) return;
    try {
      await deleteReferralAuditLog(logId, adminSessionToken);
      setAuditLogs((prev) => prev.filter((l) => l.logId !== logId));
      onActivityChanged?.();
      onNotify('ok', 'Audit log entry removed from server and recorded in Activity Log.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to delete audit log.');
    }
  };

  const handleClearLogs = async () => {
    if (!isAdmin) return;
    try {
      await clearAllReferralAuditLogs(adminSessionToken);
      setAuditLogs([]);
      onActivityChanged?.();
      onNotify('ok', 'All referral chain audit logs cleared from server and recorded in Activity Log.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to clear audit logs.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-emerald-400" />
            Hierarchical Referral Chain & Bonus Structure
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Admin → Moderator → Editor → User → User. UI displays each member&apos;s direct <span className="font-mono">parentCode</span>, while the full original chain stays preserved in the audit log (deletable by Admin only).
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

      {/* MLM Bonus Rate Configuration */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Percent className="w-4 h-4 text-amber-400" />
            Chain Bonus Rates (%)
          </h3>
          <button
            type="button"
            onClick={() => void handleSaveRates()}
            disabled={savingRates}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {savingRates ? 'Saving...' : 'Save Bonus Rates'}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { key: 'adminToModeratorPct' as const, label: 'Moderator → Admin (%)', desc: 'Set by Admin for Moderators' },
            { key: 'moderatorToEditorPct' as const, label: 'Editor → Moderator (%)', desc: 'Set by Moderator (or Admin)' },
            { key: 'editorToUserPct' as const, label: 'User → Editor (%)', desc: 'Set by Editor (or Admin)' },
            { key: 'userToUserPct' as const, label: 'User → User (%)', desc: 'Direct peer referral bonus' },
          ].map((item) => (
            <label key={item.key} className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5">
              <span className="text-xs font-semibold text-slate-200 block">{item.label}</span>
              <input
                type="number"
                min={0}
                max={50}
                step={0.1}
                value={rates[item.key]}
                onChange={(e) => setRates((p) => ({ ...p, [item.key]: Number(e.target.value) }))}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-mono font-bold text-emerald-300"
              />
              <span className="text-[10px] text-slate-500 block">{item.desc}</span>
            </label>
          ))}
          <label className="bg-slate-950 border border-amber-500/40 rounded-xl p-3 space-y-1.5">
            <span className="text-xs font-semibold text-amber-200 block">Share Reward ($)</span>
            <input
              type="number"
              min={0}
              max={10000}
              step={1}
              disabled={!isAdmin}
              value={rates.shareRewardUsd ?? 20}
              onChange={(e) => setRates((p) => ({ ...p, shareRewardUsd: Number(e.target.value) }))}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-amber-500/40 text-sm font-mono font-bold text-amber-300 disabled:opacity-50"
            />
            <span className="text-[10px] text-slate-500 block">Shown as &ldquo;Win $X by Share&rdquo; (Admin only)</span>
          </label>
        </div>
      </section>

      {/* Link New Hierarchy Node (Admin Only) */}
      {isAdmin && (
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-sky-400" />
            Add / Link Hierarchy Node
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Display Name"
              value={linkForm.displayName}
              onChange={(e) => setLinkForm((p) => ({ ...p, displayName: e.target.value }))}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            />
            <input
              type="email"
              placeholder="Email (optional)"
              value={linkForm.email}
              onChange={(e) => setLinkForm((p) => ({ ...p, email: e.target.value }))}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            />
            <input
              type="text"
              placeholder="Phone (optional)"
              value={linkForm.phone}
              onChange={(e) => setLinkForm((p) => ({ ...p, phone: e.target.value }))}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            />
            <select
              value={linkForm.role}
              onChange={(e) =>
                setLinkForm((p) => ({ ...p, role: e.target.value as 'MODERATOR' | 'EDITOR' | 'USER' }))
              }
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            >
              <option value="MODERATOR">MODERATOR (under Admin)</option>
              <option value="EDITOR">EDITOR (under Moderator)</option>
              <option value="USER">USER (under Editor / User)</option>
            </select>
            <input
              type="text"
              placeholder="New Referral Code (e.g. EPMOD01)"
              value={linkForm.referralCode}
              onChange={(e) => setLinkForm((p) => ({ ...p, referralCode: e.target.value.toUpperCase() }))}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
            />
            <input
              type="text"
              placeholder="Direct Parent Code (e.g. EPADMIN01)"
              value={linkForm.parentCode}
              onChange={(e) => setLinkForm((p) => ({ ...p, parentCode: e.target.value.toUpperCase() }))}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleLinkNode()}
            disabled={linking}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {linking ? 'Linking...' : 'Link Node to Chain'}
          </button>
        </section>
      )}

      {/* Hierarchy Table */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Active Referral Hierarchy ({filteredNodes.length}{hierarchySearch ? ` / ${nodes.length}` : ''})
          </h3>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={hierarchySearch}
              onChange={(e) => setHierarchySearch(e.target.value)}
              placeholder="Search name, email, role, code..."
              aria-label="Search active referral hierarchy"
              className="h-8 pl-8 pr-7 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-52 sm:w-60"
            />
            {hierarchySearch && (
              <button
                type="button"
                onClick={() => setHierarchySearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Clear hierarchy search"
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
                <th className="px-4 py-2.5">Member</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Own Code</th>
                <th className="px-4 py-2.5">Direct Parent Code</th>
                {isAdmin && <th className="px-4 py-2.5">Full Backend Chain</th>}
                {isAdmin && <th className="px-4 py-2.5 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredNodes.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 4} className="px-4 py-6 text-center text-slate-500">
                    {hierarchySearch ? 'No matching hierarchy members found.' : 'No hierarchy nodes found yet.'}
                  </td>
                </tr>
              ) : (
                filteredNodes.map((n) => {
                  const isProtectedRoot = n.uid === 'root_admin' || n.role === 'ADMIN';
                  return (
                    <tr key={n.uid} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-medium text-white">
                        <div>{n.displayName}</div>
                        {n.email && <div className="text-[10px] text-slate-400">{n.email}</div>}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-bold text-amber-300">{n.role}</td>
                      <td className="px-4 py-2.5 font-mono text-emerald-300">{n.referralCode}</td>
                      <td className="px-4 py-2.5 font-mono text-sky-300">{n.parentCode || 'ROOT'}</td>
                      {isAdmin && (
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-300">
                          {n.chainCodes.join(' → ')}
                        </td>
                      )}
                      {isAdmin && (
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {isProtectedRoot ? (
                            <span className="text-[10px] font-mono text-slate-500">ROOT</span>
                          ) : confirmDeleteUid === n.uid ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingUid === n.uid}
                                onClick={() => void handleDeleteNode(n)}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                {deletingUid === n.uid ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingUid === n.uid}
                                onClick={() => setConfirmDeleteUid(null)}
                                className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={deletingUid !== null}
                              onClick={() => setConfirmDeleteUid(n.uid)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900 border border-rose-800/80 text-[11px] font-semibold text-rose-300 cursor-pointer disabled:opacity-40"
                              title="Remove user & referral history from server (recorded in Activity Log)"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Referral Audit Log — Admin Delete ONLY */}
      {isAdmin && (
        <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                Referral Chain Audit Log ({filteredAuditLogs.length}{auditSearch ? ` / ${auditLogs.length}` : ''})
              </h3>
              <p className="text-[11px] text-slate-400">
                Preserves original full referral chain for every link and user-to-user referral. Only Admin can delete entries.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Search target, event, code..."
                  aria-label="Search referral audit log"
                  className="h-8 pl-8 pr-7 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-52 sm:w-56"
                />
                {auditSearch && (
                  <button
                    type="button"
                    onClick={() => setAuditSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Clear audit search"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              {auditLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearLogs()}
                  className="px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-700 text-xs font-semibold text-rose-200 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear All
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-2.5">Event</th>
                  <th className="px-4 py-2.5">Target</th>
                  <th className="px-4 py-2.5">Direct Parent</th>
                  <th className="px-4 py-2.5">Preserved Chain</th>
                  <th className="px-4 py-2.5">Note</th>
                  <th className="px-4 py-2.5 text-right">Admin Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                      {auditSearch ? 'No matching referral audit logs found.' : 'No referral chain audit entries yet.'}
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.map((l) => (
                    <tr key={l.logId} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-[10px] text-amber-300">{l.eventType}</td>
                      <td className="px-4 py-2.5 text-white">{l.targetName} ({l.targetRole})</td>
                      <td className="px-4 py-2.5 font-mono text-sky-300">{l.directParentCode || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-300">
                        {l.fullChainCodes.length > 0 ? l.fullChainCodes.join(' → ') : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-400 max-w-xs truncate">{l.note}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteLog(l.logId)}
                          className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 border border-rose-800 text-rose-300 cursor-pointer"
                          title="Delete audit entry (Admin only)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
