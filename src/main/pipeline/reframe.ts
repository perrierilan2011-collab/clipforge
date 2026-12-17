import fs from 'node:fs';
import path from 'node:path';
import { aspectValue, even } from '../../shared/catalog';
import type { AspectRatio, ClipEdit, CropKeyframe } from '../../shared/types';
import { getPaths } from '../paths';
import { log } from '../logger';
import { runProcess } from '../media-tools';

export interface FaceData {
  width: number;
  height: number;
  fps: number;
  detector?: string;
  points: { t: number; faces: number[][] }[];
}

export async function detectFacesForClip(opts: {
  videoPath: string;
  start: number;
  duration: number;
  outFile: string;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}): Promise<FaceData | null> {
  const p = getPaths();
  if (!fs.existsSync(p.python)) return null;
  const script = path.join(p.pyScripts, 'detect_faces.py');
  if (!fs.existsSync(script)) return null;
  try {
    if (fs.existsSync(opts.outFile)) {
      const cached = JSON.parse(fs.readFileSync(opts.outFile, 'utf8')) as FaceData;
      if (Array.isArray(cached.points)) return cached;
    }
  } catch {
    // recalculate
  }
  fs.mkdirSync(path.dirname(opts.outFile), { recursive: true });
  const res = await runProcess({
    cmd: p.python,
    args: [
      '-u',
      script,
      '--video',
      opts.videoPath,
      '--start',
      String(opts.start),
      '--duration',
      String(opts.duration),
      '--out',
      opts.outFile,
      '--model',
      p.yunetModel,
    ],
    env: { PYTHONIOENCODING: 'utf-8' },
    signal: opts.signal,
    timeoutMs: 10 * 60 * 1000,
    onStdoutLine: (line) => {
      const m = /^PROGRESS\s+(\d+)/.exec(line.trim());
      if (m) opts.onProgress?.(Number(m[1]));
    },
  });
  if (res.aborted) throw new Error('ABORTED');
  if (res.code !== 0) {
    log('warn', 'reframe', 'Face detection failed', (res.stderr || res.spawnError || '').slice(-400));
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(opts.outFile, 'utf8')) as FaceData;
  } catch (err) {
    log('warn', 'reframe', 'Could not parse face data', err);
    return null;
  }
}

export function nativeCropSize(srcW: number, srcH: number, aspect: AspectRatio): { cropW: number; cropH: number } {
  const ratio = aspectValue(aspect);
  const srcRatio = srcW / srcH;
  let cropW: number;
  let cropH: number;
  if (srcRatio > ratio) {
    cropH = even(srcH);
    cropW = even(cropH * ratio);
  } else {
    cropW = even(srcW);
    cropH = even(cropW / ratio);
  }
  cropW = Math.min(cropW, Math.max(2, even(srcW)));
  cropH = Math.min(cropH, Math.max(2, even(srcH)));
  return { cropW, cropH };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export interface CropPath {
  cropW: number;
  cropH: number;
  keyframes: CropKeyframe[];
  tracking: boolean;
}

export function computeCropPath(opts: {
  srcW: number;
  srcH: number;
  aspect: AspectRatio;
  duration: number;
  reframe: 'auto' | 'center';
  faceData: FaceData | null;
  edit?: ClipEdit | null;
}): CropPath {
  const { srcW, srcH, aspect, duration } = opts;
  const native = nativeCropSize(srcW, srcH, aspect);
  const zoom = clamp(opts.edit?.zoom ?? 1, 1, 3);
  const cropW = Math.max(2, even(native.cropW / zoom));
  const cropH = Math.max(2, even(native.cropH / zoom));
  const offsetX = clamp(opts.edit?.offsetX ?? 0, -1, 1);
  const offsetY = clamp(opts.edit?.offsetY ?? 0, -1, 1);
  const maxX = Math.max(0, srcW - cropW);
  const maxY = Math.max(0, srcH - cropH);
  const centerX = maxX * (0.5 + 0.5 * offsetX);
  const centerY = maxY * (0.5 + 0.5 * offsetY);
  const stationary = (): CropPath => ({
    cropW,
    cropH,
    tracking: false,
    keyframes: [
      { t: 0, x: centerX, y: centerY, w: cropW, h: cropH },
      { t: Math.max(0.1, duration), x: centerX, y: centerY, w: cropW, h: cropH },
    ],
  });

  const noCropNeeded = cropW >= srcW - 2 && cropH >= srcH - 2;
  const manual = opts.edit?.mode === 'manual';
  if (noCropNeeded || manual || opts.reframe === 'center' || !opts.faceData?.points?.length) {
    return stationary();
  }

  const points = [...opts.faceData.points].sort((a, b) => a.t - b.t);
  const xs: { t: number; x: number }[] = [];
  const ys: { t: number; x: number }[] = [];
  let prevCx: number | null = null;
  let prevCy: number | null = null;
  let smoothX = centerX;
  let smoothY = centerY;
  let sawFace = false;

  for (const pt of points) {
    const faces = (pt.faces ?? []).filter((f) => {
      const [, , w, h, score = 0.8] = f;
      return w >= 0.015 && h >= 0.015 && w <= 0.95 && h <= 0.95 && score >= 0.4;
    });
    const maxSpeak = faces.reduce((max, f) => Math.max(max, Number(f[5] ?? 0)), 0);
    let chosen: number[] | null = null;
    let bestScore = -Infinity;
    for (const f of faces) {
      const [cx, cy, w, h, score = 0.8] = f;
      const speak = Number(f[5] ?? 0);
      const area = w * h;
      // Active-speaker hint: boost the face whose mouth moves the most in the
      // current sample, so the crop follows the person actually talking.
      const relSpeak = maxSpeak > 0.03 ? clamp(speak / maxSpeak, 0, 1) : 0;
      let s = area * Math.sqrt(score) * (1 + 1.4 * relSpeak);
      if (prevCx !== null && prevCy !== null) {
        const dist = Math.hypot(cx - prevCx, cy - prevCy);
        s *= 1 - Math.min(0.55, dist * 1.4);
      }
      if (s > bestScore) {
        bestScore = s;
        chosen = f;
      }
    }
    let targetCx: number = prevCx ?? 0.5;
    let targetCy: number = prevCy ?? 0.42;
    if (chosen) {
      sawFace = true;
      targetCx = chosen[0];
      targetCy = chosen[1];
      prevCx = targetCx;
      prevCy = targetCy;
    }
    let tx = clamp(targetCx * srcW - cropW / 2 + (offsetX * maxX) / 2, 0, maxX);
    let ty = clamp(targetCy * srcH - cropH * 0.42 + (offsetY * maxY) / 2, 0, maxY);
    if (cropH >= srcH - 2) ty = 0;
    if (cropW >= srcW - 2) tx = 0;
    // Exponential smoothing with a small dead band to avoid jitter
    const deadX = cropW * 0.02;
    const deadY = cropH * 0.02;
    if (Math.abs(tx - smoothX) < deadX) tx = smoothX;
    if (Math.abs(ty - smoothY) < deadY) ty = smoothY;
    smoothX = smoothX + (tx - smoothX) * 0.3;
    smoothY = smoothY + (ty - smoothY) * 0.3;
    xs.push({ t: pt.t, x: smoothX });
    ys.push({ t: pt.t, x: smoothY });
  }

  if (!sawFace) return stationary();

  // Gaussian-like smoothing over neighbouring samples
  const smoothSeries = (arr: { t: number; x: number }[]): { t: number; x: number }[] => {
    const weights = [1, 2, 3, 2, 1];
    return arr.map((item, i) => {
      let sum = 0;
      let wsum = 0;
      for (let k = -2; k <= 2; k++) {
        const j = i + k;
        if (j < 0 || j >= arr.length) continue;
        // do not blend across long time gaps
        if (Math.abs(arr[j].t - item.t) > 1.6) continue;
        const w = weights[k + 2];
        sum += arr[j].x * w;
        wsum += w;
      }
      return { t: item.t, x: wsum > 0 ? sum / wsum : item.x };
    });
  };
  const xsS = smoothSeries(xs);
  const ysS = smoothSeries(ys);

  const keyframes: CropKeyframe[] = [];
  const pushKf = (t: number, x: number, y: number) => {
    const clampedX = clamp(x, 0, srcW - cropW);
    const clampedY = clamp(y, 0, srcH - cropH);
    const last = keyframes[keyframes.length - 1];
    if (last && Math.abs(last.x - clampedX) < 0.8 && Math.abs(last.y - clampedY) < 0.8) return;
    keyframes.push({ t, x: clampedX, y: clampedY, w: cropW, h: cropH });
  };
  const first = xsS[0];
  const last = xsS[xsS.length - 1];
  if (first.t > 0.05) {
    keyframes.push({ t: 0, x: clamp(first.x, 0, srcW - cropW), y: clamp(ysS[0].x, 0, srcH - cropH), w: cropW, h: cropH });
  }
  for (let i = 0; i < xsS.length; i++) {
    pushKf(xsS[i].t, xsS[i].x, ysS[i].x);
  }
  if (last.t < duration - 0.05) {
    keyframes.push({ t: duration, x: clamp(last.x, 0, srcW - cropW), y: clamp(ysS[ysS.length - 1].x, 0, srcH - cropH), w: cropW, h: cropH });
  }
  if (!keyframes.length) return stationary();
  if (keyframes.length === 1) {
    keyframes.push({ ...keyframes[0], t: duration });
  }
  // Limit expression complexity
  const MAX_KF = 120;
  let finalKfs = keyframes;
  if (keyframes.length > MAX_KF) {
    finalKfs = [];
    for (let i = 0; i < MAX_KF; i++) {
      finalKfs.push(keyframes[Math.round((i * (keyframes.length - 1)) / (MAX_KF - 1))]);
    }
  }
  const moved = finalKfs.some((k) => Math.abs(k.x - centerX) > 1 || Math.abs(k.y - centerY) > 1);
  return { cropW, cropH, keyframes: finalKfs, tracking: moved };
}

export function buildCropExpr(keyframes: CropKeyframe[], field: 'x' | 'y'): string {
  const vals = keyframes.map((k) => ({ t: Math.max(0, k.t), v: k[field] }));
  if (!vals.length) return '0';
  const min = Math.min(...vals.map((v) => v.v));
  const max = Math.max(...vals.map((v) => v.v));
  if (max - min < 0.75) {
    return (vals[0].v).toFixed(1);
  }
  let expr = vals[vals.length - 1].v.toFixed(1);
  for (let i = vals.length - 2; i >= 0; i--) {
    const a = vals[i];
    const b = vals[i + 1];
    const dt = b.t - a.t;
    if (dt <= 0.001) continue;
    const slope = (b.v - a.v) / dt;
    const seg = `${a.v.toFixed(1)}+(${slope.toFixed(2)})*(t-${a.t.toFixed(2)})`;
    expr = `if(lt(t,${b.t.toFixed(2)}),${seg},${expr})`;
  }
  return expr;
}
