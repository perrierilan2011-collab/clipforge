import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { computeOutputSize, even } from '../../shared/catalog';
import { normalizeMontage } from '../../shared/montage';
import type {
  ClipEdit,
  ClipStyle,
  GenerationParams,
  MontageCut,
  MontageIntensity,
  PassageMontage,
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
  montage?: PassageMontage | null;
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

/**
 * Pick the moments where a punch-in feels natural: sentence starts, emphatic
 * words and a musical fallback cadence when the transcript is sparse.
 */
function buildPunchTimes(
  words: WordTiming[],
  start: number,
  end: number,
  intensity: MontageIntensity,
): number[] {
  const duration = Math.max(0.5, end - start);
  const local = words
    .filter((word) => word.end > start && word.start < end)
    .map((word) => ({
      text: word.word.trim(),
      start: Math.max(0, word.start - start),
      end: Math.min(duration, word.end - start),
    }))
    .sort((a, b) => a.start - b.start);

  const times: number[] = [];
  const push = (value: number) => {
    const time = Math.max(0.08, Math.min(duration - 0.35, value));
    if (times.every((existing) => Math.abs(existing - time) > 0.62)) times.push(time);
  };

  if (local.length) push(0.12);
  for (let index = 1; index < local.length; index++) {
    const previous = local[index - 1];
    const current = local[index];
    if (current.start - previous.end >= 0.34) push(current.start);
  }
  for (const word of local) {
    const letters = word.text.replace(/[^\p{L}\p{N}]/gu, '');
    const emphatic = /[!?]$/.test(word.text) || (letters.length >= 7 && /^[\p{Lu}\p{N}]/u.test(word.text));
    if (emphatic) push(word.start);
  }

  // Guarantee a minimum rhythm even when the transcript has very few pauses.
  const cadence = intensity === 'dynamic' ? 2.4 : 3.4;
  for (let time = 1.1; time < duration - 0.5; time += cadence) push(time);

  return times.slice(0, 16).sort((a, b) => a - b);
}

/**
 * Build the FFmpeg zoompan expression: an optional slow push-in plus decaying
 * zoom punches. The decay keeps the motion smooth instead of a hard jump cut.
 */
function buildSmartZoomExpr(
  opts: {
    duration: number;
    fps: number;
    slowZoom: boolean;
    montage: MontageIntensity;
    punchTimes: number[];
    cuts?: MontageCut[];
  },
): string | null {
  const frames = Math.max(1, Math.round(opts.duration * opts.fps));
  const baseAmount = opts.slowZoom ? 0.05 : 0;
  const pulseAmount =
    opts.montage === 'dynamic' ? 0.075 : opts.montage === 'soft' ? 0.042 : 0;
  const cuts = (opts.cuts ?? []).filter((cut) => cut.at > 0.05 && cut.at < opts.duration - 0.05);
  if (baseAmount <= 0 && pulseAmount <= 0 && !cuts.length) return null;

  const decay = opts.montage === 'dynamic' ? 0.24 : 0.34;
  const fps = Number(opts.fps.toFixed(3));
  let expression = `1+${baseAmount}*on/${frames}`;
  if (pulseAmount > 0) {
    for (const time of opts.punchTimes) {
      expression += `+${pulseAmount}*if(gte(on/${fps},${time.toFixed(2)}),exp(-(on/${fps}-${time.toFixed(2)})/${decay}),0)`;
    }
  }
  // AI plan cuts: hard zoom jumps (punch-ins) that stay until the next cut.
  if (cuts.length) {
    let previous = 1;
    for (const cut of cuts) {
      const target = Math.min(1.45, Math.max(1.02, cut.zoom));
      const delta = target - previous;
      previous = target;
      if (Math.abs(delta) > 0.005) {
        expression += `+(${delta.toFixed(3)})*gte(on/${fps},${cut.at.toFixed(2)})`;
      }
    }
  }
  return `min(max(${expression},1),1.5)`;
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

  const montage = opts.montage ? normalizeMontage(opts.montage, duration) : null;
  const splitLayout = montage?.layout === 'split-vertical';

  // Smart reframing
  const { cropW, cropH } = nativeCropSize(srcW, srcH, params.aspect);
  const manualEdit = !!opts.edit && (opts.edit.mode === 'manual' || Math.abs(opts.edit.zoom - 1) > 0.001 || Math.abs(opts.edit.offsetX) > 0.001 || Math.abs(opts.edit.offsetY) > 0.001);
  const needsCrop = !(cropW >= srcW - 2 && cropH >= srcH - 2) || manualEdit;
  let cropPath = computeCropPath({ srcW, srcH, aspect: params.aspect, duration, reframe: 'center', faceData: null, edit: opts.edit });
  let tracking = false;
  if (!splitLayout && needsCrop && params.reframe === 'auto' && opts.edit?.mode !== 'manual') {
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

  const montageCuts = montage?.cuts ?? [];
  const montageIntensity = params.effects.montage ?? 'dynamic';
  let zoomExpr: string | null = null;
  if (duration > 1 && (params.effects.zoom || montageIntensity !== 'off' || montageCuts.length > 0)) {
    const punchTimes = montageIntensity === 'off' ? [] : buildPunchTimes(opts.words, start, end, montageIntensity);
    zoomExpr = buildSmartZoomExpr({
      duration,
      fps: srcFps,
      slowZoom: params.effects.zoom,
      montage: montageIntensity,
      punchTimes,
      cuts: montageCuts,
    });
    if (zoomExpr) {
      log('debug', 'render', `Smart montage: ${punchTimes.length} punch-ins, ${montageCuts.length} AI cuts, intensity=${montageIntensity}, layout=${montage?.layout ?? 'single'}`);
    }
  }
  const zoomFilter = zoomExpr
    ? `zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${outW}x${outH}:fps=${Number(srcFps.toFixed(3))}`
    : null;

  const tailFilters: string[] = [];
  if (params.effects.vignette) tailFilters.push('vignette=angle=PI/5');
  if (useSubtitles) {
    tailFilters.push(`subtitles=filename=${assRel}:fontsdir=../../fonts`);
  }
  const wantsFade = (params.effects.fade || montage?.transition === 'fade') && duration > 1.2;
  if (wantsFade) {
    const fadeDur = montage?.transition === 'fade' ? 0.28 : 0.35;
    tailFilters.push(`fade=t=in:st=0:d=${fadeDur},fade=t=out:st=${(duration - fadeDur).toFixed(3)}:d=${fadeDur}`);
  }
  if (montage?.transition === 'flash' && montageCuts.length) {
    for (const cut of montageCuts) {
      const from = Math.max(0, cut.at - 0.05);
      const to = Math.min(duration, cut.at + 0.09);
      tailFilters.push(
        `drawbox=x=0:y=0:w=iw:h=ih:color=white@0.5:t=fill:enable='between(t,${from.toFixed(2)},${to.toFixed(2)})'`,
      );
    }
  }
  tailFilters.push('format=yuv420p');

  let filterChain = '';
  let filterComplex: string | null = null;
  if (splitLayout) {
    // Split-screen vertical: left half of the frame on top, right half below.
    const tileW = outW;
    const tileH = Math.max(2, Math.floor(outH / 4) * 2);
    const stackH = tileH * 2;
    const cover = `scale=${tileW}:${tileH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${tileW}:${tileH},setsar=1`;
    const post = [zoomFilter, ...(stackH === outH ? [] : [`scale=${outW}:${outH}:flags=lanczos`]), ...tailFilters].filter(Boolean).join(',');
    filterComplex = [
      `[0:v]split=2[sl][sr]`,
      `[sl]crop=iw/2:ih:0:0,${cover}[st]`,
      `[sr]crop=iw/2:ih:iw/2:0,${cover}[sb]`,
      `[st][sb]vstack=inputs=2[vst]`,
      `[vst]${post}[vout]`,
    ].join(';');
  } else {
    const filters: string[] = [cropFilter, `scale=${outW}:${outH}:flags=lanczos`, 'setsar=1'];
    if (zoomFilter) filters.push(zoomFilter);
    filters.push(...tailFilters);
    filterChain = filters.join(',');
  }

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
    const videoArgs: string[] = filterComplex
      ? ['-filter_complex', filterComplex, '-map', '[vout]']
      : ['-vf', filterChain, '-map', '0:v:0'];
    const args: string[] = [
      '-y',
      '-ss',
      start.toFixed(3),
      '-i',
      sourcePath,
      '-t',
      duration.toFixed(3),
      ...videoArgs,
      ...encoderArgs(encoderId, outW, outH, srcFps, qualityForEncoder),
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
    montage: montage ?? null,
  };
  log('info', 'render', `Rendered ${path.basename(outputPath)} (${outW}x${outH}, encoder=${usedEncoder}, tracking=${tracking}, layout=${montage?.layout ?? 'single'})`);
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
