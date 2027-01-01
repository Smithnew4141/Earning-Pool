import { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Move } from 'lucide-react';
import poolGirlHostImg from '../assets/images/pool_girl_host_1798753463805.jpg';
import { resolveApiUrl } from '../lib/appRuntime';
import type { BoardCharacterConfig } from '../types/platform';
import { DollarBillNote, PoolBall, wrapBallNumber } from './PoolBall';

export type HostVisualState = 'idle' | 'dealing' | 'waiting_lock' | 'locked' | 'sending_money' | 'celebrating';

export type UserBallPhase = 'idle' | 'dealing' | 'selecting' | 'returning' | 'locked';

export interface SeatPoint {
  xPct: number;
  yPct: number;
}

export interface WinnerSeatInfo {
  roomIdx: number;
  uid: string;
  name: string;
  payoutMinor: number;
  isMe: boolean;
  target: SeatPoint;
}

interface AnimatedGirlHostProps {
  hostState: HostVisualState;
  statusText: string;
  selectionSecLeft: number | null;
  dealingBallNumber: number | null;
  boardCharacter?: BoardCharacterConfig;
}

export function AnimatedGirlHost({
  hostState,
  statusText,
  selectionSecLeft,
  dealingBallNumber,
  boardCharacter,
}: AnimatedGirlHostProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [activeImgIdx, setActiveImgIdx] = useState(0);

  const isEnabled = boardCharacter?.enabled !== false;
  const customImages = useMemo(
    () => (Array.isArray(boardCharacter?.images) ? boardCharacter.images.filter(Boolean) : []),
    [boardCharacter?.images]
  );
  const randomize = Boolean(boardCharacter?.randomizeImage && customImages.length > 1);
  const intervalSec = Math.max(2, Math.min(60, boardCharacter?.changeIntervalSec || 6));
  const showCaption = boardCharacter?.showCaption !== false;

  useEffect(() => {
    setImgFailed(false);
    if (customImages.length === 0) {
      setActiveImgIdx(0);
      return;
    }
    if (!randomize) {
      setActiveImgIdx(0);
      return;
    }
    setActiveImgIdx(Math.floor(Math.random() * customImages.length));
    const timer = setInterval(() => {
      setImgFailed(false);
      setActiveImgIdx((prev) => {
        if (customImages.length <= 1) return 0;
        let next = Math.floor(Math.random() * customImages.length);
        if (next === prev) next = (prev + 1) % customImages.length;
        return next;
      });
    }, intervalSec * 1000);
    return () => clearInterval(timer);
  }, [customImages, randomize, intervalSec]);

  if (!isEnabled) return null;

  const currentSrc =
    customImages.length > 0
      ? resolveApiUrl(customImages[activeImgIdx % customImages.length])
      : poolGirlHostImg;

  const idleAnimClass = (() => {
    switch (boardCharacter?.animationStyle) {
      case 'bounce':
        return 'ep-char-bounce';
      case 'sway':
        return 'ep-char-sway';
      case 'pulse':
        return 'ep-char-pulse';
      case 'spin':
        return 'ep-char-spin';
      case 'none':
        return '';
      case 'float':
      default:
        return 'ep-char-float';
    }
  })();

  const animClass =
    hostState === 'dealing'
      ? 'ep-host-deal'
      : hostState === 'sending_money'
      ? 'ep-host-send'
      : hostState === 'celebrating'
      ? 'ep-host-celebrate'
      : idleAnimClass;

  const isUrgent = hostState === 'waiting_lock' && selectionSecLeft !== null && selectionSecLeft <= 4;
  const fallbackInitial = (boardCharacter?.label || 'H').trim().charAt(0).toUpperCase() || 'H';

  return (
    <div
      data-tutorial="host"
      className="ep-host-anchor absolute bottom-[80.8%] sm:bottom-[80%] left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-0.5 sm:gap-1 px-2 pointer-events-none select-none"
      aria-live="polite"
    >
      {/* Subtle warm radial dealer booth halo */}
      <div
        className={`absolute -inset-2 rounded-full blur-xl pointer-events-none ${
          hostState === 'dealing' || hostState === 'sending_money' || hostState === 'celebrating'
            ? 'ep-host-glow'
            : 'opacity-45'
        }`}
        style={{
          background:
            hostState === 'sending_money'
              ? 'radial-gradient(circle, rgba(52,211,153,0.68) 0%, rgba(250,204,21,0.28) 55%, transparent 78%)'
              : hostState === 'celebrating'
              ? 'radial-gradient(circle, rgba(250,204,21,0.62) 0%, rgba(16,185,129,0.25) 55%, transparent 78%)'
              : isUrgent
              ? 'radial-gradient(circle, rgba(251,113,133,0.45) 0%, transparent 72%)'
              : 'radial-gradient(circle, rgba(245,200,76,0.34) 0%, rgba(16,185,129,0.16) 52%, transparent 76%)',
        }}
        aria-hidden="true"
      />

      {/* Portrait frame arched neatly above the walnut top rail with clean inner gap */}
      <div
        className={`ep-host-wrap relative w-[52px] h-[54px] sm:w-[74px] sm:h-[78px] md:w-[86px] md:h-[90px] p-[2px] rounded-t-full rounded-b-xl overflow-hidden border-2 transition-colors duration-200 ${animClass}`}
        style={{
          borderColor:
            hostState === 'sending_money'
              ? '#34D399'
              : hostState === 'celebrating'
              ? '#FDE047'
              : isUrgent
              ? '#FB7185'
              : 'rgba(234,179,8,0.78)',
          background: 'linear-gradient(180deg, #101613 0%, #07060A 100%)',
          boxShadow: '0 6px 22px rgba(0,0,0,0.72), 0 -4px 18px rgba(245,200,76,0.25), inset 0 2px 10px rgba(255,243,196,0.18)',
        }}
      >
        <div className="relative w-full h-full rounded-t-full rounded-b-[10px] overflow-hidden">
          {!imgFailed ? (
            <img
              key={currentSrc}
              src={currentSrc}
              alt={boardCharacter?.label || 'Pool Table Host'}
              draggable={false}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover object-top scale-[1.06] transition-opacity duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-b from-emerald-900 to-slate-950 text-[#FDE047] font-display font-black text-xl">
              {fallbackInitial}
            </div>
          )}

          {/* Active ball emerging gently in front of the Host during deal */}
          {hostState === 'dealing' && dealingBallNumber !== null && (
            <div
              className="absolute bottom-1.5 left-1/2 -translate-x-1/2 ep-ball-pop"
              aria-hidden="true"
            >
              <PoolBall number={dealingBallNumber} size={34} rolling feltShadow={false} />
            </div>
          )}

          {/* Crisp original $1 bill flashing from Host's hands while dispatching winner payout */}
          {hostState === 'sending_money' && (
            <div
              className="absolute bottom-1.5 left-1/2 -translate-x-1/2 ep-dollar-flutter"
              aria-hidden="true"
            >
              <DollarBillNote width={48} />
            </div>
          )}
        </div>
      </div>

      {/* Crisp single-line Host status ribbon with clean margin above the rail & pot plaque */}
      {showCaption && (
        <div
          className={`ep-host-caption relative z-30 px-2.5 sm:px-3 py-[2px] sm:py-[3px] rounded-full text-[8px] sm:text-[9.5px] font-bold tracking-wide whitespace-nowrap border shadow-lg transition-colors duration-200 ${
            hostState === 'sending_money'
              ? 'bg-emerald-950/95 border-emerald-300 text-emerald-100'
              : hostState === 'celebrating'
              ? 'bg-amber-950/95 border-[#FDE047] text-[#FEF08A]'
              : isUrgent
              ? 'bg-rose-950/95 border-rose-400/90 text-rose-100'
              : hostState === 'locked'
              ? 'bg-emerald-950/95 border-emerald-400/90 text-emerald-200'
              : 'bg-[#0C120F]/95 border-[#C5912C]/80 text-[#FDE68A]'
          }`}
        >
          {statusText}
        </div>
      )}
    </div>
  );
}

interface DealtBallFlight {
  id: string;
  roomIdx: number;
  ballNumber: number;
  concealed?: boolean;
  target: SeatPoint;
  delayMs: number;
}

interface PoolBallMotionOverlayProps {
  dealtFlights: DealtBallFlight[];
  flightsLaunched: boolean;
  userBallPhase: UserBallPhase;
  userBallNumber: number;
  userBallPopKey: number;
  userBallRunning: boolean;
  userSeatTarget: SeatPoint | null;
  opponentRollingBall: { roomIdx: number; ballNumber: number; target: SeatPoint } | null;
  showRobotOrbit: boolean;
  onUserBallReturnComplete: () => void;
}

const HOST_ORIGIN: SeatPoint = { xPct: 50, yPct: 16 };

function pickRandomNonSequentialBall(prev: number): number {
  const candidates: number[] = [];
  for (let n = 1; n <= 15; n++) {
    const prevWrap = prev === 1 ? 15 : prev - 1;
    const nextWrap = prev === 15 ? 1 : prev + 1;
    if (n !== prev && n !== prevWrap && n !== nextWrap) {
      candidates.push(n);
    }
  }
  if (!candidates.length) return ((prev + 4) % 15) + 1;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return candidates[buf[0] % candidates.length];
  }
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function PoolBallMotionOverlay({
  dealtFlights,
  flightsLaunched,
  userBallPhase,
  userBallNumber,
  userBallPopKey,
  userBallRunning,
  userSeatTarget,
  opponentRollingBall,
  showRobotOrbit,
  onUserBallReturnComplete,
}: PoolBallMotionOverlayProps) {
  const [returnLaunched, setReturnLaunched] = useState(false);
  const [returnStartPos, setReturnStartPos] = useState<{ x: number; y: number; rot: number }>({
    x: 50,
    y: 72,
    rot: 0,
  });

  const [robotDisplayNum, setRobotDisplayNum] = useState<number>(() => pickRandomNonSequentialBall(7));
  const angleRef = useRef<number>(Math.PI / 2);
  const rotRef = useRef<number>(0);
  const speedRef = useRef<number>(0.0024);
  const lastFrameRef = useRef<number | null>(null);
  const livePosRef = useRef<{ x: number; y: number; rot: number }>({ x: 50, y: 72, rot: 0 });

  // Direct DOM refs so 60fps ball orbits run with zero React re-renders per frame
  const userBallWrapRef = useRef<HTMLDivElement | null>(null);
  const userInnerDesktopRef = useRef<HTMLDivElement | null>(null);
  const userInnerMobileRef = useRef<HTMLDivElement | null>(null);
  const oppBallWrapRef = useRef<HTMLDivElement | null>(null);
  const oppInnerRef = useRef<HTMLDivElement | null>(null);

  const robotBallWrapRef = useRef<HTMLDivElement | null>(null);
  const robotInnerDesktopRef = useRef<HTMLDivElement | null>(null);
  const robotInnerMobileRef = useRef<HTMLDivElement | null>(null);

  // Slow fair-distance orbit for the large Robotic Ball touring around all 6 players (~17.5s per full lap)
  const robotAngleRef = useRef<number>(-Math.PI * 0.75);
  const robotRotRef = useRef<number>(0);
  const robotLivePosRef = useRef<{ x: number; y: number; rot: number }>({ x: 23, y: 33, rot: 0 });
  const robotLastFrameRef = useRef<number | null>(null);

  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onReturnDoneRef = useRef(onUserBallReturnComplete);
  onReturnDoneRef.current = onUserBallReturnComplete;

  // Give the user's running ball a crisp velocity kick whenever they swipe to a new number
  useEffect(() => {
    if (userBallRunning && userBallPhase === 'selecting') {
      speedRef.current = 0.0052;
    }
  }, [userBallPopKey, userBallRunning, userBallPhase]);

  // Smooth elliptical orbital run along the inner felt track (inside the slow robotic ball orbit)
  useEffect(() => {
    if (userBallPhase !== 'selecting' || !userBallRunning) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    const tick = (now: number) => {
      if (lastFrameRef.current === null) lastFrameRef.current = now;
      const dt = Math.min(48, Math.max(0, now - lastFrameRef.current));
      lastFrameRef.current = now;

      const targetSpeed = 0.0028;
      speedRef.current += (targetSpeed - speedRef.current) * Math.min(1, dt * 0.0045);

      angleRef.current += speedRef.current * dt;
      rotRef.current = (rotRef.current + speedRef.current * dt * 210) % 360;

      // Inner elliptical track staying clearly inside the robotic ball's fair-distance orbit
      const x = 50 + Math.cos(angleRef.current) * 15;
      const y = 56.5 + Math.sin(angleRef.current) * 11;
      const rot = rotRef.current;
      livePosRef.current = { x, y, rot };

      const userEl = userBallWrapRef.current;
      if (userEl) {
        userEl.style.left = `${x}%`;
        userEl.style.top = `${y}%`;
      }
      const rotStr = `rotate(${rot}deg)`;
      if (userInnerDesktopRef.current) userInnerDesktopRef.current.style.transform = rotStr;
      if (userInnerMobileRef.current) userInnerMobileRef.current.style.transform = rotStr;

      const oppEl = oppBallWrapRef.current;
      if (oppEl) {
        oppEl.style.left = `${50 + Math.cos(angleRef.current + Math.PI) * 16.5}%`;
        oppEl.style.top = `${56.5 + Math.sin(angleRef.current + Math.PI) * 12}%`;
      }
      if (oppInnerRef.current) oppInnerRef.current.style.transform = `rotate(${-rot}deg)`;

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      lastFrameRef.current = null;
    };
  }, [userBallPhase, userBallRunning]);

  // Cycle random non-sequential numbers (1..15) on the orbiting robotic ball — never shows '?'
  useEffect(() => {
    if (!showRobotOrbit) return;
    const id = setInterval(() => {
      setRobotDisplayNum((prev) => pickRandomNonSequentialBall(prev));
    }, 620);
    return () => clearInterval(id);
  }, [showRobotOrbit]);

  // Slow graceful tour of the Robotic Ball maintaining a fair distance from all 6 seated users
  useEffect(() => {
    if (!showRobotOrbit) {
      robotLastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    const tick = (now: number) => {
      if (robotLastFrameRef.current === null) robotLastFrameRef.current = now;
      const dt = Math.min(48, Math.max(0, now - robotLastFrameRef.current));
      robotLastFrameRef.current = now;

      // ~17.5 seconds for one slow, calm clockwise lap past all 6 participants with generous clearance
      const angularSpeed = (Math.PI * 2) / 17500;
      robotAngleRef.current += angularSpeed * dt;
      robotRotRef.current = (robotRotRef.current + dt * 0.042) % 360;

      const x = 50 + Math.cos(robotAngleRef.current) * 26.5;
      const y = 56.5 + Math.sin(robotAngleRef.current) * 18.5;
      const rot = robotRotRef.current;
      robotLivePosRef.current = { x, y, rot };

      const robotEl = robotBallWrapRef.current;
      if (robotEl) {
        robotEl.style.left = `${x}%`;
        robotEl.style.top = `${y}%`;
      }
      const rotStr = `rotate(${rot}deg)`;
      if (robotInnerDesktopRef.current) robotInnerDesktopRef.current.style.transform = rotStr;
      if (robotInnerMobileRef.current) robotInnerMobileRef.current.style.transform = rotStr;

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      robotLastFrameRef.current = null;
    };
  }, [showRobotOrbit]);

  // Smooth return roll straight from current live felt coordinates into the user's seat on Lock
  useEffect(() => {
    if (userBallPhase !== 'returning') {
      setReturnLaunched(false);
      if (returnTimerRef.current) {
        clearTimeout(returnTimerRef.current);
        returnTimerRef.current = null;
      }
      return;
    }

    const start = userBallRunning
      ? livePosRef.current
      : userSeatTarget
      ? { x: 50, y: 72, rot: 0 }
      : { x: 50, y: 54, rot: 0 };
    setReturnStartPos(start);
    setReturnLaunched(false);

    const raf1 = requestAnimationFrame(() => {
      setReturnLaunched(true);
    });
    returnTimerRef.current = setTimeout(() => {
      onReturnDoneRef.current();
    }, 680);

    return () => {
      cancelAnimationFrame(raf1);
      if (returnTimerRef.current) {
        clearTimeout(returnTimerRef.current);
        returnTimerRef.current = null;
      }
    };
  }, [userBallPhase, userBallRunning, userSeatTarget]);

  return (
    <div className="absolute inset-0 z-25 pointer-events-none overflow-visible" aria-hidden="true">
      {/* 0) Large Robotic Mystery Ball slowly touring around all 6 participants while numbers lock in */}
      {showRobotOrbit && (
        <div
          key="robot-orbit-ball"
          ref={robotBallWrapRef}
          className="absolute -translate-x-1/2 -translate-y-1/2 z-30"
          style={{
            left: `${robotLivePosRef.current.x}%`,
            top: `${robotLivePosRef.current.y}%`,
            willChange: 'left, top',
          }}
        >
          {/* Ambient cyan/gold glow around the roving robotic ball */}
          <div
            className="absolute -inset-4 rounded-full blur-lg pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(34,211,238,0.52) 0%, rgba(250,204,21,0.22) 52%, transparent 78%)',
            }}
          />
          {/* Slow rotating robotic scanner ring */}
          <div
            className="ep-robot-ring absolute -inset-2 rounded-full border-2 border-dashed border-cyan-300/80 pointer-events-none"
            style={{
              boxShadow: '0 0 20px rgba(34,211,238,0.58)',
            }}
          />
          <div className="hidden sm:block">
            <PoolBall number={robotDisplayNum} size={58} robotic innerRef={robotInnerDesktopRef} />
          </div>
          <div className="sm:hidden">
            <PoolBall number={robotDisplayNum} size={42} robotic innerRef={robotInnerMobileRef} />
          </div>
        </div>
      )}

      {/* 1) Glossy pool balls dealt directly from the Girl Host (other players' balls stay concealed) */}
      {dealtFlights.map((flight) => {
        const destX = flightsLaunched ? flight.target.xPct : HOST_ORIGIN.xPct;
        const destY = flightsLaunched ? flight.target.yPct : HOST_ORIGIN.yPct;
        return (
          <div
            key={flight.id}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${destX}%`,
              top: `${destY}%`,
              transform: flightsLaunched
                ? 'translate(-50%, -50%) scale(1)'
                : 'translate(-50%, -50%) scale(0.72)',
              opacity: flightsLaunched ? 1 : 0.94,
              transitionProperty: 'left, top, transform, opacity',
              transitionDuration: '640ms',
              transitionDelay: `${flight.delayMs}ms`,
              transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <div className="hidden sm:block">
              <PoolBall
                number={flight.concealed ? 1 : flight.ballNumber}
                size={flight.concealed ? 40 : 48}
                concealed={flight.concealed}
                rolling={flightsLaunched}
              />
            </div>
            <div className="sm:hidden">
              <PoolBall
                number={flight.concealed ? 1 : flight.ballNumber}
                size={flight.concealed ? 30 : 36}
                concealed={flight.concealed}
                rolling={flightsLaunched}
              />
            </div>
          </div>
        );
      })}

      {/* 2) Subtle opponent rolling preview ball during selection phase — ALWAYS concealed (?) */}
      {opponentRollingBall && userBallPhase === 'selecting' && (
        <div
          ref={oppBallWrapRef}
          className="absolute -translate-x-1/2 -translate-y-1/2 opacity-80"
          style={{
            left: `${50 + Math.cos(angleRef.current + Math.PI) * 16.5}%`,
            top: `${56.5 + Math.sin(angleRef.current + Math.PI) * 12}%`,
            willChange: 'left, top',
          }}
        >
          <PoolBall
            size={34}
            concealed
            innerRef={oppInnerRef}
          />
        </div>
      )}

      {/* 3) User's own glossy pool ball running automatically on the board after spin */}
      {userBallPhase === 'selecting' && userBallRunning && (
        <div
          key="user-running-ball"
          ref={userBallWrapRef}
          className="absolute -translate-x-1/2 -translate-y-1/2 z-30"
          style={{
            left: `${livePosRef.current.x}%`,
            top: `${livePosRef.current.y}%`,
            willChange: 'left, top',
          }}
        >
          <div
            className="absolute -inset-1.5 rounded-full border-2 border-[#FDE047]/90 pointer-events-none"
            style={{ boxShadow: '0 0 20px rgba(250,204,21,0.78)' }}
          />
          <div key={userBallPopKey} className="ep-ball-pop">
            <div className="hidden sm:block">
              <PoolBall number={userBallNumber} size={60} innerRef={userInnerDesktopRef} />
            </div>
            <div className="sm:hidden">
              <PoolBall number={userBallNumber} size={44} innerRef={userInnerMobileRef} />
            </div>
          </div>
        </div>
      )}

      {/* 4) User's locked pool ball rolling straight from the felt track back to the user's seat */}
      {userBallPhase === 'returning' && userSeatTarget && (
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2 z-30"
          style={{
            left: `${returnLaunched ? userSeatTarget.xPct : returnStartPos.x}%`,
            top: `${returnLaunched ? userSeatTarget.yPct : returnStartPos.y}%`,
            transform: returnLaunched
              ? 'translate(-50%, -50%) scale(0.86)'
              : 'translate(-50%, -50%) scale(1.04)',
            transitionProperty: 'left, top, transform',
            transitionDuration: '650ms',
            transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <div
            className="absolute -inset-1.5 rounded-full border-2 border-emerald-400/95 pointer-events-none"
            style={{ boxShadow: '0 0 18px rgba(52,211,153,0.85)' }}
          />
          <div className="hidden sm:block">
            <PoolBall number={userBallNumber} size={54} rolling />
          </div>
          <div className="sm:hidden">
            <PoolBall number={userBallNumber} size={40} rolling />
          </div>
        </div>
      )}
    </div>
  );
}

interface RobotWinningBallOverlayProps {
  winningBallNumber: number;
  isSpinning: boolean;
  concealed?: boolean;
  headline: string;
  subline: string;
  matchedCount: number;
}

/**
 * Displays the extra-large center Robotic Pool Ball right in the middle of the
 * oval felt board. Cycles random non-sequential numbers (1-15) with no '?'
 * until the exact moment the winning number is revealed.
 */
export function RobotWinningBallOverlay({
  winningBallNumber,
  isSpinning,
  concealed = false,
  headline,
  subline,
  matchedCount,
}: RobotWinningBallOverlayProps) {
  const showShuffle = isSpinning || concealed;
  const [shuffleNum, setShuffleNum] = useState<number>(() => pickRandomNonSequentialBall(4));

  useEffect(() => {
    if (!showShuffle) return;
    const id = setInterval(() => {
      setShuffleNum((prev) => pickRandomNonSequentialBall(prev));
    }, 125);
    return () => clearInterval(id);
  }, [showShuffle]);

  const displayedNumber = showShuffle ? shuffleNum : winningBallNumber;

  return (
    <div
      className="ep-winner-ball-reveal absolute top-[57.5%] sm:top-[58%] left-1/2 z-35 flex flex-col items-center pointer-events-none select-none"
      role="status"
      aria-live="assertive"
    >
      {/* Dramatic sculpted trophy halo behind the championship winner ball */}
      <div
        className="absolute -inset-7 sm:-inset-8 rounded-full blur-2xl pointer-events-none"
        style={{
          background: showShuffle
            ? 'radial-gradient(circle, rgba(34,211,238,0.48) 0%, rgba(250,204,21,0.2) 50%, transparent 78%)'
            : matchedCount > 0
            ? 'radial-gradient(circle, rgba(253,224,71,0.62) 0%, rgba(234,88,12,0.3) 44%, rgba(16,185,129,0.2) 64%, transparent 82%)'
            : 'radial-gradient(circle, rgba(248,113,113,0.34) 0%, rgba(15,23,42,0.16) 55%, transparent 78%)',
        }}
        aria-hidden="true"
      />

      {/* Crown crest perched neatly atop the gold championship ring */}
      {!showShuffle && matchedCount > 0 && (
        <div
          className="relative z-20 -mb-2 px-1.5 py-[1.5px] rounded-full bg-gradient-to-b from-[#FEF08A] via-[#EAB308] to-[#92400E] border border-[#FFFBEB]/80 shadow-[0_4px_12px_rgba(0,0,0,0.75)] flex items-center justify-center"
          aria-hidden="true"
        >
          <Crown className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#422006] fill-[#FEF08A] stroke-[2.2]" />
        </div>
      )}

      {/* Double-chamfered trophy bezel frame */}
      <div
        className="relative p-[2.5px] sm:p-[3px] rounded-full shadow-[0_14px_34px_rgba(0,0,0,0.9)]"
        style={{
          background: showShuffle
            ? 'conic-gradient(from 0deg, #67E8F9, #0E7490, #FDE047, #0E7490, #67E8F9)'
            : matchedCount > 0
            ? 'conic-gradient(from 25deg, #FFFBEB, #D4AF37, #78350F, #FDE047, #FFFBEB, #B45309, #D4AF37)'
            : 'linear-gradient(180deg, #FCA5A5, #991B1B)',
        }}
      >
        {showShuffle && (
          <div
            className="ep-robot-ring absolute -inset-1.5 rounded-full border-2 border-dashed border-cyan-300/85 pointer-events-none"
            aria-hidden="true"
          />
        )}
        <div className="rounded-full bg-gradient-to-b from-[#17120A] via-[#0B0D10] to-[#1A1308] p-1 sm:p-1.5 border border-white/15">
          <div className="rounded-full p-0.5 bg-[#06070A] shadow-[inset_0_2px_8px_rgba(0,0,0,0.92)]">
            <div className={showShuffle ? '' : 'ep-ball-burst-pop'}>
              <div className="hidden sm:block">
                <PoolBall
                  number={displayedNumber}
                  size={84}
                  robotic={showShuffle}
                  rolling={isSpinning}
                />
              </div>
              <div className="sm:hidden">
                <PoolBall
                  number={displayedNumber}
                  size={60}
                  robotic={showShuffle}
                  rolling={isSpinning}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Crisp engraved championship winner plaque right beneath the ball */}
      <div
        className={`mt-1.5 px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-full border text-center shadow-[0_8px_22px_rgba(0,0,0,0.85)] whitespace-nowrap ${
          showShuffle
            ? 'bg-[#08151C]/95 border-cyan-400/80'
            : matchedCount > 0
            ? 'bg-gradient-to-b from-[#1F1A0D]/96 to-[#0B0E0C]/98 border-[#EAB308]'
            : 'bg-[#1D1216]/95 border-rose-400/75'
        }`}
      >
        <div
          className={`text-[9.5px] sm:text-[11px] font-extrabold tracking-wide leading-tight ${
            showShuffle ? 'text-cyan-200' : matchedCount > 0 ? 'text-[#FEF08A]' : 'text-rose-200'
          }`}
        >
          {headline}
        </div>
        <div
          className={`text-[8.5px] sm:text-[9.5px] font-mono font-bold tabular-nums leading-tight ${
            showShuffle ? 'text-cyan-300/85' : matchedCount > 0 ? 'text-emerald-300' : 'text-slate-300'
          }`}
        >
          {subline}
        </div>
      </div>
    </div>
  );
}



const PAYOUT_BILLS_PER_WINNER = 10;

interface HostDollarChainOverlayProps {
  winners: WinnerSeatInfo[];
  launched: boolean;
  formatAmount: (minor: number) => string;
}

interface FlyingBillPose {
  key: string;
  xPct: number;
  yPct: number;
  scale: number;
  rotDeg: number;
  opacity: number;
  zIndex: number;
}

/**
 * Realistic casino-style cash payout distribution: fans original US $1 bill images
 * along smooth curved Bezier arcs from the Host directly to each matching winner's
 * seat, settling into neat overlapping cash stacks with golden spotlight arrival pulses.
 */
export function HostDollarChainOverlay({
  winners,
  launched,
  formatAmount,
}: HostDollarChainOverlayProps) {
  const [poses, setPoses] = useState<FlyingBillPose[]>([]);
  const [arrivedWinnerIdx, setArrivedWinnerIdx] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!winners.length || !launched) {
      setPoses([]);
      setArrivedWinnerIdx(new Set());
      return;
    }

    const startTs = performance.now();
    let rafId = 0;
    const totalFlightMs = 760;
    const staggerMs = 95;
    const winnerOffsetMs = 130;

    const tick = (now: number) => {
      const elapsed = now - startTs;
      const nextPoses: FlyingBillPose[] = [];
      const nextArrived = new Set<number>();
      let anyStillMoving = false;

      winners.forEach((w, wIdx) => {
        const startX = HOST_ORIGIN.xPct;
        const startY = HOST_ORIGIN.yPct + 3;
        const endX = w.target.xPct;
        const endY = w.target.yPct;

        // Arc control point bows naturally outward from the center of the table
        const midX = (startX + endX) * 0.5;
        const midY = Math.min(startY, endY) - 10;
        const bowX = endX < 50 ? -9 : endX > 50 ? 9 : 0;

        let finishedForWinner = 0;
        for (let bIdx = 0; bIdx < PAYOUT_BILLS_PER_WINNER; bIdx++) {
          const delay = wIdx * winnerOffsetMs + bIdx * staggerMs;
          const local = elapsed - delay;
          if (local < 0) {
            anyStillMoving = true;
            continue;
          }
          const rawT = Math.min(1, local / totalFlightMs);
          if (rawT < 1) anyStillMoving = true;
          else finishedForWinner += 1;

          // Smooth cubic ease-out with subtle deceleration when landing on the felt
          const t = 1 - Math.pow(1 - rawT, 2.75);
          const inv = 1 - t;

          // Fan each landed bill cleanly into a physical overlapping bundle beside the seat
          const fanSpread = bIdx - (PAYOUT_BILLS_PER_WINNER - 1) / 2;
          const finalX = endX + fanSpread * 0.45;
          const finalY = endY - bIdx * 0.28 + 1.5;

          const ctrlX = midX + bowX + (bIdx % 2 === 0 ? -3.5 : 3.5);
          const ctrlY = midY - (bIdx % 3) * 2.2;

          const xPct = inv * inv * startX + 2 * inv * t * ctrlX + t * t * finalX;
          const yPct = inv * inv * startY + 2 * inv * t * ctrlY + t * t * finalY;

          // Bill rises toward camera mid-arc then settles flat into the cash stack
          const arcLift = Math.sin(t * Math.PI);
          const scale = 0.62 + arcLift * 0.56 + t * 0.26;
          const flutter = (1 - t) * Math.sin(rawT * 14 + bIdx * 1.3) * 16;
          const restingFanRot = fanSpread * 4.8;
          const rotDeg = flutter + restingFanRot * t;
          const opacity = rawT < 0.08 ? rawT / 0.08 : 0.98;

          nextPoses.push({
            key: `bill_${w.roomIdx}_${bIdx}`,
            xPct,
            yPct,
            scale,
            rotDeg,
            opacity,
            zIndex: 30 + bIdx,
          });
        }

        if (finishedForWinner >= 3) {
          nextArrived.add(w.roomIdx);
        }
      });

      setPoses(nextPoses);
      setArrivedWinnerIdx(nextArrived);

      if (anyStillMoving) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [winners, launched]);

  if (!winners.length) return null;

  return (
    <div className="absolute inset-0 z-35 pointer-events-none overflow-visible" aria-hidden="true">
      {/* Real flying & fanned original US $1 bills (no artificial dashed lines!) */}
      {poses.map((p) => (
        <div
          key={p.key}
          className="absolute"
          style={{
            left: `${p.xPct}%`,
            top: `${p.yPct}%`,
            opacity: p.opacity,
            zIndex: p.zIndex,
            transform: `translate(-50%, -50%) scale(${p.scale.toFixed(3)}) rotate(${p.rotDeg.toFixed(1)}deg)`,
          }}
        >
          <DollarBillNote width={58} />
        </div>
      ))}

      {/* Clean emerald payout plaque rising smoothly as bills land in each winner's stack */}
      {winners.map((w) => {
        const landed = arrivedWinnerIdx.has(w.roomIdx);
        return (
          <div
            key={`payout_tag_${w.roomIdx}`}
            className="absolute z-45 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-gradient-to-b from-[#0C2E20]/96 to-[#051710]/98 border border-[#FDE047] text-[#FEF08A] font-mono font-black tabular-nums text-[10px] sm:text-xs shadow-[0_6px_22px_rgba(0,0,0,0.75)] whitespace-nowrap transition-all duration-300"
            style={{
              left: `${w.target.xPct}%`,
              top: `${w.target.yPct - 9}%`,
              opacity: landed ? 1 : 0,
              transform: landed
                ? 'translate(-50%, -50%) scale(1)'
                : 'translate(-50%, -30%) scale(0.84)',
            }}
          >
            +{formatAmount(w.payoutMinor)}
          </div>
        );
      })}
    </div>
  );
}

interface SpinnableLockBallProps {
  visible: boolean;
  selectedNumber: number;
  isLocked: boolean;
  secLeft: number | null;
  totalLockSec: number;
  onSwipeNumber: (nextNumber: number) => void;
  onLockNumber: () => void;
}

const BALL_POS_STORAGE_KEY = 'ep_spinnable_ball_pos_v4';

function computeSpinBallMetrics(containerW: number, containerH: number): {
  ringSize: number;
  ballSize: number;
  padX: number;
  padTop: number;
  padBot: number;
} {
  const w = Math.max(240, containerW || (typeof window !== 'undefined' ? window.innerWidth : 400));
  const h = Math.max(240, containerH || (typeof window !== 'undefined' ? window.innerHeight : 760));
  // Compact proportion for short landscape phones / APKs
  if (h <= 480) {
    return { ringSize: 78, ballSize: 56, padX: 44, padTop: 46, padBot: 58 };
  }
  if (h <= 560) {
    return { ringSize: 84, ballSize: 62, padX: 48, padTop: 50, padBot: 64 };
  }
  // Balanced proportion for portrait phones / small tablets
  if (w < 640) {
    return { ringSize: 94, ballSize: 70, padX: 52, padTop: 58, padBot: 88 };
  }
  // Crisp desktop / tablet sizing
  return { ringSize: 112, ballSize: 84, padX: 62, padTop: 68, padBot: 86 };
}

function clampBallPos(
  x: number,
  y: number,
  w: number,
  h: number,
  m: { padX: number; padTop: number; padBot: number }
): { x: number; y: number } {
  const minX = Math.min(m.padX, w * 0.5);
  const maxX = Math.max(minX, w - m.padX);
  const minY = Math.min(m.padTop, h * 0.5);
  const maxY = Math.max(minY, h - m.padBot);
  return {
    x: Math.round(Math.max(minX, Math.min(maxX, x))),
    y: Math.round(Math.max(minY, Math.min(maxY, y))),
  };
}

function readStoredBallRatio(): { xRatio: number; yRatio: number } | null {
  try {
    const raw = localStorage.getItem(BALL_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { xRatio?: number; yRatio?: number };
    if (
      typeof parsed.xRatio === 'number' &&
      typeof parsed.yRatio === 'number' &&
      Number.isFinite(parsed.xRatio) &&
      Number.isFinite(parsed.yRatio)
    ) {
      return {
        xRatio: Math.max(0.05, Math.min(0.95, parsed.xRatio)),
        yRatio: Math.max(0.08, Math.min(0.92, parsed.yRatio)),
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function getEffectiveContainerSize(el: HTMLElement | null): { w: number; h: number; rotated: boolean } {
  const rotated = Boolean(el?.closest('.mobile-landscape-force'));
  const parent = el?.offsetParent as HTMLElement | null;
  if (parent && parent.clientWidth > 0 && parent.clientHeight > 0) {
    return { w: parent.clientWidth, h: parent.clientHeight, rotated };
  }
  const ww = typeof window !== 'undefined' ? window.innerWidth : 400;
  const wh = typeof window !== 'undefined' ? window.innerHeight : 760;
  return rotated ? { w: wh, h: ww, rotated } : { w: ww, h: wh, rotated };
}

function pointerDeltaToLocal(
  dsx: number,
  dsy: number,
  rotated: boolean
): { dlx: number; dly: number } {
  // .mobile-landscape-force applies rotate(90deg) translateY(-100%) with top-left origin:
  // screen (dx, dy) = (-localDy, localDx) => local (dlx, dly) = (dsy, -dsx)
  return rotated ? { dlx: dsy, dly: -dsx } : { dlx: dsx, dly: dsy };
}

/**
 * Standalone, freely movable, spinnable realistic Pool Ball replacing the old horizontal swipe bar.
 * Users can spin the ball directly in any direction to set numbers 1–15, double-click/double-tap
 * to lock, and grab its subtle outer move ring or grip knob to drag it anywhere inside the board.
 */
export function SpinnableLockBall({
  visible,
  selectedNumber,
  isLocked,
  secLeft,
  totalLockSec,
  onSwipeNumber,
  onLockNumber,
}: SpinnableLockBallProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const ratioRef = useRef<{ xRatio: number; yRatio: number } | null>(readStoredBallRatio());
  const containerRef = useRef<{ w: number; h: number; rotated: boolean }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 400,
    h: typeof window !== 'undefined' ? window.innerHeight : 760,
    rotated: false,
  });

  const [metrics, setMetrics] = useState(() =>
    computeSpinBallMetrics(containerRef.current.w, containerRef.current.h)
  );
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    const w = containerRef.current.w;
    const h = containerRef.current.h;
    const m = computeSpinBallMetrics(w, h);
    const saved = ratioRef.current;
    if (saved) {
      return clampBallPos(saved.xRatio * w, saved.yRatio * h, w, h, m);
    }
    return clampBallPos(w - m.padX - (w >= 1024 ? 22 : 10), h - (h <= 560 ? 84 : 112), w, h, m);
  });
  const posRef = useRef(pos);
  posRef.current = pos;

  const [spinDeg, setSpinDeg] = useState<number>(0);
  const [isSpinningTouch, setIsSpinningTouch] = useState(false);
  const [isMovingBall, setIsMovingBall] = useState(false);

  const spinRef = useRef<{
    active: boolean;
    lastX: number;
    lastY: number;
    accumDist: number;
    totalDragDist: number;
    deg: number;
    velocity: number;
  }>({ active: false, lastX: 0, lastY: 0, accumDist: 0, totalDragDist: 0, deg: 0, velocity: 0 });
  const lastTapTsRef = useRef<number>(0);

  const moveRef = useRef<{
    active: boolean;
    lastClientX: number;
    lastClientY: number;
    startPosX: number;
    startPosY: number;
  }>({ active: false, lastClientX: 0, lastClientY: 0, startPosX: 0, startPosY: 0 });

  const selectedNumRef = useRef(selectedNumber);
  selectedNumRef.current = selectedNumber;
  const onSwipeRef = useRef(onSwipeNumber);
  onSwipeRef.current = onSwipeNumber;

  // Keep ball size & coordinates proportionally aligned to its actual container (including forced-landscape mobile)
  useEffect(() => {
    if (!visible) return;
    const syncContainer = () => {
      const size = getEffectiveContainerSize(rootRef.current);
      containerRef.current = size;
      const m = computeSpinBallMetrics(size.w, size.h);
      setMetrics(m);
      const saved = ratioRef.current;
      const nextPos = saved
        ? clampBallPos(saved.xRatio * size.w, saved.yRatio * size.h, size.w, size.h, m)
        : clampBallPos(
            size.w - m.padX - (size.w >= 1024 ? 22 : 10),
            size.h - (size.h <= 560 ? Math.max(m.padBot + 16, Math.round(size.h * 0.24)) : 112),
            size.w,
            size.h,
            m
          );
      posRef.current = nextPos;
      setPos(nextPos);
    };

    syncContainer();
    const rafId = requestAnimationFrame(syncContainer);
    const parent = rootRef.current?.offsetParent as HTMLElement | null;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncContainer) : null;
    if (ro && parent) ro.observe(parent);
    window.addEventListener('resize', syncContainer);
    window.addEventListener('orientationchange', syncContainer);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', syncContainer);
      window.removeEventListener('orientationchange', syncContainer);
    };
  }, [visible]);

  // Subtle inertial coasting deceleration when user releases the spun pool ball
  useEffect(() => {
    if (isSpinningTouch || isLocked) return;
    if (Math.abs(spinRef.current.velocity) < 0.25) return;

    let rafId = 0;
    const coast = () => {
      const v = spinRef.current.velocity;
      if (Math.abs(v) < 0.2) {
        spinRef.current.velocity = 0;
        return;
      }
      spinRef.current.deg = (spinRef.current.deg + v) % 360;
      spinRef.current.velocity *= 0.9;
      setSpinDeg(spinRef.current.deg);
      rafId = requestAnimationFrame(coast);
    };
    rafId = requestAnimationFrame(coast);
    return () => cancelAnimationFrame(rafId);
  }, [isSpinningTouch, isLocked]);

  if (!visible) return null;

  const isUrgent = !isLocked && secLeft !== null && secLeft <= 4;
  const isWarn = !isLocked && secLeft !== null && secLeft <= 7 && secLeft > 4;
  const progress =
    secLeft !== null && totalLockSec > 0
      ? Math.max(0, Math.min(1, secLeft / totalLockSec))
      : isLocked
      ? 1
      : 0;
  const ringRadius = 56;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progress);
  const ringColor = isLocked ? '#34D399' : isUrgent ? '#FB7185' : isWarn ? '#FACC15' : '#34D399';

  const stepBall = (delta: number) => {
    if (isLocked || delta === 0) return;
    onSwipeRef.current(wrapBallNumber(selectedNumRef.current + delta));
  };

  // --- Spin gesture + clean double-click / double-tap to lock on the pool ball face ---
  const handleSpinDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLocked) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    spinRef.current.active = true;
    spinRef.current.lastX = e.clientX;
    spinRef.current.lastY = e.clientY;
    spinRef.current.accumDist = 0;
    spinRef.current.totalDragDist = 0;
    spinRef.current.velocity = 0;
    setIsSpinningTouch(true);
  };

  const handleSpinMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!spinRef.current.active || isLocked) return;
    e.stopPropagation();
    const rawDx = e.clientX - spinRef.current.lastX;
    const rawDy = e.clientY - spinRef.current.lastY;
    spinRef.current.lastX = e.clientX;
    spinRef.current.lastY = e.clientY;
    const { dlx: dx, dly: dy } = pointerDeltaToLocal(rawDx, rawDy, containerRef.current.rotated);
    spinRef.current.totalDragDist += Math.hypot(dx, dy);

    // Combine horizontal & vertical motion so spinning feels effortless from any angle
    const signedDelta = Math.abs(dx) >= Math.abs(dy) ? dx : -dy;
    spinRef.current.deg = (spinRef.current.deg + signedDelta * 2.15) % 360;
    spinRef.current.velocity = signedDelta * 1.45;
    setSpinDeg(spinRef.current.deg);

    spinRef.current.accumDist += signedDelta;
    const stepThreshold = 26;
    if (Math.abs(spinRef.current.accumDist) >= stepThreshold) {
      const steps =
        spinRef.current.accumDist > 0
          ? Math.floor(spinRef.current.accumDist / stepThreshold)
          : Math.ceil(spinRef.current.accumDist / stepThreshold);
      if (steps !== 0) {
        stepBall(steps);
        spinRef.current.accumDist -= steps * stepThreshold;
      }
    }
  };

  const handleSpinUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasCleanTap = spinRef.current.active && spinRef.current.totalDragDist < 8;
    spinRef.current.active = false;
    setIsSpinningTouch(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    if (wasCleanTap && !isLocked) {
      const now = performance.now();
      if (now - lastTapTsRef.current < 340) {
        lastTapTsRef.current = 0;
        onLockNumber();
      } else {
        lastTapTsRef.current = now;
      }
    }
  };

  // --- Move gesture anywhere inside the board via the subtle outer ring or corner Move grip ---
  const handleMoveDown = (e: React.PointerEvent<HTMLDivElement | HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const size = getEffectiveContainerSize(rootRef.current);
    containerRef.current = size;
    moveRef.current.active = true;
    moveRef.current.lastClientX = e.clientX;
    moveRef.current.lastClientY = e.clientY;
    moveRef.current.startPosX = posRef.current.x;
    moveRef.current.startPosY = posRef.current.y;
    setIsMovingBall(true);
  };

  const handleMoveDrag = (e: React.PointerEvent<HTMLDivElement | HTMLButtonElement>) => {
    if (!moveRef.current.active) return;
    e.stopPropagation();
    const rawDx = e.clientX - moveRef.current.lastClientX;
    const rawDy = e.clientY - moveRef.current.lastClientY;
    const { dlx, dly } = pointerDeltaToLocal(rawDx, rawDy, containerRef.current.rotated);
    const { w, h } = containerRef.current;
    const next = clampBallPos(
      moveRef.current.startPosX + dlx,
      moveRef.current.startPosY + dly,
      w,
      h,
      metrics
    );
    posRef.current = next;
    ratioRef.current = { xRatio: next.x / Math.max(1, w), yRatio: next.y / Math.max(1, h) };
    setPos(next);
  };

  const handleMoveUp = (e: React.PointerEvent<HTMLDivElement | HTMLButtonElement>) => {
    if (moveRef.current.active) {
      moveRef.current.active = false;
      setIsMovingBall(false);
      const { w, h } = containerRef.current;
      const ratio = {
        xRatio: posRef.current.x / Math.max(1, w),
        yRatio: posRef.current.y / Math.max(1, h),
      };
      ratioRef.current = ratio;
      try {
        localStorage.setItem(BALL_POS_STORAGE_KEY, JSON.stringify(ratio));
      } catch {
        // ignore storage errors
      }
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isLocked) return;
    if (Math.abs(e.deltaY) + Math.abs(e.deltaX) > 6) {
      const dir = e.deltaY > 0 || e.deltaX > 0 ? 1 : -1;
      spinRef.current.deg = (spinRef.current.deg + dir * 28) % 360;
      setSpinDeg(spinRef.current.deg);
      stepBall(dir);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isLocked) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      stepBall(-1);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      stepBall(1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onLockNumber();
    }
  };

  return (
    <div
      ref={rootRef}
      className="absolute z-45 select-none touch-none"
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        transform: `translate(-50%, -50%) scale(${isMovingBall ? 1.07 : isSpinningTouch ? 1.04 : 1})`,
        transition: isMovingBall ? 'none' : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      aria-label={`Spinnable number-locking pool ball ${selectedNumber}`}
    >
      {/* Outer invisible + thin glowing draggable ring so user can drag anywhere on screen */}
      <div
        onPointerDown={handleMoveDown}
        onPointerMove={handleMoveDrag}
        onPointerUp={handleMoveUp}
        onPointerCancel={handleMoveUp}
        title="Drag ring to move ball anywhere on screen"
        style={{
          width: `${metrics.ringSize}px`,
          height: `${metrics.ringSize}px`,
        }}
        className={`relative rounded-full flex items-center justify-center ${
          isMovingBall ? 'cursor-grabbing' : 'cursor-move'
        }`}
      >
        {/* Hairline circular 15s countdown progress arc hugging the pool ball */}
        <svg
          viewBox="0 0 124 124"
          className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none drop-shadow-[0_4px_14px_rgba(0,0,0,0.65)]"
          aria-hidden="true"
        >
          <circle
            cx="62"
            cy="62"
            r={ringRadius}
            fill="rgba(7,10,14,0.28)"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="3.8"
          />
          <circle
            cx="62"
            cy="62"
            r={ringRadius}
            fill="none"
            stroke={ringColor}
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeDasharray={ringCircumference}
            strokeDashoffset={ringOffset}
            className="transition-[stroke-dashoffset] duration-200 ease-linear"
          />
        </svg>

        {/* The standalone, proportional, authentic 3D Pool Ball — spin directly to set number 1–15 */}
        <div
          role="slider"
          tabIndex={isLocked ? -1 : 0}
          aria-label={isLocked ? `Pool ball number ${selectedNumber} locked` : 'Spin pool ball to select number'}
          aria-valuemin={1}
          aria-valuemax={15}
          aria-valuenow={selectedNumber}
          aria-disabled={isLocked}
          onPointerDown={handleSpinDown}
          onPointerMove={handleSpinMove}
          onPointerUp={handleSpinUp}
          onPointerCancel={handleSpinUp}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (!isLocked) {
              lastTapTsRef.current = 0;
              onLockNumber();
            }
          }}
          onWheel={handleWheel}
          onKeyDown={handleKeyDown}
          title={isLocked ? `Locked #${selectedNumber}` : 'Spin ball to choose (1–15) · Double-click to Lock'}
          className={`relative rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#FDE047] touch-none ${
            isLocked ? 'cursor-default opacity-95' : isSpinningTouch ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          style={{
            filter: isLocked
              ? 'drop-shadow(0 6px 16px rgba(16,185,129,0.52))'
              : 'drop-shadow(0 10px 20px rgba(0,0,0,0.82))',
          }}
        >
          <PoolBall
            number={selectedNumber}
            size={metrics.ballSize}
            rotationDeg={spinDeg}
            feltShadow={false}
          />
        </div>

        {/* Compact corner 4-way Move grip knob so moving anywhere on screen is effortless */}
        <button
          type="button"
          onPointerDown={handleMoveDown}
          onPointerMove={handleMoveDrag}
          onPointerUp={handleMoveUp}
          onPointerCancel={handleMoveUp}
          aria-label="Move ball anywhere on screen"
          title="Drag to move anywhere"
          className={`absolute -bottom-0.5 -right-0.5 w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#0C1216]/94 border border-[#EAB308]/85 text-[#FDE047] flex items-center justify-center shadow-[0_4px_12px_rgba(0,0,0,0.8)] touch-none ${
            isMovingBall ? 'cursor-grabbing scale-110 bg-[#1B252C]' : 'cursor-move hover:scale-105'
          }`}
        >
          <Move className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[2.5]" />
        </button>

        {/* Compact countdown pill nestled cleanly above the rim while selecting */}
        {!isLocked && secLeft !== null && (
          <div
            className={`absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 sm:px-2 py-[1px] rounded-full text-[9px] sm:text-[10px] font-mono font-black tabular-nums border shadow-lg pointer-events-none leading-tight ${
              isUrgent
                ? 'bg-rose-950/95 border-rose-400 text-rose-200'
                : isWarn
                ? 'bg-amber-950/95 border-amber-400 text-amber-200'
                : 'bg-[#081C15]/95 border-emerald-400/80 text-emerald-200'
            }`}
          >
            {secLeft}s
          </div>
        )}

        {/* Clean compact double-click lock hint beneath the ball while unlocked */}
        {!isLocked && (
          <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 px-1.5 sm:px-2 py-[1px] rounded-full bg-[#090D12]/94 border border-[#EAB308]/60 text-[8px] sm:text-[8.5px] font-bold tracking-wide text-[#FDE68A] whitespace-nowrap shadow-md pointer-events-none leading-tight">
            2× Lock
          </div>
        )}
      </div>
    </div>
  );
}
