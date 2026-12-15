import { useState } from 'react';
import {
  Captions,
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
  const [confirmDelete, setConfirmDelete] = useState(false);

  const src = clip.thumbnailPath ? mediaUrl(clip.thumbnailPath, clip.createdAt) : '';

  const openFolder = async () => {
    try {
      await window.clipforge.clips.openFolder(clip.id);
    } catch (err) {
      pushToast('error', t('common.error'), err instanceof Error ? err.message : String(err));
    }
  };

  const exportClip = async () => {
    setBusy('export');
    try {
      const target = await window.clipforge.clips.export(clip.id);
      if (target) pushToast('success', t('clips.export'), t('clips.exported', { path: target }));
    } catch (err) {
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
    setBusy('delete');
    try {
      await window.clipforge.clips.delete(clip.id);
      setConfirmDelete(false);
      await refreshClips();
      await refreshStats();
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
              className="clip-hover-btn"
              title={t('clips.export')}
              onClick={(e) => {
                e.stopPropagation();
                void exportClip();
              }}
              disabled={!!busy}
            >
              {busy === 'export' ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
            </button>
            <button
              type="button"
              className="clip-hover-btn danger"
              title={t('clips.delete')}
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDelete(true);
              }}
            >
              <Trash2 size={15} />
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
        open={confirmDelete}
        title={t('clips.deleteConfirm')}
        message={t('clips.deleteConfirmDesc')}
        danger
        busy={busy === 'delete'}
        confirmLabel={t('clips.delete')}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void remove()}
      />
    </>
  );
}
