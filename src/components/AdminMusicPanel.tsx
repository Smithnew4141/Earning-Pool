import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  HeartPulse,
  Link2,
  Music,
  Play,
  RotateCcw,
  Save,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  applyGlobalAudioConfig,
  fetchGlobalAudioConfig,
  getCountdownAudioConfig,
  previewAudioSlot,
  previewCountdownHeartbeatBell,
  stopPreviewAudio,
} from '../lib/audio';
import { fetchWithAdminAuth, saveCountdownAudioConfig } from '../lib/platformApi';
import {
  AUDIO_SLOT_META,
  type AudioGlobalConfig,
  type AudioSlotConfig,
  type AudioSlotKey,
  type CountdownAudioConfig,
  type CountdownAudioStyle,
} from '../types/platform';

interface AdminMusicPanelProps {
  isAdmin: boolean;
  adminEmailSessionActive?: boolean;
  adminSessionToken?: string | null;
  onActivityChanged?: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

export function AdminMusicPanel({
  isAdmin,
  adminEmailSessionActive = false,
  adminSessionToken = null,
  onActivityChanged,
  onNotify,
}: AdminMusicPanelProps) {
  const [config, setConfig] = useState<AudioGlobalConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [busySlot, setBusySlot] = useState<AudioSlotKey | null>(null);
  const [playingSlot, setPlayingSlot] = useState<AudioSlotKey | null>(null);
  const [urlDrafts, setUrlDrafts] = useState<Partial<Record<AudioSlotKey, string>>>({});
  const [volDrafts, setVolDrafts] = useState<Partial<Record<AudioSlotKey, number>>>({});
  const [countdownDraft, setCountdownDraft] = useState<CountdownAudioConfig>(() => getCountdownAudioConfig());
  const [savingCountdown, setSavingCountdown] = useState(false);
  const fileInputsRef = useRef<Partial<Record<AudioSlotKey, HTMLInputElement | null>>>({});

  const canWrite = isAdmin || adminEmailSessionActive;

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchGlobalAudioConfig(true)
      .then((cfg) => {
        if (!active || !cfg) return;
        setConfig(cfg);
        if (cfg.countdownConfig) {
          setCountdownDraft(cfg.countdownConfig);
        }
        const vols: Partial<Record<AudioSlotKey, number>> = {};
        const urls: Partial<Record<AudioSlotKey, string>> = {};
        for (const meta of AUDIO_SLOT_META) {
          const item = cfg.slots[meta.key];
          if (item) {
            vols[meta.key] = item.volume;
            urls[meta.key] = item.url.startsWith('https://') ? item.url : '';
          }
        }
        setVolDrafts(vols);
        setUrlDrafts(urls);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      stopPreviewAudio();
    };
  }, []);

  const authedFetch = (url: string, init: RequestInit) =>
    fetchWithAdminAuth(url, init, adminSessionToken);

  const applyServerConfig = (next: AudioGlobalConfig) => {
    setConfig(next);
    applyGlobalAudioConfig(next);
    if (next.countdownConfig) {
      setCountdownDraft(next.countdownConfig);
    }
    const vols: Partial<Record<AudioSlotKey, number>> = {};
    for (const meta of AUDIO_SLOT_META) {
      if (next.slots[meta.key]) {
        vols[meta.key] = next.slots[meta.key].volume;
      }
    }
    setVolDrafts(vols);
  };

  const handleSaveCountdownConfig = async () => {
    if (!canWrite) {
      onNotify('err', 'Admin sign-in is required to update countdown audio settings.');
      return;
    }
    setSavingCountdown(true);
    try {
      const next = await saveCountdownAudioConfig(
        {
          enabled: countdownDraft.enabled,
          thresholdSec: Math.max(1, Math.min(20, Math.round(countdownDraft.thresholdSec))),
          heartbeatEnabled: countdownDraft.heartbeatEnabled,
          bellEnabled: countdownDraft.bellEnabled,
          heartbeatVolume: countdownDraft.heartbeatVolume,
          bellVolume: countdownDraft.bellVolume,
          style: countdownDraft.style,
          bpmStart: Math.max(50, Math.min(120, Math.round(countdownDraft.bpmStart))),
          bpmEnd: Math.max(80, Math.min(180, Math.round(countdownDraft.bpmEnd))),
        },
        adminSessionToken
      );
      applyServerConfig(next);
      onNotify('ok', 'Countdown heartbeat & bell settings saved.');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to save countdown audio.');
    } finally {
      setSavingCountdown(false);
    }
  };

  const handleUploadFile = async (slot: AudioSlotKey, file: File) => {
    if (!canWrite) {
      onNotify('err', 'Admin sign-in is required to upload custom music.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      onNotify('err', 'Audio file must be 8 MB or smaller.');
      return;
    }
    setBusySlot(slot);
    try {
      const res = await authedFetch(
        `/api/audio/upload?slot=${encodeURIComponent(slot)}&fileName=${encodeURIComponent(file.name)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': file.type || 'audio/mpeg',
          },
          body: file,
        }
      );
      const data = (await res.json()) as { error?: string; config?: AudioGlobalConfig };
      if (!res.ok || !data.config) {
        throw new Error(data.error || 'Upload failed.');
      }
      applyServerConfig(data.config);
      setUrlDrafts((prev) => ({ ...prev, [slot]: '' }));
      onNotify('ok', `Uploaded "${file.name}" for ${AUDIO_SLOT_META.find((m) => m.key === slot)?.label || slot}.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Could not upload audio file.');
    } finally {
      setBusySlot(null);
      const input = fileInputsRef.current[slot];
      if (input) input.value = '';
    }
  };

  const handlePatchSlot = async (
    slot: AudioSlotKey,
    patch: { url?: string; volume?: number; enabled?: boolean }
  ) => {
    if (!canWrite) {
      onNotify('err', 'Admin sign-in is required to update audio settings.');
      return;
    }
    setBusySlot(slot);
    try {
      const res = await authedFetch('/api/audio/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ slot, ...patch }),
      });
      const data = (await res.json()) as AudioGlobalConfig & { error?: string };
      if (!res.ok || !data.slots) {
        throw new Error(data.error || 'Failed to save audio configuration.');
      }
      applyServerConfig(data);
      onNotify('ok', `Updated ${AUDIO_SLOT_META.find((m) => m.key === slot)?.label || slot}.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Could not update audio setting.');
    } finally {
      setBusySlot(null);
    }
  };

  const handleResetSlot = async (slot: AudioSlotKey) => {
    if (!canWrite) {
      onNotify('err', 'Admin sign-in is required to reset audio.');
      return;
    }
    setBusySlot(slot);
    stopPreviewAudio();
    setPlayingSlot(null);
    try {
      const res = await authedFetch(`/api/audio/slot/${encodeURIComponent(slot)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as AudioGlobalConfig & { error?: string };
      if (!res.ok || !data.slots) {
        throw new Error(data.error || 'Failed to reset audio slot.');
      }
      applyServerConfig(data);
      setUrlDrafts((prev) => ({ ...prev, [slot]: '' }));
      onActivityChanged?.();
      onNotify('ok', `Reset ${AUDIO_SLOT_META.find((m) => m.key === slot)?.label || slot} to built-in studio sound (logged in Activity Log).`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Could not reset audio.');
    } finally {
      setBusySlot(null);
    }
  };

  const handleTogglePreview = (slot: AudioSlotKey, slotCfg: AudioSlotConfig | undefined) => {
    if (playingSlot === slot) {
      stopPreviewAudio();
      setPlayingSlot(null);
      return;
    }
    const vol = volDrafts[slot] ?? slotCfg?.volume ?? (slot === 'backgroundMusic' ? 0.55 : 0.85);
    setPlayingSlot(slot);
    previewAudioSlot(slot, slotCfg?.url || '', vol);
    if (slot !== 'backgroundMusic' && !slotCfg?.url) {
      window.setTimeout(() => {
        setPlayingSlot((cur) => (cur === slot ? null : cur));
      }, 1600);
    }
  };

  const renderSlotCard = (meta: (typeof AUDIO_SLOT_META)[number], featured = false) => {
    const slotCfg = config?.slots[meta.key];
    const hasCustom = Boolean(slotCfg?.url);
    const isEnabled = slotCfg?.enabled ?? true;
    const volVal = volDrafts[meta.key] ?? slotCfg?.volume ?? (featured ? 0.55 : 0.85);
    const isBusy = busySlot === meta.key;
    const isPlaying = playingSlot === meta.key;
    const urlInput = urlDrafts[meta.key] ?? '';

    return (
      <div
        key={meta.key}
        className={`rounded-2xl border p-5 space-y-4 transition-colors ${
          featured
            ? 'bg-gradient-to-br from-[#0F241D] via-slate-900 to-slate-900 border-emerald-500/45'
            : 'bg-slate-900 border-slate-800 hover:border-slate-700'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                featured
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              }`}
            >
              {featured ? <Music className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-white">{meta.label}</h3>
                {hasCustom ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950 border border-emerald-600/60 text-[10px] font-mono text-emerald-300">
                    <CheckCircle2 className="w-3 h-3" />
                    Custom
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300">
                    Studio Synth
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">{meta.description}</p>
              {hasCustom && slotCfg?.fileName && (
                <p className="text-[11px] font-mono text-emerald-300/90 mt-1 truncate max-w-xs">
                  {slotCfg.fileName}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleTogglePreview(meta.key, slotCfg)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer border ${
                isPlaying
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
              }`}
            >
              {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{isPlaying ? 'Stop' : 'Preview'}</span>
            </button>

            <button
              type="button"
              disabled={isBusy || !canWrite}
              onClick={() => void handlePatchSlot(meta.key, { enabled: !isEnabled })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer border disabled:opacity-50 ${
                isEnabled
                  ? 'bg-emerald-950/70 border-emerald-600/60 text-emerald-300 hover:bg-emerald-900/60'
                  : 'bg-red-950/60 border-red-700/60 text-red-300 hover:bg-red-900/50'
              }`}
            >
              {isEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{isEnabled ? 'On' : 'Off'}</span>
            </button>
          </div>
        </div>

        {/* Upload file + direct URL */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-5">
            <input
              ref={(el) => {
                fileInputsRef.current[meta.key] = el;
              }}
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm,.flac"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadFile(meta.key, file);
              }}
            />
            <button
              type="button"
              disabled={isBusy || !canWrite}
              onClick={() => fileInputsRef.current[meta.key]?.click()}
              className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isBusy ? 'Uploading...' : hasCustom ? 'Replace Audio' : 'Upload Audio'}</span>
            </button>
          </div>

          <div className="sm:col-span-7 flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlDrafts((prev) => ({ ...prev, [meta.key]: e.target.value }))}
                placeholder="Or paste https:// audio URL"
                className="w-full min-h-[38px] pl-8 pr-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="button"
              disabled={isBusy || !canWrite || !urlInput.trim()}
              onClick={() => void handlePatchSlot(meta.key, { url: urlInput.trim() })}
              className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer disabled:opacity-40 shrink-0"
            >
              Set
            </button>
          </div>
        </div>

        {/* Volume & Reset */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <label className="flex items-center gap-2.5 flex-1 min-w-[180px] text-xs text-slate-300">
            <span className="text-[11px] font-medium text-slate-400 shrink-0">Default Vol</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volVal * 100)}
              onChange={(e) => {
                const nextV = Number(e.target.value) / 100;
                setVolDrafts((prev) => ({ ...prev, [meta.key]: nextV }));
              }}
              onMouseUp={() => void handlePatchSlot(meta.key, { volume: volVal })}
              onTouchEnd={() => void handlePatchSlot(meta.key, { volume: volVal })}
              className="flex-1 accent-emerald-400 cursor-pointer"
            />
            <span className="font-mono text-[11px] text-white w-9 text-right">
              {Math.round(volVal * 100)}%
            </span>
          </label>

          {hasCustom && (
            <button
              type="button"
              disabled={isBusy || !canWrite}
              onClick={() => void handleResetSlot(meta.key)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Default</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  const bgMeta = AUDIO_SLOT_META.filter((m) => m.group === 'background');
  const effectMetas = AUDIO_SLOT_META.filter((m) => m.group === 'effects');

  return (
    <div className="space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Music className="w-4 h-4 text-emerald-400" />
            <span>Custom Music &amp; Component Audio Integration</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Upload custom MP3, WAV, OGG, M4A, AAC, WebM, or FLAC audio (max 8 MB each) or set an HTTPS audio URL for every component. Players automatically hear your active custom tracks and can customize Background Music vs Effects volume in their Profile.
          </p>
        </div>
        {!canWrite && (
          <span className="px-3 py-1 rounded-lg bg-amber-950 border border-amber-700 text-xs font-medium text-amber-200">
            Admin sign-in required to edit
          </span>
        )}
      </div>

      {loading ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-sm text-slate-400">
          Loading audio configuration...
        </div>
      ) : (
        <>
          <section className="rounded-2xl border border-rose-500/45 bg-gradient-to-br from-[#231016] via-slate-900 to-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 flex items-center justify-center shrink-0">
                  <HeartPulse className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Countdown Audio: Bell (First 15s) + Heartbeat &amp; Bell (Final 5s)
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Plays a crisp bell tune during the first 15 seconds, then adds the synchronized lub-dub heartbeat with the bell during the final seconds.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => previewCountdownHeartbeatBell(countdownDraft)}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-xs font-bold text-rose-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Preview Beat</span>
                </button>
                <button
                  type="button"
                  disabled={!canWrite || savingCountdown}
                  onClick={() => void handleSaveCountdownConfig()}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingCountdown ? 'Saving...' : 'Save Settings'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
              <label className="block space-y-1 text-xs text-slate-300">
                <span>Effect Style</span>
                <select
                  value={countdownDraft.style}
                  onChange={(e) =>
                    setCountdownDraft((p) => ({
                      ...p,
                      style: e.target.value as CountdownAudioStyle,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-rose-400"
                >
                  <option value="heartbeat_bell">Synchronized Heartbeat + Bell</option>
                  <option value="intense_heartbeat">Intense Double-Pulse + Bell</option>
                  <option value="classic_bell">Classic Bell Only</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs text-slate-300">
                <span>Start Heartbeat + Bell At Last (seconds)</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={countdownDraft.thresholdSec}
                  onChange={(e) =>
                    setCountdownDraft((p) => ({
                      ...p,
                      thresholdSec: Math.max(1, Math.min(20, Number(e.target.value) || 5)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-mono outline-none focus:border-rose-400"
                />
              </label>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={countdownDraft.enabled}
                    onChange={(e) => setCountdownDraft((p) => ({ ...p, enabled: e.target.checked }))}
                    className="accent-emerald-500 w-4 h-4"
                  />
                  <span>Enabled</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={countdownDraft.heartbeatEnabled}
                    onChange={(e) =>
                      setCountdownDraft((p) => ({ ...p, heartbeatEnabled: e.target.checked }))
                    }
                    className="accent-rose-400 w-4 h-4"
                  />
                  <span>Heartbeat</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={countdownDraft.bellEnabled}
                    onChange={(e) => setCountdownDraft((p) => ({ ...p, bellEnabled: e.target.checked }))}
                    className="accent-amber-400 w-4 h-4"
                  />
                  <span>Bell</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex items-center gap-3 text-xs text-slate-300">
                <span className="w-28 shrink-0">Heartbeat Volume</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={countdownDraft.heartbeatVolume}
                  onChange={(e) =>
                    setCountdownDraft((p) => ({
                      ...p,
                      heartbeatVolume: parseFloat(e.target.value),
                    }))
                  }
                  className="flex-1 accent-rose-400 cursor-pointer"
                />
                <span className="font-mono text-[11px] text-white w-9 text-right">
                  {Math.round(countdownDraft.heartbeatVolume * 100)}%
                </span>
              </label>

              <label className="flex items-center gap-3 text-xs text-slate-300">
                <span className="w-28 shrink-0">Bell Volume</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={countdownDraft.bellVolume}
                  onChange={(e) =>
                    setCountdownDraft((p) => ({
                      ...p,
                      bellVolume: parseFloat(e.target.value),
                    }))
                  }
                  className="flex-1 accent-amber-400 cursor-pointer"
                />
                <span className="font-mono text-[11px] text-white w-9 text-right">
                  {Math.round(countdownDraft.bellVolume * 100)}%
                </span>
              </label>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300 px-1">
              Background Music Soundtrack
            </h3>
            {bgMeta.map((m) => renderSlotCard(m, true))}
          </section>

          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 px-1">
              Component Sound Effects &amp; Other Music ({effectMetas.length} Slots)
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {effectMetas.map((m) => renderSlotCard(m, false))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
