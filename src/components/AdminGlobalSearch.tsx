import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Coins,
  CreditCard,
  FileText,
  Globe,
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
  queryText?: string;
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

export function AdminGlobalSearch({
  allowedTabs,
  users,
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const allowedSet = useMemo(() => new Set(allowedTabs.map((t) => t.id)), [allowedTabs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  const allItems = useMemo<SearchResultItem[]>(() => {
    const items: SearchResultItem[] = [];
    const push = (item: SearchResultItem) => {
      if (allowedSet.has(item.target.tab)) items.push(item);
    };

    // 1. Static functions & sections directory
    const sectionDirectory: Array<{
      id: string;
      title: string;
      subtitle: string;
      keywords: string;
      target: AdminSearchTarget;
      icon: typeof Search;
    }> = [
      { id: 'fn_treasury', title: 'Treasury & Solvency Comparison', subtitle: 'Hot/cold wallet reserves & coverage ledger', keywords: 'treasury reserve solvency hot cold wallet balance coverage', target: { tab: 'treasury' }, icon: Coins },
      { id: 'fn_deposits', title: 'Deposits Management', subtitle: 'Approve, reject & auto-match deposit requests', keywords: 'deposit payment trxid binance bkash nagad rocket approve reject credit', target: { tab: 'deposit_withdraw', dwSection: 'deposits' }, icon: CreditCard },
      { id: 'fn_withdrawals', title: 'Withdrawals & P2P Disputes', subtitle: 'Manage payout requests, holds & maker-checker', keywords: 'withdrawal payout p2p dispute refund escrow maker checker approve hold', target: { tab: 'deposit_withdraw', dwSection: 'withdrawals' }, icon: WalletIcon },
      { id: 'fn_users', title: 'Users & Credits', subtitle: 'Create, freeze, delete, grant credits & set roles', keywords: 'user account member credit grant role admin moderator editor freeze delete password reset', target: { tab: 'telemetry' }, icon: Users },
      { id: 'fn_telemetry', title: 'Session Telemetry & IP/Device Tracking', subtitle: 'IP address, country, geo, ASN, ISP, VPN, device model, camera & mic', keywords: 'ip tracking telemetry session device model name mac address country location geo asn isp vpn proxy camera mic microphone', target: { tab: 'telemetry' }, icon: Activity },
      { id: 'fn_referrals', title: 'Referrals & MLM', subtitle: 'Referral chains, bonus percentages & parent tree', keywords: 'referral mlm invite bonus commission tree code parent affiliate', target: { tab: 'referrals' }, icon: Globe },
      { id: 'fn_merchants', title: 'Payment Merchants', subtitle: 'Merchant receiving accounts, QR codes & rails', keywords: 'merchant payment gateway bank card ewallet crypto qr receiving account', target: { tab: 'merchants' }, icon: CreditCard },
      { id: 'fn_p2p', title: 'P2P Marketplace & Disputes', subtitle: 'Escrow orders, appeals, ads, KYC matching, 2FA, fees & risk alerts', keywords: 'p2p marketplace escrow dispute appeal order ad merchant 2fa totp kyc fee audit risk alert release refund', target: { tab: 'p2p' }, icon: Shield },
      { id: 'fn_support', title: 'Live Chat Support', subtitle: 'Customer support threads & replies', keywords: 'live chat support customer service message ticket thread', target: { tab: 'support' }, icon: MessageSquare },
      { id: 'fn_music', title: 'Custom Music', subtitle: 'Upload & manage opening audio & game sounds', keywords: 'music audio sound volume upload opening theme', target: { tab: 'music' }, icon: Music },
      { id: 'fn_themes', title: 'Themes & Margins', subtitle: 'Appearance, colors, banners & board margins', keywords: 'theme color appearance margin logo banner ui design', target: { tab: 'themes' }, icon: Palette },
      { id: 'fn_config', title: 'Configuration & Flags', subtitle: 'Kill switches, geo-fence, slabs, currencies & policies', keywords: 'config configuration flags maintenance geo fence restricted countries policy terms privacy slab timer rake', target: { tab: 'config' }, icon: Settings },
      { id: 'fn_qa', title: 'QA Suite', subtitle: 'Run automated platform verification checks', keywords: 'qa test suite audit check verify diagnostic', target: { tab: 'qa' }, icon: Shield },
    ];
    sectionDirectory.forEach((s) => push({ ...s, category: 'Section' }));

    // 2. Users
    for (const u of users) {
      push({
        id: `usr_${u.uid}`,
        category: 'User',
        title: `${u.displayName || 'User'} (${u.role})`,
        subtitle: `ID: ${u.accountId || u.uid.slice(0, 12)} · Ref: ${u.referralCode || '-'} · ${u.status}`,
        keywords: `${u.uid} ${u.accountId || ''} ${u.displayName} ${u.referralCode} ${u.role} ${u.status} ${u.defaultCurrency} ${u.kycTier}`,
        target: { tab: 'telemetry', queryText: u.displayName || u.uid },
        icon: Users,
      });
    }

    // 3. Wallets
    for (const w of wallets) {
      push({
        id: `wal_${w.walletId}`,
        category: 'Wallet',
        title: `${w.currency} Wallet · ${w.uid.slice(0, 12)}`,
        subtitle: `Available: ${w.availableCashMinor} · Escrow: ${w.escrowLockedMinor} · Bonus: ${w.lockedRefBonusMinor}`,
        keywords: `${w.walletId} ${w.uid} ${w.currency} ${w.availableCashMinor} ${w.escrowLockedMinor} ${w.lockedRefBonusMinor}`,
        target: { tab: 'telemetry', queryText: w.uid },
        icon: WalletIcon,
      });
    }

    // 4. Deposit requests
    for (const d of depositRequests) {
      push({
        id: `dep_${d.orderId}`,
        category: 'Deposit',
        title: `${d.paymentMethod} ${d.amountLocal} ${d.paymentCurrency} (${d.status})`,
        subtitle: `Order: ${d.orderId} · TrxID: ${d.trxId} · Sender: ${d.senderNumber || '-'}`,
        keywords: `${d.orderId} ${d.userId} ${d.trxId} ${d.senderNumber} ${d.paymentMethod} ${d.paymentCurrency} ${d.ledgerCurrency} ${d.amountLocal} ${d.status}`,
        target: { tab: 'deposit_withdraw', dwSection: 'deposits', queryText: d.trxId || d.orderId },
        icon: CreditCard,
      });
    }

    // 5. Withdrawals
    for (const w of withdrawals) {
      push({
        id: `wd_${w.withdrawalId}`,
        category: 'Withdrawal',
        title: `${w.currency} ${w.grossAmountMinor} (${w.status})`,
        subtitle: `Dest: ${w.destination} · ${w.payoutProvider || w.payoutMethod}`,
        keywords: `${w.withdrawalId} ${w.uid} ${w.currency} ${w.grossAmountMinor} ${w.netPayoutMinor} ${w.destination} ${w.payoutMethod} ${w.payoutProvider || ''} ${w.status}`,
        target: { tab: 'deposit_withdraw', dwSection: 'withdrawals', queryText: w.withdrawalId },
        icon: WalletIcon,
      });
    }

    // 6. Session Telemetry
    for (const s of sessions) {
      push({
        id: `ses_${s.sessionId}`,
        category: 'Telemetry',
        title: `${s.displayName || s.email || s.phone || s.deviceId} · ${s.ipAddress}`,
        subtitle: `${s.deviceName || s.deviceModel || 'Unknown device'} · ${s.countryName || s.geoCountry} · ${s.asn}${s.referredByCode ? ` · Ref: ${s.referredByCode}` : ''}`,
        keywords: `${s.sessionId} ${s.uid} ${s.displayName || ''} ${s.email || ''} ${s.phone || ''} ${s.ipAddress} ${s.deviceId} ${s.deviceName || ''} ${s.deviceModel || ''} ${s.osName || ''} ${s.browserName || ''} ${s.countryName || ''} ${s.geoCountry} ${s.location || ''} ${s.asn} ${s.isp || ''} ${s.referredByCode || ''} ${s.authMethod || ''} ${s.isVpnProxy ? 'vpn proxy flagged' : 'clean'} ${s.cameraPermission || ''} ${s.micPermission || ''}`,
        target: { tab: 'telemetry', queryText: s.ipAddress || s.deviceId },
        icon: Activity,
      });
    }

    // 7. Payment configs
    for (const p of paymentConfigs) {
      push({
        id: `pay_${p.configId}`,
        category: 'Payment Rail',
        title: `${p.displayName} (${p.currencyCode})`,
        subtitle: `${p.category} · ${p.direction} · ${p.receivingAccount || 'No account'}`,
        keywords: `${p.configId} ${p.currencyCode} ${p.category} ${p.providerId} ${p.displayName} ${p.direction} ${p.receivingAccount} ${p.network || ''} ${p.enabled ? 'enabled' : 'disabled'}`,
        target: { tab: 'merchants', queryText: p.displayName },
        icon: CreditCard,
      });
    }

    // 8. Disputes, Maker-Checker, Privacy & Audit Logs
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
        category: 'Audit Log',
        title: `${log.action} · ${log.targetType}`,
        subtitle: `${log.summary} (${log.actorEmail})`,
        keywords: `${log.logId} ${log.actorEmail} ${log.action} ${log.targetType} ${log.targetId} ${log.summary}`,
        target: { tab: 'config', queryText: log.targetId },
        icon: FileText,
      });
    }

    // 9. Currencies, Slabs & Reserves
    for (const c of currencies) {
      push({
        id: `cur_${c.code}`,
        category: 'Currency',
        title: `${c.code} — ${c.name} (${c.symbol})`,
        subtitle: `Min Dep: ${c.minDepositMinor} · Min Wd: ${c.minWithdrawMinor} · Fee: ${c.platformFeeBps}bps`,
        keywords: `${c.code} ${c.name} ${c.symbol} ${c.fxPerUsd} ${c.depositsEnabled ? 'deposits on' : 'deposits off'} ${c.withdrawalsEnabled ? 'withdrawals on' : 'withdrawals off'}`,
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
        keywords: `${r.currency} reserve hot cold ${r.hotWalletMinor} ${r.coldWalletMinor}`,
        target: { tab: 'treasury', queryText: r.currency },
        icon: Coins,
      });
    }
    for (const sl of slabs) {
      push({
        id: `slab_${sl.slabId}`,
        category: 'Slab',
        title: `${sl.currency} Slab ${sl.slabNumber}`,
        subtitle: `Stake: ${sl.stakeMinor} · Rake: ${sl.rakeBps}bps · Timer: ${sl.timerSeconds}s`,
        keywords: `${sl.slabId} ${sl.currency} slab ${sl.slabNumber} ${sl.stakeMinor} ${sl.rakeBps} ${sl.timerSeconds}`,
        target: { tab: 'config', queryText: `${sl.currency} ${sl.slabNumber}` },
        icon: Settings,
      });
    }

    return items;
  }, [
    allowedSet,
    users,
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
    if (!q) return allItems.slice(0, 12);
    const tokens = q.split(/\s+/).filter(Boolean);
    return allItems
      .filter((item) => {
        const hay = `${item.category} ${item.title} ${item.subtitle} ${item.keywords}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 18);
  }, [term, allItems]);

  return (
    <div ref={containerRef} className="relative w-full sm:w-56 md:w-64 lg:w-72 shrink-0">
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={term}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setTerm(e.target.value);
            setOpen(true);
          }}
          placeholder="Search users, IP, ID, config..."
          aria-label="Global admin search"
          className="w-full h-9 pl-8 pr-12 rounded-lg bg-slate-950/90 border border-slate-700/90 focus:border-emerald-500 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500 transition-colors"
        />
        {term ? (
          <button
            type="button"
            onClick={() => {
              setTerm('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-2 p-0.5 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <span className="hidden md:inline-block absolute right-2 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[9px] font-mono text-slate-400 pointer-events-none">
            Ctrl+K
          </span>
        )}
      </div>

      {open && (
        <div className="absolute right-0 mt-2 w-[min(92vw,420px)] max-h-[65vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl z-50">
          <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span>{term.trim() ? `Matches for "${term.trim()}"` : 'Quick Jump & Sections'}</span>
            <span className="font-mono">{filtered.length}</span>
          </div>

          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500">
              No matching function, user, payment, IP, or config found.
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80">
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
                      className="w-full px-3 py-2.5 text-left hover:bg-slate-800/90 transition-colors flex items-center gap-2.5 cursor-pointer"
                    >
                      <div className="w-7 h-7 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-emerald-400 shrink-0">
                        <Icon className="w-3.5 h-3.5" />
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
      )}
    </div>
  );
}
