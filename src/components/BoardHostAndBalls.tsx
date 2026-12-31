import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, Check, RotateCcw } from 'lucide-react';
import poolGirlHostImg from '../assets/images/pool_girl_host_1798753463805.jpg';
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
}

export function AnimatedGirlHost({
  hostState,
  statusText,
  selectionSecLeft,
  dealingBallNumber,
}: AnimatedGirlHostProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const animClass =
    hostState === 'dealing'
      ? 'ep-host-deal'
      : hostState === 'sending_money'
      ? 'ep-host-send'
      : hostState === 'celebrating'
      ? 'ep-host-celebrate'
      : 'ep-host-idle';

  const isUrgent = hostState === 'waiting_lock' && selectionSecLeft !== null && selectionSecLeft <= 4;

  return (
    <div
      className="absolute top-[-2px] sm:top-[0px] left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none select-none"
      aria-live="polite"
    >
      {/* Subtle warm radial dealer booth halo */}
      <div
        className={`absolute -inset-3 rounded-full blur-xl pointer-events-none ${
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

      {/* Portrait frame arched neatly behind the walnut top rail */}
      <div
        className={`ep-host-wrap relative w-[72px] h-[78px] sm:w-[96px] sm:h-[104px] md:w-[112px] md:h-[118px] rounded-t-full overflow-hidden border-t-2 border-x-2 transition-colors duration-200 ${animClass}`}
        style={{
          borderColor:
            hostState === 'sending_money'
              ? '#34D399'
              : hostState === 'celebrating'
              ? '#FDE047'
              : isUrgent
              ? '#FB7185'
              : 'rgba(234,179,8,0.72)',
          background: 'linear-gradient(180deg, #101613 0%, #07060A 100%)',
          boxShadow: '0 -4px 20px rgba(245,200,76,0.25), inset 0 2px 10px rgba(255,243,196,0.18)',
          maskImage: 'linear-gradient(180deg, #000 72%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(180deg, #000 72%, transparent 100%)',
        }}
      >
        {!imgFailed ? (
          <img
            src={poolGirlHostImg}
            alt="Pool Table Host"
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-top scale-[1.08]"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-b from-emerald-900 to-slate-950 text-[#FDE047] font-display font-black text-xl">
            H
          </div>
        )}

        {/* Active ball emerging gently in front of the Host during deal */}
        {hostState === 'dealing' && dealingBallNumber !== null && (
          <div
            className="absolute bottom-2 left-1/2 -translate-x-1/2 ep-ball-pop"
            aria-hidden="true"
          >
            <PoolBall number={dealingBallNumber} size={30} rolling feltShadow={false} />
          </div>
        )}

        {/* Crisp dollar bill flashing from Host's hands while dispatching winner payout */}
        {hostState === 'sending_money' && (
          <div
            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 ep-dollar-flutter"
            aria-hidden="true"
          >
            <DollarBillNote width={44} />
          </div>
        )}
      </div>

      {/* Crisp single-line Host status ribbon nestled cleanly above the pot plaque */}
      <div
        className={`ep-host-caption -mt-3.5 relative z-30 px-2.5 py-[2px] rounded-full text-[8px] sm:text-[9.5px] font-bold tracking-wide whitespace-nowrap border shadow-lg transition-colors duration-200 ${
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

const HOST_ORIGIN: SeatPoint = { xPct: 50, yPct: 12 };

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
  const [orbitPos, setOrbitPos] = useState<{ x: number; y: number; rot: number }>({
    x: 50,
    y: 72,
    rot: 0,
  });
  const [robotOrbitPos, setRobotOrbitPos] = useState<{ x: number; y: number; rot: number }>({
    x: 23,
    y: 33,
    rot: 0,
  });
  const [returnLaunched, setReturnLaunched] = useState(false);
  const [returnStartPos, setReturnStartPos] = useState<{ x: number; y: number; rot: number }>({
    x: 50,
    y: 72,
    rot: 0,
  });

  const angleRef = useRef<number>(Math.PI / 2);
  const rotRef = useRef<number>(0);
  const speedRef = useRef<number>(0.0024);
  const lastFrameRef = useRef<number | null>(null);
  const livePosRef = useRef<{ x: number; y: number; rot: number }>({ x: 50, y: 72, rot: 0 });

  // Slow perimeter orbit for the big Robotic Mystery Ball touring all 6 players (~12s per full lap)
  const robotAngleRef = useRef<number>(-Math.PI * 0.75);
  const robotRotRef = useRef<number>(0);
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

      // Inner elliptical track keeping clear separation from the outer robotic ball orbit
      const x = 50 + Math.cos(angleRef.current) * 23.5;
      const y = 54 + Math.sin(angleRef.current) * 18.5;
      const next = { x, y, rot: rotRef.current };
      livePosRef.current = next;
      setOrbitPos(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      lastFrameRef.current = null;
    };
  }, [userBallPhase, userBallRunning]);

  // Slow graceful tour of the big Robotic Mystery Ball around all 6 seated users during lock-in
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

      // ~12.2 seconds for one slow, calm clockwise lap past all 6 participants
      const angularSpeed = (Math.PI * 2) / 12200;
      robotAngleRef.current += angularSpeed * dt;
      robotRotRef.current = (robotRotRef.current + dt * 0.065) % 360;

      const x = 50 + Math.cos(robotAngleRef.current) * 36.5;
      const y = 54 + Math.sin(robotAngleRef.current) * 28.5;
      setRobotOrbitPos({ x, y, rot: robotRotRef.current });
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
          className="absolute -translate-x-1/2 -translate-y-1/2 z-30"
          style={{
            left: `${robotOrbitPos.x}%`,
            top: `${robotOrbitPos.y}%`,
          }}
        >
          {/* Ambient cyan/gold glow around the roving robotic ball */}
          <div
            className="absolute -inset-3.5 rounded-full blur-lg pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(34,211,238,0.52) 0%, rgba(250,204,21,0.22) 52%, transparent 78%)',
            }}
          />
          {/* Slow rotating robotic scanner ring */}
          <div
            className="ep-robot-ring absolute -inset-1.5 rounded-full border-2 border-dashed border-cyan-300/80 pointer-events-none"
            style={{
              boxShadow: '0 0 18px rgba(34,211,238,0.55)',
            }}
          />
          <div className="hidden sm:block">
            <PoolBall size={64} concealed robotic rotationDeg={robotOrbitPos.rot} />
          </div>
          <div className="sm:hidden">
            <PoolBall size={50} concealed robotic rotationDeg={robotOrbitPos.rot} />
          </div>
        </div>
      )}

      {/* 1) Big glossy pool balls dealt directly from the Girl Host (other players' balls stay concealed) */}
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
                size={58}
                concealed={flight.concealed}
                rolling={flightsLaunched}
              />
            </div>
            <div className="sm:hidden">
              <PoolBall
                number={flight.concealed ? 1 : flight.ballNumber}
                size={46}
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
          className="absolute -translate-x-1/2 -translate-y-1/2 opacity-80"
          style={{
            left: `${50 + Math.cos(angleRef.current + Math.PI) * 18}%`,
            top: `${54 + Math.sin(angleRef.current + Math.PI) * 14}%`,
          }}
        >
          <PoolBall
            size={44}
            concealed
            rotationDeg={-orbitPos.rot}
          />
        </div>
      )}

      {/* 3) User's own extra-large glossy pool ball running automatically on the board after swipe */}
      {userBallPhase === 'selecting' && userBallRunning && (
        <div
          key="user-running-ball"
          className="absolute -translate-x-1/2 -translate-y-1/2 z-30"
          style={{
            left: `${orbitPos.x}%`,
            top: `${orbitPos.y}%`,
          }}
        >
          <div
            className="absolute -inset-2 rounded-full border-2 border-[#FDE047]/90 pointer-events-none"
            style={{ boxShadow: '0 0 24px rgba(250,204,21,0.82)' }}
          />
          <div key={userBallPopKey} className="ep-ball-pop">
            <div className="hidden sm:block">
              <PoolBall number={userBallNumber} size={68} rotationDeg={orbitPos.rot} />
            </div>
            <div className="sm:hidden">
              <PoolBall number={userBallNumber} size={54} rotationDeg={orbitPos.rot} />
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
              : 'translate(-50%, -50%) scale(1.06)',
            transitionProperty: 'left, top, transform',
            transitionDuration: '650ms',
            transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <div
            className="absolute -inset-2 rounded-full border-2 border-emerald-400/95 pointer-events-none"
            style={{ boxShadow: '0 0 20px rgba(52,211,153,0.88)' }}
          />
          <div className="hidden sm:block">
            <PoolBall number={userBallNumber} size={64} rolling />
          </div>
          <div className="sm:hidden">
            <PoolBall number={userBallNumber} size={52} rolling />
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
 * oval felt board. Stays sealed (?) until the exact moment of reveal.
 */
export function RobotWinningBallOverlay({
  winningBallNumber,
  isSpinning,
  concealed = false,
  headline,
  subline,
  matchedCount,
}: RobotWinningBallOverlayProps) {
  const showMystery = isSpinning || concealed;
  return (
    <div
      className="ep-winner-ball-reveal absolute top-[54%] left-1/2 z-35 flex flex-col items-center pointer-events-none select-none"
      role="status"
      aria-live="assertive"
    >
      {/* Dramatic radiant golden / cyan halo around the extra-large robotic winning ball */}
      <div
        className="absolute -inset-8 rounded-full blur-2xl pointer-events-none"
        style={{
          background: showMystery
            ? 'radial-gradient(circle, rgba(34,211,238,0.58) 0%, rgba(250,204,21,0.22) 52%, transparent 78%)'
            : matchedCount > 0
            ? 'radial-gradient(circle, rgba(250,204,21,0.62) 0%, rgba(16,185,129,0.36) 48%, transparent 76%)'
            : 'radial-gradient(circle, rgba(248,113,113,0.38) 0%, rgba(15,23,42,0.18) 55%, transparent 78%)',
        }}
        aria-hidden="true"
      />

      <div
        className={`relative p-2 sm:p-2.5 rounded-full shadow-[0_14px_42px_rgba(0,0,0,0.88)] ${
          showMystery
            ? 'bg-gradient-to-b from-cyan-300 via-cyan-600 to-slate-900'
            : 'bg-gradient-to-b from-[#FEF08A] via-[#CA8A04] to-[#78350F]'
        }`}
      >
        {showMystery && (
          <div
            className="ep-robot-ring absolute -inset-2 rounded-full border-2 border-dashed border-cyan-300/85 pointer-events-none"
            aria-hidden="true"
          />
        )}
        <div className="rounded-full bg-[#090C10]/90 p-1.5">
          <div className={showMystery ? '' : 'ep-ball-flip-reveal'}>
            <div className="hidden sm:block">
              <PoolBall
                number={showMystery ? 1 : winningBallNumber}
                size={124}
                concealed={showMystery}
                robotic={showMystery}
                rolling={isSpinning}
              />
            </div>
            <div className="sm:hidden">
              <PoolBall
                number={showMystery ? 1 : winningBallNumber}
                size={96}
                concealed={showMystery}
                robotic={showMystery}
                rolling={isSpinning}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Crisp readable winner callout right beneath the big ball */}
      <div
        className={`mt-2.5 px-3.5 sm:px-4.5 py-1 sm:py-1.5 rounded-full border text-center shadow-[0_8px_24px_rgba(0,0,0,0.82)] whitespace-nowrap ${
          showMystery
            ? 'bg-[#08151C]/95 border-cyan-400/80'
            : matchedCount > 0
            ? 'bg-[#092117]/95 border-[#FACC15]'
            : 'bg-[#1D1216]/95 border-rose-400/75'
        }`}
      >
        <div
          className={`text-[10px] sm:text-xs font-extrabold tracking-wide leading-tight ${
            showMystery ? 'text-cyan-200' : matchedCount > 0 ? 'text-[#FEF08A]' : 'text-rose-200'
          }`}
        >
          {headline}
        </div>
        <div
          className={`text-[9px] sm:text-[11px] font-mono font-bold tabular-nums leading-tight ${
            showMystery ? 'text-cyan-300/85' : matchedCount > 0 ? 'text-emerald-300' : 'text-slate-300'
          }`}
        >
          {subline}
        </div>
      </div>
    </div>
  );
}

const CHAIN_BILL_COUNT = 7;

interface HostDollarChainOverlayProps {
  winners: WinnerSeatInfo[];
  launched: boolean;
  formatAmount: (minor: number) => string;
}

/**
 * Animated stream of authentic green US $100 dollar bill pictures flowing as a
 * linked chain directly from the Girl Host's hands to EVERY matching winner seat.
 */
export function HostDollarChainOverlay({
  winners,
  launched,
  formatAmount,
}: HostDollarChainOverlayProps) {
  if (!winners.length) return null;

  return (
    <div className="absolute inset-0 z-35 pointer-events-none overflow-visible" aria-hidden="true">
      {/* Subtle emerald luminous chain lines connecting Host hands directly to each winner seat */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        {winners.map((w) => {
          const midX = (HOST_ORIGIN.xPct + w.target.xPct) / 2;
          const midY = (HOST_ORIGIN.yPct + w.target.yPct) / 2 - 4;
          return (
            <path
              key={`line_${w.roomIdx}`}
              d={`M ${HOST_ORIGIN.xPct} ${HOST_ORIGIN.yPct} Q ${midX} ${midY} ${w.target.xPct} ${w.target.yPct}`}
              fill="none"
              stroke="rgba(52,211,153,0.48)"
              strokeWidth="0.65"
              strokeDasharray="1.8 1.4"
            />
          );
        })}
      </svg>

      {/* Staggered flying dollar bill chains for EVERY matching winner */}
      {winners.map((w, wIdx) => (
        <div key={`chain_${w.roomIdx}`}>
          {Array.from({ length: CHAIN_BILL_COUNT }, (_, bIdx) => {
            const delayMs = wIdx * 110 + bIdx * 115;
            const spreadOffsetX = (bIdx % 2 === 0 ? -1 : 1) * (bIdx * 0.55);
            const spreadOffsetY = (bIdx % 3 - 1) * 0.9;
            return (
              <div
                key={`bill_${w.roomIdx}_${bIdx}`}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: launched ? `${w.target.xPct}%` : `${HOST_ORIGIN.xPct + spreadOffsetX}%`,
                  top: launched ? `${w.target.yPct}%` : `${HOST_ORIGIN.yPct + spreadOffsetY}%`,
                  opacity: launched ? 0.96 : 0,
                  transform: launched
                    ? 'translate(-50%, -50%) scale(0.88)'
                    : 'translate(-50%, -50%) scale(0.65)',
                  transitionProperty: 'left, top, transform, opacity',
                  transitionDuration: '820ms',
                  transitionDelay: `${delayMs}ms`,
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <div className="ep-dollar-flutter" style={{ animationDelay: `${bIdx * 65}ms` }}>
                  <DollarBillNote width={44} />
                </div>
              </div>
            );
          })}

          {/* Trailing emerald payout tag gliding straight from Host to this winner */}
          <div
            className="absolute px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#092117]/96 border border-emerald-400 text-emerald-200 font-mono font-black tabular-nums text-[10px] sm:text-xs shadow-[0_0_20px_rgba(52,211,153,0.75)] whitespace-nowrap"
            style={{
              left: launched ? `${w.target.xPct}%` : `${HOST_ORIGIN.xPct}%`,
              top: launched ? `${w.target.yPct}%` : `${HOST_ORIGIN.yPct + 4}%`,
              opacity: launched ? 1 : 0,
              transform: launched
                ? 'translate(-50%, -50%) scale(0.9)'
                : 'translate(-50%, -50%) scale(1.08)',
              transitionProperty: 'left, top, transform, opacity',
              transitionDuration: '920ms',
              transitionDelay: `${wIdx * 110 + 260}ms`,
              transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            +{formatAmount(w.payoutMinor)}
          </div>
        </div>
      ))}
    </div>
  );
}

interface SwipeBallControlBarProps {
  visible: boolean;
  selectedNumber: number;
  isLocked: boolean;
  hasSwiped: boolean;
  secLeft: number | null;
  totalLockSec: number;
  canReplayDeal: boolean;
  onSwipeNumber: (nextNumber: number) => void;
  onLockNumber: () => void;
  onReplayDeal: () => void;
}

export function SwipeBallControlBar({
  visible,
  selectedNumber,
  isLocked,
  hasSwiped,
  secLeft,
  totalLockSec,
  canReplayDeal,
  onSwipeNumber,
  onLockNumber,
  onReplayDeal,
}: SwipeBallControlBarProps) {
  const dragStartXRef = useRef<number | null>(null);
  const dragAccumRef = useRef<number>(0);
  const [dragging, setDragging] = useState(false);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);

  if (!visible) return null;

  const isUrgent = !isLocked && secLeft !== null && secLeft <= 4;
  const isWarn = !isLocked && secLeft !== null && secLeft <= 7 && secLeft > 4;
  const progressPct =
    secLeft !== null && totalLockSec > 0
      ? Math.max(0, Math.min(100, (secLeft / totalLockSec) * 100))
      : isLocked
      ? 100
      : 0;

  const stepBall = (delta: number) => {
    if (isLocked || delta === 0) return;
    onSwipeNumber(wrapBallNumber(selectedNumber + delta));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLocked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartXRef.current = e.clientX;
    dragAccumRef.current = 0;
    setDragging(true);
    setDragOffsetPx(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLocked || dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    dragAccumRef.current = dx;
    const threshold = 32;
    if (Math.abs(dx) >= threshold) {
      const steps = dx > 0 ? -Math.floor(dx / threshold) : Math.floor(-dx / threshold);
      if (steps !== 0) {
        stepBall(steps);
        dragStartXRef.current = e.clientX;
        setDragOffsetPx(0);
        return;
      }
    }
    setDragOffsetPx(Math.max(-22, Math.min(22, dx * 0.65)));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current !== null && Math.abs(dragAccumRef.current) > 10 && !isLocked) {
      if (Math.abs(dragAccumRef.current) < 32) {
        stepBall(dragAccumRef.current > 0 ? -1 : 1);
      }
    }
    dragStartXRef.current = null;
    dragAccumRef.current = 0;
    setDragging(false);
    setDragOffsetPx(0);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isLocked) return;
    if (Math.abs(e.deltaY) + Math.abs(e.deltaX) > 6) {
      stepBall(e.deltaY > 0 || e.deltaX > 0 ? 1 : -1);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isLocked) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepBall(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepBall(1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onLockNumber();
    }
  };

  const prevNum = wrapBallNumber(selectedNumber - 1);
  const nextNum = wrapBallNumber(selectedNumber + 1);

  return (
    <div
      className="ep-swipe-bar relative z-40 shrink-0 w-full max-w-[560px] mx-auto rounded-2xl bg-[#0D1116]/94 backdrop-blur-md border border-[#C5912C]/65 px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-2 sm:gap-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.72)] overflow-hidden"
      role="region"
      aria-label="Pool Ball Swipe and Lock"
    >
      {/* Top hairline 15s countdown bar */}
      {!isLocked && secLeft !== null && (
        <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-white/10 overflow-hidden" aria-hidden="true">
          <div
            className="h-full transition-[width] duration-200 ease-linear"
            style={{
              width: `${progressPct}%`,
              backgroundColor: isUrgent ? '#FB7185' : isWarn ? '#FACC15' : '#34D399',
            }}
          />
        </div>
      )}

      {/* Selected pool ball + 15s countdown */}
      <div className="flex items-center gap-1.5 shrink-0">
        <PoolBall number={selectedNumber} size={42} rolling={hasSwiped && !isLocked} feltShadow={false} />
        <div className="leading-tight min-w-[36px]">
          <div className="text-[9px] font-semibold text-slate-400">Ball</div>
          <div
            className={`text-xs font-mono font-black tabular-nums ${
              isLocked
                ? 'text-emerald-300'
                : isUrgent
                ? 'text-rose-300'
                : isWarn
                ? 'text-amber-300'
                : 'text-[#FDE047]'
            }`}
          >
            {isLocked ? `#${selectedNumber}` : `${secLeft ?? totalLockSec}s`}
          </div>
        </div>
      </div>

      {/* Tactile Swipe Number Roller Button (locked completely once pressed!) */}
      <div
        role="slider"
        tabIndex={isLocked ? -1 : 0}
        aria-label={isLocked ? `Ball number ${selectedNumber} locked for this round` : 'Swipe pool ball number'}
        aria-valuemin={1}
        aria-valuemax={15}
        aria-valuenow={selectedNumber}
        aria-disabled={isLocked}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        className={`relative flex-1 min-w-0 h-[38px] sm:h-[42px] rounded-full border flex items-center justify-between px-1 touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-[#FDE047] transition-colors ${
          isLocked
            ? 'bg-emerald-950/55 border-emerald-500/45 cursor-not-allowed opacity-90'
            : dragging
            ? 'bg-[#17211C] border-[#FDE047] cursor-grabbing'
            : 'bg-[#080B0F] border-[#C5912C]/55 hover:border-[#FDE047]/80 cursor-grab'
        }`}
        title={isLocked ? `Locked #${selectedNumber} — cannot change this round` : 'Swipe left or right to choose your pool ball'}
      >
        <button
          type="button"
          disabled={isLocked}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => stepBall(-1)}
          aria-label="Previous ball number"
          className="w-7 h-7 rounded-full flex items-center justify-center text-[#FDE68A] hover:bg-white/10 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {/* Ball track showing Prev / Active / Next + Swipe / Locked cue */}
        <div
          className="flex-1 flex items-center justify-center gap-2 sm:gap-3 overflow-hidden"
          style={{
            transform: `translateX(${dragOffsetPx}px)`,
            transition: dragging ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {!isLocked && (
            <span className="opacity-45 scale-75 hidden sm:inline-flex">
              <PoolBall number={prevNum} size={26} feltShadow={false} />
            </span>
          )}
          <div className="flex items-center gap-1.5">
            <PoolBall number={selectedNumber} size={36} feltShadow={false} />
            <span className="text-[11px] sm:text-xs font-extrabold text-[#FFF7DC] whitespace-nowrap">
              {isLocked ? `Locked #${selectedNumber} · Fixed` : `Swipe #${selectedNumber}`}
            </span>
          </div>
          {!isLocked && (
            <span className="opacity-45 scale-75 hidden sm:inline-flex">
              <PoolBall number={nextNum} size={26} feltShadow={false} />
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={isLocked}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => stepBall(1)}
          aria-label="Next ball number"
          className="w-7 h-7 rounded-full flex items-center justify-center text-[#FDE68A] hover:bg-white/10 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Lock button (or Demo Re-Deal after locking in sandbox) */}
      {isLocked && canReplayDeal ? (
        <button
          type="button"
          onClick={onReplayDeal}
          className="ep-swipe-lock-btn shrink-0 min-h-[36px] sm:min-h-[40px] px-3 sm:px-3.5 rounded-full bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-95 transition-all"
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          <span>New Deal</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onLockNumber}
          disabled={isLocked}
          className={`ep-swipe-lock-btn shrink-0 min-h-[36px] sm:min-h-[40px] px-3.5 sm:px-4 rounded-full text-xs font-black flex items-center gap-1.5 whitespace-nowrap transition-all active:scale-95 ${
            isLocked
              ? 'bg-emerald-950/90 border border-emerald-400/60 text-emerald-300 cursor-not-allowed'
              : isUrgent
              ? 'bg-gradient-to-b from-rose-500 to-red-700 text-white shadow-[0_0_16px_rgba(251,113,133,0.45)] cursor-pointer hover:brightness-110'
              : 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 shadow-[0_0_14px_rgba(52,211,153,0.35)] cursor-pointer hover:brightness-105'
          }`}
        >
          {isLocked ? (
            <>
              <Check className="w-3.5 h-3.5 shrink-0 stroke-[3]" />
              <span>Locked</span>
            </>
          ) : (
            <>
              <Lock className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" />
              <span>Lock</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
