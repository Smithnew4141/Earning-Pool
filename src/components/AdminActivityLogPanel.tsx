import { useMemo, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { ClipboardList, Download, Lock, Plus, RefreshCw, Search, X } from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { createAdminActivityLog } from '../lib/platformApi';
import type { AdminAuditLog } from '../types/platform';

interface AdminActivityLogPanelProps {
  isAdmin: boolean;
  adminEmailSessionActive?: boolean;
  adminSessionToken?: string | null;
  logs: AdminAuditLog[];
  initialSearch?: string;
  onLogCreated: (entry: AdminAuditLog) => void;
  onRefresh: () => Promise<void>;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

export function AdminActivityLogPanel({
  isAdmin,
  adminEmailSessionActive = false,
  adminSessionToken = null,
  logs,
  initialSearch = '',
  onLogCreated,
  onRefresh,
  onNotify,
}: AdminActivityLogPanelProps) {
  const [search, setSearch] = useState(initialSearch);
  const [targetFilter, setTargetFilter] = useState<string>('ALL');
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [form, setForm] = useState({
    action: 'ADMIN_NOTE',
    targetType: 'USER',
    targetId: '',
    summary: '',
  });

  const targetTypes = useMemo(() => {
    const set = new Set<string>(['USER', 'MERCHANT', 'WALLET', 'CONFIG', 'P2P', 'SYSTEM']);
    for (const l of logs) {
      if (l.targetType) set.add(l.targetType.toUpperCase());
    }
    return ['ALL', ...Array.from(set).sort()];
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (targetFilter !== 'ALL' && (l.targetType || '').toUpperCase() !== targetFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${l.logId} ${l.action} ${l.targetType} ${l.targetId} ${l.summary} ${l.actorEmail} ${l.actorUid} ${l.createdAt}`.toLowerCase();
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    });
  }, [logs, search, targetFilter]);

  if (!isAdmin && !adminEmailSessionActive) {
    return (
      <div className="bg-rose-950/40 border border-rose-800 rounded-xl p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-rose-400 mx-auto" />
        <div className="text-sm font-bold text-rose-200">Admin-Only Activity Log</div>
        <div className="text-xs text-rose-300/80">
          Only the platform Admin can view or create Activity Log records.
        </div>
      </div>
    );
  }

  const handleCreate = async () => {
    const targetId = form.targetId.trim() || 'global';
    const summary = form.summary.trim();
    if (!summary) {
      onNotify('err', 'Enter an activity summary or note.');
      return;
    }
    if (!auth.currentUser && !adminSessionToken) {
      onNotify('err', 'Admin sign-in is required to save persistent Activity Log entries.');
      return;
    }
    setCreating(true);
    try {
      const action = form.action.trim().toUpperCase().slice(0, 80) || 'ADMIN_NOTE';
      const targetType = form.targetType.trim().toUpperCase().slice(0, 48) || 'SYSTEM';
      const safeTargetId = targetId.slice(0, 128);
      const safeSummary = summary.slice(0, 300);

      let entry: AdminAuditLog | null = null;
      if (auth.currentUser) {
        const logId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const fsEntry: AdminAuditLog = {
          logId,
          actorUid: auth.currentUser.uid,
          actorEmail: (auth.currentUser.email || 'admin@earningpool').slice(0, 254),
          action,
          targetType,
          targetId: safeTargetId,
          summary: safeSummary,
          createdAt: new Date().toISOString(),
        };
        await setDoc(doc(db, 'adminAuditLogs', logId), fsEntry);
        entry = fsEntry;
      } else {
        entry = await createAdminActivityLog(
          { action, targetType, targetId: safeTargetId, summary: safeSummary },
          adminSessionToken
        );
      }

      if (entry) onLogCreated(entry);
      setForm({ action: 'ADMIN_NOTE', targetType: 'USER', targetId: '', summary: '' });
      onNotify('ok', 'Activity log entry created.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to create activity log entry.');
    } finally {
      setCreating(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Time', 'Action', 'Target Type', 'Target ID', 'Actor Email', 'Summary'];
    const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = filtered.map((l) => [
      l.createdAt,
      l.action,
      l.targetType,
      l.targetId,
      l.actorEmail,
      l.summary,
    ]);
    const csv = [header, ...rows].map((r) => r.map(esc).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `admin-activity-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-emerald-400" />
            <span>Admin Activity Log (Admin Only)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Create manual administrative records and audit every platform action. Hidden from Moderators and Editors.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              try {
                await onRefresh();
              } finally {
                setRefreshing(false);
              }
            }}
            className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Create Activity Log Form */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Plus className="w-4 h-4 text-amber-400" />
          <span>Create Activity Log Entry</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="text-slate-400 block mb-1">Action Code</label>
            <input
              type="text"
              value={form.action}
              onChange={(e) => setForm((f) => ({ ...f, action: e.target.value.toUpperCase() }))}
              placeholder="e.g. ADMIN_NOTE, VERIFY_USER"
              className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Target Type</label>
            <select
              value={form.targetType}
              onChange={(e) => setForm((f) => ({ ...f, targetType: e.target.value }))}
              className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white"
            >
              <option value="USER">USER</option>
              <option value="MERCHANT">MERCHANT</option>
              <option value="MODERATOR">MODERATOR</option>
              <option value="EDITOR">EDITOR</option>
              <option value="WALLET">WALLET</option>
              <option value="P2P">P2P</option>
              <option value="CONFIG">CONFIG</option>
              <option value="SYSTEM">SYSTEM</option>
            </select>
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Target ID / Ref</label>
            <input
              type="text"
              value={form.targetId}
              onChange={(e) => setForm((f) => ({ ...f, targetId: e.target.value }))}
              placeholder="User ID, email, or order ID"
              className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              disabled={creating}
              onClick={() => void handleCreate()}
              className="w-full h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
            >
              {creating ? 'Recording...' : 'Add Activity Log'}
            </button>
          </div>
        </div>
        <div>
          <label className="text-xs text-slate-400 block mb-1">Summary / Details *</label>
          <input
            type="text"
            value={form.summary}
            onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
            placeholder="Describe the administrative action, verification check, or note (max 300 chars)..."
            className="w-full h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          />
        </div>
      </section>

      {/* Activity Log Table with Individual Search */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-white">
            Recorded Activity Logs ({filtered.length} / {logs.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search action, email, ID, summary..."
                className="h-8 pl-8 pr-7 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-56"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <select
              value={targetFilter}
              onChange={(e) => setTargetFilter(e.target.value)}
              className="h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            >
              {targetTypes.map((t) => (
                <option key={t} value={t}>{t === 'ALL' ? 'All Targets' : t}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] sticky top-0">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Target</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No activity logs match your search.
                  </td>
                </tr>
              ) : (
                filtered.map((l) => (
                  <tr key={l.logId} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] font-bold text-amber-300 whitespace-nowrap">
                      {l.action}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-sky-300 whitespace-nowrap">
                      {l.targetType} · {l.targetId}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300 whitespace-nowrap">{l.actorEmail}</td>
                    <td className="px-4 py-2.5 text-slate-200">{l.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
