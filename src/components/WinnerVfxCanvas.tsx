import { useEffect, useRef, useState } from 'react';
import celebrationGirlLeftImg from '../assets/images/celebration_girl_left.png';
import celebrationGirlRightImg from '../assets/images/celebration_girl_right.png';
import { getPoolBallMeta } from './PoolBall';

interface WinnerVfxExplosionOverlayProps {
  burstKey: number;
  ballNumber: number;
  showCelebrationGirls?: boolean;
}

let preloadedVfxAssets = false;

/**
 * Eagerly fetches and decodes celebration girl images so they render instantly
 * on mobile browsers and Android APKs the moment a win celebration starts.
 */
export function preloadWinnerVfxAssets(): void {
  if (preloadedVfxAssets || typeof window === 'undefined') return;
  preloadedVfxAssets = true;
  for (const src of [celebrationGirlLeftImg, celebrationGirlRightImg]) {
    const img = new Image();
    img.decoding = 'sync';
    img.src = src;
    if (typeof img.decode === 'function') {
      img.decode().catch(() => {});
    }
  }
}

function measureOverlayBox(el: HTMLElement | null): { w: number; h: number } {
  const rotated = Boolean(el?.closest('.mobile-landscape-force'));
  const parent = el?.offsetParent as HTMLElement | null;
  const rawW = el?.clientWidth || parent?.clientWidth || 0;
  const rawH = el?.clientHeight || parent?.clientHeight || 0;
  if (rawW >= 100 && rawH >= 100) {
    return { w: rawW, h: rawH };
  }
  const ww = typeof window !== 'undefined' ? window.innerWidth : 390;
  const wh = typeof window !== 'undefined' ? window.innerHeight : 844;
  return rotated
    ? { w: Math.max(100, wh), h: Math.max(100, ww) }
    : { w: Math.max(100, ww), h: Math.max(100, wh) };
}

function computeGirlSize(w: number, h: number): { girlW: number; girlH: number; sideInset: number } {
  const isCompact = h <= 540 || w <= 640;
  const targetH = Math.min(420, Math.max(115, Math.round(h * (isCompact ? 0.64 : 0.7))));
  const maxW = Math.max(86, Math.round(w * (isCompact ? 0.3 : 0.28)));
  const idealW = Math.round(targetH * 0.75);
  const girlW = Math.min(maxW, idealW);
  const girlH = Math.round(girlW / 0.75);
  const sideInset = Math.max(4, Math.round(w * 0.015));
  return { girlW, girlH, sideInset };
}

interface ShardParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  rot: number;
  vrot: number;
  drag: number;
  vertices: Array<{ x: number; y: number }>;
  fill: string;
  shade: string;
  highlight: string;
  isWhite: boolean;
  settled: boolean;
}

interface PyroSpark {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  width: number;
  drag: number;
  gravity: number;
  tempBias: number;
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  rot: number;
  vrot: number;
  alpha: number;
}

type PaperShape = 'curl_sheet' | 'streamer' | 'diamond' | 'star' | 'petal';

interface CelebrationPaper {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  backColor: string;
  shineColor: string;
  tilt: number;
  tiltSpeed: number;
  rot: number;
  vrot: number;
  flutterPhase: number;
  flutterFreq: number;
  flutterAmp: number;
  curlFactor: number;
  life: number;
  maxLife: number;
  terminalVy: number;
  shape: PaperShape;
}

interface BokehMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  phase: number;
  hue: 'gold' | 'cyan' | 'rose' | 'emerald';
}

interface LightningBolt {
  points: Array<{ x: number; y: number }>;
  branches: Array<Array<{ x: number; y: number }>>;
  color: string;
  glow: string;
  bornAt: number;
  duration: number;
  width: number;
}

// Vibrant luxury celebration color-paper palette (rich satin, tissue & metallic foil hues)
const CELEBRATION_PAPER_PALETTE: Array<{ color: string; backColor: string; shine: string }> = [
  { color: '#FACC15', backColor: '#CA8A04', shine: '#FFFBEB' }, // 24k Imperial Gold
  { color: '#F43F5E', backColor: '#BE123C', shine: '#FFE4E6' }, // Ruby Rose
  { color: '#10B981', backColor: '#047857', shine: '#D1FAE5' }, // Royal Emerald
  { color: '#38BDF8', backColor: '#0369A1', shine: '#E0F2FE' }, // Sapphire Sky
  { color: '#A855F7', backColor: '#7E22CE', shine: '#F3E8FF' }, // Orchid Violet
  { color: '#FB923C', backColor: '#C2410C', shine: '#FFEDD5' }, // Festive Tangerine
  { color: '#F472B6', backColor: '#DB2777', shine: '#FCE7F3' }, // Celebration Pink
  { color: '#2DD4BF', backColor: '#0F766E', shine: '#CCFBF1' }, // Turquoise Foil
  { color: '#E2E8F0', backColor: '#94A3B8', shine: '#FFFFFF' }, // Mirror Silver
  { color: '#FEF3C7', backColor: '#FDE68A', shine: '#FFFFFF' }, // Champagne Ivory
];

const BOKEH_COLORS: Record<BokehMote['hue'], [string, string]> = {
  gold: ['rgba(255, 248, 210, ', 'rgba(250, 204, 21, '],
  cyan: ['rgba(224, 242, 254, ', 'rgba(56, 189, 248, '],
  rose: ['rgba(255, 228, 230, ', 'rgba(244, 63, 94, '],
  emerald: ['rgba(209, 250, 229, ', 'rgba(52, 211, 153, '],
};

function makeFracturedShard(radius: number): Array<{ x: number; y: number }> {
  const sides = 5 + Math.floor(Math.random() * 2);
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < sides; i++) {
    const a = (Math.PI * 2 * i) / sides + (Math.random() - 0.5) * 0.42;
    const r = radius * (0.56 + Math.random() * 0.5);
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return pts;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

function sparkColorAt(lifeRatio: number, bias: number): string {
  const heat = Math.max(0, 1 - lifeRatio + bias * 0.12);
  if (heat > 0.78) return '#FFFDF2';
  if (heat > 0.54) return '#FDE68A';
  if (heat > 0.3) return '#F59E0B';
  return '#B45309';
}

function buildJaggedPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  segments: number,
  spread: number
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [{ x: x1, y: y1 }];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI);
    const offset = (Math.random() - 0.5) * 2 * spread * envelope;
    pts.push({
      x: x1 + dx * t + nx * offset,
      y: y1 + dy * t + ny * offset,
    });
  }
  pts.push({ x: x2, y: y2 });
  return pts;
}

function createLuxuryLightningBolt(
  cx: number,
  cy: number,
  angle: number,
  reach: number,
  bornAt: number,
  tone: 'gold' | 'diamond' | 'emerald'
): LightningBolt {
  const tx = cx + Math.cos(angle) * reach;
  const ty = cy + Math.sin(angle) * reach;
  const main = buildJaggedPath(cx, cy, tx, ty, 9, reach * 0.16);
  const branches: Array<Array<{ x: number; y: number }>> = [];
  for (let b = 0; b < 2; b++) {
    const forkIdx = 2 + Math.floor(Math.random() * 5);
    const origin = main[Math.min(main.length - 2, forkIdx)];
    const bAngle = angle + (b === 0 ? 1 : -1) * (0.35 + Math.random() * 0.45);
    const bLen = reach * (0.28 + Math.random() * 0.25);
    branches.push(
      buildJaggedPath(
        origin.x,
        origin.y,
        origin.x + Math.cos(bAngle) * bLen,
        origin.y + Math.sin(bAngle) * bLen,
        5,
        bLen * 0.18
      )
    );
  }
  const palette =
    tone === 'diamond'
      ? { color: '#E0F2FE', glow: '#38BDF8' }
      : tone === 'emerald'
      ? { color: '#D1FAE5', glow: '#34D399' }
      : { color: '#FEF9C3', glow: '#F59E0B' };
  return {
    points: main,
    branches,
    color: palette.color,
    glow: palette.glow,
    bornAt,
    duration: 0.24 + Math.random() * 0.16,
    width: 1.6 + Math.random() * 1.4,
  };
}

function strokeBoltPath(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.stroke();
}

/**
 * Gorgeous luxury royal gala winner celebration VFX engine.
 * Combines concentric golden pyrotechnic blast, shimmering diamond-gold lightning arcs,
 * sweeping prismatic stage spotlights, anamorphic chandelier starburst flares, ballistic
 * pool-ball fragments with contact shadows, multi-shape curled/streamer celebration color
 * papers, and celebratory hosts framing the board with clean margins.
 */
export function WinnerVfxExplosionOverlay({
  burstKey,
  ballNumber,
  showCelebrationGirls = true,
}: WinnerVfxExplosionOverlayProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const meta = getPoolBallMeta(ballNumber || 1);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>(() =>
    measureOverlayBox(null)
  );

  useEffect(() => {
    preloadWinnerVfxAssets();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 390;
    let height = 390;
    let cx = 195;
    let cy = 195;
    let diag = 550;
    let maxDim = 390;
    let dpr = 1;

    const applyResize = () => {
      const box = measureOverlayBox(wrap);
      width = box.w;
      height = box.h;
      cx = width * 0.5;
      cy = height * 0.5;
      diag = Math.max(100, Math.hypot(width, height));
      maxDim = Math.max(100, Math.max(width, height));
      dpr = Math.min(window.devicePixelRatio || 1, Math.min(width, height) <= 540 ? 1.5 : 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      setBoxSize((prev) => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
    };
    applyResize();

    const isCompact = Math.min(width, height) <= 560;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(applyResize) : null;
    ro?.observe(wrap);
    window.addEventListener('resize', applyResize);
    window.addEventListener('orientationchange', applyResize);

    // 1) Realistic ballistic phenolic-resin pool ball fragments with pseudo-3D height & bounce
    const shards: ShardParticle[] = [];
    const shardCount = isCompact ? 28 : 44;
    for (let i = 0; i < shardCount; i++) {
      const angle = (Math.PI * 2 * i) / shardCount + (Math.random() - 0.5) * 0.34;
      const ring = i % 3 === 0 ? 0.4 : i % 3 === 1 ? 0.74 : 1.06;
      const speedX = (0.34 + Math.random() * 0.54) * width * ring;
      const speedY = (0.3 + Math.random() * 0.5) * height * ring;
      const isWhite = i % 5 === 0 || (meta.striped && i % 3 === 0);
      shards.push({
        x: cx + (Math.random() - 0.5) * 14,
        y: cy + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * speedX * 2.1,
        vy: Math.sin(angle) * speedY * 2.1,
        z: 18 + Math.random() * 44,
        vz: 140 + Math.random() * 240,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() > 0.5 ? 1 : -1) * (4.5 + Math.random() * 12),
        drag: 0.905 + Math.random() * 0.032,
        vertices: makeFracturedShard(isCompact ? 6.5 + Math.random() * 9 : 8.5 + Math.random() * 12),
        fill: isWhite ? '#F5F1E6' : meta.color,
        shade: isWhite ? '#B8BEC6' : meta.shade,
        highlight: isWhite ? '#FFFFFF' : meta.highlight,
        isWhite,
        settled: false,
      });
    }

    // 2) Realistic incandescent pyrotechnic gold/titanium spark shower
    const sparks: PyroSpark[] = [];
    const sparkCount = isCompact ? 80 : 135;
    for (let i = 0; i < sparkCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.24 + Math.random() * 0.88) * maxDim;
      sparks.push({
        x: cx,
        y: cy,
        prevX: cx,
        prevY: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        life: 0,
        maxLife: 0.65 + Math.random() * 1.15,
        width: 1.1 + Math.random() * 2.5,
        drag: 0.945 + Math.random() * 0.025,
        gravity: 340 + Math.random() * 280,
        tempBias: (Math.random() - 0.5) * 0.6,
      });
    }

    // 3) Soft volumetric blast smoke / vapor plumes expanding & rising naturally
    const smokePuffs: SmokePuff[] = [];
    const smokeCount = isCompact ? 14 : 22;
    for (let i = 0; i < smokeCount; i++) {
      const angle = (Math.PI * 2 * i) / smokeCount + (Math.random() - 0.5) * 0.45;
      const spd = (0.06 + Math.random() * 0.24) * Math.min(width, height);
      const startR = (isCompact ? 18 : 26) + Math.random() * (isCompact ? 22 : 34);
      smokePuffs.push({
        x: cx + Math.cos(angle) * 14,
        y: cy + Math.sin(angle) * 14,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 22 - Math.random() * 28,
        radius: startR,
        maxRadius: startR * (2.4 + Math.random() * 1.6),
        life: -Math.random() * 0.08,
        maxLife: 1.6 + Math.random() * 1.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.65,
        alpha: 0.16 + Math.random() * 0.14,
      });
    }

    // 4) Gorgeous multi-hue lens bokeh motes illuminated by prismatic stage lights
    const hues: BokehMote['hue'][] = ['gold', 'gold', 'cyan', 'rose', 'emerald'];
    const bokehMotes: BokehMote[] = [];
    const bokehCount = isCompact ? 28 : 48;
    for (let i = 0; i < bokehCount; i++) {
      bokehMotes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 24,
        vy: -16 - Math.random() * 36,
        size: 3 + Math.random() * (isCompact ? 7 : 9.5),
        life: -Math.random() * 0.5,
        maxLife: 3.6 + Math.random() * 2.4,
        phase: Math.random() * Math.PI * 2,
        hue: hues[Math.floor(Math.random() * hues.length)],
      });
    }

    // 5) Scheduled gorgeous harmonic lightning arcs radiating during blast & celebration pulses
    const bolts: LightningBolt[] = [];
    const tones: Array<'gold' | 'diamond' | 'emerald'> = ['gold', 'diamond', 'gold', 'emerald'];
    const scheduleWave = (waveTime: number, count: number, reachScale: number) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
        const reach = Math.min(width, height) * (reachScale + Math.random() * 0.24);
        bolts.push(
          createLuxuryLightningBolt(cx, cy, angle, reach, waveTime + Math.random() * 0.08, tones[i % tones.length])
        );
      }
    };
    scheduleWave(0.02, isCompact ? 6 : 8, 0.34);
    scheduleWave(0.32, isCompact ? 4 : 6, 0.28);
    if (showCelebrationGirls) {
      scheduleWave(0.85, isCompact ? 4 : 5, 0.25);
      scheduleWave(1.6, isCompact ? 4 : 5, 0.22);
    }

    // 6) Upgraded multi-shape vibrant celebration color papers (curled sheets, streamers, diamonds, stars & petals)
    const papers: CelebrationPaper[] = [];
    const shapes: PaperShape[] = ['curl_sheet', 'curl_sheet', 'streamer', 'diamond', 'star', 'petal'];
    const pickShape = (): PaperShape => shapes[Math.floor(Math.random() * shapes.length)];

    if (showCelebrationGirls) {
      const pushPaper = (ox: number, oy: number, vx: number, vy: number, baseDelay: number) => {
        const shape = pickShape();
        const pal = CELEBRATION_PAPER_PALETTE[Math.floor(Math.random() * CELEBRATION_PAPER_PALETTE.length)];
        const isStreamer = shape === 'streamer';
        const sScale = isCompact ? 0.85 : 1;
        papers.push({
          x: ox + (Math.random() - 0.5) * 28,
          y: oy + (Math.random() - 0.5) * 20,
          vx,
          vy,
          w: (isStreamer ? 3.5 + Math.random() * 2.5 : shape === 'curl_sheet' ? 9 + Math.random() * 6 : 8 + Math.random() * 5) * sScale,
          h: (isStreamer ? 24 + Math.random() * 16 : shape === 'curl_sheet' ? 12 + Math.random() * 7 : 8 + Math.random() * 5) * sScale,
          color: pal.color,
          backColor: pal.backColor,
          shineColor: pal.shine,
          tilt: Math.random() * Math.PI * 2,
          tiltSpeed: 3.4 + Math.random() * 6.8,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() > 0.5 ? 1 : -1) * (1.8 + Math.random() * 4.8),
          flutterPhase: Math.random() * Math.PI * 2,
          flutterFreq: 2.8 + Math.random() * 3.1,
          flutterAmp: isStreamer ? 44 + Math.random() * 46 : 30 + Math.random() * 42,
          curlFactor: 0.35 + Math.random() * 0.55,
          life: -baseDelay - Math.random() * 0.36,
          maxLife: 4.1 + Math.random() * 2.1,
          terminalVy: isStreamer ? 105 + Math.random() * 50 : 82 + Math.random() * 48,
          shape,
        });
      };

      const launchSideCannon = (ox: number, oy: number, dir: 1 | -1, count: number, baseDelay: number) => {
        for (let i = 0; i < count; i++) {
          const launchAngle =
            dir === 1
              ? -Math.PI * 0.14 - Math.random() * Math.PI * 0.36
              : -Math.PI * 0.86 + Math.random() * Math.PI * 0.36;
          const speed = (0.3 + Math.random() * 0.56) * maxDim;
          pushPaper(ox, oy, Math.cos(launchAngle) * speed, Math.sin(launchAngle) * speed, baseDelay);
        }
      };

      const leftHandX = Math.min(width * 0.17, 190);
      const rightHandX = width - Math.min(width * 0.17, 190);
      const handY = height * 0.54;
      launchSideCannon(leftHandX, handY, 1, isCompact ? 42 : 64, 0.34);
      launchSideCannon(rightHandX, handY, -1, isCompact ? 42 : 64, 0.38);
      launchSideCannon(leftHandX + 18, handY - 26, 1, isCompact ? 26 : 38, 1.25);
      launchSideCannon(rightHandX - 18, handY - 26, -1, isCompact ? 26 : 38, 1.32);

      // Lush full-screen overhead color-paper shower floating down gracefully
      const rainCount = isCompact ? 44 : 66;
      for (let i = 0; i < rainCount; i++) {
        const ox = Math.random() * width;
        const oy = -24 - Math.random() * 70;
        pushPaper(ox, oy, (Math.random() - 0.5) * 90, 65 + Math.random() * 140, 0.18 + Math.random() * 1.9);
      }
    }

    let rafId = 0;
    const startTs = performance.now();
    let prevTs = startTs;
    const TOTAL_DURATION = 6.2;

    const frame = (now: number) => {
      const elapsed = (now - startTs) / 1000;
      const dt = Math.min(0.045, Math.max(0.001, (now - prevTs) / 1000));
      prevTs = now;

      ctx.clearRect(0, 0, width, height);

      // A) Gorgeous Royal Gala Prismatic Stage Lighting Rig & Sweeping Volumetric God-Rays
      if (elapsed < TOTAL_DURATION) {
        const spotAlpha =
          elapsed < 0.65
            ? easeOutCubic(elapsed / 0.65)
            : elapsed < 4.7
            ? 1
            : Math.max(0, 1 - (elapsed - 4.7) / 1.5);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Soft glowing horizon wash uniting the celebration hosts & board
        const horizon = ctx.createRadialGradient(cx, height * 0.96, 0, cx, height * 0.96, maxDim * 0.65);
        horizon.addColorStop(0, `rgba(250, 204, 21, ${0.18 * spotAlpha})`);
        horizon.addColorStop(0.45, `rgba(16, 185, 129, ${0.11 * spotAlpha})`);
        horizon.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = horizon;
        ctx.fillRect(0, 0, width, height);

        if (showCelebrationGirls) {
          const rays: Array<{
            ox: number;
            spreadTop: number;
            targetX: number;
            spreadBot: number;
            sweepAmp: number;
            freq: number;
            phase: number;
            colorTop: string;
            colorMid: string;
          }> = [
            {
              ox: -20,
              spreadTop: width * 0.13,
              targetX: width * 0.36,
              spreadBot: width * 0.24,
              sweepAmp: width * 0.09,
              freq: 0.9,
              phase: 0,
              colorTop: `rgba(255, 241, 184, ${0.24 * spotAlpha})`,
              colorMid: `rgba(250, 204, 21, ${0.11 * spotAlpha})`,
            },
            {
              ox: width + 20,
              spreadTop: -width * 0.13,
              targetX: width * 0.64,
              spreadBot: -width * 0.24,
              sweepAmp: -width * 0.09,
              freq: 0.86,
              phase: 0.7,
              colorTop: `rgba(255, 241, 184, ${0.24 * spotAlpha})`,
              colorMid: `rgba(250, 204, 21, ${0.11 * spotAlpha})`,
            },
            {
              ox: width * 0.18,
              spreadTop: width * 0.09,
              targetX: width * 0.56,
              spreadBot: width * 0.2,
              sweepAmp: width * 0.07,
              freq: 1.15,
              phase: 1.4,
              colorTop: `rgba(186, 230, 253, ${0.16 * spotAlpha})`,
              colorMid: `rgba(56, 189, 248, ${0.07 * spotAlpha})`,
            },
            {
              ox: width * 0.82,
              spreadTop: -width * 0.09,
              targetX: width * 0.44,
              spreadBot: -width * 0.2,
              sweepAmp: -width * 0.07,
              freq: 1.08,
              phase: 2.1,
              colorTop: `rgba(254, 205, 211, ${0.16 * spotAlpha})`,
              colorMid: `rgba(244, 63, 94, ${0.065 * spotAlpha})`,
            },
            {
              ox: width * 0.5,
              spreadTop: width * 0.1,
              targetX: width * 0.5,
              spreadBot: width * 0.34,
              sweepAmp: width * 0.05,
              freq: 0.65,
              phase: 0.2,
              colorTop: `rgba(209, 250, 229, ${0.18 * spotAlpha})`,
              colorMid: `rgba(16, 185, 129, ${0.08 * spotAlpha})`,
            },
          ];

          for (const ray of rays) {
            const sweep = Math.sin(elapsed * ray.freq + ray.phase) * ray.sweepAmp;
            const g = ctx.createLinearGradient(ray.ox, 0, ray.targetX + sweep, height * 0.96);
            g.addColorStop(0, ray.colorTop);
            g.addColorStop(0.55, ray.colorMid);
            g.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(ray.ox - Math.abs(ray.spreadTop) * 0.5, 0);
            ctx.lineTo(ray.ox + Math.abs(ray.spreadTop) * 0.5, 0);
            ctx.lineTo(ray.targetX + sweep + Math.abs(ray.spreadBot) * 0.55, height);
            ctx.lineTo(ray.targetX + sweep - Math.abs(ray.spreadBot) * 0.55, height);
            ctx.closePath();
            ctx.fill();
          }

          // Top truss jewel lights shimmering along the upper edge
          const lightCount = 9;
          for (let i = 0; i < lightCount; i++) {
            const lx = ((i + 0.5) / lightCount) * width;
            const pulse = 0.55 + 0.45 * Math.sin(elapsed * 5.2 + i * 1.15);
            const r = 18 + pulse * 26;
            const lg = ctx.createRadialGradient(lx, 6, 0, lx, 6, r);
            const col =
              i % 3 === 0
                ? `rgba(254, 240, 138, ${0.42 * spotAlpha * pulse})`
                : i % 3 === 1
                ? `rgba(125, 211, 252, ${0.34 * spotAlpha * pulse})`
                : `rgba(251, 113, 133, ${0.32 * spotAlpha * pulse})`;
            lg.addColorStop(0, `rgba(255, 255, 255, ${0.65 * spotAlpha * pulse})`);
            lg.addColorStop(0.35, col);
            lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = lg;
            ctx.beginPath();
            ctx.arc(lx, 6, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Rotating soft anamorphic chandelier starburst flare behind winner ball
        if (elapsed < 4.8) {
          const flareAlpha =
            elapsed < 0.25
              ? elapsed / 0.25
              : elapsed < 3.4
              ? 0.65 + 0.25 * Math.sin(elapsed * 3.8)
              : Math.max(0, (1 - (elapsed - 3.4) / 1.4) * 0.7);
          const spokeLen = Math.min(width, height) * (0.28 + 0.08 * Math.sin(elapsed * 2.4));
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(elapsed * 0.28);
          for (let s = 0; s < 6; s++) {
            ctx.rotate(Math.PI / 6);
            const sg = ctx.createLinearGradient(-spokeLen, 0, spokeLen, 0);
            sg.addColorStop(0, 'rgba(255, 255, 255, 0)');
            sg.addColorStop(0.5, s % 2 === 0 ? `rgba(255, 248, 214, ${0.26 * flareAlpha})` : `rgba(186, 230, 253, ${0.18 * flareAlpha})`);
            sg.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = sg;
            ctx.fillRect(-spokeLen, -2.5, spokeLen * 2, 5);
          }
          ctx.restore();
        }

        ctx.restore();
      }

      // B) Dramatic fiery concentric pyrotechnic bombing burst (white-hot core -> molten gold -> ember crimson)
      if (elapsed < 0.92) {
        const p = elapsed / 0.92;
        const a = p < 0.07 ? p / 0.07 : Math.pow(1 - (p - 0.07) / 0.93, 2.05);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        const flash = ctx.createRadialGradient(cx, cy, 0, cx, cy, diag * (0.48 + easeOutCubic(p) * 0.44));
        flash.addColorStop(0, `rgba(255, 254, 240, ${0.98 * a})`);
        flash.addColorStop(0.22, `rgba(254, 215, 102, ${0.8 * a})`);
        flash.addColorStop(0.48, `rgba(249, 115, 22, ${0.42 * a})`);
        flash.addColorStop(0.76, `rgba(185, 28, 28, ${0.15 * a})`);
        flash.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = flash;
        ctx.fillRect(0, 0, width, height);

        const coreR = Math.min(width, height) * (0.06 + easeOutCubic(p) * 0.46);
        const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
        core.addColorStop(0, `rgba(255, 255, 255, ${a})`);
        core.addColorStop(0.32, `rgba(255, 232, 133, ${0.9 * a})`);
        core.addColorStop(0.62, `rgba(234, 88, 12, ${0.55 * a})`);
        core.addColorStop(1, 'rgba(127, 29, 29, 0)');
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      // C) Dual concentric high-pressure bomb shockwave rings expanding across the screen
      const shockDefs = [
        { delay: 0, dur: 0.72, lw: 24, color: 'rgba(255, 246, 212, ', glow: 'rgba(251, 191, 36, 0.78)', max: 0.58 },
        { delay: 0.09, dur: 0.88, lw: 11, color: 'rgba(186, 230, 253, ', glow: 'rgba(56, 189, 248, 0.65)', max: 0.68 },
      ];
      for (const sh of shockDefs) {
        const local = elapsed - sh.delay;
        if (local <= 0 || local >= sh.dur) continue;
        const t = local / sh.dur;
        const r = diag * (0.025 + easeOutCubic(t) * sh.max);
        const a = Math.pow(1 - t, 1.75) * 0.72;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `${sh.color}${a})`;
        ctx.lineWidth = Math.max(1.5, sh.lw * (1 - t * 0.85));
        if (!isCompact) {
          ctx.shadowColor = sh.glow;
          ctx.shadowBlur = 22;
        }
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // C2) Gorgeous shimmering diamond-gold harmonic lightning arcs radiating outward
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const bolt of bolts) {
        const local = elapsed - bolt.bornAt;
        if (local < 0 || local > bolt.duration) continue;
        const lt = local / bolt.duration;
        const flicker = Math.sin(local * 75) > -0.35 ? 1 : 0.45;
        const a = Math.pow(1 - lt, 1.35) * flicker;

        // Wide radiant colored halo (uses cheap additive line width on mobile instead of slow shadowBlur)
        ctx.strokeStyle = bolt.glow;
        if (!isCompact) {
          ctx.shadowColor = bolt.glow;
          ctx.shadowBlur = 16;
        }
        ctx.lineWidth = bolt.width * (isCompact ? 4.2 : 3.4) * (1 - lt * 0.4);
        ctx.globalAlpha = a * 0.55;
        strokeBoltPath(ctx, bolt.points);
        for (const br of bolt.branches) strokeBoltPath(ctx, br);

        // Luminous white-hot inner filament
        ctx.strokeStyle = bolt.color;
        if (!isCompact) {
          ctx.shadowBlur = 8;
        }
        ctx.lineWidth = Math.max(0.8, bolt.width * (1 - lt * 0.35));
        ctx.globalAlpha = a * 0.96;
        strokeBoltPath(ctx, bolt.points);
        for (const br of bolt.branches) {
          ctx.lineWidth = Math.max(0.6, bolt.width * 0.65);
          strokeBoltPath(ctx, br);
        }
      }
      ctx.restore();

      // D) Rolling amber-lit bomb smoke plumes curling outward & rising softly
      for (const puff of smokePuffs) {
        puff.life += dt;
        if (puff.life <= 0 || puff.life >= puff.maxLife) continue;
        const t = puff.life / puff.maxLife;
        puff.x += puff.vx * dt;
        puff.y += puff.vy * dt;
        puff.vx *= Math.pow(0.935, dt * 60);
        puff.vy *= Math.pow(0.955, dt * 60);
        puff.vy -= 12 * dt;
        puff.radius = puff.radius + (puff.maxRadius - puff.radius) * Math.min(1, dt * 2.25);
        puff.rot += puff.vrot * dt;

        const env = t < 0.12 ? t / 0.12 : Math.pow(1 - (t - 0.12) / 0.88, 1.5);
        const alpha = puff.alpha * env;
        if (alpha <= 0.004) continue;

        const g = ctx.createRadialGradient(puff.x, puff.y, puff.radius * 0.08, puff.x, puff.y, puff.radius);
        const fireMix = Math.max(0, 1 - t * 2.4);
        const rC = Math.round(135 + fireMix * 120);
        const gC = Math.round(125 + fireMix * 70);
        const bC = Math.round(115 - fireMix * 45);
        g.addColorStop(0, `rgba(${rC}, ${gC}, ${bC}, ${alpha * 0.85})`);
        g.addColorStop(0.5, `rgba(92, 82, 74, ${alpha * 0.45})`);
        g.addColorStop(1, 'rgba(38, 34, 32, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(puff.x, puff.y, puff.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // E) Ballistic phenolic-resin pool-ball fragments with realistic 3D drop height, bounce & shadow
      const fadeStart = 4.1;
      const shardFade =
        elapsed <= fadeStart ? 1 : Math.max(0, 1 - (elapsed - fadeStart) / (TOTAL_DURATION - fadeStart));

      for (const s of shards) {
        if (!s.settled) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vx *= Math.pow(s.drag, dt * 60);
          s.vy *= Math.pow(s.drag, dt * 60);
          s.rot += s.vrot * dt;
          s.vrot *= Math.pow(0.89, dt * 60);

          s.vz -= 780 * dt;
          s.z += s.vz * dt;
          if (s.z <= 0) {
            s.z = 0;
            if (Math.abs(s.vz) > 45) {
              s.vz = -s.vz * 0.34;
              s.vx *= 0.72;
              s.vy *= 0.72;
              s.vrot *= 0.65;
            } else {
              s.vz = 0;
            }
          }

          const pad = 20;
          if (s.x < pad) {
            s.x = pad;
            s.vx = Math.abs(s.vx) * 0.38;
          } else if (s.x > width - pad) {
            s.x = width - pad;
            s.vx = -Math.abs(s.vx) * 0.38;
          }
          if (s.y < pad) {
            s.y = pad;
            s.vy = Math.abs(s.vy) * 0.38;
          } else if (s.y > height - pad) {
            s.y = height - pad;
            s.vy = -Math.abs(s.vy) * 0.38;
          }

          if (elapsed > 0.9 && s.z === 0 && Math.hypot(s.vx, s.vy) < 15) {
            s.settled = true;
          }
        }

        if (shardFade <= 0.01) continue;
        const elevScale = 1 + Math.min(0.42, s.z / 240);
        const shadowOffset = 2 + Math.min(18, s.z * 0.24);
        const shadowAlpha = Math.max(0.14, 0.52 - s.z * 0.004) * shardFade;

        ctx.save();
        ctx.translate(s.x + shadowOffset * 0.55, s.y + shadowOffset);
        ctx.rotate(s.rot);
        ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
        ctx.beginPath();
        s.vertices.forEach((v, idx) => {
          if (idx === 0) ctx.moveTo(v.x, v.y);
          else ctx.lineTo(v.x, v.y);
        });
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(s.x, s.y - s.z * 0.16);
        ctx.rotate(s.rot);
        ctx.scale(elevScale, elevScale);
        ctx.globalAlpha = shardFade;

        ctx.fillStyle = s.shade;
        ctx.beginPath();
        s.vertices.forEach((v, idx) => {
          if (idx === 0) ctx.moveTo(v.x + 1.1, v.y + 1.9);
          else ctx.lineTo(v.x + 1.1, v.y + 1.9);
        });
        ctx.closePath();
        ctx.fill();

        const grad = ctx.createLinearGradient(-11, -11, 11, 11);
        grad.addColorStop(0, s.highlight);
        grad.addColorStop(0.38, s.fill);
        grad.addColorStop(1, s.shade);
        ctx.fillStyle = grad;
        ctx.strokeStyle = s.isWhite ? 'rgba(255,255,255,0.75)' : 'rgba(255,252,240,0.45)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        s.vertices.forEach((v, idx) => {
          if (idx === 0) ctx.moveTo(v.x, v.y);
          else ctx.lineTo(v.x, v.y);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
        ctx.beginPath();
        ctx.scale(0.45, 0.45);
        s.vertices.forEach((v, idx) => {
          if (idx === 0) ctx.moveTo(v.x - 4, v.y - 4);
          else ctx.lineTo(v.x - 4, v.y - 4);
        });
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }

      // F) Parabolic incandescent gold pyrotechnic sparks with motion-blur tails
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const sp of sparks) {
        sp.life += dt;
        if (sp.life >= sp.maxLife) continue;
        sp.prevX = sp.x;
        sp.prevY = sp.y;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= Math.pow(sp.drag, dt * 60);
        sp.vy *= Math.pow(sp.drag, dt * 60);
        sp.vy += sp.gravity * dt;

        const lr = sp.life / sp.maxLife;
        const alpha = Math.pow(1 - lr, 1.45);
        const col = sparkColorAt(lr, sp.tempBias);
        if (isCompact) {
          // Fast two-pass additive glow stroke for smooth 60fps on Android APKs & mobile browsers
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.38)';
          ctx.lineWidth = Math.max(1.8, sp.width * 2.1 * (1 - lr * 0.45));
          ctx.globalAlpha = alpha * 0.65;
          ctx.beginPath();
          ctx.moveTo(sp.prevX, sp.prevY);
          ctx.lineTo(sp.x, sp.y);
          ctx.stroke();
        } else {
          ctx.shadowColor = '#F59E0B';
          ctx.shadowBlur = 7;
        }
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(0.7, sp.width * (1 - lr * 0.5));
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.moveTo(sp.prevX, sp.prevY);
        ctx.lineTo(sp.x, sp.y);
        ctx.stroke();
      }
      ctx.restore();

      // G) Gorgeous drifting prismatic lens bokeh motes catching the gala lighting rig
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const m of bokehMotes) {
        m.life += dt;
        if (m.life <= 0 || m.life >= m.maxLife) continue;
        m.x += (m.vx + Math.sin(elapsed * 1.4 + m.phase) * 14) * dt;
        m.y += m.vy * dt;
        const env = Math.sin((m.life / m.maxLife) * Math.PI);
        const a = env * 0.4;
        const [c0, c1] = BOKEH_COLORS[m.hue];
        const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.size);
        g.addColorStop(0, `${c0}${a})`);
        g.addColorStop(0.55, `${c1}${a * 0.48})`);
        g.addColorStop(1, `${c1}0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // H) Upgraded vibrant multi-shape celebration color papers (curled sheets, curly streamers, diamonds, stars & petals)
      for (const p of papers) {
        p.life += dt;
        if (p.life <= 0 || p.life >= p.maxLife) continue;
        const flutter = Math.sin(elapsed * p.flutterFreq + p.flutterPhase) * p.flutterAmp;
        p.x += (p.vx + flutter) * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.955, dt * 60);
        p.vy += 400 * dt;
        if (p.vy > p.terminalVy) {
          p.vy += (p.terminalVy - p.vy) * Math.min(1, dt * 5.0);
        }
        p.tilt += p.tiltSpeed * dt;
        p.rot += p.vrot * dt;

        const t = p.life / p.maxLife;
        const alpha = t < 0.8 ? 1 : Math.max(0, 1 - (t - 0.8) / 0.2);
        const cosTilt = Math.cos(p.tilt);
        const glint = Math.pow(Math.abs(Math.sin(p.tilt)), 7);
        const activeFill = glint > 0.7 ? p.shineColor : cosTilt >= 0 ? p.color : p.backColor;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = alpha;

        if (p.shape === 'streamer') {
          // Graceful waving curly serpentine ribbon
          const wave = Math.sin(elapsed * 7 + p.flutterPhase) * (p.w * 1.45);
          ctx.lineCap = 'round';
          // Subtle paper drop shadow
          ctx.strokeStyle = 'rgba(0,0,0,0.22)';
          ctx.lineWidth = p.w;
          ctx.beginPath();
          ctx.moveTo(1.5, -p.h * 0.5 + 2);
          ctx.quadraticCurveTo(wave + 1.5, -p.h * 0.12 + 2, -wave * 0.65 + 1.5, p.h * 0.2 + 2);
          ctx.quadraticCurveTo(wave * 0.7 + 1.5, p.h * 0.38 + 2, 1.5, p.h * 0.5 + 2);
          ctx.stroke();
          // Main colorful ribbon body
          ctx.strokeStyle = activeFill;
          ctx.lineWidth = p.w * 0.9;
          ctx.beginPath();
          ctx.moveTo(0, -p.h * 0.5);
          ctx.quadraticCurveTo(wave, -p.h * 0.12, -wave * 0.65, p.h * 0.2);
          ctx.quadraticCurveTo(wave * 0.7, p.h * 0.38, 0, p.h * 0.5);
          ctx.stroke();
        } else {
          ctx.scale(1, Math.max(0.18, Math.abs(cosTilt)));
          const hw = p.w * 0.5;
          const hh = p.h * 0.5;

          const drawShape = (ox: number, oy: number) => {
            ctx.beginPath();
            if (p.shape === 'curl_sheet') {
              // Curled tissue/foil paper slip bending gracefully in the wind
              const curl = p.curlFactor * p.w * 0.42 * Math.sin(p.tilt);
              ctx.moveTo(-hw + ox, -hh + oy);
              ctx.quadraticCurveTo(ox, -hh + curl + oy, hw + ox, -hh + oy);
              ctx.quadraticCurveTo(hw + curl * 0.5 + ox, oy, hw + ox, hh + oy);
              ctx.quadraticCurveTo(ox, hh - curl + oy, -hw + ox, hh + oy);
              ctx.quadraticCurveTo(-hw - curl * 0.5 + ox, oy, -hw + ox, -hh + oy);
            } else if (p.shape === 'diamond') {
              ctx.moveTo(ox, -hh * 1.15 + oy);
              ctx.lineTo(hw * 0.95 + ox, oy);
              ctx.lineTo(ox, hh * 1.15 + oy);
              ctx.lineTo(-hw * 0.95 + ox, oy);
            } else if (p.shape === 'star') {
              const outer = hw * 1.15;
              const inner = hw * 0.42;
              for (let k = 0; k < 8; k++) {
                const rad = k % 2 === 0 ? outer : inner;
                const ang = (Math.PI * k) / 4;
                const px = Math.cos(ang) * rad + ox;
                const py = Math.sin(ang) * rad + oy;
                if (k === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
            } else {
              // Rounded soft celebration petal/disc
              ctx.ellipse(ox, oy, hw * 0.95, hh * 0.72, 0.3, 0, Math.PI * 2);
            }
            ctx.closePath();
          };

          // Soft paper drop shadow
          drawShape(1, 2);
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fill();

          // Glossy two-tone paper body
          drawShape(0, 0);
          ctx.fillStyle = activeFill;
          ctx.fill();

          // Crisp light-catching rim edge
          ctx.strokeStyle = glint > 0.5 ? '#FFFFFF' : 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 0.65;
          ctx.stroke();
        }

        ctx.restore();
      }

      if (elapsed < TOTAL_DURATION) {
        rafId = requestAnimationFrame(frame);
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', applyResize);
      window.removeEventListener('orientationchange', applyResize);
    };
  }, [burstKey, ballNumber, meta.color, meta.highlight, meta.shade, meta.striped, showCelebrationGirls]);

  const { girlW, girlH, sideInset } = computeGirlSize(boxSize.w, boxSize.h);

  return (
    <div
      ref={wrapRef}
      key={burstKey}
      className="absolute inset-0 z-[55] pointer-events-none overflow-hidden select-none isolate"
      aria-hidden="true"
    >
      {/* Celebratory host characters with explicit pixel dimensions for rock-solid rendering on mobile APK & web */}
      {showCelebrationGirls && (
        <>
          <div
            className="ep-girl-enter-left absolute bottom-0 z-[1]"
            style={{
              left: `${sideInset}px`,
              width: `${girlW}px`,
              height: `${girlH}px`,
              willChange: 'transform, opacity',
              filter: 'drop-shadow(0 10px 22px rgba(0,0,0,0.72))',
            }}
          >
            <img
              src={celebrationGirlLeftImg}
              alt=""
              draggable={false}
              loading="eager"
              decoding="sync"
              className="block w-full h-full object-contain object-bottom opacity-100"
            />
          </div>

          <div
            className="ep-girl-enter-right absolute bottom-0 z-[1]"
            style={{
              right: `${sideInset}px`,
              width: `${girlW}px`,
              height: `${girlH}px`,
              willChange: 'transform, opacity',
              filter: 'drop-shadow(0 10px 22px rgba(0,0,0,0.72))',
            }}
          >
            <img
              src={celebrationGirlRightImg}
              alt=""
              draggable={false}
              loading="eager"
              decoding="sync"
              className="block w-full h-full object-contain object-bottom opacity-100"
            />
          </div>
        </>
      )}

      {/* Real-time 60fps Royal Gala Lighting, Lightning Arcs, Pyrotechnics & Multi-Shape Color Paper Layer */}
      <canvas ref={canvasRef} className="absolute inset-0 z-[2] w-full h-full block" />
    </div>
  );
}
