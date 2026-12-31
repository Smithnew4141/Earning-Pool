import { useState } from 'react';
import { Camera, CheckCircle2, Mic, ShieldCheck, XCircle } from 'lucide-react';
import type { MediaPermissionState } from '../types/platform';

interface MediaPermissionModalProps {
  open: boolean;
  onComplete: (result: {
    cameraPermission: MediaPermissionState;
    micPermission: MediaPermissionState;
  }) => void;
}

export function MediaPermissionModal({ open, onComplete }: MediaPermissionModalProps) {
  const [busy, setBusy] = useState(false);
  const [camState, setCamState] = useState<MediaPermissionState>('prompt');
  const [micState, setMicState] = useState<MediaPermissionState>('prompt');
  const [message, setMessage] = useState<string | null>(null);

  if (!open) return null;

  const stopTracks = (stream: MediaStream | null) => {
    if (!stream) return;
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore stop errors
      }
    });
  };

  const handleRequestPermissions = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCamState('unsupported');
      setMicState('unsupported');
      setMessage('Camera and microphone are not supported by this browser.');
      onComplete({ cameraPermission: 'unsupported', micPermission: 'unsupported' });
      return;
    }

    setBusy(true);
    setMessage(null);
    let nextCam: MediaPermissionState = 'denied';
    let nextMic: MediaPermissionState = 'denied';

    try {
      // Request both Camera & Microphone together first
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      nextCam = stream.getVideoTracks().length > 0 ? 'granted' : 'unsupported';
      nextMic = stream.getAudioTracks().length > 0 ? 'granted' : 'unsupported';
      stopTracks(stream);
    } catch {
      // Gracefully check each device separately in case only one is available or allowed
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        nextMic = audioStream.getAudioTracks().length > 0 ? 'granted' : 'unsupported';
        stopTracks(audioStream);
      } catch {
        nextMic = 'denied';
      }
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
        nextCam = videoStream.getVideoTracks().length > 0 ? 'granted' : 'unsupported';
        stopTracks(videoStream);
      } catch {
        nextCam = 'denied';
      }
    }

    setCamState(nextCam);
    setMicState(nextMic);
    setBusy(false);

    if (nextCam === 'granted' && nextMic === 'granted') {
      onComplete({ cameraPermission: nextCam, micPermission: nextMic });
      return;
    }

    if (nextCam === 'granted' || nextMic === 'granted') {
      setMessage('Permission saved. You can update the other device anytime in browser settings.');
      setTimeout(() => {
        onComplete({ cameraPermission: nextCam, micPermission: nextMic });
      }, 900);
      return;
    }

    setMessage('Access was blocked or no device was found. You can still continue playing or allow access in your browser settings.');
    setTimeout(() => {
      onComplete({ cameraPermission: nextCam, micPermission: nextMic });
    }, 1200);
  };

  const renderBadge = (state: MediaPermissionState) => {
    if (state === 'granted') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" /> Allowed
        </span>
      );
    }
    if (state === 'denied') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-400">
          <XCircle className="w-3.5 h-3.5" /> Blocked
        </span>
      );
    }
    if (state === 'unsupported') {
      return <span className="text-[11px] font-semibold text-slate-400">Unsupported</span>;
    }
    return <span className="text-[11px] font-semibold text-amber-300">Required</span>;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Camera and Microphone Access"
      className="ep-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 overflow-y-auto bg-black/75 backdrop-blur-sm"
    >
      <div className="ep-modal-panel w-full max-w-md max-h-full flex flex-col rounded-2xl border border-[#C5912C]/50 bg-[#0D0B12] text-slate-100 shadow-2xl overflow-hidden">
        <div className="ep-modal-header shrink-0 px-4 sm:px-6 pt-4 sm:pt-5 pb-3 border-b border-slate-800/80 flex items-center gap-3">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-[#FDE047] shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-white truncate">Enable Camera &amp; Microphone</h2>
            <p className="text-[11px] sm:text-xs text-slate-400">Quick verification before you start playing</p>
          </div>
        </div>

        <div className="ep-modal-body flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-3 sm:space-y-4">
          <p className="text-xs leading-relaxed text-slate-300">
            Allow access to your device&apos;s Camera and Microphone for fair-play verification and voice features.
            Hardware streams are released immediately after permission is confirmed.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Camera className="w-4 h-4 text-[#FDE08D]" />
                <span className="text-xs font-semibold text-white">Camera</span>
              </div>
              {renderBadge(camState)}
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Mic className="w-4 h-4 text-[#FDE08D]" />
                <span className="text-xs font-semibold text-white">Microphone</span>
              </div>
              {renderBadge(micState)}
            </div>
          </div>

          {message && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-200">
              {message}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleRequestPermissions}
              className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-xs font-extrabold hover:brightness-110 transition cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Requesting Access...' : 'Allow Camera & Mic'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onComplete({ cameraPermission: 'skipped', micPermission: 'skipped' })}
              className="py-2.5 px-4 rounded-xl border border-slate-700 bg-slate-900 text-slate-300 text-xs font-semibold hover:bg-slate-800 hover:text-white transition cursor-pointer disabled:opacity-60"
            >
              Skip for Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
