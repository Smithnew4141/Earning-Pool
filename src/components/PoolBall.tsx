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
}

export function PoolBall({
  number = 1,
  size = 34,
  rolling = false,
  rotationDeg,
  feltShadow = true,
  concealed = false,
  robotic = false,
  className = '',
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
            ? 'Robotic mystery pool ball'
            : `Robotic winning pool ball ${meta.number}`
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
          className={`absolute inset-0 flex items-center justify-center ${
            rolling && rotationDeg === undefined ? 'ep-ball-spin' : ''
          }`}
          style={innerStyle}
        >
          {/* Classic curved horizontal stripe for balls 9–15 (only when revealed) */}
          {!isHidden && meta.striped && (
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
}

interface DollarBillNoteProps {
  width?: number;
  className?: string;
}

/**
 * High-detail authentic-style US $100 dollar banknote graphic used for the
 * Host's animated money-chain payout stream to winner seat(s).
 */
export function DollarBillNote({ width = 46, className = '' }: DollarBillNoteProps) {
  const height = Math.round(width * 0.48);
  return (
    <svg
      viewBox="0 0 120 58"
      width={width}
      height={height}
      className={`shrink-0 select-none ${className}`}
      style={{
        filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.65)) drop-shadow(0 0 8px rgba(16,185,129,0.45))',
      }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="epBillPaper" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#EEF5E5" />
          <stop offset="48%" stopColor="#D7E8C9" />
          <stop offset="100%" stopColor="#B8D4A7" />
        </linearGradient>
        <linearGradient id="epBillInk" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#1E5E35" />
          <stop offset="100%" stopColor="#0E381D" />
        </linearGradient>
      </defs>

      {/* Outer crisp banknote paper edge */}
      <rect x="1" y="1" width="118" height="56" rx="4" fill="url(#epBillPaper)" stroke="#14532D" strokeWidth="1.5" />

      {/* Ornate engraved outer emerald frame */}
      <rect x="4.5" y="4.5" width="111" height="49" rx="2.5" fill="none" stroke="url(#epBillInk)" strokeWidth="2.8" />
      <rect x="8.5" y="8.5" width="103" height="41" rx="1.5" fill="none" stroke="#2F7A4A" strokeWidth="0.9" strokeDasharray="3 1.5" />

      {/* Corner rosette ovals with 100 denomination */}
      <ellipse cx="16.5" cy="14" rx="8.5" ry="5" fill="#14532D" />
      <text x="16.5" y="16.8" textAnchor="middle" fill="#EEF5E5" fontSize="8" fontWeight="900" fontFamily="Georgia, serif">100</text>

      <ellipse cx="103.5" cy="14" rx="8.5" ry="5" fill="#14532D" />
      <text x="103.5" y="16.8" textAnchor="middle" fill="#EEF5E5" fontSize="8" fontWeight="900" fontFamily="Georgia, serif">100</text>

      <ellipse cx="16.5" cy="44" rx="8.5" ry="5" fill="#14532D" />
      <text x="16.5" y="46.8" textAnchor="middle" fill="#EEF5E5" fontSize="8" fontWeight="900" fontFamily="Georgia, serif">100</text>

      <ellipse cx="103.5" cy="44" rx="8.5" ry="5" fill="#14532D" />
      <text x="103.5" y="46.8" textAnchor="middle" fill="#EEF5E5" fontSize="8" fontWeight="900" fontFamily="Georgia, serif">100</text>

      {/* Left Federal seal */}
      <circle cx="31" cy="29" r="7" fill="none" stroke="#1F6E3D" strokeWidth="1.2" strokeDasharray="1.8 1.2" />
      <text x="31" y="32" textAnchor="middle" fill="#14532D" fontSize="8.5" fontWeight="900" fontFamily="Georgia, serif">$</text>

      {/* Right green Treasury seal */}
      <circle cx="89" cy="29" r="7.2" fill="#22A152" fillOpacity="0.28" stroke="#15803D" strokeWidth="1.3" />
      <circle cx="89" cy="29" r="4.5" fill="none" stroke="#14532D" strokeWidth="0.8" />
      <text x="89" y="32" textAnchor="middle" fill="#0F4A26" fontSize="8" fontWeight="900" fontFamily="Georgia, serif">$</text>

      {/* Center engraved portrait oval */}
      <ellipse cx="60" cy="29" rx="16.5" ry="20.5" fill="#E3EED8" stroke="#14532D" strokeWidth="2.2" />
      <ellipse cx="60" cy="29" rx="13.8" ry="17.6" fill="none" stroke="#2F7A4A" strokeWidth="0.9" />
      {/* Bold classic dollar emblem inside center portrait */}
      <text x="60" y="36.5" textAnchor="middle" fill="#0F4523" fontSize="22" fontWeight="900" fontFamily="Georgia, serif">$</text>

      {/* Subtle engraved serial marks */}
      <line x1="25" y1="13" x2="40" y2="13" stroke="#15803D" strokeWidth="1.2" opacity="0.7" />
      <line x1="80" y1="45" x2="95" y2="45" stroke="#15803D" strokeWidth="1.2" opacity="0.7" />

      {/* Glossy diagonal sheen across bill */}
      <path d="M22 2 L44 2 L24 56 L6 56 Z" fill="#FFFFFF" opacity="0.22" />
    </svg>
  );
}
