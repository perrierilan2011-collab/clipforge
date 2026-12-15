import type {
  AppEventMap,
  AppInfo,
  Clip,
  ClipDetail,
  ClipUpdatePatch,
  DepsSnapshot,
  Locale,
  NewProjectInput,
  Passage,
  PreviewPayload,
  PreviewResult,
  Project,
  ProjectDetail,
  QueueTask,
  ServicesState,
  Settings,
  SourceValidation,
  Stats,
  SubtitleStyle,
  UpdateResult,
} from './types';

export interface ClipForgeApi {
  app: {
    info(): Promise<AppInfo>;
    stats(): Promise<Stats>;
    openPath(target: 'userData' | 'clips' | 'logs'): Promise<void>;
    openExternal(url: string): Promise<void>;
    showItemInFolder(filePath: string): Promise<void>;
    quit(): Promise<void>;
  };
  settings: {
    get(): Promise<Settings>;
    update(patch: Partial<Settings>): Promise<Settings>;
    pickClipsDir(): Promise<string | null>;
    resetSubtitleStyle(): Promise<Settings>;
    setLanguage(language: Locale): Promise<Settings>;
  };
  services: {
    getState(): Promise<ServicesState>;
    start(): Promise<ServicesState>;
    stop(): Promise<ServicesState>;
    refresh(): Promise<ServicesState>;
    detectHw(): Promise<string>;
  };
  deps: {
    snapshot(): Promise<DepsSnapshot>;
    refresh(): Promise<DepsSnapshot>;
    install(keys: string[]): Promise<void>;
    cancel(): Promise<void>;
  };
  source: {
    validateYoutube(url: string): Promise<SourceValidation>;
    pickVideoFile(): Promise<SourceValidation | null>;
    inspectFilePath(filePath: string): Promise<SourceValidation>;
  };
  projects: {
    create(input: NewProjectInput): Promise<Project>;
    list(): Promise<Project[]>;
    get(id: string): Promise<ProjectDetail | null>;
    delete(id: string): Promise<void>;
    updatePassage(
      passageId: string,
      patch: Partial<Pick<Passage, 'start' | 'end' | 'title' | 'hook' | 'description' | 'hashtags' | 'selected' | 'edit'>>,
    ): Promise<Passage>;
    preview(payload: PreviewPayload): Promise<PreviewResult>;
    startRender(projectId: string, options?: { forceRender?: boolean; forcePassages?: string[] }): Promise<QueueTask | null>;
  };
  clips: {
    list(): Promise<Clip[]>;
    get(id: string): Promise<ClipDetail | null>;
    update(id: string, patch: ClipUpdatePatch): Promise<ClipDetail>;
    delete(id: string): Promise<void>;
    regenerate(id: string): Promise<ClipDetail>;
    updateSubtitles(id: string, style: SubtitleStyle): Promise<ClipDetail>;
    export(id: string): Promise<string | null>;
    openFolder(id: string): Promise<void>;
    playExternal(id: string): Promise<void>;
  };
  queue: {
    list(): Promise<QueueTask[]>;
    pause(id: string): Promise<void>;
    resume(id: string): Promise<void>;
    retry(id: string): Promise<void>;
    cancel(id: string): Promise<void>;
    remove(id: string): Promise<void>;
    resumeInterrupted(): Promise<number>;
  };
  system: {
    cleanup(): Promise<{ freed: number }>;
    checkUpdates(): Promise<UpdateResult>;
  };
  on<K extends keyof AppEventMap>(channel: K, callback: (payload: AppEventMap[K]) => void): () => void;
}

export const EVENT_CHANNELS = [
  'deps:update',
  'services:update',
  'queue:update',
  'data:changed',
  'install:done',
  'toast',
  'navigate',
  'notification',
] as const;

export type EventChannel = (typeof EVENT_CHANNELS)[number];
