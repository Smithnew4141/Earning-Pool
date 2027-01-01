import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, Check, ChevronRight, Crown, Layers, Lock, Play, Plus, Table2, X } from 'lucide-react';
import {
  getCountdownAudioConfig,
  sfxAnnouncement,
  sfxApplause,
  sfxBallClack,
  sfxBallDeal,
  sfxBallLock,
  sfxBoardBomb,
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
  AnimatedGirlHost,
  HostDollarChainOverlay,
  PoolBallMotionOverlay,
  RobotWinningBallOverlay,
  SpinnableLockBall,
  type HostVisualState,
  type UserBallPhase,
  type WinnerSeatInfo,
} from './BoardHostAndBalls';
import {
  preloadWinnerVfxAssets,
  WinnerVfxExplosionOverlay,
} from './WinnerVfxCanvas';
import { BoardCustomAnimationsLayer, PlatformPopupOverlay } from './GameBoardOverlays';
import { GameplayCoachStrip, type TutorialStepId } from './GameplayTutorial';
import { PoolBall } from './PoolBall';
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
  fetchGameModesConfig,
  fetchPlatformAppearance,
  fetchRoomPresence,
  GAME_MODES_UPDATED_EVENT,
  getCachedAppearance,
  getCachedGameModes,
  notifyPresenceRoundEnd,
  PRESENCE_UPDATED_EVENT,
  RAIL_THEME_STYLES,
  recordSystemCreditEvent,
  sendPresenceHeartbeat,
  sendPresenceOfflineBeacon,
} from '../lib/platformApi';
import type {
  CurrencyCode,
  DrawRecord,
  GameModeConfig,
  PlatformAppearanceConfig,
  PlayerPresenceEntry,
  Room,
  SlabConfig,
  SystemFlags,
  Wallet,
} from '../types/platform';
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
  tutorialActive?: boolean;
  onCompleteTutorial?: () => void;
  onRequestLandscape?: () => void;
}

// Symmetrical elliptically anchored seat positions keeping all avatars & balls cleanly visible inside mobile & desktop screens
const SEAT_SLOTS = [
  { label: 'Seat 1', xPct: 21, yPct: 30, posClass: 'top-[30%] left-[21%] -translate-x-1/2 -translate-y-1/2' },
  { label: 'Seat 2', xPct: 79, yPct: 30, posClass: 'top-[30%] left-[79%] -translate-x-1/2 -translate-y-1/2' },
  { label: 'Seat 3', xPct: 10.5, yPct: 58.5, posClass: 'top-[58.5%] left-[10.5%] sm:left-[9.5%] -translate-x-1/2 -translate-y-1/2' },
  { label: 'Seat 4', xPct: 89.5, yPct: 58.5, posClass: 'top-[58.5%] left-[89.5%] sm:left-[90.5%] -translate-x-1/2 -translate-y-1/2' },
  { label: 'Seat 5', xPct: 25, yPct: 87.5, posClass: 'top-[87.5%] left-[25%] -translate-x-1/2 -translate-y-1/2' },
  { label: 'Seat 6', xPct: 75, yPct: 87.5, posClass: 'top-[87.5%] left-[75%] -translate-x-1/2 -translate-y-1/2' },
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
  tutorialActive = false,
  onCompleteTutorial,
  onRequestLandscape,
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
    winningBallNumber: number;
    winners: Array<{ roomIdx: number; uid: string; name: string; payoutMinor: number; isMe: boolean }>;
    boardFeeMinor: number;
  } | null>(null);
  const [robotRevealBall, setRobotRevealBall] = useState<number | null>(null);
  const [payoutPhase, setPayoutPhase] = useState<'idle' | 'announce' | 'flying' | 'arrived'>('idle');
  const [coinsLaunched, setCoinsLaunched] = useState<boolean>(false);
  const [shatterActive, setShatterActive] = useState<boolean>(false);
  const [shatterKey, setShatterKey] = useState<number>(0);
  const [boardShakeActive, setBoardShakeActive] = useState<boolean>(false);
  const [showWinnerPopup, setShowWinnerPopup] = useState<boolean>(false);
  const [showTablePicker, setShowTablePicker] = useState<'table' | 'slab' | null>(null);
  const [showAddToPoolModal, setShowAddToPoolModal] = useState<boolean>(false);
  const [transferDir, setTransferDir] = useState<'toPool' | 'toMain'>('toPool');
  const [transferAmountInput, setTransferAmountInput] = useState<string>('5');
  const [dismissedLiveRoomIds, setDismissedLiveRoomIds] = useState<string[]>([]);
  const [settleRetryTick, setSettleRetryTick] = useState<number>(0);
  const [appearance, setAppearance] = useState<PlatformAppearanceConfig>(() => getCachedAppearance());
  const [gameModes, setGameModes] = useState<GameModeConfig>(() => getCachedGameModes());
  const [presenceMap, setPresenceMap] = useState<Record<string, PlayerPresenceEntry>>({});
  const [playModeArmed, setPlayModeArmed] = useState<boolean>(false);
  const SEAT_PICK_WINDOW_SEC = 15;
  const [seatPickDeadlineMs, setSeatPickDeadlineMs] = useState<number | null>(null);
  const [seatExpiredRoomIds, setSeatExpiredRoomIds] = useState<string[]>([]);
  const collectedStakeRoomsRef = useRef<Set<string>>(new Set());
  const systemCreditSettledRoomsRef = useRef<Set<string>>(new Set());
  const lastBallLockTickSecRef = useRef<number | null>(null);

  // Eagerly preload celebration girl PNGs so mobile APK & web show them instantly on win
  useEffect(() => {
    preloadWinnerVfxAssets();
  }, []);

  // Keep Free/Premium game mode settings synced in real time
  useEffect(() => {
    void fetchGameModesConfig().then(setGameModes).catch(() => {});
    const onModes = (e: Event) => {
      const detail = (e as CustomEvent<GameModeConfig>).detail;
      if (detail) setGameModes(detail);
    };
    window.addEventListener(GAME_MODES_UPDATED_EVENT, onModes);
    return () => window.removeEventListener(GAME_MODES_UPDATED_EVENT, onModes);
  }, []);

  // Live practical first-time user walkthrough state (zero dimmed popup — runs directly on the real board)
  const [tutStep, setTutStep] = useState<TutorialStepId>('welcome');
  const [tutAddPoolDone, setTutAddPoolDone] = useState<boolean>(false);
  const [tutSlabDone, setTutSlabDone] = useState<boolean>(false);
  const [tutJoined, setTutJoined] = useState<boolean>(false);
  const [tutSpunBall, setTutSpunBall] = useState<boolean>(false);
  const [tutLockedBall, setTutLockedBall] = useState<boolean>(false);
  const [tutDrawDone, setTutDrawDone] = useState<boolean>(false);
  const tutStepRef = useRef<TutorialStepId>(tutStep);
  const tutActiveRef = useRef<boolean>(tutorialActive);
  tutStepRef.current = tutStep;
  tutActiveRef.current = tutorialActive;

  // Animated Girl Host + Authentic Pool Ball Swipe & 15s Lock state
  const BALL_LOCK_WINDOW_SEC = 15;
  const [userBallPhase, setUserBallPhase] = useState<UserBallPhase>('idle');
  const [userBallNumber, setUserBallNumber] = useState<number>(7);
  const [userBallPopKey, setUserBallPopKey] = useState<number>(0);
  const [userBallRunning, setUserBallRunning] = useState<boolean>(false);
  const [hasSwipedBall, setHasSwipedBall] = useState<boolean>(false);
  const [ballLockDeadlineMs, setBallLockDeadlineMs] = useState<number | null>(null);
  const [dealtFlights, setDealtFlights] = useState<
    Array<{
      id: string;
      roomIdx: number;
      ballNumber: number;
      concealed?: boolean;
      target: { xPct: number; yPct: number };
      delayMs: number;
    }>
  >([]);
  const [flightsLaunched, setFlightsLaunched] = useState<boolean>(false);
  const [seatBalls, setSeatBalls] = useState<Record<number, number>>({});
  const [dealingBallNumber, setDealingBallNumber] = useState<number | null>(null);
  const [opponentRollingBall, setOpponentRollingBall] = useState<{
    roomIdx: number;
    ballNumber: number;
    target: { xPct: number; yPct: number };
  } | null>(null);
  const [ballDealReplayKey, setBallDealReplayKey] = useState<number>(0);
  const dealtForKeyRef = useRef<string>('');
  const ballTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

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

  const formatSpokenAmount = (minor: number, curr: CurrencyCode): string => {
    const safeMinor = Math.max(0, Math.round(minor));
    const whole = Math.floor(safeMinor / 100);
    const cents = safeMinor % 100;
    const unitNames: Record<string, { singular: string; plural: string; sub: string }> = {
      USD: { singular: 'dollar', plural: 'dollars', sub: 'cents' },
      BDT: { singular: 'taka', plural: 'taka', sub: 'paisa' },
      EUR: { singular: 'euro', plural: 'euros', sub: 'cents' },
      GBP: { singular: 'pound', plural: 'pounds', sub: 'pence' },
      INR: { singular: 'rupee', plural: 'rupees', sub: 'paisa' },
    };
    const u = unitNames[curr];
    if (u) {
      const mainPart = `${whole} ${whole === 1 ? u.singular : u.plural}`;
      return cents > 0 ? `${mainPart} and ${cents} ${u.sub}` : mainPart;
    }
    return cents > 0 ? `${whole}.${String(cents).padStart(2, '0')} ${curr}` : `${whole} ${curr}`;
  };

  const clearPayoutSequence = () => {
    for (const id of payoutTimersRef.current) clearTimeout(id);
    payoutTimersRef.current = [];
    setCoinsLaunched(false);
    setShatterActive(false);
    setBoardShakeActive(false);
    setShowWinnerPopup(false);
    setPayoutPhase('idle');
  };

  const triggerPayoutSequence = (info: {
    name: string;
    payoutMinor: number;
    isMe: boolean;
    winnerUid: string;
    winnerRoomIdx: number;
    winningBallNumber: number;
    winners: Array<{ roomIdx: number; uid: string; name: string; payoutMinor: number; isMe: boolean }>;
    boardFeeMinor: number;
  }) => {
    clearPayoutSequence();
    setRobotRevealBall(info.winningBallNumber);
    setWinnerBanner(info);
    setPayoutPhase('announce');

    const hasWinners = info.winners.length > 0;

    if (!hasWinners) {
      // No exact match: short pause, then blast reveal and settle chime
      const tNoWinArrive = setTimeout(() => {
        setPayoutPhase('arrived');
      }, 400);
      const tNoWinBlast = setTimeout(() => {
        setShatterKey((k) => k + 1);
        setShatterActive(true);
        setBoardShakeActive(true);
        sfxBoardBomb();
        const tNoWinSettleSfx = setTimeout(() => sfxSettle(), 380);
        const tShakeEnd = setTimeout(() => setBoardShakeActive(false), 660);
        const tNoWinPopup = setTimeout(() => setShowWinnerPopup(true), 950);
        const tNoWinPopupHide = setTimeout(() => setShowWinnerPopup(false), 3950);
        const tShatterEnd = setTimeout(() => setShatterActive(false), 6200);
        payoutTimersRef.current.push(tNoWinSettleSfx, tShakeEnd, tNoWinPopup, tNoWinPopupHide, tShatterEnd);
      }, 500);
      payoutTimersRef.current.push(tNoWinArrive, tNoWinBlast);
      return;
    }

    // ACT 1: Distribute original US $1 bills directly to matching winner seat(s) first
    const tFly = setTimeout(() => {
      setPayoutPhase('flying');
      sfxCoinsFly();
      const tLaunch = setTimeout(() => setCoinsLaunched(true), 40);
      payoutTimersRef.current.push(tLaunch);
    }, 550);

    const tArrive = setTimeout(() => {
      setPayoutPhase('arrived');
      sfxCoinsArrive();
    }, 2450);

    // ACT 2: After a 1-second clean breathing gap following payout arrival, launch winner celebration VFX, voice announcement & compact result popup
    const tCelebrateStart = setTimeout(() => {
      setShatterKey((k) => k + 1);
      setShatterActive(true);
      setBoardShakeActive(true);
      sfxBoardBomb();

      const tShakeEnd = setTimeout(() => {
        setBoardShakeActive(false);
      }, 660);

      const tClaps = setTimeout(() => {
        sfxApplause(2.6);
      }, 220);

      const tWinStinger = setTimeout(() => {
        if (info.isMe) sfxWin();
        else sfxSettle();
      }, 340);

      // Voice congratulation enters clearly after the fanfare stinger peaks so it is never drowned out
      const tVoiceAnnounce = setTimeout(() => {
        const myWinner = info.winners.find((w) => w.isMe);
        const payoutMinorVal = myWinner ? myWinner.payoutMinor : info.payoutMinor;
        const spokenAmt = formatSpokenAmount(payoutMinorVal, currency);
        const spokenNames = info.winners.map((w) => (w.isMe ? displayName || w.name : w.name));
        sfxAnnouncement(
          myWinner ? displayName || myWinner.name : info.winners[0]?.name || info.name,
          Boolean(myWinner),
          spokenAmt,
          spokenNames,
          { minor: payoutMinorVal, currency }
        );
      }, 900);

      // Show compact Winner Result Popup briefly (3.5s) so users see their amount without blocking the page
      const tPopup = setTimeout(() => {
        setShowWinnerPopup(true);
      }, 1050);

      const tPopupHide = setTimeout(() => {
        setShowWinnerPopup(false);
      }, 4550);

      const tShatterEnd = setTimeout(() => {
        setShatterActive(false);
      }, 6200);

      payoutTimersRef.current.push(
        tShakeEnd,
        tClaps,
        tWinStinger,
        tVoiceAnnounce,
        tPopup,
        tPopupHide,
        tShatterEnd
      );
    }, 3450);

    payoutTimersRef.current.push(tFly, tArrive, tCelebrateStart);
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
    tutorialActive ||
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

  // If the user transitions from demo/unfunded into funded mode while cached demo bots sit on the table,
  // immediately clear those bots so the player enters an empty board (0/6 seats).
  const prevHasRealDepositRef = useRef<boolean>(hasRealDeposit);
  useEffect(() => {
    const wasFunded = prevHasRealDepositRef.current;
    prevHasRealDepositRef.current = hasRealDeposit;
    if (!wasFunded && hasRealDeposit && selectedSlab && demoRoom && demoRoom.seatCount > 0 && !demoRoom.seatUids.includes(uid || '')) {
      onUpdateDemoRoomRef.current(selectedSlab.slabId, makeLocalSandboxRoom(selectedSlab, 0, demoRoom.cycle));
    }
  }, [hasRealDeposit, selectedSlab, demoRoom, uid]);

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
  const currentRoundKey = activeRoom ? `${activeRoom.roomId}_c${activeRoom.cycle}` : '';
  const myPresence = presenceMap[myEffectiveUid];
  const isLockedOutForCurrentRound = Boolean(
    activeRoom &&
      (activeRoom.status === 'WAITING' || activeRoom.status === 'LOCKED_20S') &&
      myPresence?.lockedUntilRoundEnds &&
      myPresence.roundKey === currentRoundKey
  );

  // Presence heartbeat, unexpected-exit offline beacon, and SSE refresh
  useEffect(() => {
    if (!activeRoom || !uid) return;
    const roomId = activeRoom.roomId;
    const roundKey = `${activeRoom.roomId}_c${activeRoom.cycle}`;
    const activeStatus = activeRoom.status === 'WAITING' || activeRoom.status === 'LOCKED_20S';

    const syncPresence = async () => {
      try {
        const list = await fetchRoomPresence(roomId);
        const next: Record<string, PlayerPresenceEntry> = {};
        for (const entry of list) next[entry.uid] = entry;
        setPresenceMap(next);
      } catch {
        // non-fatal
      }
    };

    if (!activeStatus) {
      void notifyPresenceRoundEnd(roomId, roundKey);
      return;
    }

    const sendBeat = () => {
      if (document.hidden) return;
      void sendPresenceHeartbeat({
        uid,
        displayName,
        roomId,
        roundKey,
        isSeated,
      })
        .then((res) => {
          if (res.entry) {
            setPresenceMap((prev) => ({ ...prev, [uid]: res.entry! }));
          }
        })
        .catch(() => {});
    };

    sendBeat();
    void syncPresence();
    const timer = window.setInterval(() => {
      sendBeat();
      void syncPresence();
    }, 6_000);

    const markOffline = () => {
      if (!isSeated) return;
      sendPresenceOfflineBeacon({
        uid,
        roomId,
        roundKey,
        isSeated: true,
      });
    };

    const onVisibility = () => {
      if (document.hidden) {
        markOffline();
      } else {
        void syncPresence();
      }
    };

    const onPresenceEvent = () => {
      void syncPresence();
    };

    window.addEventListener('pagehide', markOffline);
    window.addEventListener('beforeunload', markOffline);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(PRESENCE_UPDATED_EVENT, onPresenceEvent);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', markOffline);
      window.removeEventListener('beforeunload', markOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(PRESENCE_UPDATED_EVENT, onPresenceEvent);
    };
  }, [activeRoom?.roomId, activeRoom?.cycle, activeRoom?.status, uid, displayName, isSeated]);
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
      (tutorialActive && tutStep !== 'draw') ||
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
      // Reserve opening second so the lock harp glissando rings cleanly without overlapping the first bell tick
      lastTickSecRef.current = remainingSec ?? 20;
      sfxLockCountdown();
    }
    prevStatusRef.current = status;
  }, [activeRoom?.status, remainingSec]);

  useEffect(() => {
    if (activeRoom?.status === 'LOCKED_20S' && remainingSec !== null) {
      const hbThreshold = getCountdownAudioConfig().thresholdSec || 5;
      // Full countdown timing: first 15s (20 -> 6) play Bell tune only; final 5s (5 -> 1) play Bell + Heartbeat both
      if (remainingSec > 0 && remainingSec <= 20 && lastTickSecRef.current !== remainingSec) {
        lastTickSecRef.current = remainingSec;
        sfxTick(remainingSec <= hbThreshold, false, remainingSec);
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
    setPlayModeArmed(false);
    setSeatPickDeadlineMs(null);
    if (activeRoom && seatExpiredRoomIds.includes(activeRoom.roomId)) {
      setShowTablePicker(null);
      onNotify(
        'err',
        'Seat selection expired (15s) for this room. Wait for the round to finish or click Next Room.'
      );
      return;
    }
    if (isLockedOutForCurrentRound) {
      setShowTablePicker(null);
      onNotify(
        'err',
        'You exited this round unexpectedly and cannot rejoin until the current round concludes.'
      );
      return;
    }
    if (!hasPlayableRealFunds) {
      setShowTablePicker(null);
      onNotify(
        'err',
        gameModes.freeModeEnabled
          ? 'No real balance available — deposit funds for Premium play. Watching Free Mode.'
          : 'Free Mode is currently disabled by Admin. Deposit real funds to play Premium tables.'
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
    setRobotRevealBall(null);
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
    // Keep the center robotic ball concealed (?) during the reveal spin — never flash or leak numbers early
    setRobotRevealBall(0);
    if (spinTimerRef.current) clearInterval(spinTimerRef.current);
    spinTimerRef.current = setInterval(() => {
      setSpotlightSeat(step % seatCount);
      step += 1;
    }, 115);

    // Build complete locked ball map for all 6 participants before asking the Robot to pick
    const finalSeatBalls: Record<number, number> = { ...seatBalls };
    if (activeRoom.seatUids.includes(myEffectiveUid) || userVisualSlotIdx === HERO_VISUAL_SLOT) {
      finalSeatBalls[userRoomSlotIdx] = userBallNumber;
    }
    for (let i = 0; i < activeRoom.seatCount; i++) {
      if (!finalSeatBalls[i]) {
        const fallbackSeed = new Uint32Array(1);
        crypto.getRandomValues(fallbackSeed);
        finalSeatBalls[i] = (fallbackSeed[0] % 15) + 1;
      }
    }
    const seatBallNumbers = Array.from(
      { length: activeRoom.seatCount },
      (_, i) => finalSeatBalls[i]
    );
    const lockedBallNumbers = Array.from(
      new Set(
        seatBallNumbers.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= 15)
      )
    ).sort((a, b) => a - b);

    try {
      if (uid && !usingDemoTable) {
        const settleRoomKey = `${activeRoom.roomId}_c${activeRoom.cycle}`;
        const { draw, autoRejoined, callerSeatSettled, winningBallNumber } = await settleLockedRoom(
          activeRoom,
          uid,
          lockedBallNumbers,
          seatBallNumbers
        );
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

        setSeatBalls(finalSeatBalls);
        setUserBallPhase('locked');
        setUserBallRunning(false);
        setBallLockDeadlineMs(null);

        // Use the server's authoritative cryptographic reveal winner (ledger credits 100% of winnerPayoutMinor to draw.winnerUid)
        const isMe = draw.winnerUid === uid;
        const authoritativeWinner = [
          {
            roomIdx: winnerIdx,
            uid: draw.winnerUid,
            name: activeRoom.seatNames[winnerIdx] || draw.winnerName || `Player ${winnerIdx + 1}`,
            payoutMinor: draw.winnerPayoutMinor,
            isMe,
          },
        ];

        setSpotlightSeat(winnerIdx);
        setIsSpinning(false);
        let nextPoolAfterSettle = effectivePoolBalanceRef.current;
        if (isMe && callerSeatSettled) {
          nextPoolAfterSettle = effectivePoolBalanceRef.current + draw.winnerPayoutMinor;
          persistPoolBalance(nextPoolAfterSettle);
        }
        // Record system charge & prize payout in System Credit Account (idempotent)
        if (!systemCreditSettledRoomsRef.current.has(settleRoomKey)) {
          systemCreditSettledRoomsRef.current.add(settleRoomKey);
          if (draw.houseRakeMinor > 0) {
            void recordSystemCreditEvent({
              idempotencyKey: `charge_${settleRoomKey}`,
              type: 'SYSTEM_CHARGE_CREDIT',
              currency: activeRoom.currency,
              amountMinor: draw.houseRakeMinor,
              roomId: activeRoom.roomId,
              cycle: activeRoom.cycle,
              note: `Deducted system charge for room ${activeRoom.roomId} cycle #${activeRoom.cycle}`,
            });
          }
          if (draw.winnerPayoutMinor > 0) {
            void recordSystemCreditEvent({
              idempotencyKey: `prize_${settleRoomKey}`,
              type: 'PRIZE_DISBURSED',
              currency: activeRoom.currency,
              amountMinor: draw.winnerPayoutMinor,
              roomId: activeRoom.roomId,
              cycle: activeRoom.cycle,
              note: `Prize paid to ${authoritativeWinner[0].name} (Ball #${winningBallNumber})`,
            });
          }
        }
        triggerPayoutSequence({
          name: authoritativeWinner[0].name,
          payoutMinor: authoritativeWinner[0].payoutMinor,
          isMe,
          winnerUid: authoritativeWinner[0].uid,
          winnerRoomIdx: authoritativeWinner[0].roomIdx,
          winningBallNumber,
          winners: authoritativeWinner,
          boardFeeMinor: draw.houseRakeMinor,
        });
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
        // Pick the winning number EXCLUSIVELY from the set locked in by the 6 participants!
        const winningBallNumber =
          lockedBallNumbers.length > 0
            ? lockedBallNumbers[arr[0] % lockedBallNumbers.length]
            : (arr[0] % 15) + 1;

        await new Promise((res) => setTimeout(res, 1200));
        if (spinTimerRef.current) {
          clearInterval(spinTimerRef.current);
          spinTimerRef.current = null;
        }

        // Reveal all participants' locked ball numbers at the exact moment the winning number is announced
        setSeatBalls(finalSeatBalls);
        setUserBallPhase('locked');
        setUserBallRunning(false);
        setBallLockDeadlineMs(null);

        const matchedIdxs: number[] = [];
        for (let i = 0; i < activeRoom.seatCount; i++) {
          if (finalSeatBalls[i] === winningBallNumber) {
            matchedIdxs.push(i);
          }
        }

        // Equal split after deducting the board fee (houseRakeMinor)
        const netDistributableMinor = Math.max(0, math.totalPoolMinor - math.houseRakeMinor);
        const splitWinners: Array<{ roomIdx: number; uid: string; name: string; payoutMinor: number; isMe: boolean }> =
          matchedIdxs.length > 0
            ? (() => {
                const perShare = Math.floor(netDistributableMinor / matchedIdxs.length);
                const remainder = netDistributableMinor - perShare * matchedIdxs.length;
                return matchedIdxs.map((idx, pos) => ({
                  roomIdx: idx,
                  uid: activeRoom.seatUids[idx],
                  name: activeRoom.seatNames[idx] || `Player ${idx + 1}`,
                  payoutMinor: perShare + (pos === 0 ? remainder : 0),
                  isMe: activeRoom.seatUids[idx] === myEffectiveUid,
                }));
              })()
            : [];

        const shareByRoomIdx = new Map(splitWinners.map((w) => [w.roomIdx, w.payoutMinor]));
        const primaryWinner = splitWinners[0] ?? null;

        const nextBalances = (
          activeRoom.seatBalancesMinor && activeRoom.seatBalancesMinor.length === activeRoom.seatUids.length
            ? [...activeRoom.seatBalancesMinor]
            : activeRoom.seatNames.map((n, i) => getBotMainWalletMinor(n, activeRoom.currency, i))
        ).map((bal, i) => bal + (shareByRoomIdx.get(i) ?? 0));

        const settledRoom: Room = {
          ...activeRoom,
          seatBalancesMinor: nextBalances,
          status: 'SETTLED',
          winnerUid: primaryWinner ? primaryWinner.uid : '',
          winnerName: primaryWinner
            ? splitWinners.length > 1
              ? `${splitWinners.length} Winners (Ball #${winningBallNumber})`
              : primaryWinner.name
            : `No Match (Ball #${winningBallNumber})`,
          winnerPayoutMinor: primaryWinner ? primaryWinner.payoutMinor : 0,
          houseRakeMinor: primaryWinner ? math.houseRakeMinor : 0,
          updatedAt: new Date().toISOString(),
        };
        const demoDraw: DrawRecord = {
          drawId: `demo_draw_${Date.now()}`,
          roomId: activeRoom.roomId,
          currency: activeRoom.currency,
          slabNumber: activeRoom.slabNumber,
          cycle: activeRoom.cycle,
          totalPoolMinor: math.totalPoolMinor,
          winnerPayoutMinor: primaryWinner ? netDistributableMinor : 0,
          houseRakeMinor: primaryWinner ? math.houseRakeMinor : 0,
          winnerUid: settledRoom.winnerUid,
          winnerName: settledRoom.winnerName,
          commitHash: `demo_sha256_${Date.now().toString(16)}`,
          serverSeed: `demo_seed_${Math.random().toString(16).slice(2)}`,
          clientSeedDigest: 'demo_client_digest',
          proofDigest: `demo_${Math.random().toString(16).slice(2, 12)}`,
          seatUids: activeRoom.seatUids,
          settledAt: new Date().toISOString(),
        };

        onUpdateDemoRoom(slabKey, settledRoom);
        onRecordDemoDraw(demoDraw);
        setSpotlightSeat(primaryWinner ? primaryWinner.roomIdx : null);
        setIsSpinning(false);
        onClearFastForward();
        const myWinEntry = splitWinners.find((w) => w.isMe);
        if (myWinEntry) {
          persistPoolBalance(effectivePoolBalanceRef.current + myWinEntry.payoutMinor);
        }
        triggerPayoutSequence({
          name: primaryWinner
            ? splitWinners.length > 1
              ? `${splitWinners.length} Winners`
              : primaryWinner.name
            : 'No Exact Match',
          payoutMinor: primaryWinner ? primaryWinner.payoutMinor : 0,
          isMe: Boolean(myWinEntry),
          winnerUid: primaryWinner ? primaryWinner.uid : '',
          winnerRoomIdx: primaryWinner ? primaryWinner.roomIdx : -1,
          winningBallNumber,
          winners: splitWinners,
          boardFeeMinor: primaryWinner ? math.houseRakeMinor : 0,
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
    setRobotRevealBall(null);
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
          winningBallNumber: seatBalls[winnerIdx] || ((winnerIdx % 15) + 1),
          winners: [
            {
              roomIdx: winnerIdx,
              uid: roomSnapshot.winnerUid,
              name: roomSnapshot.winnerName || 'Winner',
              payoutMinor: roomSnapshot.winnerPayoutMinor,
              isMe,
            },
          ],
          boardFeeMinor: roomSnapshot.houseRakeMinor,
        });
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
    if (tutorialActive) {
      if (activeRoom?.status === 'SETTLED' && !isSpinning && busy === null && tutStep === 'draw') {
        const doneTimer = setTimeout(() => {
          setTutDrawDone(true);
        }, 8200);
        return () => clearTimeout(doneTimer);
      }
      return;
    }
    if (activeRoom?.status === 'SETTLED' && !isSpinning && busy === null) {
      if (autoNextTimerRef.current) clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = setTimeout(() => {
        void handleNextTableRef.current(true);
      }, 10500);
    }
    return () => {
      if (autoNextTimerRef.current) {
        clearTimeout(autoNextTimerRef.current);
        autoNextTimerRef.current = null;
      }
    };
  }, [activeRoom?.roomId, activeRoom?.status, isSpinning, busy, tutorialActive, tutStep]);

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
      // Show a completely empty board (0/6 seats) right after funds are added
      if (selectedSlab && (!isSeated || usingDemoTable)) {
        onUpdateDemoRoom(slabKey, makeLocalSandboxRoom(selectedSlab, 0, currentTableNumber));
      }
      onNotify(
        'ok',
        `Added ${formatMinor(minor, currency, false)} to your board fund. Pick a Slab, Table, and click PLAY!`
      );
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

  const winnerSeatTargets: WinnerSeatInfo[] = useMemo(() => {
    if (!winnerBanner || !winnerBanner.winners.length) return [];
    return winnerBanner.winners.map((w) => {
      const vIdx = ((w.roomIdx - rotationShift) % POOL_SEATS + POOL_SEATS) % POOL_SEATS;
      return {
        ...w,
        target: SEAT_SLOTS[vIdx] || SEAT_SLOTS[HERO_VISUAL_SLOT],
      };
    });
  }, [winnerBanner, rotationShift]);

  const winnerRoomIdxSet = useMemo(
    () => new Set(winnerBanner?.winners.map((w) => w.roomIdx) ?? []),
    [winnerBanner]
  );

  const userVisualSlotIdx =
    myRoomSeatIdx >= 0
      ? ((myRoomSeatIdx - rotationShift) % POOL_SEATS + POOL_SEATS) % POOL_SEATS
      : HERO_VISUAL_SLOT;
  const userRoomSlotIdx = (userVisualSlotIdx + rotationShift) % POOL_SEATS;
  const userSeatTarget = SEAT_SLOTS[userVisualSlotIdx] || SEAT_SLOTS[HERO_VISUAL_SLOT];

  const clearBallTimers = () => {
    for (const id of ballTimersRef.current) clearTimeout(id);
    ballTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearBallTimers();
    };
  }, []);

  const triggerBallDeal = (forceKey: string) => {
    clearBallTimers();
    dealtForKeyRef.current = forceKey;

    const dealSeed = new Uint32Array(POOL_SEATS + 1);
    crypto.getRandomValues(dealSeed);
    const assignedForSeats: Record<number, number> = {};
    const flights: Array<{
      id: string;
      roomIdx: number;
      ballNumber: number;
      concealed?: boolean;
      target: { xPct: number; yPct: number };
      delayMs: number;
    }> = [];

    let delay = 80;
    let firstOpp: { roomIdx: number; ballNumber: number; target: { xPct: number; yPct: number } } | null = null;
    for (let vIdx = 0; vIdx < POOL_SEATS; vIdx++) {
      const rIdx = (vIdx + rotationShift) % POOL_SEATS;
      const isOccupied = Boolean(activeRoom?.seatUids[rIdx]);
      const isUserSlot = vIdx === userVisualSlotIdx;
      if (!isOccupied && !isUserSlot) continue;
      const bNum = (dealSeed[vIdx] % 15) + 1;
      assignedForSeats[rIdx] = bNum;
      flights.push({
        id: `${forceKey}_${rIdx}`,
        roomIdx: rIdx,
        ballNumber: bNum,
        concealed: !isUserSlot,
        target: { xPct: SEAT_SLOTS[vIdx].xPct, yPct: SEAT_SLOTS[vIdx].yPct },
        delayMs: delay,
      });
      if (!isUserSlot && !firstOpp) {
        firstOpp = {
          roomIdx: rIdx,
          ballNumber: bNum,
          target: { xPct: SEAT_SLOTS[vIdx].xPct, yPct: SEAT_SLOTS[vIdx].yPct },
        };
      }
      delay += 135;
    }

    const myInitialBall = assignedForSeats[userRoomSlotIdx] ?? (dealSeed[POOL_SEATS] % 15) + 1;
    setUserBallNumber(myInitialBall);
    setHasSwipedBall(false);
    setUserBallRunning(false);
    setSeatBalls({});
    setDealingBallNumber(myInitialBall);
    setOpponentRollingBall(firstOpp);
    setDealtFlights(flights);
    setFlightsLaunched(false);
    setUserBallPhase('dealing');
    setBallLockDeadlineMs(null);

    sfxBallDeal();
    const launchId = setTimeout(() => {
      setFlightsLaunched(true);
    }, 60);
    ballTimersRef.current.push(launchId);

    // Subtle secondary deal clacks synchronized right as each staggered flight launches
    flights.slice(1, 4).forEach((f) => {
      const sfxId = setTimeout(() => sfxBallDeal(), f.delayMs + 40);
      ballTimersRef.current.push(sfxId);
    });

    const totalDealMs = Math.max(900, delay + 580);
    const doneId = setTimeout(() => {
      setDealtFlights([]);
      setFlightsLaunched(false);
      setDealingBallNumber(null);
      setSeatBalls(assignedForSeats);
      setUserBallPhase('selecting');
      if (!(tutActiveRef.current && tutStepRef.current !== 'draw')) {
        setBallLockDeadlineMs(Date.now() + BALL_LOCK_WINDOW_SEC * 1000);
      } else {
        setBallLockDeadlineMs(null);
      }
    }, totalDealMs);
    ballTimersRef.current.push(doneId);
  };

  // Automatically have the Animated Girl Host distribute authentic pool balls
  // when a round locks (all 6 seats filled) OR immediately when exploring in Demo mode.
  const shouldAutoDeal = Boolean(
    activeRoom &&
      activeRoom.status !== 'SETTLED' &&
      activeRoom.status !== 'CANCELLED_REFUND' &&
      !(tutorialActive && (tutStep === 'welcome' || tutStep === 'add_pool' || tutStep === 'slab' || tutStep === 'join')) &&
      (activeRoom.status === 'LOCKED_20S' || (!hasPlayableRealFunds && activeRoom.seatCount > 0) || isSeated || (tutorialActive && tutStep === 'spin'))
  );
  const roundDealKey = activeRoom
    ? `${activeRoom.roomId}_c${activeRoom.cycle}_${activeRoom.status === 'LOCKED_20S' ? 'L' : 'W'}_r${ballDealReplayKey}`
    : '';

  useEffect(() => {
    if (!shouldAutoDeal || !roundDealKey) return;
    if (dealtForKeyRef.current === roundDealKey) return;
    const t = setTimeout(() => {
      triggerBallDeal(roundDealKey);
    }, 280);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldAutoDeal, roundDealKey]);

  // Reset ball state cleanly when leaving/switching to a fresh idle room
  useEffect(() => {
    if (!activeRoom || activeRoom.status === 'CANCELLED_REFUND') {
      clearBallTimers();
      dealtForKeyRef.current = '';
      setUserBallPhase('idle');
      setUserBallRunning(false);
      setDealtFlights([]);
      setFlightsLaunched(false);
      setSeatBalls({});
      setBallLockDeadlineMs(null);
      setDealingBallNumber(null);
    }
  }, [activeRoom?.roomId, activeRoom?.status]);

  const handleLockUserBall = () => {
    if (userBallPhase !== 'selecting') return;
    setBallLockDeadlineMs(null);
    setUserBallPhase('returning');
    if (tutActiveRef.current) {
      setTutSpunBall(true);
      setTutLockedBall(true);
    }
    sfxBallLock();
  };

  const handleUserBallReturnComplete = () => {
    setUserBallPhase('locked');
    setUserBallRunning(false);
    setSeatBalls((prev) => ({ ...prev, [userRoomSlotIdx]: userBallNumber }));
  };

  const handleSwipeBallNumber = (nextNumber: number) => {
    if (userBallPhase !== 'selecting') return;
    if (nextNumber === userBallNumber && userBallRunning) return;
    setUserBallNumber(nextNumber);
    setHasSwipedBall(true);
    setUserBallRunning(true);
    setUserBallPopKey((k) => k + 1);
    if (tutActiveRef.current) {
      setTutSpunBall(true);
    }
    sfxBallClack(nextNumber);
  };

  const handleReplayDeal = () => {
    if (!activeRoom || activeRoom.status === 'LOCKED_20S' || isLiveWalletMode) return;
    setBallDealReplayKey((k) => k + 1);
  };

  const selectionSecLeft =
    userBallPhase === 'selecting' && ballLockDeadlineMs !== null
      ? Math.max(0, Math.ceil((ballLockDeadlineMs - nowMs) / 1000))
      : null;

  // Auto-lock the user's selected pool ball if the 15-second window expires
  useEffect(() => {
    if (tutorialActive && tutStep !== 'draw') return;
    if (userBallPhase === 'selecting' && selectionSecLeft === 0) {
      handleLockUserBall();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userBallPhase, selectionSecLeft, tutorialActive, tutStep]);

  // Play Bell tune first, then synchronized Heartbeat + Bell during the final seconds of the 15s ball-lock window
  useEffect(() => {
    if (userBallPhase !== 'selecting' || selectionSecLeft === null) {
      lastBallLockTickSecRef.current = null;
      return;
    }
    const hbThreshold = getCountdownAudioConfig().thresholdSec || 5;
    if (
      selectionSecLeft > 0 &&
      lastBallLockTickSecRef.current !== selectionSecLeft
    ) {
      lastBallLockTickSecRef.current = selectionSecLeft;
      sfxTick(selectionSecLeft <= hbThreshold, false, selectionSecLeft);
    }
  }, [userBallPhase, selectionSecLeft]);

  const seatPickSecLeft =
    playModeArmed && seatPickDeadlineMs !== null
      ? Math.max(0, Math.ceil((seatPickDeadlineMs - nowMs) / 1000))
      : null;
  const isCurrentRoomSeatExpired = Boolean(
    activeRoom && seatExpiredRoomIds.includes(activeRoom.roomId)
  );

  // Enforce 15-second seat-selection countdown: lock user out of that room & auto-fill empty seats with bots
  useEffect(() => {
    if (!playModeArmed || seatPickSecLeft !== 0) return;
    const roomSnapshot = activeRoomRef.current;
    setPlayModeArmed(false);
    setSeatPickDeadlineMs(null);
    if (!roomSnapshot || roomSnapshot.status !== 'WAITING') return;
    if (!roomSnapshot.seatUids.includes(myEffectiveUid)) {
      setSeatExpiredRoomIds((prev) =>
        prev.includes(roomSnapshot.roomId) ? prev : [...prev, roomSnapshot.roomId]
      );
      onNotifyRef.current(
        'err',
        'Seat selection expired (15s). Empty seats are being filled by bots — wait for this match to finish or click Next Room.'
      );
      const needed = POOL_SEATS - roomSnapshot.seatCount;
      if (needed > 0 && !robotBusyRef.current) {
        robotBusyRef.current = true;
        if (usingDemoTableRef.current || !uid) {
          onUpdateDemoRoomRef.current(
            slabKeyRef.current,
            appendLocalRobotSeats(roomSnapshot, needed)
          );
          robotBusyRef.current = false;
        } else {
          void addRobotSeatsToRoom({
            room: roomSnapshot,
            count: needed,
            serverTimeOffsetMs: serverTimeOffsetRef.current,
          })
            .catch(() => {})
            .finally(() => {
              robotBusyRef.current = false;
            });
        }
      }
    }
  }, [playModeArmed, seatPickSecLeft, myEffectiveUid, uid]);

  // Clear seat-lockout for rooms that finish or get cancelled
  useEffect(() => {
    if (
      activeRoom &&
      (activeRoom.status === 'SETTLED' || activeRoom.status === 'CANCELLED_REFUND') &&
      seatExpiredRoomIds.includes(activeRoom.roomId)
    ) {
      setSeatExpiredRoomIds((prev) => prev.filter((id) => id !== activeRoom.roomId));
    }
  }, [activeRoom?.roomId, activeRoom?.status, seatExpiredRoomIds]);

  // When a room transitions to LOCKED_20S, record board stake collection into System Credit Account (live mode)
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'LOCKED_20S' || usingDemoTable || !uid) return;
    const roundKey = `${activeRoom.roomId}_c${activeRoom.cycle}`;
    if (collectedStakeRoomsRef.current.has(roundKey)) return;
    collectedStakeRoomsRef.current.add(roundKey);
    const totalPotMinor = activeRoom.seatCount * activeRoom.stakeMinor;
    if (totalPotMinor > 0) {
      void recordSystemCreditEvent({
        idempotencyKey: `stake_${roundKey}`,
        type: 'STAKE_COLLECTED',
        currency: activeRoom.currency,
        amountMinor: totalPotMinor,
        roomId: activeRoom.roomId,
        cycle: activeRoom.cycle,
        note: `Collected ${activeRoom.seatCount} seats × ${activeRoom.stakeMinor} minor for room ${activeRoom.roomId}`,
      });
    }
  }, [activeRoom?.roomId, activeRoom?.cycle, activeRoom?.status, activeRoom?.seatCount, activeRoom?.stakeMinor, activeRoom?.currency, usingDemoTable, uid]);

  // Reset seat-selection arming once seated, switching tables/slabs, or when round locks/settles
  useEffect(() => {
    if (isSeated || activeRoom?.status === 'LOCKED_20S' || activeRoom?.status === 'SETTLED') {
      setPlayModeArmed(false);
      setSeatPickDeadlineMs(null);
    }
  }, [isSeated, activeRoom?.status, slabKey]);

  // Reset practical walkthrough state & prepare a fresh practice board whenever tutorial activates
  useEffect(() => {
    if (!tutorialActive) return;
    let resumeStep: string | null = null;
    try {
      resumeStep = window.sessionStorage.getItem('ep_tut_resume_step');
      if (resumeStep) {
        window.sessionStorage.removeItem('ep_tut_resume_step');
      }
    } catch {
      // ignore storage errors
    }
    if (resumeStep === 'slab') {
      setTutStep('slab');
      setTutAddPoolDone(true);
    } else {
      setTutStep('welcome');
      setTutAddPoolDone(Boolean(hasRealDeposit));
    }
    setTutSlabDone(false);
    setTutJoined(false);
    setTutSpunBall(false);
    setTutLockedBall(false);
    setTutDrawDone(false);
    setWinnerBanner(null);
    setRobotRevealBall(null);
    clearPayoutSequence();
    setSpotlightSeat(null);
    setShowTablePicker(null);
    setShowAddToPoolModal(false);
    setBallLockDeadlineMs(null);
    clearBallTimers();
    dealtForKeyRef.current = '';
    setUserBallPhase('idle');
    setUserBallRunning(false);
    setSeatBalls({});
    if (selectedSlab) {
      onUpdateDemoRoomRef.current(selectedSlab.slabId, makeLocalSandboxRoom(selectedSlab, 3, 1));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tutorialActive]);

  const handleTutorialJoin = () => {
    if (!selectedSlab) return;
    const base = activeRoomRef.current && usingDemoTableRef.current
      ? activeRoomRef.current
      : makeLocalSandboxRoom(selectedSlab, 3, 1);
    if (base.seatUids.includes(myEffectiveUid)) {
      setTutJoined(true);
      return;
    }
    if (base.seatCount >= POOL_SEATS) {
      setTutJoined(true);
      return;
    }
    const nextUids = [...base.seatUids, myEffectiveUid];
    const nextNames = [...base.seatNames, displayName || 'Player'];
    const nextBalances = [
      ...(base.seatBalancesMinor && base.seatBalancesMinor.length === base.seatUids.length
        ? base.seatBalancesMinor
        : base.seatNames.map((n, i) => getBotMainWalletMinor(n, base.currency, i))),
      effectiveBalanceMinor > 0 ? effectiveBalanceMinor : selectedSlab.stakeMinor * 10,
    ];
    const nextRoom: Room = {
      ...base,
      seatCount: nextUids.length,
      seatUids: nextUids,
      seatNames: nextNames,
      seatBalancesMinor: nextBalances,
      status: 'WAITING',
      updatedAt: new Date().toISOString(),
    };
    onUpdateDemoRoom(selectedSlab.slabId, nextRoom);
    sfxJoinSeat();
    setTutJoined(true);
  };

  const handleTutorialFinish = () => {
    try {
      window.sessionStorage.removeItem('ep_tut_resume_step');
    } catch {
      // ignore storage errors
    }
    setShowTablePicker(null);
    setShowAddToPoolModal(false);
    clearPayoutSequence();
    setWinnerBanner(null);
    setRobotRevealBall(null);
    setSpotlightSeat(null);
    if (selectedSlab) {
      onUpdateDemoRoom(selectedSlab.slabId, makeLocalSandboxRoom(selectedSlab, !hasRealDeposit ? 4 : 0, 1));
    }
    onCompleteTutorial?.();
  };

  const handleTutorialNext = () => {
    setShowTablePicker(null);
    if (tutStep === 'welcome') {
      setTutStep('add_pool');
      return;
    }
    if (tutStep === 'add_pool') {
      setTutStep('slab');
      return;
    }
    if (tutStep === 'slab') {
      setTutStep('join');
      return;
    }
    if (tutStep === 'join') {
      if (!tutJoined) handleTutorialJoin();
      setTutStep('spin');
      setBallDealReplayKey((k) => k + 1);
      return;
    }
    if (tutStep === 'spin') {
      setTutStep('lock');
      return;
    }
    if (tutStep === 'lock') {
      if (userBallPhase === 'selecting') handleLockUserBall();
      setTutStep('draw');
      // Fill remaining seats to 6/6 and kick off a crisp 3-second real random draw + payout + celebration
      if (selectedSlab) {
        const current = activeRoomRef.current && usingDemoTableRef.current
          ? activeRoomRef.current
          : makeLocalSandboxRoom(selectedSlab, 3, 1);
        const withMe: Room = current.seatUids.includes(myEffectiveUid)
          ? current
          : current.seatCount < POOL_SEATS
          ? {
              ...current,
              seatCount: current.seatUids.length + 1,
              seatUids: [...current.seatUids, myEffectiveUid],
              seatNames: [...current.seatNames, displayName || 'Player'],
              seatBalancesMinor: [
                ...(current.seatBalancesMinor && current.seatBalancesMinor.length === current.seatUids.length
                  ? current.seatBalancesMinor
                  : current.seatNames.map((n, i) => getBotMainWalletMinor(n, current.currency, i))),
                effectiveBalanceMinor > 0 ? effectiveBalanceMinor : selectedSlab.stakeMinor * 10,
              ],
            }
          : current;
        const filled = appendLocalRobotSeats(withMe, Math.max(0, POOL_SEATS - withMe.seatCount));
        const drawNow = Date.now();
        onUpdateDemoRoom(selectedSlab.slabId, {
          ...filled,
          status: 'LOCKED_20S',
          lockStartedAtMs: drawNow,
          drawAtMs: drawNow + 3000,
          updatedAt: new Date(drawNow).toISOString(),
        });
      }
      return;
    }
    handleTutorialFinish();
  };

  const hostVisualState: HostVisualState =
    payoutPhase === 'flying' && winnerSeatTargets.length > 0
      ? 'sending_money'
      : winnerBanner && payoutPhase !== 'idle'
      ? 'celebrating'
      : userBallPhase === 'dealing'
      ? 'dealing'
      : userBallPhase === 'selecting'
      ? 'waiting_lock'
      : userBallPhase === 'returning' || userBallPhase === 'locked'
      ? 'locked'
      : 'idle';

  const hostStatusText =
    hostVisualState === 'sending_money'
      ? winnerSeatTargets.length > 1
        ? `Sending to ${winnerSeatTargets.length} Winners`
        : 'Sending Prize Money'
      : hostVisualState === 'celebrating'
      ? winnerBanner && winnerBanner.winners.length === 0
        ? `Ball #${winnerBanner.winningBallNumber} · No Match`
        : winnerBanner && winnerBanner.winners.length > 1
        ? `${winnerBanner.winners.length} Winners Split!`
        : winnerBanner?.isMe
        ? 'You Won!'
        : 'Winner!'
      : hostVisualState === 'dealing'
      ? 'Dealing Balls...'
      : hostVisualState === 'waiting_lock'
      ? userBallRunning
        ? `Tap Lock · ${selectionSecLeft ?? BALL_LOCK_WINDOW_SEC}s`
        : `Swipe & Lock · ${selectionSecLeft ?? BALL_LOCK_WINDOW_SEC}s`
      : hostVisualState === 'locked'
      ? `Ball #${userBallNumber} Locked`
      : 'Ready to Deal';

  const showSwipeBar =
    userBallPhase === 'selecting' || userBallPhase === 'returning' || userBallPhase === 'locked';

  const isWinningBallRevealed = Boolean(
    winnerBanner && !isSpinning && activeRoom?.status === 'SETTLED'
  );

  // Slowly orbit the extra-large Robotic Mystery Ball around all 6 participants throughout lock-in
  const showRobotOrbit = Boolean(
    activeRoom &&
      !isSpinning &&
      !isWinningBallRevealed &&
      activeRoom.status !== 'SETTLED' &&
      activeRoom.status !== 'CANCELLED_REFUND' &&
      (activeRoom.status === 'LOCKED_20S' ||
        userBallPhase === 'dealing' ||
        userBallPhase === 'selecting' ||
        userBallPhase === 'returning' ||
        userBallPhase === 'locked')
  );

  return (
    <div
      className="ep-board-root relative w-full h-full min-h-0 flex flex-col items-center justify-between gap-2 sm:gap-3 pt-1.5 sm:pt-2.5 pb-1.5 sm:pb-2.5 overflow-hidden select-none"
      style={{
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

      {/* PROPORTIONAL LUXURY OVAL TABLE STAGE — DOMINATES VIEWPORT ABOVE COMPACT DOCK */}
      <div
        data-tutorial="table"
        className={`ep-board-stage relative z-10 min-h-0 w-full max-w-[1440px] mx-auto my-auto ${
          boardShakeActive ? 'ep-board-shake' : ''
        }`}
      >
        {/* Custom Admin Board Animations Layer */}
        <BoardCustomAnimationsLayer />

        {/* Soft Under-Table Ambient Shadow & Ground Glow */}
        <div
          className="absolute inset-x-[8%] top-[21.5%] bottom-[4.5%] rounded-[999px] blur-3xl opacity-65 pointer-events-none"
          style={{
            background: `radial-gradient(ellipse at 50% 58%, ${feltStyle.outerGlow}, rgba(0,0,0,0.98) 76%)`,
          }}
        />

        {/* Animated Girl Host / Admin-Configured Character standing gracefully behind top center */}
        <AnimatedGirlHost
          hostState={hostVisualState}
          statusText={hostStatusText}
          selectionSecLeft={selectionSecLeft}
          dealingBallNumber={dealingBallNumber}
          boardCharacter={appearance.boardCharacter}
        />

        {/* Thick Lacquered Walnut / Obsidian / Platinum Rail with Inlaid Brass Studs & clean host/seat clearance */}
        <div
          className="ep-rail-outer ep-rail-sheen absolute inset-x-[8.5%] sm:inset-x-[10%] top-[22.5%] sm:top-[22%] bottom-[5%] sm:bottom-[6%] rounded-[999px]"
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
              <div className="absolute inset-[12px] sm:inset-[22px] rounded-[999px] border border-[#F5D377]/40 pointer-events-none" />
              <div className="absolute inset-[18px] sm:inset-[30px] rounded-[999px] border border-dashed border-[#E8C66B]/30 pointer-events-none" />
              <div className="absolute inset-[24px] sm:inset-[40px] rounded-[999px] border border-[#E8C66B]/12 pointer-events-none" />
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

                if (isSpinning || (winnerBanner && (payoutPhase === 'announce' || payoutPhase === 'flying'))) {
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
        <div
          data-tutorial="pot"
          className="ep-pot-anchor absolute top-[30.5%] sm:top-[30%] left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none"
        >
          <div className="ep-plaque-gold ep-pot-badge px-3 sm:px-4.5 py-0.5 sm:py-1 rounded-full flex items-center gap-1.5 sm:gap-2">
            <PotCoinStackIcon />
            <span className="ep-pot-text text-[11px] sm:text-base font-mono font-extrabold tabular-nums text-[#FFF7DC] whitespace-nowrap drop-shadow-sm">
              {formatMinor(livePotMinor, currency, false)}
            </span>
          </div>
        </div>

        {/* REAL-TIME POOL BALL DEAL, SLOW ROBOTIC ORBIT, SWIPE-TO-ROLL TRACK & LOCK-RETURN ANIMATIONS */}
        <PoolBallMotionOverlay
          dealtFlights={dealtFlights}
          flightsLaunched={flightsLaunched}
          userBallPhase={userBallPhase}
          userBallNumber={userBallNumber}
          userBallPopKey={userBallPopKey}
          userBallRunning={userBallRunning}
          userSeatTarget={userSeatTarget}
          opponentRollingBall={opponentRollingBall}
          showRobotOrbit={showRobotOrbit}
          onUserBallReturnComplete={handleUserBallReturnComplete}
        />

        {/* EXTRA-LARGE CENTER ROBOTIC WINNING POOL BALL (CONCEALED ? UNTIL REVEAL) */}
        {(isSpinning || (winnerBanner && payoutPhase !== 'idle')) && robotRevealBall !== null && (
          <RobotWinningBallOverlay
            winningBallNumber={isSpinning ? 1 : (winnerBanner?.winningBallNumber ?? robotRevealBall)}
            isSpinning={isSpinning}
            concealed={isSpinning || !isWinningBallRevealed}
            matchedCount={winnerBanner?.winners.length ?? 0}
            headline={
              isSpinning || !winnerBanner
                ? 'Choosing Winning Ball...'
                : winnerBanner.winners.length === 0
                ? `Ball #${winnerBanner.winningBallNumber} · No Match`
                : winnerBanner.winners.length > 1
                ? `Ball #${winnerBanner.winningBallNumber} · ${winnerBanner.winners.length} Winners Split`
                : winnerBanner.isMe
                ? `Ball #${winnerBanner.winningBallNumber} · You Won!`
                : `Ball #${winnerBanner.winningBallNumber} · ${winnerBanner.name}`
            }
            subline={
              isSpinning || !winnerBanner
                ? 'Hidden until reveal'
                : winnerBanner.winners.length === 0
                ? 'Next round starting shortly'
                : winnerBanner.winners.length > 1
                ? `${formatMinor(winnerBanner.payoutMinor, currency)} each after fee`
                : `+${formatMinor(winnerBanner.payoutMinor, currency)} after fee`
            }
          />
        )}

        {/* HOST SENDING AUTHENTIC DOLLAR BILL PICTURE CHAIN DIRECTLY TO EVERY MATCHING WINNER */}
        {winnerBanner && winnerSeatTargets.length > 0 && payoutPhase === 'flying' && (
          <HostDollarChainOverlay
            winners={winnerSeatTargets}
            launched={coinsLaunched}
            formatAmount={(minor) => formatMinor(minor, currency, false)}
          />
        )}

        {/* 6 SYMMETRICAL PLAYER SEATS — LOCAL HERO SEAT ALWAYS AT BOTTOM-RIGHT (SLOT 5) */}
        {(() => {
          return SEAT_SLOTS.map((slot, visualIdx) => {
            const roomIdx = (visualIdx + rotationShift) % POOL_SEATS;
            const seatUid = activeRoom?.seatUids[roomIdx];
            const seatName = activeRoom?.seatNames[roomIdx];
            const isMe = Boolean(seatUid === myEffectiveUid);
            const isWinner =
              activeRoom?.status === 'SETTLED' &&
              (winnerRoomIdxSet.size > 0
                ? winnerRoomIdxSet.has(roomIdx)
                : Boolean(seatUid && activeRoom.winnerUid === seatUid));
            const isLit = spotlightSeat === roomIdx;
            const isOpen = !seatUid;

            const seatWalletMinor = isMe
              ? effectiveBalanceMinor
              : activeRoom?.seatBalancesMinor && activeRoom.seatBalancesMinor[roomIdx] !== undefined
              ? activeRoom.seatBalancesMinor[roomIdx]
              : seatName
              ? getBotMainWalletMinor(seatName, currency, roomIdx)
              : 0;

              const isSeatOffline = Boolean(
                seatUid && presenceMap[seatUid]?.status === 'offline'
              );
              const isSeatAvailable = isOpen && (!activeRoom || activeRoom.status === 'WAITING') && !isSeated;
              const isTutOpenSeat = Boolean(tutorialActive && tutStep === 'join' && !tutJoined && isSeatAvailable);
              const canClickOpenSeat = isSeatAvailable && (playModeArmed || isTutOpenSeat);
              const highlightOpenSeat = Boolean(isTutOpenSeat || (playModeArmed && isSeatAvailable));
              return (
              <button
                key={slot.label}
                type="button"
                onClick={() => {
                  if (!isSeatAvailable) return;
                  if (isCurrentRoomSeatExpired && !isTutOpenSeat) {
                    onNotify(
                      'err',
                      'Seat selection expired (15s) for this room. Wait for this match to finish or click Next Room.'
                    );
                    return;
                  }
                  if (!playModeArmed && !isTutOpenSeat) {
                    onNotify('ok', 'Observer mode: Click the PLAY button below first to choose a seat.');
                    return;
                  }
                  if (tutorialActive) {
                    handleTutorialJoin();
                  } else {
                    void handleJoin();
                  }
                }}
                disabled={busy !== null || !isSeatAvailable}
                className={`ep-seat-btn absolute ${slot.posClass} z-20 w-[72px] sm:w-[106px] md:w-[120px] flex flex-col items-center transition-transform active:scale-95 ${
                  canClickOpenSeat
                    ? 'cursor-pointer'
                    : isSeatAvailable
                    ? 'cursor-not-allowed opacity-90'
                    : 'cursor-default'
                } ${highlightOpenSeat ? 'rounded-2xl ep-tut-pulse' : ''} ${
                  isSeatOffline ? 'opacity-75 grayscale-[35%]' : ''
                }`}
              >
                {(isWinner || isMe || isSeatOffline || (playModeArmed && isSeatAvailable)) && (
                  <div className="relative z-20 -mb-1.5 flex items-center gap-0.5">
                    {isSeatOffline && seatUid ? (
                      <span className="inline-block px-1.5 py-[1px] sm:py-0.5 rounded-full text-[6.5px] sm:text-[8.5px] font-black tracking-wider uppercase shadow-md border bg-gradient-to-b from-rose-500 to-red-700 text-white border-rose-200">
                        OFFLINE
                      </span>
                    ) : seatUid && (isWinner || isMe) ? (
                      <span
                        className={`inline-block px-1.5 py-[1px] sm:py-0.5 rounded-full text-[6.5px] sm:text-[8.5px] font-black tracking-wider uppercase shadow-md border ${
                          isWinner
                            ? 'bg-gradient-to-b from-[#FDE047] to-[#EAB308] text-slate-950 border-[#FEF9C3]'
                            : 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 border-emerald-200'
                        }`}
                      >
                        {isWinner ? 'WINNER' : 'YOU'}
                      </span>
                    ) : playModeArmed && isSeatAvailable ? (
                      <span className="inline-block px-1.5 py-[1px] sm:py-0.5 rounded-full text-[6.5px] sm:text-[8px] font-black tracking-wider uppercase shadow-md border bg-gradient-to-b from-emerald-300 to-emerald-500 text-slate-950 border-emerald-100">
                        SIT HERE
                      </span>
                    ) : null}
                  </div>
                )}

                <div
                  className={`ep-seat-avatar relative z-10 w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-full p-[2px] sm:p-[2.5px] transition-all ${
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
                          +
                          {formatMinor(
                            winnerBanner.winners.find((w) => w.roomIdx === roomIdx)?.payoutMinor ??
                              winnerBanner.payoutMinor,
                            currency,
                            false
                          )}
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

                  {/* Proportionally sized glossy pool ball tucked inward beside each avatar (never clips off-screen) */}
                  {(() => {
                    const isUserVisual = visualIdx === userVisualSlotIdx;
                    const isRightSideSeat = visualIdx === 1 || visualIdx === 3 || visualIdx === 5;
                    const hideForRunning =
                      isUserVisual &&
                      ((userBallPhase === 'selecting' && userBallRunning) ||
                        userBallPhase === 'returning');
                    const ballNum = isUserVisual
                      ? userBallPhase === 'locked' ||
                        (userBallPhase === 'selecting' && !userBallRunning)
                        ? userBallNumber
                        : undefined
                      : seatBalls[roomIdx];
                    if (
                      hideForRunning ||
                      !ballNum ||
                      userBallPhase === 'dealing' ||
                      userBallPhase === 'idle'
                    ) {
                      return null;
                    }
                    const concealOpponentBall = !isUserVisual && !isWinningBallRevealed;
                    const animClass =
                      !isUserVisual && isWinningBallRevealed
                        ? 'ep-ball-flip-reveal'
                        : isUserVisual && userBallPhase === 'locked'
                        ? 'ep-ball-settle'
                        : '';
                    return (
                      <div
                        className={`ep-seat-ball absolute -bottom-1 z-30 ${
                          isRightSideSeat
                            ? '-left-5 sm:-left-7'
                            : '-right-5 sm:-right-7'
                        } ${animClass}`}
                        title={
                          concealOpponentBall
                            ? 'Locked — hidden until winning number is revealed'
                            : `Pool Ball #${ballNum}`
                        }
                      >
                        <div className="hidden sm:block">
                          <PoolBall
                            number={concealOpponentBall ? 1 : ballNum}
                            size={isUserVisual ? 42 : 34}
                            concealed={concealOpponentBall}
                            feltShadow
                          />
                        </div>
                        <div className="sm:hidden">
                          <PoolBall
                            number={concealOpponentBall ? 1 : ballNum}
                            size={isUserVisual ? 32 : 26}
                            concealed={concealOpponentBall}
                            feltShadow
                          />
                        </div>
                      </div>
                    );
                  })()}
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
                <div className="text-[8.5px] sm:text-[10.5px] font-bold text-white leading-tight truncate">
                  {isMe ? 'YOU' : seatName ? seatName.split(' ')[0] : playModeArmed ? 'Sit Here' : 'Open'}
                </div>
                <div
                  className={`text-[7.5px] sm:text-[9.5px] font-mono tabular-nums font-bold leading-tight truncate ${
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

      {/* Board-scoped Advertisement / Announcement Pop-ups (dismissible with X) */}
      <PlatformPopupOverlay surface="board" isFreeMode={!hasPlayableRealFunds} currentUid={uid} />

      {/* SLEEK RESPONSIVE CONTROL DOCK — SINGLE ROW IN LANDSCAPE, COMPACT 2 ROWS IN PORTRAIT */}
      <div className="ep-dock-wrap relative shrink-0 z-40 flex flex-col items-center w-full max-w-full px-2 pt-1 pb-1">
        {playModeArmed && !isSeated && !isLockedOrSpinning && (
          <div className="mb-1.5 px-3 py-1 rounded-full bg-emerald-950/95 border border-emerald-400/80 text-emerald-200 text-[10px] sm:text-xs font-bold shadow-lg flex items-center gap-2">
            <span>Tap any highlighted open seat to join the game</span>
            <button
              type="button"
              onClick={() => setPlayModeArmed(false)}
              className="text-rose-300 hover:text-rose-200 font-extrabold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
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
                          setRobotRevealBall(null);
                          clearPayoutSequence();
                          setSpotlightSeat(null);
                          setShowTablePicker(null);
                          if (tutorialActive) {
                            setTutSlabDone(true);
                          }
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

        {/* Live 15s Seat-Selection Countdown / Lockout Status Pill */}
        {(playModeArmed && seatPickSecLeft !== null) ? (
          <div className="mb-1.5 flex justify-center pointer-events-none">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-950/95 border border-amber-400/80 text-amber-200 text-[10px] sm:text-xs font-extrabold shadow-lg tabular-nums">
              Select an open seat · {seatPickSecLeft}s left
            </span>
          </div>
        ) : isCurrentRoomSeatExpired ? (
          <div className="mb-1.5 flex justify-center pointer-events-none">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/95 border border-rose-400/80 text-rose-200 text-[10px] sm:text-xs font-extrabold shadow-lg">
              15s seat timer expired — wait for round end or click Next Room
            </span>
          </div>
        ) : null}

        <div className="ep-dock-rows max-w-full overflow-x-auto no-scrollbar py-0.5">
          {/* Group 1: Add Fund / Pool Balance + Slab */}
          <div data-tutorial="dock-pool" className="ep-dock-group flex flex-nowrap items-center justify-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setShowTablePicker(null);
                if (tutorialActive && tutStep === 'add_pool') {
                  setTutAddPoolDone(true);
                  try {
                    window.sessionStorage.setItem('ep_tut_resume_step', 'slab');
                  } catch {
                    // ignore storage errors
                  }
                  if (onGoToDeposit) {
                    onGoToDeposit();
                    return;
                  }
                }
                setTransferDir('toPool');
                setTransferAmountInput(String(minPoolTransferMajor));
                setShowAddToPoolModal(true);
              }}
              aria-label={effectivePoolBalanceMinor > 0 ? 'Board Fund Balance' : 'Add Fund'}
              className={`ep-dock-btn ep-dock-gloss shrink-0 rounded-full border-0 outline-none font-extrabold tracking-wide flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-all active:scale-95 hover:brightness-110 ${
                effectivePoolBalanceMinor > 0
                  ? 'bg-gradient-to-b from-emerald-500 to-teal-700 text-white font-mono tabular-nums'
                  : 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950'
              } ${tutorialActive && tutStep === 'add_pool' && !tutAddPoolDone ? 'ep-tut-pulse' : ''}`}
            >
              {effectivePoolBalanceMinor > 0 ? (
                <span className="notranslate" translate="no">
                  {formatMinor(effectivePoolBalanceMinor, currency, false)}
                </span>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5 shrink-0 stroke-[3]" />
                  <span>Add Fund</span>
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
              className={`ep-dock-btn ep-dock-gloss shrink-0 rounded-full border-0 outline-none bg-gradient-to-b from-violet-500 to-indigo-700 hover:brightness-110 font-extrabold text-white flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-all active:scale-95 ${
                tutorialActive && tutStep === 'slab' && !tutSlabDone ? 'ep-tut-pulse' : ''
              }`}
            >
              <Layers className="w-3 h-3 text-violet-100 shrink-0 stroke-[2.5]" />
              <span>Slab {selectedSlab?.slabNumber ?? selectedSlabNum}</span>
            </button>
          </div>

          {/* Group 2: Table # + Next + PLAY */}
          <div className="ep-dock-group flex flex-nowrap items-center justify-center gap-1.5 sm:gap-2">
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

            {(() => {
              const isBallLocked = userBallPhase === 'returning' || userBallPhase === 'locked';
              const isSelectingBall = userBallPhase === 'selecting';
              const isUrgentLock = isSelectingBall && selectionSecLeft !== null && selectionSecLeft <= 4;
              const isTutJoinTarget = Boolean(tutorialActive && tutStep === 'join' && !tutJoined);
              const isTutLockTarget = Boolean(tutorialActive && tutStep === 'lock' && !tutLockedBall);
              const showPlayButton =
                !isSeated && !isSelectingBall && !isBallLocked && !isLockedOrSpinning && !isTutJoinTarget;
              const isDisabledLock =
                !isTutJoinTarget &&
                !showPlayButton &&
                (busy === 'join' ||
                  isBallLocked ||
                  (!isSelectingBall && isSeated && isLockedOrSpinning));

              return (
                <button
                  type="button"
                  data-tutorial="dock-lock"
                  onClick={() => {
                    if (isTutJoinTarget) {
                      handleTutorialJoin();
                      return;
                    }
                    if (isSelectingBall) {
                      handleLockUserBall();
                      return;
                    }
                    if (showPlayButton) {
                      if (isCurrentRoomSeatExpired) {
                        onNotify(
                          'err',
                          'Seat selection expired (15s) for this room. Wait for this match to finish or click Next Room.'
                        );
                        return;
                      }
                      if (isLockedOutForCurrentRound) {
                        onNotify(
                          'err',
                          'You exited this round unexpectedly and cannot rejoin until the current round concludes.'
                        );
                        return;
                      }
                      if (!hasPlayableRealFunds) {
                        onNotify(
                          'err',
                          gameModes.freeModeEnabled
                            ? 'Deposit real funds for Premium play — watching Free Mode.'
                            : 'Free Mode is currently disabled by Admin. Deposit real funds to play.'
                        );
                        return;
                      }
                      onRequestLandscape?.();
                      setPlayModeArmed((prev) => {
                        const next = !prev;
                        if (next) {
                          setSeatPickDeadlineMs(Date.now() + SEAT_PICK_WINDOW_SEC * 1000);
                          onNotify(
                            'ok',
                            `Select any open seat within ${SEAT_PICK_WINDOW_SEC}s! Empty seats will auto-fill with bots.`
                          );
                        } else {
                          setSeatPickDeadlineMs(null);
                        }
                        return next;
                      });
                      return;
                    }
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
                  disabled={isDisabledLock}
                  aria-label={
                    isBallLocked
                      ? `Ball ${userBallNumber} locked`
                      : showPlayButton
                      ? playModeArmed
                        ? 'Cancel seat selection'
                        : 'Play and select a seat'
                      : 'Lock selected ball number'
                  }
                  className={`ep-dock-btn ep-dock-gloss shrink-0 rounded-full border-0 outline-none font-black tracking-wide uppercase active:scale-95 transition-all cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed flex items-center justify-center gap-1 whitespace-nowrap ${
                    isBallLocked
                      ? 'bg-emerald-950/90 border border-emerald-400/70 text-emerald-300'
                      : showPlayButton && playModeArmed
                      ? 'bg-gradient-to-b from-amber-400 via-amber-500 to-orange-600 text-slate-950 shadow-[0_0_18px_rgba(251,191,36,0.55)] hover:brightness-110'
                      : showPlayButton
                      ? 'bg-gradient-to-b from-emerald-300 via-emerald-500 to-teal-700 text-slate-950 shadow-[0_0_20px_rgba(52,211,153,0.55)] hover:brightness-110'
                      : isUrgentLock
                      ? 'bg-gradient-to-b from-rose-500 to-red-700 text-white shadow-[0_0_16px_rgba(251,113,133,0.5)] hover:brightness-110'
                      : 'bg-gradient-to-b from-emerald-400 via-emerald-500 to-emerald-700 text-slate-950 shadow-[0_0_14px_rgba(52,211,153,0.35)] hover:brightness-105'
                  } ${isTutJoinTarget || isTutLockTarget ? 'ep-tut-pulse' : ''}`}
                >
                  {isBallLocked ? (
                    <>
                      <Check className="w-3.5 h-3.5 shrink-0 stroke-[3]" />
                      <span>Locked #{userBallNumber}</span>
                    </>
                  ) : showPlayButton ? (
                    playModeArmed ? (
                      <>
                        <X className="w-3.5 h-3.5 shrink-0 stroke-[3]" />
                        <span className="tabular-nums">
                          Pick Seat{seatPickSecLeft !== null ? ` (${seatPickSecLeft}s)` : ''}
                        </span>
                      </>
                    ) : isCurrentRoomSeatExpired ? (
                      <>
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>Expired</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 shrink-0 fill-current" />
                        <span>Play</span>
                      </>
                    )
                  ) : (
                    <>
                      <Lock className="w-3 h-3 shrink-0 stroke-[2.6]" />
                      <span>Lock</span>
                    </>
                  )}
                </button>
              );
            })()}
          </div>
        </div>
      </div>

      {/* NON-BLOCKING LIVE-PLAY FIRST-TIME USER WALKTHROUGH STRIP */}
      {tutorialActive && (() => {
        const meta: Record<
          TutorialStepId,
          { n: number; done: boolean; title: string; instruction: string; nextLabel?: string }
        > = {
          welcome: {
            n: 1,
            done: true,
            title: 'Welcome to Earning Pool',
            instruction: 'Let’s play one real round together from start to winning.',
            nextLabel: 'Next',
          },
          add_pool: {
            n: 2,
            done: tutAddPoolDone,
            title: tutAddPoolDone ? 'Wallet Ready!' : 'Add Money First',
            instruction: tutAddPoolDone
              ? 'Great! Tap Next to choose your stake slab.'
              : 'Tap the glowing Add Fund button to deposit funds in your wallet first.',
          },
          slab: {
            n: 3,
            done: tutSlabDone,
            title: tutSlabDone ? 'Stake Slab Selected!' : 'Choose Your Stake Slab',
            instruction: tutSlabDone
              ? 'Great! Tap Next to take your seat at the table.'
              : 'Tap the glowing Slab button below and pick any stake.',
          },
          join: {
            n: 4,
            done: tutJoined,
            title: tutJoined ? 'You Are Seated!' : 'Take an Open Seat',
            instruction: tutJoined
              ? 'Awesome! Tap Next to receive your pool ball.'
              : 'Tap any glowing + seat or the green Lock button.',
          },
          spin: {
            n: 5,
            done: tutSpunBall,
            title: tutSpunBall ? `Ball #${userBallNumber} Selected!` : 'Spin Your Pool Ball',
            instruction: tutSpunBall
              ? 'Nice pick! Tap Next to lock in your number.'
              : userBallPhase === 'dealing'
              ? 'Host is dealing your pool ball...'
              : 'Spin the pool ball in the right corner (1–15) or drag it anywhere.',
          },
          lock: {
            n: 6,
            done: tutLockedBall,
            title: tutLockedBall ? `Ball #${userBallNumber} Locked!` : 'Lock Your Number',
            instruction: tutLockedBall
              ? 'Ready! Tap Next to start the live draw & winning reveal.'
              : `Double-click the ball or tap the glowing Lock button.`,
          },
          draw: {
            n: 7,
            done: tutDrawDone,
            title: tutDrawDone ? 'Round Complete!' : 'Live Draw & Celebration',
            instruction: tutDrawDone
              ? 'You finished your first round! Tap Finish to play anytime.'
              : 'Watch the random winning draw, $1 payout & celebration!',
            nextLabel: 'Finish',
          },
        };
        const cur = meta[tutStep];
        return (
          <GameplayCoachStrip
            step={tutStep}
            stepNumber={cur.n}
            totalSteps={7}
            completed={cur.done}
            title={cur.title}
            instruction={cur.instruction}
            nextLabel={cur.nextLabel}
            onNext={handleTutorialNext}
            onSkip={handleTutorialFinish}
            hiddenTemporarily={tutStep === 'draw' && showWinnerPopup}
          />
        );
      })()}

      {/* STANDALONE FREELY MOVABLE SPINNABLE POOL BALL (REPLACES OLD SWIPE BAR) */}
      <SpinnableLockBall
        visible={showSwipeBar && !isWinningBallRevealed && !isSpinning}
        selectedNumber={userBallNumber}
        isLocked={userBallPhase === 'returning' || userBallPhase === 'locked'}
        secLeft={selectionSecLeft}
        totalLockSec={BALL_LOCK_WINDOW_SEC}
        onSwipeNumber={handleSwipeBallNumber}
        onLockNumber={handleLockUserBall}
      />

      {/* FULL-SCREEN VFX EXPLOSION, FRAGMENTS & EDGE-ENTERING CELEBRATION GIRLS WITH CONFETTI */}
      {shatterActive && (
        <WinnerVfxExplosionOverlay
          burstKey={shatterKey}
          ballNumber={winnerBanner?.winningBallNumber ?? robotRevealBall ?? 1}
          showCelebrationGirls={Boolean(winnerBanner && winnerBanner.winners.length > 0)}
        />
      )}

      {/* COMPACT FLOATING WINNER POPUP — KEEPS FULL CELEBRATION PAGE & BOARD VISIBLE */}
      {showWinnerPopup && winnerBanner && (() => {
        const myWin = winnerBanner.winners.find((w) => w.isMe);
        const hasWinners = winnerBanner.winners.length > 0;
        const primaryAmountMinor = myWin ? myWin.payoutMinor : winnerBanner.payoutMinor;
        const isSplit = winnerBanner.winners.length > 1;
        const winnerLabel = myWin
          ? displayName || myWin.name || 'You'
          : isSplit
          ? `${winnerBanner.winners.length} Winners`
          : winnerBanner.name;
        return (
          <div
            className="absolute top-2.5 sm:top-4 left-1/2 -translate-x-1/2 z-[60] w-[min(86%,280px)] sm:w-[292px] pointer-events-auto"
            role="dialog"
            aria-modal="false"
            aria-label="Match Winning Result"
          >
            <div className="relative rounded-2xl border border-[#EAB308]/90 bg-[#11100A]/94 backdrop-blur-md shadow-[0_14px_40px_rgba(0,0,0,0.88),0_0_24px_rgba(234,179,8,0.28)] overflow-hidden">
              {/* Thin golden shimmer bar */}
              <div
                className="h-1 w-full"
                style={{
                  background: hasWinners
                    ? 'linear-gradient(90deg, #92400E 0%, #FDE047 50%, #92400E 100%)'
                    : 'linear-gradient(90deg, #4C0519 0%, #FB7185 50%, #4C0519 100%)',
                }}
              />

              <button
                type="button"
                onClick={() => setShowWinnerPopup(false)}
                aria-label="Close winner popup"
                className="absolute top-2 right-2 w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 flex flex-col gap-2">
                {/* Compact Header: Winning Ball + Win Amount & User Name */}
                <div className="flex items-center gap-2.5 pr-6">
                  <div className="relative shrink-0">
                    {hasWinners && (
                      <Crown className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-3.5 h-3.5 text-[#FDE047] fill-[#FDE047] drop-shadow" />
                    )}
                    <PoolBall number={winnerBanner.winningBallNumber} size={40} feltShadow={false} />
                  </div>
                  <div className="min-w-0 flex-1">
                    {hasWinners ? (
                      <>
                        <div className="font-mono font-black tabular-nums text-xl sm:text-2xl text-[#FEF08A] leading-none drop-shadow-[0_1px_6px_rgba(250,204,21,0.4)] truncate">
                          +{formatMinor(primaryAmountMinor, currency, false)}
                        </div>
                        <div className="mt-1 text-[11px] sm:text-xs font-bold text-emerald-300 leading-tight truncate">
                          {myWin ? `Won by ${winnerLabel} (YOU)` : `Won by ${winnerLabel}`}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-xs font-extrabold text-rose-200 leading-tight">
                          Ball #{winnerBanner.winningBallNumber} · No Match
                        </div>
                        <div className="text-[10px] text-slate-300 mt-0.5">
                          Next round starting soon
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Compact split list only when multiple winners share the pot */}
                {isSplit && (
                  <div className="max-h-20 overflow-y-auto rounded-lg border border-white/10 bg-black/40 divide-y divide-white/8">
                    {winnerBanner.winners.map((w) => (
                      <div
                        key={`popup_w_${w.roomIdx}`}
                        className="flex items-center justify-between px-2.5 py-1 text-[10.5px]"
                      >
                        <span className="font-semibold text-white truncate">
                          {w.isMe ? `${displayName || 'You'} (YOU)` : w.name}
                        </span>
                        <span className="font-mono font-black tabular-nums text-emerald-300 shrink-0 ml-2">
                          +{formatMinor(w.payoutMinor, currency, false)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Slim Action Buttons */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowWinnerPopup(false)}
                    className="flex-1 min-h-[28px] rounded-lg bg-white/10 hover:bg-white/18 border border-white/15 text-white text-[10.5px] font-bold cursor-pointer transition-colors"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowWinnerPopup(false);
                      void handleNextTable(false);
                    }}
                    className="flex-1 min-h-[28px] rounded-lg bg-gradient-to-b from-[#FDE047] to-[#CA8A04] hover:brightness-105 text-slate-950 text-[10.5px] font-black cursor-pointer transition-all flex items-center justify-center gap-0.5"
                  >
                    <span>Next Table</span>
                    <ChevronRight className="w-3 h-3 stroke-[3]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ADD FUND TRANSFER POPUP MODAL — VIEWPORT-SAFE FOR PORTRAIT, LANDSCAPE & APK */}
      {showAddToPoolModal && (
        <div
          className="ep-modal-backdrop absolute inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Add Fund Transfer"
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
                  <h2 className="text-sm font-extrabold text-white leading-tight truncate">Add Fund</h2>
                  <p className="text-[10px] sm:text-[11px] text-slate-400 truncate">Transfer Main balance to board or deposit new funds</p>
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
