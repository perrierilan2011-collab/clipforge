import type { ClipStyle, MontagePacing, MusicGenre, MusicMode, MusicOptions, PassageMontage } from './types';

export interface MusicGenreInfo {
  id: MusicGenre;
  labelKey: string;
  descKey: string;
}

export const MUSIC_GENRES: MusicGenreInfo[] = [
  { id: 'calm', labelKey: 'music.genre.calm', descKey: 'music.genre.calmDesc' },
  { id: 'cinematic', labelKey: 'music.genre.cinematic', descKey: 'music.genre.cinematicDesc' },
  { id: 'upbeat', labelKey: 'music.genre.upbeat', descKey: 'music.genre.upbeatDesc' },
  { id: 'emotional', labelKey: 'music.genre.emotional', descKey: 'music.genre.emotionalDesc' },
  { id: 'lofi', labelKey: 'music.genre.lofi', descKey: 'music.genre.lofiDesc' },
];

export const MUSIC_MODES: MusicMode[] = ['none', 'auto', 'genre'];

/** Default music bed: Lia picks the mood, kept low under the voice. */
export const DEFAULT_MUSIC: MusicOptions = {
  mode: 'auto',
  genre: 'cinematic',
  volume: 0.16,
};

export const MUSIC_VOLUME_MIN = 0.04;
export const MUSIC_VOLUME_MAX = 0.4;

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function isMusicGenre(value: unknown): value is MusicGenre {
  return MUSIC_GENRES.some((g) => g.id === value);
}

export function normalizeMusicOptions(input: Partial<MusicOptions> | null | undefined): MusicOptions {
  const raw = input && typeof input === 'object' ? input : {};
  const mode: MusicMode = raw.mode === 'none' || raw.mode === 'auto' || raw.mode === 'genre' ? raw.mode : DEFAULT_MUSIC.mode;
  const genre: MusicGenre = isMusicGenre(raw.genre) ? raw.genre : DEFAULT_MUSIC.genre;
  return {
    mode,
    genre,
    volume: Math.round(clamp(raw.volume, MUSIC_VOLUME_MIN, MUSIC_VOLUME_MAX, DEFAULT_MUSIC.volume) * 100) / 100,
  };
}

const EMOTIONAL_RE =
  /(émouv|emouv|touchant|touchante|larme|pleur|amour|famille|souvenir|merci|peur|triste|espoir|rêve|reve|confiance|fier|fierté|fierte|love|cry|heart|family|dream|proud|scared)/i;
const UPBEAT_RE =
  /(drôle|drole|rire|blague|marrant|funny|joke|laugh|incroyable|dingue|hallucinant|explosif|défi|defi|challenge|victoire|gagner|fête|fete|party|énergi|energi|rapide|speed|hack|astuce)/i;
const CINEMATIC_RE =
  /(argent|business|entreprise|stratégie|strategie|erreur|leçon|lecon|secret|règle|regle|histoire|documentaire|enquête|enquete|science|monde|guerre|politique|technologie|décision|decision|sombre|danger|risque|million|milliard)/i;

/**
 * Local mood heuristic used when Lia has no explicit suggestion for the passage.
 * Keeps the right energy without overpowering a talking-head clip.
 */
export function suggestMusicGenre(opts: {
  style?: ClipStyle;
  pacing?: MontagePacing;
  text?: string;
}): MusicGenre {
  const text = opts.text ?? '';
  if (text && EMOTIONAL_RE.test(text)) return 'emotional';
  if (text && UPBEAT_RE.test(text)) return 'upbeat';
  if (text && CINEMATIC_RE.test(text)) return 'cinematic';

  switch (opts.style) {
    case 'emotional':
      return 'emotional';
    case 'funny':
    case 'punchlines':
      return 'upbeat';
    case 'important':
      return 'cinematic';
    case 'hook':
      return opts.pacing === 'calm' ? 'calm' : 'upbeat';
    case 'interesting':
      return opts.pacing === 'calm' ? 'calm' : 'lofi';
    default:
      break;
  }
  if (opts.pacing === 'energetic') return 'upbeat';
  if (opts.pacing === 'calm') return 'calm';
  return 'lofi';
}

/** Final music decision for a clip: user setting always wins over Lia's mood. */
export function resolveMusicGenre(
  options: MusicOptions,
  montage?: PassageMontage | null,
  style?: ClipStyle,
): MusicGenre | null {
  const opts = normalizeMusicOptions(options);
  if (opts.mode === 'none') return null;
  if (opts.mode === 'genre') return opts.genre;
  if (montage && isMusicGenre(montage.music)) return montage.music;
  return suggestMusicGenre({ style, pacing: montage?.pacing, text: montage?.note });
}

export function musicTrackFilename(genre: MusicGenre): string {
  return `${genre}.mp3`;
}
