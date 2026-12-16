import fs from 'node:fs';
import path from 'node:path';
import { even, fontUsesBoldFlag, rgbToAss } from '../../shared/catalog';
import { studioOutputDuration } from '../../shared/studio';
import type { ClipStudio, Settings, StudioOverlay } from '../../shared/types';
import { assFontSizeFactor, fontTextWidthEm } from '../font-metrics';
import { log } from '../logger';
import { roundedRectPath } from './subtitles';
import {
  encoderArgs,
  hwDetector,
  probeMedia,
  runFfmpegWithProgress,
} from '../media-tools';

export interface StudioRenderOptions {
  basePath: string;
  outputPath: string;
  studio: ClipStudio;
  width: number;
  height: number;
  quality: '720p' | '1080p' | 'original';
  title: string;
  workspaceDir: string;
  settings: Settings;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}

export interface StudioRenderResult {
  duration: number;
  sizeBytes: number;
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function assTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100 + 1e-6);
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(Math.min(99, cs)).padStart(2, '0')}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, '/')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/\r?\n/g, '\\N')
    .trim();
}

function atempoChain(speed: number): string {
  const parts: string[] = [];
  let remaining = clamp(speed, 0.25, 4);
  while (remaining > 2.0001) {
    parts.push('atempo=2');
    remaining /= 2;
  }
  while (remaining < 0.4999) {
    parts.push('atempo=0.5');
    remaining /= 0.5;
  }
  if (Math.abs(remaining - 1) > 0.001) parts.push(`atempo=${remaining.toFixed(4)}`);
  return parts.length ? `,${parts.join(',')}` : '';
}

function buildOverlayAss(overlays: StudioOverlay[], width: number, height: number): string {
  const scale = height / 1080;
  const styles: string[] = [
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  ];
  const events: string[] = [];
  overlays.forEach((overlay, index) => {
    const styleName = `O${index}`;
    const fontName = overlay.font.replace(/,/g, ' ').trim() || 'Montserrat ExtraBold';
    const cssFontSize = Math.max(8, overlay.fontSize * scale);
    const fontSize = Math.max(10, Math.round(cssFontSize * assFontSizeFactor(fontName)));
    const bold = fontUsesBoldFlag(fontName, overlay.bold) ? -1 : 0;
    const italic = overlay.italic ? -1 : 0;
    const primary = rgbToAss(overlay.color, 0);
    let outlineColour: string;
    let outlinePx: number;
    if (overlay.background) {
      outlineColour = rgbToAss(overlay.backgroundColor, 0);
      outlinePx = 0;
    } else {
      outlineColour = rgbToAss(overlay.outlineColor, 0);
      // CSS text-stroke is centered on glyph edges; ASS outlines grow outward.
      outlinePx = Math.round((overlay.outlineWidth * scale) / 2 * 2) / 2;
    }
    styles.push(
      `Style: ${styleName},${fontName},${fontSize},${primary},${primary},${outlineColour},&HFF000000,${bold},${italic},0,0,100,100,0,0,1,${outlinePx},0,5,0,0,0,1`,
    );
    const rawText = overlay.uppercase ? overlay.text.toLocaleUpperCase() : overlay.text;
    const text = escapeAssText(rawText);
    if (!text) return;
    const px = (clamp(overlay.x, 0, 100) / 100) * width;
    const py = (clamp(overlay.y, 0, 100) / 100) * height;
    if (overlay.background) {
      // Rounded background box mirrors the preview's CSS pill.
      const padX = cssFontSize * 0.32;
      const padY = cssFontSize * 0.14;
      const boxW = fontTextWidthEm(fontName, rawText) * cssFontSize + 2 * padX;
      const boxH = cssFontSize * 1.15 + 2 * padY;
      const radius = Math.max(4 * scale, cssFontSize * 0.2);
      const alpha = Math.round((1 - clamp(overlay.backgroundOpacity, 0, 100) / 100) * 255)
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
      const bgHex = rgbToAss(overlay.backgroundColor, 0).slice(-6);
      const path = roundedRectPath(boxW, boxH, radius);
      events.push(
        `Dialogue: 0,${assTime(overlay.start)},${assTime(overlay.end)},${styleName},,0,0,0,,` +
          `{\\an7\\pos(${(px - boxW / 2).toFixed(1)},${(py - boxH / 2).toFixed(1)})\\p1\\bord0\\shad0\\1c&H${bgHex}&\\1a&H${alpha}&}${path}`,
      );
    }
    events.push(
      `Dialogue: ${overlay.background ? 1 : 0},${assTime(overlay.start)},${assTime(overlay.end)},${styleName},,0,0,0,,{\\an5\\pos(${px.toFixed(1)},${py.toFixed(1)})}${text}`,
    );
  });
  const sections = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    ...styles,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ];
  return sections.join('\n');
}

function buildVideoAdjustments(studio: ClipStudio, outDuration: number): string[] {
  const adj = studio.adjustments;
  let brightness = adj.brightness;
  let contrast = adj.contrast;
  let saturation = adj.saturation;
  const extra: string[] = [];
  switch (adj.preset) {
    case 'vivid':
      saturation *= 1.28;
      contrast *= 1.06;
      break;
    case 'cinematic':
      contrast *= 1.08;
      saturation *= 0.9;
      brightness -= 0.02;
      break;
    case 'warm':
      extra.push('colorbalance=rs=0.08:gs=0.02:bs=-0.08');
      break;
    case 'cool':
      extra.push('colorbalance=rs=-0.08:gs=0.01:bs=0.08');
      break;
    case 'mono':
      saturation = 0;
      break;
    case 'vintage':
      extra.push('curves=preset=vintage');
      saturation *= 0.85;
      break;
    case 'dreamy':
      brightness += 0.03;
      saturation *= 1.1;
      contrast *= 0.96;
      extra.push('gblur=sigma=1.2:steps=1');
      break;
    default:
      break;
  }
  brightness = clamp(brightness, -0.5, 0.5);
  contrast = clamp(contrast, 0.5, 2);
  saturation = clamp(saturation, 0, 2.5);
  const filters: string[] = [];
  if (Math.abs(brightness) > 0.001 || Math.abs(contrast - 1) > 0.001 || Math.abs(saturation - 1) > 0.001) {
    filters.push(
      `eq=brightness=${brightness.toFixed(3)}:contrast=${contrast.toFixed(3)}:saturation=${saturation.toFixed(3)}`,
    );
  }
  filters.push(...extra);
  if (adj.flipH) filters.push('hflip');
  if (adj.flipV) filters.push('vflip');
  if (adj.vignette) filters.push('vignette=angle=PI/5');
  if (adj.fade && outDuration > 1.2) {
    const fadeDur = 0.35;
    filters.push(`fade=t=in:st=0:d=${fadeDur}`);
    filters.push(`fade=t=out:st=${(outDuration - fadeDur).toFixed(3)}:d=${fadeDur}`);
  }
  return filters;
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
 * Renders a CapCut-style timeline edit (segments with trim/speed/volume,
 * text overlays, music, filters) on top of the untouched base clip.
 */
export async function renderStudio(opts: StudioRenderOptions): Promise<StudioRenderResult> {
  const { studio, basePath, outputPath, settings, workspaceDir } = opts;
  if (!fs.existsSync(basePath)) throw new Error('STUDIO_BASE_MISSING');
  if (!studio.segments.length) throw new Error('STUDIO_EMPTY');

  const info = await probeMedia(basePath, opts.signal);
  const fps = clamp(info.fps > 0 ? info.fps : 30, 1, 120);
  const outW = even(opts.width || info.width);
  const outH = even(opts.height || info.height);
  const outDuration = Math.max(0.2, studioOutputDuration(studio));
  const qualityForEncoder = opts.quality === '720p' ? '720p' : opts.quality === 'original' ? 'original' : '1080p';

  const parts: string[] = [];
  const videoLabels: string[] = [];
  const audioLabels: string[] = [];
  const hasBaseAudio = info.hasAudio;
  const hasTracks = studio.segments.length;

  studio.segments.forEach((segment, index) => {
    const start = clamp(segment.start, 0, info.duration);
    const end = clamp(segment.end, 0, info.duration);
    const dur = Math.max(0.04, end - start);
    const speed = clamp(segment.speed, 0.25, 4);
    parts.push(
      `[0:v]trim=start=${start.toFixed(3)}:end=${(start + dur).toFixed(3)},setpts=(PTS-STARTPTS)/${speed.toFixed(4)},fps=${fps.toFixed(3)},scale=${outW}:${outH}:flags=lanczos,setsar=1[v${index}]`,
    );
    videoLabels.push(`[v${index}]`);
    if (hasBaseAudio) {
      parts.push(
        `[0:a]atrim=start=${start.toFixed(3)}:end=${(start + dur).toFixed(3)},asetpts=PTS-STARTPTS${atempoChain(speed)},volume=${clamp(segment.volume, 0, 2).toFixed(3)}[a${index}]`,
      );
      audioLabels.push(`[a${index}]`);
    }
  });

  parts.push(`${videoLabels.join('')}concat=n=${hasTracks}:v=1:a=0[vcat]`);

  const videoFilters = buildVideoAdjustments(studio, outDuration);
  let overlayFile: string | null = null;
  const validOverlays = studio.overlays.filter(
    (overlay) => overlay.text.trim() && overlay.end > overlay.start && overlay.start < outDuration,
  );
  if (validOverlays.length) {
    const dir = path.join(workspaceDir, 'studio', 'overlays');
    fs.mkdirSync(dir, { recursive: true });
    overlayFile = path.join(dir, `overlay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.ass`);
    const ass = buildOverlayAss(validOverlays, outW, outH);
    fs.writeFileSync(overlayFile, ass, 'utf8');
    const rel = path.relative(workspaceDir, overlayFile).replace(/\\/g, '/');
    videoFilters.push(`subtitles=filename=${rel}:fontsdir=../../fonts`);
  }
  videoFilters.push('format=yuv420p');
  parts.push(`[vcat]${videoFilters.join(',')}[vout]`);

  const musicPath =
    studio.audio.musicPath && fs.existsSync(studio.audio.musicPath) ? studio.audio.musicPath : null;
  if (studio.audio.musicPath && !musicPath) {
    log('warn', 'studio', `Music file missing, ignoring: ${studio.audio.musicPath}`);
  }

  if (hasBaseAudio) {
    parts.push(`${audioLabels.join('')}concat=n=${hasTracks}:v=0:a=1[acat]`);
    const masterVolume = studio.audio.muted ? 0 : clamp(studio.audio.originalVolume, 0, 2);
    parts.push(`[acat]volume=${masterVolume.toFixed(3)}[aorig]`);
  }

  let hasAudioOut = false;
  if (musicPath) {
    parts.push(
      `[1:a]atrim=start=0:end=${outDuration.toFixed(3)},asetpts=PTS-STARTPTS,volume=${clamp(studio.audio.musicVolume, 0, 1).toFixed(3)}[amus]`,
    );
    if (hasBaseAudio) {
      parts.push(`[aorig][amus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`);
    } else {
      parts.push(`[amus]anull[aout]`);
    }
    hasAudioOut = true;
  } else if (hasBaseAudio) {
    parts.push(`[aorig]anull[aout]`);
    hasAudioOut = true;
  }

  const filterComplex = parts.join(';');
  log('debug', 'studio', `Filter graph: ${filterComplex.slice(0, 500)}${filterComplex.length > 500 ? '…' : ''}`);

  const tempOut = `${outputPath}.studio-rendering.mp4`;
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const hw = await hwDetector.resolve(settings.hwAccel);

  const buildArgs = (encoderId: typeof hw.id): string[] => {
    const args: string[] = ['-y', '-i', basePath];
    if (musicPath) {
      if (studio.audio.musicLoop) args.push('-stream_loop', '-1');
      if (studio.audio.musicStart > 0) args.push('-ss', studio.audio.musicStart.toFixed(3));
      args.push('-i', musicPath);
    }
    args.push('-filter_complex', filterComplex, '-map', '[vout]');
    if (hasAudioOut) args.push('-map', '[aout]');
    args.push(...encoderArgs(encoderId, outW, outH, fps, qualityForEncoder));
    if (hasAudioOut) {
      args.push('-c:a', 'aac', '-b:a', '192k', '-ar', '48000');
    }
    args.push(
      '-t',
      outDuration.toFixed(3),
      '-movflags',
      '+faststart',
      '-max_muxing_queue_size',
      '2048',
      '-metadata',
      `title=${opts.title}`,
      tempOut,
    );
    return args;
  };

  const runOnce = async (encoderId: typeof hw.id): Promise<{ ok: boolean; aborted: boolean; stderr: string }> => {
    safeUnlink(tempOut);
    const res = await runFfmpegWithProgress({
      args: buildArgs(encoderId),
      duration: outDuration,
      cwd: workspaceDir,
      signal: opts.signal,
      onProgress: (pct) => opts.onProgress?.(pct),
    });
    if (res.aborted) return { ok: false, aborted: true, stderr: res.stderr };
    const ok = res.code === 0 && fs.existsSync(tempOut) && fs.statSync(tempOut).size > 1000;
    return { ok, aborted: false, stderr: res.stderr || res.spawnError || '' };
  };

  try {
    let result = await runOnce(hw.id);
    let usedEncoder = hw.id;
    if (result.aborted) {
      safeUnlink(tempOut);
      throw new Error('ABORTED');
    }
    if (!result.ok && hw.id !== 'cpu') {
      log('warn', 'studio', `Hardware encoder ${hw.encoder} failed, falling back to libx264`, result.stderr.slice(-500));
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
    const stat = fs.statSync(outputPath);
    log('info', 'studio', `Studio render done (${outW}x${outH}, ${outDuration.toFixed(2)}s, encoder=${usedEncoder})`);
    return { duration: outDuration, sizeBytes: stat.size, width: outW, height: outH };
  } finally {
    safeUnlink(tempOut);
    safeUnlink(overlayFile);
  }
}
