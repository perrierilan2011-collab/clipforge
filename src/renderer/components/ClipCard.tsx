import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Captions,
  Check,
  Download,
  FolderOpen,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { Clip } from '../../shared/types';
import { formatDuration } from '../../shared/catalog';
import { mediaUrl } from '../../shared/media';
import { useApp } from '../state/AppContext';
import { formatDate } from '../lib/helpers';
import { ConfirmDialog } from './ui';

export function ClipCard({ clip, compact }: { clip: Clip; compact?: boolean }) {
  const { t, settings, openClip, pushToast, refreshClips, refreshStats } = useApp();
  const [busy, setBusy] = useState<null | 'regenerate' | 'delete' | 'export'>(null);
  const [exportPct, setExportPct] = useState(0);
  const [exportDone, setExportDone] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const exportDoneTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (exportDoneTimer.current !== null) window.clearTimeout(exportDoneTimer.current);
    },
    [],
  );

  const src = clip.thumbnailPath ? mediaUrl(clip.thumbnailPath, clip.createdAt) : '';

  const openFolder = async () => {
    try {
      await window.clipforge.clips.openFolder(clip.id);
    } catch (err) {
      pushToast('error', t('common.error'), err instanceof Error ? err.message : String(err));
    }
  };

  const exportClip = async () => {
    if (busy === 'export') return;
    if (exportDoneTimer.current !== null) {
      window.clearTimeout(exportDoneTimer.current);
      exportDoneTimer.current = null;
    }
    setExportDone(false);
    setExportPct(0);
    setBusy('export');
    const started = performance.now();
    const interval = window.setInterval(() => {
      const elapsed = performance.now() - started;
      setExportPct(Math.min(92, Math.round(92 * (1 - Math.exp(-elapsed / 850)))));
    }, 70);
    try {
      const target = await window.clipforge.clips.export(clip.id);
      window.clearInterval(interval);
      if (target) {
        setExportPct(100);
        setExportDone(true);
        exportDoneTimer.current = window.setTimeout(() => {
          setExportDone(false);
          setExportPct(0);
          exportDoneTimer.current = null;
        }, 1600);
        pushToast('success', t('clips.export'), t('clips.exported', { path: target }));
      } else {
        setExportPct(0);
      }
    } catch (err) {
      window.clearInterval(interval);
      setExportPct(0);
      pushToast('error', t('clips.exportFailed'), err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const regenerate = async () => {
    setBusy('regenerate');
    try {
      await window.clipforge.clips.regenerate(clip.id);
      await refreshClips();
      await refreshStats();
      pushToast('success', t('clips.regenerated'));
    } catch (err) {
      pushToast('error', t('clips.regenerateError'), err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (busy === 'delete') return;
    setBusy('delete');
    try {
      await window.clipforge.clips.delete(clip.id);
      await refreshClips();
      await refreshStats();
      setDeleteOpen(false);
      pushToast('success', t('clips.deleted'));
    } catch (err) {
      pushToast('error', t('common.error'), err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className={`clip-card ${compact ? 'clip-card-compact' : ''}`} onClick={() => openClip(clip.id)}>
        <div className="clip-media">
          {src ? (
            <img src={src} alt="" draggable={false} loading="lazy" />
          ) : (
            <div className="clip-media-placeholder" />
          )}
          <div className="clip-media-shade" />
          <button
            type="button"
            className="clip-play"
            title={t('clips.play')}
            onClick={(e) => {
              e.stopPropagation();
              openClip(clip.id);
            }}
          >
            <Play size={20} fill="currentColor" />
          </button>
          <span className="clip-duration">{formatDuration(clip.duration)}</span>
          <span className="clip-aspect">{clip.aspect}</span>
          <div className="clip-hover-actions">
            <button
              type="button"
              className="clip-hover-btn"
              title={t('clips.openFolder')}
              onClick={(e) => {
                e.stopPropagation();
                void openFolder();
              }}
            >
              <FolderOpen size={15} />
            </button>
            <button
              type="button"
              className="clip-hover-btn"
              title={t('clips.editSubtitles')}
              onClick={(e) => {
                e.stopPropagation();
                openClip(clip.id, 'subtitles');
              }}
            >
              <Captions size={15} />
            </button>
            <button
              type="button"
              className="clip-hover-btn"
              title={t('clips.regenerate')}
              onClick={(e) => {
                e.stopPropagation();
                void regenerate();
              }}
              disabled={!!busy}
            >
              {busy === 'regenerate' ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
            </button>
            <button
              type="button"
              className={`clip-hover-btn ${busy === 'export' ? 'is-exporting' : ''} ${exportDone ? 'is-exported' : ''}`}
              title={busy === 'export' ? t('clips.exporting', { percent: exportPct }) : t('clips.export')}
              style={{ '--export-pct': exportPct } as CSSProperties}
              onClick={(e) => {
                e.stopPropagation();
                void exportClip();
              }}
              disabled={!!busy && busy !== 'export'}
            >
              {busy === 'export' ? (
                <Loader2 size={15} className="spin" />
              ) : exportDone ? (
                <Check size={15} />
              ) : (
                <Download size={15} />
              )}
              {busy === 'export' && <span className="clip-hover-progress" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="clip-hover-btn danger"
              title={t('clips.delete')}
              aria-label={t('clips.delete')}
              disabled={!!busy}
              onClick={(e) => {
                e.stopPropagation();
                setDeleteOpen(true);
              }}
            >
              {busy === 'delete' ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}
            </button>
          </div>
        </div>
        <div className="clip-body">
          <div className="clip-title-line">
            <div className="clip-title" title={clip.title || clip.name}>
              {clip.title || clip.name}
            </div>
          </div>
          {clip.hook && <div className="clip-hook">{clip.hook}</div>}
          <div className="clip-meta">
            <span>{formatDate(clip.createdAt, settings.language)}</span>
            <span className="meta-dot" />
            <span>
              {clip.width}×{clip.height}
            </span>
            {clip.analysisEngine && (
              <>
                <span className="meta-dot" />
                <span className="clip-engine">
                  {clip.analysisEngine === 'ollama' ? t('clips.analysis.ai') : t('clips.analysis.heuristic')}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        danger
        busy={busy === 'delete'}
        title={t('clips.deleteConfirm')}
        message={t('clips.deleteConfirmDesc')}
        confirmLabel={t('clips.delete')}
        onConfirm={() => void remove()}
        onCancel={() => setDeleteOpen(false)}
      />
    </>
  );
}
