import type {
  AspectRatio,
  HwAccel,
  Quality,
  SourceType,
  WhisperModelId,
} from './types';

export interface ProcessingEstimateInput {
  sourceDuration: number;
  clipCount: number;
  clipDuration: number;
  /** Sum of the selected passage durations when known. */
  totalClipDuration?: number;
  quality: Quality;
  aspect: AspectRatio;
  whisperModel: WhisperModelId;
  hasAi: boolean;
  reframe: 'auto' | 'center';
  subtitles: boolean;
  sourceType?: SourceType;
  hwAccel?: HwAccel;
}

export type EstimateStageId = 'download' | 'transcription' | 'analysis' | 'render';

export interface ProcessingEstimate {
  totalSeconds: number;
  stages: { id: EstimateStageId; seconds: number }[];
}

const WHISPER_RTF: Record<WhisperModelId, number> = {
  tiny: 0.045,
  base: 0.07,
  small: 0.13,
  medium: 0.3,
  'large-v3': 0.55,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Rough but stable duration estimate for the full pipeline. It is deliberately
 * conservative: users prefer an estimate that finishes early rather than one
 * that keeps growing. Real progress and remaining time are shown during the run.
 */
export function estimateProcessing(input: ProcessingEstimateInput): ProcessingEstimate {
  const sourceDuration = Math.max(30, input.sourceDuration || 0);
  const clipCount = Math.max(1, input.clipCount || 1);
  const totalClipDuration = Math.max(
    clipCount * 5,
    input.totalClipDuration ?? clipCount * Math.max(5, input.clipDuration || 30),
  );
  const hardwareFactor = input.hwAccel && input.hwAccel !== 'cpu' && input.hwAccel !== 'auto' ? 0.55 : 1;

  const download = input.sourceType === 'youtube' ? clamp(8 + sourceDuration / 24, 8, 120) : 0;

  const transcription = sourceDuration * WHISPER_RTF[input.whisperModel] + 8;

  const analysis = input.hasAi
    ? clamp(sourceDuration / 60, 1, 24) * 2.4 + clipCount * 4.2 + 4
    : sourceDuration * 0.012 + 1.5;

  const qualityFactor = input.quality === '1080p' ? 1.35 : input.quality === '720p' ? 0.8 : 1.05;
  const aspectFactor = input.aspect === '9:16' ? 1.16 : input.aspect === '1:1' ? 1.08 : 1;
  const faceFactor = input.reframe === 'auto' ? 0.18 : 0;
  const renderRate = qualityFactor * aspectFactor * hardwareFactor + faceFactor;
  const render = totalClipDuration * renderRate + (input.subtitles ? clipCount * 0.9 : 0) + 6;

  const stages = [
    { id: 'download' as const, seconds: Math.round(download) },
    { id: 'transcription' as const, seconds: Math.round(transcription) },
    { id: 'analysis' as const, seconds: Math.round(analysis) },
    { id: 'render' as const, seconds: Math.round(render) },
  ].filter((stage) => stage.seconds > 0);

  const rawTotal = stages.reduce((sum, stage) => sum + stage.seconds, 0);
  const totalSeconds = Math.max(20, Math.round(rawTotal / 5) * 5);
  return { totalSeconds, stages };
}

/**
 * Estimate the remaining time of a running task from its real elapsed time and
 * progress. This automatically adapts to the machine and to the current step.
 */
export function estimateRemainingSeconds(
  startedAt: number | null,
  progress: number,
  now = Date.now(),
): number | null {
  if (!startedAt || !Number.isFinite(startedAt)) return null;
  const pct = clamp(progress, 0, 99.9);
  if (pct < 1.5) return null;
  const elapsed = Math.max(0, (now - startedAt) / 1000);
  if (elapsed < 2) return null;
  const remaining = (elapsed / pct) * (100 - pct);
  if (!Number.isFinite(remaining)) return null;
  return Math.max(2, Math.round(remaining));
}
