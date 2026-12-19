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
  /** Relative times (s) where the framing cuts to the next active speaker. */
  switches: number[];
}

/** Face centre (bbox) anchor in the reframed shot, like the reference TikToks. */
const FACE_ANCHOR_Y = 0.31;

interface FaceCandidate {
  cx: number;
  cy: number;
  w: number;
  h: number;
  score: number;
  speak: number;
}

interface TrackSample {
  t: number;
  pi: number;
  face: FaceCandidate;
}

interface FaceTrack {
  id: number;
  lastCx: number;
  lastCy: number;
  lastW: number;
  lastH: number;
  lastT: number;
  weight: number;
  samples: TrackSample[];
}

interface TrackPoint {
  t: number;
  faces: FaceCandidate[];
}

interface CropFrame {
  t: number;
  x: number;
  y: number;
  /** Keep this keyframe when thinning (jump-cut boundaries). */
  keep?: boolean;
  /** Second keyframe of a hard cut at the same timestamp as the previous one. */
  jump?: boolean;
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
    switches: [],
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

  const parsedPoints: TrackPoint[] = [...opts.faceData.points]
    .filter((p) => Number.isFinite(p?.t) && Array.isArray(p.faces))
    .sort((a, b) => a.t - b.t)
    .map((p) => {
      const faces: FaceCandidate[] = [];
      for (const raw of p.faces) {
        if (!Array.isArray(raw)) continue;
        const cx = Number(raw[0]);
        const cy = Number(raw[1]);
        const w = Number(raw[2]);
        const h = Number(raw[3]);
        const score = Number(raw[4] ?? 0.8);
        const speak = Number(raw[5] ?? 0);
        if (
          !Number.isFinite(cx) ||
          !Number.isFinite(cy) ||
          !Number.isFinite(w) ||
          !Number.isFinite(h) ||
          w < 0.015 ||
          h < 0.015 ||
          w > 0.95 ||
          h > 0.95 ||
          score < 0.4
        ) {
          continue;
        }
        faces.push({
          cx: clamp(cx, 0, 1),
          cy: clamp(cy, 0, 1),
          w,
          h,
          score,
          speak: Number.isFinite(speak) ? clamp(speak, 0, 1) : 0,
        });
      }
      faces.sort((a, b) => b.w * b.h - a.w * a.h);
      return { t: Math.max(0, p.t), faces };
    });
  if (!parsedPoints.length) return stationary();

  // Associate detections across samples into stable speaker tracks.
  const tracks: FaceTrack[] = [];
  const facesByPoint: Map<number, FaceCandidate>[] = parsedPoints.map(() => new Map());
  parsedPoints.forEach((pt, pi) => {
    const claimed = new Set<number>();
    for (const face of pt.faces) {
      let best: FaceTrack | null = null;
      let bestScore = Infinity;
      for (const track of tracks) {
        if (claimed.has(track.id)) continue;
        if (pt.t - track.lastT > 6) continue;
        const avgW = Math.max(0.03, (face.w + track.lastW) / 2);
        const avgH = Math.max(0.03, (face.h + track.lastH) / 2);
        const dx = Math.abs(face.cx - track.lastCx) / (avgW * 1.6);
        const dy = Math.abs(face.cy - track.lastCy) / (avgH * 1.4);
        const sizeRatio =
          Math.max(face.w, track.lastW) / Math.max(0.015, Math.min(face.w, track.lastW));
        if (dx > 1.5 || dy > 1.5 || sizeRatio > 2.4) continue;
        const score = dx + dy + (sizeRatio - 1) * 0.6;
        if (score < bestScore) {
          bestScore = score;
          best = track;
        }
      }
      if (best) {
        claimed.add(best.id);
        best.samples.push({ t: pt.t, pi, face });
        best.lastCx = face.cx;
        best.lastCy = face.cy;
        best.lastW = face.w;
        best.lastH = face.h;
        best.lastT = pt.t;
        best.weight += face.w * face.h;
        facesByPoint[pi].set(best.id, face);
      } else {
        const track: FaceTrack = {
          id: tracks.length,
          lastCx: face.cx,
          lastCy: face.cy,
          lastW: face.w,
          lastH: face.h,
          lastT: pt.t,
          weight: face.w * face.h,
          samples: [{ t: pt.t, pi, face }],
        };
        claimed.add(track.id);
        tracks.push(track);
        facesByPoint[pi].set(track.id, face);
      }
    }
  });
  if (!tracks.length) return stationary();

  // Ignore tiny spurious detections: keep the dominant speaker tracks only.
  const ranked = [...tracks].sort((a, b) => b.weight - a.weight);
  const topWeight = ranked[0]?.weight ?? 0;
  const mainTracks = ranked.filter((track, index) => index < 4 && (index === 0 || track.weight >= topWeight * 0.15));
  if (!mainTracks.length) return stationary();

  const n = parsedPoints.length;
  const diffs: number[] = [];
  for (let i = 1; i < n; i++) diffs.push(parsedPoints[i].t - parsedPoints[i - 1].t);
  diffs.sort((a, b) => a - b);
  const medianDt = diffs.length ? diffs[Math.floor(diffs.length / 2)] : 0.5;
  const stepDt = Math.max(0.18, Math.min(1.2, medianDt || 0.5));

  // Active speaker labelling: mouth-motion scores smoothed over neighbouring
  // samples, switched only after a clear, sustained advantage (hysteresis).
  const labels: number[] = new Array(n);
  if (mainTracks.length === 1) {
    labels.fill(mainTracks[0].id);
  } else {
    const smooth = new Map<number, (number | null)[]>();
    for (const track of mainTracks) {
      const raw: (number | null)[] = parsedPoints.map(
        (_, pi) => facesByPoint[pi].get(track.id)?.speak ?? null,
      );
      const values: (number | null)[] = raw.map((_, i) => {
        let sum = 0;
        let weightSum = 0;
        for (let k = -1; k <= 1; k++) {
          const j = i + k;
          if (j < 0 || j >= n) continue;
          const v = raw[j];
          if (v === null) continue;
          const wgt = 2 - Math.abs(k);
          sum += v * wgt;
          weightSum += wgt;
        }
        return weightSum > 0 ? sum / weightSum : null;
      });
      smooth.set(track.id, values);
    }

    const holdSamples = Math.max(2, Math.round(0.55 / stepDt));
    // Seed the framing on whoever is speaking at the start (otherwise fall back
    // to the dominant face); avoids a pointless cut in the first second.
    let active = mainTracks[0].id;
    let bestInitial = -1;
    for (const track of mainTracks) {
      const vals = smooth.get(track.id) ?? [];
      let sum = 0;
      let count = 0;
      for (let i = 0; i < Math.min(n, 4); i++) {
        const val = vals[i];
        if (val !== null && val !== undefined) {
          sum += val;
          count += 1;
        }
      }
      const avg = count ? sum / count : 0;
      if (avg > bestInitial + 0.03) {
        bestInitial = avg;
        active = track.id;
      }
    }
    let pending: number | null = null;
    let pendingStart = -1;
    let pendingCount = 0;
    for (let i = 0; i < n; i++) {
      let bestId: number | null = null;
      let bestVal = -1;
      for (const track of mainTracks) {
        const val = smooth.get(track.id)?.[i];
        if (val !== null && val !== undefined && val > bestVal) {
          bestVal = val;
          bestId = track.id;
        }
      }
      const activeVal = smooth.get(active)?.[i] ?? 0;
      if (bestId !== null && bestId !== active && bestVal >= 0.12) {
        const clear = bestVal >= 0.16 && bestVal > activeVal * 1.25 + 0.04;
        if (clear) {
          if (pending === bestId) pendingCount += 1;
          else {
            pending = bestId;
            pendingStart = i;
            pendingCount = 1;
          }
          if (pendingCount >= holdSamples) {
            active = bestId;
            for (let k = pendingStart; k < i; k++) labels[k] = active;
            pending = null;
            pendingStart = -1;
            pendingCount = 0;
          }
        } else {
          pending = null;
          pendingStart = -1;
          pendingCount = 0;
        }
      } else {
        pending = null;
        pendingStart = -1;
        pendingCount = 0;
      }
      labels[i] = active;
    }

    // Collapse tiny flip-flop runs into the neighbouring speaker.
    const minRunSamples = Math.max(2, Math.round(0.8 / stepDt));
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      let i = 0;
      while (i < n) {
        let j = i;
        while (j < n && labels[j] === labels[i]) j++;
        if (j - i < minRunSamples) {
          const replacement = i > 0 ? labels[i - 1] : j < n ? labels[j] : labels[i];
          if (replacement !== labels[i]) {
            for (let k = i; k < j; k++) labels[k] = replacement;
            changed = true;
          }
        }
        i = j;
      }
      if (!changed) break;
    }
  }

  // Build speaker turns from the labels.
  interface Turn {
    trackId: number;
    i0: number;
    i1: number;
    start: number;
    end: number;
  }
  const turns: Turn[] = [];
  const runs: { trackId: number; i0: number; i1: number }[] = [];
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && labels[j] === labels[i]) j++;
    runs.push({ trackId: labels[i], i0: i, i1: j - 1 });
    i = j;
  }
  for (let r = 0; r < runs.length; r++) {
    const run = runs[r];
    const start =
      r === 0
        ? 0
        : (parsedPoints[runs[r - 1].i1].t + parsedPoints[run.i0].t) / 2;
    const end =
      r === runs.length - 1
        ? duration
        : (parsedPoints[run.i1].t + parsedPoints[runs[r + 1].i0].t) / 2;
    if (end - start < 0.05) continue;
    turns.push({ ...run, start: Math.max(0, start), end: Math.min(duration, end) });
  }
  if (!turns.length) return stationary();

  const targetForFace = (face: FaceCandidate): { x: number; y: number } => {
    let x = face.cx * srcW - cropW / 2 + (offsetX * maxX) / 2;
    let y = face.cy * srcH - cropH * FACE_ANCHOR_Y + (offsetY * maxY) / 2;
    if (cropW >= srcW - 2) x = 0;
    if (cropH >= srcH - 2) y = 0;
    return { x: clamp(x, 0, maxX), y: clamp(y, 0, maxY) };
  };

  const frames: CropFrame[] = [];
  const switches: number[] = [];
  const deadX = cropW * 0.012;
  const deadY = cropH * 0.012;
  let lastX = centerX;
  let lastY = centerY;

  for (let ti = 0; ti < turns.length; ti++) {
    const turn = turns[ti];
    const track = mainTracks.find((item) => item.id === turn.trackId);
    if (!track) continue;
    let samples = track.samples.filter((s) => s.pi >= turn.i0 && s.pi <= turn.i1 && s.t < turn.end + 0.01);
    if (!samples.length) {
      let nearest: TrackSample | null = null;
      let nearestDist = Infinity;
      for (const s of track.samples) {
        const d = Math.min(Math.abs(s.t - turn.start), Math.abs(s.t - turn.end));
        if (d < nearestDist) {
          nearestDist = d;
          nearest = s;
        }
      }
      if (nearest) samples = [{ ...nearest, t: turn.start }];
    }
    if (!samples.length) continue;

    const firstTarget = targetForFace(samples[0].face);
    let sx = firstTarget.x;
    let sy = firstTarget.y;
    const smoothed: { t: number; x: number; y: number }[] = [
      { t: turn.start, x: sx, y: sy },
    ];
    for (let k = 1; k < samples.length; k++) {
      const target = targetForFace(samples[k].face);
      const nx = sx + (target.x - sx) * 0.34;
      const ny = sy + (target.y - sy) * 0.34;
      if (Math.abs(nx - sx) > deadX) sx = nx;
      if (Math.abs(ny - sy) > deadY) sy = ny;
      const last = smoothed[smoothed.length - 1];
      const t = Math.min(samples[k].t, Math.max(turn.start + 0.05, turn.end - 0.02));
      if (t <= last.t + 0.02) continue;
      if (t >= turn.end - 0.01 && ti < turns.length - 1) continue;
      if (Math.abs(sx - last.x) > 0.4 || Math.abs(sy - last.y) > 0.4) {
        smoothed.push({ t, x: sx, y: sy });
      }
    }

    const first = smoothed[0];
    if (ti > 0) {
      // Two keyframes at the same timestamp make the crop snap to the new
      // speaker on the exact cut frame instead of panning across the room.
      frames.push({ t: Math.max(0, turn.start), x: lastX, y: lastY, keep: true });
      frames.push({ t: Math.max(0, turn.start), x: first.x, y: first.y, keep: true, jump: true });
      switches.push(round2(turn.start));
    } else {
      frames.push({ t: 0, x: first.x, y: first.y, keep: true });
    }
    const nextStart = ti + 1 < turns.length ? turns[ti + 1].start : duration;
    for (const point of smoothed) {
      if (point.t <= turn.start + 0.05) continue;
      if (point.t >= nextStart - 0.06) continue;
      frames.push({ t: point.t, x: point.x, y: point.y });
    }
    lastX = smoothed[smoothed.length - 1].x;
    lastY = smoothed[smoothed.length - 1].y;
  }
  if (!frames.length) return stationary();
  frames.push({ t: duration, x: lastX, y: lastY, keep: true });

  frames.sort((a, b) => a.t - b.t);
  const cleaned: CropFrame[] = [];
  for (const frame of frames) {
    const t = clamp(frame.t, 0, duration);
    const prev = cleaned[cleaned.length - 1];
    if (prev && Math.abs(t - prev.t) < 0.006) {
      if (frame.jump && prev.keep) {
        // Hard-cut pair: keep both the old framing just before the cut and
        // the new framing at the same timestamp.
        cleaned.push({ ...frame, t: prev.t });
        continue;
      }
      // Same timestamp: keep the jump boundary over a regular keyframe.
      if (frame.keep || !prev.keep) cleaned[cleaned.length - 1] = { ...frame, t, keep: prev.keep || frame.keep };
      continue;
    }
    if (
      !frame.keep &&
      !frame.jump &&
      prev &&
      Math.abs(frame.x - prev.x) < 0.3 &&
      Math.abs(frame.y - prev.y) < 0.3
    ) {
      continue;
    }
    cleaned.push({ ...frame, t });
  }
  // Limit expression complexity while preserving jump-cut keyframes.
  let finalFrames = cleaned;
  if (finalFrames.length > 120) {
    for (let step = 2; step <= 10 && finalFrames.length > 120; step++) {
      finalFrames = cleaned.filter(
        (f, index) => f.keep || index === 0 || index === cleaned.length - 1 || index % step === 0,
      );
    }
  }
  const keyframes: CropKeyframe[] = finalFrames.map((f) => ({
    t: f.t,
    x: clamp(f.x, 0, maxX),
    y: clamp(f.y, 0, maxY),
    w: cropW,
    h: cropH,
  }));
  if (!keyframes.length) return stationary();
  if (keyframes.length === 1) {
    keyframes.push({ ...keyframes[0], t: Math.max(0.1, duration) });
  }
  const moved = keyframes.some(
    (k) => Math.abs(k.x - centerX) > 1 || Math.abs(k.y - centerY) > 1,
  );
  return {
    cropW,
    cropH,
    keyframes,
    tracking: moved || switches.length > 0,
    switches,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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
