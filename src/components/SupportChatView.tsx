import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { ArrowLeft, CheckCircle2, MessageCircle, Search, Send, ShieldCheck, UserCheck, X } from 'lucide-react';
import { safeId } from '../lib/config';
import { auth, db } from '../lib/firebase';
import { reportNotificationEvent } from '../lib/platformApi';
import type {
  ChatSenderRole,
  SupportChatMessage,
  SupportChatThread,
  SupportTopic,
  UserProfile,
} from '../types/platform';

const TOPIC_LABELS: Record<SupportTopic, string> = {
  GENERAL: 'General Help',
  USERNAME_RESET: 'Username Reset',
  PASSWORD_RESET: 'Password Reset',
  WITHDRAWAL: 'Withdrawal Support',
};

function roleBadgeStyle(role: ChatSenderRole): string {
  if (role === 'ADMIN') return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  if (role === 'EDITOR') return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  if (role === 'MODERATOR') return 'bg-violet-500/20 text-violet-300 border-violet-500/40';
  return 'bg-slate-800 text-slate-300 border-slate-700';
}

function formatChatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

interface UserLiveChatViewProps {
  profile: UserProfile | null;
  onBackToProfile: () => void;
  onRequireAuth: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
  compact?: boolean;
  onClose?: () => void;
}

export function UserLiveChatView({
  profile,
  onBackToProfile,
  onRequireAuth,
  onNotify,
  compact = false,
  onClose,
}: UserLiveChatViewProps) {
  const uid = auth.currentUser?.uid || null;
  const [thread, setThread] = useState<SupportChatThread | null>(null);
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [topic, setTopic] = useState<SupportTopic>('GENERAL');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!uid) return;
    const threadRef = doc(db, 'supportChats', uid);
    const unsubThread = onSnapshot(
      threadRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as SupportChatThread;
          setThread(data);
          setTopic(data.topic);
          if (data.unreadForUser) {
            void updateDoc(threadRef, {
              unreadForUser: false,
              updatedAt: new Date().toISOString(),
            }).catch(() => {});
          }
        } else {
          setThread(null);
        }
      },
      (err) => console.warn('Support thread read skipped:', err.message)
    );

    const msgsQ = query(
      collection(db, 'supportChats', uid, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(120)
    );
    const unsubMsgs = onSnapshot(
      msgsQ,
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as SupportChatMessage));
      },
      (err) => console.warn('Support messages read skipped:', err.message)
    );

    return () => {
      unsubThread();
      unsubMsgs();
    };
  }, [uid]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async () => {
    if (!uid || !profile) {
      onRequireAuth();
      return;
    }
    const cleanText = draft.trim().slice(0, 1000);
    if (!cleanText) return;
    setSending(true);
    try {
      const ts = new Date().toISOString();
      const threadRef = doc(db, 'supportChats', uid);
      const messageId = safeId('msg');
      const msgRef = doc(db, 'supportChats', uid, 'messages', messageId);

      const batch = writeBatch(db);
      const snap = await getDoc(threadRef);
      const summary = cleanText.slice(0, 240);
      if (!snap.exists()) {
        const newThread: SupportChatThread = {
          threadId: uid,
          uid,
          displayName: (profile.displayName || 'Player').slice(0, 80),
          ...(profile.accountId ? { accountId: profile.accountId.slice(0, 40) } : {}),
          topic,
          status: 'OPEN',
          lastMessage: summary,
          lastSenderRole: 'USER',
          unreadForStaff: true,
          unreadForUser: false,
          createdAt: ts,
          updatedAt: ts,
        };
        batch.set(threadRef, newThread);
      } else {
        batch.update(threadRef, {
          displayName: (profile.displayName || 'Player').slice(0, 80),
          ...(profile.accountId ? { accountId: profile.accountId.slice(0, 40) } : {}),
          topic,
          status: 'OPEN',
          lastMessage: summary,
          lastSenderRole: 'USER',
          unreadForStaff: true,
          unreadForUser: false,
          updatedAt: ts,
        });
      }

      const msg: SupportChatMessage = {
        messageId,
        threadId: uid,
        senderUid: uid,
        senderName: (profile.displayName || 'Player').slice(0, 80),
        senderRole: 'USER',
        text: cleanText,
        createdAt: ts,
      };
      batch.set(msgRef, msg);
      const isNewThread = !snap.exists();
      await batch.commit();
      setDraft('');
      reportNotificationEvent({
        eventKey: isNewThread ? 'live_chat_request' : 'live_chat_message',
        severity: 'info',
        title: isNewThread ? 'New Live Chat Request' : 'New Live Chat Message',
        message: `${(profile.displayName || 'Player').slice(0, 60)} (${TOPIC_LABELS[topic]}): ${summary.slice(0, 140)}`,
      });
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={compact ? 'h-full flex flex-col' : 'space-y-2'}>
      {!compact && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToProfile}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#0F1014] border border-[#2C2D33] text-xs font-semibold text-slate-200 hover:border-[#C5912C]/60 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Profile
          </button>
          {thread && (
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-mono border truncate max-w-[60%] ${
                thread.status === 'OPEN'
                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-900 text-slate-400 border-slate-700'
              }`}
            >
              {thread.status === 'OPEN' ? 'Open' : 'Resolved'} · {TOPIC_LABELS[thread.topic]}
            </span>
          )}
        </div>
      )}

      <section
        className={`bg-[#0F1014] border border-[#C5912C]/55 rounded-2xl overflow-hidden flex flex-col ${
          compact ? 'h-full shadow-2xl' : 'h-[calc(100dvh-108px)] sm:h-[calc(100dvh-132px)] min-h-[320px]'
        }`}
      >
        <div
          className={`${
            compact ? 'px-3.5 py-2.5' : 'px-3.5 py-2.5 sm:px-4 sm:py-3'
          } border-b border-slate-800 bg-gradient-to-r from-[#0F3325] to-[#0F1014] flex items-center justify-between gap-2 shrink-0`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <MessageCircle className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[#FFF7DC] truncate leading-tight">
                Customer Service
              </h2>
              <p className="text-[10px] text-slate-300 truncate">
                {thread
                  ? `${thread.status === 'OPEN' ? 'Open' : 'Resolved'} · ${TOPIC_LABELS[thread.topic]}`
                  : 'Live support chat'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              aria-label="Support topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value as SupportTopic)}
              className="min-h-[32px] px-2 text-[11px] max-w-[132px] rounded-xl bg-[#07060A] border border-slate-700 font-semibold text-white outline-none focus:border-[#EAB308]"
            >
              {(Object.keys(TOPIC_LABELS) as SupportTopic[]).map((k) => (
                <option key={k} value={k}>
                  {TOPIC_LABELS[k]}
                </option>
              ))}
            </select>
            {compact && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Customer Service"
                className="w-8 h-8 rounded-xl bg-[#07060A]/80 border border-slate-700 text-slate-300 hover:text-white hover:border-[#C5912C]/60 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {!uid || !profile ? (
          <div className="flex-1 flex flex-col items-center justify-center p-5 text-center space-y-3">
            <ShieldCheck className="w-8 h-8 text-amber-400" />
            <div className="space-y-1 max-w-sm">
              <h3 className="text-sm sm:text-base font-bold text-white">Sign in to start live chat</h3>
              <p className="text-xs text-slate-400 leading-snug">
                Sign in with your account so our support team can securely help with username resets, password resets, or withdrawals.
              </p>
            </div>
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-4 py-2 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-xs font-black cursor-pointer hover:brightness-105"
            >
              Sign In to Chat
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2 bg-[#090A0E]">
              {messages.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <p className="text-xs sm:text-sm font-semibold text-slate-200">How can we help you today?</p>
                  <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                    Select a topic above (Username Reset, Password Reset, Withdrawal Support, or General Help) and send your message below.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.senderRole === 'USER';
                  return (
                    <div key={m.messageId} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3 py-2 border text-xs leading-relaxed ${
                          isMine
                            ? 'bg-emerald-950/75 border-emerald-500/40 text-emerald-50 rounded-br-sm'
                            : 'bg-[#171923] border-[#C5912C]/45 text-slate-100 rounded-bl-sm'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="font-bold text-[10px] text-white">{m.senderName}</span>
                          <span className={`px-1 py-0.5 rounded border text-[9px] font-mono ${roleBadgeStyle(m.senderRole)}`}>
                            {m.senderRole}
                          </span>
                          <span className="text-[9px] text-slate-400 ml-auto font-mono">
                            {formatChatTime(m.createdAt)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap break-words">{m.text}</p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="p-2.5 border-t border-slate-800 bg-[#0F1014] flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                maxLength={1000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type your message to support..."
                className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#07060A] border border-slate-700 text-xs sm:text-sm text-white outline-none focus:border-[#EAB308]"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-50 flex items-center gap-1 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sending ? 'Sending...' : 'Send'}</span>
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}

interface AdminSupportChatPanelProps {
  isAdmin: boolean;
  onJumpToUser: (uid: string) => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

export function AdminSupportChatPanel({
  isAdmin,
  onJumpToUser,
  onNotify,
}: AdminSupportChatPanelProps) {
  const [threads, setThreads] = useState<SupportChatThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');
  const [topicFilter, setTopicFilter] = useState<'ALL' | SupportTopic>('ALL');
  const [searchText, setSearchText] = useState('');
  const [replyRole, setReplyRole] = useState<'ADMIN' | 'EDITOR' | 'MODERATOR'>('ADMIN');
  const [replyDraft, setReplyDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    const staffUid = auth.currentUser?.uid;
    if (staffUid) {
      getDoc(doc(db, 'users', staffUid))
        .then((snap) => {
          if (snap.exists()) {
            const role = (snap.data() as UserProfile).role;
            if (role === 'EDITOR' || role === 'MODERATOR' || role === 'ADMIN') {
              setReplyRole(role);
            }
          }
        })
        .catch(() => {});
    }

    const q = query(
      collection(db, 'supportChats'),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const loaded = snap.docs.map((d) => d.data() as SupportChatThread);
        setThreads(loaded);
        setSelectedThreadId((prev) => prev || (loaded[0]?.threadId ?? null));
      },
      (err) => console.warn('Admin support threads read skipped:', err.message)
    );
    return unsub;
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || !selectedThreadId) {
      setMessages([]);
      return;
    }
    const msgsQ = query(
      collection(db, 'supportChats', selectedThreadId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(150)
    );
    const unsub = onSnapshot(
      msgsQ,
      (snap) => setMessages(snap.docs.map((d) => d.data() as SupportChatMessage)),
      (err) => console.warn('Admin support messages read skipped:', err.message)
    );
    return unsub;
  }, [isAdmin, selectedThreadId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const filteredThreads = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return threads.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (topicFilter !== 'ALL' && t.topic !== topicFilter) return false;
      if (q) {
        const hay = `${t.displayName} ${t.accountId || ''} ${t.uid} ${t.lastMessage}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [threads, statusFilter, topicFilter, searchText]);

  const activeThread = useMemo(
    () => threads.find((t) => t.threadId === selectedThreadId) || null,
    [threads, selectedThreadId]
  );

  const handleSelectThread = async (t: SupportChatThread) => {
    setSelectedThreadId(t.threadId);
    if (t.unreadForStaff && isAdmin) {
      await updateDoc(doc(db, 'supportChats', t.threadId), {
        unreadForStaff: false,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }
  };

  const handleReply = async () => {
    if (!isAdmin || !activeThread) return;
    const actor = auth.currentUser;
    if (!actor) return;
    const cleanText = replyDraft.trim().slice(0, 1000);
    if (!cleanText) return;
    setSending(true);
    try {
      const ts = new Date().toISOString();
      const messageId = safeId('msg');
      const senderName = (actor.displayName || actor.email?.split('@')[0] || replyRole).slice(0, 80);

      const batch = writeBatch(db);
      batch.set(doc(db, 'supportChats', activeThread.threadId, 'messages', messageId), {
        messageId,
        threadId: activeThread.threadId,
        senderUid: actor.uid,
        senderName,
        senderRole: replyRole,
        text: cleanText,
        createdAt: ts,
      });
      batch.update(doc(db, 'supportChats', activeThread.threadId), {
        lastMessage: cleanText.slice(0, 240),
        lastSenderRole: replyRole,
        unreadForStaff: false,
        unreadForUser: true,
        updatedAt: ts,
      });
      await batch.commit();
      setReplyDraft('');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to send reply.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!isAdmin || !activeThread) return;
    const nextStatus = activeThread.status === 'OPEN' ? 'RESOLVED' : 'OPEN';
    try {
      await updateDoc(doc(db, 'supportChats', activeThread.threadId), {
        status: nextStatus,
        unreadForStaff: false,
        updatedAt: new Date().toISOString(),
      });
      onNotify('ok', `Marked ticket as ${nextStatus}.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to update ticket status.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[560px]">
      {/* Thread list */}
      <section className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
        <div className="p-4 border-b border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Live Support Inbox</h2>
            <span className="text-xs font-mono text-slate-400">{filteredThreads.length} chats</span>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter user, ID, or message..."
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'OPEN' | 'RESOLVED')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            >
              <option value="ALL">All Status</option>
              <option value="OPEN">Open</option>
              <option value="RESOLVED">Resolved</option>
            </select>
            <select
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value as 'ALL' | SupportTopic)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            >
              <option value="ALL">All Topics</option>
              {(Object.keys(TOPIC_LABELS) as SupportTopic[]).map((k) => (
                <option key={k} value={k}>
                  {TOPIC_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800 max-h-[500px]">
          {!isAdmin ? (
            <div className="p-6 text-xs text-amber-300 text-center">
              Connect Firebase Auth to view live customer support threads.
            </div>
          ) : filteredThreads.length === 0 ? (
            <div className="p-6 text-xs text-slate-400 text-center">
              No support conversations match your filter yet.
            </div>
          ) : (
            filteredThreads.map((t) => {
              const selected = t.threadId === selectedThreadId;
              return (
                <button
                  key={t.threadId}
                  type="button"
                  onClick={() => void handleSelectThread(t)}
                  className={`w-full text-left p-3.5 transition-colors cursor-pointer space-y-1 ${
                    selected ? 'bg-slate-800/90' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {t.unreadForStaff && (
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-white truncate">
                        {t.displayName}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">
                      {formatChatTime(t.updatedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300">
                      {TOPIC_LABELS[t.topic]}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                        t.status === 'OPEN'
                          ? 'bg-emerald-950/70 border-emerald-700/70 text-emerald-300'
                          : 'bg-slate-950 border-slate-700 text-slate-400'
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">{t.lastMessage}</p>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Active chat panel */}
      <section className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
        {!activeThread ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400 space-y-2">
            <MessageCircle className="w-8 h-8 text-slate-600" />
            <p className="text-sm font-medium text-slate-300">Select a conversation to reply</p>
            <p className="text-xs max-w-sm">
              Replies sent here appear instantly inside the customer&apos;s Profile → Live Chat screen.
            </p>
          </div>
        ) : (
          <>
            <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">{activeThread.displayName}</h3>
                  {activeThread.accountId && (
                    <span className="text-[11px] font-mono text-emerald-300">
                      {activeThread.accountId}
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                  {activeThread.uid} · {TOPIC_LABELS[activeThread.topic]}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onJumpToUser(activeThread.uid)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-semibold text-sky-300 hover:bg-slate-700 cursor-pointer flex items-center gap-1"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Open User Controls
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleStatus()}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-semibold text-emerald-300 hover:bg-slate-700 cursor-pointer flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {activeThread.status === 'OPEN' ? 'Mark Resolved' : 'Reopen'}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-950/40 max-h-[430px]">
              {messages.map((m) => {
                const isStaff = m.senderRole !== 'USER';
                return (
                  <div key={m.messageId} className={`flex ${isStaff ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[78%] rounded-xl px-4 py-2.5 border text-xs leading-relaxed ${
                        isStaff
                          ? 'bg-emerald-950/70 border-emerald-700/60 text-emerald-50'
                          : 'bg-slate-900 border-slate-700 text-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="font-semibold text-white">{m.senderName}</span>
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono ${roleBadgeStyle(m.senderRole)}`}>
                          {m.senderRole}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 ml-auto">
                          {formatChatTime(m.createdAt)}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleReply();
              }}
              className="p-4 border-t border-slate-800 bg-slate-950/60 flex flex-wrap sm:flex-nowrap items-center gap-2.5"
            >
              <select
                aria-label="Reply as role"
                value={replyRole}
                onChange={(e) => setReplyRole(e.target.value as 'ADMIN' | 'EDITOR' | 'MODERATOR')}
                className="min-h-[40px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
              >
                <option value="ADMIN">ADMIN</option>
                <option value="EDITOR">EDITOR</option>
                <option value="MODERATOR">MODERATOR</option>
              </select>
              <input
                type="text"
                maxLength={1000}
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                placeholder="Write a reply to the customer..."
                className="flex-1 min-w-[180px] min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={sending || !replyDraft.trim()}
                className="min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {sending ? 'Sending...' : 'Reply'}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
