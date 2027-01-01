import { memo, type Ref } from 'react';

// Authentic glossy 3D Aramith-style billiard / pool balls (1–15 solid & striped)

export interface PoolBallMeta {
  number: number;
  label: string;
  color: string;
  shade: string;
  highlight: string;
  striped: boolean;
}

export const POOL_BALL_CATALOG: readonly PoolBallMeta[] = [
  { number: 1, label: 'Yellow', color: '#EAB308', shade: '#854D0E', highlight: '#FEF08A', striped: false },
  { number: 2, label: 'Blue', color: '#2563EB', shade: '#1E3A8A', highlight: '#93C5FD', striped: false },
  { number: 3, label: 'Red', color: '#DC2626', shade: '#7F1D1D', highlight: '#FCA5A5', striped: false },
  { number: 4, label: 'Purple', color: '#7C3AED', shade: '#4C1D95', highlight: '#DDD6FE', striped: false },
  { number: 5, label: 'Orange', color: '#EA580C', shade: '#7C2D12', highlight: '#FDBA74', striped: false },
  { number: 6, label: 'Green', color: '#16A34A', shade: '#14532D', highlight: '#86EFAC', striped: false },
  { number: 7, label: 'Maroon', color: '#881337', shade: '#4C0519', highlight: '#FDA4AF', striped: false },
  { number: 8, label: 'Eight', color: '#1E242B', shade: '#050608', highlight: '#64748B', striped: false },
  { number: 9, label: 'Yellow Stripe', color: '#EAB308', shade: '#854D0E', highlight: '#FEF08A', striped: true },
  { number: 10, label: 'Blue Stripe', color: '#2563EB', shade: '#1E3A8A', highlight: '#93C5FD', striped: true },
  { number: 11, label: 'Red Stripe', color: '#DC2626', shade: '#7F1D1D', highlight: '#FCA5A5', striped: true },
  { number: 12, label: 'Purple Stripe', color: '#7C3AED', shade: '#4C1D95', highlight: '#DDD6FE', striped: true },
  { number: 13, label: 'Orange Stripe', color: '#EA580C', shade: '#7C2D12', highlight: '#FDBA74', striped: true },
  { number: 14, label: 'Green Stripe', color: '#16A34A', shade: '#14532D', highlight: '#86EFAC', striped: true },
  { number: 15, label: 'Maroon Stripe', color: '#881337', shade: '#4C0519', highlight: '#FDA4AF', striped: true },
] as const;

export const POOL_BALL_NUMBERS = POOL_BALL_CATALOG.map((b) => b.number);

export function getPoolBallMeta(num: number): PoolBallMeta {
  const safe = ((Math.round(num) - 1) % POOL_BALL_CATALOG.length + POOL_BALL_CATALOG.length) % POOL_BALL_CATALOG.length;
  return POOL_BALL_CATALOG[safe];
}

export function wrapBallNumber(num: number): number {
  const count = POOL_BALL_CATALOG.length;
  return (((Math.round(num) - 1) % count) + count) % count + 1;
}

interface PoolBallProps {
  number?: number;
  size?: number;
  rolling?: boolean;
  rotationDeg?: number;
  feltShadow?: boolean;
  concealed?: boolean;
  robotic?: boolean;
  className?: string;
  innerRef?: Ref<HTMLDivElement>;
}

export const PoolBall = memo(function PoolBall({
  number = 1,
  size = 34,
  rolling = false,
  rotationDeg,
  feltShadow = true,
  concealed = false,
  robotic = false,
  className = '',
  innerRef,
}: PoolBallProps) {
  const isHidden = concealed;
  const meta = getPoolBallMeta(number);
  const badgeSize = Math.max(16, Math.round(size * (isHidden ? 0.56 : 0.55)));
  const fontSize = Math.max(
    10,
    Math.round(size * (isHidden ? 0.36 : meta.number >= 10 ? 0.295 : 0.355))
  );

  const innerStyle =
    rotationDeg !== undefined
      ? { transform: `rotate(${rotationDeg}deg)` }
      : undefined;

  const sphereBackground = robotic
    ? 'radial-gradient(circle at 30% 26%, #67E8F9 0%, #0E7490 22%, #132033 58%, #05080F 95%)'
    : isHidden
    ? 'radial-gradient(circle at 32% 28%, #64748B 0%, #1E293B 42%, #090D16 94%)'
    : meta.striped
    ? 'radial-gradient(circle at 32% 28%, #FFFFFF 0%, #F8F4E8 48%, #DDD5BE 78%, #ABA189 100%)'
    : `radial-gradient(circle at 32% 28%, ${meta.highlight} 0%, ${meta.color} 38%, ${meta.shade} 92%)`;

  const sphereBoxShadow = robotic
    ? 'inset 0 -4px 8px rgba(0,0,0,0.65), inset 0 2px 5px rgba(103,232,249,0.58), 0 4px 14px rgba(6,182,212,0.45)'
    : isHidden
    ? 'inset 0 -3px 6px rgba(0,0,0,0.62), inset 0 2px 3px rgba(203,213,225,0.32), 0 2px 8px rgba(0,0,0,0.65)'
    : 'inset 0 -3px 6px rgba(0,0,0,0.48), inset 0 2px 3px rgba(255,255,255,0.4), 0 2px 6px rgba(0,0,0,0.55)';

  return (
    <div
      className={`relative shrink-0 select-none ${className}`}
      style={{ width: `${size}px`, height: `${size}px` }}
      aria-label={
        robotic
          ? isHidden
            ? 'Robotic pool ball'
            : `Robotic pool ball ${meta.number}`
          : isHidden
          ? 'Hidden pool ball'
          : `Pool ball ${meta.number}`
      }
    >
      {/* Realistic soft felt contact shadow */}
      {feltShadow && (
        <div
          className="absolute left-1/2 -translate-x-1/2 rounded-full pointer-events-none"
          style={{
            width: `${Math.round(size * 0.9)}px`,
            height: `${Math.max(6, Math.round(size * 0.27))}px`,
            bottom: `${-Math.max(2, Math.round(size * 0.08))}px`,
            background: robotic
              ? 'radial-gradient(ellipse at 50% 50%, rgba(6,182,212,0.45) 0%, rgba(0,0,0,0.68) 48%, transparent 82%)'
              : 'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.28) 55%, transparent 80%)',
          }}
          aria-hidden="true"
        />
      )}

      {/* Glossy 3D sphere shell */}
      <div
        className="relative w-full h-full rounded-full overflow-hidden"
        style={{
          background: sphereBackground,
          boxShadow: sphereBoxShadow,
        }}
      >
        {/* Rotating painted layer (stripe + number medallion) */}
        <div
          ref={innerRef}
          className={`absolute inset-0 flex items-center justify-center ${
            rolling && rotationDeg === undefined ? 'ep-ball-spin' : ''
          }`}
          style={innerStyle}
        >
          {/* Classic curved horizontal stripe for balls 9–15 (only when revealed and non-robotic) */}
          {!isHidden && !robotic && meta.striped && (
            <div
              className="absolute inset-x-0 top-1/2 -translate-y-1/2"
              style={{
                height: '56%',
                background: `linear-gradient(180deg, ${meta.shade} 0%, ${meta.color} 22%, ${meta.color} 78%, ${meta.shade} 100%)`,
                boxShadow:
                  'inset 0 1px 1px rgba(255,255,255,0.35), inset 0 -1px 2px rgba(0,0,0,0.35)',
              }}
              aria-hidden="true"
            />
          )}

          {/* Sleek metallic band on robotic pool ball */}
          {robotic && (
            <div
              className="absolute inset-x-0 top-1/2 -translate-y-1/2"
              style={{
                height: '26%',
                background:
                  'linear-gradient(90deg, rgba(6,182,212,0.18) 0%, rgba(250,204,21,0.55) 50%, rgba(6,182,212,0.18) 100%)',
                borderTop: '1px solid rgba(103,232,249,0.55)',
                borderBottom: '1px solid rgba(250,204,21,0.45)',
              }}
              aria-hidden="true"
            />
          )}

          {/* Subtle gold/steel equator band on concealed participant ball */}
          {isHidden && !robotic && (
            <div
              className="absolute inset-x-0 top-1/2 -translate-y-1/2"
              style={{
                height: '18%',
                background:
                  'linear-gradient(90deg, rgba(148,163,184,0.12) 0%, rgba(234,179,8,0.32) 50%, rgba(148,163,184,0.12) 100%)',
              }}
              aria-hidden="true"
            />
          )}

          {/* Subtle equatorial curved shadow on the painted body */}
          <div
            className="absolute inset-0 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 65% 75%, rgba(0,0,0,0.34) 0%, transparent 55%)',
            }}
            aria-hidden="true"
          />

          {/* Official white circular number spot (or sealed ? mystery spot) */}
          <div
            className="relative z-10 rounded-full flex items-center justify-center font-display font-black leading-none"
            style={{
              width: `${badgeSize}px`,
              height: `${badgeSize}px`,
              fontSize: `${fontSize}px`,
              color: robotic && isHidden ? '#0E7490' : isHidden ? '#1E293B' : '#020617',
              background: robotic && isHidden
                ? 'radial-gradient(circle at 38% 34%, #FFFFFF 0%, #ECFEFF 65%, #A5F3FC 100%)'
                : 'radial-gradient(circle at 38% 34%, #FFFFFF 0%, #F4F1E8 75%, #D7CFC0 100%)',
              boxShadow: robotic && isHidden
                ? 'inset 0 -1px 2px rgba(8,145,178,0.35), 0 0 8px rgba(103,232,249,0.55)'
                : 'inset 0 -1px 1.5px rgba(0,0,0,0.22), 0 0 1px rgba(0,0,0,0.45)',
              letterSpacing: !isHidden && meta.number >= 10 ? '-0.05em' : '0',
            }}
          >
            {isHidden ? '?' : meta.number}
          </div>
        </div>

        {/* Fixed overhead studio clearcoat specular reflection (stays top-left while ball spins!) */}
        <div
          className="absolute rounded-full pointer-events-none"
          style={{
            width: '40%',
            height: '28%',
            top: '11%',
            left: '16%',
            transform: 'rotate(-26deg)',
            background:
              'radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.25) 60%, transparent 88%)',
          }}
          aria-hidden="true"
        />

        {/* Secondary subtle felt bounce rim light bottom-right */}
        <div
          className="absolute inset-0 rounded-full pointer-events-none"
          style={{
            boxShadow: robotic
              ? 'inset -2px -3px 6px rgba(0,0,0,0.52), inset 1.5px 1.5px 4px rgba(165,243,252,0.45)'
              : 'inset -2px -3px 5px rgba(0,0,0,0.42), inset 1.5px 1.5px 3px rgba(255,255,255,0.22)',
          }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
});

interface DollarBillNoteProps {
  width?: number;
  className?: string;
}

/**
 * Authentic original US $1 Federal Reserve Note image (cropped precisely from its
 * source canvas so zero white padding appears) used for Host prize payouts.
 */
export const DollarBillNote = memo(function DollarBillNote({ width = 58, className = '' }: DollarBillNoteProps) {
  // Source image /assets/aistudio/image_0b55ab1f.png is 720x720 with the bill at 707x302+6+209
  const height = Math.round(width * (302 / 707));
  return (
    <div
      className={`relative shrink-0 select-none overflow-hidden rounded-[2px] bg-[#dfe4d3] ${className}`}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        boxShadow: '0 4px 12px rgba(0,0,0,0.72), 0 0 0 0.75px rgba(212,175,55,0.48)',
      }}
      aria-hidden="true"
    >
      <img
        src="/assets/aistudio/image_0b55ab1f.png"
        alt="One Dollar Bill"
        draggable={false}
        decoding="async"
        className="absolute max-w-none pointer-events-none select-none"
        style={{
          width: `${(720 / 707) * 100}%`,
          height: `${(720 / 302) * 100}%`,
          left: `${-(6 / 707) * 100}%`,
          top: `${-(209 / 302) * 100}%`,
        }}
      />
    </div>
  );
});
