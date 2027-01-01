import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  GitBranch,
  Inbox,
  Info,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Trash2,
  Users,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  deleteAdminNotification,
  fetchNotificationInbox,
  fetchNotificationSettings,
  fetchNotificationTargets,
  markNotificationRead,
  NOTIFICATIONS_UPDATED_EVENT,
  reportNotificationEvent,
  sendAdminNotification,
} from '../lib/platformApi';
import { saveNotificationSettings } from '../lib/platformApi';
import {
  NOTIFICATION_EVENTS_META,
  type NotificationBroadcastGroup,
  type NotificationEventKey,
  type NotificationRecord,
  type NotificationReferralCodeTarget,
  type NotificationSettingsConfig,
  type NotificationSeverity,
  type NotificationTargetMode,
  type NotificationTargetUser,
  type StaffNotificationRole,
  type UserProfile,
} from '../types/platform';

const STAFF_ROLES: StaffNotificationRole[] = ['ADMIN', 'MODERATOR', 'EDITOR'];

function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function severityMeta(sev: NotificationSeverity) {
  switch (sev) {
    case 'success':
      return { icon: CheckCircle2, label: 'Success', cls: 'text-emerald-300 bg-emerald-950/60 border-emerald-500/40' };
    case 'warning':
      return { icon: AlertTriangle, label: 'Warning', cls: 'text-amber-300 bg-amber-950/60 border-amber-500/40' };
    case 'error':
      return { icon: XCircle, label: 'Error / Alert', cls: 'text-rose-300 bg-rose-950/60 border-rose-500/40' };
    default:
      return { icon: Info, label: 'Info', cls: 'text-sky-300 bg-sky-950/60 border-sky-500/40' };
  }
}

export function AdminNotificationsPanel({
  isAdmin,
  adminSessionToken,
  firestoreUsers = [],
  onNotify,
}: {
  isAdmin: boolean;
  adminSessionToken?: string | null;
  firestoreUsers?: UserProfile[];
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<'settings' | 'send' | 'inbox'>(isAdmin ? 'settings' : 'inbox');
  const [settings, setSettings] = useState<NotificationSettingsConfig>(DEFAULT_NOTIFICATION_SETTINGS);
  const [callerRole, setCallerRole] = useState<StaffNotificationRole | 'USER'>('USER');
  const [savingSettings, setSavingSettings] = useState(false);

  const [inboxScope, setInboxScope] = useState<'mine' | 'all'>('mine');
  const [inboxItems, setInboxItems] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [eventFilter, setEventFilter] = useState<string>('ALL');
  const [loadingInbox, setLoadingInbox] = useState(false);

  const [backendTargets, setBackendTargets] = useState<NotificationTargetUser[]>([]);
  const [backendRefCodes, setBackendRefCodes] = useState<NotificationReferralCodeTarget[]>([]);

  // Send Notification Form State
  const [targetMode, setTargetMode] = useState<NotificationTargetMode>('USERNAME');
  const [targetQuery, setTargetQuery] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedUsername, setSelectedUsername] = useState('');
  const [selectedRefCode, setSelectedRefCode] = useState('');
  const [includeDownline, setIncludeDownline] = useState(true);
  const [broadcastGroup, setBroadcastGroup] = useState<NotificationBroadcastGroup>('ALL_USERS');
  const [severity, setSeverity] = useState<NotificationSeverity>('info');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const loadSettingsAndTargets = useCallback(async () => {
    try {
      const res = await fetchNotificationSettings(adminSessionToken);
      setSettings(res.settings);
      setCallerRole(res.callerRole);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to load notification settings.');
    }
    if (isAdmin) {
      try {
        const dir = await fetchNotificationTargets(adminSessionToken);
        setBackendTargets(dir.users || []);
        setBackendRefCodes(dir.referralCodes || []);
      } catch {
        // non-fatal; Firestore users can still be used
      }
    }
  }, [adminSessionToken, isAdmin, onNotify]);

  const loadInbox = useCallback(async () => {
    setLoadingInbox(true);
    try {
      const res = await fetchNotificationInbox(
        { scope: isAdmin ? inboxScope : 'mine', limit: 120 },
        adminSessionToken
      );
      setInboxItems(res.items || []);
      setUnreadCount(Number(res.unreadCount || 0));
      setCallerRole(res.callerRole);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to load notifications.');
    } finally {
      setLoadingInbox(false);
    }
  }, [isAdmin, inboxScope, adminSessionToken, onNotify]);

  useEffect(() => {
    void loadSettingsAndTargets();
  }, [loadSettingsAndTargets]);

  useEffect(() => {
    void loadInbox();
    const onUpdated = () => {
      void loadInbox();
    };
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated);
  }, [loadInbox]);

  // Merge backend directory users with loaded Firestore users so Admin can pick anyone
  const mergedUsers = useMemo<NotificationTargetUser[]>(() => {
    const map = new Map<string, NotificationTargetUser>();
    for (const u of backendTargets) {
      map.set(u.uid, u);
    }
    for (const fu of firestoreUsers) {
      if (!fu.uid) continue;
      const existing = map.get(fu.uid);
      const refCode = (fu.referralCode || existing?.referralCode || '').toUpperCase();
      const parentCode = fu.referredByUid?.startsWith('refcode_')
        ? fu.referredByUid.slice('refcode_'.length).toUpperCase()
        : existing?.parentCode || '';
      const chain = new Set<string>([
        ...(existing?.chainCodes || []),
        ...(parentCode ? [parentCode] : []),
        ...(refCode ? [refCode] : []),
      ]);
      map.set(fu.uid, {
        uid: fu.uid,
        displayName: fu.displayName || existing?.displayName || fu.uid,
        email: existing?.email || '',
        role: (fu.role || existing?.role || 'USER') as NotificationTargetUser['role'],
        referralCode: refCode,
        parentCode,
        chainCodes: Array.from(chain),
      });
    }
    return Array.from(map.values()).sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [backendTargets, firestoreUsers]);

  const mergedRefCodes = useMemo<NotificationReferralCodeTarget[]>(() => {
    const map = new Map<string, NotificationReferralCodeTarget>();
    for (const rc of backendRefCodes) {
      map.set(rc.code, { ...rc });
    }
    for (const u of mergedUsers) {
      if (!u.referralCode) continue;
      if (!map.has(u.referralCode)) {
        map.set(u.referralCode, {
          code: u.referralCode,
          ownerUid: u.uid,
          ownerName: u.displayName,
          ownerRole: u.role,
          downlineCount: 0,
        });
      }
    }
    // Recompute downline counts across merged users
    for (const rc of map.values()) rc.downlineCount = 0;
    for (const u of mergedUsers) {
      for (const c of u.chainCodes) {
        const entry = map.get(c);
        if (entry && entry.ownerUid !== u.uid) entry.downlineCount += 1;
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.downlineCount - a.downlineCount || a.code.localeCompare(b.code)
    );
  }, [backendRefCodes, mergedUsers]);

  const filteredTargetUsers = useMemo(() => {
    const q = targetQuery.trim().toLowerCase();
    if (!q) return mergedUsers.slice(0, 50);
    return mergedUsers
      .filter(
        (u) =>
          u.displayName.toLowerCase().includes(q) ||
          u.uid.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.referralCode.toLowerCase().includes(q) ||
          u.role.toLowerCase().includes(q)
      )
      .slice(0, 50);
  }, [mergedUsers, targetQuery]);

  const filteredRefCodes = useMemo(() => {
    const q = targetQuery.trim().toLowerCase();
    if (!q) return mergedRefCodes.slice(0, 50);
    return mergedRefCodes
      .filter(
        (rc) =>
          rc.code.toLowerCase().includes(q) ||
          rc.ownerName.toLowerCase().includes(q) ||
          rc.ownerUid.toLowerCase().includes(q)
      )
      .slice(0, 50);
  }, [mergedRefCodes, targetQuery]);

  const filteredInbox = useMemo(() => {
    if (eventFilter === 'ALL') return inboxItems;
    if (eventFilter === 'UNREAD') return inboxItems.filter((i) => !i.isRead);
    if (eventFilter === 'ADMIN_MESSAGE') return inboxItems.filter((i) => i.kind === 'ADMIN_MESSAGE');
    return inboxItems.filter((i) => i.eventKey === eventFilter);
  }, [inboxItems, eventFilter]);

  const toggleRoleEvent = (role: StaffNotificationRole, key: NotificationEventKey) => {
    setSettings((prev) => ({
      ...prev,
      roles: {
        ...prev.roles,
        [role]: {
          ...prev.roles[role],
          events: {
            ...prev.roles[role].events,
            [key]: !prev.roles[role].events[key],
          },
        },
      },
    }));
  };

  const toggleRolePref = (role: StaffNotificationRole, field: 'toastEnabled' | 'soundEnabled') => {
    setSettings((prev) => ({
      ...prev,
      roles: {
        ...prev.roles,
        [role]: {
          ...prev.roles[role],
          [field]: !prev.roles[role][field],
        },
      },
    }));
  };

  const setAllEventsForRole = (role: StaffNotificationRole, value: boolean) => {
    const nextEvents = { ...settings.roles[role].events };
    for (const meta of NOTIFICATION_EVENTS_META) nextEvents[meta.key] = value;
    setSettings((prev) => ({
      ...prev,
      roles: {
        ...prev.roles,
        [role]: {
          ...prev.roles[role],
          events: nextEvents,
        },
      },
    }));
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const saved = await saveNotificationSettings(settings, adminSessionToken);
      setSettings(saved);
      onNotify('ok', 'Notification settings saved for Admin, Moderator, and Editor.');
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to save notification settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendTestWarning = () => {
    reportNotificationEvent({
      eventKey: 'system_error_warning',
      severity: 'warning',
      title: 'Test System Warning',
      message: 'This is a live test alert verifying real-time notification delivery.',
    });
    onNotify('ok', 'Dispatched live test system warning to enabled staff roles.');
  };

  const handleSendCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      onNotify('err', 'Please enter both a notification title and message.');
      return;
    }

    let targetValue = '';
    let fallbackTargetUids: string[] | undefined;
    let fallbackTargetLabel: string | undefined;

    if (targetMode === 'USER_ID') {
      targetValue = (selectedUserId || targetQuery).trim();
      if (!targetValue) {
        onNotify('err', 'Please select or enter a User ID.');
        return;
      }
      const u = mergedUsers.find((x) => x.uid === targetValue);
      if (u) {
        fallbackTargetUids = [u.uid];
        fallbackTargetLabel = `${u.displayName} (${u.role} · ${u.uid})`;
      }
    } else if (targetMode === 'USERNAME') {
      targetValue = (selectedUsername || targetQuery).trim();
      if (!targetValue) {
        onNotify('err', 'Please select or enter a Username.');
        return;
      }
      const needle = targetValue.toLowerCase();
      const matched = mergedUsers.filter(
        (u) =>
          u.displayName.toLowerCase() === needle ||
          u.email.toLowerCase() === needle ||
          u.displayName.toLowerCase().includes(needle)
      );
      if (matched.length > 0) {
        fallbackTargetUids = matched.map((m) => m.uid).slice(0, 100);
        fallbackTargetLabel =
          matched.length === 1
            ? `${matched[0].displayName} (${matched[0].role})`
            : `Username "${targetValue}" (${matched.length} recipients)`;
      }
    } else if (targetMode === 'REFERRAL_CODE') {
      targetValue = (selectedRefCode || targetQuery).trim().toUpperCase();
      if (!targetValue) {
        onNotify('err', 'Please select or enter a Referral Hierarchy Code.');
        return;
      }
      const matched = mergedUsers.filter(
        (u) =>
          u.referralCode === targetValue ||
          (includeDownline && (u.parentCode === targetValue || u.chainCodes.includes(targetValue)))
      );
      if (matched.length > 0) {
        fallbackTargetUids = matched.map((m) => m.uid).slice(0, 100);
      }
    }

    setSending(true);
    try {
      const res = await sendAdminNotification(
        {
          targetMode,
          targetValue,
          broadcastGroup: targetMode === 'ROLE' ? broadcastGroup : undefined,
          includeDownline,
          fallbackTargetUids,
          fallbackTargetLabel,
          severity,
          title: title.trim(),
          message: message.trim(),
        },
        adminSessionToken
      );
      setTitle('');
      setMessage('');
      onNotify(
        'ok',
        `Notification sent to ${res.notification.targetSummary} (${res.matchedCount} matched).`
      );
      if (subTab === 'inbox') void loadInbox();
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to send notification.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Sub-tabs */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">Notification Center &amp; Role Settings</h2>
            <p className="text-xs text-slate-400">
              Real-time alerts for Admin, Moderator, and Editor · Manual sender by Username, User ID, or Referral Hierarchy Code
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl p-1">
          <button
            type="button"
            onClick={() => setSubTab('settings')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'settings' ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Role Settings</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setSubTab('send')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                subTab === 'send' ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Notification</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('inbox')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'inbox' ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Inbox</span>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: ROLE SETTINGS MATRIX */}
      {subTab === 'settings' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">Event Notification Matrix (Admin · Moderator · Editor)</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAdmin
                  ? 'Toggle which real-time alerts each staff role receives.'
                  : `Viewing configured notification rules for your role (${callerRole}). Only Admin can edit.`}
              </p>
            </div>
            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSendTestWarning}
                  className="px-3 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-200 rounded-lg cursor-pointer"
                >
                  Send Test Alert
                </button>
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() => void handleSaveSettings()}
                  className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingSettings ? 'Saving...' : 'Save Settings'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4 font-semibold">Notification Event</th>
                  {STAFF_ROLES.map((role) => (
                    <th key={role} className="py-3 px-4 text-center font-semibold">
                      <div className="flex flex-col items-center gap-1">
                        <span
                          className={
                            role === 'ADMIN'
                              ? 'text-amber-300'
                              : role === 'MODERATOR'
                                ? 'text-violet-300'
                                : 'text-sky-300'
                          }
                        >
                          {role}
                        </span>
                        {isAdmin && (
                          <div className="flex items-center gap-1.5 text-[10px] font-normal normal-case">
                            <button
                              type="button"
                              onClick={() => setAllEventsForRole(role, true)}
                              className="text-emerald-400 hover:underline cursor-pointer"
                            >
                              All
                            </button>
                            <span className="text-slate-600">/</span>
                            <button
                              type="button"
                              onClick={() => setAllEventsForRole(role, false)}
                              className="text-rose-400 hover:underline cursor-pointer"
                            >
                              None
                            </button>
                          </div>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {NOTIFICATION_EVENTS_META.map((ev) => (
                  <tr key={ev.key} className="hover:bg-slate-800/35 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{ev.label}</span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono uppercase bg-slate-800 border border-slate-700 text-slate-300">
                          {ev.group}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{ev.description}</p>
                    </td>
                    {STAFF_ROLES.map((role) => {
                      const on = Boolean(settings.roles[role]?.events?.[ev.key]);
                      return (
                        <td key={role} className="py-3 px-4 text-center">
                          <button
                            type="button"
                            disabled={!isAdmin}
                            aria-label={`${role} ${ev.label}`}
                            onClick={() => toggleRoleEvent(role, ev.key)}
                            className={`inline-flex items-center justify-center w-12 h-6 rounded-full border transition-colors ${
                              on
                                ? 'bg-emerald-500/85 border-emerald-300/60 justify-end'
                                : 'bg-slate-800 border-slate-600 justify-start'
                            } ${isAdmin ? 'cursor-pointer' : 'opacity-65 cursor-default'} p-0.5`}
                          >
                            <span className="w-4.5 h-4.5 rounded-full bg-white shadow" />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}

                {/* Delivery Channels: Toast & Sound */}
                <tr className="bg-slate-950/50">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                      <Bell className="w-3.5 h-3.5" />
                      <span>On-Screen Toast Popup</span>
                    </div>
                    <p className="text-[11px] text-slate-400">Show instant popup banner when a new alert arrives.</p>
                  </td>
                  {STAFF_ROLES.map((role) => {
                    const on = Boolean(settings.roles[role]?.toastEnabled);
                    return (
                      <td key={role} className="py-3 px-4 text-center">
                        <button
                          type="button"
                          disabled={!isAdmin}
                          onClick={() => toggleRolePref(role, 'toastEnabled')}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            on
                              ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                              : 'bg-slate-900 border-slate-700 text-slate-500'
                          } ${isAdmin ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          {on ? 'ON' : 'OFF'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
                <tr className="bg-slate-950/50">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-sky-200">
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Sound Alert Chime</span>
                    </div>
                    <p className="text-[11px] text-slate-400">Play a subtle alert tone when a new notification arrives.</p>
                  </td>
                  {STAFF_ROLES.map((role) => {
                    const on = Boolean(settings.roles[role]?.soundEnabled);
                    return (
                      <td key={role} className="py-3 px-4 text-center">
                        <button
                          type="button"
                          disabled={!isAdmin}
                          onClick={() => toggleRolePref(role, 'soundEnabled')}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            on
                              ? 'bg-sky-950/70 border-sky-500/50 text-sky-300'
                              : 'bg-slate-900 border-slate-700 text-slate-500'
                          } ${isAdmin ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          {on ? 'ON' : 'OFF'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>

          {settings.updatedAt && (
            <div className="px-4 py-2.5 border-t border-slate-800 bg-slate-950/60 text-[11px] text-slate-400 flex items-center justify-between">
              <span>Last updated by: {settings.updatedBy || 'Admin'}</span>
              <span>{formatDateTime(settings.updatedAt)}</span>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: ADMIN MANUAL NOTIFICATION SENDER */}
      {subTab === 'send' && isAdmin && (
        <form onSubmit={(e) => void handleSendCustom(e)} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Target Selector */}
          <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-300" />
                <span>Select Recipients</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Target any Moderator, Editor, or User by Username, User ID, Referral Hierarchy Code, or Role.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'USERNAME', label: 'By Username' },
                  { id: 'USER_ID', label: 'By User ID' },
                  { id: 'REFERRAL_CODE', label: 'Referral Code' },
                  { id: 'ROLE', label: 'Role Broadcast' },
                ] as Array<{ id: NotificationTargetMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setTargetMode(m.id);
                    setTargetQuery('');
                    setSelectedUserId('');
                    setSelectedUsername('');
                    setSelectedRefCode('');
                  }}
                  className={`px-3 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    targetMode === m.id
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {targetMode === 'ROLE' ? (
              <div className="space-y-2">
                <label className="text-[11px] font-semibold text-slate-300 block">Recipient Group</label>
                <select
                  value={broadcastGroup}
                  onChange={(e) => setBroadcastGroup(e.target.value as NotificationBroadcastGroup)}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-semibold text-white outline-none focus:border-emerald-500"
                >
                  <option value="ALL_USERS">All Users</option>
                  <option value="ALL_MODERATORS">All Moderators</option>
                  <option value="ALL_EDITORS">All Editors</option>
                  <option value="ALL_STAFF">All Staff (Admin, Moderator, Editor)</option>
                  <option value="EVERYONE">Everyone (All Users &amp; Staff)</option>
                </select>
              </div>
            ) : targetMode === 'REFERRAL_CODE' ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-300 block">
                    Search or Type Referral Hierarchy Code
                  </label>
                  <input
                    type="text"
                    value={targetQuery}
                    onChange={(e) => {
                      setTargetQuery(e.target.value);
                      setSelectedRefCode('');
                    }}
                    placeholder="e.g. EPADMIN01 or owner name..."
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono outline-none focus:border-emerald-500"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDownline}
                    onChange={(e) => setIncludeDownline(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Include entire referral downline under this code</span>
                </label>
                <div className="max-h-52 overflow-y-auto border border-slate-800 rounded-lg divide-y divide-slate-800/80 bg-slate-950/60">
                  {filteredRefCodes.length === 0 ? (
                    <div className="p-3 text-[11px] text-slate-400">
                      No matching codes found — you can still send by typing the exact code above.
                    </div>
                  ) : (
                    filteredRefCodes.map((rc) => {
                      const active = selectedRefCode === rc.code;
                      return (
                        <button
                          key={rc.code}
                          type="button"
                          onClick={() => {
                            setSelectedRefCode(rc.code);
                            setTargetQuery(rc.code);
                          }}
                          className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                            active ? 'bg-emerald-500/20 text-emerald-100' : 'hover:bg-slate-800/60 text-slate-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-bold flex items-center gap-1.5">
                              <GitBranch className="w-3 h-3 text-amber-300 shrink-0" />
                              <span>{rc.code}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {rc.ownerName} · {rc.ownerRole}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-amber-200 shrink-0">
                            {rc.downlineCount} downline
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-300 block">
                    {targetMode === 'USER_ID' ? 'Search or Enter User ID (UID)' : 'Search or Enter Username / Email'}
                  </label>
                  <input
                    type="text"
                    value={targetQuery}
                    onChange={(e) => {
                      setTargetQuery(e.target.value);
                      setSelectedUserId('');
                      setSelectedUsername('');
                    }}
                    placeholder={
                      targetMode === 'USER_ID'
                        ? 'Paste UID or search user...'
                        : 'Type username, email, or role...'
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="max-h-56 overflow-y-auto border border-slate-800 rounded-lg divide-y divide-slate-800/80 bg-slate-950/60">
                  {filteredTargetUsers.length === 0 ? (
                    <div className="p-3 text-[11px] text-slate-400">
                      No matching accounts in list — you can still send using the exact value typed above.
                    </div>
                  ) : (
                    filteredTargetUsers.map((u) => {
                      const active =
                        (targetMode === 'USER_ID' && selectedUserId === u.uid) ||
                        (targetMode === 'USERNAME' && selectedUsername === u.displayName && selectedUserId === u.uid);
                      return (
                        <button
                          key={u.uid}
                          type="button"
                          onClick={() => {
                            setSelectedUserId(u.uid);
                            setSelectedUsername(u.displayName);
                            setTargetQuery(targetMode === 'USER_ID' ? u.uid : u.displayName);
                          }}
                          className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                            active ? 'bg-emerald-500/20 text-emerald-100' : 'hover:bg-slate-800/60 text-slate-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">{u.displayName}</div>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
                              {u.uid} {u.referralCode ? `· ${u.referralCode}` : ''}
                            </div>
                          </div>
                          <span
                            className={`text-[9px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${
                              u.role === 'ADMIN'
                                ? 'bg-amber-950/60 border-amber-500/50 text-amber-300'
                                : u.role === 'MODERATOR'
                                  ? 'bg-violet-950/60 border-violet-500/50 text-violet-300'
                                  : u.role === 'EDITOR'
                                    ? 'bg-sky-950/60 border-sky-500/50 text-sky-300'
                                    : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            {u.role}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right: Compose Notification */}
          <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Send className="w-4 h-4 text-amber-300" />
              <span>Compose Notification</span>
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['info', 'success', 'warning', 'error'] as NotificationSeverity[]).map((sev) => {
                const m = severityMeta(sev);
                const Icon = m.icon;
                return (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverity(sev)}
                    className={`px-3 py-2 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      severity === sev ? m.cls : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-300 block">Notification Title</label>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Important Account Update"
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-300 block">Message</label>
              <textarea
                rows={5}
                maxLength={600}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write the notification message to deliver in real time..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-emerald-500 resize-y"
              />
              <div className="text-[10px] text-slate-500 text-right">{message.length}/600</div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <div className="text-xs text-slate-400">
                Delivery: <span className="text-emerald-300 font-semibold">Instant Live Push (SSE + Inbox)</span>
              </div>
              <button
                type="submit"
                disabled={sending}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sending ? 'Sending...' : 'Send Notification'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* SUB-TAB 3: INBOX & SENT HISTORY */}
      {subTab === 'inbox' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (
                <div className="flex bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setInboxScope('mine')}
                    className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                      inboxScope === 'mine' ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    My Inbox
                  </button>
                  <button
                    type="button"
                    onClick={() => setInboxScope('all')}
                    className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                      inboxScope === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    All Sent History
                  </button>
                </div>
              )}
              <select
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200 outline-none"
              >
                <option value="ALL">All Types</option>
                <option value="UNREAD">Unread Only</option>
                <option value="ADMIN_MESSAGE">Admin Messages</option>
                {NOTIFICATION_EVENTS_META.map((ev) => (
                  <option key={ev.key} value={ev.key}>
                    {ev.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadInbox()}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingInbox ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                disabled={unreadCount === 0}
                onClick={async () => {
                  await markNotificationRead({ all: true }, adminSessionToken);
                  void loadInbox();
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-xs font-semibold text-emerald-300 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark All Read</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-800/80 max-h-[560px] overflow-y-auto">
            {filteredInbox.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                No notifications match this filter.
              </div>
            ) : (
              filteredInbox.map((it) => {
                const m = severityMeta(it.severity);
                const Icon = m.icon;
                return (
                  <div
                    key={it.id}
                    className={`p-4 flex items-start justify-between gap-3 transition-colors ${
                      it.isRead ? 'bg-slate-900/60 opacity-80' : 'bg-slate-800/35'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${m.cls}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs sm:text-sm font-bold text-white">{it.title}</span>
                          {!it.isRead && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-[9px] font-bold text-amber-200 uppercase">
                              New
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-[9px] font-mono text-slate-300">
                            {it.kind === 'ADMIN_MESSAGE' ? 'MANUAL SEND' : it.eventKey}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed break-words">{it.message}</p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                          <span>To: {it.targetSummary}</span>
                          <span>From: {it.senderName}</span>
                          <span>{formatDateTime(it.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!it.isRead && (
                        <button
                          type="button"
                          onClick={async () => {
                            await markNotificationRead({ id: it.id }, adminSessionToken);
                            void loadInbox();
                          }}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-emerald-300 cursor-pointer"
                        >
                          Read
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteAdminNotification(it.id, adminSessionToken);
                            void loadInbox();
                          }}
                          aria-label="Delete notification"
                          className="p-1.5 rounded bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
