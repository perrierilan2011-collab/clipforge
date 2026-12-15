import {
  Captions,
  Clapperboard,
  FolderKanban,
  House,
  Layers,
  Settings as SettingsIcon,
  Share2,
  SquarePlus,
  Zap,
} from 'lucide-react';
import { useApp, type Page } from '../state/AppContext';
import { percent } from '../lib/helpers';

const NAV_ITEMS: { page: Page; labelKey: string; icon: typeof House; match?: Page[] }[] = [
  { page: 'home', labelKey: 'nav.home', icon: House },
  { page: 'new', labelKey: 'nav.new', icon: SquarePlus },
  { page: 'projects', labelKey: 'nav.projects', icon: FolderKanban, match: ['project'] },
  { page: 'clips', labelKey: 'nav.clips', icon: Clapperboard },
  { page: 'subtitles', labelKey: 'nav.subtitles', icon: Captions },
  { page: 'social', labelKey: 'nav.social', icon: Share2 },
  { page: 'settings', labelKey: 'nav.settings', icon: SettingsIcon },
];

export function Sidebar() {
  const { t, page, navigate, queue, info, social } = useApp();
  const activeTasks = queue.filter((task) => task.status === 'running' || task.status === 'queued');
  const running = queue.find((task) => task.status === 'running');
  const activeCount = activeTasks.length;
  const socialPending = social?.jobs.filter((job) => job.status === 'scheduled' || job.status === 'publishing').length ?? 0;

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">
          <img src="./icons/icon-64.png" alt="" draggable={false} />
        </div>
        <div className="brand-text">
          <div className="brand-name">ClipForge</div>
        </div>
      </div>

      <nav className="nav">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = item.page === page || item.match?.includes(page);
          return (
            <button
              key={item.page}
              type="button"
              className={`nav-item ${isActive ? 'is-active' : ''}`}
              onClick={() => navigate(item.page)}
            >
              <span className="nav-icon">
                <Icon size={19} strokeWidth={isActive ? 2.4 : 2} />
              </span>
              <span className="nav-label">{(t as (k: string) => string)(item.labelKey)}</span>
              {item.page === 'projects' && activeCount > 0 && <span className="nav-badge">{activeCount}</span>}
              {item.page === 'social' && socialPending > 0 && <span className="nav-badge">{socialPending}</span>}
              {item.page === 'home' && activeCount > 0 && <span className="nav-live-dot" />}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-spacer" />

      <div className={`sidebar-task ${running ? 'is-running' : ''}`}>
        <div className="sidebar-task-head">
          <Layers size={15} />
          <span>{t('nav.queue')}</span>
          {activeCount > 0 && <span className="sidebar-task-count">{activeCount}</span>}
        </div>
        {running ? (
          <button type="button" className="sidebar-task-body" onClick={() => navigate('projects')}>
            <div className="sidebar-task-title">{running.projectTitle}</div>
            <div className="sidebar-task-step">
              {(t as (k: string) => string)(`step.${Math.min(7, running.step)}`)}
            </div>
            <div className="sidebar-progress">
              <span style={{ width: `${percent(running.progress)}%` }} />
            </div>
            <div className="sidebar-task-pct">{percent(running.progress)} %</div>
          </button>
        ) : activeCount > 0 ? (
          <button type="button" className="sidebar-task-idle" onClick={() => navigate('projects')}>
            <Zap size={13} />
            {t('nav.queuedTasks', { n: activeCount })}
          </button>
        ) : (
          <div className="sidebar-task-idle is-idle">
            <span className="mini-dot" />
            {t('home.stat.queueIdle')}
          </div>
        )}
      </div>

      <div className="sidebar-footer">
        <span>v{info?.version ?? '1.0.0'}</span>
        <span className="sidebar-footer-dot" />
        <span>100 % local</span>
      </div>
    </aside>
  );
}

const PAGE_TITLES: Record<Page, string> = {
  home: 'nav.home',
  new: 'nav.new',
  projects: 'nav.projects',
  project: 'nav.projects',
  clips: 'nav.clips',
  subtitles: 'nav.subtitles',
  social: 'nav.social',
  settings: 'nav.settings',
};

export function TitleBar() {
  const { t, page, services, queue, navigate } = useApp();
  const active = queue.find((task) => task.status === 'running');
  const serviceTone =
    services.status === 'running'
      ? 'green'
      : services.status === 'starting'
        ? 'violet'
        : services.status === 'error'
          ? 'red'
          : 'gray';
  return (
    <div className="titlebar">
      <div className="titlebar-title">{(t as (k: string) => string)(PAGE_TITLES[page])}</div>
      <div className="titlebar-right">
        {active && (
          <button type="button" className="titlebar-chip titlebar-chip-live" onClick={() => navigate('projects')}>
            <span className="live-pulse" />
            {active.projectTitle.slice(0, 26)} · {percent(active.progress)} %
          </button>
        )}
        <button type="button" className={`titlebar-chip tone-${serviceTone}`} onClick={() => navigate('home')}>
          <span className="status-dot" />
          {(t as (k: string) => string)(`services.${services.status === 'stopped' ? 'stopped' : services.status}`)}
        </button>
      </div>
    </div>
  );
}
