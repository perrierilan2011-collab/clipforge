import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { computeOutputSize, even } from '../../shared/catalog';
import type {
  ClipEdit,
  ClipStyle,
  GenerationParams,
  Project,
  RenderParams,
  Settings,
  SubtitleStyle,
  WordTiming,
} from '../../shared/types';
import { getPaths } from '../paths';
import { log } from '../logger';
import {
  encoderArgs,
  extractThumbnail,
  hwDetector,
  probeMedia,
  runFfmpegWithProgress,
} from '../media-tools';
import { buildAss, buildSrt, writeAssFile } from './subtitles';
import { buildCropExpr, computeCropPath, detectFacesForClip, nativeCropSize } from './reframe';

export interface RenderClipOptions {
  project: Project;
  params: GenerationParams;
  subtitleStyle: SubtitleStyle;
  start: number;
  end: number;
  words: WordTiming[];
  workspaceDir: string;
  outputPath: string;
  thumbnailPath?: string | null;
  assName: string;
  settings: Settings;
  signal?: AbortSignal;
  previewHeight?: number;
  edit?: ClipEdit | null;
  onProgress?: (percent: number) => void;
  onStage?: (stage: 'face' | 'render' | 'thumbnail', percent: number) => void;
}

export interface RenderClipResult {
  outputPath: string;
  thumbnailPath: string | null;
  width: number;
  height: number;
  duration: number;
  sizeBytes: number;
  captions: WordTiming[];
  subtitleStyle: SubtitleStyle;
  renderParams: RenderParams;
  tracking: boolean;
  srtPath: string | null;
}

function safeUnlink(file: string | null | undefined): void {
  if (!file) return;
  try {
    if (fs.existsSync(file)) fs.rmSync(file, { force: true });
  } catch {
    // ignore
  }
}

export async function renderClip(opts: RenderClipOptions): Promise<RenderClipResult> {
  const p = getPaths();
  const { project, params, subtitleStyle, start, end, workspaceDir, outputPath, settings } = opts;
  const sourcePath = project.sourcePath;
  if (!sourcePath || !fs.existsSync(sourcePath)) {
    throw new Error('SOURCE_MISSING');
  }
  const duration = Math.max(0.5, end - start);

  let srcW = project.width;
  let srcH = project.height;
  let srcFps = project.fps;
  let hasAudio = true;
  if (!srcW || !srcH) {
    const info = await probeMedia(sourcePath, opts.signal);
    srcW = info.width;
    srcH = info.height;
    srcFps = info.fps;
    hasAudio = info.hasAudio;
  }
  if (!srcFps || !Number.isFinite(srcFps) || srcFps <= 0) srcFps = 30;
  srcFps = Math.min(120, Math.max(1, srcFps));

  // Output dimensions
  let outW: number;
  let outH: number;
  let qualityForEncoder: GenerationParams['quality'];
  if (opts.previewHeight) {
    const ratio = params.aspect === '9:16' ? 9 / 16 : params.aspect === '16:9' ? 16 / 9 : 1;
    outH = even(opts.previewHeight);
    outW = even(outH * ratio);
    qualityForEncoder = '720p';
  } else {
    const size = computeOutputSize(params.aspect, params.quality, srcW, srcH);
    outW = size.width;
    outH = size.height;
    qualityForEncoder = params.quality;
  }

  // Subtitles + captions
  const assResult = buildAss({
    words: opts.words,
    clipStart: start,
    clipEnd: end,
    style: subtitleStyle,
    width: outW,
    height: outH,
  });
  const subsDir = path.join(workspaceDir, 'subtitles');
  fs.mkdirSync(subsDir, { recursive: true });
  const assRel = `subtitles/${opts.assName}.ass`;
  const assAbs = path.join(workspaceDir, assRel);
  writeAssFile(assAbs, assResult.ass);
  const srtAbs = path.join(subsDir, `${opts.assName}.srt`);
  let srtPath: string | null = null;
  if (!opts.previewHeight && assResult.captions.length) {
    try {
      fs.writeFileSync(srtAbs, buildSrt(assResult.captions, subtitleStyle.maxWords), 'utf8');
      srtPath = srtAbs;
    } catch {
      srtPath = null;
    }
  }
  const useSubtitles = params.subtitlesEnabled && assResult.captions.length > 0;

  // Smart reframing
  const { cropW, cropH } = nativeCropSize(srcW, srcH, params.aspect);
  const manualEdit = !!opts.edit && (opts.edit.mode === 'manual' || Math.abs(opts.edit.zoom - 1) > 0.001 || Math.abs(opts.edit.offsetX) > 0.001 || Math.abs(opts.edit.offsetY) > 0.001);
  const needsCrop = !(cropW >= srcW - 2 && cropH >= srcH - 2) || manualEdit;
  let cropPath = computeCropPath({ srcW, srcH, aspect: params.aspect, duration, reframe: 'center', faceData: null, edit: opts.edit });
  let tracking = false;
  if (needsCrop && params.reframe === 'auto' && opts.edit?.mode !== 'manual') {
    try {
      const facesDir = path.join(workspaceDir, 'faces');
      fs.mkdirSync(facesDir, { recursive: true });
      const stamp = Math.round(fs.statSync(sourcePath).mtimeMs);
      const faceFile = path.join(facesDir, `f-${stamp}-${Math.round(start * 10)}-${Math.round(end * 10)}.json`);
      opts.onStage?.('face', 0);
      const faceData = await detectFacesForClip({
        videoPath: sourcePath,
        start,
        duration,
        outFile: faceFile,
        signal: opts.signal,
        onProgress: (pct) => opts.onStage?.('face', pct),
      });
      if (faceData) {
        cropPath = computeCropPath({
          srcW,
          srcH,
          aspect: params.aspect,
          duration,
          reframe: 'auto',
          faceData,
          edit: opts.edit,
        });
        tracking = cropPath.tracking;
      }
    } catch (err) {
      if ((err as Error)?.message === 'ABORTED' || opts.signal?.aborted) throw new Error('ABORTED');
      log('warn', 'render', 'Face tracking failed, using centered crop', err);
    }
  }
  const cw = cropPath.cropW;
  const ch = cropPath.cropH;
  const centerX = (srcW - cw) / 2;
  const centerY = (srcH - ch) / 2;
  let cropFilter: string;
  if (tracking) {
    const xExpr = buildCropExpr(cropPath.keyframes, 'x');
    const yExpr = buildCropExpr(cropPath.keyframes, 'y');
    const xs = cropPath.keyframes.map((k) => k.x);
    const ys = cropPath.keyframes.map((k) => k.y);
    const xStatic = Math.max(...xs) - Math.min(...xs) < 0.75;
    const yStatic = Math.max(...ys) - Math.min(...ys) < 0.75;
    const xPart = xStatic ? xExpr : `'${xExpr}'`;
    const yPart = yStatic ? yExpr : `'${yExpr}'`;
    cropFilter = `crop=w=${cw}:h=${ch}:x=${xPart}:y=${yPart}`;
  } else {
    cropFilter = `crop=w=${cw}:h=${ch}:x=${Math.round(centerX)}:y=${Math.round(centerY)}`;
  }

  const filters: string[] = [cropFilter, `scale=${outW}:${outH}:flags=lanczos`, 'setsar=1'];
  if (params.effects.zoom && duration > 1) {
    const totalFrames = Math.max(1, Math.round(duration * srcFps));
    const zoomRange = 0.045;
    filters.push(
      `zoompan=z='min(1+${zoomRange}*on/${totalFrames},${1 + zoomRange})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${outW}x${outH}:fps=${Number(srcFps.toFixed(3))}`,
    );
  }
  if (params.effects.vignette) filters.push('vignette=angle=PI/5');
  if (useSubtitles) {
    filters.push(`subtitles=filename=${assRel}:fontsdir=../../fonts`);
  }
  if (params.effects.fade && duration > 1.2) {
    const fadeDur = 0.35;
    filters.push(`fade=t=in:st=0:d=${fadeDur},fade=t=out:st=${(duration - fadeDur).toFixed(3)}:d=${fadeDur}`);
  }
  filters.push('format=yuv420p');
  const filterChain = filters.join(',');

  const hw = await hwDetector.resolve(settings.hwAccel);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const tempOut = `${outputPath}.rendering.mp4`;
  const ext = path.extname(outputPath).toLowerCase();
  const muxerArgs = ext === '.mov' ? ['-movflags', '+faststart'] : ['-movflags', '+faststart', '-f', 'mp4'];

  const audioFilters: string[] = [];
  if (params.effects.fade && duration > 1.2 && hasAudio) {
    const fadeDur = 0.3;
    audioFilters.push(`afade=t=in:st=0:d=${fadeDur}`, `afade=t=out:st=${(duration - fadeDur).toFixed(3)}:d=${fadeDur}`);
  }

  const buildArgs = (encoderId: typeof hw.id): string[] => {
    const args: string[] = [
      '-y',
      '-ss',
      start.toFixed(3),
      '-i',
      sourcePath,
      '-t',
      duration.toFixed(3),
      '-vf',
      filterChain,
      ...encoderArgs(encoderId, outW, outH, srcFps, qualityForEncoder),
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
    ];
    if (audioFilters.length) args.push('-af', audioFilters.join(','));
    args.push('-movflags', '+faststart', '-max_muxing_queue_size', '2048', '-metadata', `title=${project.title}`, tempOut);
    return args;
  };

  const runOnce = async (encoderId: typeof hw.id): Promise<{ ok: boolean; aborted: boolean; stderr: string }> => {
    safeUnlink(tempOut);
    opts.onStage?.('render', 0);
    const res = await runFfmpegWithProgress({
      args: buildArgs(encoderId),
      duration,
      cwd: workspaceDir,
      signal: opts.signal,
      onProgress: (pct) => {
        opts.onProgress?.(pct);
        opts.onStage?.('render', pct);
      },
    });
    if (res.aborted) return { ok: false, aborted: true, stderr: res.stderr };
    const ok = res.code === 0 && fs.existsSync(tempOut) && fs.statSync(tempOut).size > 1000;
    return { ok, aborted: false, stderr: res.stderr || res.spawnError || '' };
  };

  let result = await runOnce(hw.id);
  let usedEncoder = hw.id;
  if (result.aborted) {
    safeUnlink(tempOut);
    throw new Error('ABORTED');
  }
  if (!result.ok && hw.id !== 'cpu') {
    log('warn', 'render', `Hardware encoder ${hw.encoder} failed, falling back to libx264`, result.stderr.slice(-500));
    result = await runOnce('cpu');
    usedEncoder = 'cpu';
    if (result.aborted) {
      safeUnlink(tempOut);
      throw new Error('ABORTED');
    }
  }
  if (!result.ok) {
    safeUnlink(tempOut);
    const detail = result.stderr.trim().split(/\r?\n/).slice(-3).join(' ');
    throw new Error(`FFMPEG_FAILED: ${detail || 'unknown error'}`);
  }
  if (fs.existsSync(outputPath)) {
    try {
      fs.rmSync(outputPath, { force: true });
    } catch {
      // ignore
    }
  }
  fs.renameSync(tempOut, outputPath);

  // Thumbnail
  let thumbOut: string | null = null;
  if (opts.thumbnailPath && !opts.previewHeight) {
    opts.onStage?.('thumbnail', 0);
    try {
      fs.mkdirSync(path.dirname(opts.thumbnailPath), { recursive: true });
      const thumbAt = Math.max(0.15, Math.min(duration * 0.25, duration - 0.4));
      const okThumb = await extractThumbnail(outputPath, opts.thumbnailPath, thumbAt, undefined, 480);
      if (okThumb) thumbOut = opts.thumbnailPath;
    } catch {
      thumbOut = null;
    }
  }

  const stat = fs.statSync(outputPath);
  const renderParams: RenderParams = {
    sourcePath,
    sourceWidth: srcW,
    sourceHeight: srcH,
    sourceFps: srcFps,
    start,
    end,
    aspect: params.aspect,
    quality: params.quality,
    style: params.style as ClipStyle,
    reframe: params.reframe,
    effects: { ...params.effects },
    subtitleStyle: { ...subtitleStyle },
    subtitlesEnabled: params.subtitlesEnabled,
    outputWidth: outW,
    outputHeight: outH,
    hasAudio,
    edit: opts.edit ?? null,
  };
  log('info', 'render', `Rendered ${path.basename(outputPath)} (${outW}x${outH}, encoder=${usedEncoder}, tracking=${tracking})`);
  return {
    outputPath,
    thumbnailPath: thumbOut,
    width: outW,
    height: outH,
    duration,
    sizeBytes: stat.size,
    captions: assResult.captions,
    subtitleStyle: { ...subtitleStyle },
    renderParams,
    tracking,
    srtPath,
  };
}

export function hashName(input: string): string {
  return crypto.createHash('sha1').update(input).digest('hex').slice(0, 12);
}

export function defaultAssName(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}
