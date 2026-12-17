import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { ClipForgeApi } from '../shared/api';
import { EVENT_CHANNELS } from '../shared/api';
import type { AppEventMap } from '../shared/types';

const invoke = (channel: string, ...args: unknown[]): Promise<unknown> => ipcRenderer.invoke(channel, ...args);

const api: ClipForgeApi = {
  account: {
    state: () => invoke('account:state') as Promise<any>,
    signIn: (email, password) => invoke('account:sign-in', email, password) as Promise<any>,
    signUp: (email, password) => invoke('account:sign-up', email, password) as Promise<any>,
    signOut: () => invoke('account:sign-out') as Promise<void>,
    startBrowserSignIn: () => invoke('account:browser-sign-in') as Promise<any>,
    cancelBrowserSignIn: () => invoke('account:browser-cancel') as Promise<void>,
    syncExtension: () => invoke('account:sync-extension') as Promise<any>,
    openSite: (target) => invoke('account:open-site', target) as Promise<void>,
  },
  app: {
    info: () => invoke('app:info') as Promise<any>,
    stats: () => invoke('app:stats') as Promise<any>,
    openPath: (target) => invoke('app:open-path', target) as Promise<void>,
    openExternal: (url) => invoke('app:open-external', url) as Promise<void>,
    showItemInFolder: (filePath) => invoke('app:show-item', filePath) as Promise<void>,
    quit: () => invoke('app:quit') as Promise<void>,
  },
  settings: {
    get: () => invoke('settings:get') as Promise<any>,
    update: (patch) => invoke('settings:update', patch) as Promise<any>,
    pickClipsDir: () => invoke('settings:pick-clips-dir') as Promise<any>,
    resetSubtitleStyle: () => invoke('settings:reset-subtitle-style') as Promise<any>,
    setLanguage: (language) => invoke('settings:set-language', language) as Promise<any>,
  },
  services: {
    getState: () => invoke('services:get') as Promise<any>,
    start: () => invoke('services:start') as Promise<any>,
    stop: () => invoke('services:stop') as Promise<any>,
    refresh: () => invoke('services:refresh') as Promise<any>,
    detectHw: () => invoke('services:detect-hw') as Promise<any>,
  },
  deps: {
    snapshot: () => invoke('deps:snapshot') as Promise<any>,
    refresh: () => invoke('deps:refresh') as Promise<any>,
    install: (keys) => invoke('deps:install', keys) as Promise<void>,
    cancel: () => invoke('deps:cancel') as Promise<void>,
    openModel: (kind, id) => invoke('deps:open-model', kind, id) as Promise<void>,
    removeModel: (key) => invoke('deps:remove-model', key) as Promise<any>,
  },
  source: {
    validateYoutube: (url) => invoke('source:validate-youtube', url) as Promise<any>,
    pickVideoFile: () => invoke('source:pick-video') as Promise<any>,
    inspectFilePath: (filePath) => invoke('source:inspect-file', filePath) as Promise<any>,
  },
  projects: {
    create: (input) => invoke('projects:create', input) as Promise<any>,
    list: () => invoke('projects:list') as Promise<any>,
    get: (id) => invoke('projects:get', id) as Promise<any>,
    delete: (id) => invoke('projects:delete', id) as Promise<void>,
    updatePassage: (passageId, patch) => invoke('projects:update-passage', passageId, patch) as Promise<any>,
    updateSubtitleStyle: (projectId, style) => invoke('projects:update-subtitle-style', projectId, style) as Promise<any>,
    updateMeta: (projectId, patch) => invoke('projects:update-meta', projectId, patch) as Promise<any>,
    preview: (payload) => invoke('projects:preview', payload) as Promise<any>,
    startRender: (projectId, options) => invoke('projects:start-render', projectId, options) as Promise<any>,
  },
  clips: {
    list: () => invoke('clips:list') as Promise<any>,
    get: (id) => invoke('clips:get', id) as Promise<any>,
    update: (id, patch) => invoke('clips:update', id, patch) as Promise<any>,
    delete: (id) => invoke('clips:delete', id) as Promise<void>,
    regenerate: (id) => invoke('clips:regenerate', id) as Promise<any>,
    updateSubtitles: (id, style) => invoke('clips:update-subtitles', id, style) as Promise<any>,
    updateCaptions: (id, captions, studio) =>
      invoke('clips:update-captions', id, captions, studio) as Promise<any>,
    applyStudio: (id, studio) => invoke('clips:apply-studio', id, studio) as Promise<any>,
    resetStudio: (id) => invoke('clips:reset-studio', id) as Promise<any>,
    pickStudioAudio: (id) => invoke('clips:pick-audio', id) as Promise<{ path: string; name: string } | null>,
    export: (id) => invoke('clips:export', id) as Promise<any>,
    openFolder: (id) => invoke('clips:open-folder', id) as Promise<void>,
    playExternal: (id) => invoke('clips:play-external', id) as Promise<void>,
  },
  subtitles: {
    generateStyle: (input) => invoke('subtitles:generate-style', input) as Promise<any>,
  },
  fonts: {
    snapshot: () => invoke('fonts:snapshot') as Promise<any>,
    install: (selection) => invoke('fonts:install', selection) as Promise<void>,
    installClipboard: () => invoke('fonts:install-clipboard') as Promise<void>,
    cancel: () => invoke('fonts:cancel') as Promise<void>,
    remove: (id) => invoke('fonts:remove', id) as Promise<any>,
    openFolder: () => invoke('fonts:open-folder') as Promise<void>,
  },
  queue: {
    list: () => invoke('queue:list') as Promise<any>,
    pause: (id) => invoke('queue:pause', id) as Promise<void>,
    resume: (id) => invoke('queue:resume', id) as Promise<void>,
    retry: (id) => invoke('queue:retry', id) as Promise<void>,
    cancel: (id) => invoke('queue:cancel', id) as Promise<void>,
    remove: (id) => invoke('queue:remove', id) as Promise<void>,
    resumeInterrupted: () => invoke('queue:resume-interrupted') as Promise<number>,
  },
  social: {
    overview: () => invoke('social:overview') as Promise<any>,
    saveAccount: (input) => invoke('social:save-account', input) as Promise<any>,
    setAccountEnabled: (id, enabled) => invoke('social:set-account-enabled', id, enabled) as Promise<void>,
    deleteAccount: (id) => invoke('social:delete-account', id) as Promise<void>,
    testAccount: (id) => invoke('social:test-account', id) as Promise<any>,
    saveFolder: (input) => invoke('social:save-folder', input) as Promise<any>,
    deleteFolder: (id) => invoke('social:delete-folder', id) as Promise<void>,
    updateProjectFolder: (projectId, folderId) => invoke('social:update-project-folder', projectId, folderId) as Promise<void>,
    publishClip: (request) => invoke('social:publish-clip', request) as Promise<number>,
    retryJob: (id) => invoke('social:retry-job', id) as Promise<void>,
    cancelJob: (id) => invoke('social:cancel-job', id) as Promise<void>,
  },
  system: {
    cleanup: () => invoke('system:cleanup') as Promise<any>,
    checkUpdates: () => invoke('system:check-updates') as Promise<any>,
  },
  on: <K extends keyof AppEventMap>(channel: K, callback: (payload: AppEventMap[K]) => void): (() => void) => {
    if (!(EVENT_CHANNELS as readonly string[]).includes(channel)) {
      return () => undefined;
    }
    const listener = (_event: IpcRendererEvent, payload: AppEventMap[K]): void => callback(payload);
    ipcRenderer.on(channel, listener as (...args: unknown[]) => void);
    return () => {
      ipcRenderer.removeListener(channel, listener as (...args: unknown[]) => void);
    };
  },
};

contextBridge.exposeInMainWorld('clipforge', api);
