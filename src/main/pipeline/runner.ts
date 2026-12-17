import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeFileName } from '../../shared/catalog';
import { musicTrackFilename, normalizeMusicOptions, resolveMusicGenre } from '../../shared/music';
import { translate, type TranslationKey } from '../../shared/i18n';
import type {
  Clip,
  ClipEdit,
  MusicGenre,
  Passage,
  Project,
  RenderParams,
  Settings,
  SubtitleStyle,
  Transcript,
  WordTiming,
} from '../../shared/types';
import { getPaths, ensureDir, isPathInside } from '../paths';
import {
  getClipRow,
  getCompletedClipForPassage,
  getProject,
  insertClip,
  listPassages,
  listClipsByProject,
  replacePassages,
  updateClip,
  updateProject,
  addHistory,
  countClipsByProject,
} from '../db';
import { getSettings, resolveSubtitleStyle } from '../settings';
import { log } from '../logger';
import { extractThumbnail, probeMedia, runProcess } from '../media-tools';
import { downloadYoutubeSource, SourceError } from '../source';
import { analyzeTranscript } from './analyze';
import { renderClip } from './render';
import { buildSentences, synthesizeWords } from './transcript-utils';
import { services } from '../services';
import { broadcast, refreshTray } from '../events';
import { publishing } from '../social/publishing';

export const STEP_START = [0, 6, 34, 54, 60, 68, 93, 100];

export interface RunnerContext {
  projectId: string;
  taskId: string;
  signal: AbortSignal;
  startStep: number;
  options: Record<string, unknown>;
  update(step: number, fraction: number, detail?: string | null): void;
  checkContinue(): void;
}

export type PipelineOutcome =
  | { kind: 'completed'; clipCount: number; failedCount: number; failureMessage?: string }
  | { kind: 'awaiting_review' };

function abortError(): Error {
  const err = new Error('ABORTED');
  err.name = 'AbortError';
  return err;
}

function enqueuePublishing(clipId: string): void {
  try {
    publishing.enqueueClip(clipId);
  } catch (err) {
    // Publishing must never interrupt a render.
    log('warn', 'social', `Could not queue clip ${clipId} for publishing`, err);
  }
}

/** Resolve the bundled music bed for a clip from the user's music setting. */
function resolveMusicBed(
  params: Project['params'],
  montage: Passage['montage'] | null | undefined,
): { path: string; volume: number; genre: MusicGenre } | null {
  const genre = resolveMusicGenre(params.music, montage, params.style);
  if (!genre) return null;
  const file = path.join(getPaths().music, musicTrackFilename(genre));
  if (!fs.existsSync(file)) return null;
  const music = normalizeMusicOptions(params.music);
  return { path: file, volume: music.volume, genre };
}

function tr(settings: Settings, key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(settings.language, key, vars);
}

function overallProgress(step: number, fraction: number): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const start = STEP_START[Math.max(0, Math.min(6, step))];
  const end = STEP_START[Math.max(0, Math.min(6, step)) + 1];
  return Math.min(99.5, start + (end - start) * clamped);
}

function isAbortLike(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  const e = err as { name?: string; message?: string };
  return e?.name === 'AbortError' || e?.message === 'ABORTED' || e?.message === 'Aborted';
}

function normalizeTranscript(raw: Transcript): Transcript {
  const transcript: Transcript = {
    language: raw.language || 'unknown',
    languageProbability: Number(raw.languageProbability) || 0,
    duration: Number(raw.duration) || 0,
    text: raw.text || '',
    segments: Array.isArray(raw.segments) ? raw.segments : [],
    words: Array.isArray(raw.words) ? raw.words : [],
    model: raw.model || '',
  };
  if (!transcript.words.length) {
    for (const seg of transcript.segments) {
      if (Array.isArray(seg.words) && seg.words.length) transcript.words.push(...seg.words);
    }
  }
  if (!transcript.words.length && transcript.segments.length) {
    for (const seg of transcript.segments) {
      transcript.words.push(...synthesizeWords(seg.text, seg.start, seg.end));
    }
  }
  transcript.words = transcript.words
    .filter((w) => typeof w.word === 'string' && w.word.trim() && Number.isFinite(w.start) && Number.isFinite(w.end))
    .map((w) => ({ word: w.word, start: Math.max(0, w.start), end: Math.max(w.start, w.end) }))
    .sort((a, b) => a.start - b.start);
  if (!transcript.text) {
    transcript.text = transcript.segments.map((s) => s.text).join(' ').trim();
  }
  return transcript;
}

function loadTranscriptFile(file: string | null): Transcript | null {
  if (!file || !fs.existsSync(file)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Transcript;
    const transcript = normalizeTranscript(raw);
    if (!transcript.words.length && !transcript.segments.length) return null;
    return transcript;
  } catch (err) {
    log('warn', 'runner', 'Invalid transcript file, ignoring', err);
    return null;
  }
}

function updateProjectIfChanged(project: Project, patch: Partial<Project>): Project {
  Object.assign(project, patch);
  updateProject(project.id, patch);
  return project;
}

async function ensureProjectThumbnail(project: Project, workspaceDir: string, signal: AbortSignal): Promise<string | null> {
  const workspaceThumb = path.join(workspaceDir, 'thumbnail.jpg');
  try {
    if (project.thumbnailPath && fs.existsSync(project.thumbnailPath) && fs.statSync(project.thumbnailPath).size > 100) {
      if (!isPathInside(workspaceDir, project.thumbnailPath)) {
        const src = project.thumbnailPath;
        try {
          fs.copyFileSync(src, workspaceThumb);
          updateProjectIfChanged(project, { thumbnailPath: workspaceThumb });
          return workspaceThumb;
        } catch {
          return src;
        }
      }
      return project.thumbnailPath;
    }
    if (project.sourceMeta?.thumbnailPath && fs.existsSync(project.sourceMeta.thumbnailPath)) {
      try {
        fs.copyFileSync(project.sourceMeta.thumbnailPath, workspaceThumb);
        updateProjectIfChanged(project, { thumbnailPath: workspaceThumb });
        return workspaceThumb;
      } catch {
        // fall through
      }
    }
    if (project.sourcePath && fs.existsSync(project.sourcePath)) {
      const at = Math.min(10, Math.max(0.3, (project.duration || 30) * 0.1));
      const ok = await extractThumbnail(project.sourcePath, workspaceThumb, at, signal, 640);
      if (ok) {
        updateProjectIfChanged(project, { thumbnailPath: workspaceThumb });
        return workspaceThumb;
      }
    }
  } catch (err) {
    if (signal.aborted) throw abortError();
    log('warn', 'runner', 'Thumbnail generation failed', err);
  }
  return null;
}

export async function runPipeline(ctx: RunnerContext): Promise<PipelineOutcome> {
  const p = getPaths();
  let settings = getSettings();
  const t = (key: TranslationKey, vars?: Record<string, string | number>) => tr(settings, key, vars);
  let project = getProject(ctx.projectId);
  if (!project) throw new Error(t('err.noProject'));
  const workspaceDir = project.workspaceDir;
  ensureDir(workspaceDir);
  const params = project.params;
  const forceRender = !!ctx.options.forceRender;
  const forceAnalysis = !!ctx.options.forceAnalysis;
  const forcePassages = Array.isArray(ctx.options.forcePassages)
    ? (ctx.options.forcePassages as unknown[]).map(String)
    : [];

  const report = (step: number, fraction: number, detail?: string | null) => {
    ctx.update(step, fraction, detail ?? null);
    const overall = overallProgress(step, fraction);
    // ctx.update already persists; keep project object in sync
    project.progress = overall;
    project.currentStep = step;
  };
  const check = () => {
    if (ctx.signal.aborted) throw abortError();
    ctx.checkContinue();
    settings = getSettings();
  };

  // Make sure the local services needed by the pipeline are operational
  await services.ensureOperational();
  check();

  let transcript: Transcript | null = loadTranscriptFile(project.transcriptPath);
  let passages: Passage[] = listPassages(project.id);

  /* ----------------------- Step 0: preparation ----------------------- */
  if (ctx.startStep <= 0) {
    report(0, 0.02, t('step.detail.probe'));
    if (project.sourceType === 'file') {
      if (!project.sourcePath || !fs.existsSync(project.sourcePath)) {
        throw new Error(t('err.sourceMissing', { path: project.sourcePath ?? '' }));
      }
    } else {
      // YouTube source: download (authorized public content only)
      const existing = project.sourcePath && fs.existsSync(project.sourcePath) ? project.sourcePath : null;
      if (!existing) {
        report(0, 0.04, t('step.detail.download'));
        const dl = await downloadYoutubeSource({
          project,
          params,
          signal: ctx.signal,
          onProgress: (pct, label) => {
            report(
              0,
              0.04 + (pct / 100) * 0.86,
              `${t('step.detail.download')} ${Math.round(pct)}%${label ? ` · ${label}` : ''}`,
            );
          },
        });
        updateProjectIfChanged(project, {
          sourcePath: dl.filePath,
          duration: dl.info.duration,
          width: dl.info.width,
          height: dl.info.height,
          fps: dl.info.fps,
        });
      }
    }
    check();
    if (!project.sourcePath || !fs.existsSync(project.sourcePath)) {
      throw new Error(t('err.sourceMissing', { path: project.sourcePath ?? '' }));
    }
    report(0, 0.9, t('step.detail.probe'));
    try {
      const info = await probeMedia(project.sourcePath, ctx.signal);
      updateProjectIfChanged(project, {
        duration: info.duration,
        width: info.width,
        height: info.height,
        fps: info.fps,
      });
    } catch (err) {
      if (isAbortLike(err, ctx.signal)) throw abortError();
      throw new Error(t('err.probeFailed', { detail: err instanceof Error ? err.message : String(err) }));
    }
    await ensureProjectThumbnail(project, workspaceDir, ctx.signal);
    check();
    report(0, 1, t('step.detail.finalizing'));
  }

  /* ----------------------- Step 1: transcription ----------------------- */
  if (ctx.startStep <= 1) {
    check();
    const tpath = path.join(workspaceDir, 'transcript.json');
    transcript = loadTranscriptFile(tpath);
    if (project.transcriptPath !== tpath && transcript) {
      updateProjectIfChanged(project, { transcriptPath: tpath });
    }
    if (!transcript) {
      if (!fs.existsSync(p.python)) throw new Error(t('err.noWhisper'));
      const script = path.join(p.pyScripts, 'transcribe.py');
      if (!fs.existsSync(script)) throw new Error(t('err.noWhisper'));
      const modelDir = path.join(p.whisperModels, settings.whisperModel);
      if (!fs.existsSync(path.join(modelDir, 'model.bin'))) {
        throw new Error(t('err.noWhisperModel', { model: settings.whisperModel }));
      }
      if (!project.sourcePath || !fs.existsSync(project.sourcePath)) {
        throw new Error(t('err.sourceMissing', { path: project.sourcePath ?? '' }));
      }
      const audioPath = path.join(workspaceDir, 'audio.wav');
      try {
        fs.rmSync(audioPath, { force: true });
        report(1, 0.02, t('step.detail.audio'));
        await extractAudioSafe(project.sourcePath, audioPath, ctx.signal, t);
        report(1, 0.06, t('step.detail.transcribe'));
        const threads = Math.max(2, Math.min(12, Math.floor((await import('node:os')).cpus().length / 2)));
        const res = await runProcess({
          cmd: p.python,
          args: [
            '-u',
            script,
            '--audio',
            audioPath,
            '--model',
            modelDir,
            '--out',
            tpath,
            '--language',
            settings.whisperLanguage || 'auto',
            '--device',
            settings.whisperDevice,
            '--compute',
            settings.whisperCompute,
            '--threads',
            String(threads),
            '--duration',
            String(project.duration || 0),
            '--model-name',
            settings.whisperModel,
          ],
          env: { PYTHONIOENCODING: 'utf-8' },
          signal: ctx.signal,
          onStdoutLine: (line) => {
            const m = /^PROGRESS\s+(\d+)/.exec(line.trim());
            if (m) {
              const pct = Number(m[1]);
              report(1, 0.06 + (pct / 100) * 0.92, `${t('step.detail.transcribe')} ${pct}%`);
            }
          },
        });
        if (res.aborted || isAbortLike({ message: res.aborted ? 'ABORTED' : '' }, ctx.signal)) throw abortError();
        if (res.code !== 0) {
          const errText = (res.stderr || res.spawnError || '').trim();
          const lastLine = errText.split(/\r?\n/).filter(Boolean).slice(-1)[0] ?? '';
          log('error', 'runner', 'Transcription failed', errText.slice(-1200));
          if (errText.includes('DEPENDENCY_ERROR')) throw new Error(t('err.noWhisper'));
          if (errText.includes('MODEL_ERROR')) throw new Error(t('err.noWhisperModel', { model: settings.whisperModel }));
          if (/out of memory|insufficient memory|bad_alloc/i.test(errText)) {
            throw new Error(t('err.transcribeFailed', { detail: 'mémoire insuffisante — essayez un modèle Whisper plus léger' }));
          }
          throw new Error(t('err.transcribeFailed', { detail: lastLine.slice(0, 300) }));
        }
      } finally {
        try {
          fs.rmSync(audioPath, { force: true });
        } catch {
          // ignore
        }
      }
      transcript = loadTranscriptFile(tpath);
      if (!transcript) throw new Error(t('err.transcribeFailed', { detail: 'invalid transcript output' }));
      updateProjectIfChanged(project, { transcriptPath: tpath });
    }
    check();
    if (!transcript.words.length) throw new Error(t('err.noSpeech'));
    report(1, 1, t('step.detail.finalizing'));
  } else {
    transcript = transcript ?? loadTranscriptFile(path.join(workspaceDir, 'transcript.json'));
  }

  /* ----------------------- Step 2: AI analysis ----------------------- */
  if (ctx.startStep <= 2) {
    check();
    passages = listPassages(project.id);
    if (!passages.length || forceAnalysis) {
      if (!transcript) throw new Error(t('err.transcribeFailed', { detail: 'transcript missing' }));
      report(2, 0.01, t('step.detail.analyze'));
      const result = await analyzeTranscript({
        projectId: project.id,
        transcript,
        targetCount: params.clipCount,
        targetDuration: params.clipDuration,
        style: params.style,
        aspect: params.aspect,
        locale: settings.language,
        useAi: settings.ollamaEnabled,
        ollamaPort: settings.ollamaPort,
        ollamaModel: settings.ollamaModel,
        temperature: settings.ollamaTemperature,
        signal: ctx.signal,
        onProgress: (fraction, kind, vars) => {
          const detail =
            kind === 'chunk'
              ? t('step.detail.analyzingChunk', { i: vars?.i ?? 1, n: vars?.n ?? 1 })
              : kind === 'enrich'
                ? t('step.detail.enrich')
                : t('step.detail.analyze');
          report(2, Math.max(0.01, fraction), detail);
        },
      });
      check();
      passages = result.passages;
      if (!passages.length) throw new Error(t('err.noPassages'));
      replacePassages(project.id, passages);
      updateProjectIfChanged(project, { analysisEngine: result.engine });
      passages = listPassages(project.id);
    }
    report(2, 1, t('step.detail.finalizing'));
  } else {
    passages = passages.length ? passages : listPassages(project.id);
  }

  /* ----------------------- Step 3: passage selection ----------------------- */
  if (ctx.startStep <= 3) {
    check();
    report(3, 0.1, t('step.detail.select'));
    const selectedForCount = passages.filter((x) => x.selected);
    if (!selectedForCount.length) throw new Error(t('err.noPassageSelected'));
    report(3, 1, null);
    if (params.reviewBeforeRender) {
      return { kind: 'awaiting_review' };
    }
  }

  // From here on we need transcript + selected passages
  if (!transcript) transcript = loadTranscriptFile(project.transcriptPath ?? path.join(workspaceDir, 'transcript.json'));
  if (!transcript) throw new Error(t('err.transcribeFailed', { detail: 'transcript missing' }));
  passages = listPassages(project.id);
  const selected = passages
    .filter((x) => x.selected)
    .sort((a, b) => a.index - b.index)
    .slice(0, params.clipCount);
  if (!selected.length) throw new Error(t('err.noPassageSelected'));
  if (!project.sourcePath || !fs.existsSync(project.sourcePath)) {
    throw new Error(t('err.sourceMissing', { path: project.sourcePath ?? '' }));
  }

  /* ----------------------- Step 4: subtitles ----------------------- */
  if (ctx.startStep <= 4) {
    check();
    report(4, 0.2, t('step.detail.subtitles'));
    check();
    report(4, 1, null);
  }

  /* ----------------------- Step 5: cutting / rendering ----------------------- */
  report(5, 0, t('step.detail.finalizing'));
  settings = getSettings();
  const clipsDir = settings.clipsDir;
  ensureDir(clipsDir);
  ensureDir(path.join(workspaceDir, 'thumbs'));
  ensureDir(path.join(workspaceDir, 'subtitles'));
  const subtitleStyle: SubtitleStyle = resolveSubtitleStyle(params, settings);
  const total = selected.length;
  let successCount = 0;
  let attemptedRender = 0;
  let failedCount = 0;
  let lastError = '';

  for (let i = 0; i < total; i++) {
    check();
    const passage = selected[i];
    const existing = getCompletedClipForPassage(project.id, passage.id);
    const mustForceThis = forceRender || forcePassages.includes(passage.id);
    if (!mustForceThis && existing && fs.existsSync(existing.filePath)) {
      // Keep clip metadata in sync with edits made on the passage.
      updateClip(existing.id, {
        title: passage.title || project.title,
        hook: passage.hook || '',
        description: passage.description || '',
        hashtags: passage.hashtags ?? [],
      });
      enqueuePublishing(existing.id);
      successCount++;
      report(5, (i + 1) / total, t('step.detail.finalizing'));
      continue;
    }
    const existingRow = existing ? getClipRow(existing.id) : null;
    const clipId = existingRow?.id ?? crypto.randomUUID();
    const clipTitle = passage.title || project.title;
    let outputPath: string;
    let clipName: string;
    if (existingRow && fs.existsSync(existingRow.filePath)) {
      outputPath = existingRow.filePath;
      clipName = existingRow.name;
      ensureDir(path.dirname(outputPath));
    } else {
      const base = `${sanitizeFileName(project.title || 'clip')}-${project.id.slice(0, 6)}-${String(passage.index + 1).padStart(2, '0')}`;
      let candidate = path.join(clipsDir, `${base}.mp4`);
      if (fs.existsSync(candidate)) candidate = path.join(clipsDir, `${base}-${clipId.slice(0, 4)}.mp4`);
      outputPath = candidate;
      clipName = path.basename(candidate, '.mp4');
    }
    const thumbPath = existingRow?.thumbnailPath || path.join(workspaceDir, 'thumbs', `${clipId}.jpg`);
    const assName = `${project.id.slice(0, 8)}-p${String(passage.index + 1).padStart(2, '0')}-${clipId.slice(0, 4)}`;
    attemptedRender++;
    try {
      const res = await renderClip({
        project,
        params,
        subtitleStyle,
        start: passage.start,
        end: passage.end,
        words: transcript.words,
        workspaceDir,
        outputPath,
        thumbnailPath: thumbPath,
        assName,
        settings,
        signal: ctx.signal,
        edit: passage.edit ?? null,
        montage: passage.montage ?? null,
        music: resolveMusicBed(params, passage.montage),
        onProgress: (pct) => {
          report(5, (i + pct / 100) / total, `${t('step.detail.render', { i: i + 1, n: total })} ${Math.round(pct)}%`);
        },
        onStage: (stage, pct) => {
          if (stage === 'face') {
            report(5, (i + 0.02) / total, `${t('step.detail.face')} ${Math.round(pct)}%`);
          } else if (stage === 'render') {
            report(5, (i + pct / 100) / total, `${t('step.detail.render', { i: i + 1, n: total })} ${Math.round(pct)}%`);
          }
        },
      });
      check();
      const clipRecord: Clip & { captions: WordTiming[]; renderParams: RenderParams | null } = {
        id: clipId,
        projectId: project.id,
        passageId: passage.id,
        name: clipName,
        filePath: res.outputPath,
        thumbnailPath: res.thumbnailPath,
        duration: res.duration,
        width: res.width,
        height: res.height,
        aspect: params.aspect,
        quality: params.quality,
        format: 'mp4',
        title: clipTitle,
        hook: passage.hook || '',
        description: passage.description || '',
        hashtags: passage.hashtags ?? [],
        createdAt: existingRow?.createdAt ?? Date.now(),
        sizeBytes: res.sizeBytes,
        status: 'ready',
        error: null,
        analysisEngine: project.analysisEngine,
        stylePreset: res.subtitleStyle.preset,
        captions: res.captions,
        renderParams: res.renderParams,
      };
      if (existingRow) {
        updateClip(clipId, {
          name: clipRecord.name,
          filePath: clipRecord.filePath,
          thumbnailPath: clipRecord.thumbnailPath,
          duration: clipRecord.duration,
          width: clipRecord.width,
          height: clipRecord.height,
          aspect: clipRecord.aspect,
          quality: clipRecord.quality,
          title: clipRecord.title,
          hook: clipRecord.hook,
          description: clipRecord.description,
          hashtags: clipRecord.hashtags,
          sizeBytes: clipRecord.sizeBytes,
          status: 'ready',
          error: null,
          analysisEngine: clipRecord.analysisEngine,
          stylePreset: clipRecord.stylePreset,
          captions: clipRecord.captions,
          renderParams: clipRecord.renderParams,
        });
      } else {
        insertClip(clipRecord);
      }
      successCount++;
      broadcast('data:changed', { kind: 'clips', projectId: project.id, clipId });
      enqueuePublishing(clipId);
      report(5, Math.min(0.999, (i + 1) / total), `${t('step.detail.render', { i: i + 1, n: total })} 100%`);
    } catch (err) {
      if (ctx.signal.aborted || isAbortLike(err, ctx.signal)) throw abortError();
      failedCount++;
      lastError = err instanceof Error ? err.message.replace(/^FFMPEG_FAILED:\s*/, '') : String(err);
      log('error', 'runner', `Clip ${i + 1}/${total} failed`, err);
      report(5, Math.min(0.999, (i + 1) / total), null);
    }
  }
  check();
  if (successCount === 0) {
    throw new Error(t('err.allClipsFailed', { detail: lastError.slice(0, 300) }));
  }
  updateProjectIfChanged(project, { clipCount: countClipsByProject(project.id) });
  report(5, 1, null);

  /* ----------------------- Step 6: export/finalize ----------------------- */
  check();
  report(6, 0.3, t('step.detail.export'));
  try {
    for (const clip of listClipsByProject(project.id)) {
      if (clip.status !== 'ready') continue;
      if (!fs.existsSync(clip.filePath)) continue;
      if (!clip.thumbnailPath || !fs.existsSync(clip.thumbnailPath)) {
        const thumb = path.join(workspaceDir, 'thumbs', `${clip.id}.jpg`);
        const ok = await extractThumbnail(clip.filePath, thumb, Math.min(1, clip.duration * 0.3), undefined, 480);
        if (ok) updateClip(clip.id, { thumbnailPath: thumb });
      }
    }
  } catch (err) {
    log('warn', 'runner', 'Thumbnail finalization issue', err);
  }
  check();
  addHistory(project.id, 'completed', `Completed with ${successCount} clip(s), ${failedCount} failed`);
  report(6, 1, null);
  refreshTray();

  const failureMessage = failedCount > 0 ? t('err.someClipsFailed', { n: failedCount }) : undefined;
  return { kind: 'completed', clipCount: successCount, failedCount, failureMessage };
}

async function extractAudioSafe(
  source: string,
  output: string,
  signal: AbortSignal,
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string,
): Promise<void> {
  try {
    const { extractAudio } = await import('../media-tools');
    await extractAudio(source, output, signal);
  } catch (err) {
    if (isAbortLike(err, signal)) throw abortError();
    throw new Error(t('err.audioExtract', { detail: err instanceof Error ? err.message : String(err) }));
  }
}

/** Used by the preview feature to render a passage without touching the database. */
export async function renderPreviewPassage(opts: {
  project: Project;
  start: number;
  end: number;
  params: Project['params'];
  subtitleStyle: SubtitleStyle;
  edit?: ClipEdit | null;
  montage?: Passage['montage'];
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}): Promise<{ filePath: string; tracking: boolean }> {
  const p = getPaths();
  const settings = getSettings();
  const workspaceDir = opts.project.workspaceDir;
  const transcript = loadTranscriptFile(opts.project.transcriptPath ?? path.join(workspaceDir, 'transcript.json'));
  if (!transcript) throw new Error('NO_TRANSCRIPT');
  const tmpDir = path.join(p.tmp, 'previews');
  ensureDir(tmpDir);
  const outputPath = path.join(tmpDir, `preview-${crypto.randomUUID().slice(0, 8)}.mp4`);
  const previewParams = { ...opts.params, effects: { ...opts.params.effects } };
  const res = await renderClip({
    project: opts.project,
    params: previewParams,
    subtitleStyle: opts.subtitleStyle,
    start: opts.start,
    end: opts.end,
    words: transcript.words,
    workspaceDir,
    outputPath,
    thumbnailPath: null,
    assName: `preview-${crypto.randomUUID().slice(0, 6)}`,
    settings,
    edit: opts.edit ?? null,
    montage: opts.montage ?? null,
    music: resolveMusicBed(previewParams, opts.montage),
    signal: opts.signal,
    previewHeight: 480,
    onProgress: opts.onProgress,
  });
  return { filePath: res.outputPath, tracking: res.tracking };
}

export { SourceError };
