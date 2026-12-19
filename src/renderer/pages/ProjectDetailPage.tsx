import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Captions,
  Check,
  ChevronDown,
  Clapperboard,
  Clock,
  Crop,
  Film,
  Flame,
  Hash,
  Hourglass,
  Info,
  Layers,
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
  Trash2,
  TriangleAlert,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { formatDuration, resolveSubtitleStyleFor } from '../../shared/catalog';
import { defaultMontageCuts, normalizeMontage } from '../../shared/montage';
import { getSocialPlatform } from '../../shared/social';
import { estimateProcessing, estimateRemainingSeconds } from '../../shared/estimate';
import { mediaUrl } from '../../shared/media';
import type { ClipLayout, Passage, PassageMontage, Project, ProjectDetail, SubtitleStyle, TranscriptLightSegment } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { errorText, formatDate, percent } from '../lib/helpers';
import {
  Chip,
  ConfirmDialog,
  EmptyState,
  Modal,
  ProgressBar,
  Select,
  Skeleton,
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
    refreshClips,
    refreshStats,
    refreshSocial,
  } = useApp();
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startingRender, setStartingRender] = useState(false);
  const [editingPassage, setEditingPassage] = useState<Passage | null>(null);
  const [openPassageId, setOpenPassageId] = useState<string | null>(null);
  const [styleModalOpen, setStyleModalOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameName, setRenameName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [changingFolder, setChangingFolder] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);
  const [preview, setPreview] = useState<{
    open: boolean;
    loading: boolean;
    url: string | null;
    error: string | null;
    title?: string;
    subtitle?: string;
  }>({ open: false, loading: false, url: null, error: null });
  const lastId = useRef<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    if (lastId.current !== projectId) {
      setDetail(null);
      setOpenPassageId(null);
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
  const openPassage = useMemo(
    () => (openPassageId ? detail?.passages.find((p) => p.id === openPassageId) ?? null : null),
    [detail?.passages, openPassageId],
  );
  const openPassageIndex = openPassage ? detail?.passages.findIndex((p) => p.id === openPassage.id) ?? 0 : 0;
  const aiStyleContext = useMemo(() => {
    if (!detail) return '';
    const parts: string[] = [];
    for (const passage of selectedPassages.length ? selectedPassages : detail.passages.slice(0, 3)) {
      const excerpt = detail.transcriptSegments
        .filter((segment) => segment.end > passage.start && segment.start < passage.end)
        .map((segment) => segment.text)
        .join(' ');
      if (excerpt) parts.push(excerpt);
      if (parts.join(' ').length > 1500) break;
    }
    return parts.join(' ').slice(0, 1800);
  }, [detail, selectedPassages]);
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

  const runPreview = async (passage: Passage, index: number) => {
    if (!detail) return;
    setPreview({
      open: true,
      loading: true,
      url: null,
      error: null,
      title: passage.title,
      subtitle: `${t('project.previewPassage', { n: index + 1 })} · ${formatDuration(passage.end - passage.start)}`,
    });
    try {
      const result = await window.clipforge.projects.preview({
        projectId: detail.project.id,
        passageId: passage.id,
        start: passage.start,
        end: passage.end,
        params: { ...detail.project.params, subtitlesEnabled: true },
        subtitleStyle: previewStyle,
        edit: passage.edit ?? null,
        montage: passage.montage ?? null,
      });
      if (result.ok && result.filePath) {
        setPreview((prev) => ({ ...prev, open: true, loading: false, url: mediaUrl(result.filePath, Date.now()), error: null }));
      } else {
        setPreview((prev) => ({ ...prev, open: true, loading: false, url: null, error: result.error ?? t('project.previewError') }));
      }
    } catch (err) {
      setPreview((prev) => ({ ...prev, open: true, loading: false, url: null, error: errorText(err) }));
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

  const removeProject = async () => {
    if (!liveProject || deletingProject) return;
    setDeletingProject(true);
    try {
      await window.clipforge.projects.delete(liveProject.id);
      await Promise.all([refreshProjects(), refreshClips(), refreshQueue(), refreshStats(), refreshSocial()]);
      setDeleteOpen(false);
      pushToast('success', t('projects.deleted'), liveProject.title);
      navigate('projects');
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setDeletingProject(false);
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
        <div className="project-skeleton" aria-label={t('common.loading')}>
          <div className="project-hero project-skeleton-hero">
            <Skeleton className="skeleton-hero-thumb" rounded="lg" />
            <div className="skeleton-hero-info">
              <div className="skeleton-row">
                <Skeleton className="skeleton-chip" rounded="full" />
                <Skeleton className="skeleton-chip" rounded="full" />
                <Skeleton className="skeleton-chip is-wide" rounded="full" />
              </div>
              <Skeleton className="skeleton-title" rounded="md" />
              <Skeleton className="skeleton-line" rounded="md" />
              <Skeleton className="skeleton-line is-short" rounded="md" />
              <div className="skeleton-row skeleton-row-actions">
                <Skeleton className="skeleton-button" rounded="md" />
                <Skeleton className="skeleton-button is-ghost" rounded="md" />
              </div>
            </div>
          </div>
          <div className="project-skeleton-list">
            {[0, 1, 2].map((item) => (
              <div key={item} className="skeleton-passage">
                <Skeleton className="skeleton-square" rounded="md" />
                <div className="skeleton-passage-text">
                  <Skeleton className="skeleton-line" rounded="md" />
                  <Skeleton className="skeleton-line is-short" rounded="md" />
                </div>
                <Skeleton className="skeleton-chip is-wide" rounded="full" />
                <Skeleton className="skeleton-square is-sm" rounded="full" />
              </div>
            ))}
          </div>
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
              <div className="project-hero-shade" />
              <span className="project-hero-duration">{formatDuration(liveProject.duration)}</span>
              <span className="project-hero-source-pill">
                {liveProject.sourceType === 'youtube' ? t('source.badge.youtube') : t('source.badge.file')}
              </span>
            </div>
            <div className="project-hero-info">
              <div className="project-hero-badges">
                <StatusBadge status={status} pulse />
                {liveProject.analysisEngine && (
                  <Chip tone="violet">
                    {liveProject.analysisEngine === 'ollama' ? t('project.analysisEngine.ai') : t('project.analysisEngine.heuristic')}
                  </Chip>
                )}
                <Chip tone="neutral">{liveProject.params.aspect}</Chip>
                <Chip tone="neutral">{liveProject.params.quality}</Chip>
                <Chip tone="neutral">{liveProject.params.style}</Chip>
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
                    <Film size={13} />
                    {liveProject.width}×{liveProject.height}
                  </span>
                )}
              </div>
              <div className="project-hero-actions">
                {isAwaitingReview && (
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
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
                    className="btn btn-primary"
                    onClick={() => void startFinalRender(!isCompleted)}
                    disabled={startingRender}
                  >
                    {startingRender ? <Spinner size={15} /> : <RefreshCw size={15} />}
                    {isCompleted ? t('project.relaunch') : t('project.finalRender', { n: selectedPassages.length })}
                  </button>
                )}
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
                <button type="button" className="btn btn-danger-ghost" onClick={() => setDeleteOpen(true)}>
                  <Trash2 size={15} />
                  {t('projects.delete')}
                </button>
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
              <div className="project-hero-progress-stats">
                <div>
                  <strong>{selectedPassages.length}</strong>
                  <span>{t('project.passages')}</span>
                </div>
                <div>
                  <strong>{detail.clips.length}</strong>
                  <span>{t('project.clips')}</span>
                </div>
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
              <ProgressBar value={progress} height={8} tone={isFailed ? 'red' : isCompleted ? 'green' : 'ember'} animated={isRunning} />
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
                <h2>
                  <Sparkles size={17} />
                  {t('project.passages')}
                </h2>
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
                    onOpen={() => setOpenPassageId(passage.id)}
                    onPreview={() => void runPreview(passage, index)}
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
                  className="btn btn-primary btn-lg"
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
              <div>
                <h2>
                  <Clapperboard size={17} />
                  {t('project.clips')}
                </h2>
              </div>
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
              <div>
                <h2>
                  <Captions size={17} />
                  {t('project.transcript')}
                </h2>
              </div>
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
        title={preview.title || t('project.previewTitle')}
        subtitle={preview.subtitle}
        icon={<Clapperboard size={20} />}
        size="xl"
        onClose={() => setPreview({ open: false, loading: false, url: null, error: null })}
        bodyClassName="preview-modal-body"
        footer={
          <>
            <span className="preview-foot-hint">
              <Volume2 size={14} />
              {t('project.previewHint')}
            </span>
            <button type="button" className="btn btn-ghost" onClick={() => setPreview({ open: false, loading: false, url: null, error: null })}>
              {t('common.close')}
            </button>
          </>
        }
      >
        {preview.loading && (
          <div className="preview-loading">
            <div className="preview-loading-orb">
              <Spinner size={30} />
            </div>
            <strong>{t('project.previewRendering')}</strong>
            <span className="preview-hint">{t('project.previewHint')}</span>
          </div>
        )}
        {preview.error && !preview.loading && (
          <div className="preview-loading error">
            <TriangleAlert size={28} />
            <strong>{t('project.previewError')}</strong>
            <span className="preview-hint">{preview.error}</span>
          </div>
        )}
        {preview.url && !preview.loading && (
          <div className="preview-stage">
            <video className="preview-video" src={preview.url} controls autoPlay playsInline />
          </div>
        )}
      </Modal>

      <Modal
        open={renameOpen}
        title={t('project.renameTitle')}
        subtitle={t('project.renameDesc')}
        icon={<Pencil size={19} />}
        size="md"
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
            className="input input-lg"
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

      {liveProject && openPassage && (
        <PassageDetailModal
          passage={openPassage}
          index={openPassageIndex}
          maxDuration={liveProject.duration}
          project={liveProject}
          thumbnailUrl={
            liveProject.thumbnailPath ? mediaUrl(liveProject.thumbnailPath, liveProject.updatedAt) : null
          }
          transcriptSegments={detail?.transcriptSegments ?? []}
          onClose={() => setOpenPassageId(null)}
          onSaved={updatePassageLocal}
          onPreview={() => void runPreview(openPassage, openPassageIndex)}
          onEdit={() => {
            setOpenPassageId(null);
            setEditingPassage(openPassage);
          }}
          onSelect={async (selected) => {
            try {
              const updated = await window.clipforge.projects.updatePassage(openPassage.id, { selected });
              updatePassageLocal(updated);
            } catch (err) {
              pushToast('error', t('common.error'), errorText(err));
            }
          }}
        />
      )}

      {liveProject && (
        <SubtitleStyleModal
          open={styleModalOpen}
          initialStyle={previewStyle}
          aspect={liveProject.params.aspect}
          title={liveProject.title}
          aiContext={aiStyleContext}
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

      <ConfirmDialog
        open={deleteOpen}
        danger
        busy={deletingProject}
        title={t('projects.deleteConfirm')}
        message={
          liveProject
            ? t('projects.deleteConfirmDescWithCount', { n: detail?.clips.length ?? liveProject.clipCount, title: liveProject.title })
            : undefined
        }
        confirmLabel={t('projects.delete')}
        onConfirm={() => void removeProject()}
        onCancel={() => {
          if (!deletingProject) setDeleteOpen(false);
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Passage card + detail modal                                         */
/* ------------------------------------------------------------------ */

function normalizeTag(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^#+/, '')
    .replace(/[^\p{L}\p{N}_]/gu, '');
  return cleaned ? `#${cleaned}` : '';
}

function montageSummary(montage: PassageMontage | null | undefined): { layout: ClipLayout; pacing: string; cuts: number; transition: string } {
  return {
    layout: montage?.layout === 'split-vertical' ? 'split-vertical' : 'single',
    pacing: montage?.pacing ?? 'balanced',
    cuts: montage?.cuts?.length ?? 0,
    transition: montage?.transition ?? 'cut',
  };
}

function draftFromPassage(passage: Passage) {
  const m = montageSummary(passage.montage);
  return {
    start: String(passage.start.toFixed(1)),
    end: String(passage.end.toFixed(1)),
    title: passage.title,
    hook: passage.hook,
    description: passage.description,
    hashtags: passage.hashtags,
    hashtagInput: '',
    montageLayout: m.layout as ClipLayout,
  };
}

function PassageCard({
  passage,
  index,
  onOpen,
  onPreview,
  onSelect,
}: {
  passage: Passage;
  index: number;
  onOpen: () => void;
  onPreview: () => void;
  onSelect: (selected: boolean) => Promise<void>;
}) {
  const { t } = useApp();
  const [selecting, setSelecting] = useState(false);
  const summary = montageSummary(passage.montage);
  const duration = Math.max(0, passage.end - passage.start);

  return (
    <div
      className={`passage-card passage-compact ${passage.selected ? 'is-selected' : 'is-unselected'}`}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
      aria-label={`${t('project.openDetails')} · ${passage.title}`}
    >
      <button
        type="button"
        className={`passage-check ${passage.selected ? 'is-checked' : ''}`}
        title={t('project.selectedPassage')}
        aria-pressed={passage.selected}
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
        <div className="passage-title-preview">{passage.title}</div>
        <div className="passage-head-meta">
          <span className="passage-time">
            {formatDuration(passage.start)} → {formatDuration(passage.end)}
          </span>
          <span className="meta-dot" />
          <span>{Math.max(0, Math.round(duration))} s</span>
          {passage.hook && (
            <>
              <span className="meta-dot" />
              <span className="passage-hook-preview">
                <Flame size={12} />
                {passage.hook}
              </span>
            </>
          )}
        </div>
      </div>
      <Chip tone={summary.layout === 'split-vertical' ? 'pink' : 'neutral'}>
        {summary.layout === 'split-vertical' ? (
          <>
            <Crop size={11} />
            Split
          </>
        ) : (
          <>
            <Film size={11} />
            {t('project.montageSingle')}
          </>
        )}
      </Chip>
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
      <button
        type="button"
        className="btn btn-outline btn-sm passage-quick-preview"
        onClick={(e) => {
          e.stopPropagation();
          onPreview();
        }}
      >
        <Play size={13} />
        {t('project.preview')}
      </button>
      <span className="passage-open-arrow" aria-hidden="true">
        <ArrowRight size={16} />
      </span>
    </div>
  );
}

function PassageDetailModal({
  passage,
  index,
  maxDuration,
  project,
  thumbnailUrl,
  transcriptSegments,
  onClose,
  onSaved,
  onPreview,
  onEdit,
  onSelect,
}: {
  passage: Passage;
  index: number;
  maxDuration: number;
  project: Project;
  thumbnailUrl: string | null;
  transcriptSegments: TranscriptLightSegment[];
  onClose: () => void;
  onSaved: (passage: Passage) => void;
  onPreview: () => void;
  onEdit: () => void;
  onSelect: (selected: boolean) => Promise<void>;
}) {
  const { t, settings, pushToast } = useApp();
  const [saving, setSaving] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [draft, setDraft] = useState(() => draftFromPassage(passage));
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft(draftFromPassage(passage));
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passage.id, passage.start, passage.end, passage.title, passage.hook, passage.description, passage.hashtags, passage.montage]);

  const edit = (patch: Partial<typeof draft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };

  const addTags = (raw: string) => {
    const incoming = raw
      .split(/[\s,]+/)
      .map(normalizeTag)
      .filter(Boolean);
    if (!incoming.length) {
      edit({ hashtagInput: '' });
      return;
    }
    const merged = [...draft.hashtags];
    for (const tag of incoming) {
      if (!merged.some((existing) => existing.toLowerCase() === tag.toLowerCase())) merged.push(tag);
    }
    edit({ hashtags: merged.slice(0, 12), hashtagInput: '' });
  };

  const removeTag = (tag: string) => {
    edit({ hashtags: draft.hashtags.filter((item) => item !== tag) });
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
      const duration = Math.max(0.5, end - start);
      const baseMontage: PassageMontage = passage.montage ?? {
        layout: draft.montageLayout,
        pacing: 'balanced',
        cuts: defaultMontageCuts(duration, 'balanced'),
        transition: 'cut',
      };
      const montage = normalizeMontage({ ...baseMontage, layout: draft.montageLayout }, duration, baseMontage);
      const pendingInput = draft.hashtagInput.trim();
      const pendingTags = pendingInput ? [normalizeTag(pendingInput)].filter(Boolean) : [];
      const hashtags = [...draft.hashtags];
      for (const tag of pendingTags) {
        if (!hashtags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) hashtags.push(tag);
      }
      const updated = await window.clipforge.projects.updatePassage(passage.id, {
        start,
        end,
        title: draft.title.trim(),
        hook: draft.hook.trim(),
        description: draft.description.trim(),
        hashtags,
        montage,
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

  const toggleSelected = async () => {
    if (selecting) return;
    setSelecting(true);
    try {
      await onSelect(!passage.selected);
    } finally {
      setSelecting(false);
    }
  };

  const rangeStart = Number.isFinite(Number(draft.start)) ? Number(draft.start) : passage.start;
  const rangeEnd = Number.isFinite(Number(draft.end)) ? Number(draft.end) : passage.end;
  const extractSegments = useMemo(
    () =>
      transcriptSegments.filter(
        (segment) => segment.end > Math.min(rangeStart, rangeEnd) && segment.start < Math.max(rangeStart, rangeEnd),
      ),
    [transcriptSegments, rangeStart, rangeEnd],
  );
  const extractText = extractSegments.map((segment) => segment.text).join(' ').trim();
  const duration = Math.max(0, rangeEnd - rangeStart);
  const summary = montageSummary(passage.montage);
  const pacingLabel = (t as (k: string) => string)(`project.pacing.${summary.pacing}`);
  const transitionLabel = (t as (k: string) => string)(`project.transition.${summary.transition}`);

  return (
    <Modal
      open
      title={`${t('project.passage')} ${index + 1} · ${draft.title || passage.title}`}
      subtitle={`${project.title} · ${formatDuration(passage.start)} → ${formatDuration(passage.end)} · ${formatDuration(passage.end - passage.start)}`}
      icon={<Film size={20} />}
      size="xl"
      onClose={onClose}
      bodyClassName="passage-modal-body"
      footer={
        <>
          <button
            type="button"
            className={`btn btn-sm ${passage.selected ? 'btn-outline' : 'btn-ghost'} passage-select-btn`}
            onClick={() => void toggleSelected()}
            disabled={selecting}
            aria-pressed={passage.selected}
          >
            {selecting ? <Loader2 size={14} className="spin" /> : passage.selected ? <Check size={14} /> : null}
            {passage.selected ? t('project.selectedPassage') : t('project.includePassage')}
          </button>
          <span className="passage-actions-hint">
            {dirty ? t('project.savePassage') : t('project.detailsTab')}
          </span>
          <div className="passage-actions-btns">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              {t('common.close')}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onPreview}>
              <Play size={14} />
              {t('project.preview')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                onEdit();
              }}
            >
              <Wand2 size={14} />
              {t('editor.button')}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setDraft(draftFromPassage(passage));
                setDirty(false);
              }}
              disabled={!dirty}
            >
              {t('common.cancel')}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void save()} disabled={saving || !dirty}>
              {saving ? <Spinner size={15} /> : <Save size={15} />}
              {t('project.savePassage')}
            </button>
          </div>
        </>
      }
    >
      <div className="passage-body passage-modal-grid">
        <div className="passage-main">
          <section className="passage-section passage-video-section">
            <div className="passage-section-title">
              <Film size={14} />
              <span>{t('project.videoCard')}</span>
            </div>
            <div className="passage-video-card">
              <div className="passage-video-thumb">
                {thumbnailUrl ? (
                  <img src={thumbnailUrl} alt="" draggable={false} />
                ) : (
                  <Film size={24} />
                )}
              </div>
              <div className="passage-video-info">
                <span className="passage-video-kicker">
                  {project.sourceType === 'youtube' ? t('source.badge.youtube') : t('source.badge.file')}
                  {project.params?.aspect ? ` · ${project.params.aspect}` : ''}
                  {project.params?.quality ? ` · ${project.params.quality}` : ''}
                </span>
                <strong title={project.title}>{project.title}</strong>
                <div className="passage-video-meta">
                  <span>
                    <Clock size={12} />
                    {formatDuration(maxDuration)}
                  </span>
                  {project.width > 0 && (
                    <span>
                      {project.width}×{project.height}
                    </span>
                  )}
                  <span>
                    {t('projects.clipsCount', { n: project.clipCount })}
                  </span>
                </div>
              </div>
              <div className="passage-video-score">
                <span>{t('project.scoreShort')}</span>
                <strong>{Math.round(passage.score)}</strong>
              </div>
            </div>
          </section>

          <section className="passage-section passage-extract-section">
            <div className="passage-section-title">
              <Captions size={14} />
              <span>{t('project.extractTitle')}</span>
              <span className="passage-section-note">
                {formatDuration(Math.max(0, rangeStart))} → {formatDuration(Math.max(0, rangeEnd))} ·{' '}
                {formatDuration(duration)} · {extractSegments.length} segments
              </span>
            </div>
            {passage.description && (
              <p className="passage-extract-lead">{passage.description}</p>
            )}
            {extractSegments.length > 0 ? (
              <div className="passage-extract-list">
                {extractSegments.map((segment, i) => (
                  <div key={`${segment.start}-${i}`} className="passage-extract-row">
                    <span className="passage-extract-time">{formatDuration(segment.start)}</span>
                    <span className="passage-extract-text">{segment.text}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="passage-extract-empty">
                <Info size={15} />
                <span>{extractText || t('project.extractEmpty')}</span>
              </div>
            )}
          </section>

          <section className="passage-section">
            <div className="passage-section-title">
              <Scissors size={14} />
              <span>{t('project.montageTitle')} · cadrage</span>
            </div>
            <div className="passage-times">
              <label className="field">
                <span className="field-label">
                  {t('project.startTime')} <span className="field-unit">s</span>
                </span>
                <input
                  className="input"
                  type="number"
                  step={0.1}
                  min={0}
                  max={Math.max(0, maxDuration)}
                  value={draft.start}
                  onChange={(e) => edit({ start: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  {t('project.endTime')} <span className="field-unit">s</span>
                </span>
                <input
                  className="input"
                  type="number"
                  step={0.1}
                  min={0}
                  max={Math.max(0, maxDuration)}
                  value={draft.end}
                  onChange={(e) => edit({ end: e.target.value })}
                />
              </label>
              <div className="passage-duration">
                <span>{t('project.passageDuration')}</span>
                <strong>{Math.max(0, Math.round(duration))} s</strong>
              </div>
              <div className="passage-time-actions">
                <button type="button" className="btn btn-outline btn-sm" onClick={onPreview}>
                  <Play size={14} />
                  {t('project.preview')}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}>
                  <Wand2 size={14} />
                  {t('editor.button')}
                </button>
              </div>
            </div>
          </section>

          <section className="passage-section">
            <div className="passage-section-title">
              <Sparkles size={14} />
              <span>{t('project.detailsTab')}</span>
            </div>
            <div className="passage-fields">
              <label className="field field-full hook-field">
                <span className="field-label hook-label">
                  <Flame size={13} />
                  {t('project.hook')}
                </span>
                <input
                  className="input input-lg hook-input"
                  value={draft.hook}
                  placeholder={t('project.hook')}
                  onChange={(e) => edit({ hook: e.target.value })}
                />
                <span className="field-hint">{t('project.hookHint')}</span>
              </label>
              <label className="field field-full">
                <span className="field-label">{t('project.titleLabel')}</span>
                <input className="input input-lg" value={draft.title} onChange={(e) => edit({ title: e.target.value })} />
              </label>
              <label className="field field-full">
                <span className="field-label">
                  {t('project.description')}
                  <span className="field-counter">{t('project.descriptionCount', { n: draft.description.length })}</span>
                </span>
                <textarea
                  className="input textarea description-input"
                  rows={4}
                  value={draft.description}
                  onChange={(e) => edit({ description: e.target.value })}
                />
              </label>
              <div className="field field-full hashtags-field">
                <span className="field-label">
                  <Hash size={12} />
                  {t('project.hashtags')}
                </span>
                <div className="hashtag-editor">
                  {draft.hashtags.map((tag) => (
                    <span key={tag} className="hashtag-pill">
                      {tag}
                      <button
                        type="button"
                        title={t('project.removeHashtag')}
                        onClick={() => removeTag(tag)}
                        aria-label={t('project.removeHashtag')}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                  <input
                    className="hashtag-input"
                    value={draft.hashtagInput}
                    placeholder={draft.hashtags.length === 0 ? t('project.hashtagPlaceholder') : '+ #'}
                    onChange={(e) => {
                      const value = e.target.value;
                      if (/[\s,]/.test(value)) addTags(value);
                      else edit({ hashtagInput: value });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addTags(draft.hashtagInput);
                      } else if (e.key === 'Backspace' && !draft.hashtagInput && draft.hashtags.length > 0) {
                        edit({ hashtags: draft.hashtags.slice(0, -1) });
                      }
                    }}
                    onBlur={() => {
                      if (draft.hashtagInput.trim()) addTags(draft.hashtagInput);
                    }}
                  />
                </div>
                <span className="field-hint">{t('project.hashtagsHint')}</span>
              </div>
            </div>
          </section>

          <section className="passage-section montage-section">
            <div className="passage-section-title">
              <Layers size={14} />
              <span>{t('project.montageTitle')}</span>
              <span className="passage-section-note">{t('project.montageDesc')}</span>
            </div>
            <div className="montage-layout-grid">
              <button
                type="button"
                className={`montage-layout-card ${draft.montageLayout === 'single' ? 'is-active' : ''}`}
                onClick={() => edit({ montageLayout: 'single' })}
              >
                <span className="montage-layout-icon">
                  <Film size={18} />
                </span>
                <span>
                  <strong>{t('project.montageSingle')}</strong>
                  <small>{t('project.montageSingleDesc')}</small>
                </span>
                {draft.montageLayout === 'single' && <Check size={15} className="montage-layout-check" />}
              </button>
              <button
                type="button"
                className={`montage-layout-card ${draft.montageLayout === 'split-vertical' ? 'is-active' : ''}`}
                onClick={() => edit({ montageLayout: 'split-vertical' })}
              >
                <span className="montage-layout-icon split">
                  <Crop size={18} />
                </span>
                <span>
                  <strong>{t('project.montageSplit')}</strong>
                  <small>{t('project.montageSplitDesc')}</small>
                </span>
                {draft.montageLayout === 'split-vertical' && <Check size={15} className="montage-layout-check" />}
              </button>
            </div>
            <div className="montage-facts">
              <span className="montage-fact">
                <strong>{t('project.montagePacing')}</strong>
                {pacingLabel}
              </span>
              <span className="montage-fact">
                <strong>{t('project.montageCuts', { n: summary.cuts })}</strong>
                {summary.cuts === 0 ? t('project.montageCutsNone') : `${summary.cuts} × 1.05–1.45`}
              </span>
              <span className="montage-fact">
                <strong>{t('project.montageTransition')}</strong>
                {transitionLabel}
              </span>
              {passage.montage?.note && <span className="montage-note">{passage.montage.note}</span>}
            </div>
          </section>
        </div>

        <aside className="passage-side">
          {passage.reason && (
            <div className="passage-reason">
              <span className="passage-reason-icon">
                <Sparkles size={15} />
              </span>
              <div>
                <span>{t('project.reason')}</span>
                <p>{passage.reason}</p>
              </div>
            </div>
          )}

          <div className="proposal-panel">
            <div className="proposal-panel-head">
              <span className="proposal-panel-icon">
                <Sparkles size={15} />
              </span>
              <div>
                <strong>{t('project.proposals')}</strong>
                <span>{t('project.proposalsHint')}</span>
              </div>
            </div>
            {passage.alternatives.titles.length > 0 ||
            passage.alternatives.hooks.length > 0 ||
            passage.alternatives.descriptions.length > 0 ||
            passage.alternatives.hashtags.length > 0 ? (
              <div className="proposal-groups">
                {passage.alternatives.hooks.length > 0 && (
                  <div className="proposal-group">
                    <div className="proposal-group-label">
                      <Flame size={12} />
                      {t('project.hook')}
                    </div>
                    <div className="proposal-items">
                      {passage.alternatives.hooks.map((hook, i) => {
                        const applied = draft.hook.trim() === hook.trim();
                        return (
                          <button
                            key={`${hook}-${i}`}
                            type="button"
                            className={`proposal-item ${applied ? 'is-applied' : ''}`}
                            onClick={() => edit({ hook })}
                          >
                            <span className="proposal-item-index">{i + 1}</span>
                            <span className="proposal-item-text">{hook}</span>
                            <span className="proposal-item-action">{applied ? t('project.appliedProposal') : t('project.useProposal')}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {passage.alternatives.titles.length > 0 && (
                  <div className="proposal-group">
                    <div className="proposal-group-label">
                      <TypeIcon />
                      {t('project.titleLabel')}
                    </div>
                    <div className="proposal-items">
                      {passage.alternatives.titles.map((title, i) => {
                        const applied = draft.title.trim() === title.trim();
                        return (
                          <button
                            key={`${title}-${i}`}
                            type="button"
                            className={`proposal-item ${applied ? 'is-applied' : ''}`}
                            onClick={() => edit({ title })}
                          >
                            <span className="proposal-item-index">{i + 1}</span>
                            <span className="proposal-item-text">{title}</span>
                            <span className="proposal-item-action">{applied ? t('project.appliedProposal') : t('project.useProposal')}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {passage.alternatives.descriptions.length > 0 && (
                  <div className="proposal-group">
                    <div className="proposal-group-label">
                      <QuoteIcon />
                      {t('project.description')}
                    </div>
                    <div className="proposal-items">
                      {passage.alternatives.descriptions.map((description, i) => {
                        const applied = draft.description.trim() === description.trim();
                        return (
                          <button
                            key={`${description.slice(0, 24)}-${i}`}
                            type="button"
                            className={`proposal-item proposal-item-block ${applied ? 'is-applied' : ''}`}
                            onClick={() => edit({ description })}
                          >
                            <span className="proposal-item-index">{i + 1}</span>
                            <span className="proposal-item-text">{description}</span>
                            <span className="proposal-item-action">{applied ? t('project.appliedProposal') : t('project.useProposal')}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {passage.alternatives.hashtags.length > 0 && (
                  <div className="proposal-group">
                    <div className="proposal-group-label">
                      <Hash size={12} />
                      {t('project.hashtags')}
                    </div>
                    <div className="proposal-items">
                      {passage.alternatives.hashtags.map((tags, i) => {
                        const applied =
                          tags.length === draft.hashtags.length &&
                          tags.every((tag) => draft.hashtags.some((existing) => existing.toLowerCase() === tag.toLowerCase()));
                        return (
                          <button
                            key={i}
                            type="button"
                            className={`proposal-item proposal-item-tags ${applied ? 'is-applied' : ''}`}
                            onClick={() => edit({ hashtags: [...tags], hashtagInput: '' })}
                          >
                            <span className="proposal-item-index">{i + 1}</span>
                            <span className="proposal-item-text proposal-tags">
                              {tags.map((tag) => (
                                <span key={tag} className="proposal-tag">
                                  {tag}
                                </span>
                              ))}
                            </span>
                            <span className="proposal-item-action">{applied ? t('project.appliedProposal') : t('project.useProposal')}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="proposal-empty">{t('project.noProposals')}</div>
            )}
          </div>
        </aside>
      </div>
    </Modal>
  );
}


function TypeIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="4 7 4 4 20 4 20 7" />
      <line x1="9" y1="20" x2="15" y2="20" />
      <line x1="12" y1="4" x2="12" y2="20" />
    </svg>
  );
}

function QuoteIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z" />
      <path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z" />
    </svg>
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
