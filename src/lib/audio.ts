// Studio-grade Web Audio synthesizer for Earning Pool
// Sound Palette:
// - Background: Warm Felt Piano & Soft Percussion Groove
// - Click: Crisp Tactile Ivory/Wood Click
// - Join & Round Lock: Celestial Harp Plucks & Arpeggios
// - Countdown: Pure Tuned Bells (distinct warm bronze / silver / escalating gold bells)
// - Winner Announcement: Regal Flourish + Spoken "Congratulations!"
// - Coin Moving: Sparkling Gold Coin Cascade + Landing Chime
// - Start New Round: Energetic Percussion Roll & Gleaming Bells

const MUTE_STORAGE_KEY = 'earning_pool_sound_muted';

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let sfxBus: GainNode | null = null;
let bgBus: GainNode | null = null;
let reverbNode: ConvolverNode | null = null;
let reverbSend: GainNode | null = null;
let bgStarted = false;
let bgBeatTimer: ReturnType<typeof setInterval> | null = null;
let bgStep = 0;

function readInitialMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

let muted = readInitialMuted();

function buildImpulseResponse(ctx: AudioContext, duration = 2.4, decay = 2.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * duration);
  const buffer = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay);
      data[i] = (Math.random() * 2 - 1) * env * 0.42;
    }
  }
  return buffer;
}

function ensureGraph(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  if (!audioCtx) {
    audioCtx = new Ctx();

    const compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, audioCtx.currentTime);
    compressor.knee.setValueAtTime(18, audioCtx.currentTime);
    compressor.ratio.setValueAtTime(3.2, audioCtx.currentTime);
    compressor.attack.setValueAtTime(0.008, audioCtx.currentTime);
    compressor.release.setValueAtTime(0.18, audioCtx.currentTime);

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(muted ? 0.0001 : 0.94, audioCtx.currentTime);

    sfxBus = audioCtx.createGain();
    sfxBus.gain.setValueAtTime(0.92, audioCtx.currentTime);

    bgBus = audioCtx.createGain();
    bgBus.gain.setValueAtTime(0.0001, audioCtx.currentTime);

    reverbNode = audioCtx.createConvolver();
    reverbNode.buffer = buildImpulseResponse(audioCtx, 2.4, 2.6);

    const reverbFilter = audioCtx.createBiquadFilter();
    reverbFilter.type = 'lowpass';
    reverbFilter.frequency.setValueAtTime(3600, audioCtx.currentTime);

    reverbSend = audioCtx.createGain();
    reverbSend.gain.setValueAtTime(0.28, audioCtx.currentTime);

    sfxBus.connect(masterGain);
    sfxBus.connect(reverbSend);
    bgBus.connect(masterGain);
    bgBus.connect(reverbSend);
    reverbSend.connect(reverbNode);
    reverbNode.connect(reverbFilter);
    reverbFilter.connect(masterGain);

    masterGain.connect(compressor);
    compressor.connect(audioCtx.destination);
  }

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundMuted(): boolean {
  return muted;
}

export function setSoundMuted(nextMuted: boolean): void {
  muted = nextMuted;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, nextMuted ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  if (nextMuted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  if (!audioCtx || !masterGain || !bgBus) return;
  const now = audioCtx.currentTime;
  masterGain.gain.cancelScheduledValues(now);
  masterGain.gain.setTargetAtTime(nextMuted ? 0.0001 : 0.94, now, 0.08);
  bgBus.gain.cancelScheduledValues(now);
  bgBus.gain.setTargetAtTime(nextMuted ? 0.0001 : 0.5, now, 0.25);
}

export function toggleSoundMute(): boolean {
  const next = !muted;
  setSoundMuted(next);
  if (!next) {
    unlockAndStartAudio();
  }
  return next;
}

// ---- Low-level Musical Building Blocks ----

function playVoice(params: {
  freq: number;
  endFreq?: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  delay?: number;
  attack?: number;
  filterFreq?: number;
  filterEndFreq?: number;
  reverbMix?: number;
  detuneCents?: number;
  bus?: 'sfx' | 'bg';
}) {
  if (muted) return;
  const ctx = ensureGraph();
  if (!ctx || !sfxBus || !bgBus) return;
  try {
    const start = ctx.currentTime + (params.delay ?? 0);
    const dur = Math.max(0.02, params.duration);
    const attack = params.attack ?? 0.01;
    const peak = Math.max(0.0005, params.volume ?? 0.07);

    const osc = ctx.createOscillator();
    osc.type = params.type ?? 'sine';
    osc.frequency.setValueAtTime(params.freq, start);
    if (params.detuneCents) osc.detune.setValueAtTime(params.detuneCents, start);
    if (params.endFreq && params.endFreq !== params.freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, params.endFreq), start + dur);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    let tail: AudioNode = osc;
    if (params.filterFreq) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(params.filterFreq, start);
      if (params.filterEndFreq) {
        filt.frequency.exponentialRampToValueAtTime(Math.max(80, params.filterEndFreq), start + dur);
      }
      filt.Q.setValueAtTime(0.85, start);
      osc.connect(filt);
      tail = filt;
    }

    tail.connect(gain);
    gain.connect(params.bus === 'bg' ? bgBus : sfxBus);

    if (params.reverbMix && reverbNode) {
      const wet = ctx.createGain();
      wet.gain.setValueAtTime(params.reverbMix, start);
      gain.connect(wet);
      wet.connect(reverbNode);
    }

    osc.start(start);
    osc.stop(start + dur + 0.05);
  } catch {
    // ignore transient audio errors
  }
}

function playFilteredNoise(params: {
  duration: number;
  volume: number;
  delay?: number;
  centerFreq: number;
  q?: number;
  filterType?: BiquadFilterType;
  bus?: 'sfx' | 'bg';
  reverbMix?: number;
}) {
  if (muted) return;
  const ctx = ensureGraph();
  if (!ctx || !sfxBus || !bgBus) return;
  try {
    const start = ctx.currentTime + (params.delay ?? 0);
    const length = Math.max(1, Math.floor(ctx.sampleRate * params.duration));
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filt = ctx.createBiquadFilter();
    filt.type = params.filterType ?? 'bandpass';
    filt.frequency.setValueAtTime(params.centerFreq, start);
    filt.Q.setValueAtTime(params.q ?? 2.2, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(params.volume, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + params.duration);

    src.connect(filt);
    filt.connect(gain);
    gain.connect(params.bus === 'bg' ? bgBus : sfxBus);

    if (params.reverbMix && reverbNode) {
      const wet = ctx.createGain();
      wet.gain.setValueAtTime(params.reverbMix, start);
      gain.connect(wet);
      wet.connect(reverbNode);
    }

    src.start(start);
    src.stop(start + params.duration + 0.03);
  } catch {
    // ignore
  }
}

// Warm felt-piano note (fundamental + soft harmonic overtones + subtle hammer felt transient)
function playPianoNote(
  freq: number,
  duration = 1.6,
  volume = 0.055,
  delay = 0,
  bus: 'sfx' | 'bg' = 'bg'
) {
  playVoice({
    freq,
    duration,
    type: 'triangle',
    volume,
    delay,
    attack: 0.012,
    filterFreq: Math.min(3400, freq * 4.8),
    filterEndFreq: Math.max(240, freq * 1.4),
    reverbMix: 0.42,
    bus,
  });
  playVoice({
    freq: freq * 2,
    duration: duration * 0.62,
    type: 'sine',
    volume: volume * 0.28,
    delay,
    attack: 0.01,
    detuneCents: 2,
    reverbMix: 0.36,
    bus,
  });
  playVoice({
    freq,
    duration: duration * 0.85,
    type: 'sine',
    volume: volume * 0.34,
    delay,
    attack: 0.014,
    detuneCents: -2.5,
    reverbMix: 0.4,
    bus,
  });
  // Soft felt hammer thump
  playFilteredNoise({
    duration: 0.028,
    volume: volume * 0.16,
    delay,
    centerFreq: Math.min(2400, freq * 2.5),
    q: 1.5,
    bus,
  });
}

// Celestial plucked harp note
function playHarpNote(
  freq: number,
  duration = 1.05,
  volume = 0.07,
  delay = 0,
  bus: 'sfx' | 'bg' = 'sfx'
) {
  playVoice({
    freq,
    duration,
    type: 'triangle',
    volume,
    delay,
    attack: 0.005,
    filterFreq: Math.min(5200, freq * 6.5),
    filterEndFreq: Math.max(420, freq * 1.6),
    reverbMix: 0.48,
    bus,
  });
  playVoice({
    freq: freq * 2,
    duration: duration * 0.5,
    type: 'sine',
    volume: volume * 0.35,
    delay,
    attack: 0.004,
    reverbMix: 0.52,
    bus,
  });
  playFilteredNoise({
    duration: 0.018,
    volume: volume * 0.15,
    delay,
    centerFreq: Math.min(4800, freq * 3.5),
    q: 2.2,
    bus,
  });
}

// Authentic tuned metallic-crystalline bell (classic bell harmonic partials)
function playBellNote(
  freq: number,
  duration = 1.15,
  volume = 0.075,
  delay = 0,
  bus: 'sfx' | 'bg' = 'sfx'
) {
  // Fundamental hum
  playVoice({
    freq,
    duration,
    type: 'sine',
    volume,
    delay,
    attack: 0.003,
    reverbMix: 0.5,
    bus,
  });
  // Octave partial
  playVoice({
    freq: freq * 2.0,
    duration: duration * 0.65,
    type: 'sine',
    volume: volume * 0.42,
    delay,
    attack: 0.002,
    reverbMix: 0.52,
    bus,
  });
  // Classic minor/metallic shimmer partial
  playVoice({
    freq: freq * 2.756,
    duration: duration * 0.36,
    type: 'sine',
    volume: volume * 0.22,
    delay,
    attack: 0.002,
    reverbMix: 0.48,
    bus,
  });
  // Crisp bell strike sparkle
  playVoice({
    freq: freq * 4.07,
    duration: duration * 0.18,
    type: 'sine',
    volume: volume * 0.11,
    delay,
    attack: 0.001,
    reverbMix: 0.42,
    bus,
  });
}

// Soft acoustic percussion instruments
function playSoftKick(volume = 0.075, delay = 0, bus: 'sfx' | 'bg' = 'bg') {
  playVoice({
    freq: 118,
    endFreq: 42,
    duration: 0.22,
    type: 'sine',
    volume,
    delay,
    attack: 0.004,
    bus,
  });
  playFilteredNoise({ duration: 0.02, volume: volume * 0.22, delay, centerFreq: 480, q: 1.2, bus });
}

function playSoftShaker(volume = 0.02, delay = 0, bus: 'sfx' | 'bg' = 'bg') {
  playFilteredNoise({
    duration: 0.065,
    volume,
    delay,
    centerFreq: 6800,
    q: 1.6,
    filterType: 'highpass',
    bus,
    reverbMix: 0.2,
  });
}

function playWoodRim(volume = 0.036, delay = 0, bus: 'sfx' | 'bg' = 'bg') {
  playVoice({
    freq: 920,
    endFreq: 540,
    duration: 0.042,
    type: 'triangle',
    volume,
    delay,
    attack: 0.002,
    filterFreq: 2600,
    reverbMix: 0.25,
    bus,
  });
  playFilteredNoise({ duration: 0.018, volume: volume * 0.7, delay, centerFreq: 2300, q: 3.5, bus });
}

function playTimpaniHit(freq: number, volume = 0.11, delay = 0, duration = 0.55) {
  playVoice({
    freq: freq * 1.4,
    endFreq: freq,
    duration,
    type: 'sine',
    volume,
    delay,
    attack: 0.008,
    reverbMix: 0.42,
  });
  playVoice({
    freq: freq * 1.5,
    endFreq: freq * 1.01,
    duration: duration * 0.7,
    type: 'triangle',
    volume: volume * 0.45,
    delay,
    attack: 0.008,
    filterFreq: 620,
    reverbMix: 0.35,
  });
  playFilteredNoise({ duration: 0.05, volume: volume * 0.3, delay, centerFreq: 320, q: 1.0, reverbMix: 0.25 });
}

// ---- Background Music: Warm Felt Piano & Soft Percussion Groove (80 BPM, 8th-note grid = 375ms) ----

const PIANO_PROGRESSION: Array<{ bass: number; chord: number[]; melody: Array<number | null> }> = [
  {
    // Cmaj9
    bass: 130.81,
    chord: [246.94, 293.66, 329.63, 392.0],
    melody: [523.25, null, 659.25, null, 587.33, null, 392.0, null],
  },
  {
    // Am9
    bass: 110.0,
    chord: [196.0, 246.94, 261.63, 329.63],
    melody: [493.88, null, 523.25, null, 659.25, null, 440.0, null],
  },
  {
    // Fmaj9
    bass: 174.61,
    chord: [220.0, 261.63, 329.63, 392.0],
    melody: [523.25, null, 440.0, null, 392.0, null, 493.88, null],
  },
  {
    // G6add9
    bass: 196.0,
    chord: [246.94, 293.66, 329.63, 392.0],
    melody: [587.33, null, 493.88, null, 440.0, null, 392.0, null],
  },
];

export function startBackgroundAmbience(): void {
  if (bgStarted) return;
  const ctx = ensureGraph();
  if (!ctx || !bgBus) return;
  bgStarted = true;

  try {
    if (!muted) {
      bgBus.gain.setTargetAtTime(0.5, ctx.currentTime, 0.7);
    }

    const tickGroove = () => {
      if (!audioCtx || !bgBus || muted) return;
      if (typeof document !== 'undefined' && document.hidden) return;

      const barIndex = Math.floor(bgStep / 8) % PIANO_PROGRESSION.length;
      const beat = bgStep % 8; // 0..7 eighth-notes per bar
      const bar = PIANO_PROGRESSION[barIndex];
      bgStep += 1;

      // Felt Piano: bass + rich rolled chord on beat 0, gentle echo on beat 4
      if (beat === 0) {
        playPianoNote(bar.bass, 2.8, 0.052, 0, 'bg');
        bar.chord.forEach((n, idx) => {
          playPianoNote(n, 2.4, 0.03, 0.045 * (idx + 1), 'bg');
        });
      } else if (beat === 4) {
        playPianoNote(bar.bass * 1.5, 1.8, 0.032, 0, 'bg');
        playPianoNote(bar.chord[1], 1.5, 0.025, 0.03, 'bg');
        playPianoNote(bar.chord[3], 1.5, 0.024, 0.08, 'bg');
      }

      // Expressive felt piano melody notes
      const melodyFreq = bar.melody[beat];
      if (melodyFreq) {
        playPianoNote(melodyFreq, 1.45, 0.036, 0.015, 'bg');
      }

      // Soft luxury percussion groove: kick + brushed shaker + delicate wood rim
      if (beat === 0 || beat === 3 || beat === 6) {
        playSoftKick(beat === 0 ? 0.068 : 0.044, 0, 'bg');
      }
      if (beat === 2 || beat === 6) {
        playWoodRim(0.028, 0.01, 'bg');
      }
      // Subtle swung brushed shaker on every eighth note
      playSoftShaker(beat % 2 === 0 ? 0.016 : 0.022, beat % 2 === 1 ? 0.035 : 0, 'bg');
    };

    tickGroove();
    bgBeatTimer = setInterval(tickGroove, 375);
  } catch {
    bgStarted = false;
  }
}

export function stopBackgroundAmbience(): void {
  if (bgBeatTimer) {
    clearInterval(bgBeatTimer);
    bgBeatTimer = null;
  }
  bgStarted = false;
}

export function unlockAndStartAudio(): void {
  const ctx = ensureGraph();
  if (!ctx) return;
  if (!bgStarted) {
    startBackgroundAmbience();
  } else if (bgBus && !muted) {
    bgBus.gain.setTargetAtTime(0.5, ctx.currentTime, 0.35);
  }
}

// ---- Spoken "Congratulations" Helper ----
function speakCongratulations(text: string): void {
  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.96;
    utter.pitch = 1.08;
    utter.volume = 0.92;
    const voices = synth.getVoices();
    const preferred =
      voices.find((v) => /en/i.test(v.lang) && /(google|natural|samantha|victoria|karen|serena|aria|jenny)/i.test(v.name)) ||
      voices.find((v) => /^en-US/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang));
    if (preferred) utter.voice = preferred;
    synth.speak(utter);
  } catch {
    // ignore speech errors gracefully
  }
}

// ---- Distinct Gorgeous Purpose-Built Sounds ----

/** Click: Crisp tactile ivory/wood click sound */
export function sfxClick(): void {
  playFilteredNoise({ duration: 0.018, volume: 0.05, centerFreq: 3100, q: 3.4 });
  playVoice({
    freq: 1240,
    endFreq: 720,
    duration: 0.038,
    type: 'triangle',
    volume: 0.06,
    attack: 0.002,
    filterFreq: 3400,
  });
  playVoice({
    freq: 460,
    duration: 0.026,
    type: 'sine',
    volume: 0.038,
    attack: 0.002,
  });
}

/** Join Seat: Lush celestial harp pluck arpeggio */
export function sfxJoinSeat(isSelf = true): void {
  if (isSelf) {
    const harpChord = [392.0, 493.88, 587.33, 783.99, 987.77];
    harpChord.forEach((f, idx) => {
      playHarpNote(f, 1.05, 0.068, idx * 0.055, 'sfx');
    });
  } else {
    const base = [392.0, 440.0, 523.25][Math.floor(Math.random() * 3)];
    playHarpNote(base, 0.65, 0.042, 0, 'sfx');
    playHarpNote(base * 1.5, 0.78, 0.045, 0.065, 'sfx');
  }
}

/** Round Lock: Grand sweeping celestial harp flourish when all 6 seats lock */
export function sfxLockCountdown(): void {
  const gliss = [261.63, 329.63, 392.0, 493.88, 523.25, 659.25, 783.99, 1046.5];
  gliss.forEach((f, idx) => {
    playHarpNote(f, 1.25, 0.062, idx * 0.048, 'sfx');
  });
}

/** Countdown: Pure gorgeous tuned bells (warm bronze for fill, silver bell for draw, escalating gold bell for last 5s) */
export function sfxTick(urgent = false, isFilling = false, secRemaining?: number): void {
  if (isFilling) {
    // Gentle warm bronze bell pulse during 15s waiting fill
    playBellNote(440, 0.68, 0.042, 0, 'sfx');
    return;
  }

  if (urgent) {
    // Escalating shimmering golden bell chime for the final 5 seconds
    const step = secRemaining ? Math.max(0, Math.min(4, 5 - secRemaining)) : 2;
    const bellFreq = 659.25 * Math.pow(1.075, step);
    playBellNote(bellFreq, 0.95, 0.088, 0, 'sfx');
    return;
  }

  // Delicate crystalline silver bell for 20s..6s draw countdown
  playBellNote(783.99, 0.48, 0.045, 0, 'sfx');
}

/** Spotlight Spin Start: Rising sparkling harp glissando */
export function sfxSpinStart(): void {
  const notes = [392.0, 493.88, 587.33, 659.25, 783.99, 987.77, 1174.66];
  notes.forEach((f, idx) => {
    playHarpNote(f, 0.82, 0.058, idx * 0.052, 'sfx');
  });
}

/** Winner Announcement: Regal bell & harp bloom + spoken "Congratulations!" */
export function sfxAnnouncement(winnerName?: string, isMe = false): void {
  // Shimmering royal reveal chord
  playBellNote(523.25, 1.2, 0.072, 0, 'sfx');
  playBellNote(659.25, 1.25, 0.068, 0.07, 'sfx');
  playBellNote(783.99, 1.35, 0.074, 0.14, 'sfx');
  playHarpNote(1046.5, 1.5, 0.06, 0.2, 'sfx');
  playHarpNote(1318.51, 1.4, 0.05, 0.26, 'sfx');

  const phrase = isMe
    ? 'Congratulations! You won!'
    : winnerName
    ? `Congratulations to ${winnerName.split(' ')[0]}!`
    : 'Congratulations!';
  speakCongratulations(phrase);
}

/** Coin Moving: Sparkling gold coin cascade flying across the table */
export function sfxCoinsFly(): void {
  const coinPitches = [1760, 2093, 2349.32, 1975.53, 2637.02, 2217.46, 2793.83, 3135.96];
  coinPitches.forEach((f, idx) => {
    const delay = idx * 0.072;
    playVoice({
      freq: f,
      endFreq: f * 1.015,
      duration: 0.2,
      type: 'sine',
      volume: 0.048,
      delay,
      attack: 0.002,
      reverbMix: 0.42,
    });
    playVoice({
      freq: f * 1.5,
      duration: 0.13,
      type: 'triangle',
      volume: 0.022,
      delay,
      attack: 0.002,
      filterFreq: 6500,
      reverbMix: 0.36,
    });
  });
  playFilteredNoise({
    duration: 0.56,
    volume: 0.025,
    delay: 0.04,
    centerFreq: 1600,
    q: 1.0,
    filterType: 'bandpass',
    reverbMix: 0.35,
  });
}

/** Coin Arrival: Crisp shimmering treasure-chest landing bell */
export function sfxCoinsArrive(): void {
  playBellNote(1046.5, 0.9, 0.068, 0, 'sfx');
  playBellNote(1318.51, 0.95, 0.052, 0.05, 'sfx');
  playHarpNote(1567.98, 1.0, 0.042, 0.09, 'sfx');
}

/** Start New Round: Energetic royal percussion roll + gleaming ascending bells */
export function sfxNewRound(): void {
  // Timpani & warm percussion roll
  playTimpaniHit(98.0, 0.095, 0, 0.45);
  playSoftKick(0.08, 0.08, 'sfx');
  playWoodRim(0.052, 0.14, 'sfx');
  playSoftShaker(0.04, 0.16, 'sfx');
  playTimpaniHit(130.81, 0.115, 0.22, 0.62);
  playWoodRim(0.055, 0.26, 'sfx');
  playSoftShaker(0.045, 0.3, 'sfx');

  // Gleaming ascending bells blooming right over the percussion hit
  playBellNote(523.25, 0.95, 0.062, 0.24, 'sfx');
  playBellNote(659.25, 1.0, 0.064, 0.32, 'sfx');
  playBellNote(783.99, 1.15, 0.068, 0.4, 'sfx');
  playBellNote(1046.5, 1.35, 0.072, 0.49, 'sfx');
}

/** Celebratory Winner Fanfare when YOU win */
export function sfxWin(): void {
  playTimpaniHit(130.81, 0.11, 0, 0.72);
  playHarpNote(523.25, 1.0, 0.072, 0.0, 'sfx');
  playHarpNote(659.25, 1.05, 0.072, 0.07, 'sfx');
  playHarpNote(783.99, 1.1, 0.075, 0.14, 'sfx');
  playBellNote(1046.5, 1.4, 0.085, 0.22, 'sfx');
  playBellNote(1318.51, 1.35, 0.064, 0.32, 'sfx');
  playBellNote(1567.98, 1.45, 0.06, 0.42, 'sfx');
}

/** Warm dignified harp & bell chord when another player wins */
export function sfxSettle(): void {
  playHarpNote(392.0, 0.9, 0.055, 0, 'sfx');
  playHarpNote(493.88, 0.95, 0.05, 0.08, 'sfx');
  playBellNote(587.33, 1.0, 0.045, 0.16, 'sfx');
}
