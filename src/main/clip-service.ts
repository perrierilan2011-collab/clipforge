import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { shell, dialog } from 'electron';
import { sanitizeFileName } from '../shared/catalog';
import { translate, type TranslationKey } from '../shared/i18n';
import type {
  Clip,
  ClipDetail,
  ClipStudio,
  ClipUpdatePatch,
  Project,
  RenderParams,
  SubtitleStyle,
  Transcript,
  WordTiming,
} from '../shared/types';
import { normalizeStudio } from '../shared/studio';
import {
  deleteClipRow,
  getClipRow,
  getPassage,
  getProject,
  listClips,
  listClipsByProject,
  updateClip,
  updateProject,
  addHistory,
} from './db';
import { getSettings, normalizeSubtitleStyle, resolveSubtitleStyle } from './settings';
import { ensureDir, getPaths } from './paths';
import { log } from './logger';
import { broadcast } from './events';
import { services } from './services';
import { renderClip } from './pipeline/render';
import { renderStudio } from './pipeline/studio';
import { extractThumbnail, probeMedia } from './media-tools';
import { resolveSubtitleStyle as resolveStyle } from './settings';

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(getSettings().language, key, vars);
}

function loadTranscript(project: Project): Transcript | null {
  const file = project.transcriptPath ?? path.join(project.workspaceDir, 'transcript.json');
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Transcript;
  } catch {
    return null;
  }
}

function wordsForRange(transcript: Transcript, start: number, end: number): WordTiming[] {
  const fromWords = (transcript.words ?? []).filter((w) => w.end > start && w.start < end);
  if (fromWords.length) return fromWords;
  const segs = (transcript.segments ?? []).filter((s) => s.end > start && s.start < end);
  return segs.flatMap((s) => s.words ?? []);
}

export function studioBaseFile(project: Pick<Project, 'workspaceDir'>, clipId: string): string {
  return path.join(project.workspaceDir, 'studio', clipId, 'base.mp4');
}

export function getClipDetail(id: string): ClipDetail | null {
  const row = getClipRow(id);
  if (!row) return null;
  const project = getProject(row.projectId);
  const passage = row.passageId ? getPassage(row.passageId) : null;
  const start = passage?.start ?? row.renderParams?.start ?? 0;
  const end = passage?.end ?? row.renderParams?.end ?? start + row.duration;
  const baseFile = project ? studioBaseFile(project, row.id) : null;
  return {
    ...row,
    passageStart: start,
    passageEnd: end,
    projectTitle: project?.title ?? 'ClipForge',
    captions: Array.isArray(row.captions) ? row.captions : [],
    renderParams: row.renderParams ?? null,
    studio: row.renderParams?.studio ?? null,
    studioBasePath: baseFile && fs.existsSync(baseFile) ? baseFile : null,
  };
}

export function getClips(): Clip[] {
  return listClips();
}

function uniqueClipPath(dir: string, base: string): string {
  let candidate = path.join(dir, `${base}.mp4`);
  let i = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${base}-${i}.mp4`);
    i++;
  }
  return candidate;
}

export function updateClipMetadata(id: string, patch: ClipUpdatePatch): ClipDetail {
  const clip = getClipRow(id);
  if (!clip) throw new Error(tr('err.noClip'));
  const next: Parameters<typeof updateClip>[1] = {
    title: patch.title !== undefined ? String(patch.title).slice(0, 240) : clip.title,
    hook: patch.hook !== undefined ? String(patch.hook).slice(0, 280) : clip.hook,
    description: patch.description !== undefined ? String(patch.description).slice(0, 1200) : clip.description,
    hashtags: patch.hashtags !== undefined ? patch.hashtags.map((t) => t.trim()).filter(Boolean).slice(0, 15) : clip.hashtags,
  };
  if (patch.name !== undefined) {
    const desired = sanitizeFileName(String(patch.name).replace(/\.mp4$/i, ''));
    if (!desired) throw new Error(tr('clips.nameRequired'));
    const currentDir = path.dirname(clip.filePath);
    const currentBase = path.basename(clip.filePath, path.extname(clip.filePath));
    if (desired !== currentBase) {
      let target = path.join(currentDir, `${desired}.mp4`);
      if (fs.existsSync(target)) {
        const stamped = `${desired}-${crypto.randomUUID().slice(0, 4)}`;
        target = path.join(currentDir, `${stamped}.mp4`);
      }
      try {
        fs.renameSync(clip.filePath, target);
        next.filePath = target;
        next.name = path.basename(target, '.mp4');
      } catch (err) {
        log('warn', 'clips', 'Could not rename clip file', err);
        throw new Error(tr('clips.exportFailed'));
      }
    } else {
      next.name = desired;
    }
  }
  updateClip(id, next);
  broadcast('data:changed', { kind: 'clips', projectId: clip.projectId, clipId: id });
  const detail = getClipDetail(id);
  if (!detail) throw new Error(tr('err.noClip'));
  return detail;
}

export async function deleteClip(id: string): Promise<void> {
  const clip = getClipRow(id);
  if (!clip) return;
  try {
    if (clip.filePath && fs.existsSync(clip.filePath)) await shell.trashItem(clip.filePath);
  } catch (err) {
    log('warn', 'clips', 'Could not move clip to recycle bin', err);
  }
  try {
    if (clip.thumbnailPath && fs.existsSync(clip.thumbnailPath)) await shell.trashItem(clip.thumbnailPath);
  } catch {
    // ignore
  }
  deleteClipRow(id);
  updateProject(clip.projectId, { clipCount: listClipsByProject(clip.projectId).length });
  broadcast('data:changed', { kind: 'clips', projectId: clip.projectId });
  broadcast('data:changed', { kind: 'stats' });
}

export async function exportClip(id: string): Promise<string | null> {
  const clip = getClipRow(id);
  if (!clip) throw new Error(tr('err.noClip'));
  if (!fs.existsSync(clip.filePath)) throw new Error(tr('clips.openError'));
  const result = await dialog.showSaveDialog({
    title: tr('clips.exportTitle'),
    defaultPath: path.join(getSettings().clipsDir, `${clip.name}.mp4`),
    filters: [{ name: 'MP4', extensions: ['mp4'] }],
  });
  if (result.canceled || !result.filePath) return null;
  const target = result.filePath.toLowerCase().endsWith('.mp4') ? result.filePath : `${result.filePath}.mp4`;
  if (path.resolve(target) !== path.resolve(clip.filePath)) {
    fs.copyFileSync(clip.filePath, target);
  }
  return target;
}

export async function openClipFolder(id: string): Promise<void> {
  const clip = getClipRow(id);
  if (!clip) throw new Error(tr('err.noClip'));
  if (fs.existsSync(clip.filePath)) shell.showItemInFolder(clip.filePath);
  else shell.openPath(path.dirname(clip.filePath));
}

export async function playClipExternal(id: string): Promise<void> {
  const clip = getClipRow(id);
  if (!clip) throw new Error(tr('err.noClip'));
  if (!fs.existsSync(clip.filePath)) throw new Error(tr('clips.openError'));
  const error = await shell.openPath(clip.filePath);
  if (error) throw new Error(error);
}

interface RerenderOptions {
  subtitleStyle?: SubtitleStyle;
  keepExistingStyle?: boolean;
  reason: 'regenerate' | 'subtitles';
  /** Edited word captions (relative to the clip) overriding the stored ones. */
  captions?: WordTiming[];
  /** Studio timeline to apply on top of the fresh render instead of the saved one. */
  studio?: ClipStudio | null;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

function sanitizeCaptions(input: unknown, duration: number): WordTiming[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const out: WordTiming[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<WordTiming>;
    const word = typeof item.word === 'string' ? item.word.replace(/\s+/g, ' ').trim() : '';
    const start = Number(item.start);
    const end = Number(item.end);
    if (!word || !Number.isFinite(start) || !Number.isFinite(end)) continue;
    const clampedStart = Math.max(0, Math.min(Math.max(0, duration - 0.05), start));
    const clampedEnd = Math.max(clampedStart + 0.05, Math.min(Math.max(0.05, duration), end));
    out.push({ word: word.slice(0, 80), start: clampedStart, end: clampedEnd });
  }
  out.sort((a, b) => a.start - b.start || a.end - b.end);
  return out;
}

export async function rerenderClip(id: string, opts: RerenderOptions): Promise<ClipDetail> {
  const clip = getClipRow(id);
  if (!clip) throw new Error(tr('err.noClip'));
  const project = getProject(clip.projectId);
  if (!project) throw new Error(tr('err.noProject'));
  if (!project.sourcePath || !fs.existsSync(project.sourcePath)) throw new Error(tr('err.sourceMissing', { path: project.sourcePath ?? '' }));
  const settings = getSettings();
  await services.ensureOperational();
  const transcript = loadTranscript(project);
  const passage = clip.passageId ? getPassage(clip.passageId) : null;
  const renderParams = clip.renderParams;
  const start = passage?.start ?? renderParams?.start ?? 0;
  const end = passage?.end ?? renderParams?.end ?? start + Math.max(3, clip.duration);
  let words: WordTiming[];
  if (opts.reason === 'subtitles' && opts.captions !== undefined) {
    // Edited captions from the studio (relative to the clip): shift back to source time.
    const edited = sanitizeCaptions(opts.captions, Math.max(0.1, end - start)) ?? [];
    words = edited.map((c) => ({ word: c.word, start: c.start + start, end: c.end + start }));
  } else if (opts.reason === 'subtitles' && clip.captions?.length) {
    // Re-use the exact caption timings of the existing render (relative to the clip).
    words = clip.captions.map((c) => ({ word: c.word, start: c.start + start, end: c.end + start }));
  } else {
    words = transcript ? wordsForRange(transcript, start, end) : clip.captions.map((c) => ({
      word: c.word,
      start: c.start + start,
      end: c.end + start,
    }));
  }
  const params = { ...project.params };
  if (renderParams) {
    params.aspect = renderParams.aspect;
    params.quality = renderParams.quality;
    params.reframe = renderParams.reframe;
    params.effects = { ...renderParams.effects };
    params.style = renderParams.style;
    params.subtitlesEnabled = renderParams.subtitlesEnabled;
  }
  if (opts.reason === 'subtitles') params.subtitlesEnabled = true;
  const style: SubtitleStyle = opts.subtitleStyle
    ? normalizeSubtitleStyle(opts.subtitleStyle, renderParams?.subtitleStyle ?? resolveStyle(project.params, settings))
    : renderParams?.subtitleStyle
      ? { ...renderParams.subtitleStyle }
      : resolveSubtitleStyle(project.params, settings);
  params.subtitlePreset = style.preset;

  const outputPath = clip.filePath;
  const thumbPath = clip.thumbnailPath || path.join(project.workspaceDir, 'thumbs', `${clip.id}.jpg`);
  ensureDir(path.dirname(outputPath));
  if (fs.existsSync(outputPath)) {
    try {
      fs.copyFileSync(outputPath, `${outputPath}.bak.mp4`);
    } catch {
      // ignore
    }
  }
  try {
    const result = await renderClip({
      project,
      params,
      subtitleStyle: style,
      start,
      end,
      words,
      workspaceDir: project.workspaceDir,
      outputPath,
      thumbnailPath: thumbPath,
      assName: `${project.id.slice(0, 8)}-${clip.id.slice(0, 6)}-re`,
      settings,
      edit: passage?.edit ?? renderParams?.edit ?? null,
      signal: opts.signal,
      onProgress: opts.onProgress,
    });
    const previousStudio =
      opts.studio !== undefined ? opts.studio : (renderParams?.studio ?? null);
    let nextRenderParams = result.renderParams;
    let nextDuration = result.duration;
    let nextSize = result.sizeBytes;
    if (previousStudio) {
      try {
        const basePath = studioBaseFile(project, clip.id);
        ensureDir(path.dirname(basePath));
        fs.copyFileSync(outputPath, basePath);
        const studioRes = await renderStudio({
          basePath,
          outputPath,
          studio: previousStudio,
          width: result.width,
          height: result.height,
          quality: params.quality,
          title: clip.title || clip.name,
          workspaceDir: project.workspaceDir,
          settings,
          onProgress: opts.onProgress,
        });
        nextDuration = studioRes.duration;
        nextSize = studioRes.sizeBytes;
        nextRenderParams = { ...result.renderParams, studio: previousStudio };
      } catch (err) {
        log('warn', 'studio', 'Could not re-apply studio edits after re-render; keeping base render', err);
        nextRenderParams = { ...result.renderParams, studio: null };
        try {
          fs.rmSync(path.dirname(studioBaseFile(project, clip.id)), { recursive: true, force: true });
        } catch {
          // ignore
        }
      }
    } else {
      // No studio edits on this clip: drop any stale base copy so the next
      // studio edit starts from the freshly rendered base.
      try {
        const staleDir = path.dirname(studioBaseFile(project, clip.id));
        if (fs.existsSync(staleDir)) fs.rmSync(staleDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
    updateClip(clip.id, {
      duration: nextDuration,
      width: result.width,
      height: result.height,
      aspect: params.aspect,
      quality: params.quality,
      sizeBytes: nextSize,
      thumbnailPath: result.thumbnailPath,
      captions: result.captions,
      renderParams: nextRenderParams,
      stylePreset: result.subtitleStyle.preset,
      status: 'ready',
      error: null,
    });
    try {
      const backup = `${outputPath}.bak.mp4`;
      if (fs.existsSync(backup)) fs.rmSync(backup, { force: true });
    } catch {
      // ignore
    }
    broadcast('data:changed', { kind: 'clips', projectId: project.id, clipId: clip.id });
    broadcast('data:changed', { kind: 'stats' });
    addHistory(project.id, opts.reason === 'subtitles' ? 'subtitles-updated' : 'clip-regenerated', clip.name);
    const detail = getClipDetail(clip.id);
    if (!detail) throw new Error(tr('err.noClip'));
    return detail;
  } catch (err) {
    // Restore the previous file if the re-render failed.
    const backup = `${outputPath}.bak.mp4`;
    try {
      if (fs.existsSync(backup)) {
        fs.copyFileSync(backup, outputPath);
        fs.rmSync(backup, { force: true });
      }
    } catch {
      // ignore
    }
    throw err;
  }
}

export async function applyStudio(
  id: string,
  input: ClipStudio,
  onProgress?: (percent: number) => void,
): Promise<ClipDetail> {
  const clip = getClipRow(id);
  if (!clip) throw new Error(tr('err.noClip'));
  const project = getProject(clip.projectId);
  if (!project) throw new Error(tr('err.noProject'));
  if (!clip.filePath || !fs.existsSync(clip.filePath)) throw new Error(tr('clips.openError'));
  await services.ensureOperational();
  const settings = getSettings();
  const basePath = studioBaseFile(project, clip.id);
  const hadStudio = !!clip.renderParams?.studio;
  if (!fs.existsSync(basePath)) {
    if (hadStudio) {
      log('warn', 'studio', 'Studio base copy missing while edits exist, rebuilding from current file');
    }
    ensureDir(path.dirname(basePath));
    fs.copyFileSync(clip.filePath, basePath);
  }
  const sourceInfo = await probeMedia(basePath);
  const sourceDuration = sourceInfo.duration > 0 ? sourceInfo.duration : Math.max(0.2, clip.duration);
  const studio = normalizeStudio(input, sourceDuration);
  studio.updatedAt = Date.now();

  const outputPath = clip.filePath;
  const thumbPath = clip.thumbnailPath || path.join(project.workspaceDir, 'thumbs', `${clip.id}.jpg`);
  const backup = `${outputPath}.studio-bak.mp4`;
  try {
    fs.copyFileSync(outputPath, backup);
  } catch {
    // ignore
  }
  try {
    const result = await renderStudio({
      basePath,
      outputPath,
      studio,
      width: clip.width,
      height: clip.height,
      quality: clip.quality,
      title: clip.title || clip.name,
      workspaceDir: project.workspaceDir,
      settings,
      signal: undefined,
      onProgress,
    });
    let thumbOut = clip.thumbnailPath;
    try {
      fs.mkdirSync(path.dirname(thumbPath), { recursive: true });
      const at = Math.max(0.15, Math.min(result.duration * 0.25, result.duration - 0.35));
      const ok = await extractThumbnail(outputPath, thumbPath, at, undefined, 480);
      if (ok) thumbOut = thumbPath;
    } catch {
      // ignore thumbnail failures
    }
    const nextParams = clip.renderParams
      ? { ...clip.renderParams, studio }
      : ({
          sourcePath: project.sourcePath ?? '',
          sourceWidth: project.width,
          sourceHeight: project.height,
          sourceFps: project.fps,
          start: 0,
          end: result.duration,
          aspect: clip.aspect,
          quality: clip.quality,
          style: project.params.style,
          reframe: project.params.reframe,
          effects: { ...project.params.effects },
          subtitleStyle: settings.subtitleStyle,
          subtitlesEnabled: true,
          outputWidth: result.width,
          outputHeight: result.height,
          hasAudio: sourceInfo.hasAudio,
          edit: null,
          studio,
        } as RenderParams);
    updateClip(clip.id, {
      duration: result.duration,
      width: result.width,
      height: result.height,
      sizeBytes: result.sizeBytes,
      thumbnailPath: thumbOut ?? null,
      renderParams: nextParams,
      status: 'ready',
      error: null,
    });
    try {
      if (fs.existsSync(backup)) fs.rmSync(backup, { force: true });
    } catch {
      // ignore
    }
    broadcast('data:changed', { kind: 'clips', projectId: project.id, clipId: clip.id });
    broadcast('data:changed', { kind: 'stats' });
    const detail = getClipDetail(clip.id);
    if (!detail) throw new Error(tr('err.noClip'));
    return detail;
  } catch (err) {
    try {
      if (fs.existsSync(backup)) {
        fs.copyFileSync(backup, outputPath);
        fs.rmSync(backup, { force: true });
      }
    } catch {
      // ignore
    }
    throw err;
  }
}

export async function resetStudio(id: string): Promise<ClipDetail> {
  const clip = getClipRow(id);
  if (!clip) throw new Error(tr('err.noClip'));
  const project = getProject(clip.projectId);
  if (!project) throw new Error(tr('err.noProject'));
  const basePath = studioBaseFile(project, clip.id);
  if (!fs.existsSync(basePath)) {
    // Nothing was ever edited, just clear any stale metadata.
    if (clip.renderParams?.studio) {
      updateClip(clip.id, { renderParams: { ...clip.renderParams, studio: null } });
    }
    const detail = getClipDetail(clip.id);
    if (!detail) throw new Error(tr('err.noClip'));
    return detail;
  }
  fs.copyFileSync(basePath, clip.filePath);
  let duration = clip.duration;
  let width = clip.width;
  let height = clip.height;
  try {
    const info = await probeMedia(basePath);
    if (info.duration > 0) duration = info.duration;
    if (info.width > 0) width = info.width;
    if (info.height > 0) height = info.height;
  } catch {
    // keep previous values
  }
  const thumbPath = clip.thumbnailPath || path.join(project.workspaceDir, 'thumbs', `${clip.id}.jpg`);
  let thumbOut = clip.thumbnailPath;
  try {
    fs.mkdirSync(path.dirname(thumbPath), { recursive: true });
    const at = Math.max(0.15, Math.min(duration * 0.25, duration - 0.35));
    const ok = await extractThumbnail(clip.filePath, thumbPath, at, undefined, 480);
    if (ok) thumbOut = thumbPath;
  } catch {
    // ignore
  }
  updateClip(clip.id, {
    duration,
    width,
    height,
    sizeBytes: fs.existsSync(clip.filePath) ? fs.statSync(clip.filePath).size : clip.sizeBytes,
    thumbnailPath: thumbOut ?? null,
    renderParams: clip.renderParams ? { ...clip.renderParams, studio: null } : null,
    status: 'ready',
    error: null,
  });
  try {
    fs.rmSync(path.dirname(basePath), { recursive: true, force: true });
  } catch {
    // ignore
  }
  broadcast('data:changed', { kind: 'clips', projectId: project.id, clipId: clip.id });
  broadcast('data:changed', { kind: 'stats' });
  const detail = getClipDetail(clip.id);
  if (!detail) throw new Error(tr('err.noClip'));
  return detail;
}

export async function pickStudioAudio(clipId: string): Promise<{ path: string; name: string } | null> {
  const clip = getClipRow(clipId);
  if (!clip) throw new Error(tr('err.noClip'));
  const project = getProject(clip.projectId);
  if (!project) throw new Error(tr('err.noProject'));
  const result = await dialog.showOpenDialog({
    title: tr('studio.pickAudioTitle'),
    properties: ['openFile'],
    filters: [
      { name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'wma'] },
      { name: 'Tous les fichiers', extensions: ['*'] },
    ],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const source = result.filePaths[0];
  const name = path.basename(source);
  // Copy the track inside the project workspace so the cfmedia protocol can
  // serve it to the studio preview and FFmpeg can read it reliably.
  const dir = path.join(project.workspaceDir, 'studio', clip.id, 'audio');
  ensureDir(dir);
  const ext = path.extname(source).toLowerCase() || '.mp3';
  const target = path.join(dir, `music-${Date.now()}${ext}`);
  try {
    fs.copyFileSync(source, target);
    return { path: target, name };
  } catch (err) {
    log('warn', 'studio', 'Could not copy picked audio track, using source path', err);
    return { path: source, name };
  }
}

export function listProjectClips(projectId: string): Clip[] {
  return listClipsByProject(projectId);
}
