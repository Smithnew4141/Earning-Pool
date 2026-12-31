import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, ChevronRight, Crown, Layers, Play, Plus, Table2, X } from 'lucide-react';
import {
  sfxAnnouncement,
  sfxCoinsArrive,
  sfxCoinsFly,
  sfxJoinSeat,
  sfxLockCountdown,
  sfxNewRound,
  sfxSettle,
  sfxSpinStart,
  sfxTick,
  sfxWin,
} from '../lib/audio';
import { computePoolMath, formatMinor, POOL_SEATS } from '../lib/config';
import {
  addRobotSeatsToRoom,
  cancelAndRefundExpiredLockedRoom,
  claimSettledRoomSeat,
  FAKE_TEST_PLAYER_NAMES,
  generateRobotSeat,
  getBotMainWalletMinor,
  joinSlabPool,
  settleLockedRoom,
} from '../lib/ledgerEngine';
import {
  APPEARANCE_UPDATED_EVENT,
  FELT_THEME_STYLES,
  fetchPlatformAppearance,
  getCachedAppearance,
  RAIL_THEME_STYLES,
} from '../lib/platformApi';
import type { CurrencyCode, DrawRecord, PlatformAppearanceConfig, Room, SlabConfig, SystemFlags, Wallet } from '../types/platform';
import vipAvatar1 from '../assets/images/vip/avatar_1.jpg';
import vipAvatar2 from '../assets/images/vip/avatar_2.jpg';
import vipAvatar3 from '../assets/images/vip/avatar_3.jpg';
import vipAvatar4 from '../assets/images/vip/avatar_4.jpg';
import vipAvatar5 from '../assets/images/vip/avatar_5.jpg';
import vipAvatar6 from '../assets/images/vip/avatar_6.jpg';
import vipLoungeBg from '../assets/images/vip/lounge_bg.jpg';

const VIP_AVATAR_IMAGES = [
  vipAvatar1,
  vipAvatar2,
  vipAvatar3,
  vipAvatar4,
  vipAvatar5,
  vipAvatar6,
] as const;

const RAIL_STUD_POSITIONS = [
  { left: '24%', top: '3.2%' },
  { left: '38%', top: '1.6%' },
  { left: '62%', top: '1.6%' },
  { left: '76%', top: '3.2%' },
  { left: '24%', top: '96.8%' },
  { left: '38%', top: '98.4%' },
  { left: '62%', top: '98.4%' },
  { left: '76%', top: '96.8%' },
  { left: '2.2%', top: '50%' },
  { left: '97.8%', top: '50%' },
] as const;

const TIMER_DIAL_TICKS = Array.from({ length: 24 }, (_, i) => i * 15);

// Distinct vibrant colors for each individual Slab button inside the Slab selector
const SLAB_BUTTON_COLORS = [
  'bg-gradient-to-b from-emerald-500 to-emerald-700 border-emerald-200 text-white',
  'bg-gradient-to-b from-sky-500 to-blue-700 border-sky-200 text-white',
  'bg-gradient-to-b from-violet-500 to-purple-700 border-violet-200 text-white',
  'bg-gradient-to-b from-rose-500 to-red-700 border-rose-200 text-white',
  'bg-gradient-to-b from-amber-500 to-orange-700 border-amber-200 text-white',
  'bg-gradient-to-b from-teal-500 to-cyan-700 border-teal-200 text-white',
  'bg-gradient-to-b from-fuchsia-500 to-pink-700 border-fuchsia-200 text-white',
  'bg-gradient-to-b from-indigo-500 to-blue-800 border-indigo-200 text-white',
  'bg-gradient-to-b from-lime-500 to-green-700 border-lime-200 text-slate-950',
  'bg-gradient-to-b from-orange-500 to-amber-800 border-orange-200 text-white',
  'bg-gradient-to-b from-cyan-500 to-sky-800 border-cyan-200 text-white',
  'bg-gradient-to-b from-pink-500 to-rose-800 border-pink-200 text-white',
] as const;

interface PoolBoardProps {
  uid: string | null;
  displayName: string;
  currency: CurrencyCode;
  slabs: SlabConfig[];
  selectedSlabNum: number;
  autoRejoin: boolean;
  forceFastForward: boolean;
  rooms: Room[];
  wallet: Wallet | null;
  flags: SystemFlags;
  serverTimeOffsetMs: number;
  demoCreditsMinor: number;
  demoRoom: Room | null;
  onUpdateDemoCredits: (nextMinor: number) => void;
  onUpdateDemoRoom: (slabId: string, room: Room | null) => void;
  onRecordDemoDraw: (draw: DrawRecord) => void;
  onAddCustomBalance?: (amountMinor: number) => Promise<void> | void;
  onSelectSlab: (slabNumber: number) => void;
  onClearFastForward: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
  hasRealDeposit?: boolean;
  onOpenHowToPlay?: () => void;
  onGoToDeposit?: () => void;
}

// Elliptically anchored seat positions hugging the walnut/gold oval rim closely
const SEAT_SLOTS = [
  { label: 'Seat 1', xPct: 23, yPct: 17, posClass: 'top-[17%] left-[23%] -translate-x-1/2 -translate-y-1/2' },
  { label: 'Seat 2', xPct: 77, yPct: 17, posClass: 'top-[17%] left-[77%] -translate-x-1/2 -translate-y-1/2' },
  { label: 'Seat 3', xPct: 9, yPct: 50, posClass: 'top-[50%] left-[8.5%] sm:left-[9%] -translate-x-1/2 -translate-y-1/2' },
  { label: 'Seat 4', xPct: 91, yPct: 50, posClass: 'top-[50%] left-[91.5%] sm:left-[91%] -translate-x-1/2 -translate-y-1/2' },
  { label: 'Seat 5', xPct: 26, yPct: 83, posClass: 'top-[83%] left-[26%] -translate-x-1/2 -translate-y-1/2' },
  { label: 'Seat 6', xPct: 74, yPct: 83, posClass: 'top-[83%] left-[74%] -translate-x-1/2 -translate-y-1/2' },
] as const;

const FLYING_COINS = [
  { ox: -2.2, oy: -1.6, delayMs: 0, durMs: 740, sizeClass: 'w-4 h-4 sm:w-5 sm:h-5' },
  { ox: 2.0, oy: -1.8, delayMs: 70, durMs: 780, sizeClass: 'w-3.5 h-3.5 sm:w-4.5 sm:h-4.5' },
  { ox: -2.8, oy: 1.2, delayMs: 140, durMs: 760, sizeClass: 'w-4 h-4 sm:w-5 sm:h-5' },
  { ox: 2.6, oy: 1.4, delayMs: 210, durMs: 800, sizeClass: 'w-3.5 h-3.5 sm:w-4.5 sm:h-4.5' },
  { ox: -0.9, oy: -2.4, delayMs: 280, durMs: 750, sizeClass: 'w-4 h-4 sm:w-5 sm:h-5' },
  { ox: 1.1, oy: 2.2, delayMs: 350, durMs: 790, sizeClass: 'w-3.5 h-3.5 sm:w-4.5 sm:h-4.5' },
  { ox: -1.5, oy: 0.4, delayMs: 420, durMs: 760, sizeClass: 'w-4 h-4 sm:w-5 sm:h-5' },
  { ox: 0.4, oy: -0.6, delayMs: 490, durMs: 770, sizeClass: 'w-3.5 h-3.5 sm:w-4.5 sm:h-4.5' },
] as const;

const AVATAR_SKIN_TONES = ['#F2C9A0', '#C68642', '#E8BEAC', '#A66E4E', '#F1C27D', '#D99E76'];

const ROBOT_INITIAL_DELAY_MS = 5_000;
const ROBOT_RANDOM_MIN_MS = 1_800;
const ROBOT_RANDOM_MAX_MS = 4_200;
const ROBOT_FILL_AFTER_USER_JOIN_MS = 15_000;

export function makeLocalSandboxRoom(slab: SlabConfig, count = 0, cycle = 1): Room {
  const now = Date.now();
  const roomId = `demo_${slab.currency}_${slab.slabNumber}_${cycle}_${now}`;
  const seatUids: string[] = [];
  const seatNames: string[] = [];
  const seatBalancesMinor: number[] = [];

  for (let i = 0; i < count; i++) {
    if (count === 5 && i < FAKE_TEST_PLAYER_NAMES.length) {
      const n = FAKE_TEST_PLAYER_NAMES[i];
      seatUids.push(`demo_bot_${i + 1}`);
      seatNames.push(n);
      seatBalancesMinor.push(getBotMainWalletMinor(n, slab.currency, i));
    } else {
      const bot = generateRobotSeat({
        existingNames: seatNames,
        existingUids: seatUids,
        currency: slab.currency,
        roomId,
        slotIndex: i,
        stakeMinor: slab.stakeMinor,
      });
      seatUids.push(bot.uid);
      seatNames.push(bot.name);
      seatBalancesMinor.push(bot.balanceMinor);
    }
  }

  return {
    roomId,
    currency: slab.currency,
    slabId: slab.slabId,
    slabNumber: slab.slabNumber,
    stakeMinor: slab.stakeMinor,
    rakeBps: slab.rakeBps,
    timerSeconds: slab.timerSeconds,
    cycle,
    status: count >= POOL_SEATS ? 'LOCKED_20S' : 'WAITING',
    seatCount: count,
    seatUids,
    seatNames,
    seatBalancesMinor,
    autoRejoinUids: [],
    commitHash: 'demo_preview_commit_hash',
    commitEnvelope: '',
    serverSeedRevealed: '',
    winnerUid: '',
    winnerName: '',
    winnerPayoutMinor: 0,
    houseRakeMinor: 0,
    lockStartedAtMs: count >= POOL_SEATS ? now : 0,
    drawAtMs: count >= POOL_SEATS ? now + slab.timerSeconds * 1000 : 0,
    waitExpiresAtMs: now + 300_000,
    isSandbox: true,
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
  };
}

function appendLocalRobotSeats(room: Room, count: number): Room {
  if (room.status !== 'WAITING' || room.seatCount >= POOL_SEATS || count <= 0) return room;
  const toAdd = Math.min(count, POOL_SEATS - room.seatCount);
  const nextUids = [...room.seatUids];
  const nextNames = [...room.seatNames];
  const nextBalances =
    room.seatBalancesMinor && room.seatBalancesMinor.length === room.seatUids.length
      ? [...room.seatBalancesMinor]
      : room.seatNames.map((n, i) => getBotMainWalletMinor(n, room.currency, i));

  for (let i = 0; i < toAdd; i++) {
    const bot = generateRobotSeat({
      existingNames: nextNames,
      existingUids: nextUids,
      currency: room.currency,
      roomId: room.roomId,
      slotIndex: nextUids.length,
      stakeMinor: room.stakeMinor,
    });
    nextUids.push(bot.uid);
    nextNames.push(bot.name);
    nextBalances.push(bot.balanceMinor);
  }

  const now = Date.now();
  const isLocked = nextUids.length >= POOL_SEATS;
  return {
    ...room,
    seatCount: nextUids.length,
    seatUids: nextUids,
    seatNames: nextNames,
    seatBalancesMinor: nextBalances,
    status: isLocked ? 'LOCKED_20S' : 'WAITING',
    lockStartedAtMs: isLocked ? now : 0,
    drawAtMs: isLocked ? now + room.timerSeconds * 1000 : 0,
    updatedAt: new Date(now).toISOString(),
  };
}

function PlayerAvatarSvg({ seed, name }: { seed: number; name?: string }) {
  const [imgFailed, setImgFailed] = useState(false);
  const avatarSrc = VIP_AVATAR_IMAGES[((seed % VIP_AVATAR_IMAGES.length) + VIP_AVATAR_IMAGES.length) % VIP_AVATAR_IMAGES.length];
  const fallbackBg = AVATAR_SKIN_TONES[((seed % AVATAR_SKIN_TONES.length) + AVATAR_SKIN_TONES.length) % AVATAR_SKIN_TONES.length];
  const initial = (name || 'P').trim().charAt(0).toUpperCase() || 'P';

  if (imgFailed) {
    return (
      <div
        className="w-full h-full flex items-center justify-center font-display font-black text-slate-950 text-xs sm:text-base"
        style={{ background: `radial-gradient(circle at 35% 30%, #FEF3C7 0%, ${fallbackBg} 70%, #78350F 100%)` }}
        aria-hidden="true"
      >
        {initial}
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden rounded-full bg-[#12101A]">
      <img
        src={avatarSrc}
        alt=""
        loading="eager"
        decoding="async"
        draggable={false}
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover object-top scale-[1.06] select-none pointer-events-none"
      />
      <div
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          boxShadow: 'inset 0 2px 5px rgba(255,243,196,0.22), inset 0 -4px 8px rgba(0,0,0,0.45)',
        }}
        aria-hidden="true"
      />
    </div>
  );
}

function PotCoinStackIcon() {
  return (
    <svg viewBox="0 0 20 20" className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true">
      <ellipse cx="10" cy="14.5" rx="7" ry="2.8" fill="#92400E" />
      <ellipse cx="10" cy="13.5" rx="7" ry="2.8" fill="#D97706" />
      <ellipse cx="10" cy="10.8" rx="7" ry="2.8" fill="#B45309" />
      <ellipse cx="10" cy="9.8" rx="7" ry="2.8" fill="#F59E0B" />
      <ellipse cx="10" cy="7.1" rx="7" ry="2.8" fill="#CA8A04" />
      <ellipse cx="10" cy="6.1" rx="7" ry="2.8" fill="#FDE047" />
      <ellipse cx="10" cy="6.1" rx="4.8" ry="1.6" fill="none" stroke="#FEF9C3" strokeWidth="0.8" opacity="0.85" />
    </svg>
  );
}

export function PoolBoard({
  uid,
  displayName,
  currency,
  slabs,
  selectedSlabNum,
  autoRejoin,
  forceFastForward,
  rooms,
  wallet,
  flags,
  serverTimeOffsetMs,
  demoCreditsMinor,
  demoRoom,
  onUpdateDemoCredits,
  onUpdateDemoRoom,
  onRecordDemoDraw,
  onSelectSlab,
  onClearFastForward,
  onNotify,
  hasRealDeposit = false,
  onGoToDeposit,
}: PoolBoardProps) {
  const currencySlabs = useMemo(
    () => slabs.filter((s) => s.currency === currency).sort((a, b) => a.slabNumber - b.slabNumber),
    [slabs, currency]
  );

  const [busy, setBusy] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [spotlightSeat, setSpotlightSeat] = useState<number | null>(null);
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [winnerBanner, setWinnerBanner] = useState<{
    name: string;
    payoutMinor: number;
    isMe: boolean;
    winnerUid: string;
    winnerRoomIdx: number;
  } | null>(null);
  const [payoutPhase, setPayoutPhase] = useState<'idle' | 'announce' | 'flying' | 'arrived'>('idle');
  const [coinsLaunched, setCoinsLaunched] = useState<boolean>(false);
  const [showTablePicker, setShowTablePicker] = useState<'table' | 'slab' | null>(null);
  const [showAddToPoolModal, setShowAddToPoolModal] = useState<boolean>(false);
  const [transferDir, setTransferDir] = useState<'toPool' | 'toMain'>('toPool');
  const [transferAmountInput, setTransferAmountInput] = useState<string>('5');
  const [dismissedLiveRoomIds, setDismissedLiveRoomIds] = useState<string[]>([]);
  const [settleRetryTick, setSettleRetryTick] = useState<number>(0);
  const [appearance, setAppearance] = useState<PlatformAppearanceConfig>(() => getCachedAppearance());

  useEffect(() => {
    let active = true;
    void fetchPlatformAppearance().then((cfg) => {
      if (active) setAppearance(cfg);
    });
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<PlatformAppearanceConfig>).detail;
      if (detail) setAppearance(detail);
    };
    window.addEventListener(APPEARANCE_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.removeEventListener(APPEARANCE_UPDATED_EVENT, onUpdated);
    };
  }, []);

  const feltStyle = FELT_THEME_STYLES[appearance.feltTheme] || FELT_THEME_STYLES.emerald;
  const railStyle = RAIL_THEME_STYLES[appearance.railTheme] || RAIL_THEME_STYLES.walnut_gold;

  const poolStorageKey = `ep_pool_balance_v1:${uid || 'demo'}:${currency}`;
  const [poolBalanceMinor, setPoolBalanceMinor] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(`ep_pool_balance_v1:${uid || 'demo'}:${currency}`);
      const parsed = raw ? Number(raw) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
    } catch {
      return 0;
    }
  });

  const poolBalanceRef = useRef<number>(poolBalanceMinor);
  const effectivePoolBalanceRef = useRef<number>(poolBalanceMinor);
  poolBalanceRef.current = poolBalanceMinor;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(poolStorageKey);
      const parsed = raw ? Number(raw) : 0;
      const safe = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
      poolBalanceRef.current = safe;
      effectivePoolBalanceRef.current = safe;
      setPoolBalanceMinor(safe);
    } catch {
      poolBalanceRef.current = 0;
      effectivePoolBalanceRef.current = 0;
      setPoolBalanceMinor(0);
    }
  }, [poolStorageKey]);

  const persistPoolBalance = (nextMinor: number) => {
    const safe = Math.max(0, Math.floor(nextMinor));
    poolBalanceRef.current = safe;
    effectivePoolBalanceRef.current = safe;
    setPoolBalanceMinor(safe);
    try {
      localStorage.setItem(poolStorageKey, String(safe));
    } catch {
      // ignore storage errors
    }
  };

  const lastTickSecRef = useRef<number | null>(null);
  const lastFillTickSecRef = useRef<number | null>(null);
  const prevStatusRef = useRef<string | null>(null);
  const spinTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const payoutTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const autoSettledRoomRef = useRef<string | null>(null);
  const settleRetriesRef = useRef<Record<string, number>>({});
  const settleRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoNextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const robotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const robotBusyRef = useRef<boolean>(false);
  const userJoinedAtByRoomRef = useRef<Record<string, number>>({});
  const fillDeadlineByRoomRef = useRef<Record<string, number>>({});
  const randomNextJoinRef = useRef<Record<string, number>>({});
  const claimedRoomsRef = useRef<Set<string>>(new Set());
  const refundedRoomsRef = useRef<Set<string>>(new Set());
  const settledBannerRoomRef = useRef<string | null>(null);
  const activeRoomRef = useRef<Room | null>(null);
  const usingDemoTableRef = useRef<boolean>(true);
  const serverTimeOffsetRef = useRef<number>(serverTimeOffsetMs);
  const slabKeyRef = useRef<string>('');
  const onUpdateDemoRoomRef = useRef(onUpdateDemoRoom);
  const onNotifyRef = useRef(onNotify);
  onUpdateDemoRoomRef.current = onUpdateDemoRoom;
  onNotifyRef.current = onNotify;
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const schedule = () => {
      if (cancelled) return;
      const room = activeRoomRef.current;
      const isActiveTick =
        room &&
        (room.status === 'LOCKED_20S' ||
          (room.status === 'WAITING' && room.seatCount > 0));
      const delayMs = isActiveTick ? 250 : 1000;
      timerId = setTimeout(() => {
        if (cancelled) return;
        if (typeof document === 'undefined' || !document.hidden) {
          setNowMs(Date.now());
        }
        schedule();
      }, delayMs);
    };

    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    schedule();
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (timerId) clearTimeout(timerId);
    };
  }, []);

  const clearPayoutSequence = () => {
    for (const id of payoutTimersRef.current) clearTimeout(id);
    payoutTimersRef.current = [];
    setCoinsLaunched(false);
    setPayoutPhase('idle');
  };

  const triggerPayoutSequence = (info: {
    name: string;
    payoutMinor: number;
    isMe: boolean;
    winnerUid: string;
    winnerRoomIdx: number;
  }) => {
    clearPayoutSequence();
    setWinnerBanner(info);
    setPayoutPhase('announce');
    sfxAnnouncement(info.name, info.isMe);
    const tFanfare = setTimeout(() => {
      if (info.isMe) sfxWin();
      else sfxSettle();
    }, 450);
    const tFly = setTimeout(() => {
      setPayoutPhase('flying');
      sfxCoinsFly();
      const tLaunch = setTimeout(() => setCoinsLaunched(true), 40);
      payoutTimersRef.current.push(tLaunch);
    }, 1250);
    const tArrive = setTimeout(() => {
      setPayoutPhase('arrived');
      sfxCoinsArrive();
    }, 2550);
    payoutTimersRef.current.push(tFanfare, tFly, tArrive);
  };

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) clearInterval(spinTimerRef.current);
      if (settleRetryTimerRef.current) clearTimeout(settleRetryTimerRef.current);
      for (const id of payoutTimersRef.current) clearTimeout(id);
    };
  }, []);

  const selectedSlab = currencySlabs.find((s) => s.slabNumber === selectedSlabNum) || currencySlabs[0];
  const slabKey = selectedSlab ? selectedSlab.slabId : '';

  const liveSlabRooms = useMemo(
    () =>
      rooms
        .filter((r) => r.currency === currency && selectedSlab && r.slabId === selectedSlab.slabId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [rooms, currency, selectedSlab]
  );

  const liveActiveRoom =
    liveSlabRooms.find((r) => r.status === 'LOCKED_20S') ||
    liveSlabRooms.find((r) => r.status === 'WAITING') ||
    liveSlabRooms[0] ||
    null;

  const isLiveTerminal =
    liveActiveRoom?.status === 'SETTLED' || liveActiveRoom?.status === 'CANCELLED_REFUND';
  const isLiveDismissed = Boolean(
    liveActiveRoom && dismissedLiveRoomIds.includes(liveActiveRoom.roomId)
  );
  const isLiveActivelyCelebrating = Boolean(
    liveActiveRoom &&
      !isLiveDismissed &&
      (isSpinning || busy === 'settle' || winnerBanner !== null)
  );

  const usingDemoTable =
    !uid ||
    !hasRealDeposit ||
    !liveActiveRoom ||
    (isLiveTerminal && (isLiveDismissed || Boolean(demoRoom)) && !isLiveActivelyCelebrating);

  // Ensure demo playground immediately looks alive with simulated players when user hasn't deposited yet.
  // Do NOT auto-spawn a replacement demo room while a live settled room is still celebrating.
  useEffect(() => {
    if (!selectedSlab || demoRoom) return;
    const liveUpdatedMs = liveActiveRoom ? Date.parse(liveActiveRoom.updatedAt) : NaN;
    const isStaleTerminal =
      isLiveTerminal && Number.isFinite(liveUpdatedMs) && Date.now() - liveUpdatedMs > 15_000;
    const shouldSpawnForTerminal =
      isLiveTerminal && (isLiveDismissed || isStaleTerminal) && !isLiveActivelyCelebrating;
    if (!uid || !hasRealDeposit || !liveActiveRoom || shouldSpawnForTerminal) {
      const initialSeats = !hasRealDeposit ? 4 : 0;
      onUpdateDemoRoomRef.current(selectedSlab.slabId, makeLocalSandboxRoom(selectedSlab, initialSeats));
    }
  }, [
    selectedSlab?.slabId,
    demoRoom,
    uid,
    hasRealDeposit,
    liveActiveRoom?.status,
    liveActiveRoom?.roomId,
    liveActiveRoom?.updatedAt,
    isLiveTerminal,
    isLiveDismissed,
    isLiveActivelyCelebrating,
  ]);

  const fallbackDemoRoom = useMemo(() => {
    if (!selectedSlab) return null;
    return demoRoom || makeLocalSandboxRoom(selectedSlab, !hasRealDeposit ? 4 : 0);
  }, [demoRoom, selectedSlab, hasRealDeposit]);

  const activeRoom = usingDemoTable ? fallbackDemoRoom : liveActiveRoom;
  activeRoomRef.current = activeRoom;
  usingDemoTableRef.current = usingDemoTable;
  slabKeyRef.current = slabKey;

  const activeSeatTotal =
    activeRoom && activeRoom.status !== 'SETTLED' && activeRoom.status !== 'CANCELLED_REFUND'
      ? Math.max(POOL_SEATS, activeRoom.seatCount)
      : POOL_SEATS;

  const poolMath = selectedSlab
    ? computePoolMath(selectedSlab.stakeMinor, selectedSlab.rakeBps, activeSeatTotal)
    : { totalPoolMinor: 0, winnerPayoutMinor: 0, houseRakeMinor: 0 };

  const livePotMinor =
    activeRoom && activeRoom.status !== 'SETTLED' && activeRoom.status !== 'CANCELLED_REFUND'
      ? activeRoom.seatCount > 0
        ? activeRoom.seatCount * (selectedSlab?.stakeMinor ?? 0)
        : poolMath.totalPoolMinor
      : poolMath.totalPoolMinor;

  const isLiveWalletMode = Boolean(hasRealDeposit && uid);
  const rawLiveAvailableMinor = wallet?.availableCashMinor ?? 0;
  // In live mode, Pool Balance is a dedicated allocated sub-balance inside availableCashMinor
  // (keeping Main + Pool === availableCashMinor without violating Firestore ledger invariants).
  // Without real deposits, users cannot play with fake credits — they see live Demo Playing only.
  const effectivePoolBalanceMinor = isLiveWalletMode
    ? Math.min(poolBalanceMinor, rawLiveAvailableMinor)
    : 0;
  effectivePoolBalanceRef.current = effectivePoolBalanceMinor;
  const effectiveMainBalanceMinor = isLiveWalletMode
    ? Math.max(0, rawLiveAvailableMinor - effectivePoolBalanceMinor)
    : 0;
  const effectiveBalanceMinor = effectivePoolBalanceMinor;
  const hasPlayableRealFunds = Boolean(
    isLiveWalletMode && (rawLiveAvailableMinor > 0 || effectivePoolBalanceMinor > 0)
  );

  const minPoolTransferMajor = 5;
  const minPoolTransferMinor = minPoolTransferMajor * 100;

  const serverNowMs = usingDemoTable ? nowMs : nowMs + serverTimeOffsetMs;
  const remainingMs =
    activeRoom && activeRoom.status === 'LOCKED_20S' && activeRoom.drawAtMs > 0
      ? forceFastForward
        ? 0
        : Math.max(0, activeRoom.drawAtMs - serverNowMs)
      : null;
  const remainingSec = remainingMs !== null ? Math.ceil(remainingMs / 1000) : null;

  const myEffectiveUid = uid || 'demo_you';
  const isSeated = Boolean(activeRoom && activeRoom.seatUids.includes(myEffectiveUid));
  const activeRoomId = activeRoom?.roomId || null;
  const activeRoomStatus = activeRoom?.status || null;
  const activeRoomSeatCount = activeRoom?.seatCount ?? 0;

  const fillRemainingMs =
    activeRoomStatus === 'WAITING' && isSeated && activeRoomSeatCount < POOL_SEATS && activeRoomId
      ? (() => {
          const deadline =
            fillDeadlineByRoomRef.current[activeRoomId] ??
            (userJoinedAtByRoomRef.current[activeRoomId]
              ? userJoinedAtByRoomRef.current[activeRoomId] + ROBOT_FILL_AFTER_USER_JOIN_MS
              : null);
          if (!deadline) return null;
          return Math.max(0, deadline - nowMs);
        })()
      : null;
  const fillRemainingSec = fillRemainingMs !== null ? Math.ceil(fillRemainingMs / 1000) : null;

  // Robot auto-join scheduler:
  // - If player has NOT joined within 5s, robot seats fake players one-by-one at random intervals.
  // - If real player joins the board, robot waits 15s and fills all remaining empty seats at once.
  useEffect(() => {
    if (robotTimerRef.current) {
      clearTimeout(robotTimerRef.current);
      robotTimerRef.current = null;
    }

    if (
      !activeRoomId ||
      activeRoomStatus !== 'WAITING' ||
      activeRoomSeatCount >= POOL_SEATS ||
      !flags.poolSpawningEnabled ||
      flags.maintenanceMode
    ) {
      return;
    }

    const roomNow = activeRoomRef.current;
    if (!roomNow || roomNow.roomId !== activeRoomId) return;

    if (isSeated) {
      let deadline = fillDeadlineByRoomRef.current[activeRoomId];
      if (!deadline) {
        const recordedJoin = userJoinedAtByRoomRef.current[activeRoomId];
        const fallbackJoin = Date.parse(roomNow.updatedAt);
        const anchorMs =
          recordedJoin || (Number.isFinite(fallbackJoin) && fallbackJoin > 0 ? fallbackJoin : Date.now());
        deadline = anchorMs + ROBOT_FILL_AFTER_USER_JOIN_MS;
        fillDeadlineByRoomRef.current[activeRoomId] = deadline;
      }

      const waitMs = Math.max(0, deadline - Date.now());
      robotTimerRef.current = setTimeout(async () => {
        const latest = activeRoomRef.current;
        if (
          !latest ||
          latest.roomId !== activeRoomId ||
          latest.status !== 'WAITING' ||
          latest.seatCount >= POOL_SEATS ||
          robotBusyRef.current
        ) {
          return;
        }
        const needed = POOL_SEATS - latest.seatCount;
        robotBusyRef.current = true;
        try {
          if (usingDemoTableRef.current || !uid) {
            onUpdateDemoRoomRef.current(slabKeyRef.current, appendLocalRobotSeats(latest, needed));
          } else {
            await addRobotSeatsToRoom({
              room: latest,
              count: needed,
              serverTimeOffsetMs: serverTimeOffsetRef.current,
            });
          }
        } catch (err) {
          console.warn('Robot final fill failed:', err);
        } finally {
          robotBusyRef.current = false;
        }
      }, waitMs);
    } else {
      delete fillDeadlineByRoomRef.current[activeRoomId];
      const stepKey = `${activeRoomId}:${activeRoomSeatCount}`;
      let targetMs = randomNextJoinRef.current[stepKey];
      if (!targetMs) {
        if (activeRoomSeatCount === 0) {
          const parsedCreated = Date.parse(roomNow.createdAt);
          const createdMs = Number.isFinite(parsedCreated) && parsedCreated > 0 ? parsedCreated : Date.now();
          targetMs = createdMs + ROBOT_INITIAL_DELAY_MS;
        } else {
          const randomDelay =
            ROBOT_RANDOM_MIN_MS + Math.floor(Math.random() * (ROBOT_RANDOM_MAX_MS - ROBOT_RANDOM_MIN_MS));
          targetMs = Date.now() + randomDelay;
        }
        randomNextJoinRef.current[stepKey] = targetMs;
      }

      const waitMs = Math.max(0, targetMs - Date.now());
      robotTimerRef.current = setTimeout(async () => {
        const latest = activeRoomRef.current;
        const myId = uid || 'demo_you';
        if (
          !latest ||
          latest.roomId !== activeRoomId ||
          latest.status !== 'WAITING' ||
          latest.seatCount !== activeRoomSeatCount ||
          latest.seatUids.includes(myId) ||
          robotBusyRef.current
        ) {
          return;
        }
        robotBusyRef.current = true;
        try {
          if (usingDemoTableRef.current || !uid) {
            onUpdateDemoRoomRef.current(slabKeyRef.current, appendLocalRobotSeats(latest, 1));
            sfxJoinSeat(false);
          } else {
            await addRobotSeatsToRoom({
              room: latest,
              count: 1,
              serverTimeOffsetMs: serverTimeOffsetRef.current,
            });
            sfxJoinSeat(false);
          }
        } catch (err) {
          console.warn('Robot trickle join failed:', err);
        } finally {
          robotBusyRef.current = false;
        }
      }, waitMs);
    }

    return () => {
      if (robotTimerRef.current) {
        clearTimeout(robotTimerRef.current);
        robotTimerRef.current = null;
      }
    };
  }, [
    activeRoomId,
    activeRoomStatus,
    activeRoomSeatCount,
    isSeated,
    usingDemoTable,
    uid,
    flags.poolSpawningEnabled,
    flags.maintenanceMode,
    slabKey,
  ]);

  useEffect(() => {
    const status = activeRoom?.status || null;
    if (status === 'LOCKED_20S' && prevStatusRef.current !== 'LOCKED_20S') {
      sfxLockCountdown();
    }
    prevStatusRef.current = status;
  }, [activeRoom?.status]);

  useEffect(() => {
    if (activeRoom?.status === 'LOCKED_20S' && remainingSec !== null) {
      if (remainingSec > 0 && remainingSec <= 10 && lastTickSecRef.current !== remainingSec) {
        lastTickSecRef.current = remainingSec;
        sfxTick(remainingSec <= 5, false, remainingSec);
      }
      return;
    }
    if (
      activeRoom?.status === 'WAITING' &&
      isSeated &&
      fillRemainingSec !== null &&
      fillRemainingSec > 0 &&
      fillRemainingSec <= 5 &&
      lastFillTickSecRef.current !== fillRemainingSec
    ) {
      lastFillTickSecRef.current = fillRemainingSec;
      sfxTick(false, true, fillRemainingSec);
    }
  }, [remainingSec, fillRemainingSec, isSeated, activeRoom?.status]);

  const handleJoin = async () => {
    if (!selectedSlab) return;
    if (!hasPlayableRealFunds) {
      setShowTablePicker(null);
      onNotify(
        'err',
        'No real balance available — deposit funds to play. Watching live demo mode.'
      );
      return;
    }
    if (isSeated && activeRoom && activeRoom.status === 'WAITING' && !usingDemoTable) {
      setShowTablePicker(null);
      onNotify('ok', "You're already seated at this table — waiting for remaining players.");
      return;
    }
    if (effectivePoolBalanceRef.current < selectedSlab.stakeMinor) {
      setShowTablePicker(null);
      setTransferDir('toPool');
      const suggestedMajor = Math.max(
        minPoolTransferMajor,
        Math.ceil((selectedSlab.stakeMinor - effectivePoolBalanceMinor) / 100)
      );
      setTransferAmountInput(String(suggestedMajor));
      setShowAddToPoolModal(true);
      onNotify(
        'err',
        `Transfer at least ${formatMinor(selectedSlab.stakeMinor, currency, false)} to your Pool balance to play this slab.`
      );
      return;
    }

    setWinnerBanner(null);
    clearPayoutSequence();
    setSpotlightSeat(null);
    onClearFastForward();
    setBusy('join');

    try {
      if (uid && !usingDemoTable) {
        const { room, autoSpawned } = await joinSlabPool({
          uid,
          displayName,
          slab: selectedSlab,
          autoRejoin,
          serverTimeOffsetMs,
          flags,
        });
        persistPoolBalance(Math.max(0, effectivePoolBalanceRef.current - selectedSlab.stakeMinor));
        userJoinedAtByRoomRef.current[room.roomId] = Date.now();
        delete fillDeadlineByRoomRef.current[room.roomId];
        sfxJoinSeat();
        onNotify(
          'ok',
          autoSpawned
            ? `New ${currency} Slab ${selectedSlab.slabNumber} table spawned (${room.seatCount}/${POOL_SEATS}).`
            : `Joined table (${room.seatCount}/${POOL_SEATS}). ${room.status === 'LOCKED_20S' ? 'Draw timer locked!' : 'Stake locked 1:1.'}`
        );
      } else if (uid && (!liveActiveRoom || isLiveTerminal)) {
        const previewBots =
          demoRoom && demoRoom.status === 'WAITING'
            ? demoRoom.seatUids
                .map((botUid, idx) => ({
                  uid: botUid,
                  name: demoRoom.seatNames[idx] || `Player ${idx + 1}`,
                  balanceMinor:
                    demoRoom.seatBalancesMinor?.[idx] ??
                    getBotMainWalletMinor(demoRoom.seatNames[idx] || 'Player', demoRoom.currency, idx),
                }))
                .filter((b) => b.uid.startsWith('robot_') || b.uid.startsWith('demo_bot_'))
            : [];
        const { room } = await joinSlabPool({
          uid,
          displayName,
          slab: selectedSlab,
          autoRejoin,
          serverTimeOffsetMs,
          flags,
          seedBots: previewBots,
        });
        persistPoolBalance(Math.max(0, effectivePoolBalanceRef.current - selectedSlab.stakeMinor));
        userJoinedAtByRoomRef.current[room.roomId] = Date.now();
        delete fillDeadlineByRoomRef.current[room.roomId];
        onUpdateDemoRoom(slabKey, null);
        sfxJoinSeat();
        onNotify('ok', `Joined live table (${room.seatCount}/${POOL_SEATS}).`);
      } else {
        onNotify(
          'err',
          'Deposit real funds to join a live table. Watching live demo simulation.'
        );
      }
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Could not join pool.');
    } finally {
      setBusy(null);
    }
  };

  const handleSettle = async () => {
    if (!activeRoom || activeRoom.status !== 'LOCKED_20S') return;
    setBusy('settle');
    setIsSpinning(true);
    sfxSpinStart();

    let step = 0;
    const seatCount = Math.max(1, activeRoom.seatCount);
    if (spinTimerRef.current) clearInterval(spinTimerRef.current);
    spinTimerRef.current = setInterval(() => {
      setSpotlightSeat(step % seatCount);
      step += 1;
    }, 105);

    try {
      if (uid && !usingDemoTable) {
        const settleRoomKey = `${activeRoom.roomId}_c${activeRoom.cycle}`;
        const { draw, autoRejoined, callerSeatSettled } = await settleLockedRoom(activeRoom, uid);
        if (callerSeatSettled) {
          claimedRoomsRef.current.add(settleRoomKey);
        }
        settledBannerRoomRef.current = settleRoomKey;
        const winnerIdx = Math.max(0, activeRoom.seatUids.indexOf(draw.winnerUid));
        await new Promise((res) => setTimeout(res, 1200));
        if (spinTimerRef.current) {
          clearInterval(spinTimerRef.current);
          spinTimerRef.current = null;
        }
        setSpotlightSeat(winnerIdx);
        setIsSpinning(false);
        const isMe = draw.winnerUid === uid;
        let nextPoolAfterSettle = effectivePoolBalanceRef.current;
        if (isMe && callerSeatSettled) {
          nextPoolAfterSettle = effectivePoolBalanceRef.current + draw.winnerPayoutMinor;
          persistPoolBalance(nextPoolAfterSettle);
        }
        triggerPayoutSequence({
          name: draw.winnerName,
          payoutMinor: draw.winnerPayoutMinor,
          isMe,
          winnerUid: draw.winnerUid,
          winnerRoomIdx: winnerIdx,
        });
        onNotify(
          'ok',
          isMe
            ? `Winner! ${formatMinor(draw.winnerPayoutMinor, currency)} credited to your Pool balance.`
            : `Winner: ${draw.winnerName} (${formatMinor(draw.winnerPayoutMinor, currency)}).`
        );
        if (autoRejoined && selectedSlab) {
          try {
            const rejoined = await joinSlabPool({
              uid,
              displayName,
              slab: selectedSlab,
              autoRejoin: true,
              serverTimeOffsetMs,
              flags,
            });
            nextPoolAfterSettle = Math.max(0, nextPoolAfterSettle - selectedSlab.stakeMinor);
            persistPoolBalance(nextPoolAfterSettle);
            userJoinedAtByRoomRef.current[rejoined.room.roomId] = Date.now();
            delete fillDeadlineByRoomRef.current[rejoined.room.roomId];
          } catch {
            // skipped if insufficient balance
          }
        }
      } else {
        const math = computePoolMath(activeRoom.stakeMinor, activeRoom.rakeBps, activeRoom.seatCount);
        const arr = new Uint32Array(1);
        crypto.getRandomValues(arr);
        const winnerIdx = arr[0] % activeRoom.seatCount;
        const winnerUid = activeRoom.seatUids[winnerIdx];
        const winnerName = activeRoom.seatNames[winnerIdx] || 'Winner';

        await new Promise((res) => setTimeout(res, 1200));
        if (spinTimerRef.current) {
          clearInterval(spinTimerRef.current);
          spinTimerRef.current = null;
        }

        const nextBalances = (
          activeRoom.seatBalancesMinor && activeRoom.seatBalancesMinor.length === activeRoom.seatUids.length
            ? [...activeRoom.seatBalancesMinor]
            : activeRoom.seatNames.map((n, i) => getBotMainWalletMinor(n, activeRoom.currency, i))
        ).map((bal, i) => (i === winnerIdx ? bal + math.winnerPayoutMinor : bal));

        const settledRoom: Room = {
          ...activeRoom,
          seatBalancesMinor: nextBalances,
          status: 'SETTLED',
          winnerUid,
          winnerName,
          winnerPayoutMinor: math.winnerPayoutMinor,
          houseRakeMinor: math.houseRakeMinor,
          updatedAt: new Date().toISOString(),
        };
        const demoDraw: DrawRecord = {
          drawId: `demo_draw_${Date.now()}`,
          roomId: activeRoom.roomId,
          currency: activeRoom.currency,
          slabNumber: activeRoom.slabNumber,
          cycle: activeRoom.cycle,
          totalPoolMinor: math.totalPoolMinor,
          winnerPayoutMinor: math.winnerPayoutMinor,
          houseRakeMinor: math.houseRakeMinor,
          winnerUid,
          winnerName,
          commitHash: `demo_sha256_${Date.now().toString(16)}`,
          serverSeed: `demo_seed_${Math.random().toString(16).slice(2)}`,
          clientSeedDigest: 'demo_client_digest',
          proofDigest: `demo_${Math.random().toString(16).slice(2, 12)}`,
          seatUids: activeRoom.seatUids,
          settledAt: new Date().toISOString(),
        };

        onUpdateDemoRoom(slabKey, settledRoom);
        onRecordDemoDraw(demoDraw);
        setSpotlightSeat(winnerIdx);
        setIsSpinning(false);
        onClearFastForward();
        const isMe = winnerUid === 'demo_you';
        if (isMe) {
          persistPoolBalance(effectivePoolBalanceRef.current + math.winnerPayoutMinor);
        }
        triggerPayoutSequence({
          name: winnerName,
          payoutMinor: math.winnerPayoutMinor,
          isMe,
          winnerUid,
          winnerRoomIdx: winnerIdx,
        });
      }
    } catch (e) {
      if (spinTimerRef.current) {
        clearInterval(spinTimerRef.current);
        spinTimerRef.current = null;
      }
      setSpotlightSeat(null);
      setIsSpinning(false);
      const rawMsg = e instanceof Error ? e.message : 'Failed to settle draw.';
      let msg = rawMsg;
      try {
        const parsed = JSON.parse(rawMsg);
        if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
          msg = parsed.error.trim();
        }
      } catch {
        // non-JSON error message
      }
      const lower = msg.toLowerCase();
      const isInvalidEnvelope =
        lower.includes('envelope_key_mismatch') ||
        lower.includes('invalid or mismatched commit envelope') ||
        lower.includes('commit hash verification failed') ||
        lower.includes('commit envelope signature') ||
        lower.includes('different signing key');
      const retryCount = (settleRetriesRef.current[activeRoom.roomId] ?? 0) + 1;
      settleRetriesRef.current[activeRoom.roomId] = retryCount;

      if (uid && !usingDemoTable && (isInvalidEnvelope || retryCount >= 3)) {
        const res = await cancelAndRefundExpiredLockedRoom(activeRoom, uid);
        if (res.refunded && res.refundMinor > 0) {
          refundedRoomsRef.current.add(`${activeRoom.roomId}_c${activeRoom.cycle}`);
          persistPoolBalance(effectivePoolBalanceRef.current + res.refundMinor);
        }
        delete settleRetriesRef.current[activeRoom.roomId];
        autoSettledRoomRef.current = null;
        setDismissedLiveRoomIds((prev) =>
          prev.includes(activeRoom.roomId) ? prev : [...prev.slice(-40), activeRoom.roomId]
        );
        if (selectedSlab) {
          onUpdateDemoRoom(
            slabKey,
            makeLocalSandboxRoom(selectedSlab, 0, (activeRoom.cycle ?? 1) + 1)
          );
        }
        if (res.refunded) {
          onNotify(
            'ok',
            `Previous round reset — ${formatMinor(res.refundMinor, currency)} refunded. Fresh table is ready!`
          );
        } else if (res.cancelled || isInvalidEnvelope) {
          onNotify('ok', 'Previous round expired after a server update — fresh table is ready!');
        } else {
          onNotify('err', res.error ? `Round settlement failed: ${msg}` : msg);
        }
      } else if (uid && !usingDemoTable && retryCount < 3) {
        onNotify('err', `${msg} Retrying automatically...`);
        if (settleRetryTimerRef.current) clearTimeout(settleRetryTimerRef.current);
        const roomIdToRetry = activeRoom.roomId;
        settleRetryTimerRef.current = setTimeout(() => {
          if (autoSettledRoomRef.current === roomIdToRetry) {
            autoSettledRoomRef.current = null;
            setSettleRetryTick((t) => t + 1);
          }
        }, 3000);
      } else {
        onNotify('err', msg);
      }
    } finally {
      setBusy(null);
    }
  };

  const currentTableNumber = activeRoom?.cycle ?? 1;

  const handleNextTable = async (autoTriggered = false) => {
    if (!selectedSlab) return;
    if (autoNextTimerRef.current) {
      clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }

    // Do not pretend to switch tables when a live non-terminal room is active on this slab
    if (!usingDemoTable && liveActiveRoom && !isLiveTerminal) {
      if (!autoTriggered) {
        onNotify(
          'err',
          isSeated
            ? 'Your live table is still active — wait for the draw to finish.'
            : 'A live table is currently open on this slab. Join it or pick another slab.'
        );
      }
      return;
    }

    setWinnerBanner(null);
    clearPayoutSequence();
    lastTickSecRef.current = null;
    lastFillTickSecRef.current = null;
    setSpotlightSeat(null);
    setShowTablePicker(null);
    onClearFastForward();

    const nextCycle = (activeRoom?.cycle ?? 1) + 1;

    if (liveActiveRoom && isLiveTerminal) {
      setDismissedLiveRoomIds((prev) =>
        prev.includes(liveActiveRoom.roomId) ? prev : [...prev.slice(-40), liveActiveRoom.roomId]
      );
    }

    // Never auto-debit or auto-join when clicking Next — only auto-rejoin on real rooms if autoRejoin is explicitly on
    if (
      uid &&
      !usingDemoTable &&
      autoTriggered &&
      autoRejoin &&
      hasPlayableRealFunds &&
      effectivePoolBalanceRef.current >= selectedSlab.stakeMinor
    ) {
      try {
        const { room } = await joinSlabPool({
          uid,
          displayName,
          slab: selectedSlab,
          autoRejoin,
          serverTimeOffsetMs,
          flags,
        });
        persistPoolBalance(Math.max(0, effectivePoolBalanceRef.current - selectedSlab.stakeMinor));
        userJoinedAtByRoomRef.current[room.roomId] = Date.now();
        delete fillDeadlineByRoomRef.current[room.roomId];
        onUpdateDemoRoom(slabKey, null);
        sfxNewRound();
        onNotify('ok', `Moved to Table #${room.cycle} · Slab ${selectedSlab.slabNumber}.`);
        return;
      } catch (e) {
        onNotify('err', e instanceof Error ? e.message : 'Could not auto-rejoin next table.');
      }
    }

    const initialDemoSeats = !hasPlayableRealFunds ? 3 : 0;
    const fresh = makeLocalSandboxRoom(selectedSlab, initialDemoSeats, nextCycle);
    onUpdateDemoRoom(slabKey, fresh);
    sfxNewRound();
    if (!autoTriggered) {
      onNotify('ok', `Switched to Table #${nextCycle} · Slab ${selectedSlab.slabNumber}.`);
    }
  };

  const handleSettleRef = useRef(handleSettle);
  handleSettleRef.current = handleSettle;
  const handleNextTableRef = useRef(handleNextTable);
  handleNextTableRef.current = handleNextTable;

  // Auto-claim seat escrow & winner payout for non-settling players when another client settles a live room
  useEffect(() => {
    if (
      !uid ||
      usingDemoTable ||
      !activeRoom ||
      activeRoom.status !== 'SETTLED' ||
      !activeRoom.seatUids.includes(uid) ||
      busy === 'settle' ||
      isSpinning
    ) {
      return;
    }
    const key = `${activeRoom.roomId}_c${activeRoom.cycle}`;
    if (claimedRoomsRef.current.has(key)) return;
    claimedRoomsRef.current.add(key);

    const roomSnapshot = activeRoom;
    void claimSettledRoomSeat(roomSnapshot, uid).then((res) => {
      if (res.claimed && res.isWinner && res.payoutMinor > 0) {
        persistPoolBalance(effectivePoolBalanceRef.current + res.payoutMinor);
      }
      const updatedMs = Date.parse(roomSnapshot.updatedAt);
      const isFresh = Number.isFinite(updatedMs) && Date.now() - updatedMs < 15_000;
      if (isFresh && settledBannerRoomRef.current !== key) {
        settledBannerRoomRef.current = key;
        const winnerIdx = Math.max(0, roomSnapshot.seatUids.indexOf(roomSnapshot.winnerUid));
        const isMe = roomSnapshot.winnerUid === uid;
        setSpotlightSeat(winnerIdx);
        triggerPayoutSequence({
          name: roomSnapshot.winnerName || 'Winner',
          payoutMinor: roomSnapshot.winnerPayoutMinor,
          isMe,
          winnerUid: roomSnapshot.winnerUid,
          winnerRoomIdx: winnerIdx,
        });
        onNotifyRef.current(
          'ok',
          isMe
            ? `Winner! ${formatMinor(roomSnapshot.winnerPayoutMinor, roomSnapshot.currency)} credited to your Pool balance.`
            : `Winner: ${roomSnapshot.winnerName || 'Winner'} (${formatMinor(roomSnapshot.winnerPayoutMinor, roomSnapshot.currency)}).`
        );
      }
    });
  }, [uid, usingDemoTable, activeRoom?.roomId, activeRoom?.cycle, activeRoom?.status, busy, isSpinning]);

  // Auto-refund seated player's escrow if another client cancelled a mismatched/expired live room
  useEffect(() => {
    if (
      !uid ||
      !liveActiveRoom ||
      liveActiveRoom.status !== 'CANCELLED_REFUND' ||
      !liveActiveRoom.seatUids.includes(uid)
    ) {
      return;
    }
    const key = `${liveActiveRoom.roomId}_c${liveActiveRoom.cycle}`;
    if (refundedRoomsRef.current.has(key)) return;
    refundedRoomsRef.current.add(key);

    const roomSnapshot = liveActiveRoom;
    void cancelAndRefundExpiredLockedRoom(roomSnapshot, uid).then((res) => {
      if (res.refunded && res.refundMinor > 0) {
        persistPoolBalance(effectivePoolBalanceRef.current + res.refundMinor);
        onNotifyRef.current(
          'ok',
          `Round reset — ${formatMinor(res.refundMinor, roomSnapshot.currency)} refunded to your Pool balance.`
        );
      }
    });
  }, [uid, liveActiveRoom?.roomId, liveActiveRoom?.cycle, liveActiveRoom?.status]);

  // Auto-draw winner cleanly when countdown hits 0s (no manual "Draw Winner Now" button needed)
  useEffect(() => {
    if (
      activeRoom?.status === 'LOCKED_20S' &&
      remainingSec === 0 &&
      busy === null &&
      !isSpinning &&
      !dismissedLiveRoomIds.includes(activeRoom.roomId) &&
      autoSettledRoomRef.current !== activeRoom.roomId
    ) {
      autoSettledRoomRef.current = activeRoom.roomId;
      void handleSettleRef.current();
    }
    if (activeRoom?.status !== 'LOCKED_20S') {
      autoSettledRoomRef.current = null;
    }
  }, [activeRoom?.roomId, activeRoom?.status, remainingSec, busy, isSpinning, settleRetryTick, dismissedLiveRoomIds]);

  // Automatically bring the user to the next table shortly after a round finishes
  useEffect(() => {
    if (activeRoom?.status === 'SETTLED' && !isSpinning && busy === null) {
      if (autoNextTimerRef.current) clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = setTimeout(() => {
        void handleNextTableRef.current(true);
      }, 4300);
    }
    return () => {
      if (autoNextTimerRef.current) {
        clearTimeout(autoNextTimerRef.current);
        autoNextTimerRef.current = null;
      }
    };
  }, [activeRoom?.roomId, activeRoom?.status, isSpinning, busy]);

  const canJoin =
    selectedSlab &&
    selectedSlab.enabled &&
    flags.poolSpawningEnabled &&
    !flags.maintenanceMode;

  const quickTransferAmounts = [5, 10, 25, 50, 100];

  const handleExecutePoolTransfer = (dir: 'toPool' | 'toMain', majorAmount: number) => {
    if (!isLiveWalletMode) {
      onNotify('err', 'Deposit real funds first to add balance to your Pool.');
      return;
    }
    if (!Number.isFinite(majorAmount) || majorAmount <= 0) {
      onNotify('err', 'Enter a valid transfer amount.');
      return;
    }
    const minor = Math.round(majorAmount * 100);

    if (dir === 'toPool') {
      if (minor < minPoolTransferMinor) {
        onNotify('err', `Minimum transfer to Pool is ${formatMinor(minPoolTransferMinor, currency, false)}.`);
        return;
      }
      if (minor > effectiveMainBalanceMinor) {
        onNotify('err', 'Insufficient Main Balance for this transfer.');
        return;
      }
      persistPoolBalance(effectivePoolBalanceMinor + minor);
      setShowAddToPoolModal(false);
      onNotify('ok', `Transferred ${formatMinor(minor, currency, false)} from Main Balance to Pool.`);
      return;
    }

    if (minor > effectivePoolBalanceMinor) {
      onNotify('err', 'Insufficient Pool Balance for this transfer.');
      return;
    }
    persistPoolBalance(Math.max(0, effectivePoolBalanceMinor - minor));
    setShowAddToPoolModal(false);
    onNotify('ok', `Transferred ${formatMinor(minor, currency, false)} from Pool back to Main Balance.`);
  };

  const isLockedOrSpinning = activeRoom?.status === 'LOCKED_20S' || isSpinning;

  const HERO_VISUAL_SLOT = 5;
  const myRoomSeatIdx = activeRoom ? activeRoom.seatUids.indexOf(myEffectiveUid) : -1;
  const firstOpenSeatIdx =
    activeRoom && activeRoom.seatCount < POOL_SEATS ? activeRoom.seatCount : -1;
  const anchorRoomIdx = myRoomSeatIdx >= 0 ? myRoomSeatIdx : firstOpenSeatIdx;
  const rotationShift =
    anchorRoomIdx >= 0 ? (anchorRoomIdx - HERO_VISUAL_SLOT + POOL_SEATS) % POOL_SEATS : 0;

  const winnerVisualIdx = winnerBanner
    ? ((winnerBanner.winnerRoomIdx - rotationShift) % POOL_SEATS + POOL_SEATS) % POOL_SEATS
    : -1;
  const winnerTargetSlot = winnerVisualIdx >= 0 ? SEAT_SLOTS[winnerVisualIdx] : null;

  return (
    <div
      className="ep-board-root relative w-full h-full min-h-0 flex flex-col items-center justify-between gap-1 overflow-hidden select-none"
      style={{
        paddingLeft: `max(${appearance.boardOuterMarginPx}px, env(safe-area-inset-left))`,
        paddingRight: `max(${appearance.boardOuterMarginPx}px, env(safe-area-inset-right))`,
        backgroundColor: appearance.boardBackgroundHex || '#060509',
      }}
    >
      {/* Atmospheric VIP Lounge Backdrop Layer */}
      <div
        className="absolute inset-0 pointer-events-none select-none overflow-hidden"
        aria-hidden="true"
      >
        <img
          src={vipLoungeBg}
          alt=""
          draggable={false}
          className="w-full h-full object-cover opacity-[0.38] scale-105"
        />
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse 72% 62% at 50% 48%, ${feltStyle.ambientGlow} 0%, rgba(7,6,11,0.72) 55%, rgba(4,3,7,0.96) 100%)`,
          }}
        />
      </div>

      {/* Dedicated non-overlapping top status strip for Demo Mode */}
      {!hasPlayableRealFunds && (
        <div
          className="relative z-20 shrink-0 w-full flex items-center justify-center pt-0.5 pr-14 sm:pr-0 pointer-events-none select-none"
          style={{ textShadow: '0 2px 10px rgba(0,0,0,0.95)' }}
        >
          <span className="whitespace-nowrap truncate text-[9px] sm:text-[11px] font-extrabold uppercase tracking-[0.18em] text-amber-200/90">
            Demo Playing · Deposit to Join
          </span>
        </div>
      )}

      {/* PROPORTIONAL LUXURY OVAL TABLE STAGE — DOMINATES VIEWPORT ABOVE COMPACT DOCK */}
      <div className="relative z-10 flex-1 min-h-0 w-full max-w-[1160px] max-h-[580px] mx-auto my-auto">
        {/* Soft Under-Table Ambient Shadow & Ground Glow */}
        <div
          className="absolute inset-x-[7%] inset-y-[9%] rounded-[999px] blur-3xl opacity-65 pointer-events-none"
          style={{
            background: `radial-gradient(ellipse at 50% 58%, ${feltStyle.outerGlow}, rgba(0,0,0,0.98) 76%)`,
          }}
        />

        {/* Thick Lacquered Walnut / Obsidian / Platinum Rail with Inlaid Brass Studs */}
        <div
          className="ep-rail-outer ep-rail-sheen absolute inset-x-[6%] sm:inset-x-[8%] inset-y-[8%] sm:inset-y-[9%] rounded-[999px]"
          style={{
            padding: `${appearance.outerRailPaddingPx}px`,
            background: railStyle.railGradient,
            boxShadow:
              '0 26px 64px rgba(0,0,0,0.96), 0 8px 20px rgba(0,0,0,0.85), inset 0 2px 7px rgba(255,235,175,0.52), inset 0 -6px 14px rgba(0,0,0,0.88)',
          }}
        >
          {/* Inlaid Metallic Diamond Rail Sight Markers */}
          {RAIL_STUD_POSITIONS.map((pos, idx) => (
            <span
              key={idx}
              aria-hidden="true"
              className="ep-rail-stud absolute w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-85"
              style={{ left: pos.left, top: pos.top }}
            />
          ))}

          {/* Sculpted Inner Brushed Gold / Rose-Gold / Platinum Bezel */}
          <div
            className="ep-rail-inner w-full h-full rounded-[999px]"
            style={{
              padding: `${appearance.innerBezelPaddingPx}px`,
              background: railStyle.bezelGradient,
              boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.55), 0 1px 3px rgba(0,0,0,0.75)',
            }}
          >
            {/* Rich Woven Velvet Casino Felt */}
            <div
              className="relative w-full h-full rounded-[999px] overflow-hidden flex items-center justify-center"
              style={{
                background: feltStyle.feltGradient,
                boxShadow: 'inset 0 14px 48px rgba(0,0,0,0.68), inset 0 0 0 1px rgba(0,0,0,0.5)',
              }}
            >
              {/* Subtle Tactile Baize Weave & Overhead Spotlight Sheen */}
              <div className="ep-felt-weave absolute inset-0 pointer-events-none" aria-hidden="true" />

              {/* Double Gold Hairline Betting Rings & Symmetrical Compass Accents */}
              <div className="absolute inset-[10px] sm:inset-[18px] rounded-[999px] border border-[#F5D377]/40 pointer-events-none" />
              <div className="absolute inset-[14px] sm:inset-[24px] rounded-[999px] border border-dashed border-[#E8C66B]/30 pointer-events-none" />
              <div className="absolute inset-[20px] sm:inset-[34px] rounded-[999px] border border-[#E8C66B]/12 pointer-events-none" />
              <span
                className="absolute left-[4.5%] top-1/2 -translate-y-1/2 w-1.5 h-1.5 sm:w-2 sm:h-2 rotate-45 border border-[#FDE68A]/50 bg-[#FDE68A]/15 pointer-events-none"
                aria-hidden="true"
              />
              <span
                className="absolute right-[4.5%] top-1/2 -translate-y-1/2 w-1.5 h-1.5 sm:w-2 sm:h-2 rotate-45 border border-[#FDE68A]/50 bg-[#FDE68A]/15 pointer-events-none"
                aria-hidden="true"
              />

              {/* Center Watermark or Live Circular Countdown Timer */}
              {(() => {
                const showDrawTimer =
                  activeRoom?.status === 'LOCKED_20S' && !isSpinning && remainingSec !== null && remainingSec > 0;
                const showFillTimer =
                  !showDrawTimer &&
                  activeRoom?.status === 'WAITING' &&
                  isSeated &&
                  fillRemainingSec !== null &&
                  fillRemainingSec > 0;

                if (winnerBanner && (payoutPhase === 'announce' || payoutPhase === 'flying')) {
                  return (
                    <span
                      className="font-serif font-extrabold uppercase tracking-[0.16em] sm:tracking-[0.24em] text-[#FDE68A]/[0.06] text-lg sm:text-4xl md:text-5xl lg:text-6xl whitespace-nowrap select-none pointer-events-none notranslate"
                      translate="no"
                      aria-hidden="true"
                    >
                      Earning Pool
                    </span>
                  );
                }

                if (!showDrawTimer && !showFillTimer) {
                  return (
                    <span
                      className="font-serif font-extrabold uppercase tracking-[0.16em] sm:tracking-[0.24em] text-[#FDE68A]/[0.15] text-lg sm:text-4xl md:text-5xl lg:text-6xl whitespace-nowrap select-none pointer-events-none notranslate"
                      translate="no"
                      aria-hidden="true"
                    >
                      Earning Pool
                    </span>
                  );
                }

                const sec = showDrawTimer ? remainingSec! : fillRemainingSec!;
                const totalMs = showDrawTimer
                  ? Math.max(1000, (activeRoom?.timerSeconds || 20) * 1000)
                  : ROBOT_FILL_AFTER_USER_JOIN_MS;
                const currentMs = showDrawTimer ? (remainingMs ?? 0) : (fillRemainingMs ?? 0);
                const progress = Math.max(0, Math.min(1, currentMs / totalMs));
                const radius = 44;
                const circumference = 2 * Math.PI * radius;
                const dashOffset = circumference * (1 - progress);
                const isUrgent = showDrawTimer && sec <= 5;
                const ringStroke = isUrgent ? '#FB7185' : showDrawTimer ? '#34D399' : '#FACC15';
                const glowShadow = isUrgent
                  ? '0 0 32px rgba(251,113,133,0.45), inset 0 0 22px rgba(251,113,133,0.18)'
                  : showDrawTimer
                  ? '0 0 32px rgba(52,211,153,0.4), inset 0 0 22px rgba(16,185,129,0.18)'
                  : '0 0 28px rgba(250,204,21,0.35), inset 0 0 20px rgba(234,179,8,0.15)';

                return (
                  <div className="relative z-10 flex items-center justify-center pointer-events-none select-none">
                    <span
                      className="font-serif font-extrabold uppercase tracking-[0.16em] sm:tracking-[0.24em] text-[#FDE68A]/[0.06] text-lg sm:text-4xl md:text-5xl lg:text-6xl whitespace-nowrap notranslate"
                      translate="no"
                      aria-hidden="true"
                    >
                      Earning Pool
                    </span>
                    <div
                      className={`ep-timer-ring absolute w-[74px] h-[74px] sm:w-[112px] sm:h-[112px] md:w-[128px] md:h-[128px] rounded-full flex items-center justify-center backdrop-blur-sm transition-transform ${
                        isUrgent ? 'animate-pulse scale-105' : ''
                      }`}
                      style={{
                        background:
                          'radial-gradient(circle at 50% 40%, rgba(16,28,22,0.92) 0%, rgba(6,12,10,0.96) 100%)',
                        boxShadow: glowShadow,
                      }}
                    >
                      <svg
                        viewBox="0 0 100 100"
                        className="absolute inset-0 w-full h-full -rotate-90"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id="epTimerArc" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor={isUrgent ? '#FDA4AF' : showDrawTimer ? '#6EE7B7' : '#FEF08A'} />
                            <stop offset="100%" stopColor={ringStroke} />
                          </linearGradient>
                        </defs>
                        {TIMER_DIAL_TICKS.map((deg) => (
                          <line
                            key={deg}
                            x1="50"
                            y1="6"
                            x2="50"
                            y2={deg % 90 === 0 ? '11.5' : '9'}
                            stroke="rgba(254,240,138,0.28)"
                            strokeWidth={deg % 90 === 0 ? '1.3' : '0.8'}
                            strokeLinecap="round"
                            transform={`rotate(${deg} 50 50)`}
                          />
                        ))}
                        <circle
                          cx="50"
                          cy="50"
                          r={radius}
                          fill="none"
                          stroke="rgba(255,255,255,0.09)"
                          strokeWidth="4.8"
                        />
                        <circle
                          cx="50"
                          cy="50"
                          r={radius}
                          fill="none"
                          stroke="url(#epTimerArc)"
                          strokeWidth="4.8"
                          strokeLinecap="round"
                          strokeDasharray={circumference}
                          strokeDashoffset={dashOffset}
                          className="transition-[stroke-dashoffset] duration-150 ease-linear"
                        />
                      </svg>
                      <div className="relative flex flex-col items-center justify-center leading-none">
                        <span
                          className={`ep-timer-num font-mono font-black tabular-nums text-2xl sm:text-4xl md:text-5xl drop-shadow ${
                            isUrgent
                              ? 'text-rose-300'
                              : showDrawTimer
                              ? 'text-emerald-200'
                              : 'text-[#FDE047]'
                          }`}
                        >
                          {sec}
                        </span>
                        <span className="mt-0.5 sm:mt-1 text-[7px] sm:text-[9px] font-bold uppercase tracking-[0.18em] text-[#FDE68A]/80">
                          {showDrawTimer ? 'DRAW' : 'FILLING'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>

        {/* TOP-CENTER TOTAL POT PLACARD — LUXURY BRASS & ENAMEL CASINO PLAQUE */}
        <div className="absolute top-[8.5%] sm:top-[9.5%] left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none">
          <div className="ep-plaque-gold ep-pot-badge px-3 sm:px-4.5 py-0.5 sm:py-1 rounded-full flex items-center gap-1.5 sm:gap-2">
            <PotCoinStackIcon />
            <span className="ep-pot-text text-[11px] sm:text-base font-mono font-extrabold tabular-nums text-[#FFF7DC] whitespace-nowrap drop-shadow-sm">
              {formatMinor(livePotMinor, currency, false)}
            </span>
          </div>
        </div>

        {/* CENTER WINNING ANNOUNCEMENT — POPS IN THE MIDDLE OF THE BOARD, THEN RELEASES MONEY TO THE WINNER */}
        {winnerBanner && (payoutPhase === 'announce' || payoutPhase === 'flying') && (
          <div
            className={`absolute top-1/2 left-1/2 z-40 max-w-sm w-[72%] sm:w-[340px] bg-[#0D2118]/96 border-2 border-[#E5B84B] rounded-2xl px-4 py-2.5 sm:px-5 sm:py-3 flex items-center justify-between gap-2.5 shadow-[0_0_38px_rgba(229,184,75,0.52)] ${
              payoutPhase === 'flying' ? 'animate-winner-release pointer-events-none' : 'animate-winner-pop'
            }`}
          >
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-amber-500/20 border border-[#E5B84B]/70 flex items-center justify-center shrink-0">
                <Crown className="w-4 h-4 sm:w-5 sm:h-5 text-[#FACC15] fill-[#FACC15]" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] sm:text-xs font-extrabold text-[#FDE08D] uppercase tracking-wider truncate">
                  {winnerBanner.isMe ? 'You Won This Round!' : `Winner: ${winnerBanner.name}`}
                </div>
                <div className="text-sm sm:text-xl font-black font-mono tabular-nums text-emerald-300 truncate">
                  +{formatMinor(winnerBanner.payoutMinor, currency)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setWinnerBanner(null);
                clearPayoutSequence();
              }}
              className="p-1 text-amber-200 hover:text-white cursor-pointer shrink-0"
              aria-label="Dismiss winner banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* VISUAL MONEY FLYING FROM BOARD CENTER DIRECTLY TO THE WINNER'S SEAT */}
        {winnerBanner && winnerTargetSlot && payoutPhase === 'flying' && (
          <div className="absolute inset-0 z-30 pointer-events-none overflow-visible" aria-hidden="true">
            {FLYING_COINS.map((coin, idx) => (
              <div
                key={idx}
                className={`ep-coin-3d absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${coin.sizeClass} flex items-center justify-center font-black text-[8px] sm:text-[9px] text-amber-950/90`}
                style={{
                  left: coinsLaunched ? `${winnerTargetSlot.xPct}%` : `${50 + coin.ox}%`,
                  top: coinsLaunched ? `${winnerTargetSlot.yPct}%` : `${50 + coin.oy}%`,
                  opacity: coinsLaunched ? 0.94 : 1,
                  transform: coinsLaunched
                    ? 'translate(-50%, -50%) scale(0.9)'
                    : 'translate(-50%, -50%) scale(1.14)',
                  transitionProperty: 'left, top, transform, opacity',
                  transitionDuration: `${coin.durMs}ms`,
                  transitionDelay: `${coin.delayMs}ms`,
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <span className="w-[72%] h-[72%] rounded-full border border-amber-900/45 flex items-center justify-center leading-none">
                  ★
                </span>
              </div>
            ))}
            <div
              className="absolute px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#092117]/95 border border-[#FACC15] text-emerald-300 font-mono font-black tabular-nums text-[10px] sm:text-xs shadow-[0_0_22px_rgba(250,204,21,0.7)] whitespace-nowrap"
              style={{
                left: coinsLaunched ? `${winnerTargetSlot.xPct}%` : '50%',
                top: coinsLaunched ? `${winnerTargetSlot.yPct}%` : '50%',
                opacity: coinsLaunched ? 0.95 : 1,
                transform: coinsLaunched
                  ? 'translate(-50%, -50%) scale(0.86)'
                  : 'translate(-50%, -50%) scale(1.1)',
                transitionProperty: 'left, top, transform, opacity',
                transitionDuration: '860ms',
                transitionDelay: '120ms',
                transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              +{formatMinor(winnerBanner.payoutMinor, currency, false)}
            </div>
          </div>
        )}

        {/* 6 SYMMETRICAL PLAYER SEATS — LOCAL HERO SEAT ALWAYS AT BOTTOM-RIGHT (SLOT 5) */}
        {(() => {
          return SEAT_SLOTS.map((slot, visualIdx) => {
            const roomIdx = (visualIdx + rotationShift) % POOL_SEATS;
            const seatUid = activeRoom?.seatUids[roomIdx];
            const seatName = activeRoom?.seatNames[roomIdx];
            const isMe = Boolean(seatUid === myEffectiveUid);
            const isWinner = activeRoom?.status === 'SETTLED' && activeRoom.winnerUid === seatUid;
            const isLit = spotlightSeat === roomIdx;
            const isOpen = !seatUid;

            const seatWalletMinor = isMe
              ? effectiveBalanceMinor
              : activeRoom?.seatBalancesMinor && activeRoom.seatBalancesMinor[roomIdx] !== undefined
              ? activeRoom.seatBalancesMinor[roomIdx]
              : seatName
              ? getBotMainWalletMinor(seatName, currency, roomIdx)
              : 0;

              const canClickOpenSeat = isOpen && (!activeRoom || activeRoom.status === 'WAITING') && !isSeated;
              return (
              <button
                key={slot.label}
                type="button"
                onClick={() => {
                  if (canClickOpenSeat) {
                    void handleJoin();
                  }
                }}
                disabled={busy !== null || !canClickOpenSeat}
                className={`ep-seat-btn absolute ${slot.posClass} z-20 w-[78px] sm:w-[110px] md:w-[126px] flex flex-col items-center transition-transform active:scale-95 ${
                  canClickOpenSeat ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                {(isWinner || isMe) && seatUid && (
                  <div className="relative z-20 -mb-1.5">
                    <span
                      className={`inline-block px-1.5 py-[1px] sm:py-0.5 rounded-full text-[6.5px] sm:text-[8.5px] font-black tracking-wider uppercase shadow-md border ${
                        isWinner
                          ? 'bg-gradient-to-b from-[#FDE047] to-[#EAB308] text-slate-950 border-[#FEF9C3]'
                          : 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 border-emerald-200'
                      }`}
                    >
                      {isWinner ? 'WINNER' : 'YOU'}
                    </span>
                  </div>
                )}

                <div
                  className={`ep-seat-avatar relative z-10 w-8 h-8 sm:w-11 sm:h-11 md:w-13 md:h-13 rounded-full p-[2px] sm:p-[2.5px] transition-all ${
                    isWinner || isLit
                      ? 'bg-gradient-to-b from-[#FEF08A] via-[#FACC15] to-[#CA8A04] scale-110 shadow-[0_0_24px_rgba(250,204,21,0.95)]'
                      : isMe
                      ? 'bg-gradient-to-b from-emerald-300 via-emerald-500 to-teal-700 shadow-[0_0_18px_rgba(52,211,153,0.85)]'
                      : seatUid
                      ? 'bg-gradient-to-b from-[#FDE68A] via-[#C5912C] to-[#78510F] shadow-[0_6px_16px_rgba(0,0,0,0.85)]'
                      : 'bg-[#23242C]/90 border border-dashed border-[#D4A73F]/60 hover:border-[#FACC15]'
                  }`}
                >
                  {isWinner && payoutPhase === 'arrived' && (
                    <>
                      <span
                        className="absolute inset-0 rounded-full border-2 border-[#FDE047] pointer-events-none animate-coin-arrive"
                        aria-hidden="true"
                      />
                      {winnerBanner && (
                        <span
                          className="absolute -top-6 sm:-top-8 left-1/2 z-30 px-2 py-0.5 rounded-full bg-[#092117]/95 border border-[#FACC15] text-emerald-300 font-mono font-black tabular-nums text-[9px] sm:text-xs shadow-lg whitespace-nowrap pointer-events-none animate-payout-float"
                          aria-hidden="true"
                        >
                          +{formatMinor(winnerBanner.payoutMinor, currency, false)}
                        </span>
                      )}
                    </>
                  )}
                  <div
                    className={`w-full h-full rounded-full overflow-hidden flex items-center justify-center ${
                      seatUid ? 'bg-[#12101A]' : 'ep-seat-empty'
                    }`}
                  >
                    {seatUid ? (
                      <PlayerAvatarSvg seed={roomIdx} name={seatName} />
                    ) : (
                      <Plus className="w-4 h-4 sm:w-5 sm:h-5 text-[#FDE08D] drop-shadow" />
                    )}
                  </div>
                </div>

              <div
                className={`relative z-20 -mt-1.5 w-full px-1.5 sm:px-2 py-[2px] sm:py-0.5 rounded-lg border text-center ${
                  isWinner || isLit
                    ? 'ep-seat-plate-win border-[#FACC15]'
                    : isMe
                    ? 'ep-seat-plate-me border-emerald-400/90'
                    : seatUid
                    ? 'ep-seat-plate border-[#C5912C]/80'
                    : 'ep-seat-plate border-[#4B5563]/65'
                }`}
              >
                <div className="text-[8.5px] sm:text-[11px] font-bold text-white leading-tight truncate">
                  {isMe ? 'YOU' : seatName ? seatName.split(' ')[0] : 'Join'}
                </div>
                <div
                  className={`text-[7.5px] sm:text-[10px] font-mono tabular-nums font-bold leading-tight truncate ${
                    seatUid ? 'text-[#FDE047]' : 'text-[#34D399]'
                  }`}
                >
                  {seatUid ? formatMinor(seatWalletMinor, currency, false) : `Seat ${roomIdx + 1}`}
                </div>
              </div>
            </button>
            );
          });
        })()}
      </div>

      {/* SLEEK RESPONSIVE CONTROL DOCK — SINGLE ROW IN LANDSCAPE, COMPACT 2 ROWS IN PORTRAIT */}
      <div className="relative shrink-0 z-40 flex flex-col items-center w-full max-w-full px-1 pb-0.5">
        {/* Table / Slab Selector Popover */}
        {showTablePicker && (
          <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-[min(92vw,370px)] max-h-[220px] overflow-y-auto bg-[#0F1016]/96 backdrop-blur-md border border-[#C5912C]/80 rounded-2xl p-3 shadow-2xl space-y-2">
            <div className="flex items-center justify-between sticky top-0 bg-[#0F1016]/96 pb-1">
              <span className="text-[11px] font-bold text-[#FDE08D] uppercase tracking-wider">
                {showTablePicker === 'table'
                  ? `Table #${currentTableNumber} · Select Table`
                  : `Select Stake Slab (${currency})`}
              </span>
              <button
                type="button"
                onClick={() => setShowTablePicker(null)}
                className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close selector"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {showTablePicker === 'table' ? (
              <div className="space-y-2">
                <div className="text-xs text-slate-300 bg-[#141620] border border-slate-700 rounded-xl p-2 flex items-center justify-between">
                  <span>Current Table</span>
                  <span className="font-mono font-bold text-[#FDE08D]">
                    #{currentTableNumber} · {activeRoom?.seatCount ?? 0}/{POOL_SEATS} Seats
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleNextTable(false)}
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-200/80 text-white text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <span>Jump to Next Table (#{currentTableNumber + 1})</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                {currencySlabs
                  .filter((s) => s.enabled)
                  .map((slab, idx) => {
                    const active = selectedSlab?.slabId === slab.slabId;
                    const colorClass = SLAB_BUTTON_COLORS[idx % SLAB_BUTTON_COLORS.length];
                    return (
                      <button
                        key={slab.slabId}
                        type="button"
                        onClick={() => {
                          onSelectSlab(slab.slabNumber);
                          setWinnerBanner(null);
                          clearPayoutSequence();
                          setSpotlightSeat(null);
                          setShowTablePicker(null);
                        }}
                        className={`py-1.5 px-1.5 rounded-xl border-2 text-center transition-all cursor-pointer active:scale-95 hover:brightness-110 shadow-md ${colorClass} ${
                          active ? 'ring-2 ring-white ring-offset-1 ring-offset-[#0F1016] scale-[1.03] font-black' : ''
                        }`}
                      >
                        <div className="text-[10px] font-black tracking-wide leading-none drop-shadow-sm">
                          S{slab.slabNumber}
                        </div>
                        <div className="text-[11px] font-mono font-black tabular-nums mt-0.5 leading-none truncate drop-shadow-sm">
                          {formatMinor(slab.stakeMinor, currency, false).replace(/\.00$/, '')}
                        </div>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        <div className="ep-dock-rows max-w-full overflow-x-auto no-scrollbar py-0.5">
          {/* Group 1: Add to Pool / Pool Balance + Slab */}
          <div className="flex flex-nowrap items-center justify-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setShowTablePicker(null);
                setTransferDir('toPool');
                setTransferAmountInput(String(minPoolTransferMajor));
                setShowAddToPoolModal(true);
              }}
              aria-label={effectivePoolBalanceMinor > 0 ? 'Pool Balance' : 'Add to Pool'}
              className={`ep-dock-btn ep-dock-gloss shrink-0 rounded-full border-0 outline-none font-extrabold tracking-wide flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-all active:scale-95 hover:brightness-110 ${
                effectivePoolBalanceMinor > 0
                  ? 'bg-gradient-to-b from-emerald-500 to-teal-700 text-white font-mono tabular-nums'
                  : 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950'
              }`}
            >
              {effectivePoolBalanceMinor > 0 ? (
                <span className="notranslate" translate="no">
                  {formatMinor(effectivePoolBalanceMinor, currency, false)}
                </span>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5 shrink-0 stroke-[3]" />
                  <span>Add to Pool</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAddToPoolModal(false);
                setShowTablePicker((v) => (v === 'slab' ? null : 'slab'));
              }}
              aria-label="Select slab"
              className="ep-dock-btn ep-dock-gloss shrink-0 rounded-full border-0 outline-none bg-gradient-to-b from-violet-500 to-indigo-700 hover:brightness-110 font-extrabold text-white flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-all active:scale-95"
            >
              <Layers className="w-3 h-3 text-violet-100 shrink-0 stroke-[2.5]" />
              <span>Slab {selectedSlab?.slabNumber ?? selectedSlabNum}</span>
            </button>
          </div>

          {/* Group 2: Table # + Next + PLAY */}
          <div className="flex flex-nowrap items-center justify-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAddToPoolModal(false);
                setShowTablePicker((v) => (v === 'table' ? null : 'table'));
              }}
              aria-label="Table number"
              className="ep-dock-btn ep-dock-gloss shrink-0 rounded-full border-0 outline-none bg-gradient-to-b from-amber-500 to-red-700 hover:brightness-110 font-extrabold text-white flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-all active:scale-95"
            >
              <Table2 className="w-3 h-3 text-amber-100 shrink-0 stroke-[2.5]" />
              <span>Table #{currentTableNumber}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleNextTable(false)}
              title={`Next Table (#${currentTableNumber + 1})`}
              aria-label="Next table"
              className="ep-dock-btn ep-dock-gloss shrink-0 rounded-full border-0 outline-none bg-gradient-to-b from-sky-500 to-indigo-700 hover:brightness-110 text-white font-extrabold tracking-wide flex items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap transition-all active:scale-95"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 stroke-[3]" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (!hasPlayableRealFunds) {
                  onNotify('err', 'Deposit real funds to play — watching live demo mode.');
                  return;
                }
                if (isSeated && activeRoom?.status === 'WAITING' && !usingDemoTable) {
                  onNotify('ok', "You're already seated at this table — waiting for remaining players.");
                  return;
                }
                if (isLockedOrSpinning) {
                  if (isSeated) {
                    onNotify(
                      'ok',
                      remainingSec && remainingSec > 0
                        ? `You're in this round (${remainingSec}s left) — next table opens automatically.`
                        : 'Settling current round — next table opens automatically.'
                    );
                    return;
                  }
                  if (activeRoom && uid && !usingDemoTable && remainingSec === 0 && !isSpinning) {
                    setBusy('join');
                    void cancelAndRefundExpiredLockedRoom(activeRoom, uid)
                      .then(() => {
                        autoSettledRoomRef.current = null;
                        return handleJoin();
                      })
                      .finally(() => setBusy(null));
                    return;
                  }
                }
                void handleJoin();
              }}
              disabled={busy === 'join' || (isSeated && isLockedOrSpinning) || (!isLockedOrSpinning && !canJoin && !isSeated && hasPlayableRealFunds)}
              className="ep-dock-btn ep-dock-gloss shrink-0 rounded-full border-0 outline-none font-black tracking-wide uppercase text-slate-950 bg-gradient-to-b from-[#FDE047] via-[#EAB308] to-[#CA8A04] hover:brightness-105 active:scale-95 transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-slate-950 shrink-0" />
              <span>Play</span>
            </button>
          </div>
        </div>
      </div>

      {/* ADD TO POOL TRANSFER POPUP MODAL — VIEWPORT-SAFE FOR PORTRAIT, LANDSCAPE & APK */}
      {showAddToPoolModal && (
        <div
          className="ep-modal-backdrop fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Add to Pool Transfer"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddToPoolModal(false);
          }}
        >
          <div className="ep-modal-panel w-full max-w-sm sm:max-w-md max-h-full flex flex-col bg-[#0F1118] border border-[#C5912C]/70 rounded-2xl sm:rounded-3xl shadow-[0_24px_80px_rgba(0,0,0,0.9)] overflow-hidden">
            {/* Sticky Header */}
            <div className="ep-modal-header shrink-0 flex items-center justify-between px-4 sm:px-5 py-3 border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-amber-500/15 border border-[#C5912C]/60 flex items-center justify-center shrink-0">
                  <ArrowDownUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#FDE047]" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold text-white leading-tight truncate">Add to Pool</h2>
                  <p className="text-[10px] sm:text-[11px] text-slate-400 truncate">Transfer between Main &amp; Pool balance</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddToPoolModal(false)}
                className="p-1.5 rounded-full bg-slate-800/70 hover:bg-slate-700 text-slate-300 cursor-pointer shrink-0"
                aria-label="Close transfer modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="ep-modal-body flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3 sm:space-y-4">
              {/* Balance Comparison Cards */}
              <div className="grid grid-cols-2 gap-2">
                <div className="ep-compact-tile rounded-xl sm:rounded-2xl bg-[#161923] border border-[#C5912C]/35 p-2.5 sm:p-3">
                  <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Main Balance
                  </div>
                  <div
                    className="mt-0.5 text-sm sm:text-base font-mono font-black tabular-nums text-[#FDE08D] truncate notranslate"
                    translate="no"
                  >
                    {formatMinor(effectiveMainBalanceMinor, currency, false)}
                  </div>
                </div>
                <div className="ep-compact-tile rounded-xl sm:rounded-2xl bg-[#0A2218] border border-emerald-500/45 p-2.5 sm:p-3">
                  <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-emerald-300/80">
                    Pool Balance
                  </div>
                  <div
                    className="mt-0.5 text-sm sm:text-base font-mono font-black tabular-nums text-emerald-300 truncate notranslate"
                    translate="no"
                  >
                    {formatMinor(effectivePoolBalanceMinor, currency, false)}
                  </div>
                </div>
              </div>

              {/* Direction Toggle */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl sm:rounded-2xl bg-[#08090D] border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setTransferDir('toPool');
                    setTransferAmountInput(String(minPoolTransferMajor));
                  }}
                  className={`ep-compact-btn py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                    transferDir === 'toPool'
                      ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Main → Pool
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTransferDir('toMain');
                    setTransferAmountInput(
                      effectivePoolBalanceMinor > 0 ? String((effectivePoolBalanceMinor / 100).toFixed(2)).replace(/\.00$/, '') : '0'
                    );
                  }}
                  className={`ep-compact-btn py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                    transferDir === 'toMain'
                      ? 'bg-emerald-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Pool → Main
                </button>
              </div>

              {/* Custom Amount Input */}
              <div className="space-y-1.5 sm:space-y-2">
                <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px]">
                  <label className="font-semibold text-slate-300 truncate">
                    {transferDir === 'toPool'
                      ? `Amount (Min ${formatMinor(minPoolTransferMinor, currency, false)} · Unlimited)`
                      : 'Amount to return to Main Balance'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const maxMinor = transferDir === 'toPool' ? effectiveMainBalanceMinor : effectivePoolBalanceMinor;
                      setTransferAmountInput((maxMinor / 100).toFixed(2).replace(/\.00$/, ''));
                    }}
                    className="text-[11px] font-bold text-[#FDE047] hover:underline cursor-pointer shrink-0"
                  >
                    Max
                  </button>
                </div>
                <input
                  type="number"
                  min={transferDir === 'toPool' ? minPoolTransferMajor : 0.01}
                  step="any"
                  value={transferAmountInput}
                  onChange={(e) => setTransferAmountInput(e.target.value)}
                  placeholder={transferDir === 'toPool' ? `Min ${minPoolTransferMajor}` : 'Amount'}
                  className="ep-compact-btn w-full px-3 py-2 rounded-xl sm:rounded-2xl bg-[#07080C] border border-slate-700 focus:border-[#EAB308] text-sm sm:text-base font-mono font-bold text-white outline-none"
                />
                {transferDir === 'toPool' && (
                  <div className="grid grid-cols-5 gap-1.5">
                    {quickTransferAmounts.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setTransferAmountInput(String(amt))}
                        className="py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-[#181B25] hover:bg-[#242838] border border-[#C5912C]/35 text-[11px] font-mono font-bold text-slate-100 cursor-pointer"
                      >
                        {amt}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Submit Transfer or Deposit Prompt */}
              {!hasPlayableRealFunds && transferDir === 'toPool' ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowAddToPoolModal(false);
                    onGoToDeposit?.();
                  }}
                  className="ep-compact-btn w-full py-2.5 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wide cursor-pointer active:scale-[0.98] transition-all shadow-lg bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 border-0"
                >
                  Deposit Real Funds to Play
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleExecutePoolTransfer(transferDir, Number(transferAmountInput))}
                  className={`ep-compact-btn w-full py-2.5 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wide cursor-pointer active:scale-[0.98] transition-all shadow-lg ${
                    transferDir === 'toPool'
                      ? 'bg-gradient-to-b from-[#FDE047] via-[#EAB308] to-[#CA8A04] text-slate-950 border border-[#FEF08A]'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border border-emerald-300'
                  }`}
                >
                  {transferDir === 'toPool'
                    ? 'Transfer to Pool'
                    : 'Transfer to Main Balance'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
