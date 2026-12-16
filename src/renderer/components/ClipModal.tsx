import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Captions,
  Check,
  Download,
  FolderOpen,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Save,
  Scissors,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { ClipDetail, SubtitleStyle } from '../../shared/types';
import { formatBytes, formatDuration, SUBTITLE_PRESETS } from '../../shared/catalog';
import { getSocialPlatform } from '../../shared/social';
import { mediaUrl } from '../../shared/media';
import { useApp } from '../state/AppContext';
import { errorText, formatDate } from '../lib/helpers';
import { ConfirmDialog, Modal, Segmented, Spinner, StatusBadge } from './ui';
import { SubtitleEditor, SubtitlePreview } from './SubtitlePreview';
import { StudioEditor } from './StudioEditor';

export function ClipModal() {
  const {
    clipModal,
    closeClip,
    t,
    settings,
    pushToast,
    refreshClips,
    refreshStats,
    refreshProjects,
    refreshSocial,
    social,
    projects,
    navigate,
  } = useApp();
  const [detail, setDetail] = useState<ClipDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'details' | 'subtitles' | 'studio' | 'publish'>('details');
  const [publishSelection, setPublishSelection] = useState<string[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [draftStyle, setDraftStyle] = useState<SubtitleStyle>(settings.subtitleStyle);
  const [meta, setMeta] = useState({ name: '', title: '', hook: '', description: '', hashtags: '' });
  const [savingMeta, setSavingMeta] = useState(false);
  const [applyingStyle, setApplyingStyle] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [videoVersion, setVideoVersion] = useState(Date.now());

  const clipId = clipModal?.clipId ?? null;

  useEffect(() => {
    if (!clipId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setTab(clipModal?.tab ?? 'details');
    window.clipforge.clips
      .get(clipId)
      .then((value) => {
        if (cancelled) return;
        if (!value) {
          setError(t('err.noClip'));
          return;
        }
        setDetail(value);
        setDraftStyle(value.renderParams?.subtitleStyle ?? settings.subtitleStyle);
        setMeta({
          name: value.name,
          title: value.title,
          hook: value.hook,
          description: value.description,
          hashtags: value.hashtags.join(' '),
        });
        setVideoVersion(Date.now());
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
  }, [clipId, clipModal?.nonce]);

  const publishProject = useMemo(
    () => (detail ? projects.find((project) => project.id === detail.projectId) ?? null : null),
    [detail, projects],
  );
  const publishFolder = useMemo(
    () => (publishProject?.folderId ? social?.folders.find((folder) => folder.id === publishProject.folderId) ?? null : null),
    [publishProject, social?.folders],
  );
  const publishBlocked = useMemo(() => {
    const map = new Map<string, string>();
    for (const job of social?.jobs ?? []) {
      if (!detail || job.clipId !== detail.id) continue;
      if (job.status === 'scheduled' || job.status === 'publishing' || job.status === 'published') {
        map.set(job.accountId, job.status);
      }
    }
    return map;
  }, [social?.jobs, detail]);
  const publishAccounts = useMemo(
    () => (social?.accounts ?? []).filter((account) => account.enabled),
    [social?.accounts],
  );

  useEffect(() => {
    if (!detail || tab !== 'publish') return;
    const available = publishAccounts.filter((account) => !publishBlocked.has(account.id));
    const preferred = publishFolder
      ? available.filter((account) => publishFolder.accountIds.includes(account.id))
      : available;
    setPublishSelection(preferred.map((account) => account.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.id, tab, publishAccounts.length, publishFolder?.id, publishBlocked.size]);

  const publishClip = async () => {
    if (!detail || publishSelection.length === 0) {
      pushToast('warning', t('clips.publishSelect'));
      return;
    }
    setPublishing(true);
    try {
      const count = await window.clipforge.social.publishClip({
        clipId: detail.id,
        accountIds: publishSelection,
        immediate: true,
      });
      await refreshSocial();
      if (count === 0) return;
    } catch (err) {
      pushToast('error', t('social.toast.failed'), errorText(err));
    } finally {
      setPublishing(false);
    }
  };

  if (!clipModal) return null;

  const saveMetadata = async () => {
    if (!detail) return;
    if (!meta.name.trim()) {
      pushToast('warning', t('clips.nameRequired'));
      return;
    }
    setSavingMeta(true);
    try {
      const updated = await window.clipforge.clips.update(detail.id, {
        name: meta.name.trim(),
        title: meta.title.trim(),
        hook: meta.hook.trim(),
        description: meta.description.trim(),
        hashtags: meta.hashtags.split(/\s+/).map((x) => x.trim()).filter(Boolean),
      });
      setDetail(updated);
      setMeta({
        name: updated.name,
        title: updated.title,
        hook: updated.hook,
        description: updated.description,
        hashtags: updated.hashtags.join(' '),
      });
      setVideoVersion(Date.now());
      await refreshClips();
      pushToast('success', t('clips.metadataSaved'));
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setSavingMeta(false);
    }
  };

  const applyStyle = async () => {
    if (!detail) return;
    setApplyingStyle(true);
    try {
      const updated = await window.clipforge.clips.updateSubtitles(detail.id, draftStyle);
      setDetail(updated);
      setVideoVersion(Date.now());
      await refreshClips();
      await refreshStats();
      pushToast('success', t('clips.subtitlesApplied'));
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setApplyingStyle(false);
    }
  };

  const regenerate = async () => {
    if (!detail) return;
    setRegenerating(true);
    pushToast('info', t('clips.regenerating'));
    try {
      const updated = await window.clipforge.clips.regenerate(detail.id);
      setDetail(updated);
      setVideoVersion(Date.now());
      await refreshClips();
      await refreshStats();
      pushToast('success', t('clips.regenerated'));
    } catch (err) {
      pushToast('error', t('clips.regenerateError'), errorText(err));
    } finally {
      setRegenerating(false);
    }
  };

  const exportClip = async () => {
    if (!detail) return;
    try {
      const target = await window.clipforge.clips.export(detail.id);
      if (target) pushToast('success', t('clips.export'), t('clips.exported', { path: target }));
    } catch (err) {
      pushToast('error', t('clips.exportFailed'), errorText(err));
    }
  };

  const removeClip = async () => {
    if (!detail) return;
    setDeleting(true);
    try {
      await window.clipforge.clips.delete(detail.id);
      await refreshClips();
      await refreshStats();
      await refreshProjects();
      pushToast('success', t('clips.deleted'));
      closeClip();
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const tabs = (
    <div className="segmented clip-tabs">
      <button
        type="button"
        className={`segmented-item ${tab === 'details' ? 'is-active' : ''}`}
        onClick={() => setTab('details')}
      >
        <Layers size={15} />
        {t('clips.detailsTab')}
      </button>
      <button
        type="button"
        className={`segmented-item ${tab === 'subtitles' ? 'is-active' : ''}`}
        onClick={() => setTab('subtitles')}
      >
        <Captions size={15} />
        {t('clips.subtitlesTab')}
      </button>
      <button
        type="button"
        className={`segmented-item ${tab === 'studio' ? 'is-active' : ''}`}
        onClick={() => setTab('studio')}
      >
        <Scissors size={15} />
        {t('clips.studioTab')}
      </button>
      <button
        type="button"
        className={`segmented-item ${tab === 'publish' ? 'is-active' : ''}`}
        onClick={() => setTab('publish')}
      >
        <Share2 size={15} />
        {t('clips.publishTab')}
      </button>
    </div>
  );

  const videoSrc = detail ? mediaUrl(detail.filePath, videoVersion) : '';
  const poster = detail?.thumbnailPath ? mediaUrl(detail.thumbnailPath, videoVersion) : undefined;

  return (
    <>
      <Modal
        open
        size="xl"
        icon={<Play size={20} />}
        title={detail?.title || detail?.name || t('clips.noClipSelected')}
        subtitle={
          detail
            ? `${detail.projectTitle} · ${formatDuration(detail.duration)} · ${detail.width}×${detail.height}`
            : undefined
        }
        onClose={closeClip}
        bodyClassName="clip-modal-body"
        footer={
          <div className="clip-modal-foot">
            <div className="clip-modal-foot-left">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void exportClip()}>
                <Download size={15} />
                {t('clips.export')}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.clipforge.clips.openFolder(clipId!)}>
                <FolderOpen size={15} />
                {t('clips.openFolder')}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void regenerate()} disabled={regenerating}>
                {regenerating ? <Spinner size={15} /> : <RefreshCw size={15} />}
                {t('clips.regenerate')}
              </button>
            </div>
            <div className="clip-modal-foot-right">
              <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={15} />
                {t('clips.delete')}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={closeClip}>
                <X size={15} />
                {t('common.close')}
              </button>
            </div>
          </div>
        }
      >
        {loading && (
          <div className="modal-loading">
            <Spinner size={26} />
            {t('common.loading')}
          </div>
        )}
        {error && !loading && (
          <div className="modal-loading error">
            <X size={24} />
            {error}
          </div>
        )}
        {detail && !loading && !error && tab === 'studio' && (
          <div className="clip-studio-page">
            <div className="clip-studio-head">
              <div className="clip-info-chips">
                <span className="chip chip-neutral">{formatDate(detail.createdAt, settings.language)}</span>
                <span className="chip chip-neutral">{detail.aspect}</span>
                <span className="chip chip-neutral">{formatBytes(detail.sizeBytes, settings.language)}</span>
                <span className="chip chip-violet">{detail.quality}</span>
                {detail.studioBasePath && <span className="chip chip-pink">{t('studio.editedChip')}</span>}
              </div>
              {tabs}
            </div>
            <StudioEditor
              detail={detail}
              onUpdated={(updated) => {
                setDetail(updated);
                setVideoVersion(Date.now());
              }}
            />
          </div>
        )}
        {detail && !loading && !error && tab !== 'studio' && (
          <div className="clip-modal-layout">
            <div className="clip-modal-player">
              <div className="clip-video-wrap">
                <video key={videoVersion} src={videoSrc} poster={poster} controls playsInline preload="metadata" />
              </div>
              <div className="clip-info-chips">
                <span className="chip chip-neutral">{formatDate(detail.createdAt, settings.language)}</span>
                <span className="chip chip-neutral">{detail.aspect}</span>
                <span className="chip chip-neutral">{formatBytes(detail.sizeBytes, settings.language)}</span>
                <span className="chip chip-violet">{detail.quality}</span>
                {detail.analysisEngine && (
                  <span className="chip chip-pink">
                    {detail.analysisEngine === 'ollama' ? t('clips.analysis.ai') : t('clips.analysis.heuristic')}
                  </span>
                )}
                {detail.status !== 'ready' && <StatusBadge status={detail.status} />}
              </div>
              {tabs}
            </div>

            <div className="clip-modal-panel">
              {tab === 'details' ? (
                <div className="clip-form">
                  <label className="field">
                    <span className="field-label">{t('clips.nameField')}</span>
                    <input
                      className="input"
                      value={meta.name}
                      onChange={(e) => setMeta({ ...meta, name: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">{t('clips.titleField')}</span>
                    <input
                      className="input"
                      value={meta.title}
                      onChange={(e) => setMeta({ ...meta, title: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">{t('clips.hookField')}</span>
                    <input
                      className="input"
                      value={meta.hook}
                      onChange={(e) => setMeta({ ...meta, hook: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">{t('clips.descField')}</span>
                    <textarea
                      className="input textarea"
                      rows={5}
                      value={meta.description}
                      onChange={(e) => setMeta({ ...meta, description: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">{t('clips.hashtagsField')}</span>
                    <input
                      className="input"
                      value={meta.hashtags}
                      onChange={(e) => setMeta({ ...meta, hashtags: e.target.value })}
                    />
                  </label>
                  <div className="clip-form-actions">
                    <button type="button" className="btn btn-primary" onClick={() => void saveMetadata()} disabled={savingMeta}>
                      {savingMeta ? <Spinner size={16} /> : <Save size={16} />}
                      {t('clips.saveMetadata')}
                    </button>
                  </div>
                </div>
              ) : tab === 'subtitles' ? (
                <div className="clip-substyle">
                  <div className="clip-substyle-scroll">
                    <div className="clip-style-preview">
                      <SubtitlePreview style={draftStyle} aspect={detail.aspect} height={240} />
                    </div>
                    <div className="preset-chips">
                      {SUBTITLE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className={`chip chip-click ${draftStyle.preset === preset.id ? 'chip-violet' : 'chip-neutral'}`}
                          onClick={() => setDraftStyle({ ...preset.style })}
                        >
                          {t(preset.labelKey as any)}
                        </button>
                      ))}
                    </div>
                    <SubtitleEditor style={draftStyle} onChange={setDraftStyle} />
                  </div>
                  <div className="clip-substyle-actions">
                    <div className="hint">{t('clips.renderingInBackground')}</div>
                    <button type="button" className="btn btn-primary" onClick={() => void applyStyle()} disabled={applyingStyle}>
                      {applyingStyle ? <Spinner size={16} /> : <Captions size={16} />}
                      {applyingStyle ? t('clips.applying') : t('clips.applySubtitles')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="clip-publish">
                  <div className="clip-publish-head">
                    <div>
                      <strong>{t('clips.publishTitle')}</strong>
                      <span>{t('clips.publishDesc')}</span>
                    </div>
                    {publishFolder && <span className="chip chip-violet">{publishFolder.name}</span>}
                  </div>

                  {publishAccounts.length === 0 ? (
                    <div className="clip-publish-empty">
                      <Share2 size={22} />
                      <span>{t('clips.publishNoAccounts')}</span>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => {
                          closeClip();
                          navigate('social');
                        }}
                      >
                        {t('clips.publishManage')}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="clip-publish-accounts">
                        {publishAccounts.map((account) => {
                          const blocked = publishBlocked.get(account.id);
                          const selected = publishSelection.includes(account.id);
                          const color = getSocialPlatform(account.platform)?.color ?? '#8B5CF6';
                          return (
                            <label
                              key={account.id}
                              className={`clip-publish-account ${selected ? 'is-selected' : ''} ${blocked ? 'is-blocked' : ''}`}
                            >
                              <input
                                type="checkbox"
                                disabled={!!blocked}
                                checked={selected && !blocked}
                                onChange={() => {
                                  setPublishSelection((prev) =>
                                    prev.includes(account.id)
                                      ? prev.filter((id) => id !== account.id)
                                      : [...prev, account.id],
                                  );
                                }}
                              />
                              <span className="social-platform-dot" style={{ background: color }} />
                              <span className="clip-publish-account-text">
                                <strong>{account.name}</strong>
                                <small>{getSocialPlatform(account.platform)?.name}</small>
                              </span>
                              {blocked ? (
                                <span className="chip chip-neutral">
                                  {blocked === 'published' ? t('clips.publishAlready') : t('clips.publishQueued')}
                                </span>
                              ) : (
                                <span className="clip-publish-check">
                                  {selected && <Check size={12} strokeWidth={3} />}
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                      <div className="clip-publish-actions">
                        <span className="hint">
                          {publishFolder ? t('clips.publishFolderHint') : t('clips.publishAllAccounts')}
                        </span>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => void publishClip()}
                          disabled={publishing || publishSelection.length === 0}
                        >
                          {publishing ? <Spinner size={16} /> : <Share2 size={16} />}
                          {t('clips.publishNow')}
                        </button>
                      </div>
                    </>
                  )}
                  {publishBlocked.size > 0 && publishAccounts.length > 0 && (
                    <div className="clip-publish-note">
                      <AlertTriangle size={13} />
                      {t('social.toast.alreadyQueuedBody')}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title={t('clips.deleteConfirm')}
        message={t('clips.deleteConfirmDesc')}
        danger
        busy={deleting}
        confirmLabel={t('clips.delete')}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void removeClip()}
      />
    </>
  );
}
