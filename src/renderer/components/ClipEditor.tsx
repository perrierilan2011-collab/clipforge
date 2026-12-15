import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Check,
  Crop,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Save,
  ScanFace,
  Scissors,
  SlidersHorizontal,
  ZoomIn,
} from 'lucide-react';
import { formatDuration } from '../../shared/catalog';
import { mediaUrl } from '../../shared/media';
import type { ClipEdit, Passage, Project, SubtitleStyle } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { errorText } from '../lib/helpers';
import { Modal, Segmented, Spinner } from './ui';

interface ClipEditorProps {
  open: boolean;
  project: Project;
  passage: Passage | null;
  subtitleStyle: SubtitleStyle;
  onClose: () => void;
  onSaved: (passage: Passage) => void;
}

function defaultEdit(passage: Passage | null): ClipEdit {
  if (passage?.edit) return { ...passage.edit };
  return {
    mode: 'auto',
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
  };
}

function applyEdit(edit: ClipEdit): ClipEdit {
  return {
    mode: edit.mode,
    zoom: Math.round(edit.zoom * 1000) / 1000,
    offsetX: Math.round(edit.offsetX * 1000) / 1000,
    offsetY: Math.round(edit.offsetY * 1000) / 1000,
  };
}

export function ClipEditor({ open, project, passage, subtitleStyle, onClose, onSaved }: ClipEditorProps) {
  const { t, pushToast } = useApp();
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [box, setBox] = useState({ width: 300, height: 534 });
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(10);
  const [edit, setEdit] = useState<ClipEdit>(() => defaultEdit(passage));
  const [playing, setPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!passage) return;
    setStart(passage.start);
    setEnd(passage.end);
    setEdit(defaultEdit(passage));
    setPreviewUrl(null);
    setPreviewError(null);
    setPlaying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passage?.id, open]);

  useEffect(() => {
    if (!open || !passage) return;
    const element = stageRef.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBox({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open, passage?.id]);

  const duration = Math.max(0, end - start);
  const invalid = !Number.isFinite(duration) || duration < 3;
  const videoTime = useMemo(() => Math.min(end, Math.max(start, start + duration * 0.25)), [start, end, duration]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !open) return;
    const onLoaded = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = Math.min(start + 0.1, Math.max(0, video.duration - 0.1));
      }
    };
    const onTime = () => {
      if (video.currentTime >= end) {
        video.pause();
        video.currentTime = start;
        setPlaying(false);
      }
    };
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('timeupdate', onTime);
    return () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('timeupdate', onTime);
    };
  }, [open, start, end]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (playing) {
      video.pause();
      setPlaying(false);
      return;
    }
    setPreviewUrl(null);
    if (video.currentTime < start || video.currentTime >= end) video.currentTime = start;
    void video.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  const setBoundary = (which: 'start' | 'end') => {
    const video = videoRef.current;
    if (!video) return;
    const at = Math.round(video.currentTime * 10) / 10;
    if (which === 'start') {
      setStart(Math.min(at, end - 3));
    } else {
      setEnd(Math.max(at, start + 3));
    }
  };

  const resetFraming = () => {
    setEdit({
      mode: 'auto',
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
    });
  };

  const buildPreview = async () => {
    if (!passage || invalid) return;
    setPreviewing(true);
    setPreviewError(null);
    setPreviewUrl(null);
    try {
      const result = await window.clipforge.projects.preview({
        projectId: project.id,
        passageId: passage.id,
        start,
        end,
        params: { ...project.params, subtitlesEnabled: true },
        subtitleStyle,
        edit: applyEdit(edit),
      });
      if (result.ok && result.filePath) {
        setPreviewUrl(mediaUrl(result.filePath, Date.now()));
        setPlaying(false);
        videoRef.current?.pause();
      } else {
        setPreviewError(result.error ?? t('project.previewError'));
      }
    } catch (err) {
      setPreviewError(errorText(err));
    } finally {
      setPreviewing(false);
    }
  };

  const save = async () => {
    if (!passage || invalid) {
      pushToast('warning', t('project.invalidTimes'));
      return;
    }
    setSaving(true);
    try {
      const isDefault =
        edit.offsetX === 0 &&
        edit.offsetY === 0 &&
        Math.abs(edit.zoom - 1) < 0.001 &&
        edit.mode === 'auto';
      const updated = await window.clipforge.projects.updatePassage(passage.id, {
        start,
        end,
        edit: isDefault ? null : applyEdit(edit),
      });
      onSaved(updated);
      pushToast('success', t('editor.saved'));
      onClose();
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const aspect = project.params.aspect;
  const targetRatio = aspect === '9:16' ? 9 / 16 : aspect === '16:9' ? 16 / 9 : 1;
  const stageStyle: CSSProperties = {
    aspectRatio: `${targetRatio}`,
    width: aspect === '16:9' ? '100%' : Math.round(420 * targetRatio),
    maxWidth: '100%',
    maxHeight: 440,
  };

  const sourceW = project.width || 1920;
  const sourceH = project.height || 1080;
  const cover = Math.max(box.width / sourceW, box.height / sourceH) * edit.zoom;
  const displayW = sourceW * cover;
  const displayH = sourceH * cover;
  const offsetXPx = (box.width - displayW) / 2 + (edit.offsetX * Math.max(0, displayW - box.width)) / 2;
  const offsetYPx = (box.height - displayH) / 2 + (edit.offsetY * Math.max(0, displayH - box.height)) / 2;
  const videoStyle: CSSProperties = {
    width: displayW,
    height: displayH,
    left: offsetXPx,
    top: offsetYPx,
  };

  const src = passage && project.sourcePath ? mediaUrl(project.sourcePath, project.updatedAt) : '';
  const startPct = project.duration > 0 ? (start / project.duration) * 100 : 0;
  const endPct = project.duration > 0 ? (end / project.duration) * 100 : 100;

  return (
    <Modal
      open={open}
      size="xl"
      icon={<Scissors size={20} />}
      title={t('editor.title')}
      subtitle={passage ? `${t('project.passage', { n: passage.index + 1 })} · ${formatDuration(duration)}` : undefined}
      onClose={onClose}
      bodyClassName="clip-editor-body"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn-outline" onClick={() => void buildPreview()} disabled={previewing || invalid}>
            {previewing ? <Spinner size={16} /> : <Play size={15} />}
            {previewing ? t('editor.previewing') : t('editor.preview')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving || invalid}>
            {saving ? <Spinner size={16} /> : <Save size={15} />}
            {t('editor.save')}
          </button>
        </>
      }
    >
      {!src ? (
        <div className="notice notice-amber">
          <SlidersHorizontal size={16} />
          {t('editor.noSource')}
        </div>
      ) : (
        <div className="clip-editor-layout">
          <div className="clip-editor-main">
            <div className="clip-editor-stage-wrap">
              <div ref={stageRef} className={`clip-editor-stage aspect-${aspect.replace(':', '-')}`} style={stageStyle}>
                {previewUrl ? (
                  <video className="clip-editor-preview" src={previewUrl} controls autoPlay playsInline />
                ) : (
                  <>
                    <video
                      ref={videoRef}
                      className="clip-editor-video"
                      src={src}
                      style={videoStyle}
                      playsInline
                      preload="metadata"
                    />
                    <div className="clip-editor-guides">
                      <span className="guide-line guide-v" style={{ left: '33.33%' }} />
                      <span className="guide-line guide-v" style={{ left: '66.66%' }} />
                      <span className="guide-line guide-h" style={{ top: '33.33%' }} />
                      <span className="guide-line guide-h" style={{ top: '66.66%' }} />
                    </div>
                    <button type="button" className="clip-editor-play" onClick={togglePlay}>
                      {playing ? <Pause size={19} /> : <Play size={19} />}
                    </button>
                    <span className="clip-editor-badge">
                      {edit.mode === 'auto' ? t('editor.modeAuto') : t('editor.modeManual')} · ×{edit.zoom.toFixed(2)}
                    </span>
                  </>
                )}
              </div>
              {previewError && <div className="clip-editor-error">{previewError}</div>}
              {previewUrl && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreviewUrl(null)}>
                  <RotateCcw size={14} />
                  {t('editor.backToEdit')}
                </button>
              )}
            </div>

            <div className="clip-editor-timeline">
              <div className="clip-editor-timeline-head">
                <span>{t('editor.timeline')}</span>
                <span className="mono">
                  {formatDuration(start)} → {formatDuration(end)} · {formatDuration(duration)}
                </span>
              </div>
              <div className="clip-editor-track">
                <span className="clip-editor-track-selection" style={{ left: `${startPct}%`, width: `${Math.max(0, endPct - startPct)}%` }} />
                <span className="clip-editor-track-handle" style={{ left: `${startPct}%` }} />
                <span className="clip-editor-track-handle" style={{ left: `${endPct}%` }} />
              </div>
              <div className="clip-editor-trim-row">
                <label className="field">
                  <span className="field-label">{t('project.startTime')}</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={Math.max(0, project.duration)}
                    step={0.1}
                    value={start.toFixed(1)}
                    onChange={(e) => setStart(Math.max(0, Math.min(end - 3, Number(e.target.value) || 0)))}
                  />
                </label>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBoundary('start')} title={t('editor.setStart')}>
                  <Scissors size={14} />
                  {t('editor.setStart')}
                </button>
                <label className="field">
                  <span className="field-label">{t('project.endTime')}</span>
                  <input
                    className="input"
                    type="number"
                    min={start + 3}
                    max={Math.max(0, project.duration)}
                    step={0.1}
                    value={end.toFixed(1)}
                    onChange={(e) => setEnd(Math.min(project.duration, Math.max(start + 3, Number(e.target.value) || start + 3)))}
                  />
                </label>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBoundary('end')} title={t('editor.setEnd')}>
                  <Scissors size={14} />
                  {t('editor.setEnd')}
                </button>
              </div>
            </div>
          </div>

          <aside className="clip-editor-side">
            <div className="clip-editor-section">
              <div className="clip-editor-section-head">
                <Crop size={15} />
                <span>{t('editor.framing')}</span>
              </div>
              <Segmented
                options={[
                  { value: 'auto', label: t('editor.modeAuto'), icon: <ScanFace size={14} /> },
                  { value: 'manual', label: t('editor.modeManual'), icon: <Crop size={14} /> },
                ]}
                value={edit.mode}
                onChange={(mode) => setEdit((current) => ({ ...current, mode }))}
                size="sm"
              />
              <p className="hint">{edit.mode === 'auto' ? t('editor.modeAutoHint') : t('editor.modeManualHint')}</p>
              <div className="slider-row">
                <div className="slider-head">
                  <span className="field-label">
                    <ZoomIn size={12} /> {t('editor.zoom')}
                  </span>
                  <span className="slider-value">×{edit.zoom.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={2.5}
                  step={0.01}
                  value={edit.zoom}
                  onChange={(e) => setEdit((current) => ({ ...current, zoom: Number(e.target.value) }))}
                />
              </div>
              <div className="slider-row">
                <div className="slider-head">
                  <span className="field-label">{t('editor.panX')}</span>
                  <span className="slider-value">{Math.round(edit.offsetX * 100)} %</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.01}
                  value={edit.offsetX}
                  onChange={(e) => setEdit((current) => ({ ...current, offsetX: Number(e.target.value) }))}
                />
              </div>
              <div className="slider-row">
                <div className="slider-head">
                  <span className="field-label">{t('editor.panY')}</span>
                  <span className="slider-value">{Math.round(edit.offsetY * 100)} %</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.01}
                  value={edit.offsetY}
                  onChange={(e) => setEdit((current) => ({ ...current, offsetY: Number(e.target.value) }))}
                />
              </div>
              <button type="button" className="btn btn-ghost btn-sm btn-block" onClick={resetFraming}>
                <RotateCcw size={14} />
                {t('editor.resetFraming')}
              </button>
            </div>

            <div className="clip-editor-summary">
              <div>
                <span>{t('editor.format')}</span>
                <strong>{aspect}</strong>
              </div>
              <div>
                <span>{t('editor.duration')}</span>
                <strong>{formatDuration(duration)}</strong>
              </div>
              <div>
                <span>{t('editor.framingMode')}</span>
                <strong>{edit.mode === 'auto' ? t('editor.modeAuto') : t('editor.modeManual')}</strong>
              </div>
            </div>
            <div className="clip-editor-tip">
              <Check size={14} />
              {t('editor.tip')}
            </div>
          </aside>
        </div>
      )}
    </Modal>
  );
}
