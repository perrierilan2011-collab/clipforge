import {
  ArrowRight,
  AudioLines,
  BrainCircuit,
  CheckCircle2,
  Clapperboard,
  Download,
  Film,
  FolderKanban,
  HardDrive,
  Layers,
  PlayCircle,
  Plus,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  Video,
  Zap,
} from 'lucide-react';
import { formatBytes, formatDuration } from '../../shared/catalog';
import { mediaUrl } from '../../shared/media';
import { useApp } from '../state/AppContext';
import { percent } from '../lib/helpers';
import { ClipCard } from '../components/ClipCard';
import { Chip, EmptyState, ProgressBar, Spinner, StatusBadge } from '../components/ui';
import { QueuePanel } from '../components/QueuePanel';

const SERVICE_ICONS = {
  ffmpeg: Film,
  whisper: AudioLines,
  ollama: BrainCircuit,
  ytdlp: Download,
};

function serviceStateLabel(state: string, t: (k: string) => string): string {
  switch (state) {
    case 'ready':
      return t('services.ready');
    case 'starting':
      return t('services.state.starting');
    case 'warning':
      return t('services.warning');
    case 'error':
      return t('services.state.error');
    default:
      return t('services.idle');
  }
}

export function HomePage() {
  const {
    t,
    settings,
    services,
    queue,
    projects,
    clips,
    stats,
    navigate,
    openProject,
    startServices,
    stopServices,
    deps,
    setSetupOpen,
    pushToast,
    refreshQueue,
  } = useApp();

  const runningTask = queue.find((task) => task.status === 'running');
  const queuedCount = queue.filter((task) => task.status === 'queued').length;
  const activeCount = runningTask ? 1 : 0;
  const interrupted = queue.filter((task) => task.status === 'paused' && task.interrupted);
  const recentProjects = projects.slice(0, 4);
  const recentClips = clips.slice(0, 4);

  const requiredMissing =
    deps.components.length > 0 &&
    (deps.components.find((c) => c.id === 'ffmpeg')?.status !== 'ready' ||
      deps.components.find((c) => c.id === 'whisper')?.status !== 'ready' ||
      deps.components.find((c) => c.id === 'python')?.status !== 'ready' ||
      deps.whisperModels.find((m) => m.id === settings.whisperModel)?.installed !== true);

  const diskUsedPct = stats && stats.diskTotalBytes > 0 ? (stats.diskUsedBytes / stats.diskTotalBytes) * 100 : 0;
  const diskFreePct = stats && stats.diskTotalBytes > 0 ? (stats.diskFreeBytes / stats.diskTotalBytes) * 100 : 0;

  const resumeAll = async () => {
    try {
      const count = await window.clipforge.queue.resumeInterrupted();
      await refreshQueue();
      if (count > 0) pushToast('success', t('toast.resumeRequested'));
      else pushToast('info', t('toast.noInterrupted'));
    } catch {
      // ignore
    }
  };

  return (
    <div className="page home-page">
      {interrupted.length > 0 && (
        <div className="banner banner-amber">
          <div className="banner-icon">
            <TriangleAlert size={20} />
          </div>
          <div className="banner-text">
            <strong>{t('home.interrupted')}</strong>
            <span>{t('home.interruptedDesc')}</span>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void resumeAll()}>
            <RotateCcw size={15} />
            {t('home.resumeAll')}
          </button>
        </div>
      )}

      {!settings.setupCompleted && (
        <div className="banner banner-violet">
          <div className="banner-icon">{deps.installing ? <Spinner size={20} /> : <Sparkles size={20} />}</div>
          <div className="banner-text">
            <strong>{deps.installing ? t('home.installing') : t('home.setupTitle')}</strong>
            <span>{deps.installing ? t('home.installingDesc') : t('home.setupDesc')}</span>
          </div>
          {deps.installing ? (
            <Chip tone="violet">{t('home.installing')}</Chip>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setSetupOpen(true)}>
              <Sparkles size={15} />
              {t('home.openSetup')}
            </button>
          )}
        </div>
      )}

      <div className="home-hero">
        <div className="hero-copy">
          <div className="hero-badge">
            <span className="hero-badge-dot" />
            {t('home.heroBadge')}
          </div>
          <h1>{t('home.welcome')}</h1>
          <p>{t('home.welcomeSub')}</p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate('new')}>
              <Plus size={18} />
              {t('home.newProject')}
            </button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => navigate('projects')}>
              <FolderKanban size={17} />
              {t('nav.projects')}
            </button>
          </div>
          <div className="hero-mini-stats">
            <div>
              <strong>{projects.length}</strong>
              <span>{t('projects.title')}</span>
            </div>
            <div className="hero-mini-sep" />
            <div>
              <strong>{clips.length}</strong>
              <span>{t('clips.title')}</span>
            </div>
            <div className="hero-mini-sep" />
            <div>
              <strong>{activeCount + queuedCount}</strong>
              <span>{t('nav.queue')}</span>
            </div>
          </div>
        </div>

        <div className={`services-card status-${services.status}`}>
          <div className="services-card-glow" />
          <div className="services-head">
            <div className="services-title">
              <div className="services-icon">
                <Zap size={20} />
              </div>
              <div>
                <h3>{t('services.title')}</h3>
                <p>{(t as (k: string) => string)(`services.desc.${services.status}`)}</p>
              </div>
            </div>
            <span className={`services-status-pill status-${services.status}`}>
              <span className="status-dot" />
              {(t as (k: string) => string)(`services.${services.status}`)}
            </span>
          </div>

          <div className="services-action-row">
            {services.status === 'running' ? (
              <>
                <button type="button" className="btn btn-success-soft btn-lg services-big-btn" disabled>
                  <CheckCircle2 size={20} />
                  {t('services.running')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void stopServices()}>
                  {t('services.stop')}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-lg services-big-btn"
                onClick={() => void startServices()}
                disabled={services.status === 'starting'}
              >
                {services.status === 'starting' ? <Spinner size={20} /> : <PlayCircle size={20} />}
                {services.status === 'starting'
                  ? services.currentAction ?? t('services.startingBtn')
                  : t('services.start')}
              </button>
            )}
          </div>

          {services.status === 'error' && services.message && (
            <div className="services-error">
              <TriangleAlert size={16} />
              <span>{services.message}</span>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setSetupOpen(true)}>
                {t('home.openSetup')}
              </button>
            </div>
          )}

          <div className="services-grid">
            {(['ffmpeg', 'whisper', 'ollama', 'ytdlp'] as const).map((key) => {
              const comp = services[key];
              const Icon = SERVICE_ICONS[key];
              const labelKey = key === 'ffmpeg' ? 'services.videoEngine' : key === 'whisper' ? 'services.transcription' : key === 'ollama' ? 'services.aiAnalysis' : 'services.downloader';
              const starting = comp.state === 'starting';
              return (
                <div key={key} className={`service-tile state-${comp.state}`}>
                  <div className="service-tile-top">
                    <span className="service-tile-icon">
                      {starting ? <Spinner size={17} /> : <Icon size={17} />}
                    </span>
                    <span className={`service-dot state-${comp.state}`} />
                  </div>
                  <div className="service-tile-name">{(t as (k: string) => string)(labelKey)}</div>
                  <div className="service-tile-state">{serviceStateLabel(comp.state, t as (k: string) => string)}</div>
                  <div className="service-tile-detail" title={comp.detail}>
                    {comp.detail || '—'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card" onClick={() => navigate('projects')}>
          <div className="stat-icon tone-violet">
            <Video size={19} />
          </div>
          <div className="stat-body">
            <div className="stat-label">{t('home.stat.videos')}</div>
            <div className="stat-value">{stats?.videosProcessed ?? 0}</div>
          </div>
          <ArrowRight size={16} className="stat-arrow" />
        </div>
        <div className="stat-card" onClick={() => navigate('clips')}>
          <div className="stat-icon tone-pink">
            <Clapperboard size={19} />
          </div>
          <div className="stat-body">
            <div className="stat-label">{t('home.stat.clips')}</div>
            <div className="stat-value">{stats?.clipsGenerated ?? 0}</div>
          </div>
          <ArrowRight size={16} className="stat-arrow" />
        </div>
        <div className="stat-card stat-card-disk">
          <div className="stat-icon tone-blue">
            <HardDrive size={19} />
          </div>
          <div className="stat-body">
            <div className="stat-label">{t('home.stat.disk')}</div>
            <div className="stat-value">{formatBytes(stats?.diskUsedBytes ?? 0, settings.language)}</div>
            <div className="stat-extra">{t('home.stat.diskOf', { total: formatBytes(stats?.diskFreeBytes ?? 0, settings.language) })}</div>
          </div>
        </div>
        <div className="stat-card" onClick={() => navigate('projects')}>
          <div className="stat-icon tone-amber">
            <Layers size={19} />
          </div>
          <div className="stat-body">
            <div className="stat-label">{t('home.stat.queue')}</div>
            <div className="stat-value stat-value-sm">
              {runningTask
                ? t('home.stat.queueActive', { n: 1 })
                : queuedCount > 0
                  ? t('home.stat.queueQueued', { n: queuedCount })
                  : t('home.stat.queueIdle')}
            </div>
          </div>
          {runningTask ? <div className="stat-pct">{percent(runningTask.progress)} %</div> : <ArrowRight size={16} className="stat-arrow" />}
        </div>
      </div>

      {(runningTask || queuedCount > 0) && <QueuePanel compact />}

      <div className="home-columns">
        <section className="section-block">
          <div className="section-head">
            <h2>{t('home.recentProjects')}</h2>
            <button type="button" className="link-btn" onClick={() => navigate('projects')}>
              {t('home.seeAll')} <ArrowRight size={14} />
            </button>
          </div>
          {recentProjects.length === 0 ? (
            <EmptyState
              icon={<FolderKanban size={26} />}
              title={t('home.noProjects')}
              description={t('home.noProjectsDesc')}
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('new')}>
                  <Plus size={15} />
                  {t('home.newProject')}
                </button>
              }
            />
          ) : (
            <div className="project-mini-grid">
              {recentProjects.map((project) => (
                <button key={project.id} type="button" className="project-mini" onClick={() => openProject(project.id)}>
                  <div className="project-mini-thumb">
                    {project.thumbnailPath ? (
                      <img src={mediaUrl(project.thumbnailPath, project.updatedAt)} alt="" draggable={false} />
                    ) : (
                      <div className="project-mini-fallback">
                        <Film size={22} />
                      </div>
                    )}
                    <span className="project-mini-duration">{formatDuration(project.duration)}</span>
                  </div>
                  <div className="project-mini-body">
                    <div className="project-mini-title">{project.title}</div>
                    <div className="project-mini-meta">
                      <StatusBadge status={project.status} />
                      <span>{t('projects.clipsCount', { n: project.clipCount })}</span>
                    </div>
                    {(project.status === 'running' || project.status === 'queued') && (
                      <ProgressBar value={project.progress} height={4} />
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="section-block">
          <div className="section-head">
            <h2>{t('home.recentClips')}</h2>
            <button type="button" className="link-btn" onClick={() => navigate('clips')}>
              {t('home.seeAll')} <ArrowRight size={14} />
            </button>
          </div>
          {recentClips.length === 0 ? (
            <EmptyState
              icon={<Clapperboard size={26} />}
              title={t('home.noClips')}
              description={t('home.noClipsDesc')}
            />
          ) : (
            <div className="clips-grid clips-grid-2">
              {recentClips.map((clip) => (
                <ClipCard key={clip.id} clip={clip} compact />
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="section-block">
        <div className="section-head">
          <h2>{t('home.storage')}</h2>
        </div>
        <div className="storage-card">
          <div className="storage-item">
            <div className="storage-row">
              <span>{t('home.storageUsed')}</span>
              <strong>{formatBytes(stats?.diskUsedBytes ?? 0, settings.language)}</strong>
            </div>
            <ProgressBar value={diskUsedPct} height={8} />
          </div>
          <div className="storage-item">
            <div className="storage-row">
              <span>{t('home.storageFree')}</span>
              <strong>{formatBytes(stats?.diskFreeBytes ?? 0, settings.language)}</strong>
            </div>
            <ProgressBar value={diskFreePct} height={8} tone="green" />
          </div>
          <div className="storage-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.clipforge.app.openPath('clips')}>
              <FolderKanban size={15} />
              {t('home.openFolder')}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('settings')}>
              {t('settings.title')}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
