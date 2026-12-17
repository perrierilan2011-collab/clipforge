import fs from 'node:fs';
import path from 'node:path';
import { app, clipboard, dialog, ipcMain, shell } from 'electron';
import { translate, type TranslationKey } from '../shared/i18n';
import type {
  ClipStudio,
  ClipUpdatePatch,
  FontInstallSelection,
  NewProjectInput,
  PreviewPayload,
  Settings,
  SubtitleStyle,
  SubtitleStyleGenerationInput,
  WordTiming,
} from '../shared/types';
import { parseClipboardSelection } from '../shared/fonts-link';
import { DEFAULT_SUBTITLE_STYLE, WHISPER_MODELS } from '../shared/catalog';
import { getPaths, ensureDir } from './paths';
import { getSettings, updateSettings, normalizeSubtitleStyle } from './settings';
import { deps } from './deps';
import { services } from './services';
import { queue } from './queue';
import { broadcast, appToast } from './events';
import { inspectLocalFile } from './source';
import {
  createProject,
  deleteProject,
  getProjectDetail,
  previewPassage,
  updatePassageDetails,
  updateProjectMeta,
  updateProjectSubtitleStyle,
} from './project-service';
import {
  applyStudio,
  deleteClip,
  exportClip,
  getClipDetail,
  getClips,
  openClipFolder,
  pickStudioAudio,
  playClipExternal,
  rerenderClip,
  resetStudio,
  updateClipMetadata,
} from './clip-service';
import { fontLibrary } from './fonts';
import { cleanupTemporaryFiles, getAppInfo, getStats, openLogsFolder } from './system';
import { checkForUpdates } from './updater';
import { listProjects } from './db';
import { account } from './account';
import { publishing } from './social/publishing';
import { requestQuit } from './window';
import { ollamaManifestPath } from './ollama-runtime';
import { generateSubtitleStyle } from './pipeline/subtitle-style-ai';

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
  handle('deps:open-model', async (kind: 'whisper' | 'ollama', id: string) => {
    const p = getPaths();
    if (kind === 'whisper') {
      if (!WHISPER_MODELS.some((model) => model.id === id)) throw new Error('Unknown Whisper model');
      const dir = path.join(p.whisperModels, id);
      if (fs.existsSync(dir)) await shell.openPath(dir);
      else await shell.openPath(p.whisperModels);
      return;
    }
    const manifest = ollamaManifestPath(p.ollamaModels, String(id ?? ''));
    if (fs.existsSync(manifest)) {
      shell.showItemInFolder(manifest);
      return;
    }
    ensureDir(p.ollamaModels);
    await shell.openPath(p.ollamaModels);
  });
  handle('deps:remove-model', (key: string) => {
    const snapshot = deps.removeModel(String(key ?? ''));
    broadcast('deps:update', snapshot);
    broadcast('data:changed', { kind: 'stats' });
    return snapshot;
  });

  /* ------------------------------- Fonts ----------------------------- */
  handle('fonts:snapshot', () => {
    fontLibrary.init();
    return fontLibrary.snapshot();
  });
  handle('fonts:install', (selection: FontInstallSelection) => {
    fontLibrary.init();
    fontLibrary.installSelection(selection ?? {});
  });
  handle('fonts:install-clipboard', async () => {
    fontLibrary.init();
    const selection = parseClipboardSelection(await clipboard.readText());
    if (!selection) throw new Error(tr('fonts.clipboardEmpty'));
    fontLibrary.installSelection(selection);
  });
  handle('fonts:cancel', () => {
    fontLibrary.cancel();
  });
  handle('fonts:remove', (id: string) => {
    fontLibrary.init();
    return fontLibrary.removeFont(String(id ?? ''));
  });
  handle('fonts:open-folder', async () => {
    const dir = ensureDir(getPaths().fonts);
    await shell.openPath(dir);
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
  handle('projects:update-subtitle-style', (projectId: string, style: SubtitleStyle | null) => {
    return updateProjectSubtitleStyle(String(projectId), style ?? null);
  });
  handle('projects:update-meta', (projectId: string, patch: { title?: string; folderId?: string | null }) => {
    return updateProjectMeta(String(projectId), patch ?? {});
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
  handle(
    'clips:update-captions',
    (id: string, captions: WordTiming[], studio?: ClipStudio | null) =>
      rerenderClip(String(id), {
        reason: 'subtitles',
        captions: Array.isArray(captions) ? captions : [],
        studio: studio === undefined ? undefined : studio,
      }),
  );
  handle('subtitles:generate-style', (input: SubtitleStyleGenerationInput) => {
    const settings = getSettings();
    return generateSubtitleStyle({
      ...(input ?? {}),
      locale: input?.locale ?? settings.language,
    });
  });
  handle('clips:apply-studio', (id: string, studio: ClipStudio) => applyStudio(String(id), studio));
  handle('clips:reset-studio', (id: string) => resetStudio(String(id)));
  handle('clips:pick-audio', (id: string) => pickStudioAudio(String(id)));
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

  /* ------------------------------ Social ----------------------------- */
  /* ----------------------------- Account ----------------------------- */
  handle('account:state', () => account.state());
  handle('account:sign-in', (email: string, password: string) => account.signIn(email, password));
  handle('account:sign-up', (email: string, password: string) => account.signUp(email, password));
  handle('account:sign-out', () => account.signOut());
  handle('account:browser-sign-in', () => account.startBrowserSignIn());
  handle('account:browser-cancel', () => account.cancelBrowserSignIn());
  handle('account:sync-extension', () => account.syncExtension());
  handle('account:open-site', (target: string) => account.openSite(String(target)));

  handle('social:overview', () => publishing.overview());
  handle('social:save-account', (input: any) => publishing.saveAccount(input));
  handle('social:set-account-enabled', (id: string, enabled: boolean) => {
    publishing.setAccountEnabled(String(id), !!enabled);
  });
  handle('social:delete-account', (id: string) => {
    publishing.deleteAccount(String(id));
  });
  handle('social:test-account', (id: string) => publishing.testAccount(String(id)));
  handle('social:save-folder', (input: any) => publishing.saveFolder(input));
  handle('social:delete-folder', (id: string) => {
    publishing.deleteFolder(String(id));
  });
  handle('social:update-project-folder', (projectId: string, folderId: string | null) => {
    publishing.updateProjectFolder(String(projectId), folderId ? String(folderId) : null);
  });
  handle('social:publish-clip', (request: any) => {
    const clipId = String(request?.clipId ?? '');
    if (!clipId) throw new Error('Clip introuvable.');
    return publishing.publishNow({
      clipId,
      accountIds: Array.isArray(request?.accountIds) ? request.accountIds.map(String) : undefined,
      immediate: request?.immediate !== false,
    });
  });
  handle('social:retry-job', (id: string) => publishing.retryJob(String(id)));
  handle('social:cancel-job', (id: string) => publishing.cancelJob(String(id)));

  /* ------------------------------ System ----------------------------- */
  handle('system:cleanup', () => cleanupTemporaryFiles());
  handle('system:check-updates', () => checkForUpdates());

  // Extra utility channels used by settings UI.
  handle('app:whisper-models', () => WHISPER_MODELS);
}
