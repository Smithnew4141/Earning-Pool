import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Crown, Play, Plus, Wallet as WalletIcon, X } from 'lucide-react';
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
  FAKE_TEST_PLAYER_NAMES,
  generateRobotSeat,
  getBotMainWalletMinor,
  joinSlabPool,
  settleLockedRoom,
} from '../lib/ledgerEngine';
import type { CurrencyCode, DrawRecord, Room, SlabConfig, SystemFlags, Wallet } from '../types/platform';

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
  onAddCustomBalance: (amountMinor: number) => Promise<void> | void;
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
const AVATAR_HAIR_COLORS = ['#231F20', '#3B2820', '#1C1C28', '#4A2C2A', '#2B1D0E', '#1F2937'];
const AVATAR_SHIRT_COLORS = ['#4B5563', '#5B21B6', '#1D4ED8', '#0F766E', '#991B1B', '#374151'];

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

function PlayerAvatarSvg({ seed }: { seed: number }) {
  const skin = AVATAR_SKIN_TONES[seed % AVATAR_SKIN_TONES.length];
  const hair = AVATAR_HAIR_COLORS[seed % AVATAR_HAIR_COLORS.length];
  const shirt = AVATAR_SHIRT_COLORS[seed % AVATAR_SHIRT_COLORS.length];
  return (
    <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
      <rect width="64" height="64" fill="#231D34" />
      <path d="M13 64 C13 46 22 41 32 41 C42 41 51 46 51 64 Z" fill={shirt} />
      <polygon points="32,42 26,47 32,57 38,47" fill="#E2E8F0" />
      <rect x="27" y="34" width="10" height="9" rx="3" fill={skin} />
      <circle cx="32" cy="26" r="11.5" fill={skin} />
      <path d="M20 26 C20 14 25 11 32 11 C39 11 44 14 44 26 C42 19 38 17 32 17 C26 17 22 19 20 26 Z" fill={hair} />
      <circle cx="27.5" cy="26" r="1.5" fill="#111827" />
      <circle cx="36.5" cy="26" r="1.5" fill="#111827" />
      <path d="M28 31.5 Q32 34 36 31.5" stroke="#5C2B29" strokeWidth="1.5" fill="none" strokeLinecap="round" />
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
  onAddCustomBalance,
  onSelectSlab,
  onClearFastForward,
  onNotify,
  hasRealDeposit = false,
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
  const [showBalancePicker, setShowBalancePicker] = useState<boolean>(false);
  const [showTablePicker, setShowTablePicker] = useState<boolean>(false);
  const [customAmountInput, setCustomAmountInput] = useState<string>(() =>
    currency === 'BDT' || currency === 'INR' || currency === 'RUB' ? '500' : '50'
  );

  const lastTickSecRef = useRef<number | null>(null);
  const lastFillTickSecRef = useRef<number | null>(null);
  const prevStatusRef = useRef<string | null>(null);
  const spinTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const payoutTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const autoSettledRoomRef = useRef<string | null>(null);
  const autoNextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const robotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const robotBusyRef = useRef<boolean>(false);
  const userJoinedAtByRoomRef = useRef<Record<string, number>>({});
  const fillDeadlineByRoomRef = useRef<Record<string, number>>({});
  const randomNextJoinRef = useRef<Record<string, number>>({});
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
    const id = setInterval(() => setNowMs(Date.now()), 120);
    return () => clearInterval(id);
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

  const usingDemoTable =
    !uid || !hasRealDeposit || !liveActiveRoom || (liveActiveRoom.status === 'SETTLED' && Boolean(demoRoom));

  // Ensure demo playground immediately looks alive with simulated players when user hasn't deposited yet
  useEffect(() => {
    if (!selectedSlab || demoRoom) return;
    if (!uid || !hasRealDeposit || !liveActiveRoom || liveActiveRoom.status === 'SETTLED') {
      const initialSeats = !hasRealDeposit ? 4 : 0;
      onUpdateDemoRoomRef.current(selectedSlab.slabId, makeLocalSandboxRoom(selectedSlab, initialSeats));
    }
  }, [selectedSlab?.slabId, demoRoom, uid, hasRealDeposit, liveActiveRoom?.status, liveActiveRoom?.roomId]);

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

  const effectiveBalanceMinor = hasRealDeposit && uid ? (wallet?.availableCashMinor ?? 0) : demoCreditsMinor;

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
        userJoinedAtByRoomRef.current[room.roomId] = Date.now();
        delete fillDeadlineByRoomRef.current[room.roomId];
        sfxJoinSeat();
        onNotify(
          'ok',
          autoSpawned
            ? `New ${currency} Slab ${selectedSlab.slabNumber} table spawned (${room.seatCount}/${POOL_SEATS}).`
            : `Joined table (${room.seatCount}/${POOL_SEATS}). ${room.status === 'LOCKED_20S' ? 'Draw timer locked!' : 'Stake locked 1:1.'}`
        );
      } else if (uid && (!liveActiveRoom || liveActiveRoom.status === 'SETTLED')) {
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
        userJoinedAtByRoomRef.current[room.roomId] = Date.now();
        delete fillDeadlineByRoomRef.current[room.roomId];
        onUpdateDemoRoom(slabKey, null);
        sfxJoinSeat();
        onNotify('ok', `Joined live table (${room.seatCount}/${POOL_SEATS}).`);
      } else {
        if (demoCreditsMinor < selectedSlab.stakeMinor) {
          throw new Error('Low demo credit — add credit from Profile menu.');
        }
        const current =
          activeRoom && activeRoom.status === 'WAITING' ? activeRoom : makeLocalSandboxRoom(selectedSlab, 0);
        if (current.seatUids.includes('demo_you')) {
          throw new Error('You already hold a seat in this table.');
        }
        const nextUids = [...current.seatUids, 'demo_you'];
        const nextNames = [...current.seatNames, displayName !== 'Player' ? displayName : 'YOU'];
        const prevBalances =
          current.seatBalancesMinor && current.seatBalancesMinor.length === current.seatUids.length
            ? [...current.seatBalancesMinor]
            : current.seatNames.map((n, i) => getBotMainWalletMinor(n, current.currency, i));
        const nextBalances = [...prevBalances, demoCreditsMinor - selectedSlab.stakeMinor];
        const now = Date.now();
        const isLocked = nextUids.length >= POOL_SEATS;
        const updated: Room = {
          ...current,
          seatCount: nextUids.length,
          seatUids: nextUids,
          seatNames: nextNames,
          seatBalancesMinor: nextBalances,
          status: isLocked ? 'LOCKED_20S' : 'WAITING',
          lockStartedAtMs: isLocked ? now : 0,
          drawAtMs: isLocked ? now + selectedSlab.timerSeconds * 1000 : 0,
          updatedAt: new Date(now).toISOString(),
        };
        userJoinedAtByRoomRef.current[updated.roomId] = now;
        delete fillDeadlineByRoomRef.current[updated.roomId];
        onUpdateDemoCredits(demoCreditsMinor - selectedSlab.stakeMinor);
        onUpdateDemoRoom(slabKey, updated);
        sfxJoinSeat();
        onNotify(
          'ok',
          isLocked
            ? 'Seat 6/6 locked! Countdown started.'
            : `Joined table (${nextUids.length}/6). Filling remaining seats in 15s.`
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
        const { draw, autoRejoined } = await settleLockedRoom(activeRoom, uid);
        const winnerIdx = Math.max(0, activeRoom.seatUids.indexOf(draw.winnerUid));
        await new Promise((res) => setTimeout(res, 1200));
        if (spinTimerRef.current) {
          clearInterval(spinTimerRef.current);
          spinTimerRef.current = null;
        }
        setSpotlightSeat(winnerIdx);
        setIsSpinning(false);
        const isMe = draw.winnerUid === uid;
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
            ? `Winner! ${formatMinor(draw.winnerPayoutMinor, currency)} credited.`
            : `Winner: ${draw.winnerName} (${formatMinor(draw.winnerPayoutMinor, currency)}).`
        );
        if (autoRejoined && selectedSlab) {
          try {
            await joinSlabPool({
              uid,
              displayName,
              slab: selectedSlab,
              autoRejoin: true,
              serverTimeOffsetMs,
              flags,
            });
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
          onUpdateDemoCredits(demoCreditsMinor + math.winnerPayoutMinor);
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
      const msg = e instanceof Error ? e.message : 'Failed to settle draw.';
      onNotify(
        'err',
        msg.includes('commit envelope')
          ? 'This older table expired after a server restart. Spawn a new table from Profile.'
          : msg
      );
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
    setWinnerBanner(null);
    clearPayoutSequence();
    lastTickSecRef.current = null;
    lastFillTickSecRef.current = null;
    setSpotlightSeat(null);
    setShowTablePicker(false);
    onClearFastForward();

    const nextCycle = (activeRoom?.cycle ?? 1) + 1;

    if (uid && !usingDemoTable) {
      try {
        if (autoRejoin || !autoTriggered) {
          const { room } = await joinSlabPool({
            uid,
            displayName,
            slab: selectedSlab,
            autoRejoin,
            serverTimeOffsetMs,
            flags,
          });
          userJoinedAtByRoomRef.current[room.roomId] = Date.now();
          delete fillDeadlineByRoomRef.current[room.roomId];
          onUpdateDemoRoom(slabKey, null);
          sfxNewRound();
          onNotify('ok', `Moved to Table #${room.cycle} · Slab ${selectedSlab.slabNumber}.`);
        } else {
          const fresh = makeLocalSandboxRoom(selectedSlab, 0, nextCycle);
          onUpdateDemoRoom(slabKey, fresh);
          sfxNewRound();
        }
      } catch (e) {
        onNotify('err', e instanceof Error ? e.message : 'Could not join next table.');
      }
      return;
    }

    const fresh = makeLocalSandboxRoom(selectedSlab, 0, nextCycle);
    onUpdateDemoRoom(slabKey, fresh);
    sfxNewRound();
    if (!autoTriggered) {
      onNotify('ok', `Switched to Table #${nextCycle} · Slab ${selectedSlab.slabNumber}.`);
    }
  };

  // Auto-draw winner cleanly when countdown hits 0s (no manual "Draw Winner Now" button needed)
  useEffect(() => {
    if (
      activeRoom?.status === 'LOCKED_20S' &&
      remainingSec === 0 &&
      busy === null &&
      !isSpinning &&
      autoSettledRoomRef.current !== activeRoom.roomId
    ) {
      autoSettledRoomRef.current = activeRoom.roomId;
      void handleSettle();
    }
    if (activeRoom?.status !== 'LOCKED_20S') {
      autoSettledRoomRef.current = null;
    }
  });

  // Automatically bring the user to the next table shortly after a round finishes
  useEffect(() => {
    if (activeRoom?.status === 'SETTLED' && !isSpinning && busy === null) {
      if (autoNextTimerRef.current) clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = setTimeout(() => {
        void handleNextTable(true);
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
    !flags.maintenanceMode &&
    effectiveBalanceMinor >= selectedSlab.stakeMinor;

  const quickAddAmounts = currency === 'BDT' ? [500, 1000, 2500, 5000] : [10, 50, 100, 500];

  const handleSubmitAddBalance = async (majorAmount: number) => {
    if (!Number.isFinite(majorAmount) || majorAmount <= 0) {
      onNotify('err', 'Enter a valid amount greater than 0.');
      return;
    }
    const minor = Math.round(majorAmount * 100);
    setBusy('balance');
    try {
      await onAddCustomBalance(minor);
      setShowBalancePicker(false);
    } finally {
      setBusy(null);
    }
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
      className="relative w-full h-full min-h-0 flex items-start justify-center px-2 sm:px-4 pt-2 sm:pt-3 pb-16 sm:pb-20 overflow-hidden select-none"
      style={{
        backgroundColor: '#060509',
        backgroundImage:
          'radial-gradient(ellipse at 50% 50%, rgba(16,92,62,0.36) 0%, rgba(6,5,9,0.98) 68%), radial-gradient(rgba(255,255,255,0.03) 1px, transparent 1px)',
        backgroundSize: '100% 100%, 20px 20px',
      }}
    >
      {/* PROPORTIONAL LUXURY OVAL TABLE STAGE — SHIFTED UP FOR CLEAN BOTTOM CONTROL CLEARANCE */}
      <div className="relative w-full max-w-[1160px] h-full max-h-[560px] mx-auto my-auto">
        {/* Soft Under-Table Ambient Shadow & Glow */}
        <div
          className="absolute inset-x-[9%] inset-y-[12%] rounded-[999px] blur-2xl opacity-55 pointer-events-none"
          style={{
            background: 'radial-gradient(ellipse at 50% 55%, rgba(16,185,129,0.28), rgba(0,0,0,0.95) 75%)',
          }}
        />

        {/* Walnut & Gleaming Gold Oval Rail */}
        <div
          className="absolute inset-x-[8%] sm:inset-x-[9%] inset-y-[10%] sm:inset-y-[11%] rounded-[999px] p-[7px] sm:p-[12px] md:p-[14px] shadow-[0_26px_70px_rgba(0,0,0,0.94)]"
          style={{
            background:
              'linear-gradient(155deg, #7A4E24 0%, #3B210C 28%, #8A5828 54%, #281506 82%, #5C3919 100%)',
            boxShadow:
              '0 24px 66px rgba(0,0,0,0.95), inset 0 2px 7px rgba(255,220,140,0.42), inset 0 -5px 12px rgba(0,0,0,0.8)',
          }}
        >
          {/* Inner Brushed Gold Bezel */}
          <div
            className="w-full h-full rounded-[999px] p-[2.5px] sm:p-[4px]"
            style={{
              background:
                'linear-gradient(180deg, #FDE89B 0%, #C5912C 45%, #845911 76%, #F2CF6B 100%)',
            }}
          >
            {/* Rich Emerald Velvet Felt */}
            <div
              className="relative w-full h-full rounded-[999px] overflow-hidden flex items-center justify-center"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 42%, #168259 0%, #0B5B3C 52%, #042D1D 100%)',
                boxShadow: 'inset 0 10px 42px rgba(0,0,0,0.62)',
              }}
            >
              {/* Double Gold Betting Ring Line */}
              <div className="absolute inset-[10px] sm:inset-[18px] rounded-[999px] border border-dashed border-[#E8C66B]/40 pointer-events-none" />
              <div className="absolute inset-[16px] sm:inset-[28px] rounded-[999px] border border-[#E8C66B]/15 pointer-events-none" />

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
                      className={`absolute w-[76px] h-[76px] sm:w-[118px] sm:h-[118px] md:w-[132px] md:h-[132px] rounded-full flex items-center justify-center backdrop-blur-sm transition-transform ${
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
                        <circle
                          cx="50"
                          cy="50"
                          r={radius}
                          fill="none"
                          stroke="rgba(255,255,255,0.1)"
                          strokeWidth="5"
                        />
                        <circle
                          cx="50"
                          cy="50"
                          r={radius}
                          fill="none"
                          stroke={ringStroke}
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={circumference}
                          strokeDashoffset={dashOffset}
                          className="transition-[stroke-dashoffset] duration-150 ease-linear"
                        />
                      </svg>
                      <div className="relative flex flex-col items-center justify-center leading-none">
                        <span
                          className={`font-mono font-black tabular-nums text-2xl sm:text-4xl md:text-5xl drop-shadow ${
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

        {/* TOP-CENTER TOTAL POT PLACARD — STRADDLING THE UPPER RAIL */}
        <div className="absolute top-[10%] sm:top-[11%] left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none">
          <div
            className="px-3.5 sm:px-6 py-1 sm:py-1.5 rounded-full border-2 border-[#E6B84C] flex items-center gap-2 shadow-[0_8px_24px_rgba(0,0,0,0.85)]"
            style={{
              background: 'linear-gradient(180deg, #1F2620 0%, #0C100E 100%)',
            }}
          >
            <span className="text-[11px] sm:text-lg font-mono font-extrabold tabular-nums text-[#FFF7DC] whitespace-nowrap">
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
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${coin.sizeClass} flex items-center justify-center font-black text-[9px] sm:text-[10px] text-amber-950 border border-[#FEF9C3] shadow-[0_0_16px_rgba(250,204,21,0.85)]`}
                style={{
                  left: coinsLaunched ? `${winnerTargetSlot.xPct}%` : `${50 + coin.ox}%`,
                  top: coinsLaunched ? `${winnerTargetSlot.yPct}%` : `${50 + coin.oy}%`,
                  opacity: coinsLaunched ? 0.92 : 0.98,
                  transform: coinsLaunched
                    ? 'translate(-50%, -50%) scale(0.88)'
                    : 'translate(-50%, -50%) scale(1.12)',
                  background: 'radial-gradient(circle at 32% 30%, #FEF08A 0%, #FACC15 48%, #B45309 100%)',
                  transitionProperty: 'left, top, transform, opacity',
                  transitionDuration: `${coin.durMs}ms`,
                  transitionDelay: `${coin.delayMs}ms`,
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                $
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

            return (
              <button
                key={slot.label}
                type="button"
                onClick={() => {
                  if (isOpen && (!activeRoom || activeRoom.status === 'WAITING')) {
                    void handleJoin();
                  }
                }}
                disabled={busy !== null || (!isOpen && !isMe)}
                className={`absolute ${slot.posClass} z-20 w-[72px] sm:w-[100px] md:w-[116px] flex flex-col items-center transition-transform active:scale-95 ${
                  isOpen ? 'cursor-pointer' : 'cursor-default'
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
                  className={`relative z-10 w-9 h-9 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-full p-[2px] sm:p-[2.5px] transition-all ${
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
                  <div className="w-full h-full rounded-full overflow-hidden bg-[#1D1C26] flex items-center justify-center">
                    {seatUid ? (
                      <PlayerAvatarSvg seed={roomIdx} />
                    ) : (
                      <Plus className="w-4 h-4 sm:w-5 sm:h-5 text-[#E5C15E]" />
                    )}
                  </div>
                </div>

              <div
                className={`relative z-20 -mt-1.5 w-full px-1.5 sm:px-2 py-[2px] sm:py-0.5 rounded-lg border text-center shadow-lg ${
                  isWinner || isLit
                    ? 'bg-[#1D1708]/95 border-[#FACC15]'
                    : isMe
                    ? 'bg-[#092117]/95 border-emerald-400'
                    : seatUid
                    ? 'bg-[#111216]/95 border-[#C5912C]/80'
                    : 'bg-[#111216]/85 border-[#4B5563]/70'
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

      {/* UNIFIED CENTERED BOTTOM DOCK: Main Balance · [Add to Pool: Table # | Slab | Next Table] · Play */}
      <div className="fixed bottom-2.5 sm:bottom-3.5 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center max-w-[98vw]">
        {/* Quick Balance Top-Up Popover */}
        {showBalancePicker && (
          <div className="mb-2.5 w-[236px] sm:w-[264px] bg-[#0F1016]/96 backdrop-blur-md border border-[#C5912C]/65 rounded-2xl p-3 shadow-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#FDE08D] uppercase tracking-wider">
                Main Balance ({currency})
              </span>
              <button
                type="button"
                onClick={() => setShowBalancePicker(false)}
                className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close top-up"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {quickAddAmounts.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleSubmitAddBalance(amt)}
                  className="py-1.5 rounded-lg bg-[#1A1B24] hover:bg-[#262735] border border-[#C5912C]/35 text-[10px] font-bold text-white cursor-pointer disabled:opacity-50"
                >
                  +{amt}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                step="any"
                value={customAmountInput}
                onChange={(e) => setCustomAmountInput(e.target.value)}
                placeholder="Amount"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#07060A] border border-slate-700 text-xs font-mono text-white outline-none focus:border-[#EAB308]"
              />
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleSubmitAddBalance(Number(customAmountInput))}
                className="px-3 py-1.5 rounded-lg bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-[11px] font-black cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                Add
              </button>
            </div>
          </div>
        )}

        {/* Slab & Table Picker Popover */}
        {showTablePicker && (
          <div className="mb-2.5 w-[274px] sm:w-[340px] bg-[#0F1016]/96 backdrop-blur-md border border-[#C5912C]/65 rounded-2xl p-3 shadow-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#FDE08D] uppercase tracking-wider">
                Add to Pool · Choose Slab ({currency})
              </span>
              <button
                type="button"
                onClick={() => setShowTablePicker(false)}
                className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close table selector"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1.5 max-h-[156px] overflow-y-auto no-scrollbar">
              {currencySlabs
                .filter((s) => s.enabled)
                .map((slab) => {
                  const active = selectedSlab?.slabId === slab.slabId;
                  return (
                    <button
                      key={slab.slabId}
                      type="button"
                      onClick={() => {
                        onSelectSlab(slab.slabNumber);
                        setWinnerBanner(null);
                        clearPayoutSequence();
                        setSpotlightSeat(null);
                        setShowTablePicker(false);
                      }}
                      className={`py-1.5 px-1 rounded-xl border text-center transition-all cursor-pointer ${
                        active
                          ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] border-[#FEF08A] text-slate-950 font-black'
                          : 'bg-[#1A1B24] hover:bg-[#252736] border-[#C5912C]/35 text-slate-100'
                      }`}
                    >
                      <div className="text-[9px] font-bold opacity-80 leading-none">S{slab.slabNumber}</div>
                      <div className="text-[10px] font-mono font-extrabold tabular-nums mt-0.5 leading-none truncate">
                        {formatMinor(slab.stakeMinor, currency, false).replace(/\.00$/, '')}
                      </div>
                    </button>
                  );
                })}
            </div>
            <button
              type="button"
              onClick={() => void handleNextTable(false)}
              className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <span>Next Table (#{currentTableNumber + 1})</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Single Centered Luxury Dock Row */}
        <div className="flex items-end gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-3xl bg-[#0B0A10]/92 border border-[#C5912C]/50 backdrop-blur-md shadow-[0_14px_40px_rgba(0,0,0,0.85)]">
          {/* 1. Main Balance */}
          <button
            type="button"
            onClick={() => {
              setShowTablePicker(false);
              setShowBalancePicker((v) => !v);
            }}
            aria-label="Main Balance"
            className="min-h-[38px] sm:min-h-[44px] px-2.5 sm:px-4 py-1.5 rounded-2xl bg-[#13151D] hover:bg-[#1C1F2B] border border-[#C5912C]/55 text-[11px] sm:text-sm font-mono font-extrabold tabular-nums text-[#FDE08D] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <WalletIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#EAB308] shrink-0" />
            <span className="notranslate" translate="no">
              {formatMinor(effectiveBalanceMinor, currency, false)}
            </span>
            <Plus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          </button>

          {/* 2. Center Group: "Add to Pool" label above Table #, Slab, Next Table */}
          <div className="flex flex-col items-center">
            <span className="mb-0.5 text-[8px] sm:text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#F5D377]/85 leading-none whitespace-nowrap">
              Add to Pool
            </span>
            <div className="min-h-[38px] sm:min-h-[44px] rounded-2xl bg-[#13151D] border border-[#C5912C]/55 flex items-center overflow-hidden shadow-inner">
              {/* Table Number Button */}
              <button
                type="button"
                onClick={() => {
                  setShowBalancePicker(false);
                  setShowTablePicker((v) => !v);
                }}
                aria-label="Table number"
                className="h-full min-h-[38px] sm:min-h-[44px] px-2.5 sm:px-3.5 py-1.5 hover:bg-[#1E212E] text-[10px] sm:text-xs font-extrabold text-[#FDE08D] cursor-pointer whitespace-nowrap transition-colors"
              >
                Table #{currentTableNumber}
              </button>

              {/* Slab Selector Button */}
              <button
                type="button"
                onClick={() => {
                  setShowBalancePicker(false);
                  setShowTablePicker((v) => !v);
                }}
                aria-label="Select slab"
                className="h-full min-h-[38px] sm:min-h-[44px] px-2.5 sm:px-3.5 py-1.5 border-l border-[#C5912C]/35 hover:bg-[#1E212E] text-[10px] sm:text-xs font-mono font-bold text-white cursor-pointer whitespace-nowrap transition-colors"
              >
                Slab {selectedSlab?.slabNumber ?? selectedSlabNum}
              </button>

              {/* Next Table Button */}
              <button
                type="button"
                onClick={() => void handleNextTable(false)}
                title={`Next Table (#${currentTableNumber + 1})`}
                aria-label="Next table"
                className="h-full min-h-[38px] sm:min-h-[44px] px-2.5 sm:px-3.5 py-1.5 border-l border-[#C5912C]/35 bg-emerald-950/50 hover:bg-emerald-900/70 text-emerald-300 hover:text-emerald-200 text-[10px] sm:text-xs font-extrabold flex items-center gap-0.5 cursor-pointer whitespace-nowrap transition-colors"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          </div>

          {/* 3. Play Button */}
          <button
            type="button"
            onClick={() => {
              if (isLockedOrSpinning) {
                onNotify('ok', 'Round is in progress — next table opens automatically.');
                return;
              }
              void handleJoin();
            }}
            disabled={busy === 'join' || (!isLockedOrSpinning && !canJoin && !isSeated)}
            className="min-h-[38px] sm:min-h-[44px] px-4 sm:px-6 py-1.5 rounded-2xl border-2 border-[#FEF08A] text-[11px] sm:text-sm font-black tracking-wide uppercase text-slate-950 bg-gradient-to-b from-[#FDE047] via-[#EAB308] to-[#CA8A04] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60 shadow-[0_6px_22px_rgba(234,179,8,0.45)] flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-slate-950 shrink-0" />
            <span>Play</span>
          </button>
        </div>
      </div>
    </div>
  );
}
