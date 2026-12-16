import type {
  ClipLayout,
  ClipStyle,
  Locale,
  MontageCut,
  MontagePacing,
  MontageTransition,
  PassageMontage,
} from './types';

const LAYOUTS: ClipLayout[] = ['single', 'split-vertical'];
const PACINGS: MontagePacing[] = ['calm', 'balanced', 'energetic'];
const TRANSITIONS: MontageTransition[] = ['cut', 'fade', 'flash'];

const SPLIT_KEYWORDS =
  /(à gauche|a gauche|à droite|a droite|comparaison|comparer|versus|\bvs\b|d'un côté|d'un cote|de l'autre|tableau|graphique|schéma|schema|organigramme|grille|carte|deux personnes|face à face|face a face|split|left|right|comparison|side by side|côte à côte|cote a cote)/i;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function defaultMontageCuts(duration: number, pacing: MontagePacing, cutTimes: number[] = [], hookBoost = false): MontageCut[] {
  const safeDuration = Math.max(0.5, Number.isFinite(duration) ? duration : 0.5);
  const cadence = pacing === 'energetic' ? 2.7 : pacing === 'balanced' ? 4.4 : 7.5;
  const maxCuts = pacing === 'energetic' ? 10 : pacing === 'balanced' ? 6 : 2;
  const zooms = pacing === 'energetic' ? [1.14, 1.08, 1.18, 1.1] : pacing === 'balanced' ? [1.1, 1.06, 1.12] : [1.05, 1.04];
  const times: number[] = [];

  const push = (value: number) => {
    const t = round2(value);
    if (t < 0.45 || t > safeDuration - 0.55) return;
    if (times.some((existing) => Math.abs(existing - t) < 1.15)) return;
    times.push(t);
  };

  if (hookBoost && safeDuration > 2.2) push(Math.min(1.1, safeDuration * 0.22));
  for (const t of cutTimes) push(t);
  for (let t = cadence; t < safeDuration - 0.4; t += cadence) {
    if (times.length >= maxCuts) break;
    push(t + ((Math.round(t * 10) % 5) - 2) * 0.12);
  }

  return times
    .sort((a, b) => a - b)
    .slice(0, maxCuts)
    .map((at, index) => ({
      at,
      zoom: hookBoost && index === 0 ? 1.19 : zooms[index % zooms.length],
    }));
}

export function defaultMontage(opts: {
  duration: number;
  style?: ClipStyle;
  text?: string;
  cutTimes?: number[];
  aspect?: string;
  locale?: Locale;
}): PassageMontage {
  const style = opts.style ?? 'auto';
  const pacing: MontagePacing =
    style === 'emotional' ? 'calm' : style === 'hook' || style === 'funny' || style === 'punchlines' ? 'energetic' : 'balanced';
  const hookBoost = style === 'hook';
  const cuts = defaultMontageCuts(opts.duration, pacing, opts.cutTimes ?? [], hookBoost);
  const splitCandidate = !!opts.text && SPLIT_KEYWORDS.test(opts.text) && opts.aspect === '9:16';
  const transition: MontageTransition = pacing === 'calm' ? 'fade' : hookBoost ? 'flash' : 'cut';
  return {
    layout: splitCandidate ? 'split-vertical' : 'single',
    pacing,
    cuts,
    transition,
    note: undefined,
  };
}

/** Accepts loose AI JSON and returns a safe, bounded montage plan. */
export function normalizeMontage(
  input: unknown,
  duration: number,
  fallback?: Partial<PassageMontage>,
): PassageMontage {
  const safeDuration = Math.max(0.5, Number.isFinite(duration) ? duration : 0.5);
  const base: PassageMontage = {
    layout: fallback?.layout && LAYOUTS.includes(fallback.layout) ? fallback.layout : 'single',
    pacing: fallback?.pacing && PACINGS.includes(fallback.pacing) ? fallback.pacing : 'balanced',
    cuts: Array.isArray(fallback?.cuts) ? fallback!.cuts! : defaultMontageCuts(safeDuration, 'balanced'),
    transition: fallback?.transition && TRANSITIONS.includes(fallback.transition) ? fallback.transition : 'cut',
    note: fallback?.note,
  };
  if (!input || typeof input !== 'object') return base;
  const raw = input as Record<string, unknown>;

  const layoutRaw = String(raw.layout ?? raw.mode ?? '').toLowerCase();
  let layout: ClipLayout = base.layout;
  if (layoutRaw === 'split-vertical' || layoutRaw === 'split' || layoutRaw === 'split_screen' || layoutRaw === 'split-screen' || layoutRaw === 'vertical-split' || layoutRaw === 'duo') {
    layout = 'split-vertical';
  } else if (layoutRaw === 'single' || layoutRaw === 'full' || layoutRaw === 'source' || layoutRaw === 'normal') {
    layout = 'single';
  }

  const pacingRaw = String(raw.pacing ?? raw.rhythm ?? '').toLowerCase();
  const pacing: MontagePacing = PACINGS.includes(pacingRaw as MontagePacing) ? (pacingRaw as MontagePacing) : base.pacing;

  const transitionRaw = String(raw.transition ?? '').toLowerCase();
  const transition: MontageTransition = TRANSITIONS.includes(transitionRaw as MontageTransition)
    ? (transitionRaw as MontageTransition)
    : base.transition;

  const cuts: MontageCut[] = [];
  const rawCuts = Array.isArray(raw.cuts) ? raw.cuts : Array.isArray(raw.cut) ? raw.cut : [];
  for (const item of rawCuts.slice(0, 16)) {
    let at: number;
    let zoom: number;
    if (typeof item === 'number') {
      at = item;
      zoom = 1.1;
    } else if (item && typeof item === 'object') {
      const c = item as Record<string, unknown>;
      at = Number(c.at ?? c.time ?? c.t ?? c.start);
      zoom = Number(c.zoom ?? 1.1);
    } else {
      continue;
    }
    if (!Number.isFinite(at) || at < 0.35 || at > safeDuration - 0.35) continue;
    const rounded = round2(at);
    if (cuts.some((existing) => Math.abs(existing.at - rounded) < 0.45)) continue;
    cuts.push({ at: rounded, zoom: Math.round(clamp(zoom, 1.02, 1.45, 1.1) * 100) / 100 });
  }
  cuts.sort((a, b) => a.at - b.at);

  const noteRaw = typeof raw.note === 'string' ? raw.note.replace(/\s+/g, ' ').trim() : '';
  const note = noteRaw ? noteRaw.slice(0, 180) : base.note;

  return {
    layout,
    pacing,
    cuts: cuts.length || rawCuts.length === 0 ? cuts : base.cuts,
    transition,
    note,
  };
}

export function describeMontage(montage: PassageMontage, locale: Locale): string {
  const pacingLabel =
    locale === 'fr'
      ? montage.pacing === 'energetic'
        ? 'rythme énergique'
        : montage.pacing === 'calm'
          ? 'rythme posé'
          : 'rythme équilibré'
      : montage.pacing === 'energetic'
        ? 'energetic pacing'
        : montage.pacing === 'calm'
          ? 'calm pacing'
          : 'balanced pacing';
  const layoutLabel =
    montage.layout === 'split-vertical'
      ? locale === 'fr'
        ? 'split-screen vertical'
        : 'vertical split-screen'
      : locale === 'fr'
        ? 'plein cadre'
        : 'full frame';
  return `${layoutLabel} · ${pacingLabel}${montage.cuts.length ? ` · ${montage.cuts.length} ${locale === 'fr' ? 'coupes' : 'cuts'}` : ''}`;
}
