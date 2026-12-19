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
  MusicGenre,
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
  /** Resolved background music bed (path + relative level). */
  music?: { path: string; volume: number; genre: MusicGenre } | null;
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

/** Upper framing bound for AI punch-ins (medium → close → extreme close). */
const MAX_PUNCH_ZOOM = 1.45;
/** Vertical point kept stable while zooming, matching the reframed face anchor. */
const ZOOM_FOCUS_Y = 0.31;

/**
 * Build the FFmpeg zoompan expression: an optional subtle slow push-in plus
 * clean, permanent punch-in cuts. Returns to the medium shot (zoom 1) on
 * active-speaker switches so every new speaker starts on a fresh framing,
 * like the reference TikTok edits. No decaying pulses.
 */
function buildSmartZoomExpr(
  opts: {
    duration: number;
    fps: number;
    slowZoom: boolean;
    cuts?: MontageCut[];
    resets?: number[];
  },
): string | null {
  const frames = Math.max(1, Math.round(opts.duration * opts.fps));
  const baseAmount = opts.slowZoom ? 0.03 : 0;
  const events: { at: number; zoom: number }[] = [];
  for (const cut of opts.cuts ?? []) {
    if (cut.at > 0.05 && cut.at < opts.duration - 0.05) {
      events.push({ at: cut.at, zoom: clampZoom(cut.zoom) });
    }
  }
  for (const reset of opts.resets ?? []) {
    if (reset > 0.05 && reset < opts.duration - 0.05) {
      events.push({ at: reset, zoom: 1 });
    }
  }
  events.sort((a, b) => a.at - b.at);
  // A speaker switch and a punch-in landing together: start the new speaker
  // on the medium framing rather than keeping the previous close-up zoom.
  const merged: { at: number; zoom: number }[] = [];
  for (const event of events) {
    const prev = merged[merged.length - 1];
    if (prev && event.at - prev.at < 0.15) {
      if (event.zoom <= 1.001) merged[merged.length - 1] = event;
      continue;
    }
    merged.push(event);
  }
  if (baseAmount <= 0 && !merged.length) return null;

  const fps = Number(opts.fps.toFixed(3));
  let expression = `1+${baseAmount}*on/${frames}`;
  let previous = 1;
  for (const event of merged) {
    const delta = event.zoom - previous;
    previous = event.zoom;
    if (Math.abs(delta) > 0.004) {
      expression += `+(${delta.toFixed(3)})*gte(on/${fps},${event.at.toFixed(2)})`;
    }
  }
  return `min(max(${expression},1),${(MAX_PUNCH_ZOOM + 0.06).toFixed(2)})`;
}

function clampZoom(zoom: number): number {
  const n = Number(zoom);
  if (!Number.isFinite(n)) return 1.08;
  return Math.min(MAX_PUNCH_ZOOM, Math.max(1.02, n));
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
      // v2: includes mouth-motion scores for active-speaker framing.
      const faceFile = path.join(facesDir, `f3-${stamp}-${Math.round(start * 10)}-${Math.round(end * 10)}.json`);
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

  const montageIntensity = params.effects.montage ?? 'dynamic';
  const montageCuts = montageIntensity === 'off' ? [] : (montage?.cuts ?? []);
  let zoomExpr: string | null = null;
  if (duration > 1 && (params.effects.zoom || montageCuts.length > 0)) {
    zoomExpr = buildSmartZoomExpr({
      duration,
      fps: srcFps,
      slowZoom: params.effects.zoom,
      cuts: montageCuts,
      resets: cropPath.switches,
    });
    if (zoomExpr) {
      log('debug', 'render', `Smart montage: ${montageCuts.length} punch-in cuts, ${cropPath.switches.length} speaker switches, slowZoom=${params.effects.zoom}, intensity=${montageIntensity}, layout=${montage?.layout ?? 'single'}`);
    }
  }
  const zoomFilter = zoomExpr
    ? `zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*${ZOOM_FOCUS_Y}':d=1:s=${outW}x${outH}:fps=${Number(srcFps.toFixed(3))}`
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
    // One short accent on the first cut only: flashing on every punch-in
    // quickly looks like a strobing glitch.
    const cut = montageCuts[0];
    const from = Math.max(0, cut.at - 0.05);
    const to = Math.min(duration, cut.at + 0.09);
    tailFilters.push(
      `drawbox=x=0:y=0:w=iw:h=ih:color=white@0.5:t=fill:enable='between(t,${from.toFixed(2)},${to.toFixed(2)})'`,
    );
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
  const music = opts.music && fs.existsSync(opts.music.path) ? opts.music : null;
  const musicVolume = music ? Math.min(0.5, Math.max(0.02, music.volume)) : 0;
  let audioComplex: string | null = null;
  if (music) {
    // Loop the bed under the clip, fade it in/out and mix it low under the
    // original voice so speech stays intelligible.
    const fadeOutStart = Math.max(0.2, duration - 0.9);
    const bedChain = `volume=${musicVolume.toFixed(3)},afade=t=in:st=0:d=0.7,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=0.9`;
    if (hasAudio) {
      const voiceChain = audioFilters.length ? audioFilters.join(',') : 'anull';
      audioComplex = `[0:a]${voiceChain}[voice];[1:a]${bedChain}[bed];[voice][bed]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`;
    } else {
      audioComplex = `[1:a]${bedChain}[aout]`;
    }
  }

  const buildArgs = (encoderId: typeof hw.id): string[] => {
    const inputs: string[] = ['-y', '-ss', start.toFixed(3), '-i', sourcePath];
    if (music) inputs.push('-stream_loop', '-1', '-i', music.path);
    inputs.push('-t', duration.toFixed(3));

    let videoArgs: string[];
    let audioMap: string[];
    if (filterComplex) {
      const fc = audioComplex ? `${filterComplex};${audioComplex}` : filterComplex;
      videoArgs = ['-filter_complex', fc, '-map', '[vout]'];
      audioMap = audioComplex ? ['-map', '[aout]'] : ['-map', '0:a:0?'];
    } else if (audioComplex) {
      const fc = `[0:v]${filterChain}[vout];${audioComplex}`;
      videoArgs = ['-filter_complex', fc, '-map', '[vout]'];
      audioMap = ['-map', '[aout]'];
    } else {
      videoArgs = ['-vf', filterChain, '-map', '0:v:0'];
      audioMap = ['-map', '0:a:0?'];
    }

    const args: string[] = [
      ...inputs,
      ...videoArgs,
      ...encoderArgs(encoderId, outW, outH, srcFps, qualityForEncoder),
      ...audioMap,
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
    ];
    if (audioFilters.length && !music) args.push('-af', audioFilters.join(','));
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
    music: music ? { genre: music.genre, volume: musicVolume } : null,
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
