import type {
  ClipStudio,
  StudioAdjustments,
  StudioAudio,
  StudioFilterPreset,
  StudioLayout,
  StudioOverlay,
  StudioOverlayAnimation,
  StudioSegment,
  StudioTransition,
} from './types';

export const STUDIO_FILTER_PRESETS: { id: StudioFilterPreset; labelKey: string }[] = [
  { id: 'none', labelKey: 'studio.filter.none' },
  { id: 'vivid', labelKey: 'studio.filter.vivid' },
  { id: 'cinematic', labelKey: 'studio.filter.cinematic' },
  { id: 'warm', labelKey: 'studio.filter.warm' },
  { id: 'cool', labelKey: 'studio.filter.cool' },
  { id: 'mono', labelKey: 'studio.filter.mono' },
  { id: 'vintage', labelKey: 'studio.filter.vintage' },
  { id: 'dreamy', labelKey: 'studio.filter.dreamy' },
];

export const STUDIO_FONTS = [
  'Montserrat ExtraBold',
  'Montserrat Black',
  'Bebas Neue',
  'Anton',
  'Oswald',
  'Archivo Black',
  'Luckiest Guy',
  'Bangers',
  'Righteous',
  'Russo One',
  'Poppins',
  'Playfair Display',
  'Caveat',
  'Permanent Marker',
  'Press Start 2P',
  'Orbitron',
];

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function hexColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : fallback;
}

export function newStudioId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${random.slice(0, 12)}`;
}

export function defaultStudioAudio(): StudioAudio {
  return {
    originalVolume: 1,
    muted: false,
    musicPath: null,
    musicName: null,
    musicVolume: 0.35,
    musicStart: 0,
    musicLoop: true,
  };
}

export const STUDIO_TRANSITIONS: { id: StudioTransition; labelKey: string }[] = [
  { id: 'cut', labelKey: 'studio.transition.cut' },
  { id: 'fade', labelKey: 'studio.transition.fade' },
  { id: 'flash', labelKey: 'studio.transition.flash' },
];

export const STUDIO_OVERLAY_ANIMATIONS: { id: StudioOverlayAnimation; labelKey: string }[] = [
  { id: 'none', labelKey: 'studio.animation.none' },
  { id: 'fade', labelKey: 'studio.animation.fade' },
  { id: 'pop', labelKey: 'studio.animation.pop' },
  { id: 'slide', labelKey: 'studio.animation.slide' },
];

export function defaultStudioAdjustments(): StudioAdjustments {
  return {
    preset: 'none',
    brightness: 0,
    contrast: 1,
    saturation: 1,
    flipH: false,
    flipV: false,
    vignette: false,
    fade: false,
    temperature: 0,
    grain: false,
    progressBar: false,
  };
}

export function defaultStudio(sourceDuration: number): ClipStudio {
  const duration = Math.max(0.2, Number.isFinite(sourceDuration) ? sourceDuration : 0);
  return {
    version: 2,
    sourceDuration: duration,
    segments: [
      {
        id: newStudioId('seg'),
        start: 0,
        end: Math.round(duration * 100) / 100,
        speed: 1,
        volume: 1,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        transition: 'cut',
      },
    ],
    overlays: [],
    audio: defaultStudioAudio(),
    adjustments: defaultStudioAdjustments(),
    layout: 'source',
    updatedAt: Date.now(),
  };
}

export function defaultStudioOverlay(start: number, end: number): StudioOverlay {
  return {
    id: newStudioId('ovl'),
    text: 'Votre texte',
    start: Math.max(0, Number(start.toFixed(2))),
    end: Math.max(start + 0.5, Number(end.toFixed(2))),
    x: 50,
    y: 18,
    font: 'Montserrat ExtraBold',
    fontSize: 72,
    color: '#FFFFFF',
    outlineColor: '#000000',
    outlineWidth: 4,
    bold: false,
    italic: false,
    uppercase: true,
    background: false,
    backgroundColor: '#0B0714',
    backgroundOpacity: 70,
    rotation: 0,
    animation: 'none',
  };
}

export function normalizeStudio(input: ClipStudio | null | undefined, sourceDuration: number): ClipStudio {
  const duration = Math.max(0.2, Number.isFinite(sourceDuration) ? sourceDuration : 0);
  const base = defaultStudio(duration);
  if (!input || typeof input !== 'object') return base;

  const rawSegments = Array.isArray(input.segments) ? input.segments : [];
  const segments: StudioSegment[] = [];
  for (const raw of rawSegments.slice(0, 200)) {
    if (!raw || typeof raw !== 'object') continue;
    const start = clamp(raw.start, 0, duration, 0);
    const end = clamp(raw.end, 0, duration, duration);
    if (end - start < 0.08) continue;
    const transition: StudioTransition =
      raw.transition === 'fade' || raw.transition === 'flash' ? raw.transition : 'cut';
    segments.push({
      id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 80) : newStudioId('seg'),
      start: Math.round(start * 1000) / 1000,
      end: Math.round(end * 1000) / 1000,
      speed: Math.round(clamp(raw.speed, 0.25, 4, 1) * 100) / 100,
      volume: Math.round(clamp(raw.volume, 0, 2, 1) * 100) / 100,
      zoom: Math.round(clamp(raw.zoom, 1, 2.5, 1) * 100) / 100,
      offsetX: Math.round(clamp(raw.offsetX, -1, 1, 0) * 100) / 100,
      offsetY: Math.round(clamp(raw.offsetY, -1, 1, 0) * 100) / 100,
      transition,
    });
  }
  if (!segments.length) segments.push(...base.segments);

  const overlays: StudioOverlay[] = [];
  const rawOverlays = Array.isArray(input.overlays) ? input.overlays : [];
  for (const raw of rawOverlays.slice(0, 100)) {
    if (!raw || typeof raw !== 'object') continue;
    const text = String(raw.text ?? '').slice(0, 300);
    if (!text.trim()) continue;
    const start = clamp(raw.start, 0, Math.max(0.1, duration * 4), 0);
    const end = clamp(raw.end, 0, Math.max(0.2, duration * 4), start + 2);
    if (end - start < 0.05) continue;
    overlays.push({
      id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 80) : newStudioId('ovl'),
      text,
      start: Math.round(start * 100) / 100,
      end: Math.round(end * 100) / 100,
      x: Math.round(clamp(raw.x, 2, 98, 50)),
      y: Math.round(clamp(raw.y, 2, 98, 18)),
      font: typeof raw.font === 'string' && /^[A-Za-z0-9 _.'-]{1,64}$/.test(raw.font) ? raw.font : 'Montserrat ExtraBold',
      fontSize: Math.round(clamp(raw.fontSize, 16, 220, 72)),
      color: hexColor(raw.color, '#FFFFFF'),
      outlineColor: hexColor(raw.outlineColor, '#000000'),
      outlineWidth: Math.round(clamp(raw.outlineWidth, 0, 20, 4) * 2) / 2,
      bold: !!raw.bold,
      italic: !!raw.italic,
      uppercase: !!raw.uppercase,
      background: !!raw.background,
      backgroundColor: hexColor(raw.backgroundColor, '#0B0714'),
      backgroundOpacity: Math.round(clamp(raw.backgroundOpacity, 0, 100, 70)),
      rotation: Math.round(clamp(raw.rotation, -45, 45, 0)),
      animation:
        raw.animation === 'fade' || raw.animation === 'pop' || raw.animation === 'slide'
          ? raw.animation
          : 'none',
    });
  }

  const rawAudio = (input.audio ?? {}) as Partial<StudioAudio>;
  const audio: StudioAudio = {
    originalVolume: Math.round(clamp(rawAudio.originalVolume, 0, 2, 1) * 100) / 100,
    muted: !!rawAudio.muted,
    musicPath: typeof rawAudio.musicPath === 'string' && rawAudio.musicPath ? rawAudio.musicPath : null,
    musicName: typeof rawAudio.musicName === 'string' ? rawAudio.musicName.slice(0, 200) : null,
    musicVolume: Math.round(clamp(rawAudio.musicVolume, 0, 1, 0.35) * 100) / 100,
    musicStart: clamp(rawAudio.musicStart, 0, 36000, 0),
    musicLoop: rawAudio.musicLoop !== false,
  };

  const rawAdj = (input.adjustments ?? {}) as Partial<StudioAdjustments>;
  const validPresets = new Set(STUDIO_FILTER_PRESETS.map((p) => p.id));
  const preset = validPresets.has(rawAdj.preset as StudioFilterPreset)
    ? (rawAdj.preset as StudioFilterPreset)
    : 'none';
  const adjustments: StudioAdjustments = {
    preset,
    brightness: clamp(rawAdj.brightness, -0.5, 0.5, 0),
    contrast: clamp(rawAdj.contrast, 0.5, 2, 1),
    saturation: clamp(rawAdj.saturation, 0, 2.5, 1),
    flipH: !!rawAdj.flipH,
    flipV: !!rawAdj.flipV,
    vignette: !!rawAdj.vignette,
    fade: !!rawAdj.fade,
    temperature: clamp(rawAdj.temperature, -1, 1, 0),
    grain: !!rawAdj.grain,
    progressBar: !!rawAdj.progressBar,
  };

  const layout: StudioLayout = input.layout === 'split-vertical' ? 'split-vertical' : 'source';

  return {
    version: 2,
    sourceDuration: duration,
    segments,
    overlays,
    audio,
    adjustments,
    layout,
    updatedAt: typeof input.updatedAt === 'number' ? input.updatedAt : Date.now(),
  };
}

export function studioOutputDuration(studio: ClipStudio): number {
  return studio.segments.reduce((sum, seg) => sum + Math.max(0, seg.end - seg.start) / Math.max(0.25, seg.speed), 0);
}

/** Map a time on the base clip timeline to the edited output timeline. */
export function studioBaseToOutputTime(studio: ClipStudio, baseTime: number): number {
  let elapsed = 0;
  for (const seg of studio.segments) {
    const speed = Math.max(0.25, seg.speed);
    if (baseTime >= seg.end) {
      elapsed += (seg.end - seg.start) / speed;
      continue;
    }
    if (baseTime <= seg.start) break;
    elapsed += (baseTime - seg.start) / speed;
    break;
  }
  return elapsed;
}

/** Map a time on the edited output timeline back to the base clip timeline. */
export function studioOutputToBaseTime(studio: ClipStudio, outputTime: number): number {
  let elapsed = 0;
  for (const seg of studio.segments) {
    const speed = Math.max(0.25, seg.speed);
    const segOut = (seg.end - seg.start) / speed;
    if (outputTime <= elapsed + segOut) {
      const local = Math.max(0, outputTime - elapsed);
      return Math.min(seg.end, seg.start + local * speed);
    }
    elapsed += segOut;
  }
  return studio.segments.length ? studio.segments[studio.segments.length - 1].end : 0;
}

export function studioHasEdits(studio: ClipStudio | null | undefined): boolean {
  if (!studio) return false;
  const segs = Array.isArray(studio.segments) ? studio.segments : [];
  const untouched =
    segs.length === 1 &&
    segs[0].start <= 0.001 &&
    segs[0].end >= studio.sourceDuration - 0.01 &&
    Math.abs(segs[0].speed - 1) < 0.001 &&
    Math.abs(segs[0].volume - 1) < 0.001 &&
    Math.abs((segs[0].zoom ?? 1) - 1) < 0.001 &&
    Math.abs(segs[0].offsetX ?? 0) < 0.001 &&
    Math.abs(segs[0].offsetY ?? 0) < 0.001;
  if (!untouched) return true;
  if (studio.layout === 'split-vertical') return true;
  if ((studio.overlays?.length ?? 0) > 0) return true;
  const audio = studio.audio;
  if (audio) {
    if (audio.musicPath) return true;
    if (audio.muted) return true;
    if (Math.abs(audio.originalVolume - 1) > 0.001) return true;
  }
  const adj = studio.adjustments;
  if (adj) {
    if (adj.preset !== 'none') return true;
    if (Math.abs(adj.brightness) > 0.001) return true;
    if (Math.abs(adj.contrast - 1) > 0.001) return true;
    if (Math.abs(adj.saturation - 1) > 0.001) return true;
    if (Math.abs((adj.temperature ?? 0)) > 0.001) return true;
    if (adj.flipH || adj.flipV || adj.vignette || adj.fade || adj.grain || adj.progressBar) return true;
  }
  return false;
}
