// Studio-grade Web Audio synthesizer + Custom Admin Audio URL Engine for Earning Pool
// Supports:
// - Separate user customization for Background Music vs Other Music / SFX (and per-component controls)
// - Admin-uploaded custom audio tracks for every component (synced from /api/audio/config)
// - Built-in Web Audio synth fallback for every component whenever no custom audio is uploaded

import type {
  AudioGlobalConfig,
  AudioSlotConfig,
  AudioSlotKey,
  CountdownAudioConfig,
} from '../types/platform';
import { AUDIO_SLOT_META } from '../types/platform';
import { resolveApiUrl } from './appRuntime';
import { getSavedSiteLanguage } from './languages';
import {
  buildLocalizedAnnouncementPhrase,
  ensureSpeechVoicesWarmed,
  formatLocalizedSpokenAmount,
  getPreviewWinnerLabel,
  normalizeAnnouncementLang,
  resolveBestVoiceForLanguage,
} from './voiceAnnouncement';

const MUTE_STORAGE_KEY = 'earning_pool_sound_muted';
const AUDIO_PREFS_STORAGE_KEY = 'earning_pool_audio_prefs_v1';
const USER_AUDIO_PREFS_PREFIX = 'earning_pool_audio_prefs_v1:user:';
let activeAudioUid: string | null = null;

function getAudioPrefsKey(): string {
  return activeAudioUid ? `${USER_AUDIO_PREFS_PREFIX}${activeAudioUid}` : AUDIO_PREFS_STORAGE_KEY;
}

export interface UserAudioPrefs {
  bgEnabled: boolean;
  bgVolume: number; // 0..1
  sfxEnabled: boolean;
  sfxVolume: number; // 0..1
  voiceAnnouncementEnabled: boolean;
  voiceByLang: Record<string, string>; // langCode -> preferred SpeechSynthesisVoice URI/name
  slotOverrides: Partial<Record<AudioSlotKey, { enabled?: boolean; volume?: number }>>;
}

const DEFAULT_PREFS: UserAudioPrefs = {
  bgEnabled: true,
  bgVolume: 0.55,
  sfxEnabled: true,
  sfxVolume: 0.85,
  voiceAnnouncementEnabled: true,
  voiceByLang: {},
  slotOverrides: {},
};

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let sfxBus: GainNode | null = null;
let bgBus: GainNode | null = null;
let reverbNode: ConvolverNode | null = null;
let reverbSend: GainNode | null = null;
let bgStarted = false;
let bgBeatTimer: ReturnType<typeof setInterval> | null = null;
let bgStep = 0;

// Custom HTMLAudio state
let globalAudioConfig: AudioGlobalConfig | null = null;
let customBgAudio: HTMLAudioElement | null = null;
let customBgUrl = '';
let previewAudio: HTMLAudioElement | null = null;
let previewSlotActive: AudioSlotKey | null = null;
let configFetchedOnce = false;

function readInitialMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function clamp01(v: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

function readInitialPrefs(storageKey?: string): UserAudioPrefs {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PREFS, voiceByLang: {}, slotOverrides: {} };
  }
  try {
    const key = storageKey || getAudioPrefsKey();
    const raw =
      window.localStorage.getItem(key) ||
      (activeAudioUid ? window.localStorage.getItem(AUDIO_PREFS_STORAGE_KEY) : null);
    if (!raw) return { ...DEFAULT_PREFS, voiceByLang: {}, slotOverrides: {} };
    const parsed = JSON.parse(raw) as Partial<UserAudioPrefs>;
    return {
      bgEnabled: typeof parsed.bgEnabled === 'boolean' ? parsed.bgEnabled : true,
      bgVolume: clamp01(Number(parsed.bgVolume), DEFAULT_PREFS.bgVolume),
      sfxEnabled: typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : true,
      sfxVolume: clamp01(Number(parsed.sfxVolume), DEFAULT_PREFS.sfxVolume),
      voiceAnnouncementEnabled:
        typeof parsed.voiceAnnouncementEnabled === 'boolean' ? parsed.voiceAnnouncementEnabled : true,
      voiceByLang:
        parsed.voiceByLang && typeof parsed.voiceByLang === 'object' ? { ...parsed.voiceByLang } : {},
      slotOverrides:
        parsed.slotOverrides && typeof parsed.slotOverrides === 'object' ? parsed.slotOverrides : {},
    };
  } catch {
    return { ...DEFAULT_PREFS, voiceByLang: {}, slotOverrides: {} };
  }
}

let muted = readInitialMuted();
let prefs: UserAudioPrefs = readInitialPrefs(AUDIO_PREFS_STORAGE_KEY);

function persistPrefs(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getAudioPrefsKey(), JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent('ep-audio-prefs-updated', { detail: getUserAudioPrefs() }));
}

export function setActiveAudioUser(uid: string | null): UserAudioPrefs {
  activeAudioUid = (uid || '').trim() || null;
  prefs = readInitialPrefs(getAudioPrefsKey());
  syncBusGainsAndCustomBg();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ep-audio-prefs-updated', { detail: getUserAudioPrefs() }));
  }
  return getUserAudioPrefs();
}

function getSlotAdminConfig(slot: AudioSlotKey): AudioSlotConfig | null {
  return globalAudioConfig?.slots?.[slot] || null;
}

function isSlotPlayable(slot: AudioSlotKey): boolean {
  if (muted) return false;
  const adminCfg = getSlotAdminConfig(slot);
  if (adminCfg && !adminCfg.enabled) return false;

  const override = prefs.slotOverrides[slot];
  if (slot === 'backgroundMusic') {
    if (!prefs.bgEnabled) return false;
    if (override?.enabled === false) return false;
    return true;
  }
  if (!prefs.sfxEnabled) return false;
  if (override?.enabled === false) return false;
  return true;
}

function computeSlotVolume(slot: AudioSlotKey): number {
  const adminCfg = getSlotAdminConfig(slot);
  const adminVol = adminCfg ? clamp01(adminCfg.volume, slot === 'backgroundMusic' ? 0.55 : 0.85) : slot === 'backgroundMusic' ? 0.55 : 0.85;
  const override = prefs.slotOverrides[slot];
  const userSlotVol = override?.volume !== undefined ? clamp01(override.volume, 1) : 1;
  const busVol = slot === 'backgroundMusic' ? clamp01(prefs.bgVolume, 0.55) : clamp01(prefs.sfxVolume, 0.85);
  return Math.max(0, Math.min(1, busVol * userSlotVol * adminVol));
}

function getCustomSlotUrl(slot: AudioSlotKey): string {
  const cfg = getSlotAdminConfig(slot);
  if (!cfg || !cfg.url) return '';
  return resolveApiUrl(cfg.url.trim());
}

export function getUserAudioPrefs(): UserAudioPrefs {
  return {
    bgEnabled: prefs.bgEnabled,
    bgVolume: prefs.bgVolume,
    sfxEnabled: prefs.sfxEnabled,
    sfxVolume: prefs.sfxVolume,
    voiceAnnouncementEnabled: prefs.voiceAnnouncementEnabled !== false,
    voiceByLang: { ...(prefs.voiceByLang || {}) },
    slotOverrides: { ...prefs.slotOverrides },
  };
}

export function updateUserAudioPrefs(
  patch: Partial<Omit<UserAudioPrefs, 'slotOverrides' | 'voiceByLang'>>
): UserAudioPrefs {
  if (typeof patch.bgEnabled === 'boolean') prefs.bgEnabled = patch.bgEnabled;
  if (patch.bgVolume !== undefined) prefs.bgVolume = clamp01(patch.bgVolume, prefs.bgVolume);
  if (typeof patch.sfxEnabled === 'boolean') prefs.sfxEnabled = patch.sfxEnabled;
  if (patch.sfxVolume !== undefined) prefs.sfxVolume = clamp01(patch.sfxVolume, prefs.sfxVolume);
  if (typeof patch.voiceAnnouncementEnabled === 'boolean') {
    prefs.voiceAnnouncementEnabled = patch.voiceAnnouncementEnabled;
  }
  persistPrefs();
  syncBusGainsAndCustomBg();
  return getUserAudioPrefs();
}

export function updateUserVoiceForLanguage(langCode: string, voiceURI: string): UserAudioPrefs {
  const norm = normalizeAnnouncementLang(langCode);
  const nextMap = { ...(prefs.voiceByLang || {}) };
  if (voiceURI && voiceURI.trim()) {
    nextMap[norm] = voiceURI.trim();
  } else {
    delete nextMap[norm];
  }
  prefs.voiceByLang = nextMap;
  persistPrefs();
  return getUserAudioPrefs();
}

export function updateUserSlotPref(
  slot: AudioSlotKey,
  patch: { enabled?: boolean; volume?: number }
): UserAudioPrefs {
  const prev = prefs.slotOverrides[slot] || {};
  prefs.slotOverrides = {
    ...prefs.slotOverrides,
    [slot]: {
      ...prev,
      ...(typeof patch.enabled === 'boolean' ? { enabled: patch.enabled } : {}),
      ...(patch.volume !== undefined ? { volume: clamp01(patch.volume, 1) } : {}),
    },
  };
  persistPrefs();
  syncBusGainsAndCustomBg();
  return getUserAudioPrefs();
}

export function resetUserAudioPrefs(): UserAudioPrefs {
  prefs = { ...DEFAULT_PREFS, voiceByLang: {}, slotOverrides: {} };
  persistPrefs();
  syncBusGainsAndCustomBg();
  return getUserAudioPrefs();
}

export function getGlobalAudioConfig(): AudioGlobalConfig | null {
  return globalAudioConfig;
}

export function applyGlobalAudioConfig(cfg: AudioGlobalConfig | null): void {
  globalAudioConfig = cfg;
  configFetchedOnce = true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ep-audio-config-updated', { detail: cfg }));
  }
  syncBusGainsAndCustomBg();
}

export async function fetchGlobalAudioConfig(force = false): Promise<AudioGlobalConfig | null> {
  if (typeof window === 'undefined') return null;
  if (configFetchedOnce && !force && globalAudioConfig) return globalAudioConfig;
  try {
    const res = await fetch('/api/audio/config', { cache: 'no-store' });
    if (!res.ok) return globalAudioConfig;
    const data = (await res.json()) as AudioGlobalConfig;
    if (data && data.slots) {
      applyGlobalAudioConfig(data);
    }
    return globalAudioConfig;
  } catch {
    return globalAudioConfig;
  }
}

export function stopPreviewAudio(): void {
  if (previewAudio) {
    try {
      previewAudio.pause();
      previewAudio.src = '';
    } catch {
      // ignore
    }
    previewAudio = null;
  }
  previewSlotActive = null;
}

export function getActivePreviewSlot(): AudioSlotKey | null {
  return previewSlotActive;
}

export function previewAudioSlot(slot: AudioSlotKey, customUrl?: string, volumeOverride?: number): void {
  stopPreviewAudio();
  const url = resolveApiUrl((customUrl !== undefined ? customUrl : getCustomSlotUrl(slot)).trim());
  const vol = clamp01(volumeOverride !== undefined ? volumeOverride : computeSlotVolume(slot) || 0.75, 0.75);

  if (url) {
    try {
      const a = new Audio(url);
      a.volume = Math.max(0.05, vol);
      a.loop = slot === 'backgroundMusic';
      a.onended = () => {
        if (previewAudio === a) {
          previewAudio = null;
          previewSlotActive = null;
        }
      };
      previewAudio = a;
      previewSlotActive = slot;
      void a.play().catch(() => {
        stopPreviewAudio();
      });
      return;
    } catch {
      // fall through to synth preview
    }
  }

  // Built-in synth preview (temporarily bypass mute check only if user explicitly clicks Preview? Keep unmuted or resume ctx)
  const wasMuted = muted;
  if (wasMuted) {
    setSoundMuted(false);
  }
  unlockAndStartAudio();
  switch (slot) {
    case 'openingMusic':
      playOpeningMusic(true);
      break;
    case 'backgroundMusic':
      playPianoNote(261.63, 1.4, 0.06, 0, 'sfx');
      playPianoNote(329.63, 1.3, 0.05, 0.14, 'sfx');
      playPianoNote(392.0, 1.3, 0.05, 0.28, 'sfx');
      playPianoNote(493.88, 1.4, 0.045, 0.42, 'sfx');
      break;
    case 'uiClick':
      sfxClick();
      break;
    case 'joinSeat':
      sfxJoinSeat(true);
      break;
    case 'roundLock':
      sfxLockCountdown();
      break;
    case 'countdown':
      sfxTick(true, false, 3);
      break;
    case 'spinStart':
      sfxSpinStart();
      break;
    case 'winnerAnnouncement':
      sfxAnnouncement(
        getPreviewWinnerLabel(getSavedSiteLanguage()),
        true,
        undefined,
        undefined,
        { minor: 5000, currency: 'USD' }
      );
      break;
    case 'winnerFanfare':
      sfxWin();
      break;
    case 'otherWinner':
      sfxSettle();
      break;
    case 'coinsFly':
      sfxCoinsFly();
      break;
    case 'coinsArrive':
      sfxCoinsArrive();
      break;
    case 'newRound':
      sfxNewRound();
      break;
  }
}

export function getAudioSlotMeta(slot: AudioSlotKey) {
  return AUDIO_SLOT_META.find((m) => m.key === slot);
}

// ---- Web Audio Graph ----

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
  try {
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
      sfxBus.gain.setValueAtTime(
        !muted && prefs.sfxEnabled ? Math.max(0.0001, prefs.sfxVolume) : 0.0001,
        audioCtx.currentTime
      );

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
  } catch {
    return null;
  }
}

function stopCustomBgAudio(): void {
  if (customBgAudio) {
    try {
      customBgAudio.pause();
    } catch {
      // ignore
    }
  }
}

function syncBusGainsAndCustomBg(): void {
  const customUrl = getCustomSlotUrl('backgroundMusic');
  const bgActive = isSlotPlayable('backgroundMusic');
  const bgVol = computeSlotVolume('backgroundMusic');
  const sfxActive = !muted && prefs.sfxEnabled;
  const sfxVol = clamp01(prefs.sfxVolume, 0.85);

  if (audioCtx && masterGain && bgBus && sfxBus) {
    const now = audioCtx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(muted ? 0.0001 : 0.94, now, 0.08);

    sfxBus.gain.cancelScheduledValues(now);
    sfxBus.gain.setTargetAtTime(sfxActive ? Math.max(0.0001, sfxVol) : 0.0001, now, 0.08);

    bgBus.gain.cancelScheduledValues(now);
    // Mute built-in piano groove whenever a custom BG track is set and active
    const useSynthBg = bgActive && !customUrl;
    bgBus.gain.setTargetAtTime(useSynthBg ? Math.max(0.0001, bgVol * 0.85) : 0.0001, now, 0.25);
  }

  if (typeof window === 'undefined') return;
  if (!bgActive || !customUrl) {
    stopCustomBgAudio();
    return;
  }

  if (!bgStarted) return;

  if (!customBgAudio || customBgUrl !== customUrl) {
    stopCustomBgAudio();
    customBgUrl = customUrl;
    customBgAudio = new Audio(customUrl);
    customBgAudio.loop = true;
    customBgAudio.preload = 'auto';
  }
  customBgAudio.volume = Math.max(0, Math.min(1, bgVol));
  if (customBgAudio.paused) {
    void customBgAudio.play().catch(() => {
      // Autoplay blocked until next user gesture
    });
  }
}

function tryPlayCustomSfx(slot: AudioSlotKey): boolean {
  if (!isSlotPlayable(slot)) return true; // Suppress synth too when disabled
  const url = getCustomSlotUrl(slot);
  if (!url) return false;
  try {
    const a = new Audio(url);
    a.volume = Math.max(0.01, computeSlotVolume(slot));
    void a.play().catch(() => {
      // Silently ignore autoplay failures
    });
    return true;
  } catch {
    return false;
  }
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
  syncBusGainsAndCustomBg();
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
  gainScale?: number;
}) {
  if (muted) return;
  const ctx = ensureGraph();
  if (!ctx || !sfxBus || !bgBus) return;
  try {
    const start = ctx.currentTime + (params.delay ?? 0);
    const dur = Math.max(0.02, params.duration);
    const attack = params.attack ?? 0.01;
    const scale = params.gainScale ?? 1;
    const peak = Math.max(0.0005, (params.volume ?? 0.07) * scale);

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
  gainScale?: number;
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

    const scale = params.gainScale ?? 1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0005, params.volume * scale), start + 0.004);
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
  playFilteredNoise({
    duration: 0.028,
    volume: volume * 0.16,
    delay,
    centerFreq: Math.min(2400, freq * 2.5),
    q: 1.5,
    bus,
  });
}

function playHarpNote(
  freq: number,
  duration = 1.05,
  volume = 0.07,
  delay = 0,
  bus: 'sfx' | 'bg' = 'sfx',
  gainScale = 1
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
    gainScale,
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
    gainScale,
  });
  playFilteredNoise({
    duration: 0.018,
    volume: volume * 0.15,
    delay,
    centerFreq: Math.min(4800, freq * 3.5),
    q: 2.2,
    bus,
    gainScale,
  });
}

function playBellNote(
  freq: number,
  duration = 1.15,
  volume = 0.075,
  delay = 0,
  bus: 'sfx' | 'bg' = 'sfx',
  gainScale = 1
) {
  playVoice({ freq, duration, type: 'sine', volume, delay, attack: 0.003, reverbMix: 0.5, bus, gainScale });
  playVoice({ freq: freq * 2.0, duration: duration * 0.65, type: 'sine', volume: volume * 0.42, delay, attack: 0.002, reverbMix: 0.52, bus, gainScale });
  playVoice({ freq: freq * 2.756, duration: duration * 0.36, type: 'sine', volume: volume * 0.22, delay, attack: 0.002, reverbMix: 0.48, bus, gainScale });
  playVoice({ freq: freq * 4.07, duration: duration * 0.18, type: 'sine', volume: volume * 0.11, delay, attack: 0.001, reverbMix: 0.42, bus, gainScale });
}

function playSoftKick(volume = 0.075, delay = 0, bus: 'sfx' | 'bg' = 'bg', gainScale = 1) {
  playVoice({ freq: 118, endFreq: 42, duration: 0.22, type: 'sine', volume, delay, attack: 0.004, bus, gainScale });
  playFilteredNoise({ duration: 0.02, volume: volume * 0.22, delay, centerFreq: 480, q: 1.2, bus, gainScale });
}

function playSoftShaker(volume = 0.02, delay = 0, bus: 'sfx' | 'bg' = 'bg', gainScale = 1) {
  playFilteredNoise({ duration: 0.065, volume, delay, centerFreq: 6800, q: 1.6, filterType: 'highpass', bus, reverbMix: 0.2, gainScale });
}

function playWoodRim(volume = 0.036, delay = 0, bus: 'sfx' | 'bg' = 'bg', gainScale = 1) {
  playVoice({ freq: 920, endFreq: 540, duration: 0.042, type: 'triangle', volume, delay, attack: 0.002, filterFreq: 2600, reverbMix: 0.25, bus, gainScale });
  playFilteredNoise({ duration: 0.018, volume: volume * 0.7, delay, centerFreq: 2300, q: 3.5, bus, gainScale });
}

function playTimpaniHit(freq: number, volume = 0.11, delay = 0, duration = 0.55, gainScale = 1) {
  playVoice({ freq: freq * 1.4, endFreq: freq, duration, type: 'sine', volume, delay, attack: 0.008, reverbMix: 0.42, gainScale });
  playVoice({ freq: freq * 1.5, endFreq: freq * 1.01, duration: duration * 0.7, type: 'triangle', volume: volume * 0.45, delay, attack: 0.008, filterFreq: 620, reverbMix: 0.35, gainScale });
  playFilteredNoise({ duration: 0.05, volume: volume * 0.3, delay, centerFreq: 320, q: 1.0, reverbMix: 0.25, gainScale });
}

// ---- Background Music Groove ----

const PIANO_PROGRESSION: Array<{ bass: number; chord: number[]; melody: Array<number | null> }> = [
  { bass: 130.81, chord: [246.94, 293.66, 329.63, 392.0], melody: [523.25, null, 659.25, null, 587.33, null, 392.0, null] },
  { bass: 110.0, chord: [196.0, 246.94, 261.63, 329.63], melody: [493.88, null, 523.25, null, 659.25, null, 440.0, null] },
  { bass: 174.61, chord: [220.0, 261.63, 329.63, 392.0], melody: [523.25, null, 440.0, null, 392.0, null, 493.88, null] },
  { bass: 196.0, chord: [246.94, 293.66, 329.63, 392.0], melody: [587.33, null, 493.88, null, 440.0, null, 392.0, null] },
];

export function startBackgroundAmbience(): void {
  if (bgStarted) {
    syncBusGainsAndCustomBg();
    return;
  }
  const ctx = ensureGraph();
  if (!ctx || !bgBus) return;
  bgStarted = true;

  try {
    syncBusGainsAndCustomBg();

    const tickGroove = () => {
      if (!audioCtx || !bgBus) return;
      if (!isSlotPlayable('backgroundMusic')) return;
      if (getCustomSlotUrl('backgroundMusic')) return; // Custom track takes over BG channel
      if (typeof document !== 'undefined' && document.hidden) return;

      const barIndex = Math.floor(bgStep / 8) % PIANO_PROGRESSION.length;
      const beat = bgStep % 8;
      const bar = PIANO_PROGRESSION[barIndex];
      bgStep += 1;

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

      const melodyFreq = bar.melody[beat];
      if (melodyFreq) {
        playPianoNote(melodyFreq, 1.45, 0.036, 0.015, 'bg');
      }

      if (beat === 0 || beat === 3 || beat === 6) {
        playSoftKick(beat === 0 ? 0.068 : 0.044, 0, 'bg');
      }
      if (beat === 2 || beat === 6) {
        playWoodRim(0.028, 0.01, 'bg');
      }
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
  stopCustomBgAudio();
  bgStarted = false;
}

const DEFAULT_COUNTDOWN_CONFIG: CountdownAudioConfig = {
  enabled: true,
  thresholdSec: 5, // Final 5s play Bell + Heartbeat together; earlier seconds play Bell only
  heartbeatEnabled: true,
  bellEnabled: true,
  heartbeatVolume: 0.92,
  bellVolume: 0.78,
  style: 'heartbeat_bell',
  bpmStart: 68,
  bpmEnd: 132,
  updatedAt: '',
};

export function getCountdownAudioConfig(): CountdownAudioConfig {
  const cfg = globalAudioConfig?.countdownConfig;
  if (!cfg) return { ...DEFAULT_COUNTDOWN_CONFIG };
  return {
    enabled: typeof cfg.enabled === 'boolean' ? cfg.enabled : true,
    thresholdSec:
      typeof cfg.thresholdSec === 'number' && Number.isFinite(cfg.thresholdSec)
        ? Math.max(1, Math.min(20, Math.round(cfg.thresholdSec)))
        : 5,
    heartbeatEnabled: typeof cfg.heartbeatEnabled === 'boolean' ? cfg.heartbeatEnabled : true,
    bellEnabled: typeof cfg.bellEnabled === 'boolean' ? cfg.bellEnabled : true,
    heartbeatVolume:
      typeof cfg.heartbeatVolume === 'number' && Number.isFinite(cfg.heartbeatVolume)
        ? Math.max(0, Math.min(1, cfg.heartbeatVolume))
        : 0.92,
    bellVolume:
      typeof cfg.bellVolume === 'number' && Number.isFinite(cfg.bellVolume)
        ? Math.max(0, Math.min(1, cfg.bellVolume))
        : 0.72,
    style:
      cfg.style === 'intense_heartbeat' || cfg.style === 'classic_bell' || cfg.style === 'heartbeat_bell'
        ? cfg.style
        : 'heartbeat_bell',
    bpmStart:
      typeof cfg.bpmStart === 'number' && Number.isFinite(cfg.bpmStart)
        ? Math.max(50, Math.min(120, Math.round(cfg.bpmStart)))
        : 68,
    bpmEnd:
      typeof cfg.bpmEnd === 'number' && Number.isFinite(cfg.bpmEnd)
        ? Math.max(80, Math.min(180, Math.round(cfg.bpmEnd)))
        : 132,
    updatedAt: typeof cfg.updatedAt === 'string' ? cfg.updatedAt : '',
  };
}

let speechUnlocked = false;
let activeUtteranceRef: SpeechSynthesisUtterance | null = null;
let speakStartTimer: number | null = null;
let speakFallbackTimer: number | null = null;
let ttsAudioEl: HTMLAudioElement | null = null;
let ttsAudioUnlocked = false;
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function ensureTtsAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!ttsAudioEl) {
    const el = new Audio();
    el.preload = 'auto';
    el.setAttribute('playsinline', 'true');
    el.setAttribute('webkit-playsinline', 'true');
    ttsAudioEl = el;
  }
  return ttsAudioEl;
}

export function unlockSpeechSynthesis(): void {
  if (typeof window === 'undefined') return;
  try {
    ensureSpeechVoicesWarmed();
    if (!speechUnlocked && 'speechSynthesis' in window) {
      speechUnlocked = true;
      const synth = window.speechSynthesis;
      synth.resume?.();
      // Silent primer inside user gesture unlocks async speechSynthesis on iOS Safari/WKWebView & mobile Chrome
      const primer = new SpeechSynthesisUtterance(' ');
      primer.volume = 0;
      primer.rate = 10;
      primer.lang = 'en-US';
      activeUtteranceRef = primer;
      primer.onend = () => {
        if (activeUtteranceRef === primer) activeUtteranceRef = null;
      };
      primer.onerror = () => {
        if (activeUtteranceRef === primer) activeUtteranceRef = null;
      };
      synth.speak(primer);
    }
  } catch {
    // ignore speech primer failures
  }

  try {
    const el = ensureTtsAudioElement();
    if (el && !ttsAudioUnlocked) {
      ttsAudioUnlocked = true;
      el.src = SILENT_WAV_DATA_URI;
      el.volume = 0;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          el.pause();
          el.currentTime = 0;
        }).catch(() => {
          ttsAudioUnlocked = false;
        });
      }
    }
  } catch {
    ttsAudioUnlocked = false;
  }
}

export function unlockAndStartAudio(): void {
  try {
    unlockSpeechSynthesis();
    const ctx = ensureGraph();
    if (!ctx) return;
    if (!bgStarted) {
      startBackgroundAmbience();
    } else {
      syncBusGainsAndCustomBg();
    }
  } catch {
    // ignore audio unlock failures so UI clicks are never interrupted
  }
}

function slotGainScale(slot: AudioSlotKey): number {
  const adminCfg = getSlotAdminConfig(slot);
  const adminVol = adminCfg ? clamp01(adminCfg.volume, 0.85) : 0.85;
  const userSlotVol = prefs.slotOverrides[slot]?.volume !== undefined ? clamp01(prefs.slotOverrides[slot]!.volume!, 1) : 1;
  return adminVol * userSlotVol;
}

function playServerTtsFallback(text: string, activeLang: string, vol: number): void {
  try {
    const el = ensureTtsAudioElement();
    if (!el || muted) return;
    const trimmed = text.replace(/\s+/g, ' ').trim().slice(0, 180);
    if (!trimmed) return;
    const ttsUrl = resolveApiUrl(
      `/api/tts?lang=${encodeURIComponent(activeLang)}&text=${encodeURIComponent(trimmed)}`
    );
    el.pause();
    el.src = ttsUrl;
    el.volume = Math.max(0.15, Math.min(1, vol));
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Silent graceful fallback if device blocks autoplay or offline
      });
    }
  } catch {
    // ignore fallback errors
  }
}

function speakCongratulations(text: string, volScale = 1, langOverride?: string): void {
  if (
    muted ||
    !prefs.sfxEnabled ||
    prefs.voiceAnnouncementEnabled === false ||
    typeof window === 'undefined'
  ) {
    return;
  }

  const activeLang = normalizeAnnouncementLang(langOverride || getSavedSiteLanguage());
  const finalVol = Math.max(0.18, Math.min(1, 0.94 * prefs.sfxVolume * volScale));

  if (speakStartTimer !== null) {
    window.clearTimeout(speakStartTimer);
    speakStartTimer = null;
  }
  if (speakFallbackTimer !== null) {
    window.clearTimeout(speakFallbackTimer);
    speakFallbackTimer = null;
  }

  // Always support server TTS fallback if speechSynthesis is missing (e.g. restricted Android APK WebView)
  if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function') {
    playServerTtsFallback(text, activeLang, finalVol);
    return;
  }

  try {
    ensureSpeechVoicesWarmed();
    const synth = window.speechSynthesis;
    const preferredVoiceURI = prefs.voiceByLang?.[activeLang];

    let usedFallback = false;
    const triggerFallback = () => {
      if (usedFallback || muted) return;
      usedFallback = true;
      if (speakFallbackTimer !== null) {
        window.clearTimeout(speakFallbackTimer);
        speakFallbackTimer = null;
      }
      playServerTtsFallback(text, activeLang, finalVol);
    };

    const speakNow = () => {
      try {
        synth.resume?.();
        const voices = synth.getVoices();
        // If no local voices are installed at all on this WebView/OS, go directly to server TTS fallback
        if (voices.length === 0) {
          triggerFallback();
          return;
        }
        const utter = new SpeechSynthesisUtterance(text);
        const { voice, bcp47 } = resolveBestVoiceForLanguage(activeLang, preferredVoiceURI);
        // For non-English where no matching local voice exists, server TTS gives real native pronunciation
        if (!voice && activeLang !== 'en') {
          triggerFallback();
          return;
        }
        utter.lang = bcp47;
        utter.rate = 0.96;
        utter.pitch = 1.03;
        utter.volume = finalVol;
        if (voice) {
          utter.voice = voice;
        }

        let started = false;
        utter.onstart = () => {
          started = true;
          if (speakFallbackTimer !== null) {
            window.clearTimeout(speakFallbackTimer);
            speakFallbackTimer = null;
          }
        };
        utter.onend = () => {
          if (activeUtteranceRef === utter) activeUtteranceRef = null;
        };
        utter.onerror = () => {
          if (activeUtteranceRef === utter) activeUtteranceRef = null;
          if (!started) triggerFallback();
        };

        // Keep strong module reference so iOS Safari/WKWebView never garbage-collects mid-speech
        activeUtteranceRef = utter;
        synth.speak(utter);
        // Kick resume again for Android Chrome / iOS paused queue quirk
        window.setTimeout(() => {
          try {
            if (synth.paused) synth.resume();
          } catch {
            // ignore
          }
        }, 40);

        // Watchdog: if engine never starts speaking within 850ms, fall back to /api/tts MP3
        speakFallbackTimer = window.setTimeout(() => {
          if (!started) {
            try {
              synth.cancel();
            } catch {
              // ignore
            }
            triggerFallback();
          }
        }, 850);
      } catch {
        triggerFallback();
      }
    };

    // Only cancel when actually speaking/pending, and wait 75ms before speak() to fix iOS/Android drop bug
    const scheduleSpeak = () => {
      if (synth.speaking || synth.pending) {
        try {
          synth.cancel();
        } catch {
          // ignore
        }
        speakStartTimer = window.setTimeout(() => {
          speakStartTimer = null;
          speakNow();
        }, 75);
      } else {
        speakNow();
      }
    };

    const currentVoices = synth.getVoices();
    if (currentVoices.length === 0) {
      let spoken = false;
      const onVoices = () => {
        if (spoken) return;
        spoken = true;
        synth.removeEventListener?.('voiceschanged', onVoices);
        scheduleSpeak();
      };
      synth.addEventListener?.('voiceschanged', onVoices);
      speakStartTimer = window.setTimeout(() => {
        speakStartTimer = null;
        if (spoken) return;
        spoken = true;
        synth.removeEventListener?.('voiceschanged', onVoices);
        scheduleSpeak();
      }, 320);
      return;
    }

    scheduleSpeak();
  } catch {
    playServerTtsFallback(text, activeLang, finalVol);
  }
}

export function previewVoiceAnnouncement(langCode?: string, currency = 'USD'): void {
  const activeLang = normalizeAnnouncementLang(langCode || getSavedSiteLanguage());
  const sampleWinner = getPreviewWinnerLabel(activeLang);
  const sampleAmt = formatLocalizedSpokenAmount(5000, currency, activeLang);
  const phrase = buildLocalizedAnnouncementPhrase({
    langCode: activeLang,
    winnerName: sampleWinner,
    isMe: true,
    amountText: sampleAmt,
  });
  if (muted) {
    setSoundMuted(false);
  }
  const s = slotGainScale('winnerAnnouncement') || 0.9;
  speakCongratulations(phrase, s, activeLang);
}

// ---- Public Sound Triggers ----

export function sfxClick(): void {
  try {
    if (tryPlayCustomSfx('uiClick')) return;
    const s = slotGainScale('uiClick');
    playFilteredNoise({ duration: 0.018, volume: 0.05, centerFreq: 3100, q: 3.4, gainScale: s });
    playVoice({ freq: 1240, endFreq: 720, duration: 0.038, type: 'triangle', volume: 0.06, attack: 0.002, filterFreq: 3400, gainScale: s });
    playVoice({ freq: 460, duration: 0.026, type: 'sine', volume: 0.038, attack: 0.002, gainScale: s });
  } catch {
    // ignore SFX errors
  }
}

export function sfxJoinSeat(isSelf = true): void {
  if (tryPlayCustomSfx('joinSeat')) return;
  const s = slotGainScale('joinSeat');
  if (isSelf) {
    const harpChord = [392.0, 493.88, 587.33, 783.99, 987.77];
    harpChord.forEach((f, idx) => playHarpNote(f, 1.05, 0.068, idx * 0.055, 'sfx', s));
  } else {
    const base = [392.0, 440.0, 523.25][Math.floor(Math.random() * 3)];
    playHarpNote(base, 0.65, 0.042, 0, 'sfx', s);
    playHarpNote(base * 1.5, 0.78, 0.045, 0.065, 'sfx', s);
  }
}

export function sfxLockCountdown(): void {
  if (tryPlayCustomSfx('roundLock')) return;
  const s = slotGainScale('roundLock');
  const gliss = [261.63, 329.63, 392.0, 493.88, 523.25, 659.25, 783.99, 1046.5];
  gliss.forEach((f, idx) => playHarpNote(f, 1.25, 0.062, idx * 0.048, 'sfx', s));
}

function playHeartbeatLubDub(params: {
  delay?: number;
  gainScale: number;
  intensity: number; // 0..1 rises as countdown approaches 0
  doublePulse?: boolean;
}): void {
  const baseDelay = params.delay ?? 0;
  const g = params.gainScale;
  const t = Math.max(0, Math.min(1, params.intensity));
  const lubVol = (0.28 + t * 0.16) * g;
  const dubVol = (0.2 + t * 0.14) * g;
  const gapSec = 0.19 - t * 0.045; // tightens slightly as tension climbs

  // "Lub" — deep sub-chest thump
  playVoice({
    freq: 84 + t * 14,
    endFreq: 40,
    duration: 0.14,
    type: 'sine',
    volume: lubVol,
    delay: baseDelay,
    attack: 0.006,
    filterFreq: 190,
    filterEndFreq: 75,
    bus: 'sfx',
  });
  playVoice({
    freq: 148 + t * 18,
    endFreq: 56,
    duration: 0.085,
    type: 'triangle',
    volume: lubVol * 0.42,
    delay: baseDelay,
    attack: 0.004,
    filterFreq: 260,
    bus: 'sfx',
  });

  // "Dub" — crisp follow-up beat
  playVoice({
    freq: 70 + t * 12,
    endFreq: 35,
    duration: 0.125,
    type: 'sine',
    volume: dubVol,
    delay: baseDelay + gapSec,
    attack: 0.006,
    filterFreq: 165,
    filterEndFreq: 68,
    bus: 'sfx',
  });

  if (params.doublePulse && t > 0.65) {
    // Extra tension pulse during final critical seconds
    const secondOffset = 0.5;
    playVoice({
      freq: 88,
      endFreq: 42,
      duration: 0.12,
      type: 'sine',
      volume: lubVol * 0.78,
      delay: baseDelay + secondOffset,
      attack: 0.005,
      filterFreq: 185,
      bus: 'sfx',
    });
  }
}

export function playCountdownBeat(
  secRemaining: number,
  override?: Partial<CountdownAudioConfig>
): void {
  const cfg = { ...getCountdownAudioConfig(), ...(override || {}) };
  if (!cfg.enabled) return;

  const s = slotGainScale('countdown') || 0.85;
  const heartbeatThreshold = Math.max(1, Math.min(20, cfg.thresholdSec || 5));
  const clamped = Math.max(1, Math.round(secRemaining));
  const inHeartbeatPhase = clamped <= heartbeatThreshold;

  // Bell phase (seconds 20 -> 6, or > threshold): clean ticking Bell tune only
  if (!inHeartbeatPhase) {
    if (cfg.bellEnabled) {
      const progress = Math.max(0, Math.min(1, (20 - clamped) / Math.max(1, 20 - heartbeatThreshold)));
      const bellFreq = 587.33 * (1 + progress * 0.09);
      const bellVol = (0.058 + progress * 0.018) * cfg.bellVolume;
      playBellNote(bellFreq, 0.52, bellVol, 0, 'sfx', s);
    }
    return;
  }

  // Final phase (seconds 5 -> 1, or <= threshold): synchronized Heartbeat + Bell BOTH tunes
  const intensity = 1 - (clamped - 1) / Math.max(1, heartbeatThreshold - 1); // 0 at 5s -> 1 at 1s
  const useHeartbeat = cfg.heartbeatEnabled && cfg.style !== 'classic_bell';
  const useBell = cfg.bellEnabled;

  // Synchronized downbeat: heartbeat "lub" hits at t=0 right with the metallic bell chime
  if (useHeartbeat) {
    playHeartbeatLubDub({
      delay: 0,
      gainScale: s * cfg.heartbeatVolume,
      intensity,
      doublePulse: cfg.style === 'intense_heartbeat',
    });
  }

  if (useBell) {
    const semitoneLift = Math.min(5, Math.max(0, heartbeatThreshold - clamped)) * 0.06;
    const baseBellFreq = cfg.style === 'classic_bell' ? 659.25 : 698.46;
    const bellFreq = baseBellFreq * (1 + semitoneLift);
    const bellVol = (0.088 + intensity * 0.018) * cfg.bellVolume;
    playBellNote(bellFreq, 0.92, bellVol, 0, 'sfx', s);
    // Final second gets a bright double-ring bell climax
    if (clamped === 1) {
      playBellNote(bellFreq * 1.25, 1.15, bellVol * 0.95, 0.18, 'sfx', s);
    }
  }
}

export function previewCountdownHeartbeatBell(
  override?: Partial<CountdownAudioConfig>
): void {
  if (muted) setSoundMuted(false);
  unlockAndStartAudio();
  const cfg = { ...getCountdownAudioConfig(), ...(override || {}) };
  // Demonstrates first-phase Bell-only beats (8, 7, 6) followed by final synchronized Heartbeat + Bell (5, 3, 1)
  const previewSecs = [8, 7, 5, 3, 1];
  previewSecs.forEach((sec, idx) => {
    window.setTimeout(() => {
      playCountdownBeat(sec, { ...cfg, enabled: true });
    }, idx * 860);
  });
}

export function sfxTick(urgent = false, isFilling = false, secRemaining?: number): void {
  if (tryPlayCustomSfx('countdown')) return;
  const s = slotGainScale('countdown');
  if (isFilling) {
    playBellNote(440, 0.68, 0.042, 0, 'sfx', s);
    return;
  }
  const cdCfg = getCountdownAudioConfig();
  if (cdCfg.enabled && typeof secRemaining === 'number' && secRemaining > 0) {
    playCountdownBeat(secRemaining);
    return;
  }
  if (urgent) {
    const step = secRemaining ? Math.max(0, Math.min(4, 5 - secRemaining)) : 2;
    const bellFreq = 659.25 * Math.pow(1.075, step);
    playBellNote(bellFreq, 0.95, 0.088, 0, 'sfx', s);
    return;
  }
  playBellNote(783.99, 0.48, 0.045, 0, 'sfx', s);
}

export function sfxSpinStart(): void {
  if (tryPlayCustomSfx('spinStart')) return;
  const s = slotGainScale('spinStart');
  const notes = [392.0, 493.88, 587.33, 659.25, 783.99, 987.77, 1174.66];
  notes.forEach((f, idx) => playHarpNote(f, 0.82, 0.058, idx * 0.052, 'sfx', s));
}

export function sfxAnnouncement(
  winnerName?: string,
  isMe = false,
  winningAmountText?: string,
  winnerNamesList?: string[],
  amountMeta?: { minor: number; currency: string }
): void {
  const usedCustom = tryPlayCustomSfx('winnerAnnouncement');
  const s = slotGainScale('winnerAnnouncement');
  if (!usedCustom) {
    playBellNote(523.25, 1.2, 0.072, 0, 'sfx', s);
    playBellNote(659.25, 1.25, 0.068, 0.07, 'sfx', s);
    playBellNote(783.99, 1.35, 0.074, 0.14, 'sfx', s);
    playHarpNote(1046.5, 1.5, 0.06, 0.2, 'sfx', s);
    playHarpNote(1318.51, 1.4, 0.05, 0.26, 'sfx', s);
  }

  const activeLang = normalizeAnnouncementLang(getSavedSiteLanguage());
  const localizedAmt = amountMeta
    ? formatLocalizedSpokenAmount(amountMeta.minor, amountMeta.currency, activeLang)
    : winningAmountText
      ? winningAmountText.trim()
      : '';

  const phrase = buildLocalizedAnnouncementPhrase({
    langCode: activeLang,
    winnerName,
    isMe,
    amountText: localizedAmt,
    winnerNamesList,
  });

  speakCongratulations(phrase, s, activeLang);
}

export function sfxCoinsFly(): void {
  if (tryPlayCustomSfx('coinsFly')) return;
  const s = slotGainScale('coinsFly');
  const coinPitches = [1760, 2093, 2349.32, 1975.53, 2637.02, 2217.46, 2793.83, 3135.96];
  coinPitches.forEach((f, idx) => {
    const delay = idx * 0.072;
    playVoice({ freq: f, endFreq: f * 1.015, duration: 0.2, type: 'sine', volume: 0.048, delay, attack: 0.002, reverbMix: 0.42, gainScale: s });
    playVoice({ freq: f * 1.5, duration: 0.13, type: 'triangle', volume: 0.022, delay, attack: 0.002, filterFreq: 6500, reverbMix: 0.36, gainScale: s });
  });
  playFilteredNoise({ duration: 0.56, volume: 0.025, delay: 0.04, centerFreq: 1600, q: 1.0, filterType: 'bandpass', reverbMix: 0.35, gainScale: s });
}

export function sfxCoinsArrive(): void {
  if (tryPlayCustomSfx('coinsArrive')) return;
  const s = slotGainScale('coinsArrive');
  playBellNote(1046.5, 0.9, 0.068, 0, 'sfx', s);
  playBellNote(1318.51, 0.95, 0.052, 0.05, 'sfx', s);
  playHarpNote(1567.98, 1.0, 0.042, 0.09, 'sfx', s);
}

export function sfxNewRound(): void {
  if (tryPlayCustomSfx('newRound')) return;
  const s = slotGainScale('newRound');
  playTimpaniHit(98.0, 0.095, 0, 0.45, s);
  playSoftKick(0.08, 0.08, 'sfx', s);
  playWoodRim(0.052, 0.14, 'sfx', s);
  playSoftShaker(0.04, 0.16, 'sfx', s);
  playTimpaniHit(130.81, 0.115, 0.22, 0.62, s);
  playWoodRim(0.055, 0.26, 'sfx', s);
  playSoftShaker(0.045, 0.3, 'sfx', s);
  playBellNote(523.25, 0.95, 0.062, 0.24, 'sfx', s);
  playBellNote(659.25, 1.0, 0.064, 0.32, 'sfx', s);
  playBellNote(783.99, 1.15, 0.068, 0.4, 'sfx', s);
  playBellNote(1046.5, 1.35, 0.072, 0.49, 'sfx', s);
}

export function sfxWin(): void {
  if (tryPlayCustomSfx('winnerFanfare')) return;
  const s = slotGainScale('winnerFanfare');
  playTimpaniHit(130.81, 0.11, 0, 0.72, s);
  playHarpNote(523.25, 1.0, 0.072, 0.0, 'sfx', s);
  playHarpNote(659.25, 1.05, 0.072, 0.07, 'sfx', s);
  playHarpNote(783.99, 1.1, 0.075, 0.14, 'sfx', s);
  playBellNote(1046.5, 1.4, 0.085, 0.22, 'sfx', s);
  playBellNote(1318.51, 1.35, 0.064, 0.32, 'sfx', s);
  playBellNote(1567.98, 1.45, 0.06, 0.42, 'sfx', s);
}

export function sfxSettle(): void {
  if (tryPlayCustomSfx('otherWinner')) return;
  const s = slotGainScale('otherWinner');
  playHarpNote(392.0, 0.9, 0.055, 0, 'sfx', s);
  playHarpNote(493.88, 0.95, 0.05, 0.08, 'sfx', s);
  playBellNote(587.33, 1.0, 0.045, 0.16, 'sfx', s);
}

let openingPlayedInSession = false;

export function playOpeningMusic(force = false): void {
  try {
    if (muted) return;
    if (openingPlayedInSession && !force) return;
    if (!isSlotPlayable('openingMusic')) return;
    const ctx = ensureGraph();
    if (!ctx) return;
    // Wait for user gesture if browser keeps AudioContext suspended
    if (ctx.state === 'suspended' && !force) return;
    openingPlayedInSession = true;

    const url = getCustomSlotUrl('openingMusic');
    if (url) {
      try {
        const a = new Audio(url);
        a.volume = Math.max(0.08, Math.min(1, computeSlotVolume('openingMusic') || 0.72));
        a.loop = false;
        void a.play().catch(() => {
          openingPlayedInSession = false;
        });
        return;
      } catch {
        // fall through to synthesized opening music
      }
    }

    const s = slotGainScale('openingMusic') || 0.9;
    // Grand luxury velvet & golden casino opening fanfare (~2.8s)
    playTimpaniHit(98.0, 0.13, 0.0, 0.7, s);
    playPianoNote(196.0, 2.2, 0.052, 0.02, 'sfx');
    playPianoNote(246.94, 2.1, 0.045, 0.08, 'sfx');
    playPianoNote(293.66, 2.0, 0.045, 0.14, 'sfx');
    playHarpNote(293.66, 1.0, 0.06, 0.18, 'sfx', s);
    playHarpNote(392.0, 1.05, 0.065, 0.28, 'sfx', s);
    playHarpNote(493.88, 1.1, 0.068, 0.38, 'sfx', s);
    playHarpNote(587.33, 1.15, 0.072, 0.48, 'sfx', s);
    playHarpNote(783.99, 1.25, 0.076, 0.58, 'sfx', s);
    playTimpaniHit(130.81, 0.12, 0.72, 0.6, s);
    playBellNote(523.25, 1.4, 0.072, 0.74, 'sfx', s);
    playBellNote(659.25, 1.45, 0.074, 0.86, 'sfx', s);
    playBellNote(783.99, 1.5, 0.078, 0.98, 'sfx', s);
    playBellNote(1046.5, 1.75, 0.085, 1.12, 'sfx', s);
    playHarpNote(1318.51, 1.55, 0.055, 1.28, 'sfx', s);
    playPianoNote(261.63, 2.2, 0.05, 1.12, 'sfx');
    playPianoNote(329.63, 2.1, 0.044, 1.16, 'sfx');
    playPianoNote(392.0, 2.0, 0.044, 1.2, 'sfx');
    playPianoNote(523.25, 2.2, 0.04, 1.24, 'sfx');
  } catch {
    // ignore audio playback errors
  }
}

export function resetOpeningMusicFlag(): void {
  openingPlayedInSession = false;
}

// ---- Billiard / Pool Ball SFX ----

export function sfxBallDeal(): void {
  try {
    if (muted || !prefs.sfxEnabled) return;
    const s = slotGainScale('joinSeat');
    playFilteredNoise({ duration: 0.09, volume: 0.028, centerFreq: 1400, q: 1.2, filterType: 'bandpass', gainScale: s });
    playVoice({ freq: 1950, endFreq: 860, duration: 0.032, type: 'triangle', volume: 0.055, delay: 0.045, attack: 0.001, filterFreq: 4200, gainScale: s });
  } catch {
    // ignore SFX errors
  }
}

export function sfxBallClack(step = 0): void {
  try {
    if (muted || !prefs.sfxEnabled) return;
    const s = slotGainScale('uiClick');
    const pitch = 1 + ((step % 5) - 2) * 0.045;
    playFilteredNoise({ duration: 0.016, volume: 0.06, centerFreq: 3600 * pitch, q: 3.8, gainScale: s });
    playVoice({ freq: 2100 * pitch, endFreq: 980 * pitch, duration: 0.036, type: 'triangle', volume: 0.085, attack: 0.001, filterFreq: 5200, gainScale: s });
    playVoice({ freq: 620 * pitch, endFreq: 410 * pitch, duration: 0.028, type: 'sine', volume: 0.045, attack: 0.001, gainScale: s });
  } catch {
    // ignore SFX errors
  }
}

export function sfxBallLock(): void {
  try {
    if (muted || !prefs.sfxEnabled) return;
    const s = slotGainScale('roundLock');
    // Solid wooden pocket thud + crisp lock confirmation chime
    playTimpaniHit(145, 0.095, 0, 0.55, s);
    playVoice({ freq: 1800, endFreq: 720, duration: 0.035, type: 'triangle', volume: 0.06, attack: 0.001, gainScale: s });
    playBellNote(659.25, 0.55, 0.065, 0.05, 'sfx', s);
    playBellNote(987.77, 0.72, 0.072, 0.12, 'sfx', s);
  } catch {
    // ignore SFX errors
  }
}

export function sfxBoardBomb(): void {
  try {
    if (muted || !prefs.sfxEnabled) return;
    const s = slotGainScale('winnerFanfare');
    // Deep punchy detonation boom
    playVoice({ freq: 165, endFreq: 28, duration: 0.78, type: 'sine', volume: 0.24, attack: 0.004, reverbMix: 0.45, gainScale: s });
    playVoice({ freq: 92, endFreq: 22, duration: 0.65, type: 'triangle', volume: 0.14, attack: 0.003, filterFreq: 380, reverbMix: 0.35, gainScale: s });
    // Layered blast crackle & shockwave rumble
    playFilteredNoise({ duration: 0.52, volume: 0.2, delay: 0.0, centerFreq: 420, q: 0.7, filterType: 'lowpass', reverbMix: 0.48, gainScale: s });
    playFilteredNoise({ duration: 0.28, volume: 0.16, delay: 0.015, centerFreq: 1350, q: 0.9, filterType: 'bandpass', reverbMix: 0.35, gainScale: s });
    // Secondary crisp firework pops
    playFilteredNoise({ duration: 0.14, volume: 0.09, delay: 0.18, centerFreq: 2800, q: 1.4, filterType: 'highpass', reverbMix: 0.38, gainScale: s });
    playVoice({ freq: 140, endFreq: 44, duration: 0.32, type: 'sine', volume: 0.11, delay: 0.22, attack: 0.003, reverbMix: 0.4, gainScale: s });
    playFilteredNoise({ duration: 0.22, volume: 0.075, delay: 0.28, centerFreq: 3600, q: 1.2, filterType: 'highpass', reverbMix: 0.42, gainScale: s });
  } catch {
    // ignore SFX errors
  }
}

export function sfxApplause(durationSec = 2.2): void {
  try {
    if (muted || !prefs.sfxEnabled) return;
    const s = slotGainScale('winnerFanfare');
    const clapCount = 46;
    for (let i = 0; i < clapCount; i++) {
      const tNorm = i / Math.max(1, clapCount - 1);
      // Natural swell: rises quickly then gently trails off
      const envelope = tNorm < 0.25 ? 0.55 + tNorm * 1.8 : Math.max(0.18, 1 - (tNorm - 0.25) * 0.95);
      const jitter = Math.random() * 0.045;
      const delay = tNorm * durationSec + jitter;
      const freq = 1050 + Math.random() * 1750;
      const dur = 0.036 + Math.random() * 0.052;
      const vol = (0.042 + Math.random() * 0.042) * envelope;
      playFilteredNoise({
        duration: dur,
        volume: vol,
        delay,
        centerFreq: freq,
        q: 1.6 + Math.random() * 1.4,
        filterType: 'bandpass',
        reverbMix: 0.32,
        gainScale: s,
      });
    }
    // Warm soft cheering bed under the applause
    playFilteredNoise({
      duration: durationSec * 0.88,
      volume: 0.026,
      delay: 0.06,
      centerFreq: 860,
      q: 0.8,
      filterType: 'bandpass',
      reverbMix: 0.48,
      gainScale: s,
    });
  } catch {
    // ignore SFX errors
  }
}
