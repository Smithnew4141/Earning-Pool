import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Building2,
  ClipboardList,
  Coins,
  CreditCard,
  FileText,
  Globe,
  Link2,
  MessageSquare,
  Music,
  Palette,
  Search,
  Settings,
  Shield,
  Users,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import type { AdminTab } from './AdminPanel';
import type {
  AdminAuditLog,
  CurrencyConfig,
  DepositRequestRecord,
  MakerCheckerRequest,
  MerchantRecord,
  P2PDispute,
  PaymentMethodConfig,
  PrivacyRequest,
  SlabConfig,
  TreasuryReserve,
  UserProfile,
  UserSessionTelemetry,
  Wallet,
  WithdrawalRecord,
} from '../types/platform';

export interface AdminSearchTarget {
  tab: AdminTab;
  dwSection?: 'deposits' | 'withdrawals';
  usersSubView?: 'accounts' | 'tracking';
  customizeSection?: 'themes' | 'music' | 'animations';
  externalHash?: string;
  queryText?: string;
}

export interface UserContactInfo {
  email?: string;
  phone?: string;
}

interface SearchResultItem {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  keywords: string;
  target: AdminSearchTarget;
  icon: typeof Search;
}

interface AdminGlobalSearchProps {
  allowedTabs: Array<{ id: AdminTab; label: string }>;
  users: UserProfile[];
  userContactsByUid?: Record<string, UserContactInfo>;
  merchants?: MerchantRecord[];
  wallets: Wallet[];
  depositRequests: DepositRequestRecord[];
  withdrawals: WithdrawalRecord[];
  sessions: UserSessionTelemetry[];
  paymentConfigs: PaymentMethodConfig[];
  disputes: P2PDispute[];
  mcRequests: MakerCheckerRequest[];
  privacyReqs: PrivacyRequest[];
  auditLogs: AdminAuditLog[];
  currencies: CurrencyConfig[];
  slabs: SlabConfig[];
  reserves: TreasuryReserve[];
  onNavigate: (target: AdminSearchTarget) => void;
}

function displayUserId(u: UserProfile): string {
  if (u.accountId && u.accountId.trim()) return u.accountId.trim();
  const raw = (u.uid || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return raw ? `EP-${raw.slice(-6)}` : u.uid;
}

export function AdminGlobalSearch({
  allowedTabs,
  users,
  userContactsByUid = {},
  merchants = [],
  wallets,
  depositRequests,
  withdrawals,
  sessions,
  paymentConfigs,
  disputes,
  mcRequests,
  privacyReqs,
  auditLogs,
  currencies,
  slabs,
  reserves,
  onNavigate,
}: AdminGlobalSearchProps) {
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const allowedSet = useMemo(() => new Set(allowedTabs.map((t) => t.id)), [allowedTabs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
        window.setTimeout(() => inputRef.current?.focus(), 20);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const allItems = useMemo<SearchResultItem[]>(() => {
    const items: SearchResultItem[] = [];
    const push = (item: SearchResultItem, ignorePermission = false) => {
      if (ignorePermission || allowedSet.has(item.target.tab)) items.push(item);
    };

    // 1. Static Admin sections & functions
    const sectionDirectory: Array<{
      id: string;
      title: string;
      subtitle: string;
      keywords: string;
      target: AdminSearchTarget;
      icon: typeof Search;
    }> = [
      // 1. Dashboard & Overview
      { id: 'fn_treasury', title: 'Treasury & Solvency Comparison', subtitle: 'Dashboard & Overview · Hot/cold wallet reserves & coverage ledger', keywords: 'dashboard overview treasury reserve solvency hot cold wallet balance coverage', target: { tab: 'treasury' }, icon: Coins },

      // 2. Finance & Transactions
      { id: 'fn_deposits', title: 'Deposits Management', subtitle: 'Finance & Transactions · Approve, reject & auto-match deposit requests', keywords: 'finance deposit payment trxid binance bkash nagad rocket approve reject credit', target: { tab: 'deposit_withdraw', dwSection: 'deposits' }, icon: CreditCard },
      { id: 'fn_withdrawals', title: 'Withdrawals Management', subtitle: 'Finance & Transactions · Manage payout requests, holds & maker-checker', keywords: 'finance withdrawal payout refund escrow maker checker approve hold', target: { tab: 'deposit_withdraw', dwSection: 'withdrawals' }, icon: WalletIcon },
      { id: 'fn_merchants', title: 'Payment Merchants', subtitle: 'Finance & Transactions · Merchant receiving accounts, KYC records & rails', keywords: 'finance merchant payment gateway bank card ewallet crypto qr receiving account', target: { tab: 'merchants' }, icon: Building2 },
      { id: 'fn_system_credit', title: 'System Credit Account & Escrow', subtitle: 'Finance & Transactions · Board credit account, system charge %, auto-collect & ledger', keywords: 'finance system credit account escrow board charge rake commission ledger balance', target: { tab: 'system_credit' }, icon: Coins },
      { id: 'fn_p2p', title: 'P2P Marketplace & Disputes', subtitle: 'Finance & Transactions · Escrow orders, appeals, ads, KYC docs & risk alerts', keywords: 'finance p2p marketplace escrow dispute appeal order ad merchant 2fa totp kyc document selfie fee audit risk alert release refund', target: { tab: 'p2p' }, icon: Shield },

      // 3. User Management
      { id: 'fn_users', title: 'Users & Credits (Accounts)', subtitle: 'User Management · Search users, moderators, editors & credits', keywords: 'user management account member moderator editor credit grant role freeze delete password reset', target: { tab: 'telemetry', usersSubView: 'accounts' }, icon: Users },
      { id: 'fn_telemetry', title: 'Tracking & Session Telemetry', subtitle: 'User Management · IP address, country, geo, ASN, ISP, VPN & device model', keywords: 'ip tracking telemetry session device model name mac address country location geo asn isp vpn proxy camera mic microphone', target: { tab: 'telemetry', usersSubView: 'tracking' }, icon: Activity },
      { id: 'fn_referrals', title: 'Referrals & MLM', subtitle: 'User Management · Referral chains, bonus percentages & parent tree', keywords: 'user management referral mlm invite bonus commission tree code parent affiliate', target: { tab: 'referrals' }, icon: Globe },

      // 4. Communication & Engagement
      { id: 'fn_support', title: 'Live Chat Support', subtitle: 'Communication & Engagement · Customer support threads & replies', keywords: 'communication live chat support customer service message ticket thread', target: { tab: 'support' }, icon: MessageSquare },
      { id: 'fn_notifications', title: 'Notifications', subtitle: 'Communication & Engagement · Push notifications & in-app alerts', keywords: 'communication notifications push broadcast message alert', target: { tab: 'notifications' }, icon: MessageSquare },
      { id: 'fn_popups', title: 'Ads & Alerts Pop-ups', subtitle: 'Communication & Engagement · Banner ads, pop-ups & urgent alerts', keywords: 'communication ads advertisement popup announcement alert notice banner close', target: { tab: 'popups' }, icon: MessageSquare },

      // 5. System & Settings
      { id: 'fn_themes', title: 'Customize → Themes & Margins', subtitle: 'System & Settings · Appearance, colors, banners & board margins', keywords: 'system customize theme color appearance margin logo banner ui design', target: { tab: 'customize', customizeSection: 'themes' }, icon: Palette },
      { id: 'fn_music', title: 'Customize → Custom Music', subtitle: 'System & Settings · Upload & manage opening audio & game sounds', keywords: 'system customize music audio sound volume upload opening theme', target: { tab: 'customize', customizeSection: 'music' }, icon: Music },
      { id: 'fn_animations', title: 'Customize → Board Animations', subtitle: 'System & Settings · Add/edit custom animations, color, size & position', keywords: 'system customize animation board color size position glow ring spark', target: { tab: 'customize', customizeSection: 'animations' }, icon: Palette },
      { id: 'fn_free_mode', title: 'Free Mode & Demo Currency Panel', subtitle: 'System & Settings · Toggle free version, ads, daily refills & virtual credits', keywords: 'system free mode demo virtual currency credits refill premium ads toggle', target: { tab: 'free_mode' }, icon: Coins },
      { id: 'fn_config', title: 'Configuration & Flags', subtitle: 'System & Settings · Kill switches, geo-fence, slabs, currencies & policies', keywords: 'system config configuration flags maintenance geo fence restricted countries policy terms privacy slab timer rake', target: { tab: 'config' }, icon: Settings },
      { id: 'fn_activity', title: 'Activity Log (Admin Only)', subtitle: 'System & Settings · Create & inspect manual/system administrative logs', keywords: 'system activity log audit note history admin record export csv', target: { tab: 'activity_log' }, icon: ClipboardList },
      { id: 'fn_qa', title: 'QA Suite', subtitle: 'System & Settings · Run automated platform verification checks', keywords: 'system qa test suite audit check verify diagnostic', target: { tab: 'qa' }, icon: Shield },
    ];
    sectionDirectory.forEach((s) => push({ ...s, category: 'Section' }));

    // 2. System Links / App Routes
    const systemLinks: Array<{ hash: string; label: string; desc: string; kw: string }> = [
      { hash: '#/play', label: 'Play Game Board', desc: 'User app live pool tables', kw: 'link url route play game board home' },
      { hash: '#/p2p', label: 'P2P Marketplace (User)', desc: 'Public Binance-style P2P trading view', kw: 'link url route p2p marketplace buy sell escrow' },
      { hash: '#/wallet/deposit', label: 'Deposit Page', desc: 'Country-wise deposit & merchant page', kw: 'link url route deposit wallet' },
      { hash: '#/wallet/withdraw', label: 'Withdraw Page', desc: 'User payout request page', kw: 'link url route withdraw payout' },
      { hash: '#/profile', label: 'User Profile Page', desc: 'Account settings & security page', kw: 'link url route profile' },
      { hash: '#/referrals', label: 'User Referrals Page', desc: 'Referral invite link & MLM page', kw: 'link url route referrals invite' },
      { hash: '#/winners', label: 'Winners History', desc: 'Recent pool draw winners', kw: 'link url route winners history' },
      { hash: '#/support', label: 'Customer Support Chat', desc: 'User live support route', kw: 'link url route support chat' },
      { hash: '#/admin/dashboard/treasury', label: 'Admin: Treasury', desc: 'Dashboard & Overview · Treasury dashboard', kw: 'link url route admin treasury dashboard overview' },
      { hash: '#/admin/finance/deposit-withdraw', label: 'Admin: Deposit & Withdraw', desc: 'Finance & Transactions · Deposits & withdrawals', kw: 'link url route admin deposit withdraw finance' },
      { hash: '#/admin/finance/merchants', label: 'Admin: Payment Merchants', desc: 'Finance & Transactions · Merchant Console', kw: 'link url route admin merchants finance' },
      { hash: '#/admin/finance/system-credit', label: 'Admin: System Credit', desc: 'Finance & Transactions · System credit account & ledger', kw: 'link url route admin system credit finance' },
      { hash: '#/admin/finance/p2p', label: 'Admin: P2P Marketplace', desc: 'Finance & Transactions · P2P Disputes & KYC', kw: 'link url route admin p2p kyc dispute finance' },
      { hash: '#/admin/users/accounts', label: 'Admin: Users & Credits', desc: 'User Management · Registered Accounts & telemetry', kw: 'link url route admin users tracking telemetry' },
      { hash: '#/admin/users/referrals', label: 'Admin: Referrals & MLM', desc: 'User Management · Referral tree & commissions', kw: 'link url route admin referrals mlm users' },
      { hash: '#/admin/communication/support', label: 'Admin: Live Chat', desc: 'Communication & Engagement · Support threads', kw: 'link url route admin support live chat communication' },
      { hash: '#/admin/communication/notifications', label: 'Admin: Notifications', desc: 'Communication & Engagement · Push & in-app alerts', kw: 'link url route admin notifications communication' },
      { hash: '#/admin/communication/popups', label: 'Admin: Ads & Alerts', desc: 'Communication & Engagement · Pop-ups & banners', kw: 'link url route admin ads alerts popups communication' },
      { hash: '#/admin/system/customize', label: 'Admin: Customize', desc: 'System & Settings · Music, Themes & Margins', kw: 'link url route admin customize music themes margins system' },
      { hash: '#/admin/system/free-mode', label: 'Admin: Free Mode', desc: 'System & Settings · Demo currency & free version', kw: 'link url route admin free mode demo system' },
      { hash: '#/admin/system/config', label: 'Admin: Configuration', desc: 'System & Settings · Core settings & flags', kw: 'link url route admin config settings system' },
      { hash: '#/admin/system/activity-log', label: 'Admin: Activity Log', desc: 'System & Settings · Admin audit log', kw: 'link url route admin activity log system' },
      { hash: '#/admin/system/qa', label: 'Admin: QA Suite', desc: 'System & Settings · Diagnostics & tests', kw: 'link url route admin qa suite system' },
    ];
    for (const l of systemLinks) {
      push(
        {
          id: `lnk_${l.hash}`,
          category: 'System Link',
          title: l.label,
          subtitle: `${l.hash} · ${l.desc}`,
          keywords: `${l.hash} ${l.label} ${l.desc} ${l.kw}`,
          target: { tab: 'treasury', externalHash: l.hash },
          icon: Link2,
        },
        true
      );
    }

    // 3. Users, Moderators, Editors & Admins (with Email, Phone, User ID & UID!)
    for (const u of users) {
      const contact = userContactsByUid[u.uid] || {};
      const email = contact.email || '';
      const phone = contact.phone || '';
      const shortId = displayUserId(u);
      const roleCat =
        u.role === 'MODERATOR'
          ? 'Moderator'
          : u.role === 'EDITOR'
          ? 'Editor'
          : u.role === 'ADMIN'
          ? 'Admin'
          : 'User';
      push({
        id: `usr_${u.uid}`,
        category: roleCat,
        title: `${u.displayName || 'User'} (${shortId})`,
        subtitle: `${email || phone || u.uid.slice(0, 12)}${email && phone ? ` · ${phone}` : ''} · Ref: ${u.referralCode || '-'} · ${u.status}`,
        keywords: `${u.uid} ${u.accountId || ''} ${shortId} ${email} ${phone} ${u.displayName} ${u.referralCode} ${u.role} ${roleCat} ${u.status} ${u.defaultCurrency} ${u.kycTier}`,
        target: { tab: 'telemetry', usersSubView: 'accounts', queryText: u.accountId || email || phone || u.displayName || u.uid },
        icon: Users,
      });
    }

    // 4. Merchants
    for (const m of merchants) {
      push({
        id: `mrc_${m.merchantId}`,
        category: 'Merchant',
        title: `${m.businessName} (${m.fullName})`,
        subtitle: `${m.email} · ${m.phone} · ${m.country} · ${m.status}`,
        keywords: `${m.merchantId} ${m.businessName} ${m.fullName} ${m.email} ${m.phone} ${m.country} ${m.kycDocNumber} ${m.kycStatus} ${m.status} merchant`,
        target: { tab: 'merchants', queryText: m.businessName || m.email || m.phone || m.merchantId },
        icon: Building2,
      });
    }

    // 5. Wallets
    for (const w of wallets) {
      const contact = userContactsByUid[w.uid] || {};
      push({
        id: `wal_${w.walletId}`,
        category: 'Wallet',
        title: `${w.currency} Wallet · ${w.uid.slice(0, 12)}`,
        subtitle: `Avail: ${w.availableCashMinor} · Escrow: ${w.escrowLockedMinor} · Bonus: ${w.lockedRefBonusMinor}`,
        keywords: `${w.walletId} ${w.uid} ${contact.email || ''} ${contact.phone || ''} ${w.currency} ${w.availableCashMinor} ${w.escrowLockedMinor}`,
        target: { tab: 'telemetry', usersSubView: 'accounts', queryText: w.uid },
        icon: WalletIcon,
      });
    }

    // 6. Deposit requests
    for (const d of depositRequests) {
      const contact = userContactsByUid[d.userId] || {};
      push({
        id: `dep_${d.orderId}`,
        category: 'Deposit',
        title: `${d.paymentMethod} ${d.amountLocal} ${d.paymentCurrency} (${d.status})`,
        subtitle: `Order: ${d.orderId} · TrxID: ${d.trxId} · Sender: ${d.senderNumber || '-'}`,
        keywords: `${d.orderId} ${d.userId} ${contact.email || ''} ${contact.phone || ''} ${d.trxId} ${d.senderNumber} ${d.paymentMethod} ${d.paymentCurrency} ${d.ledgerCurrency} ${d.amountLocal} ${d.status}`,
        target: { tab: 'deposit_withdraw', dwSection: 'deposits', queryText: d.trxId || d.orderId },
        icon: CreditCard,
      });
    }

    // 7. Withdrawals
    for (const w of withdrawals) {
      const contact = userContactsByUid[w.uid] || {};
      push({
        id: `wd_${w.withdrawalId}`,
        category: 'Withdrawal',
        title: `${w.currency} ${w.grossAmountMinor} (${w.status})`,
        subtitle: `Dest: ${w.destination} · ${w.payoutProvider || w.payoutMethod}`,
        keywords: `${w.withdrawalId} ${w.uid} ${contact.email || ''} ${contact.phone || ''} ${w.currency} ${w.grossAmountMinor} ${w.destination} ${w.payoutMethod} ${w.payoutProvider || ''} ${w.status}`,
        target: { tab: 'deposit_withdraw', dwSection: 'withdrawals', queryText: w.withdrawalId },
        icon: WalletIcon,
      });
    }

    // 8. Session Telemetry
    for (const s of sessions) {
      push({
        id: `ses_${s.sessionId}`,
        category: 'Tracking',
        title: `${s.displayName || s.email || s.phone || s.deviceId} · ${s.ipAddress}`,
        subtitle: `${s.deviceName || s.deviceModel || 'Unknown device'} · ${s.countryName || s.geoCountry} · ${s.asn}`,
        keywords: `${s.sessionId} ${s.uid} ${s.displayName || ''} ${s.email || ''} ${s.phone || ''} ${s.ipAddress} ${s.deviceId} ${s.deviceName || ''} ${s.deviceModel || ''} ${s.osName || ''} ${s.browserName || ''} ${s.countryName || ''} ${s.geoCountry} ${s.location || ''} ${s.asn} ${s.isp || ''} ${s.referredByCode || ''} ${s.authMethod || ''} ${s.isVpnProxy ? 'vpn proxy flagged' : 'clean'}`,
        target: { tab: 'telemetry', usersSubView: 'tracking', queryText: s.ipAddress || s.email || s.phone || s.deviceId },
        icon: Activity,
      });
    }

    // 9. Payment configs
    for (const p of paymentConfigs) {
      push({
        id: `pay_${p.configId}`,
        category: 'Payment Rail',
        title: `${p.displayName} (${p.currencyCode})`,
        subtitle: `${p.category} · ${p.direction} · ${p.receivingAccount || 'No account'}`,
        keywords: `${p.configId} ${p.currencyCode} ${p.category} ${p.providerId} ${p.displayName} ${p.direction} ${p.receivingAccount} ${p.network || ''}`,
        target: { tab: 'merchants', queryText: p.displayName },
        icon: CreditCard,
      });
    }

    // 10. Disputes, Maker-Checker, Privacy & Activity Logs
    for (const disp of disputes) {
      push({
        id: `disp_${disp.disputeId}`,
        category: 'Dispute',
        title: `Dispute ${disp.disputeId} (${disp.status})`,
        subtitle: `${disp.currency} ${disp.amountMinor} · ${disp.reason}`,
        keywords: `${disp.disputeId} ${disp.withdrawalId} ${disp.uid} ${disp.currency} ${disp.reason} ${disp.status}`,
        target: { tab: 'deposit_withdraw', dwSection: 'withdrawals', queryText: disp.disputeId },
        icon: Shield,
      });
    }
    for (const mc of mcRequests) {
      push({
        id: `mc_${mc.reqId}`,
        category: 'Approval',
        title: `Maker-Checker ${mc.currency} ${mc.deltaMinor} (${mc.status})`,
        subtitle: `${mc.bucket} · ${mc.reason}`,
        keywords: `${mc.reqId} ${mc.uid} ${mc.currency} ${mc.bucket} ${mc.reason} ${mc.status} ${mc.makerEmail}`,
        target: { tab: 'deposit_withdraw', dwSection: 'withdrawals', queryText: mc.reqId },
        icon: FileText,
      });
    }
    for (const pr of privacyReqs) {
      push({
        id: `priv_${pr.reqId}`,
        category: 'Privacy',
        title: `${pr.requestType} request (${pr.status})`,
        subtitle: `UID: ${pr.uid} · ${pr.note || 'No note'}`,
        keywords: `${pr.reqId} ${pr.uid} ${pr.requestType} ${pr.status} ${pr.note}`,
        target: { tab: 'config', queryText: pr.uid },
        icon: FileText,
      });
    }
    for (const log of auditLogs) {
      push({
        id: `log_${log.logId}`,
        category: 'Activity Log',
        title: `${log.action} · ${log.targetType}`,
        subtitle: `${log.summary} (${log.actorEmail})`,
        keywords: `${log.logId} ${log.actorEmail} ${log.action} ${log.targetType} ${log.targetId} ${log.summary}`,
        target: { tab: allowedSet.has('activity_log') ? 'activity_log' : 'config', queryText: log.targetId },
        icon: ClipboardList,
      });
    }

    // 11. Currencies, Slabs & Reserves
    for (const c of currencies) {
      push({
        id: `cur_${c.code}`,
        category: 'Currency',
        title: `${c.code} — ${c.name} (${c.symbol})`,
        subtitle: `Min Dep: ${c.minDepositMinor} · Min Wd: ${c.minWithdrawMinor}`,
        keywords: `${c.code} ${c.name} ${c.symbol} ${c.fxPerUsd}`,
        target: { tab: 'config', queryText: c.code },
        icon: Coins,
      });
    }
    for (const r of reserves) {
      push({
        id: `res_${r.currency}`,
        category: 'Reserve',
        title: `${r.currency} Reserve Snapshot`,
        subtitle: `Hot: ${r.hotWalletMinor} · Cold: ${r.coldWalletMinor}`,
        keywords: `${r.currency} reserve hot cold`,
        target: { tab: 'treasury', queryText: r.currency },
        icon: Coins,
      });
    }
    for (const sl of slabs) {
      push({
        id: `slab_${sl.slabId}`,
        category: 'Slab',
        title: `${sl.currency} Slab ${sl.slabNumber}`,
        subtitle: `Stake: ${sl.stakeMinor} · Rake: ${sl.rakeBps}bps`,
        keywords: `${sl.slabId} ${sl.currency} slab ${sl.slabNumber}`,
        target: { tab: 'config', queryText: `${sl.currency} ${sl.slabNumber}` },
        icon: Settings,
      });
    }

    return items;
  }, [
    allowedSet,
    users,
    userContactsByUid,
    merchants,
    wallets,
    depositRequests,
    withdrawals,
    sessions,
    paymentConfigs,
    disputes,
    mcRequests,
    privacyReqs,
    auditLogs,
    currencies,
    slabs,
    reserves,
  ]);

  const filtered = useMemo(() => {
    const q = term.trim().toLowerCase();
    if (!q) return allItems.slice(0, 14);
    const tokens = q.split(/\s+/).filter(Boolean);
    return allItems
      .filter((item) => {
        const hay = `${item.category} ${item.title} ${item.subtitle} ${item.keywords}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 24);
  }, [term, allItems]);

  return (
    <>
      {/* Compact Search Icon Button ONLY inside the Admin Header */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Search users, ID, phone, email, merchants, links (Ctrl+K)"
        aria-label="Open Global Search"
        className="w-9 h-9 rounded-lg bg-slate-950/90 hover:bg-slate-800 border border-slate-700 hover:border-emerald-500 text-slate-200 hover:text-emerald-300 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
      >
        <Search className="w-4 h-4" />
      </button>

      {/* Top-Middle Search Modal */}
      {open && (
        <div
          className="ep-modal-backdrop fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-start justify-center pt-6 sm:pt-14 px-2.5 sm:px-4 pb-3 overflow-y-auto"
          onClick={() => setOpen(false)}
        >
          <div
            className="ep-modal-panel w-full max-w-xl max-h-full overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 border-b border-slate-800 flex items-center gap-2.5">
              <Search className="w-4 h-4 text-emerald-400 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Search User ID, email, phone, Merchant, Moderator, Editor, IP, or link..."
                aria-label="Global admin search input"
                className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-400 outline-none"
              />
              {term && (
                <button
                  type="button"
                  onClick={() => setTerm('')}
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-2 py-1 rounded bg-slate-800 text-[10px] font-mono text-slate-300 hover:text-white cursor-pointer"
              >
                ESC
              </button>
            </div>

            <div className="px-3.5 py-2 border-b border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
              <span>{term.trim() ? `Matches for "${term.trim()}"` : 'Quick Jump, Users, Merchants & System Links'}</span>
              <span className="font-mono">{filtered.length}</span>
            </div>

            <div className="max-h-[60vh] overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500">
                  No matching user ID, phone, email, merchant, moderator, editor, IP, or link found.
                </div>
              ) : (
                <ul className="divide-y divide-slate-800/70">
                  {filtered.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onNavigate(item.target);
                            setOpen(false);
                            setTerm('');
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/90 transition-colors flex items-center gap-3 cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-emerald-400 shrink-0">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-white truncate">{item.title}</span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-mono uppercase text-slate-300 shrink-0">
                                {item.category}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
