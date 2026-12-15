import fs from 'node:fs';
import { app, dialog, ipcMain, shell } from 'electron';
import { translate, type TranslationKey } from '../shared/i18n';
import type {
  ClipUpdatePatch,
  NewProjectInput,
  PreviewPayload,
  Settings,
  SubtitleStyle,
} from '../shared/types';
import { DEFAULT_SUBTITLE_STYLE, WHISPER_MODELS } from '../shared/catalog';
import { getPaths, ensureDir } from './paths';
import { getSettings, updateSettings, normalizeSubtitleStyle } from './settings';
import { deps } from './deps';
import { services } from './services';
import { queue } from './queue';
import { broadcast, appToast } from './events';
import { inspectLocalFile } from './source';
import { createProject, deleteProject, getProjectDetail, previewPassage, updatePassageDetails } from './project-service';
import {
  deleteClip,
  exportClip,
  getClipDetail,
  getClips,
  openClipFolder,
  playClipExternal,
  rerenderClip,
  updateClipMetadata,
} from './clip-service';
import { cleanupTemporaryFiles, getAppInfo, getStats, openLogsFolder } from './system';
import { checkForUpdates } from './updater';
import { listProjects } from './db';
import { requestQuit } from './window';

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(getSettings().language, key, vars);
}

function handle(channel: string, fn: (...args: any[]) => Promise<unknown> | unknown): void {
  ipcMain.handle(channel, async (_event, ...args) => fn(...args));
}

const VIDEO_FILTERS = [
  { name: 'Vidéos', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'mts', 'm2ts', 'wmv', 'flv', 'mpg', 'mpeg'] },
  { name: 'Tous les fichiers', extensions: ['*'] },
];

export function registerIpcHandlers(): void {
  /* ------------------------------- App ------------------------------- */
  handle('app:info', () => getAppInfo());
  handle('app:stats', () => getStats());
  handle('app:open-path', async (target: string) => {
    const p = getPaths();
    let dir = p.userData;
    if (target === 'clips') dir = getSettings().clipsDir;
    else if (target === 'logs') dir = p.logs;
    ensureDir(dir);
    await shell.openPath(dir);
  });
  handle('app:open-external', async (url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });
  handle('app:show-item', async (filePath: string) => {
    if (typeof filePath === 'string' && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });
  handle('app:quit', async () => {
    await requestQuit();
  });
  handle('app:open-logs', () => openLogsFolder());

  /* ----------------------------- Settings ---------------------------- */
  handle('settings:get', () => getSettings());
  handle('settings:update', (patch: Partial<Settings>) => {
    const next = updateSettings(patch ?? {});
    broadcast('data:changed', { kind: 'stats' });
    if (patch?.language) broadcast('services:update', services.getState());
    return next;
  });
  handle('settings:set-language', (language: 'fr' | 'en') => updateSettings({ language }));
  handle('settings:pick-clips-dir', async () => {
    const result = await dialog.showOpenDialog({
      title: tr('settings.clipsDir'),
      defaultPath: getSettings().clipsDir,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return result.filePaths[0];
  });
  handle('settings:reset-subtitle-style', () => updateSettings({ subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE } }));

  /* ----------------------------- Services ---------------------------- */
  handle('services:get', () => services.getState());
  handle('services:start', async () => {
    const state = await services.startAll();
    if (state.status === 'running') {
      appToast('success', tr('toast.servicesStarted'), tr('toast.servicesStartedBody'));
      deps.refresh().catch(() => undefined);
    }
    return state;
  });
  handle('services:stop', () => {
    if (queue.hasRunning()) throw new Error(tr('services.stopBlocked'));
    return services.stopAll();
  });
  handle('services:refresh', async () => {
    const state = await services.refresh();
    void deps.refresh();
    return state;
  });
  handle('services:detect-hw', () => services.detectHw(true));

  /* ------------------------------- Deps ------------------------------ */
  handle('deps:snapshot', async () => {
    await deps.refresh();
    return deps.snapshot();
  });
  handle('deps:refresh', async () => {
    await deps.refresh(true);
    return deps.snapshot();
  });
  handle('deps:install', async (keys: string[]) => {
    if (!Array.isArray(keys)) return;
    await deps.install(keys);
  });
  handle('deps:cancel', () => {
    deps.cancel();
  });

  /* ------------------------------ Source ----------------------------- */
  handle('source:validate-youtube', async (url: string) => {
    const { validateYoutubeUrl } = await import('./source');
    return validateYoutubeUrl(String(url ?? ''));
  });
  handle('source:pick-video', async () => {
    const result = await dialog.showOpenDialog({
      title: tr('new.chooseFile'),
      properties: ['openFile'],
      filters: VIDEO_FILTERS,
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const validation = await inspectLocalFile(result.filePaths[0]);
    return validation;
  });
  handle('source:inspect-file', async (filePath: string) => {
    return inspectLocalFile(String(filePath ?? ''));
  });

  /* ----------------------------- Projects ---------------------------- */
  handle('projects:list', () => listProjects());
  handle('projects:get', (id: string) => getProjectDetail(String(id)));
  handle('projects:create', async (input: NewProjectInput) => {
    const project = await createProject(input);
    return project;
  });
  handle('projects:delete', async (id: string) => {
    await deleteProject(String(id));
  });
  handle('projects:update-passage', (passageId: string, patch: any) => {
    return updatePassageDetails(String(passageId), patch ?? {});
  });
  handle('projects:preview', (payload: PreviewPayload) => previewPassage(payload));
  handle('projects:start-render', (projectId: string, options?: { forceRender?: boolean; forcePassages?: string[] }) => {
    const task = queue.startRender(String(projectId), options ?? {});
    broadcast('data:changed', { kind: 'projects', projectId: String(projectId) });
    return task;
  });

  /* ------------------------------- Clips ----------------------------- */
  handle('clips:list', () => getClips());
  handle('clips:get', (id: string) => getClipDetail(String(id)));
  handle('clips:update', (id: string, patch: ClipUpdatePatch) => updateClipMetadata(String(id), patch ?? {}));
  handle('clips:delete', async (id: string) => {
    await deleteClip(String(id));
  });
  handle('clips:regenerate', (id: string) =>
    rerenderClip(String(id), { reason: 'regenerate' }));
  handle('clips:update-subtitles', (id: string, style: SubtitleStyle) =>
    rerenderClip(String(id), { reason: 'subtitles', subtitleStyle: normalizeSubtitleStyle(style, getSettings().subtitleStyle) }));
  handle('clips:export', (id: string) => exportClip(String(id)));
  handle('clips:open-folder', (id: string) => openClipFolder(String(id)));
  handle('clips:play-external', (id: string) => playClipExternal(String(id)));

  /* ------------------------------- Queue ----------------------------- */
  handle('queue:list', () => queue.list());
  handle('queue:pause', (id: string) => {
    queue.pause(String(id));
  });
  handle('queue:resume', (id: string) => {
    queue.resume(String(id));
  });
  handle('queue:retry', (id: string) => {
    queue.retry(String(id));
  });
  handle('queue:cancel', (id: string) => {
    queue.cancel(String(id));
  });
  handle('queue:remove', (id: string) => {
    queue.remove(String(id));
  });
  handle('queue:resume-interrupted', () => queue.resumeInterrupted());

  /* ------------------------------ System ----------------------------- */
  handle('system:cleanup', () => cleanupTemporaryFiles());
  handle('system:check-updates', () => checkForUpdates());

  // Extra utility channels used by settings UI.
  handle('app:whisper-models', () => WHISPER_MODELS);
}
