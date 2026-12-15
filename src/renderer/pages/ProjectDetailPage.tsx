import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Captions,
  Check,
  ChevronDown,
  Clapperboard,
  Clock,
  Film,
  Hourglass,
  Info,
  Loader2,
  Palette,
  Pause,
  Pencil,
  Play,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Scissors,
  Share2,
  Sparkles,
  Timer,
  TriangleAlert,
  Wand2,
  X,
} from 'lucide-react';
import { formatDuration, resolveSubtitleStyleFor } from '../../shared/catalog';
import { getSocialPlatform } from '../../shared/social';
import { estimateProcessing, estimateRemainingSeconds } from '../../shared/estimate';
import { mediaUrl } from '../../shared/media';
import type { Passage, ProjectDetail, SubtitleStyle } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { errorText, formatDate, percent } from '../lib/helpers';
import {
  Chip,
  EmptyState,
  Modal,
  ProgressBar,
  Select,
  Spinner,
  StatusBadge,
  StepPills,
} from '../components/ui';
import { ClipCard } from '../components/ClipCard';
import { ClipEditor } from '../components/ClipEditor';
import { SubtitleStyleModal } from '../components/SubtitleStyleModal';

export function ProjectDetailPage() {
  const {
    t,
    settings,
    projectId,
    queue,
    projects,
    social,
    navigate,
    pushToast,
    passagesVersion,
    bumpGlobal,
    refreshQueue,
    refreshProjects,
    refreshSocial,
  } = useApp();
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startingRender, setStartingRender] = useState(false);
  const [editingPassage, setEditingPassage] = useState<Passage | null>(null);
  const [styleModalOpen, setStyleModalOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameName, setRenameName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [changingFolder, setChangingFolder] = useState(false);
  const [preview, setPreview] = useState<{ open: boolean; loading: boolean; url: string | null; error: string | null }>({
    open: false,
    loading: false,
    url: null,
    error: null,
  });
  const lastId = useRef<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    if (lastId.current !== projectId) {
      setDetail(null);
      lastId.current = projectId;
    }
    setLoading(true);
    window.clipforge.projects
      .get(projectId)
      .then((value) => {
        if (cancelled) return;
        if (!value) setError(t('err.noProject'));
        else {
          setDetail(value);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(errorText(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, passagesVersion, bumpGlobal]);

  const task = useMemo(() => queue.find((item) => item.projectId === projectId) ?? detail?.task ?? null, [queue, projectId, detail?.task]);
  const liveProject = useMemo(() => projects.find((p) => p.id === projectId) ?? detail?.project ?? null, [projects, projectId, detail?.project]);
  const status = task?.status ?? liveProject?.status ?? 'queued';
  const step = status === 'completed' ? 7 : task?.step ?? liveProject?.currentStep ?? 0;
  const progress = status === 'completed' ? 100 : task?.progress ?? liveProject?.progress ?? 0;
  const selectedPassages = detail?.passages.filter((p) => p.selected) ?? [];
  const isRunning = status === 'running';
  const isQueued = status === 'queued';
  const isPaused = status === 'paused';
  const isAwaitingReview = status === 'awaiting_review';
  const isCompleted = status === 'completed';
  const isFailed = status === 'failed';

  const previewStyle: SubtitleStyle = useMemo(() => {
    if (!liveProject) return settings.subtitleStyle;
    return resolveSubtitleStyleFor(liveProject.params, settings);
  }, [liveProject, settings]);

  const remaining = isRunning && task ? estimateRemainingSeconds(task.startedAt, progress) : null;

  const renderEstimate = useMemo(() => {
    if (!liveProject) return null;
    return estimateProcessing({
      sourceDuration: liveProject.duration,
      clipCount: Math.max(1, selectedPassages.length),
      clipDuration: liveProject.params.clipDuration,
      totalClipDuration: selectedPassages.reduce((sum, passage) => sum + Math.max(0, passage.end - passage.start), 0) || undefined,
      quality: liveProject.params.quality,
      aspect: liveProject.params.aspect,
      whisperModel: settings.whisperModel,
      hasAi: liveProject.analysisEngine === 'ollama',
      reframe: liveProject.params.reframe,
      subtitles: liveProject.params.subtitlesEnabled,
      sourceType: liveProject.sourceType,
      hwAccel: settings.hwAccel,
    });
  }, [liveProject, selectedPassages, settings.whisperModel, settings.hwAccel]);

  const updatePassageLocal = (updated: Passage) => {
    setDetail((prev) => (prev ? { ...prev, passages: prev.passages.map((p) => (p.id === updated.id ? updated : p)) } : prev));
  };

  const runPreview = async (passage: Passage) => {
    if (!detail) return;
    setPreview({ open: true, loading: true, url: null, error: null });
    try {
      const result = await window.clipforge.projects.preview({
        projectId: detail.project.id,
        passageId: passage.id,
        start: passage.start,
        end: passage.end,
        params: { ...detail.project.params, subtitlesEnabled: true },
        subtitleStyle: previewStyle,
        edit: passage.edit ?? null,
      });
      if (result.ok && result.filePath) {
        setPreview({ open: true, loading: false, url: mediaUrl(result.filePath, Date.now()), error: null });
      } else {
        setPreview({ open: true, loading: false, url: null, error: result.error ?? t('project.previewError') });
      }
    } catch (err) {
      setPreview({ open: true, loading: false, url: null, error: errorText(err) });
    }
  };

  const queueAction = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await refreshQueue();
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    }
  };

  const startFinalRender = async (force: boolean) => {
    if (!detail) return;
    setStartingRender(true);
    try {
      await window.clipforge.projects.startRender(detail.project.id, force ? { forceRender: true } : undefined);
      await Promise.all([refreshQueue(), refreshProjects()]);
      pushToast('info', t('project.regenerating'));
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setStartingRender(false);
    }
  };

  const saveProjectName = async () => {
    if (!liveProject) return;
    const title = renameName.trim();
    if (!title) {
      pushToast('warning', t('project.nameRequired'));
      return;
    }
    setSavingName(true);
    try {
      const updated = await window.clipforge.projects.updateMeta(liveProject.id, { title });
      setDetail((prev) => (prev ? { ...prev, project: updated } : prev));
      await refreshProjects();
      setRenameOpen(false);
      pushToast('success', t('project.nameSaved'));
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setSavingName(false);
    }
  };

  const updateProjectFolder = async (folderId: string) => {
    if (!liveProject) return;
    setChangingFolder(true);
    try {
      const normalized = folderId === 'none' ? null : folderId;
      await window.clipforge.social.updateProjectFolder(liveProject.id, normalized);
      setDetail((prev) => (prev ? { ...prev, project: { ...prev.project, folderId: normalized } } : prev));
      await Promise.all([refreshProjects(), refreshSocial()]);
      pushToast('success', t('project.publishSaved'));
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setChangingFolder(false);
    }
  };

  const projectPublishFolder = liveProject?.folderId
    ? social?.folders.find((folder) => folder.id === liveProject.folderId) ?? null
    : null;
  const projectFolderOptions = [
    { value: 'none', label: t('project.publishNoFolder') },
    ...(social?.folders ?? []).map((folder) => ({
      value: folder.id,
      label: folder.name,
      description: t('project.publishAccounts', { n: folder.accountIds.length }),
    })),
  ];

  if (!projectId) {
    return (
      <div className="page">
        <EmptyState icon={<Film size={26} />} title={t('err.noProject')} />
      </div>
    );
  }

  return (
    <div className="page project-page">
      <button type="button" className="back-link" onClick={() => navigate('projects')}>
        <ArrowLeft size={15} />
        {t('project.back')}
      </button>

      {loading && !detail && (
        <div className="page-loading">
          <Spinner size={26} />
          {t('common.loading')}
        </div>
      )}

      {error && !detail && (
        <EmptyState
          icon={<TriangleAlert size={26} />}
          title={t('err.noProject')}
          description={error}
          action={
            <button type="button" className="btn btn-primary" onClick={() => navigate('projects')}>
              {t('project.back')}
            </button>
          }
        />
      )}

      {detail && liveProject && (
        <>
          <div className={`project-hero status-${status}`}>
            <div className="project-hero-thumb">
              {liveProject.thumbnailPath ? (
                <img src={mediaUrl(liveProject.thumbnailPath, liveProject.updatedAt)} alt="" draggable={false} />
              ) : (
                <div className="project-hero-fallback">
                  <Film size={34} />
                </div>
              )}
              <span className="project-hero-duration">{formatDuration(liveProject.duration)}</span>
            </div>
            <div className="project-hero-info">
              <div className="project-hero-badges">
                <StatusBadge status={status} pulse />
                <Chip tone={liveProject.sourceType === 'youtube' ? 'red' : 'violet'}>
                  {liveProject.sourceType === 'youtube' ? t('source.badge.youtube') : t('source.badge.file')}
                </Chip>
                {liveProject.analysisEngine && (
                  <Chip tone="pink">
                    {liveProject.analysisEngine === 'ollama' ? t('project.analysisEngine.ai') : t('project.analysisEngine.heuristic')}
                  </Chip>
                )}
                <Chip tone="neutral">{liveProject.params.aspect}</Chip>
                <Chip tone="neutral">{liveProject.params.quality}</Chip>
              </div>
              <h1>{liveProject.title}</h1>
              <div className="project-hero-meta">
                <span>
                  <Clock size={13} />
                  {formatDate(liveProject.createdAt, settings.language)}
                </span>
                <span>
                  <Clapperboard size={13} />
                  {t('projects.clipsCount', { n: detail.clips.length })}
                </span>
                <span>
                  <Captions size={13} />
                  {liveProject.params.subtitlesEnabled ? t('new.subtitlesIncluded') : t('new.subtitlesNone')}
                </span>
                {liveProject.width > 0 && (
                  <span>
                    {liveProject.width}×{liveProject.height}
                  </span>
                )}
              </div>
              <div className="project-hero-actions">
                <button type="button" className="btn btn-outline" onClick={() => setStyleModalOpen(true)}>
                  <Palette size={15} />
                  {t('project.customizeSubtitles')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setRenameName(liveProject.title);
                    setRenameOpen(true);
                  }}
                >
                  <Pencil size={15} />
                  {t('project.rename')}
                </button>
                {isAwaitingReview && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void startFinalRender(false)}
                    disabled={startingRender || selectedPassages.length === 0}
                  >
                    {startingRender ? <Spinner size={16} /> : <Sparkles size={16} />}
                    {t('project.finalRender', { n: selectedPassages.length })}
                  </button>
                )}
                {(isRunning || isQueued) && (
                  <>
                    <button type="button" className="btn btn-outline" onClick={() => void queueAction(() => window.clipforge.queue.pause(task!.id))}>
                      <Pause size={15} />
                      {t('task.pause')}
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => void queueAction(() => window.clipforge.queue.cancel(task!.id))}>
                      <X size={15} />
                      {t('task.cancel')}
                    </button>
                  </>
                )}
                {isPaused && task && (
                  <>
                    <button type="button" className="btn btn-primary" onClick={() => void queueAction(() => window.clipforge.queue.resume(task.id))}>
                      <Play size={15} />
                      {t('task.resume')}
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => void queueAction(() => window.clipforge.queue.cancel(task.id))}>
                      {t('task.cancel')}
                    </button>
                  </>
                )}
                {isFailed && task && (
                  <button type="button" className="btn btn-primary" onClick={() => void queueAction(() => window.clipforge.queue.retry(task.id))}>
                    <RotateCcw size={15} />
                    {t('task.retry')}
                  </button>
                )}
                {(isCompleted || isFailed) && selectedPassages.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => void startFinalRender(!isCompleted)}
                    disabled={startingRender}
                  >
                    {startingRender ? <Spinner size={15} /> : <RefreshCw size={15} />}
                    {isCompleted ? t('project.relaunch') : t('project.finalRender', { n: selectedPassages.length })}
                  </button>
                )}
              </div>
            </div>
            <div className="project-hero-progress">
              <div className="progress-ring">
                <svg viewBox="0 0 64 64">
                  <circle cx="32" cy="32" r="27" className="ring-bg" />
                  <circle
                    cx="32"
                    cy="32"
                    r="27"
                    className={`ring-fill ${isFailed ? 'is-error' : isCompleted ? 'is-done' : ''}`}
                    style={{ strokeDasharray: `${2 * Math.PI * 27}`, strokeDashoffset: `${2 * Math.PI * 27 * (1 - percent(progress) / 100)}` }}
                  />
                </svg>
                <span>{percent(progress)}%</span>
              </div>
              <div className="project-hero-progress-label">
                {(t as (k: string) => string)(`step.${Math.max(0, Math.min(7, step))}`)}
              </div>
            </div>
          </div>

          <div className="project-publish-card">
            <div className="project-publish-head">
              <span className="project-publish-icon">
                <Share2 size={19} />
              </span>
              <div>
                <strong>{t('project.publishTitle')}</strong>
                <span>{t('project.publishDesc')}</span>
              </div>
              {projectPublishFolder && (
                <div className="project-publish-badges">
                  <Chip tone={projectPublishFolder.enabled ? (projectPublishFolder.autoPublish ? 'green' : 'amber') : 'neutral'}>
                    {projectPublishFolder.enabled
                      ? projectPublishFolder.autoPublish
                        ? t('project.publishAuto')
                        : t('social.accountPaused')
                      : t('project.publishPaused')}
                  </Chip>
                  <Chip tone="violet">{t('project.publishAccounts', { n: projectPublishFolder.accountIds.length })}</Chip>
                </div>
              )}
            </div>
            <div className="project-publish-controls">
              <div className="project-publish-select">
                <Select
                  value={liveProject.folderId ?? 'none'}
                  options={projectFolderOptions}
                  onChange={(value) => void updateProjectFolder(value)}
                  disabled={changingFolder}
                  ariaLabel={t('project.publishFolder')}
                />
                {changingFolder && <Spinner size={15} />}
              </div>
              <div className="project-publish-accounts">
                {projectPublishFolder ? (
                  projectPublishFolder.accountIds.slice(0, 6).map((accountId) => {
                    const account = social?.accounts.find((item) => item.id === accountId);
                    if (!account) return null;
                    return (
                      <span key={account.id} className="social-account-pill">
                        <span
                          className="social-platform-dot"
                          style={{ background: getSocialPlatform(account.platform)?.color ?? '#8B5CF6' }}
                        />
                        {account.name}
                      </span>
                    );
                  })
                ) : (
                  <span className="social-muted">
                    {(social?.folders.length ?? 0) === 0 ? t('new.publishNoFolder') : t('project.publishNoFolder')}
                  </span>
                )}
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('social')}>
                <Share2 size={14} />
                {t('project.publishManage')}
              </button>
            </div>
          </div>

          {(isRunning || isQueued || isPaused || isFailed || isCompleted) && (
            <div className={`progress-panel status-${status}`}>
              <div className="progress-panel-head">
                <div>
                  <h3>{t('project.steps')}</h3>
                  <span className="progress-detail">
                    {task?.stepDetail ??
                      (isQueued
                        ? t('task.waiting')
                        : isPaused
                          ? t('project.resumeHint', { step: (t as (k: string) => string)(`step.${Math.max(0, Math.min(7, step))}`) })
                          : isFailed
                            ? t('project.errorTitle')
                            : isCompleted
                              ? t('step.7')
                              : (t as (k: string) => string)(`step.${Math.max(0, Math.min(7, step))}`))}
                  </span>
                </div>
                {isRunning && <StatusBadge status="running" />}
                {isPaused && <StatusBadge status="paused" />}
                {isQueued && <StatusBadge status="queued" />}
                {isFailed && <StatusBadge status="failed" />}
                {isCompleted && <StatusBadge status="completed" />}
              </div>
              <StepPills step={step} failed={isFailed} />
              <ProgressBar value={progress} height={8} tone={isFailed ? 'red' : isCompleted ? 'green' : 'violet'} animated={isRunning} />
              {remaining !== null && (
                <div className="progress-eta">
                  <Timer size={14} />
                  <span>{t('estimate.remaining')}</span>
                  <strong>≈ {formatDuration(remaining)}</strong>
                </div>
              )}
              {task?.error && isFailed && (
                <div className="progress-error">
                  <TriangleAlert size={16} />
                  <span>{task.error}</span>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void queueAction(() => window.clipforge.queue.retry(task.id))}>
                    <RotateCcw size={14} />
                    {t('task.retry')}
                  </button>
                </div>
              )}
            </div>
          )}

          {isAwaitingReview && (
            <div className="banner banner-violet">
              <div className="banner-icon">
                <Hourglass size={20} />
              </div>
              <div className="banner-text">
                <strong>{t('project.awaitingReview')}</strong>
                <span>{t('project.awaitingReviewDesc')}</span>
              </div>
              <div className="banner-side">
                <Chip tone="violet">{t('project.selectedCount', { n: selectedPassages.length })}</Chip>
                {renderEstimate && (
                  <span className="banner-estimate">
                    <Timer size={13} />
                    {t('estimate.preRender')} · ≈ {formatDuration(renderEstimate.totalSeconds)}
                  </span>
                )}
              </div>
            </div>
          )}

          {liveProject.analysisEngine === 'heuristic' && (
            <div className="notice notice-amber">
              <Info size={16} />
              <span>{t('project.heuristicNote')}</span>
            </div>
          )}

          <section className="section-block">
            <div className="section-head">
              <div>
                <h2>{t('project.passages')}</h2>
                <p className="section-sub">{t('project.passagesDesc')}</p>
              </div>
              <Chip tone={selectedPassages.length > 0 ? 'violet' : 'amber'}>
                {t('project.selectedCount', { n: selectedPassages.length })}
              </Chip>
            </div>
            {detail.passages.length === 0 ? (
              <EmptyState
                icon={isRunning || isQueued ? <Loader2 size={26} className="spin" /> : <Sparkles size={26} />}
                title={isRunning || isQueued ? t('project.analysisInProgress') : t('project.noPassages')}
              />
            ) : (
              <div className="passage-list">
                {detail.passages.map((passage, index) => (
                  <PassageCard
                    key={passage.id}
                    passage={passage}
                    index={index}
                    maxDuration={liveProject.duration}
                    defaultOpen={detail.passages.length <= 3 || index === 0}
                    onSaved={updatePassageLocal}
                    onPreview={() => void runPreview(passage)}
                    onEdit={() => setEditingPassage(passage)}
                    onSelect={async (selected) => {
                      try {
                        const updated = await window.clipforge.projects.updatePassage(passage.id, { selected });
                        updatePassageLocal(updated);
                      } catch (err) {
                        pushToast('error', t('common.error'), errorText(err));
                      }
                    }}
                  />
                ))}
              </div>
            )}
            {detail.passages.length > 0 && (isAwaitingReview || isCompleted) && (
              <div className="passage-render-bar">
                <div>
                  <strong>{isAwaitingReview ? t('project.awaitingReview') : t('project.regenerateClips')}</strong>
                  <span>{t('project.previewHint')}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void startFinalRender(isCompleted)}
                  disabled={startingRender || selectedPassages.length === 0}
                >
                  {startingRender ? <Spinner size={16} /> : <PlayCircle size={17} />}
                  {t('project.finalRender', { n: selectedPassages.length })}
                </button>
              </div>
            )}
          </section>

          <section className="section-block">
            <div className="section-head">
              <h2>{t('project.clips')}</h2>
              {detail.clips.length > 0 && <Chip tone="green">{t('projects.clipsCount', { n: detail.clips.length })}</Chip>}
            </div>
            {detail.clips.length === 0 ? (
              <EmptyState icon={<Clapperboard size={26} />} title={t('project.noClipsYet')} />
            ) : (
              <div className="clips-grid">
                {detail.clips.map((clip) => (
                  <ClipCard key={clip.id} clip={clip} />
                ))}
              </div>
            )}
          </section>

          <section className="section-block">
            <div className="section-head">
              <h2>{t('project.transcript')}</h2>
              <Chip tone="neutral">
                {detail.transcriptSegments.length} {t('common.min')}
                {detail.transcriptLanguage ? ` · ${detail.transcriptLanguage.toUpperCase()}` : ''}
              </Chip>
            </div>
            <TranscriptPanel segments={detail.transcriptSegments} />
          </section>
        </>
      )}

      <Modal
        open={preview.open}
        title={t('project.previewTitle')}
        icon={<Captions size={20} />}
        size="lg"
        onClose={() => setPreview({ open: false, loading: false, url: null, error: null })}
        footer={
          <button type="button" className="btn btn-ghost" onClick={() => setPreview({ open: false, loading: false, url: null, error: null })}>
            {t('common.close')}
          </button>
        }
      >
        {preview.loading && (
          <div className="preview-loading">
            <Spinner size={28} />
            <span>{t('project.previewGenerating')}</span>
            <span className="preview-hint">{t('project.previewHint')}</span>
          </div>
        )}
        {preview.error && !preview.loading && (
          <div className="preview-loading error">
            <TriangleAlert size={26} />
            <span>{preview.error}</span>
          </div>
        )}
        {preview.url && !preview.loading && (
          <video className="preview-video" src={preview.url} controls autoPlay playsInline />
        )}
      </Modal>

      <Modal
        open={renameOpen}
        title={t('project.renameTitle')}
        subtitle={t('project.renameDesc')}
        icon={<Pencil size={19} />}
        size="sm"
        onClose={() => setRenameOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setRenameOpen(false)} disabled={savingName}>
              {t('common.cancel')}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void saveProjectName()} disabled={savingName}>
              {savingName ? <Spinner size={16} /> : <Save size={16} />}
              {t('common.save')}
            </button>
          </>
        }
      >
        <label className="field">
          <span className="field-label">{t('new.projectName')}</span>
          <input
            className="input"
            value={renameName}
            placeholder={t('project.renamePlaceholder')}
            maxLength={160}
            onChange={(event) => setRenameName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void saveProjectName();
            }}
          />
        </label>
      </Modal>

      {liveProject && (
        <SubtitleStyleModal
          open={styleModalOpen}
          initialStyle={previewStyle}
          aspect={liveProject.params.aspect}
          backgroundImage={
            liveProject.thumbnailPath ? mediaUrl(liveProject.thumbnailPath, liveProject.updatedAt) : null
          }
          onClose={() => setStyleModalOpen(false)}
          onApply={async (style) => {
            const updated = await window.clipforge.projects.updateSubtitleStyle(liveProject.id, style);
            setDetail((prev) => (prev ? { ...prev, project: updated } : prev));
            await refreshProjects();
          }}
        />
      )}

      {liveProject && (
        <ClipEditor
          open={!!editingPassage}
          project={liveProject}
          passage={editingPassage}
          subtitleStyle={previewStyle}
          onClose={() => setEditingPassage(null)}
          onSaved={(updated) => {
            updatePassageLocal(updated);
            setEditingPassage(null);
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Passage card                                                        */
/* ------------------------------------------------------------------ */

function PassageCard({
  passage,
  index,
  maxDuration,
  defaultOpen,
  onSaved,
  onPreview,
  onEdit,
  onSelect,
}: {
  passage: Passage;
  index: number;
  maxDuration: number;
  defaultOpen: boolean;
  onSaved: (passage: Passage) => void;
  onPreview: () => void;
  onEdit: () => void;
  onSelect: (selected: boolean) => Promise<void>;
}) {
  const { t, pushToast } = useApp();
  const [open, setOpen] = useState(defaultOpen);
  const [saving, setSaving] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [draft, setDraft] = useState({
    start: String(passage.start.toFixed(1)),
    end: String(passage.end.toFixed(1)),
    title: passage.title,
    hook: passage.hook,
    description: passage.description,
    hashtags: passage.hashtags.join(' '),
  });
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft({
      start: String(passage.start.toFixed(1)),
      end: String(passage.end.toFixed(1)),
      title: passage.title,
      hook: passage.hook,
      description: passage.description,
      hashtags: passage.hashtags.join(' '),
    });
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passage.id, passage.start, passage.end, passage.title, passage.hook, passage.description, passage.hashtags]);

  const edit = (patch: Partial<typeof draft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };

  const save = async () => {
    const start = Number(draft.start);
    const end = Number(draft.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < 3) {
      pushToast('warning', t('project.invalidTimes'));
      return;
    }
    setSaving(true);
    try {
      const updated = await window.clipforge.projects.updatePassage(passage.id, {
        start,
        end,
        title: draft.title.trim(),
        hook: draft.hook.trim(),
        description: draft.description.trim(),
        hashtags: draft.hashtags.split(/\s+/).map((x) => x.trim()).filter(Boolean),
      });
      onSaved(updated);
      setDirty(false);
      pushToast('success', t('toast.passageSaved'));
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const duration = Math.max(0, Number(draft.end) - Number(draft.start));

  return (
    <div className={`passage-card ${passage.selected ? 'is-selected' : 'is-unselected'} ${open ? 'is-open' : ''}`}>
      <div className="passage-head" onClick={() => setOpen(!open)}>
        <button
          type="button"
          className={`passage-check ${passage.selected ? 'is-checked' : ''}`}
          title={passage.selected ? t('common.no') : t('common.yes')}
          onClick={(e) => {
            e.stopPropagation();
            if (selecting) return;
            setSelecting(true);
            void onSelect(!passage.selected).finally(() => setSelecting(false));
          }}
        >
          {selecting ? <Loader2 size={12} className="spin" /> : passage.selected ? <Check size={12} strokeWidth={3} /> : null}
        </button>
        <span className="passage-index">#{index + 1}</span>
        <div className="passage-head-text">
          <div className="passage-title-preview">{draft.title || passage.title}</div>
          <div className="passage-head-meta">
            <span className="passage-time">
              {formatDuration(Number(draft.start))} → {formatDuration(Number(draft.end))}
            </span>
            <span className="meta-dot" />
            <span>{Math.round(duration)} s</span>
            {draft.hook && (
              <>
                <span className="meta-dot" />
                <span className="passage-hook-preview">{draft.hook}</span>
              </>
            )}
          </div>
        </div>
        <div className={`score-ring ${passage.score >= 75 ? 'is-high' : passage.score >= 55 ? 'is-mid' : 'is-low'}`}>
          <svg viewBox="0 0 36 36">
            <circle cx="18" cy="18" r="15" className="ring-bg" />
            <circle
              cx="18"
              cy="18"
              r="15"
              className="ring-fill"
              style={{ strokeDasharray: `${2 * Math.PI * 15}`, strokeDashoffset: `${2 * Math.PI * 15 * (1 - passage.score / 100)}` }}
            />
          </svg>
          <span>{Math.round(passage.score)}</span>
        </div>
        <Chip tone={passage.source === 'ai' ? 'violet' : 'neutral'}>
          {passage.source === 'ai' ? t('clips.analysis.ai') : t('clips.analysis.heuristic')}
        </Chip>
        <button type="button" className="icon-btn passage-toggle" onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
          <ChevronDown size={17} className={open ? 'is-rotated' : ''} />
        </button>
      </div>

      {open && (
        <div className="passage-body">
          <div className="passage-times">
            <label className="field">
              <span className="field-label">
                {t('project.startTime')} <span className="field-unit">s</span>
              </span>
              <input className="input" type="number" step={0.1} min={0} max={Math.max(0, maxDuration)} value={draft.start} onChange={(e) => edit({ start: e.target.value })} />
            </label>
            <label className="field">
              <span className="field-label">
                {t('project.endTime')} <span className="field-unit">s</span>
              </span>
              <input className="input" type="number" step={0.1} min={0} max={Math.max(0, maxDuration)} value={draft.end} onChange={(e) => edit({ end: e.target.value })} />
            </label>
            <div className="passage-duration">
              <span>{t('project.passageDuration')}</span>
              <strong>{Math.round(duration)} s</strong>
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={onEdit}>
              <Scissors size={14} />
              {t('editor.button')}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onPreview}>
              <Play size={14} />
              {t('project.preview')}
            </button>
          </div>

          <div className="passage-fields">
            <label className="field">
              <span className="field-label">{t('project.titleLabel')}</span>
              <input className="input" value={draft.title} onChange={(e) => edit({ title: e.target.value })} />
            </label>
            <label className="field">
              <span className="field-label">{t('project.hook')}</span>
              <input className="input" value={draft.hook} onChange={(e) => edit({ hook: e.target.value })} />
            </label>
            <label className="field field-full">
              <span className="field-label">{t('project.description')}</span>
              <textarea className="input textarea" rows={3} value={draft.description} onChange={(e) => edit({ description: e.target.value })} />
            </label>
            <label className="field field-full">
              <span className="field-label">{t('project.hashtags')}</span>
              <input className="input" value={draft.hashtags} onChange={(e) => edit({ hashtags: e.target.value })} />
            </label>
          </div>

          {passage.reason && (
            <div className="passage-reason">
              <Sparkles size={14} />
              <div>
                <span>{t('project.reason')}</span>
                <p>{passage.reason}</p>
              </div>
            </div>
          )}

          {(passage.alternatives.titles.length > 1 || passage.alternatives.hooks.length > 1 || passage.alternatives.descriptions.length > 0) && (
            <div className="passage-proposals">
              <div className="proposal-title">{t('project.proposals')}</div>
              {passage.alternatives.titles.length > 1 && (
                <div className="proposal-group">
                  <span>{t('project.titleLabel')}</span>
                  <div className="proposal-chips">
                    {passage.alternatives.titles.map((title, i) => (
                      <button key={`${title}-${i}`} type="button" className="chip chip-click chip-neutral" onClick={() => edit({ title })}>
                        {title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {passage.alternatives.hooks.length > 1 && (
                <div className="proposal-group">
                  <span>{t('project.hook')}</span>
                  <div className="proposal-chips">
                    {passage.alternatives.hooks.map((hook, i) => (
                      <button key={`${hook}-${i}`} type="button" className="chip chip-click chip-neutral" onClick={() => edit({ hook })}>
                        {hook}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {passage.alternatives.descriptions.length > 1 && (
                <div className="proposal-group">
                  <span>{t('project.description')}</span>
                  <div className="proposal-chips">
                    {passage.alternatives.descriptions.map((description, i) => (
                      <button key={`${description.slice(0, 24)}-${i}`} type="button" className="chip chip-click chip-neutral proposal-desc" onClick={() => edit({ description })}>
                        {description}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {passage.alternatives.hashtags.length > 1 && (
                <div className="proposal-group">
                  <span>{t('project.hashtags')}</span>
                  <div className="proposal-chips">
                    {passage.alternatives.hashtags.map((tags, i) => (
                      <button key={i} type="button" className="chip chip-click chip-neutral" onClick={() => edit({ hashtags: tags.join(' ') })}>
                        {tags.join(' ')}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="passage-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              {t('common.close')}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void save()} disabled={saving || !dirty}>
              {saving ? <Spinner size={15} /> : <Save size={15} />}
              {t('project.savePassage')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TranscriptPanel({ segments }: { segments: { start: number; end: number; text: string }[] }) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(60);
  if (!segments.length) {
    return (
      <div className="notice">
        <Info size={16} />
        {t('project.noTranscript')}
      </div>
    );
  }
  return (
    <div className={`transcript-panel ${open ? 'is-open' : ''}`}>
      <button type="button" className="transcript-head" onClick={() => setOpen(!open)}>
        <span>{t('project.transcriptTitle')}</span>
        <span className="transcript-count">
          {segments.length} segments
          <ChevronDown size={16} className={open ? 'is-rotated' : ''} />
        </span>
      </button>
      {open && (
        <>
          <div className="transcript-list">
            {segments.slice(0, limit).map((seg, i) => (
              <div key={i} className="transcript-row">
                <span className="transcript-time">{formatDuration(seg.start)}</span>
                <span className="transcript-text">{seg.text}</span>
              </div>
            ))}
          </div>
          {segments.length > limit && (
            <button type="button" className="btn btn-ghost btn-sm transcript-more" onClick={() => setLimit(limit + 100)}>
              <ArrowRight size={14} />
              {Math.min(100, segments.length - limit)} / {segments.length - limit}
            </button>
          )}
        </>
      )}
    </div>
  );
}
