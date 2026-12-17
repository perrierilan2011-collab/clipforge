import type {
  AccountActionResult,
  AccountState,
  AccountSyncResult,
  AppEventMap,
  AppInfo,
  Clip,
  ClipDetail,
  ClipStudio,
  ClipUpdatePatch,
  DepsSnapshot,
  FontInstallSelection,
  FontLibrarySnapshot,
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
  SocialAccount,
  SocialAccountInput,
  SocialFolder,
  SocialFolderInput,
  SocialOverview,
  SocialPlatformId,
  SocialPublishRequest,
  SourceValidation,
  Stats,
  SubtitleStyle,
  SubtitleStyleGenerationInput,
  SubtitleStyleGenerationResult,
  UpdateResult,
  WordTiming,
} from './types';

export interface ClipForgeApi {
  account: {
    state(): Promise<AccountState>;
    signIn(email: string, password: string): Promise<AccountActionResult>;
    signUp(email: string, password: string): Promise<AccountActionResult>;
    signOut(): Promise<void>;
    startBrowserSignIn(): Promise<AccountActionResult>;
    cancelBrowserSignIn(): Promise<void>;
    syncExtension(): Promise<AccountSyncResult>;
    openSite(target: 'account' | 'extension'): Promise<void>;
  };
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
    openModel(kind: 'whisper' | 'ollama', id: string): Promise<void>;
    removeModel(key: string): Promise<DepsSnapshot>;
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
      patch: Partial<Pick<Passage, 'start' | 'end' | 'title' | 'hook' | 'description' | 'hashtags' | 'selected' | 'edit' | 'montage'>>,
    ): Promise<Passage>;
    updateSubtitleStyle(projectId: string, style: SubtitleStyle | null): Promise<Project>;
    updateMeta(projectId: string, patch: { title?: string; folderId?: string | null }): Promise<Project>;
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
    updateCaptions(id: string, captions: WordTiming[], studio?: ClipStudio | null): Promise<ClipDetail>;
    applyStudio(id: string, studio: ClipStudio): Promise<ClipDetail>;
    resetStudio(id: string): Promise<ClipDetail>;
    pickStudioAudio(id: string): Promise<{ path: string; name: string } | null>;
    export(id: string): Promise<string | null>;
    openFolder(id: string): Promise<void>;
    playExternal(id: string): Promise<void>;
  };
  subtitles: {
    generateStyle(input: SubtitleStyleGenerationInput): Promise<SubtitleStyleGenerationResult>;
  };
  fonts: {
    snapshot(): Promise<FontLibrarySnapshot>;
    install(selection: FontInstallSelection): Promise<void>;
    installClipboard(): Promise<void>;
    cancel(): Promise<void>;
    remove(id: string): Promise<FontLibrarySnapshot>;
    openFolder(): Promise<void>;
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
  social: {
    overview(): Promise<SocialOverview>;
    saveAccount(input: SocialAccountInput): Promise<SocialAccount>;
    setAccountEnabled(id: string, enabled: boolean): Promise<void>;
    deleteAccount(id: string): Promise<void>;
    testAccount(id: string): Promise<{ ok: boolean; message: string }>;
    saveFolder(input: SocialFolderInput): Promise<SocialFolder>;
    deleteFolder(id: string): Promise<void>;
    updateProjectFolder(projectId: string, folderId: string | null): Promise<void>;
    publishClip(request: SocialPublishRequest): Promise<number>;
    retryJob(id: string): Promise<void>;
    cancelJob(id: string): Promise<void>;
  };
  system: {
    cleanup(): Promise<{ freed: number }>;
    checkUpdates(): Promise<UpdateResult>;
  };
  on<K extends keyof AppEventMap>(channel: K, callback: (payload: AppEventMap[K]) => void): () => void;
}

export const EVENT_CHANNELS = [
  'account:update',
  'deps:update',
  'services:update',
  'queue:update',
  'data:changed',
  'social:update',
  'fonts:update',
  'install:done',
  'toast',
  'navigate',
  'notification',
] as const;

export type EventChannel = (typeof EVENT_CHANNELS)[number];
