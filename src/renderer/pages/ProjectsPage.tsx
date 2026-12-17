import { useMemo, useState } from 'react';
import {
  Clapperboard,
  Clock,
  Film,
  FolderKanban,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { formatDuration } from '../../shared/catalog';
import { mediaUrl } from '../../shared/media';
import type { Project } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { errorText, formatDate } from '../lib/helpers';
import { ConfirmDialog, EmptyState, PageHeader, ProgressBar, Spinner, StatusBadge } from '../components/ui';
import { QueuePanel } from '../components/QueuePanel';

type Filter = 'all' | 'active' | 'queued' | 'done' | 'failed';

const FILTERS: { id: Filter; labelKey: string }[] = [
  { id: 'all', labelKey: 'projects.filter.all' },
  { id: 'active', labelKey: 'projects.filter.active' },
  { id: 'queued', labelKey: 'projects.filter.queued' },
  { id: 'done', labelKey: 'projects.filter.done' },
  { id: 'failed', labelKey: 'projects.filter.failed' },
];

function matchesFilter(project: Project, filter: Filter): boolean {
  switch (filter) {
    case 'active':
      return ['running', 'paused', 'awaiting_review'].includes(project.status);
    case 'queued':
      return project.status === 'queued';
    case 'done':
      return project.status === 'completed';
    case 'failed':
      return ['failed', 'cancelled'].includes(project.status);
    default:
      return true;
  }
}

export function ProjectsPage() {
  const { t, settings, projects, navigate, openProject, pushToast, refreshProjects, refreshQueue, refreshStats } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmProject, setConfirmProject] = useState<Project | null>(null);

  const completedCount = projects.filter((p) => p.status === 'completed').length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((project) => {
      if (!matchesFilter(project, filter)) return false;
      if (q && !project.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [projects, filter, search]);

  const removeProject = async (project: Project) => {
    if (deletingId) return;
    setDeletingId(project.id);
    try {
      await window.clipforge.projects.delete(project.id);
      await Promise.all([refreshProjects(), refreshQueue(), refreshStats()]);
      setConfirmProject(null);
      pushToast('success', t('projects.deleted'), project.title);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="page projects-page">
      <PageHeader
        title={t('projects.title')}
        subtitle={t('projects.subtitle')}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => navigate('new')}>
            <Plus size={16} />
            {t('home.newProject')}
          </button>
        }
      />

      <QueuePanel />

      <div className="toolbar">
        <div className="filter-pills">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`filter-pill ${filter === f.id ? 'is-active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              {(t as (k: string) => string)(f.labelKey)}
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <span className="toolbar-count">
            {completedCount} {t('projects.videosProcessed')}
          </span>
          <div className="search-box">
            <Search size={16} />
            <input
              className="input search-input"
              placeholder={t('projects.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban size={28} />}
          title={t('projects.empty')}
          description={t('projects.emptyDesc')}
          action={
            <button type="button" className="btn btn-primary" onClick={() => navigate('new')}>
              <Plus size={16} />
              {t('home.newProject')}
            </button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Search size={26} />} title={t('projects.noResults')} />
      ) : (
        <div className="project-grid">
          {filtered.map((project) => (
            <div key={project.id} className={`project-card status-${project.status}`} onClick={() => openProject(project.id)}>
              <div className="project-card-thumb">
                {project.thumbnailPath ? (
                  <img src={mediaUrl(project.thumbnailPath, project.updatedAt)} alt="" draggable={false} loading="lazy" />
                ) : (
                  <div className="project-card-fallback">
                    <Film size={30} />
                  </div>
                )}
                <div className="project-card-shade" />
                <span className="project-card-duration">{formatDuration(project.duration)}</span>
                <span className={`project-card-source ${project.sourceType}`}>
                  {project.sourceType === 'youtube' ? t('source.badge.youtube') : t('source.badge.file')}
                </span>
                <button
                  type="button"
                  className="project-card-delete"
                  disabled={deletingId === project.id}
                  title={t('projects.delete')}
                  aria-label={t('projects.delete')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmProject(project);
                  }}
                >
                  {deletingId === project.id ? <Spinner size={14} /> : <Trash2 size={15} />}
                </button>
              </div>
              <div className="project-card-body">
                <div className="project-card-top">
                  <div className="project-card-title" title={project.title}>
                    {project.title}
                  </div>
                  <StatusBadge status={project.status} />
                </div>
                <div className="project-card-meta">
                  <span>
                    <Clapperboard size={13} />
                    {t('projects.clipsCount', { n: project.clipCount })}
                  </span>
                  <span>
                    <Clock size={13} />
                    {formatDate(project.createdAt, settings.language)}
                  </span>
                  {project.params?.aspect && <span className="meta-chip">{project.params.aspect}</span>}
                </div>
                {(project.status === 'running' || project.status === 'queued') && (
                  <div className="project-card-progress">
                    <div className="project-card-progress-head">
                      <span>{(t as (k: string) => string)(`step.${Math.max(0, Math.min(7, project.currentStep))}`)}</span>
                      <span>{Math.round(project.progress)} %</span>
                    </div>
                    <ProgressBar value={project.progress} height={5} animated={project.status === 'running'} />
                  </div>
                )}
                {project.status === 'awaiting_review' && (
                  <div className="project-card-note violet">{t('project.awaitingReview')}</div>
                )}
                {project.status === 'failed' && project.error && (
                  <div className="project-card-note red" title={project.error}>
                    {project.error}
                  </div>
                )}
                {project.status === 'paused' && <div className="project-card-note amber">{t('status.paused')}</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!confirmProject}
        danger
        busy={!!confirmProject && deletingId === confirmProject.id}
        title={t('projects.deleteConfirm')}
        message={
          confirmProject
            ? t('projects.deleteConfirmDescWithCount', { n: confirmProject.clipCount, title: confirmProject.title })
            : undefined
        }
        confirmLabel={t('projects.delete')}
        onConfirm={() => {
          if (confirmProject) void removeProject(confirmProject);
        }}
        onCancel={() => {
          if (!deletingId) setConfirmProject(null);
        }}
      />
    </div>
  );
}
