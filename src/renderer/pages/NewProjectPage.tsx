import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Captions,
  Check,
  Crop,
  Film,
  Flame,
  FolderOpen,
  Heart,
  Laugh,
  Lightbulb,
  Link2,
  Loader2,
  MonitorPlay,
  Music,
  Plus,
  Quote,
  ScanFace,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Timer,
  Upload,
  Wand2,
  Zap,
} from 'lucide-react';
import {
  allSubtitlePresets,
  CLIP_STYLES,
  formatBytes,
  formatDuration,
  QUALITIES,
} from '../../shared/catalog';
import { estimateProcessing } from '../../shared/estimate';
import {
  DEFAULT_MUSIC,
  MUSIC_GENRES,
  MUSIC_VOLUME_MAX,
  MUSIC_VOLUME_MIN,
} from '../../shared/music';
import type {
  AspectRatio,
  ClipStyle,
  GenerationParams,
  MontageIntensity,
  SourceValidation,
  SubtitleStyle,
} from '../../shared/types';
import { mediaUrl } from '../../shared/media';
import { useApp } from '../state/AppContext';
import { errorText } from '../lib/helpers';
import { Chip, PageHeader, Segmented, Select, Spinner, Toggle } from '../components/ui';
import { SubtitleStyleModal } from '../components/SubtitleStyleModal';
import { PresetGrid } from '../components/SubtitlePreview';

const STYLE_ICONS: Record<ClipStyle, typeof Sparkles> = {
  auto: Sparkles,
  hook: Flame,
  interesting: Lightbulb,
  funny: Laugh,
  important: Zap,
  emotional: Heart,
  punchlines: Quote,
};

const CLIP_COUNTS = [1, 3, 5, 10, 15];
const CLIP_DURATIONS = [15, 30, 45, 60, 90];

export function NewProjectPage() {
  const { t, settings, social, navigate, pushToast, refreshProjects, refreshQueue, refreshStats, setSetupOpen } = useApp();
  const [sourceTab, setSourceTab] = useState<'youtube' | 'file'>('youtube');
  const [url, setUrl] = useState('');
  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<SourceValidation | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [rights, setRights] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [folderId, setFolderId] = useState('none');
  const [countCustom, setCountCustom] = useState(false);
  const [durationCustom, setDurationCustom] = useState(false);

  const [params, setParams] = useState<GenerationParams>(() => ({
    clipCount: settings.defaultClipCount,
    clipDuration: settings.defaultClipDuration,
    aspect: settings.defaultAspect,
    quality: settings.exportQuality,
    style: settings.defaultStyle,
    reframe: 'auto',
    effects: { zoom: false, fade: true, vignette: false, montage: 'dynamic' },
    music: { ...DEFAULT_MUSIC },
    subtitlesEnabled: true,
    subtitlePreset: settings.subtitleStyle.preset,
    reviewBeforeRender: false,
  }));
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>(settings.subtitleStyle);
  const [styleModalOpen, setStyleModalOpen] = useState(false);

  const patch = (p: Partial<GenerationParams>) => setParams((prev) => ({ ...prev, ...p }));
  const meta = validation?.ok ? validation.meta : null;
  const canGenerate = !!validation?.ok && rights && !submitting;

  useEffect(() => {
    if (meta?.title && !projectName.trim()) setProjectName(meta.title.slice(0, 160));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.title]);
  const estimate = useMemo(
    () =>
      estimateProcessing({
        sourceDuration: meta?.duration ?? 0,
        clipCount: params.clipCount,
        clipDuration: params.clipDuration,
        quality: params.quality,
        aspect: params.aspect,
        whisperModel: settings.whisperModel,
        hasAi: settings.ollamaEnabled,
        reframe: params.reframe,
        subtitles: params.subtitlesEnabled,
        sourceType: meta?.sourceType ?? (sourceTab === 'youtube' ? 'youtube' : 'file'),
        hwAccel: settings.hwAccel,
      }),
    [
      meta?.duration,
      meta?.sourceType,
      params.clipCount,
      params.clipDuration,
      params.quality,
      params.aspect,
      params.reframe,
      params.subtitlesEnabled,
      settings.whisperModel,
      settings.ollamaEnabled,
      settings.hwAccel,
      sourceTab,
    ],
  );

  const verify = async () => {
    if (!url.trim()) {
      setSourceError(t('source.err.invalidUrl'));
      return;
    }
    setValidating(true);
    setSourceError(null);
    setValidation(null);
    try {
      const result = await window.clipforge.source.validateYoutube(url.trim());
      setValidation(result);
      if (!result.ok) setSourceError(result.error ?? t('new.sourceError'));
    } catch (err) {
      setSourceError(errorText(err));
    } finally {
      setValidating(false);
    }
  };

  const pickFile = async () => {
    setValidating(true);
    setSourceError(null);
    try {
      const result = await window.clipforge.source.pickVideoFile();
      if (!result) return;
      setValidation(result);
      setSourceTab('file');
      if (!result.ok) setSourceError(result.error ?? t('new.sourceError'));
    } catch (err) {
      setSourceError(errorText(err));
    } finally {
      setValidating(false);
    }
  };

  const generate = async () => {
    if (!validation?.ok || !meta) {
      pushToast('warning', t('new.sourceRequired'));
      return;
    }
    if (!rights) {
      pushToast('warning', t('new.rightsRequired'));
      return;
    }
    if (params.clipCount < 1 || params.clipCount > 50) {
      pushToast('warning', t('new.invalidCount'));
      return;
    }
    if (params.clipDuration < 5 || params.clipDuration > 300) {
      pushToast('warning', t('new.invalidDuration'));
      return;
    }
    setSubmitting(true);
    try {
      const project = await window.clipforge.projects.create({
        title: projectName.trim() || undefined,
        folderId: folderId === 'none' ? null : folderId,
        source: {
          type: sourceTab,
          url: sourceTab === 'youtube' ? validation.sourceUrl ?? url : undefined,
          filePath: sourceTab === 'file' ? validation.filePath : undefined,
          rightsConfirmed: rights,
        },
        meta,
        params: { ...params, subtitlePreset: subtitleStyle.preset, subtitleStyle },
      });
      await Promise.all([refreshProjects(), refreshQueue(), refreshStats()]);
      pushToast('success', t('toast.projectCreated'));
      navigate('project', project.id);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  const subtitlePresets = useMemo(() => allSubtitlePresets(settings), [settings]);
  const selectedPreset = useMemo(
    () => subtitlePresets.find((p) => p.id === subtitleStyle.preset),
    [subtitlePresets, subtitleStyle.preset],
  );
  const folderOptions = useMemo(
    () => [
      { value: 'none', label: t('new.publishNone') },
      ...(social?.folders ?? []).map((folder) => ({
        value: folder.id,
        label: folder.name,
        description: t('project.publishAccounts', { n: folder.accountIds.length }),
      })),
    ],
    [social?.folders, t],
  );

  const selectPreset = (presetId: string) => {
    const preset = subtitlePresets.find((p) => p.id === presetId);
    if (!preset) return;
    setSubtitleStyle({ ...preset.style, preset: preset.id });
    patch({ subtitlePreset: preset.id });
  };

  return (
    <div className="page new-page">
      <PageHeader
        title={t('new.title')}
        subtitle={t('new.subtitle')}
        actions={
          <button type="button" className="btn btn-ghost" onClick={() => navigate('home')}>
            <ArrowLeft size={16} />
            {t('common.back')}
          </button>
        }
      />

      <div className="new-layout">
        <div className="new-main">
          <section className="form-section">
            <div className="form-section-head">
              <span className="form-step">1</span>
              <div>
                <h3>{t('new.step.source')}</h3>
                <p>{t('new.sourceUrlHint')}</p>
              </div>
            </div>

            <Segmented
              options={[
                { value: 'youtube', label: t('new.sourceTypeUrl'), icon: <Link2 size={15} /> },
                { value: 'file', label: t('new.sourceTypeFile'), icon: <FolderOpen size={15} /> },
              ]}
              value={sourceTab}
              onChange={(value) => {
                setSourceTab(value);
                setValidation(null);
                setSourceError(null);
                setRights(false);
              }}
            />

            {sourceTab === 'youtube' ? (
              <div className="source-url-row">
                <div className={`source-input-wrap ${validation?.ok ? 'is-valid' : ''}`}>
                  <Link2 size={17} className="source-input-icon" />
                  <input
                    className="input source-input"
                    placeholder={t('new.sourceUrlPlaceholder')}
                    value={url}
                    spellCheck={false}
                    onChange={(e) => {
                      setUrl(e.target.value);
                      if (validation) {
                        setValidation(null);
                        setRights(false);
                      }
                      setSourceError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void verify();
                    }}
                  />
                  {validation?.ok && <Check size={17} className="source-valid-icon" />}
                </div>
                <button type="button" className="btn btn-primary" onClick={() => void verify()} disabled={validating}>
                  {validating ? <Spinner size={16} /> : <Wand2 size={16} />}
                  {validating ? t('new.verifying') : t('new.verify')}
                </button>
              </div>
            ) : (
              <button type="button" className="file-dropzone" onClick={() => void pickFile()} disabled={validating}>
                <div className="dropzone-icon">
                  {validating ? <Loader2 size={24} className="spin" /> : validation?.ok ? <Check size={24} /> : <Upload size={24} />}
                </div>
                <div className="dropzone-title">
                  {validation?.ok && meta ? meta.title : t('new.localFileDesc')}
                </div>
                <div className="dropzone-cta">
                  <span className="btn btn-outline btn-sm">
                    <FolderOpen size={14} />
                    {t('new.chooseFile')}
                  </span>
                </div>
              </button>
            )}

            {sourceError && (
              <div className="source-error">
                <div className="source-error-icon">!</div>
                <div className="source-error-text">
                  <strong>{t('new.sourceError')}</strong>
                  <span>{sourceError}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setSourceTab('file');
                    setSourceError(null);
                    setValidation(null);
                    setRights(false);
                  }}
                >
                  <Upload size={14} />
                  {t('new.localNeeded')}
                </button>
              </div>
            )}

            {validating && sourceTab === 'youtube' && (
              <div className="source-loading">
                <Spinner size={16} />
                {t('new.sourceChecking')}
              </div>
            )}

            {meta && validation?.ok && (
              <div className="source-preview">
                <div className="source-preview-thumb">
                  {meta.thumbnailPath ? (
                    <img src={mediaUrl(meta.thumbnailPath, meta.duration)} alt="" draggable={false} />
                  ) : (
                    <div className="source-preview-fallback">
                      <Film size={26} />
                    </div>
                  )}
                  <span className="source-preview-duration">{formatDuration(meta.duration)}</span>
                </div>
                <div className="source-preview-info">
                  <div className="source-preview-badges">
                    <Chip tone={validation.sourceType === 'youtube' ? 'red' : 'violet'}>
                      {validation.sourceType === 'youtube' ? t('source.badge.youtube') : t('source.badge.file')}
                    </Chip>
                    <Chip tone="green">{t('new.sourceReady')}</Chip>
                  </div>
                  <h3>{meta.title}</h3>
                  <div className="source-preview-meta">
                    {meta.uploader && <span>{meta.uploader}</span>}
                    {meta.width && meta.height && (
                      <span>
                        {meta.width}×{meta.height}
                      </span>
                    )}
                    {meta.fileSize ? <span>{formatBytes(meta.fileSize, settings.language)}</span> : null}
                    {meta.duration > 0 && <span>{formatDuration(meta.duration)}</span>}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setValidation(null);
                    setRights(false);
                    setUrl('');
                  }}
                >
                  {t('new.changeSource')}
                </button>
              </div>
            )}

            <label className={`rights-check ${validation?.ok ? '' : 'is-disabled'}`}>
              <input
                type="checkbox"
                checked={rights}
                onChange={(e) => setRights(e.target.checked)}
                disabled={!validation?.ok}
              />
              <span className="rights-box">{rights && <Check size={13} strokeWidth={3} />}</span>
              <span className="rights-text">{t('new.rights')}</span>
            </label>
          </section>

          <section className="form-section">
            <div className="form-section-head">
              <span className="form-step">2</span>
              <div>
                <h3>{t('new.params')}</h3>
              </div>
            </div>

            <div className="param-grid">
              <div className="param-block">
                <div className="param-label">
                  {t('new.clipCount')}
                  <span className="param-value">{params.clipCount}</span>
                </div>
                <div className="choice-chips">
                  {CLIP_COUNTS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`choice-chip ${!countCustom && params.clipCount === n ? 'is-active' : ''}`}
                      onClick={() => {
                        setCountCustom(false);
                        patch({ clipCount: n });
                      }}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`choice-chip ${countCustom ? 'is-active' : ''}`}
                    onClick={() => setCountCustom(true)}
                  >
                    <Plus size={13} />
                    {t('common.custom')}
                  </button>
                </div>
                {countCustom && (
                  <div className="custom-input-row">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      className="input"
                      value={params.clipCount}
                      onChange={(e) => patch({ clipCount: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })}
                    />
                    <span>{t('new.clips')}</span>
                  </div>
                )}
              </div>

              <div className="param-block">
                <div className="param-label">
                  {t('new.duration')}
                  <span className="param-value">{t('new.durationUnit', { n: params.clipDuration })}</span>
                </div>
                <div className="choice-chips">
                  {CLIP_DURATIONS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`choice-chip ${!durationCustom && params.clipDuration === n ? 'is-active' : ''}`}
                      onClick={() => {
                        setDurationCustom(false);
                        patch({ clipDuration: n });
                      }}
                    >
                      {n} s
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`choice-chip ${durationCustom ? 'is-active' : ''}`}
                    onClick={() => setDurationCustom(true)}
                  >
                    <Plus size={13} />
                    {t('common.custom')}
                  </button>
                </div>
                {durationCustom && (
                  <div className="custom-input-row">
                    <input
                      type="number"
                      min={5}
                      max={300}
                      className="input"
                      value={params.clipDuration}
                      onChange={(e) => patch({ clipDuration: Math.max(5, Math.min(300, Number(e.target.value) || 5)) })}
                    />
                    <span>{t('common.seconds')}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="param-block">
              <div className="param-label">{t('new.format')}</div>
              <div className="aspect-grid">
                {(
                  [
                    { id: '9:16', label: t('new.format.portrait'), icon: Smartphone },
                    { id: '16:9', label: t('new.format.landscape'), icon: MonitorPlay },
                    { id: '1:1', label: t('new.format.square'), icon: Square },
                  ] as { id: AspectRatio; label: string; icon: typeof Smartphone }[]
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className={`aspect-card ${params.aspect === id ? 'is-active' : ''}`}
                    onClick={() => patch({ aspect: id })}
                  >
                    <div className={`aspect-glyph aspect-${id.replace(':', '-')}`} />
                    <span className="aspect-name">{label}</span>
                    <span className="aspect-ratio">{id}</span>
                    <Icon size={15} className="aspect-icon" />
                  </button>
                ))}
              </div>
            </div>

            <div className="param-block">
              <div className="param-label">{t('new.quality')}</div>
              <Segmented
                options={QUALITIES.map((q) => ({ value: q.id, label: t(q.labelKey as any) }))}
                value={params.quality}
                onChange={(quality) => patch({ quality })}
              />
            </div>

            <div className="param-block">
              <div className="subs-preset-head">
                <div className="param-label">{t('new.subtitlePreset')}</div>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setStyleModalOpen(true)}>
                  {t('new.customizeStyle')}
                </button>
              </div>
              <PresetGrid
                presets={subtitlePresets}
                activePreset={subtitleStyle.preset}
                onSelect={(preset) => selectPreset(preset.id)}
                compact
              />
              <div className="hint">
                {selectedPreset
                  ? selectedPreset.custom
                    ? t('subs.customPresetDesc')
                    : t(selectedPreset.descKey as any)
                  : ''}
              </div>
            </div>

            <div className="param-block">
              <div className="param-label">{t('new.style')}</div>
              <div className="style-grid">
                {CLIP_STYLES.map((styleItem) => {
                  const Icon = STYLE_ICONS[styleItem.id];
                  return (
                    <button
                      key={styleItem.id}
                      type="button"
                      className={`style-card ${params.style === styleItem.id ? 'is-active' : ''}`}
                      onClick={() => patch({ style: styleItem.id })}
                    >
                      <span className="style-icon">
                        <Icon size={18} />
                      </span>
                      <span className="style-name">{t(styleItem.labelKey as any)}</span>
                      <span className="style-desc">{t(styleItem.descKey as any)}</span>
                      {params.style === styleItem.id && (
                        <span className="style-check">
                          <Check size={11} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="subs-toggle-row">
              <div className="subs-toggle-icon">
                <Captions size={17} />
              </div>
              <div className="subs-toggle-text">
                <strong>{t('new.subtitles')}</strong>
                <span>{t('new.subtitlesDesc')}</span>
              </div>
              <Toggle checked={params.subtitlesEnabled} onChange={(v) => patch({ subtitlesEnabled: v })} />
            </div>
          </section>

          <section className="form-section music-section">
            <div className="form-section-head">
              <span className="form-step">3</span>
              <div>
                <h3>{t('new.music')}</h3>
                <p>{t('new.musicDesc')}</p>
              </div>
            </div>

            <div className="music-block">
              <div className="music-controls">
                <Segmented
                  options={
                    [
                      { value: 'none', label: t('new.musicNone') },
                      { value: 'auto', label: t('new.musicAuto') },
                      { value: 'genre', label: t('new.musicGenre') },
                    ] as { value: 'none' | 'auto' | 'genre'; label: string }[]
                  }
                  value={params.music.mode}
                  onChange={(mode) => patch({ music: { ...params.music, mode } })}
                />
              </div>

              {params.music.mode === 'auto' && (
                <div className="music-note">
                  <span className="music-note-icon">
                    <Sparkles size={14} />
                  </span>
                  {t('new.musicAutoDesc')}
                </div>
              )}

              {params.music.mode === 'genre' && (
                <div className="music-genres" role="radiogroup" aria-label={t('new.musicGenreDesc')}>
                  {MUSIC_GENRES.map((genre) => (
                    <button
                      key={genre.id}
                      type="button"
                      role="radio"
                      aria-checked={params.music.genre === genre.id}
                      className={`music-genre ${params.music.genre === genre.id ? 'is-active' : ''}`}
                      onClick={() => patch({ music: { ...params.music, genre: genre.id } })}
                    >
                      <span className="music-genre-icon">
                        <Music size={15} />
                      </span>
                      <strong>{t(genre.labelKey as any)}</strong>
                      <span>{t(genre.descKey as any)}</span>
                      {params.music.genre === genre.id && (
                        <span className="music-genre-check">
                          <Check size={11} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {params.music.mode !== 'none' && (
                <label className="music-volume">
                  <span>{t('new.musicVolume')}</span>
                  <input
                    type="range"
                    min={MUSIC_VOLUME_MIN}
                    max={MUSIC_VOLUME_MAX}
                    step={0.01}
                    value={params.music.volume}
                    onChange={(e) =>
                      patch({ music: { ...params.music, volume: Number(e.target.value) || DEFAULT_MUSIC.volume } })
                    }
                  />
                  <em>{Math.round(params.music.volume * 100)}%</em>
                </label>
              )}
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-head">
              <span className="form-step">4</span>
              <div>
                <h3>{t('new.advanced')}</h3>
                <p>{t('new.willStart')}</p>
              </div>
            </div>

            <div className="advanced-grid">
              <div className="param-block">
                <div className="param-label">{t('new.reframe')}</div>
                <div className="reframe-grid">
                  <button
                    type="button"
                    className={`reframe-card ${params.reframe === 'auto' ? 'is-active' : ''}`}
                    onClick={() => patch({ reframe: 'auto' })}
                  >
                    <ScanFace size={20} />
                    <div>
                      <strong>{t('new.reframeAuto')}</strong>
                      <span>{t('new.reframeAutoDesc')}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`reframe-card ${params.reframe === 'center' ? 'is-active' : ''}`}
                    onClick={() => patch({ reframe: 'center' })}
                  >
                    <Crop size={20} />
                    <div>
                      <strong>{t('new.reframeCenter')}</strong>
                      <span>{t('new.reframeCenterDesc')}</span>
                    </div>
                  </button>
                </div>
              </div>

              <div className="param-block">
                <div className="param-label">{t('new.effects')}</div>
                <div className="effect-montage">
                  <div className="effect-montage-head">
                    <span>{t('new.montage')}</span>
                    <Segmented
                      size="sm"
                      options={
                        [
                          { value: 'off', label: t('new.montage.off') },
                          { value: 'soft', label: t('new.montage.soft') },
                          { value: 'dynamic', label: t('new.montage.dynamic') },
                        ] as { value: MontageIntensity; label: string }[]
                      }
                      value={params.effects.montage ?? 'dynamic'}
                      onChange={(montage) => patch({ effects: { ...params.effects, montage } })}
                    />
                  </div>
                  <p className="hint">{t('new.montageDesc')}</p>
                </div>
                <div className="effects-list">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={params.effects.zoom}
                      onChange={(e) => patch({ effects: { ...params.effects, zoom: e.target.checked } })}
                    />
                    <span className="check-box">{params.effects.zoom && <Check size={12} strokeWidth={3} />}</span>
                    {t('new.effectZoom')}
                  </label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={params.effects.fade}
                      onChange={(e) => patch({ effects: { ...params.effects, fade: e.target.checked } })}
                    />
                    <span className="check-box">{params.effects.fade && <Check size={12} strokeWidth={3} />}</span>
                    {t('new.effectFade')}
                  </label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={params.effects.vignette}
                      onChange={(e) => patch({ effects: { ...params.effects, vignette: e.target.checked } })}
                    />
                    <span className="check-box">{params.effects.vignette && <Check size={12} strokeWidth={3} />}</span>
                    {t('new.effectVignette')}
                  </label>
                </div>
              </div>
            </div>

            <div className="review-toggle">
              <div className="review-icon">
                <Film size={17} />
              </div>
              <div className="review-text">
                <strong>{t('new.review')}</strong>
                <span>{t('new.reviewDesc')}</span>
              </div>
              <Toggle checked={params.reviewBeforeRender} onChange={(v) => patch({ reviewBeforeRender: v })} />
            </div>
          </section>
        </div>

        <aside className="new-summary">
          <div className="summary-card">
            <div className="summary-head">
              <h3>{t('new.summary')}</h3>
              <Chip tone="violet">MP4</Chip>
            </div>
            <div className="summary-project-fields">
              <label className="field">
                <span className="field-label">{t('new.projectName')}</span>
                <input
                  className="input"
                  value={projectName}
                  placeholder={t('new.projectNamePlaceholder')}
                  onChange={(event) => setProjectName(event.target.value)}
                  maxLength={160}
                />
              </label>
              <label className="field">
                <span className="field-label">{t('new.publishFolder')}</span>
                <Select
                  value={folderId}
                  options={folderOptions}
                  onChange={setFolderId}
                  ariaLabel={t('new.publishFolder')}
                  placeholder={t('new.publishNone')}
                />
              </label>
              {(social?.folders.length ?? 0) === 0 ? (
                <div className="summary-folder-hint">
                  <span>{t('new.publishNoFolder')}</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('social')}>
                    <Share2 size={13} />
                    {t('new.publishManage')}
                  </button>
                </div>
              ) : (
                <div className="summary-folder-hint">
                  <Share2 size={13} />
                  <span>{t('new.publishFolderDesc')}</span>
                </div>
              )}
            </div>
            <div className="summary-source">
              {meta ? (
                <>
                  <div className="summary-thumb">
                    {meta.thumbnailPath ? <img src={mediaUrl(meta.thumbnailPath, meta.duration)} alt="" /> : <Film size={22} />}
                  </div>
                  <div>
                    <div className="summary-title">{meta.title}</div>
                    <div className="summary-meta">
                      {sourceTab === 'youtube' ? t('source.badge.youtube') : t('source.badge.file')}
                      {meta.duration > 0 ? ` · ${formatDuration(meta.duration)}` : ''}
                    </div>
                  </div>
                </>
              ) : (
                <div className="summary-empty">
                  <Link2 size={17} />
                  {t('new.summaryNoSource')}
                </div>
              )}
            </div>
            <div className="summary-rows">
              <div className="summary-row">
                <span>{t('new.clipCount')}</span>
                <strong>
                  {params.clipCount} {params.clipCount > 1 ? t('new.clips') : t('new.clip')}
                </strong>
              </div>
              <div className="summary-row">
                <span>{t('new.duration')}</span>
                <strong>≈ {params.clipDuration} s</strong>
              </div>
              <div className="summary-row">
                <span>{t('new.format')}</span>
                <strong>{params.aspect}</strong>
              </div>
              <div className="summary-row">
                <span>{t('new.quality')}</span>
                <strong>{params.quality === 'original' ? t('quality.original') : params.quality}</strong>
              </div>
              <div className="summary-row">
                <span>{t('new.subtitles')}</span>
                <strong>{params.subtitlesEnabled ? t('new.subtitlesIncluded') : t('new.subtitlesNone')}</strong>
              </div>
              <div className="summary-row">
                <span>{t('new.music')}</span>
                <strong>
                  {params.music.mode === 'none'
                    ? t('new.musicNone')
                    : params.music.mode === 'auto'
                      ? t('new.musicAuto')
                      : t(`music.genre.${params.music.genre}` as any)}
                </strong>
              </div>
              <div className="summary-row">
                <span>{t('new.summaryDest')}</span>
                <strong className="summary-dest" title={settings.clipsDir}>
                  {settings.clipsDir.split(/[\\/]/).pop()}
                </strong>
              </div>
            </div>
            {meta ? (
              <div className="estimate-card">
                <div className="estimate-head">
                  <span className="estimate-icon">
                    <Timer size={16} />
                  </span>
                  <div>
                    <strong>{t('estimate.preRender')}</strong>
                    <span>{t('estimate.summary', { n: params.clipCount, duration: formatDuration(meta.duration) })}</span>
                  </div>
                  <span className="estimate-total">≈ {formatDuration(estimate.totalSeconds)}</span>
                </div>
                <div className="estimate-stages">
                  {estimate.stages.map((stage) => (
                    <div key={stage.id} className="estimate-stage">
                      <span>{(t as (k: string) => string)(`estimate.${stage.id}`)}</span>
                      <strong>{formatDuration(stage.seconds)}</strong>
                    </div>
                  ))}
                </div>
                <p className="estimate-note">{t('estimate.note')}</p>
              </div>
            ) : (
              <div className="estimate-card estimate-empty">
                <span className="estimate-icon">
                  <Timer size={16} />
                </span>
                <span>{t('estimate.noSource')}</span>
              </div>
            )}
            <button type="button" className="btn btn-primary btn-xl generate-btn" onClick={() => void generate()} disabled={!canGenerate}>
              {submitting ? <Spinner size={18} /> : <Sparkles size={18} />}
              {submitting ? t('new.generating') : t('new.generate')}
            </button>
            {!rights && validation?.ok && <div className="summary-warn">{t('new.rightsRequired')}</div>}
            <div className="summary-hint">
              <ShieldCheck size={14} />
              {t('new.bgHint')}
            </div>
          </div>

          {!settings.setupCompleted && (
            <button type="button" className="summary-setup" onClick={() => setSetupOpen(true)}>
              <Sparkles size={16} />
              {t('home.openSetup')}
              <ArrowRight size={14} />
            </button>
          )}
        </aside>
      </div>

      <SubtitleStyleModal
        open={styleModalOpen}
        initialStyle={subtitleStyle}
        aspect={params.aspect}
        backgroundImage={meta?.thumbnailPath ? mediaUrl(meta.thumbnailPath, meta.duration) : null}
        onClose={() => setStyleModalOpen(false)}
        onApply={(style) => {
          setSubtitleStyle(style);
          patch({ subtitlePreset: style.preset, subtitleStyle: style });
        }}
      />
    </div>
  );
}
