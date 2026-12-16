import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { makeT, type TFunction } from '../../shared/i18n';
import { loadInstalledFonts } from '../lib/fonts';
import type {
  AppInfo,
  Clip,
  DepsSnapshot,
  FontLibrarySnapshot,
  Project,
  QueueTask,
  ServicesState,
  Settings,
  SocialOverview,
  Stats,
} from '../../shared/types';

export type Page = 'home' | 'new' | 'projects' | 'project' | 'clips' | 'subtitles' | 'social' | 'settings';

export interface ToastItem {
  id: number;
  kind: 'info' | 'success' | 'error' | 'warning';
  title: string;
  message?: string;
}

export interface ClipModalState {
  clipId: string;
  tab: 'details' | 'subtitles' | 'studio';
  nonce: number;
}

export interface AppContextValue {
  ready: boolean;
  settings: Settings;
  services: ServicesState;
  deps: DepsSnapshot;
  queue: QueueTask[];
  projects: Project[];
  clips: Clip[];
  social: SocialOverview | null;
  fonts: FontLibrarySnapshot;
  stats: Stats | null;
  info: AppInfo | null;
  t: TFunction;
  page: Page;
  projectId: string | null;
  toasts: ToastItem[];
  setupOpen: boolean;
  clipModal: ClipModalState | null;
  passagesVersion: number;
  navigate: (page: Page, projectId?: string) => void;
  openProject: (projectId: string) => void;
  openClip: (clipId: string, tab?: 'details' | 'subtitles' | 'studio') => void;
  closeClip: () => void;
  setSetupOpen: (open: boolean) => void;
  pushToast: (kind: ToastItem['kind'], title: string, message?: string) => void;
  dismissToast: (id: number) => void;
  refreshSettings: () => Promise<Settings | null>;
  refreshServices: () => Promise<void>;
  refreshDeps: () => Promise<void>;
  refreshQueue: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshClips: () => Promise<void>;
  refreshSocial: () => Promise<void>;
  refreshFonts: () => Promise<void>;
  refreshStats: () => Promise<void>;
  saveSettings: (patch: Partial<Settings>, options?: { silent?: boolean; toastTitle?: string; toastMessage?: string }) => Promise<Settings | null>;
  startServices: () => Promise<void>;
  stopServices: () => Promise<void>;
  bumpGlobal: number;
}

const defaultServices: ServicesState = {
  status: 'stopped',
  message: null,
  currentAction: null,
  ffmpeg: { state: 'idle', detail: '' },
  whisper: { state: 'idle', detail: '' },
  ollama: { state: 'idle', detail: '' },
  ytdlp: { state: 'idle', detail: '' },
  hwEncoder: null,
  updatedAt: 0,
};

const defaultFonts: FontLibrarySnapshot = {
  installed: [],
  state: {
    installing: false,
    total: 0,
    completed: 0,
    failed: 0,
    currentFamily: null,
    downloadedBytes: 0,
    totalBytes: 0,
  },
  catalogCount: 0,
};

const defaultDeps: DepsSnapshot = {
  components: [],
  whisperModels: [],
  ollamaModels: [],
  installQueue: [],
  installing: false,
};

const defaultSettings: Settings = {
  language: 'fr',
  clipsDir: '',
  exportQuality: '1080p',
  defaultAspect: '9:16',
  defaultFormat: '9:16',
  defaultClipCount: 3,
  defaultClipDuration: 30,
  defaultStyle: 'auto',
  whisperModel: 'small',
  whisperLanguage: 'auto',
  whisperDevice: 'auto',
  whisperCompute: 'auto',
  ollamaPort: 11434,
  ollamaModel: 'qwen2.5:3b',
  ollamaTemperature: 0.3,
  ollamaEnabled: true,
  hwAccel: 'auto',
  concurrentJobs: 1,
  launchAtLogin: false,
  notifications: true,
  subtitleStyle: {
    preset: 'minimaliste',
    font: 'Montserrat Medium',
    fontSize: 50,
    bold: false,
    uppercase: false,
    color: '#FFFFFF',
    highlightColor: '#C4B5FD',
    outlineColor: '#000000',
    outlineWidth: 2,
    shadow: 1,
    position: 'bottom',
    positionY: 82,
    maxWords: 5,
    background: false,
    backgroundColor: '#0B0714',
    backgroundOpacity: 60,
    animation: false,
    letterSpacing: 0,
  },
  customPresets: [],
  socialSettings: {
    enabled: true,
    defaultDelaySeconds: 300,
    defaultJitterSeconds: 30,
    defaultStartDelaySeconds: 60,
    defaultMaxPerDay: 0,
    retryLimit: 3,
    retryDelayMinutes: 10,
    notifyOnPublish: true,
  },
  autoResume: false,
  keepSourceFiles: true,
  updateFeedUrl: '',
  setupCompleted: false,
  firstRunDone: false,
  welcomeSeen: false,
};

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [services, setServices] = useState<ServicesState>(defaultServices);
  const [deps, setDeps] = useState<DepsSnapshot>(defaultDeps);
  const [queue, setQueue] = useState<QueueTask[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [social, setSocial] = useState<SocialOverview | null>(null);
  const [fonts, setFonts] = useState<FontLibrarySnapshot>(defaultFonts);
  const [stats, setStats] = useState<Stats | null>(null);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [page, setPage] = useState<Page>('home');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [setupOpen, setSetupOpenState] = useState(false);
  const [clipModal, setClipModal] = useState<ClipModalState | null>(null);
  const [passagesVersion, setPassagesVersion] = useState(0);
  const [bumpGlobal, setBumpGlobal] = useState(0);
  const toastIdRef = useRef(1);
  const toastTimers = useRef<Map<number, number>>(new Map());
  const autoOpenedSetup = useRef(false);

  const t = useMemo(() => makeT(settings.language), [settings.language]);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((x) => x.id !== id));
    const timer = toastTimers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimers.current.delete(id);
    }
  }, []);

  const pushToast = useCallback(
    (kind: ToastItem['kind'], title: string, message?: string) => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-4), { id, kind, title, message }]);
      const timer = window.setTimeout(() => {
        setToasts((prev) => prev.filter((x) => x.id !== id));
        toastTimers.current.delete(id);
      }, kind === 'error' ? 7000 : 4800);
      toastTimers.current.set(id, timer);
    },
    [],
  );

  const refreshSettings = useCallback(async () => {
    try {
      const s = await window.clipforge.settings.get();
      setSettings(s);
      return s;
    } catch {
      return null;
    }
  }, []);

  const refreshServices = useCallback(async () => {
    try {
      setServices(await window.clipforge.services.getState());
    } catch {
      // ignore
    }
  }, []);

  const refreshDeps = useCallback(async () => {
    try {
      setDeps(await window.clipforge.deps.snapshot());
    } catch {
      // ignore
    }
  }, []);

  const refreshQueue = useCallback(async () => {
    try {
      setQueue(await window.clipforge.queue.list());
    } catch {
      // ignore
    }
  }, []);

  const refreshProjects = useCallback(async () => {
    try {
      setProjects(await window.clipforge.projects.list());
    } catch {
      // ignore
    }
  }, []);

  const refreshClips = useCallback(async () => {
    try {
      setClips(await window.clipforge.clips.list());
    } catch {
      // ignore
    }
  }, []);

  const refreshSocial = useCallback(async () => {
    try {
      setSocial(await window.clipforge.social.overview());
    } catch {
      // ignore
    }
  }, []);

  const refreshFonts = useCallback(async () => {
    try {
      const snapshot = await window.clipforge.fonts.snapshot();
      setFonts(snapshot);
      void loadInstalledFonts(snapshot.installed);
    } catch {
      // ignore
    }
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      setStats(await window.clipforge.app.stats());
    } catch {
      // ignore
    }
  }, []);

  // Initial load
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await window.clipforge.settings.get();
        if (cancelled) return;
        setSettings(s);
        const [servicesState, depsSnap, queueList, projectList, clipList, socialOverview, fontsSnap, statsVal, infoVal] = await Promise.all([
          window.clipforge.services.getState().catch(() => defaultServices),
          window.clipforge.deps.snapshot().catch(() => defaultDeps),
          window.clipforge.queue.list().catch(() => []),
          window.clipforge.projects.list().catch(() => []),
          window.clipforge.clips.list().catch(() => []),
          window.clipforge.social.overview().catch(() => null),
          window.clipforge.fonts.snapshot().catch(() => defaultFonts),
          window.clipforge.app.stats().catch(() => null),
          window.clipforge.app.info().catch(() => null),
        ]);
        if (cancelled) return;
        setServices(servicesState);
        setDeps(depsSnap);
        setQueue(queueList);
        setProjects(projectList);
        setClips(clipList);
        setSocial(socialOverview);
        setFonts(fontsSnap);
        void loadInstalledFonts(fontsSnap.installed);
        setStats(statsVal);
        setInfo(infoVal);
      } catch {
        // ignore
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = settings.language;
  }, [settings.language]);

  // Auto-open setup assistant on first launch
  useEffect(() => {
    if (!ready) return;
    if (!autoOpenedSetup.current && !settings.setupCompleted) {
      autoOpenedSetup.current = true;
      setSetupOpenState(true);
    }
  }, [ready, settings.setupCompleted]);

  // Subscribe to main-process events
  useEffect(() => {
    const api = window.clipforge;
    if (!api) return;
    const unsubs: (() => void)[] = [];
    unsubs.push(
      api.on('services:update', (state) => setServices(state)),
    );
    unsubs.push(
      api.on('deps:update', (snap) => setDeps(snap)),
    );
    unsubs.push(
      api.on('queue:update', (tasks) => setQueue(tasks)),
    );
    unsubs.push(
      api.on('social:update', (overview) => setSocial(overview)),
    );
    unsubs.push(
      api.on('fonts:update', (snapshot) => {
        setFonts(snapshot);
        void loadInstalledFonts(snapshot.installed);
      }),
    );
    unsubs.push(
      api.on('data:changed', (evt) => {
        setBumpGlobal((n) => n + 1);
        if (evt.kind === 'projects') {
          void window.clipforge.projects.list().then(setProjects).catch(() => undefined);
        } else if (evt.kind === 'clips') {
          void window.clipforge.clips.list().then(setClips).catch(() => undefined);
        } else if (evt.kind === 'stats') {
          void window.clipforge.app.stats().then(setStats).catch(() => undefined);
        } else if (evt.kind === 'passages') {
          setPassagesVersion((n) => n + 1);
        } else if (evt.kind === 'social') {
          void window.clipforge.social.overview().then(setSocial).catch(() => undefined);
        }
      }),
    );
    unsubs.push(
      api.on('install:done', () => {
        void window.clipforge.deps.snapshot().then(setDeps).catch(() => undefined);
        void window.clipforge.services.getState().then(setServices).catch(() => undefined);
      }),
    );
    unsubs.push(
      api.on('toast', (toast) => pushToast(toast.kind, toast.title, toast.message)),
    );
    unsubs.push(
      api.on('navigate', (nav) => {
        const valid: Page[] = ['home', 'new', 'projects', 'project', 'clips', 'subtitles', 'social', 'settings'];
        if (valid.includes(nav.page as Page)) {
          setPage(nav.page as Page);
          if (nav.projectId) setProjectId(nav.projectId);
        }
      }),
    );
    return () => {
      for (const u of unsubs) u();
    };
  }, [pushToast]);

  useEffect(() => {
    return () => {
      for (const timer of toastTimers.current.values()) window.clearTimeout(timer);
      toastTimers.current.clear();
    };
  }, []);

  const navigate = useCallback((next: Page, id?: string) => {
    setPage(next);
    if (next === 'project' && id) setProjectId(id);
    if (next !== 'project') {
      // keep projectId for back navigation convenience except when leaving project detail
      if (next !== 'projects') setProjectId(null);
    }
  }, []);

  const openProject = useCallback((id: string) => {
    setProjectId(id);
    setPage('project');
  }, []);

  const openClip = useCallback((clipId: string, tab: 'details' | 'subtitles' | 'studio' = 'details') => {
    setClipModal((prev) => ({ clipId, tab, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  const closeClip = useCallback(() => setClipModal(null), []);

  const setSetupOpen = useCallback((open: boolean) => {
    autoOpenedSetup.current = true;
    setSetupOpenState(open);
  }, []);

  const saveSettings = useCallback(
    async (patch: Partial<Settings>, options?: { silent?: boolean; toastTitle?: string; toastMessage?: string }) => {
      try {
        const next = await window.clipforge.settings.update(patch);
        setSettings(next);
        if (patch.clipsDir !== undefined) void window.clipforge.app.stats().then(setStats).catch(() => undefined);
        if (!options?.silent) {
          pushToast('success', options?.toastTitle ?? t('toast.settingsSaved'), options?.toastMessage);
        }
        return next;
      } catch (err) {
        pushToast('error', t('common.error'), errorTextFromUnknown(err));
        return null;
      }
    },
    [pushToast, t],
  );

  const startServices = useCallback(async () => {
    try {
      const state = await window.clipforge.services.start();
      setServices(state);
      if (state.status === 'error') {
        pushToast('error', t('toast.servicesError'), state.message ?? undefined);
      }
    } catch (err) {
      pushToast('error', t('toast.servicesError'), errorTextFromUnknown(err));
    }
  }, [pushToast, t]);

  const stopServices = useCallback(async () => {
    try {
      const state = await window.clipforge.services.stop();
      setServices(state);
    } catch (err) {
      pushToast('warning', t('toast.servicesError'), errorTextFromUnknown(err));
    }
  }, [pushToast, t]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      settings,
      services,
      deps,
      queue,
      projects,
      clips,
      social,
      fonts,
      stats,
      info,
      t,
      page,
      projectId,
      toasts,
      setupOpen,
      clipModal,
      passagesVersion,
      navigate,
      openProject,
      openClip,
      closeClip,
      setSetupOpen,
      pushToast,
      dismissToast,
      refreshSettings,
      refreshServices,
      refreshDeps,
      refreshQueue,
      refreshProjects,
      refreshClips,
      refreshSocial,
      refreshFonts,
      refreshStats,
      saveSettings,
      startServices,
      stopServices,
      bumpGlobal,
    }),
    [
      ready,
      settings,
      services,
      deps,
      queue,
      projects,
      clips,
      social,
      fonts,
      stats,
      info,
      t,
      page,
      projectId,
      toasts,
      setupOpen,
      clipModal,
      passagesVersion,
      navigate,
      openProject,
      openClip,
      closeClip,
      setSetupOpen,
      pushToast,
      dismissToast,
      refreshSettings,
      refreshServices,
      refreshDeps,
      refreshQueue,
      refreshProjects,
      refreshClips,
      refreshSocial,
      refreshFonts,
      refreshStats,
      saveSettings,
      startServices,
      stopServices,
      bumpGlobal,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

function errorTextFromUnknown(err: unknown): string {
  let message = err instanceof Error ? err.message : String(err ?? '');
  message = message.replace(/^Error invoking remote method '[^']+':\s*/i, '').replace(/^Error:\s*/i, '');
  return message || 'Erreur inconnue';
}
