import { useEffect, useState } from 'react';
import { Eye, EyeOff, Megaphone, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  deletePlatformPopup,
  fetchPlatformPopups,
  savePlatformPopup,
} from '../lib/platformApi';
import type {
  PlatformPopupAnimation,
  PlatformPopupItem,
  PlatformPopupKind,
  PlatformPopupSize,
  PlatformPopupTarget,
} from '../types/platform';

interface PopupDraft {
  id?: string;
  kind: PlatformPopupKind;
  title: string;
  message: string;
  imageUrl: string;
  videoUrl: string;
  customHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  target: PlatformPopupTarget;
  targetUserIdsText: string;
  animationStyle: PlatformPopupAnimation;
  displaySize: PlatformPopupSize;
  durationSec: number;
  bgHex: string;
  accentHex: string;
  textHex: string;
  onlyFreeMode: boolean;
  enabled: boolean;
  priority: number;
}

const DEFAULT_DRAFT: PopupDraft = {
  kind: 'announcement',
  title: '',
  message: '',
  imageUrl: '',
  videoUrl: '',
  customHtml: '',
  ctaLabel: '',
  ctaUrl: '',
  target: 'all',
  targetUserIdsText: '',
  animationStyle: 'zoom',
  displaySize: 'medium',
  durationSec: 0,
  bgHex: '',
  accentHex: '',
  textHex: '',
  onlyFreeMode: false,
  enabled: true,
  priority: 10,
};

function parseTargetUserIds(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).slice(0, 200);
}

export function AdminPopupsPanel({
  canEdit,
  adminSessionToken,
  onNotify,
}: {
  canEdit: boolean;
  adminSessionToken?: string | null;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}) {
  const [items, setItems] = useState<PlatformPopupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<PopupDraft>({ ...DEFAULT_DRAFT });

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchPlatformPopups();
      setItems(list);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to load pop-ups.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async () => {
    if (!canEdit) {
      onNotify('err', 'Admin sign-in required.');
      return;
    }
    if (!draft.title.trim()) {
      onNotify('err', 'Title is required.');
      return;
    }
    if (!draft.message.trim() && !draft.customHtml.trim() && !draft.imageUrl.trim() && !draft.videoUrl.trim()) {
      onNotify('err', 'Add a message, image, video, or custom HTML for this pop-up.');
      return;
    }
    setSaving(true);
    try {
      const next = await savePlatformPopup(
        {
          ...(draft.id ? { id: draft.id } : {}),
          kind: draft.kind,
          title: draft.title.trim(),
          message: draft.message.trim(),
          imageUrl: draft.imageUrl.trim(),
          videoUrl: draft.videoUrl.trim(),
          customHtml: draft.customHtml,
          ctaLabel: draft.ctaLabel.trim(),
          ctaUrl: draft.ctaUrl.trim(),
          target: draft.target,
          targetUserIds: parseTargetUserIds(draft.targetUserIdsText),
          animationStyle: draft.animationStyle,
          displaySize: draft.displaySize,
          durationSec: Math.max(0, Math.min(300, Math.round(draft.durationSec || 0))),
          bgHex: draft.bgHex.trim(),
          accentHex: draft.accentHex.trim(),
          textHex: draft.textHex.trim(),
          onlyFreeMode: draft.onlyFreeMode,
          enabled: draft.enabled,
          priority: Math.max(1, Math.min(100, Math.round(draft.priority))),
        },
        adminSessionToken
      );
      setItems(next);
      onNotify(
        'ok',
        `${draft.kind === 'ad' ? 'Advertisement' : 'Announcement'} pop-up ${draft.id ? 'updated' : 'published'}.`
      );
      setDraft({ ...DEFAULT_DRAFT });
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to save pop-up.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: PlatformPopupItem) => {
    try {
      const next = await savePlatformPopup({ ...item, enabled: !item.enabled }, adminSessionToken);
      setItems(next);
      onNotify('ok', `${item.title} ${!item.enabled ? 'activated' : 'paused'}.`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to toggle pop-up.');
    }
  };

  const handleDelete = async (item: PlatformPopupItem) => {
    try {
      const next = await deletePlatformPopup(item.id, adminSessionToken);
      setItems(next);
      if (draft.id === item.id) setDraft({ ...DEFAULT_DRAFT });
      onNotify('ok', `Deleted pop-up "${item.title}".`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Failed to delete pop-up.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-amber-400" />
            <span>Ads &amp; Alerts Pop-ups (Rich Media &amp; Targeted Users)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Publish rich advertisements (animations, images, video, custom HTML/CSS, colors, links &amp; auto-close duration) on the game board or send announcements to all users or specific user IDs. Every pop-up includes an X close button.
          </p>
        </div>
        {draft.id && (
          <button
            type="button"
            onClick={() => setDraft({ ...DEFAULT_DRAFT })}
            className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Cancel Edit
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, kind: 'announcement', target: 'all', onlyFreeMode: false }))}
              className={`py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                draft.kind === 'announcement'
                  ? 'bg-emerald-600 border-emerald-400 text-white'
                  : 'bg-slate-950 border-slate-700 text-slate-300'
              }`}
            >
              Announcement
            </button>
            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, kind: 'ad', target: 'board', onlyFreeMode: true }))}
              className={`py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                draft.kind === 'ad'
                  ? 'bg-amber-500 border-amber-300 text-slate-950'
                  : 'bg-slate-950 border-slate-700 text-slate-300'
              }`}
            >
              Advertisement (Ad)
            </button>
          </div>

          <label className="block space-y-1 text-xs text-slate-300">
            <span>Title</span>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
              placeholder={draft.kind === 'ad' ? 'Special Bonus Offer!' : 'Important Platform Update'}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block space-y-1 text-xs text-slate-300">
            <span>Message (optional if using image/video/HTML)</span>
            <textarea
              rows={2}
              value={draft.message}
              onChange={(e) => setDraft((p) => ({ ...p, message: e.target.value }))}
              placeholder="Write the message users will see in the pop-up..."
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Banner Image URL (https:// or /)</span>
              <input
                type="text"
                value={draft.imageUrl}
                onChange={(e) => setDraft((p) => ({ ...p, imageUrl: e.target.value }))}
                placeholder="https://example.com/banner.jpg"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
              />
            </label>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Video URL (MP4/WebM, optional)</span>
              <input
                type="text"
                value={draft.videoUrl}
                onChange={(e) => setDraft((p) => ({ ...p, videoUrl: e.target.value }))}
                placeholder="https://example.com/promo.mp4"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs text-slate-300">
            <span>Custom HTML / CSS Design (optional, sandboxed iframe without JS)</span>
            <textarea
              rows={4}
              value={draft.customHtml}
              onChange={(e) => setDraft((p) => ({ ...p, customHtml: e.target.value }))}
              placeholder={'<div style="padding:14px;text-align:center;background:linear-gradient(135deg,#f59e0b,#ef4444);border-radius:12px;">\n  <h2 style="margin:0;color:#fff">WIN 2X BONUS</h2>\n</div>'}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-emerald-200 font-mono text-[11px] outline-none focus:border-emerald-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Button Label (optional)</span>
              <input
                type="text"
                value={draft.ctaLabel}
                onChange={(e) => setDraft((p) => ({ ...p, ctaLabel: e.target.value }))}
                placeholder="Learn More"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
              />
            </label>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Button Link (optional)</span>
              <input
                type="text"
                value={draft.ctaUrl}
                onChange={(e) => setDraft((p) => ({ ...p, ctaUrl: e.target.value }))}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs text-slate-300">
            <span>Target Specific User IDs / Account IDs (comma-separated, leave blank for ALL users)</span>
            <input
              type="text"
              value={draft.targetUserIdsText}
              onChange={(e) => setDraft((p) => ({ ...p, targetUserIdsText: e.target.value }))}
              placeholder="e.g. EP-10024, uid_abc123 (leave empty to send to everyone)"
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-mono outline-none focus:border-emerald-500"
            />
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Show Where</span>
              <select
                value={draft.target}
                onChange={(e) => setDraft((p) => ({ ...p, target: e.target.value as PlatformPopupTarget }))}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
              >
                <option value="board">Board Only</option>
                <option value="all">All Screens</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Animation</span>
              <select
                value={draft.animationStyle}
                onChange={(e) => setDraft((p) => ({ ...p, animationStyle: e.target.value as PlatformPopupAnimation }))}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
              >
                <option value="zoom">Zoom In</option>
                <option value="slide">Slide Up</option>
                <option value="bounce">Bounce</option>
                <option value="pulse">Pulse Loop</option>
                <option value="float">Float Loop</option>
                <option value="glow">Glow Loop</option>
                <option value="none">None</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Size</span>
              <select
                value={draft.displaySize}
                onChange={(e) => setDraft((p) => ({ ...p, displaySize: e.target.value as PlatformPopupSize }))}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-emerald-500"
              >
                <option value="compact">Compact</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Duration (s)</span>
              <input
                type="number"
                min={0}
                max={300}
                value={draft.durationSec}
                onChange={(e) => setDraft((p) => ({ ...p, durationSec: Math.max(0, Math.min(300, Number(e.target.value) || 0)) }))}
                title="0 = stays open until X is clicked"
                className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-mono outline-none focus:border-emerald-500"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="block space-y-1 text-xs text-slate-300">
              <span>BG Color</span>
              <input
                type="text"
                value={draft.bgHex}
                onChange={(e) => setDraft((p) => ({ ...p, bgHex: e.target.value }))}
                placeholder="#1a1508"
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-[11px] font-mono outline-none focus:border-emerald-500"
              />
            </label>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Accent Color</span>
              <input
                type="text"
                value={draft.accentHex}
                onChange={(e) => setDraft((p) => ({ ...p, accentHex: e.target.value }))}
                placeholder="#facc15"
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-[11px] font-mono outline-none focus:border-emerald-500"
              />
            </label>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Text Color</span>
              <input
                type="text"
                value={draft.textHex}
                onChange={(e) => setDraft((p) => ({ ...p, textHex: e.target.value }))}
                placeholder="#ffffff"
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-[11px] font-mono outline-none focus:border-emerald-500"
              />
            </label>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Priority</span>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.priority}
                onChange={(e) => setDraft((p) => ({ ...p, priority: Number(e.target.value) || 10 }))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-[11px] font-mono outline-none focus:border-emerald-500"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            {draft.kind === 'ad' && (
              <label className="flex items-center gap-2 text-xs text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.onlyFreeMode}
                  onChange={(e) => setDraft((p) => ({ ...p, onlyFreeMode: e.target.checked }))}
                  className="accent-amber-400 w-4 h-4"
                />
                <span>Show ads only in Free Mode</span>
              </label>
            )}
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft((p) => ({ ...p, enabled: e.target.checked }))}
                className="accent-emerald-500 w-4 h-4"
              />
              <span>Enabled immediately</span>
            </label>
          </div>

          <button
            type="button"
            disabled={saving || !canEdit}
            onClick={() => void handleSave()}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Publishing...' : draft.id ? 'Update Pop-up' : 'Publish Pop-up'}</span>
          </button>
        </div>

        <div className="xl:col-span-6 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Active &amp; Saved Pop-ups ({items.length})
          </h3>
          {loading ? (
            <div className="text-xs text-slate-400 py-8 text-center">Loading pop-ups...</div>
          ) : items.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">No advertisements or announcements published yet.</div>
          ) : (
            <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1">
              {items.map((it) => (
                <div
                  key={it.id}
                  className={`rounded-xl border p-4 space-y-2 ${
                    it.kind === 'ad'
                      ? 'bg-amber-950/20 border-amber-700/50'
                      : 'bg-slate-950 border-slate-700/80'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            it.kind === 'ad'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          }`}
                        >
                          {it.kind === 'ad' ? 'AD' : 'ANNOUNCEMENT'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-semibold text-slate-300">
                          {it.target === 'board' ? 'Board Only' : 'All Screens'}
                        </span>
                        {Array.isArray(it.targetUserIds) && it.targetUserIds.length > 0 && (
                          <span className="px-2 py-0.5 rounded bg-purple-950 text-[10px] font-semibold text-purple-200 border border-purple-600/50">
                            {it.targetUserIds.length} User ID(s)
                          </span>
                        )}
                        {it.videoUrl && (
                          <span className="px-2 py-0.5 rounded bg-sky-950 text-[10px] font-semibold text-sky-300 border border-sky-700/50">
                            Video
                          </span>
                        )}
                        {it.customHtml && (
                          <span className="px-2 py-0.5 rounded bg-pink-950 text-[10px] font-semibold text-pink-200 border border-pink-700/50">
                            HTML
                          </span>
                        )}
                        {it.durationSec ? (
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-amber-200">
                            {it.durationSec}s
                          </span>
                        ) : null}
                        {it.onlyFreeMode && (
                          <span className="px-2 py-0.5 rounded bg-sky-950 text-[10px] font-semibold text-sky-300 border border-sky-700/50">
                            Free Mode
                          </span>
                        )}
                        <span className="text-[10px] font-mono text-slate-400">P{it.priority}</span>
                      </div>
                      <h4 className="text-sm font-bold text-white">{it.title}</h4>
                      {it.message && (
                        <p className="text-xs text-slate-300 whitespace-pre-wrap line-clamp-3">{it.message}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggle(it)}
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          it.enabled
                            ? 'bg-emerald-950 border-emerald-600/60 text-emerald-300'
                            : 'bg-slate-800 border-slate-700 text-slate-400'
                        }`}
                        title={it.enabled ? 'Disable' : 'Enable'}
                      >
                        {it.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            id: it.id,
                            kind: it.kind,
                            title: it.title,
                            message: it.message,
                            imageUrl: it.imageUrl || '',
                            videoUrl: it.videoUrl || '',
                            customHtml: it.customHtml || '',
                            ctaLabel: it.ctaLabel || '',
                            ctaUrl: it.ctaUrl || '',
                            target: it.target,
                            targetUserIdsText: Array.isArray(it.targetUserIds) ? it.targetUserIds.join(', ') : '',
                            animationStyle: it.animationStyle || 'zoom',
                            displaySize: it.displaySize || 'medium',
                            durationSec: it.durationSec || 0,
                            bgHex: it.bgHex || '',
                            accentHex: it.accentHex || '',
                            textHex: it.textHex || '',
                            onlyFreeMode: Boolean(it.onlyFreeMode),
                            enabled: it.enabled,
                            priority: it.priority,
                          })
                        }
                        className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-sky-300 hover:bg-slate-700 cursor-pointer"
                        title="Edit"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(it)}
                        className="p-1.5 rounded-lg bg-red-950/60 border border-red-800/60 text-red-300 hover:bg-red-900/60 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
