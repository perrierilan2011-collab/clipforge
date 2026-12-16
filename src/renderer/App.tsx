import { useEffect, useRef } from 'react';
import { AppProvider, useApp } from './state/AppContext';
import { Sidebar, TitleBar } from './components/Nav';
import { ScrollBubble, ToastStack } from './components/ui';
import { ClipModal } from './components/ClipModal';
import { SetupWizard } from './components/SetupWizard';
import { HomePage } from './pages/HomePage';
import { NewProjectPage } from './pages/NewProjectPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { ClipsPage } from './pages/ClipsPage';
import { SubtitlesPage } from './pages/SubtitlesPage';
import { SocialPage } from './pages/SocialPage';
import { SettingsPage } from './pages/SettingsPage';
import { Loader2 } from 'lucide-react';

function CurrentPage() {
  const { page } = useApp();
  switch (page) {
    case 'home':
      return <HomePage />;
    case 'new':
      return <NewProjectPage />;
    case 'projects':
      return <ProjectsPage />;
    case 'project':
      return <ProjectDetailPage />;
    case 'clips':
      return <ClipsPage />;
    case 'subtitles':
      return <SubtitlesPage />;
    case 'social':
      return <SocialPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <HomePage />;
  }
}

function Shell() {
  const { ready, t, page, projectId } = useApp();
  const scrollRef = useRef<HTMLDivElement>(null);
  const stageKey = page === 'project' ? `project:${projectId ?? ''}` : page;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [stageKey]);

  return (
    <div className="app-shell">
      <TitleBar />
      <div className="app-body">
        <Sidebar />
        <main className="app-main">
          <div className="app-scroll" ref={scrollRef}>
            {ready ? (
              <div key={stageKey} className="page-transition">
                <CurrentPage />
              </div>
            ) : (
              <div className="app-boot">
                <div className="boot-logo">
                  <img src="./icons/icon-128.png" alt="" draggable={false} />
                  <span className="boot-glow" />
                </div>
                <div className="boot-name">ClipForge</div>
                <div className="boot-status">
                  <Loader2 size={16} className="spin" />
                  {t('common.loading')}
                </div>
              </div>
            )}
          </div>
          <ScrollBubble />
        </main>
      </div>
      <ClipModal />
      <SetupWizard />
      <ToastStack />
    </div>
  );
}

export function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
