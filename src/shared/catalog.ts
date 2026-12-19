import type {
  AspectRatio,
  ClipStyle,
  GenerationParams,
  HwAccel,
  Quality,
  Settings,
  SubtitleStyle,
  WhisperModelId,
} from './types';

export interface AspectInfo {
  id: AspectRatio;
  label: string;
  ratio: number;
}
export const ASPECTS: AspectInfo[] = [
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '1:1', label: '1:1', ratio: 1 },
];

export const QUALITIES: { id: Quality; labelKey: string }[] = [
  { id: '720p', labelKey: 'quality.720p' },
  { id: '1080p', labelKey: 'quality.1080p' },
  { id: 'original', labelKey: 'quality.original' },
];

export const CLIP_STYLES: { id: ClipStyle; labelKey: string; descKey: string; icon: string }[] = [
  { id: 'auto', labelKey: 'style.auto', descKey: 'style.auto.desc', icon: 'Sparkles' },
  { id: 'hook', labelKey: 'style.hook', descKey: 'style.hook.desc', icon: 'Flame' },
  { id: 'interesting', labelKey: 'style.interesting', descKey: 'style.interesting.desc', icon: 'Lightbulb' },
  { id: 'funny', labelKey: 'style.funny', descKey: 'style.funny.desc', icon: 'Laugh' },
  { id: 'important', labelKey: 'style.important', descKey: 'style.important.desc', icon: 'Zap' },
  { id: 'emotional', labelKey: 'style.emotional', descKey: 'style.emotional.desc', icon: 'Heart' },
  { id: 'punchlines', labelKey: 'style.punchlines', descKey: 'style.punchlines.desc', icon: 'Quote' },
];

export const STYLE_PROMPT_HINTS: Record<ClipStyle, string> = {
  auto: 'le meilleur du contenu, tous registres confondus, en commençant toujours par le hook le plus fort',
  hook: 'les hooks les plus puissants : une accroche immédiate dans les 2 premières secondes qui crée curiosité, tension ou surprise',
  interesting: 'les moments les plus intéressants, riches en informations ou en idées',
  funny: 'les moments drôles, les anecdotes légères et les punchlines humoristiques',
  important: 'les moments importants, les révélations et les conseils essentiels',
  emotional: 'les moments forts en émotion, sincères et touchants',
  punchlines: 'les phrases marquantes, courtes et percutantes qui se partagent bien',
};

export type HwAccelId = Exclude<HwAccel, 'auto'>;

export const HW_ACCELS: { id: HwAccel; labelKey: string; encoder?: string }[] = [
  { id: 'auto', labelKey: 'hw.auto' },
  { id: 'nvenc', labelKey: 'hw.nvenc', encoder: 'h264_nvenc' },
  { id: 'amf', labelKey: 'hw.amf', encoder: 'h264_amf' },
  { id: 'qsv', labelKey: 'hw.qsv', encoder: 'h264_qsv' },
  { id: 'cpu', labelKey: 'hw.cpu' },
];

export const HW_ENCODER_NAMES: Record<HwAccelId, string> = {
  nvenc: 'NVIDIA NVENC',
  amf: 'AMD AMF',
  qsv: 'Intel Quick Sync',
  cpu: 'CPU (x264)',
};

export interface WhisperModelDef {
  id: WhisperModelId;
  label: string;
  repo: string;
  sizeBytes: number;
  descKey: string;
  recommended?: boolean;
}

export const WHISPER_MODELS: WhisperModelDef[] = [
  { id: 'tiny', label: 'Tiny', repo: 'Systran/faster-whisper-tiny', sizeBytes: 75_500_000, descKey: 'whisper.tiny.desc' },
  { id: 'base', label: 'Base', repo: 'Systran/faster-whisper-base', sizeBytes: 145_000_000, descKey: 'whisper.base.desc' },
  { id: 'small', label: 'Small', repo: 'Systran/faster-whisper-small', sizeBytes: 484_000_000, descKey: 'whisper.small.desc', recommended: true },
  { id: 'medium', label: 'Medium', repo: 'Systran/faster-whisper-medium', sizeBytes: 1_530_000_000, descKey: 'whisper.medium.desc' },
  { id: 'large-v3', label: 'Large v3', repo: 'Systran/faster-whisper-large-v3', sizeBytes: 3_090_000_000, descKey: 'whisper.large.desc' },
];

export interface OllamaModelDef {
  id: string;
  label: string;
  sizeBytes: number;
  descKey: string;
  recommended?: boolean;
}

export const OLLAMA_MODELS: OllamaModelDef[] = [
  { id: 'qwen2.5:0.5b', label: 'Qwen 2.5 · 0.5B', sizeBytes: 397_000_000, descKey: 'ollama.qwen05.desc' },
  { id: 'qwen2.5:1.5b', label: 'Qwen 2.5 · 1.5B', sizeBytes: 986_000_000, descKey: 'ollama.qwen15.desc' },
  { id: 'qwen2.5:3b', label: 'Qwen 2.5 · 3B', sizeBytes: 1_900_000_000, descKey: 'ollama.qwen3.desc', recommended: true },
  { id: 'llama3.2:1b', label: 'Llama 3.2 · 1B', sizeBytes: 1_300_000_000, descKey: 'ollama.llama1.desc' },
  { id: 'llama3.2:3b', label: 'Llama 3.2 · 3B', sizeBytes: 2_000_000_000, descKey: 'ollama.llama3.desc' },
  { id: 'gemma2:2b', label: 'Gemma 2 · 2B', sizeBytes: 1_600_000_000, descKey: 'ollama.gemma2.desc' },
  { id: 'mistral:7b', label: 'Mistral · 7B', sizeBytes: 4_100_000_000, descKey: 'ollama.mistral.desc' },
];

export const WHISPER_LANGUAGES: { id: string; label: string }[] = [
  { id: 'auto', label: 'Auto-détection' },
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
  { id: 'de', label: 'Deutsch' },
  { id: 'it', label: 'Italiano' },
  { id: 'pt', label: 'Português' },
  { id: 'nl', label: 'Nederlands' },
  { id: 'ar', label: 'العربية' },
  { id: 'tr', label: 'Türkçe' },
  { id: 'ru', label: 'Русский' },
  { id: 'hi', label: 'हिन्दी' },
  { id: 'ja', label: '日本語' },
  { id: 'ko', label: '한국어' },
  { id: 'zh', label: '中文' },
  { id: 'pl', label: 'Polski' },
  { id: 'sv', label: 'Svenska' },
];

export const SUBTITLE_FONTS: { id: string; label: string; bundled: boolean; weightFamily?: boolean }[] = [
  { id: 'Montserrat', label: 'Montserrat', bundled: true },
  { id: 'Montserrat Medium', label: 'Montserrat Medium', bundled: true, weightFamily: true },
  { id: 'Montserrat SemiBold', label: 'Montserrat SemiBold', bundled: true, weightFamily: true },
  { id: 'Montserrat ExtraBold', label: 'Montserrat ExtraBold', bundled: true, weightFamily: true },
  { id: 'Montserrat Black', label: 'Montserrat Black', bundled: true, weightFamily: true },
  { id: 'Bebas Neue', label: 'Bebas Neue', bundled: true, weightFamily: true },
  { id: 'Anton', label: 'Anton', bundled: true, weightFamily: true },
  { id: 'Oswald', label: 'Oswald', bundled: true },
  { id: 'Archivo Black', label: 'Archivo Black', bundled: true },
  { id: 'Luckiest Guy', label: 'Luckiest Guy', bundled: true },
  { id: 'Bangers', label: 'Bangers', bundled: true },
  { id: 'Permanent Marker', label: 'Permanent Marker', bundled: true },
  { id: 'Lobster', label: 'Lobster', bundled: true },
  { id: 'Pacifico', label: 'Pacifico', bundled: true },
  { id: 'Playfair Display', label: 'Playfair Display', bundled: true },
  { id: 'Caveat', label: 'Caveat', bundled: true },
  { id: 'Fredoka', label: 'Fredoka', bundled: true },
  { id: 'Quicksand', label: 'Quicksand', bundled: true },
  { id: 'Poppins', label: 'Poppins', bundled: true },
  { id: 'DM Sans', label: 'DM Sans', bundled: true },
  { id: 'Outfit', label: 'Outfit', bundled: true },
  { id: 'Sora', label: 'Sora', bundled: true },
  { id: 'Space Grotesk', label: 'Space Grotesk', bundled: true },
  { id: 'Barlow Condensed', label: 'Barlow Condensed', bundled: true },
  { id: 'Rajdhani', label: 'Rajdhani', bundled: true },
  { id: 'Teko', label: 'Teko', bundled: true },
  { id: 'Righteous', label: 'Righteous', bundled: true },
  { id: 'Russo One', label: 'Russo One', bundled: true },
  { id: 'Orbitron', label: 'Orbitron', bundled: true },
  { id: 'Press Start 2P', label: 'Press Start 2P', bundled: true },
  { id: 'Segoe UI', label: 'Segoe UI', bundled: false },
  { id: 'Arial', label: 'Arial', bundled: false },
  { id: 'Arial Black', label: 'Arial Black', bundled: false },
  { id: 'Impact', label: 'Impact', bundled: false },
  { id: 'Georgia', label: 'Georgia', bundled: false },
  { id: 'Verdana', label: 'Verdana', bundled: false },
  { id: 'Trebuchet MS', label: 'Trebuchet MS', bundled: false },
  { id: 'Comic Sans MS', label: 'Comic Sans MS', bundled: false },
  { id: 'Bahnschrift', label: 'Bahnschrift', bundled: false },
  { id: 'Consolas', label: 'Consolas', bundled: false },
  { id: 'Courier New', label: 'Courier New', bundled: false },
];

const WEIGHT_FAMILY_FONTS = new Set([
  'Montserrat Medium',
  'Montserrat SemiBold',
  'Montserrat ExtraBold',
  'Montserrat Black',
  'Bebas Neue',
  'Anton',
  'Arial Black',
  'Impact',
]);

/** Whether ASS/CSS should emulate bold instead of relying on a dedicated weight family. */
export function fontUsesBoldFlag(font: string, styleBold: boolean): boolean {
  if (WEIGHT_FAMILY_FONTS.has(font)) return false;
  return styleBold;
}

/** Line height (multiple of font size) shared by the live preview and ASS renderer. */
export const SUBTITLE_LINE_HEIGHT = 1.18;

/** Pseudo preset id used for styles generated on the fly by the AI stylist. */
export const AI_SUBTITLE_PRESET_ID = 'ai';

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  preset: 'minimaliste',
  font: 'Montserrat Medium',
  fontSize: 50,
  bold: false,
  uppercase: false,
  color: '#FFFFFF',
  highlightColor: '#C4B5FD',
  outlineColor: '#000000',
  outlineWidth: 2,
  shadow: 1,
  position: 'bottom',
  positionY: 82,
  maxWords: 5,
  background: false,
  backgroundColor: '#0B0714',
  backgroundOpacity: 60,
  animation: false,
  letterSpacing: 0,
};

export interface SubtitlePresetDef {
  id: string;
  labelKey: string;
  descKey: string;
  style: SubtitleStyle;
}

export const SUBTITLE_PRESETS: SubtitlePresetDef[] = [
  {
    id: 'minimaliste',
    labelKey: 'subs.preset.minimal',
    descKey: 'subs.preset.minimal.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'minimaliste',
    },
  },
  {
    id: 'tiktok',
    labelKey: 'subs.preset.tiktok',
    descKey: 'subs.preset.tiktok.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'tiktok',
      font: 'Montserrat ExtraBold',
      fontSize: 37,
      uppercase: true,
      color: '#FFFFFF',
      highlightColor: '#00FE20',
      outlineColor: '#000000',
      outlineWidth: 5,
      shadow: 0,
      positionY: 81,
      maxWords: 5,
      animation: false,
    },
  },
  {
    id: 'gaming',
    labelKey: 'subs.preset.gaming',
    descKey: 'subs.preset.gaming.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'gaming',
      font: 'Bebas Neue',
      fontSize: 86,
      uppercase: true,
      color: '#FFFFFF',
      highlightColor: '#C084FC',
      outlineColor: '#000000',
      outlineWidth: 8,
      shadow: 2,
      positionY: 76,
      maxWords: 3,
      animation: true,
      letterSpacing: 2,
    },
  },
  {
    id: 'podcast',
    labelKey: 'subs.preset.podcast',
    descKey: 'subs.preset.podcast.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'podcast',
      font: 'Montserrat SemiBold',
      fontSize: 54,
      color: '#FFFFFF',
      highlightColor: '#A78BFA',
      outlineWidth: 2,
      shadow: 1,
      positionY: 80,
      maxWords: 5,
      background: true,
      backgroundColor: '#0B0714',
      backgroundOpacity: 62,
    },
  },
  {
    id: 'cinematique',
    labelKey: 'subs.preset.cinema',
    descKey: 'subs.preset.cinema.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'cinematique',
      font: 'Georgia',
      fontSize: 50,
      color: '#F5F0E6',
      highlightColor: '#F3C77B',
      outlineColor: '#000000',
      outlineWidth: 1,
      shadow: 3,
      positionY: 76,
      maxWords: 5,
      letterSpacing: 1,
    },
  },
  {
    id: 'professionnel',
    labelKey: 'subs.preset.pro',
    descKey: 'subs.preset.pro.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'professionnel',
      font: 'Montserrat',
      fontSize: 46,
      bold: true,
      color: '#FFFFFF',
      highlightColor: '#C4B5FD',
      outlineColor: '#0A0712',
      outlineWidth: 2,
      shadow: 1,
      positionY: 86,
      maxWords: 6,
    },
  },
  {
    id: 'karaoke',
    labelKey: 'subs.preset.karaoke',
    descKey: 'subs.preset.karaoke.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'karaoke',
      font: 'Montserrat ExtraBold',
      fontSize: 64,
      color: '#FFFFFF',
      highlightColor: '#FDE047',
      outlineColor: '#09090B',
      outlineWidth: 6,
      shadow: 0,
      positionY: 80,
      maxWords: 4,
      animation: true,
      letterSpacing: 0,
    },
  },
  {
    id: 'neon',
    labelKey: 'subs.preset.neon',
    descKey: 'subs.preset.neon.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'neon',
      font: 'Anton',
      fontSize: 82,
      uppercase: true,
      color: '#F8FAFC',
      highlightColor: '#22D3EE',
      outlineColor: '#0EA5E9',
      outlineWidth: 6,
      shadow: 4,
      positionY: 78,
      maxWords: 3,
      animation: true,
      letterSpacing: 2,
    },
  },
  {
    id: 'bulle',
    labelKey: 'subs.preset.bulle',
    descKey: 'subs.preset.bulle.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'bulle',
      font: 'Montserrat',
      fontSize: 48,
      bold: true,
      color: '#111318',
      highlightColor: '#2563EB',
      outlineColor: '#FFFFFF',
      outlineWidth: 0,
      shadow: 0,
      positionY: 82,
      maxWords: 5,
      background: true,
      backgroundColor: '#FFFFFF',
      backgroundOpacity: 92,
      animation: false,
    },
  },
  {
    id: 'vlog',
    labelKey: 'subs.preset.vlog',
    descKey: 'subs.preset.vlog.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'vlog',
      font: 'Montserrat SemiBold',
      fontSize: 54,
      color: '#FFFFFF',
      highlightColor: '#FDBA74',
      outlineColor: '#18181B',
      outlineWidth: 4,
      shadow: 1,
      positionY: 84,
      maxWords: 6,
      animation: false,
    },
  },
  {
    id: 'netflix',
    labelKey: 'subs.preset.netflix',
    descKey: 'subs.preset.netflix.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'netflix',
      font: 'Montserrat SemiBold',
      fontSize: 56,
      color: '#FFFFFF',
      highlightColor: '#E5E5E5',
      outlineColor: '#000000',
      outlineWidth: 0,
      shadow: 0,
      positionY: 88,
      maxWords: 7,
      background: true,
      backgroundColor: '#000000',
      backgroundOpacity: 68,
      animation: false,
    },
  },
  {
    id: 'impact',
    labelKey: 'subs.preset.impact',
    descKey: 'subs.preset.impact.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'impact',
      font: 'Anton',
      fontSize: 94,
      uppercase: true,
      color: '#FFFFFF',
      highlightColor: '#FDE047',
      outlineColor: '#000000',
      outlineWidth: 10,
      shadow: 0,
      positionY: 74,
      maxWords: 2,
      animation: true,
      letterSpacing: 1,
    },
  },
  {
    id: 'rose',
    labelKey: 'subs.preset.rose',
    descKey: 'subs.preset.rose.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'rose',
      font: 'Montserrat ExtraBold',
      fontSize: 66,
      uppercase: true,
      color: '#FFFFFF',
      highlightColor: '#FB7185',
      outlineColor: '#000000',
      outlineWidth: 6,
      shadow: 0,
      positionY: 78,
      maxWords: 3,
      animation: true,
      letterSpacing: 0.5,
    },
  },
  {
    id: 'mono',
    labelKey: 'subs.preset.mono',
    descKey: 'subs.preset.mono.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'mono',
      font: 'Consolas',
      fontSize: 48,
      color: '#E5E7EB',
      highlightColor: '#22D3EE',
      outlineColor: '#000000',
      outlineWidth: 0,
      shadow: 0,
      positionY: 84,
      maxWords: 4,
      background: true,
      backgroundColor: '#070B10',
      backgroundOpacity: 78,
      animation: false,
      letterSpacing: 0.5,
    },
  },
  {
    id: 'editorial',
    labelKey: 'subs.preset.editorial',
    descKey: 'subs.preset.editorial.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'editorial',
      font: 'Georgia',
      fontSize: 50,
      color: '#F8F5EF',
      highlightColor: '#F3C77B',
      outlineColor: '#000000',
      outlineWidth: 1,
      shadow: 2,
      positionY: 86,
      maxWords: 7,
      animation: false,
      letterSpacing: 0.4,
    },
  },
  {
    id: 'luxe',
    labelKey: 'subs.preset.luxe',
    descKey: 'subs.preset.luxe.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'luxe',
      font: 'Georgia',
      fontSize: 54,
      color: '#F7E7C1',
      highlightColor: '#D4AF37',
      outlineColor: '#000000',
      outlineWidth: 2,
      shadow: 3,
      positionY: 82,
      maxWords: 4,
      animation: false,
      letterSpacing: 2,
    },
  },
  {
    id: 'comic',
    labelKey: 'subs.preset.comic',
    descKey: 'subs.preset.comic.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'comic',
      font: 'Comic Sans MS',
      fontSize: 58,
      bold: true,
      color: '#111318',
      highlightColor: '#B91C1C',
      outlineColor: '#FFFFFF',
      outlineWidth: 0,
      shadow: 0,
      positionY: 84,
      maxWords: 5,
      background: true,
      backgroundColor: '#FDE047',
      backgroundOpacity: 94,
      animation: false,
    },
  },
  {
    id: 'brutal',
    labelKey: 'subs.preset.brutal',
    descKey: 'subs.preset.brutal.desc',
    style: {
      ...DEFAULT_SUBTITLE_STYLE,
      preset: 'brutal',
      font: 'Arial Black',
      fontSize: 76,
      uppercase: true,
      color: '#FFFFFF',
      highlightColor: '#FF3D3D',
      outlineColor: '#000000',
      outlineWidth: 8,
      shadow: 0,
      positionY: 76,
      maxWords: 3,
      animation: true,
      letterSpacing: 1,
    },
  },
];

export interface SubtitlePresetView {
  id: string;
  labelKey?: string;
  descKey?: string;
  name?: string;
  style: SubtitleStyle;
  custom: boolean;
}

/** Built-in presets followed by the user's custom presets. */
export function allSubtitlePresets(
  settings: Pick<Settings, 'customPresets'>,
): SubtitlePresetView[] {
  return [
    ...SUBTITLE_PRESETS.map((preset) => ({
      id: preset.id,
      labelKey: preset.labelKey,
      descKey: preset.descKey,
      style: preset.style,
      custom: false,
    })),
    ...(settings.customPresets ?? []).map((preset) => ({
      id: preset.id,
      name: preset.name,
      style: preset.style,
      custom: true,
    })),
  ];
}

/** Resolve the effective style for a project, including per-project overrides. */
export function resolveSubtitleStyleFor(
  params: Pick<GenerationParams, 'subtitlePreset' | 'subtitleStyle'>,
  settings: Pick<Settings, 'customPresets' | 'subtitleStyle'>,
): SubtitleStyle {
  const custom = settings.customPresets?.find((preset) => preset.id === params.subtitlePreset);
  const builtin = SUBTITLE_PRESETS.find((preset) => preset.id === params.subtitlePreset);
  let base: SubtitleStyle;
  if (custom) base = custom.style;
  else if (params.subtitlePreset === settings.subtitleStyle.preset) base = settings.subtitleStyle;
  else base = builtin?.style ?? settings.subtitleStyle;
  return { ...(params.subtitleStyle ?? base), preset: params.subtitlePreset };
}

export function isCustomPresetId(id: string): boolean {
  return /^custom:[A-Za-z0-9-]{4,64}$/.test(id);
}

/** Generate a unique id for a user-created subtitle preset. */
export function newCustomPresetId(): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `custom:${random}`;
}

/**
 * Split caption words into balanced lines using an approximate character
 * capacity. Keeping this shared between the ASS renderer and the live preview
 * avoids line-break differences between both.
 */
export function layoutCaptionLines(
  words: { text: string }[],
  capacity: number,
  uppercase = false,
): number[][] {
  const lines: number[][] = [];
  let current: number[] = [];
  let length = 0;
  words.forEach((word, index) => {
    const text = uppercase ? word.text.toLocaleUpperCase() : word.text;
    const needed = current.length === 0 ? text.length : text.length + 1;
    if (current.length > 0 && length + needed > capacity) {
      lines.push(current);
      current = [index];
      length = text.length;
    } else {
      current.push(index);
      length += needed;
    }
  });
  if (current.length) lines.push(current);

  // Avoid a lonely last word when the previous line can donate one word,
  // but only when doing so actually balances the two lines. Moving a word
  // blindly turns a balanced caption like "ÉTUDIANT QUI / INSCRIVAIT" into a
  // lopsided "ÉTUDIANT / QUI INSCRIVAIT".
  if (lines.length >= 2) {
    const last = lines[lines.length - 1];
    const previous = lines[lines.length - 2];
    if (last.length === 1 && previous.length > 1) {
      const textOf = (index: number): string => {
        const text = words[index].text;
        return uppercase ? text.toLocaleUpperCase() : text;
      };
      const lineChars = (line: number[]): number =>
        line.reduce((sum, index, k) => sum + textOf(index).length + (k > 0 ? 1 : 0), 0);
      const moved = previous[previous.length - 1];
      const before = lineChars(previous);
      const after = lineChars(last);
      const movedLength = textOf(moved).length;
      const balancedBefore = Math.abs(before - after);
      const balancedAfter = Math.abs(before - movedLength - 1 - (after + movedLength + 1));
      if (balancedAfter < balancedBefore) {
        last.unshift(previous.pop() as number);
      }
    }
  }
  return lines;
}

export const PIPELINE_STEPS = 8;
export const STEP_PROGRESS = [6, 34, 54, 60, 68, 93, 100, 100];

export function even(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2);
}

export function aspectValue(aspect: AspectRatio): number {
  return ASPECTS.find((a) => a.id === aspect)?.ratio ?? 9 / 16;
}

export function computeOutputSize(
  aspect: AspectRatio,
  quality: Quality,
  srcWidth: number,
  srcHeight: number,
): { width: number; height: number } {
  if (quality === '1080p') {
    if (aspect === '9:16') return { width: 1080, height: 1920 };
    if (aspect === '16:9') return { width: 1920, height: 1080 };
    return { width: 1080, height: 1080 };
  }
  if (quality === '720p') {
    if (aspect === '9:16') return { width: 720, height: 1280 };
    if (aspect === '16:9') return { width: 1280, height: 720 };
    return { width: 720, height: 720 };
  }
  // "original": native crop size for the requested aspect, never upscaled.
  const ratio = aspectValue(aspect);
  let w: number;
  let h: number;
  if (srcWidth / srcHeight > ratio) {
    h = even(srcHeight);
    w = even(h * ratio);
  } else {
    w = even(srcWidth);
    h = even(w / ratio);
  }
  return { width: w, height: h };
}

export function formatBytes(bytes: number, locale = 'fr'): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
  const units = locale === 'en' ? ['B', 'KB', 'MB', 'GB', 'TB'] : ['o', 'Ko', 'Mo', 'Go', 'To'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, i);
  return `${value.toLocaleString(locale === 'en' ? 'en-US' : 'fr-FR', {
    maximumFractionDigits: value >= 100 ? 0 : 1,
  })} ${units[i]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function formatTimestamp(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const ms = Math.round((s % 1) * 1000);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function parseTimestamp(value: string): number {
  const parts = value.trim().split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(value);
}

export function sanitizeFileName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80) || 'clip';
}

/** Approximate max characters per caption line at a given font size and frame width. */
export function captionCharCapacity(
  frameWidth: number,
  fontPx: number,
  lineFraction = 0.86,
): number {
  // 0.64 average glyph width is conservative for bold/uppercase Montserrat.
  return Math.max(6, Math.floor((frameWidth * lineFraction) / (fontPx * 0.64)));
}

/** Max caption line width as a fraction of the frame width. */
export function subtitleMaxLineFraction(style: Pick<SubtitleStyle, 'preset'>): number {
  // TikTok-style captions stay inside a narrow central column so the speaker
  // remains visible; other presets keep the wider default block.
  return style.preset === 'tiktok' ? 0.66 : 0.86;
}

/** Line height multiplier for a subtitle style (tight for TikTok captions). */
export function subtitleLineHeight(style: Pick<SubtitleStyle, 'preset'>): number {
  return style.preset === 'tiktok' ? 0.9 : SUBTITLE_LINE_HEIGHT;
}

export interface CaptionCue {
  start: number;
  end: number;
  words: { start: number; end: number; text: string }[];
}

/** Split word timings into short caption cues, respecting punctuation and pauses. */
export function buildCaptionCues(words: { start: number; end: number; word: string }[], maxWords: number): CaptionCue[] {
  const clean = words
    .map((w) => ({ start: w.start, end: w.end, text: w.word.trim() }))
    .filter((w) => w.text.length > 0 && Number.isFinite(w.start) && Number.isFinite(w.end));
  const cues: CaptionCue[] = [];
  let current: { start: number; end: number; text: string }[] = [];

  const flush = () => {
    if (current.length) {
      cues.push({ start: current[0].start, end: current[current.length - 1].end, words: current });
      current = [];
    }
  };

  for (let i = 0; i < clean.length; i++) {
    const word = clean[i];
    const prev = current[current.length - 1];
    if (prev) {
      const gap = word.start - prev.end;
      const cueDuration = word.end - current[0].start;
      if (gap > 0.55 || current.length >= maxWords || cueDuration > 2.8) flush();
    }
    current.push(word);
    if (/[.!?…]$/.test(word.text) && current.length >= 2) flush();
    else if (/[;:]$/.test(word.text) && current.length >= 4) flush();
  }
  flush();
  return cues;
}

export function rgbToAss(hex: string, alpha = 0): string {
  const clean = hex.replace('#', '');
  const r = clean.slice(0, 2) || 'FF';
  const g = clean.slice(2, 4) || 'FF';
  const b = clean.slice(4, 6) || 'FF';
  const a = Math.round(Math.min(255, Math.max(0, alpha))).toString(16).padStart(2, '0').toUpperCase();
  return `&H${a}${b}${g}${r}`.toUpperCase();
}

export function hexToRgba(hex: string, opacityPercent: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, opacityPercent / 100))})`;
}
