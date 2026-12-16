import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { shell } from 'electron';
import { translate, type TranslationKey } from '../shared/i18n';
import { normalizeMontage } from '../shared/montage';
import type {
  Clip,
  ClipEdit,
  NewProjectInput,
  Passage,
  PreviewPayload,
  PreviewResult,
  Project,
  ProjectDetail,
  SourceMeta,
  SubtitleStyle,
  Transcript,
  TranscriptLightSegment,
} from '../shared/types';
import {
  deleteProjectRow,
  getClipRow,
  getPassage,
  getProject,
  insertProject,
  listClipsByProject,
  listPassages,
  updatePassage as updatePassageRow,
  updateProject,
  addHistory,
  getQueueTaskByProject,
} from './db';
import { getSettings, normalizeGenerationParams, resolveSubtitleStyle, normalizeSubtitleStyle } from './settings';
import { getPaths, projectWorkspace, ensureDir } from './paths';
import { log } from './logger';
import { inspectLocalFile, normalizeYoutubeUrl } from './source';
import { queue } from './queue';
import { broadcast } from './events';
import { renderPreviewPassage } from './pipeline/runner';

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(getSettings().language, key, vars);
}

function sanitizeSourceMeta(meta: SourceMeta): SourceMeta {
  return {
    title: String(meta.title ?? '').trim().slice(0, 300) || 'Vidéo',
    duration: Math.max(0, Number(meta.duration) || 0),
    uploader: meta.uploader ? String(meta.uploader).slice(0, 160) : undefined,
    thumbnailUrl: meta.thumbnailUrl ? String(meta.thumbnailUrl) : undefined,
    thumbnailPath: meta.thumbnailPath,
    webpageUrl: meta.webpageUrl,
    width: Number(meta.width) || undefined,
    height: Number(meta.height) || undefined,
    fps: Number(meta.fps) || undefined,
    hasAudio: meta.hasAudio !== false,
    videoCodec: meta.videoCodec,
    fileSize: Number(meta.fileSize) || undefined,
    sourceType: meta.sourceType === 'youtube' ? 'youtube' : 'file',
    availability: meta.availability,
  };
}

export async function createProject(input: NewProjectInput): Promise<Project> {
  if (!input?.source || !input.source.rightsConfirmed) {
    throw new Error(tr('err.rightsRequired'));
  }
  const settings = getSettings();
  const id = crypto.randomUUID();
  const workspaceDir = projectWorkspace(id);
  ensureDir(workspaceDir);

  let sourceType: 'youtube' | 'file' = input.source.type === 'youtube' ? 'youtube' : 'file';
  let sourceUrl: string | null = null;
  let sourcePath: string | null = null;
  let meta: SourceMeta;

  if (sourceType === 'youtube') {
    const normalized = normalizeYoutubeUrl(input.source.url ?? '');
    if (!normalized) throw new Error(tr('source.err.invalidUrl'));
    sourceUrl = normalized;
    meta = input.meta ? sanitizeSourceMeta({ ...input.meta, sourceType: 'youtube' }) : {
      title: 'Vidéo YouTube',
      duration: 0,
      sourceType: 'youtube',
    };
  } else {
    sourceType = 'file';
    if (!input.source.filePath || !fs.existsSync(input.source.filePath)) {
      throw new Error(tr('source.err.fileMissing'));
    }
    const validation = await inspectLocalFile(input.source.filePath);
    if (!validation.ok || !validation.meta) {
      throw new Error(validation.error || tr('source.err.fileUnsupported'));
    }
    meta = sanitizeSourceMeta(validation.meta);
    sourcePath = path.resolve(input.source.filePath);
  }

  // Persist a project thumbnail inside the workspace (source thumbs can be cached temporary files).
  let thumbnailPath: string | null = null;
  const candidateThumb = meta.thumbnailPath;
  if (candidateThumb && fs.existsSync(candidateThumb)) {
    try {
      const dest = path.join(workspaceDir, 'thumbnail.jpg');
      fs.copyFileSync(candidateThumb, dest);
      thumbnailPath = dest;
    } catch {
      thumbnailPath = candidateThumb;
    }
  }
  meta.thumbnailPath = thumbnailPath ?? undefined;

  const params = normalizeGenerationParams(input.params, settings);
  const now = Date.now();
  const requestedTitle = typeof input.title === 'string' ? input.title.trim().slice(0, 160) : '';
  const folderId = typeof input.folderId === 'string' && input.folderId.trim() ? input.folderId.trim() : null;
  const project: Project = {
    id,
    title: requestedTitle || meta.title || 'ClipForge',
    sourceType,
    sourceUrl,
    sourcePath,
    thumbnailPath,
    duration: meta.duration || 0,
    width: meta.width || 0,
    height: meta.height || 0,
    fps: meta.fps || 30,
    status: 'queued',
    currentStep: 0,
    progress: 0,
    error: null,
    params,
    sourceMeta: meta,
    workspaceDir,
    transcriptPath: null,
    analysisEngine: null,
    clipCount: 0,
    folderId,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };
  insertProject(project, true);
  addHistory(id, 'created', `Project created (${sourceType})`);
  queue.enqueueProject(id);
  broadcast('data:changed', { kind: 'projects', projectId: id });
  broadcast('data:changed', { kind: 'stats' });
  log('info', 'projects', `Created project "${project.title}" (${sourceType})`);
  return project;
}

export function getProjectDetail(id: string): ProjectDetail | null {
  const project = getProject(id);
  if (!project) return null;
  const task = getQueueTaskByProject(id);
  const passages = listPassages(id);
  const clips = listClipsByProject(id);
  let transcriptSegments: TranscriptLightSegment[] = [];
  let transcriptLanguage: string | null = null;
  const transcriptFile = project.transcriptPath ?? path.join(project.workspaceDir, 'transcript.json');
  try {
    if (fs.existsSync(transcriptFile)) {
      const transcript = JSON.parse(fs.readFileSync(transcriptFile, 'utf8')) as Transcript;
      transcriptLanguage = transcript.language || null;
      transcriptSegments = (transcript.segments ?? []).map((s) => ({
        start: s.start,
        end: s.end,
        text: s.text,
      }));
    }
  } catch {
    transcriptSegments = [];
  }
  return { project, task, passages, clips, transcriptSegments, transcriptLanguage };
}

export function listProjectClips(projectId: string): Clip[] {
  return listClipsByProject(projectId);
}

export function updateProjectMeta(
  projectId: string,
  patch: { title?: string; folderId?: string | null },
): Project {
  const project = getProject(projectId);
  if (!project) throw new Error(tr('err.noProject'));
  const next: Partial<Project> = {};
  if (patch.title !== undefined) {
    const title = String(patch.title).trim().slice(0, 160);
    if (title) next.title = title;
  }
  if (patch.folderId !== undefined) {
    const folderId = typeof patch.folderId === 'string' ? patch.folderId.trim() : '';
    next.folderId = folderId || null;
  }
  if (Object.keys(next).length > 0) {
    updateProject(projectId, next);
    broadcast('data:changed', { kind: 'projects', projectId });
  }
  const updated = getProject(projectId);
  if (!updated) throw new Error(tr('err.noProject'));
  return updated;
}

export function updatePassageDetails(
  passageId: string,
  patch: Partial<Pick<Passage, 'start' | 'end' | 'title' | 'hook' | 'description' | 'hashtags' | 'selected' | 'edit' | 'montage'>>,
): Passage {
  const current = getPassage(passageId);
  if (!current) throw new Error(tr('err.noProject'));
  const project = getProject(current.projectId);
  if (!project) throw new Error(tr('err.noProject'));
  const nextStart = patch.start !== undefined ? Number(patch.start) : current.start;
  const nextEnd = patch.end !== undefined ? Number(patch.end) : current.end;
  if (!Number.isFinite(nextStart) || !Number.isFinite(nextEnd) || nextEnd - nextStart < 3) {
    throw new Error(tr('project.invalidTimes'));
  }
  if (nextStart < 0 || (project.duration > 0 && nextEnd > project.duration + 0.5)) {
    throw new Error(tr('project.invalidTimes'));
  }
  const timingChanged =
    Math.abs(nextStart - current.start) > 0.005 || Math.abs(nextEnd - current.end) > 0.005;
  const edit = patch.edit !== undefined ? normalizeClipEdit(patch.edit) : current.edit;
  const editChanged = JSON.stringify(edit) !== JSON.stringify(current.edit);
  const montage =
    patch.montage !== undefined
      ? patch.montage
        ? normalizeMontage(patch.montage, nextEnd - nextStart, current.montage ?? undefined)
        : null
      : current.montage ?? null;
  const montageChanged = JSON.stringify(montage) !== JSON.stringify(current.montage ?? null);
  const updated = updatePassageRow(passageId, {
    start: nextStart,
    end: nextEnd,
    title: patch.title !== undefined ? String(patch.title).slice(0, 200) : current.title,
    hook: patch.hook !== undefined ? String(patch.hook).slice(0, 240) : current.hook,
    description: patch.description !== undefined ? String(patch.description).slice(0, 800) : current.description,
    hashtags: patch.hashtags !== undefined ? patch.hashtags.map((t) => t.trim()).filter(Boolean).slice(0, 12) : current.hashtags,
    selected: patch.selected !== undefined ? !!patch.selected : current.selected,
    edited: timingChanged || editChanged || montageChanged ? true : current.edited,
    edit,
    montage,
  });
  if (!updated) throw new Error(tr('err.noProject'));
  broadcast('data:changed', { kind: 'passages', projectId: project.id });
  return updated;
}

function normalizeClipEdit(input: ClipEdit | null | undefined): ClipEdit | null {
  if (!input) return null;
  const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  return {
    mode: input.mode === 'manual' ? 'manual' : 'auto',
    zoom: Math.round(clamp(input.zoom, 1, 3, 1) * 1000) / 1000,
    offsetX: Math.round(clamp(input.offsetX, -1, 1, 0) * 1000) / 1000,
    offsetY: Math.round(clamp(input.offsetY, -1, 1, 0) * 1000) / 1000,
  };
}

export function updateProjectSubtitleStyle(projectId: string, style: SubtitleStyle | null): Project {
  const project = getProject(projectId);
  if (!project) throw new Error(tr('err.noProject'));
  const settings = getSettings();
  const params = { ...project.params };
  if (style) {
    const normalized = normalizeSubtitleStyle(style, resolveSubtitleStyle(project.params, settings));
    params.subtitlePreset = normalized.preset;
    params.subtitleStyle = normalized;
  } else {
    params.subtitleStyle = undefined;
  }
  updateProject(projectId, { params });
  const updated = getProject(projectId);
  if (!updated) throw new Error(tr('err.noProject'));
  broadcast('data:changed', { kind: 'projects', projectId });
  return updated;
}

export async function deleteProject(projectId: string): Promise<void> {
  const project = getProject(projectId);
  if (!project) return;
  await queue.abortProject(projectId);
  const clips = listClipsByProject(projectId);
  for (const clip of clips) {
    try {
      if (clip.filePath && fs.existsSync(clip.filePath)) await shell.trashItem(clip.filePath);
    } catch (err) {
      log('warn', 'projects', `Could not trash clip ${clip.filePath}`, err);
    }
    try {
      if (clip.thumbnailPath && fs.existsSync(clip.thumbnailPath)) await shell.trashItem(clip.thumbnailPath);
    } catch {
      // ignore
    }
  }
  try {
    if (project.thumbnailPath && fs.existsSync(project.thumbnailPath)) {
      await shell.trashItem(project.thumbnailPath);
    }
  } catch {
    // ignore
  }
  try {
    if (fs.existsSync(project.workspaceDir)) {
      fs.rmSync(project.workspaceDir, { recursive: true, force: true });
    }
  } catch (err) {
    log('warn', 'projects', 'Could not remove project workspace', err);
  }
  deleteProjectRow(projectId);
  addHistory(null, 'deleted', `Project deleted: ${project.title}`);
  broadcast('data:changed', { kind: 'projects' });
  broadcast('data:changed', { kind: 'clips' });
  broadcast('data:changed', { kind: 'stats' });
  log('info', 'projects', `Deleted project "${project.title}"`);
}

export async function previewPassage(payload: PreviewPayload): Promise<PreviewResult> {
  try {
    const project = getProject(payload.projectId);
    if (!project) return { ok: false, error: tr('err.noProject') };
    const settings = getSettings();
    const style = payload.subtitleStyle
      ? normalizeSubtitleStyle(payload.subtitleStyle, resolveSubtitleStyle(project.params, settings))
      : resolveSubtitleStyle(project.params, settings);
    const start = Math.max(0, Number(payload.start) || 0);
    const end = Math.min(project.duration > 0 ? project.duration : Number(payload.end) || start + 10, Number(payload.end) || start + 10);
    if (end - start < 2) return { ok: false, error: tr('project.invalidTimes') };
    const result = await renderPreviewPassage({
      project,
      start,
      end,
      params: payload.params ?? project.params,
      subtitleStyle: style,
      edit: payload.edit ?? null,
      montage: payload.montage ? normalizeMontage(payload.montage, end - start) : null,
    });
    return { ok: true, filePath: result.filePath };
  } catch (err) {
    if ((err as Error)?.message === 'ABORTED') return { ok: false, error: tr('err.cancelled') };
    log('error', 'projects', 'Preview failed', err);
    return { ok: false, error: tr('err.previewFailed', { detail: err instanceof Error ? err.message : String(err) }) };
  }
}

export function clipBelongsToProject(clipId: string, projectId: string): boolean {
  const clip = getClipRow(clipId);
  return !!clip && clip.projectId === projectId;
}

export function projectClipsDir(project: Project): string {
  return path.dirname(project.workspaceDir);
}

export { getPaths };
