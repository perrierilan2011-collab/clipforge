import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  AI_SUBTITLE_PRESET_ID,
  ASPECTS,
  CLIP_STYLES,
  DEFAULT_SUBTITLE_STYLE,
  isCustomPresetId,
  QUALITIES,
  resolveSubtitleStyleFor,
  SUBTITLE_PRESETS,
  WHISPER_LANGUAGES,
  WHISPER_MODELS,
} from '../shared/catalog';
import type {
  CustomSubtitlePreset,
  GenerationParams,
  Settings,
  SubtitleStyle,
  WhisperModelId,
} from '../shared/types';
import { DEFAULT_MUSIC, normalizeMusicOptions } from '../shared/music';
import { getAllSettingRaws, setSettingRaw } from './db';
import { getPaths, ensureDir } from './paths';

export function defaultSettings(): Settings {
  const p = getPaths();
  return {
    language: 'fr',
    clipsDir: p.clipsDefault,
    exportQuality: '1080p',
    defaultAspect: '9:16',
    defaultFormat: '9:16',
    defaultClipCount: 3,
    defaultClipDuration: 30,
    defaultStyle: 'auto',
    whisperModel: 'small',
    whisperLanguage: 'auto',
    whisperDevice: 'auto',
    whisperCompute: 'auto',
    ollamaPort: 11434,
    ollamaModel: 'qwen2.5:3b',
    ollamaTemperature: 0.3,
    ollamaEnabled: true,
    hwAccel: 'auto',
    concurrentJobs: 1,
    launchAtLogin: false,
    notifications: true,
    subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE },
    customPresets: [],
    socialSettings: {
      enabled: true,
      defaultDelaySeconds: 300,
      defaultJitterSeconds: 30,
      defaultStartDelaySeconds: 60,
      defaultMaxPerDay: 0,
      retryLimit: 3,
      retryDelayMinutes: 10,
      notifyOnPublish: true,
    },
    autoResume: false,
    keepSourceFiles: true,
    updateFeedUrl: '',
    setupCompleted: false,
    firstRunDone: false,
    welcomeSeen: false,
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeColor(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) return value.toUpperCase();
  return fallback;
}

export function normalizeSubtitleStyle(input: Partial<SubtitleStyle> | undefined, base: SubtitleStyle): SubtitleStyle {
  const merged = { ...base, ...(input ?? {}) };
  const presetIds = new Set(SUBTITLE_PRESETS.map((p) => p.id));
  const preset =
    typeof merged.preset === 'string' &&
    (presetIds.has(merged.preset) || isCustomPresetId(merged.preset) || merged.preset === AI_SUBTITLE_PRESET_ID)
      ? merged.preset
      : base.preset;
  const position = merged.position === 'top' || merged.position === 'center' || merged.position === 'bottom'
    ? merged.position
    : base.position;
  const validFont =
    typeof merged.font === 'string' && /^[A-Za-z0-9 _.'-]{1,64}$/.test(merged.font) ? merged.font : base.font;
  return {
    preset,
    font: validFont,
    fontSize: Math.round(clampNumber(merged.fontSize, 20, 140, base.fontSize)),
    bold: !!merged.bold,
    uppercase: !!merged.uppercase,
    color: normalizeColor(merged.color, base.color),
    highlightColor: normalizeColor(merged.highlightColor, base.highlightColor),
    outlineColor: normalizeColor(merged.outlineColor, base.outlineColor),
    outlineWidth: Math.round(clampNumber(merged.outlineWidth, 0, 16, base.outlineWidth) * 2) / 2,
    shadow: Math.round(clampNumber(merged.shadow, 0, 12, base.shadow) * 2) / 2,
    position,
    positionY: Math.round(clampNumber(merged.positionY, 0, 100, base.positionY)),
    maxWords: Math.round(clampNumber(merged.maxWords, 1, 8, base.maxWords)),
    background: !!merged.background,
    backgroundColor: normalizeColor(merged.backgroundColor, base.backgroundColor),
    backgroundOpacity: Math.round(clampNumber(merged.backgroundOpacity, 0, 100, base.backgroundOpacity)),
    animation: !!merged.animation,
    letterSpacing: Math.round(clampNumber(merged.letterSpacing, -5, 15, base.letterSpacing)),
  };
}

export function normalizeCustomPresets(input: unknown): CustomSubtitlePreset[] {
  if (!Array.isArray(input)) return [];
  const out: CustomSubtitlePreset[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<CustomSubtitlePreset>;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!isCustomPresetId(id) || seen.has(id)) continue;
    const name = String(item.name ?? '').trim().slice(0, 40);
    if (!name) continue;
    const base = { ...DEFAULT_SUBTITLE_STYLE, preset: id };
    const style = normalizeSubtitleStyle(item.style, base);
    out.push({
      id,
      name,
      style: { ...style, preset: id },
      createdAt:
        typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
    });
    seen.add(id);
  }
  return out;
}

export function normalizeSocialSettings(
  input: Partial<Settings['socialSettings']> | undefined,
  base: Settings['socialSettings'],
): Settings['socialSettings'] {
  const merged = { ...base, ...(input ?? {}) };
  return {
    enabled: merged.enabled !== false,
    defaultDelaySeconds: Math.round(clampNumber(merged.defaultDelaySeconds, 0, 604800, base.defaultDelaySeconds)),
    defaultJitterSeconds: Math.round(clampNumber(merged.defaultJitterSeconds, 0, 3600, base.defaultJitterSeconds)),
    defaultStartDelaySeconds: Math.round(clampNumber(merged.defaultStartDelaySeconds, 0, 86400, base.defaultStartDelaySeconds)),
    defaultMaxPerDay: Math.round(clampNumber(merged.defaultMaxPerDay, 0, 1000, base.defaultMaxPerDay)),
    retryLimit: Math.round(clampNumber(merged.retryLimit, 0, 20, base.retryLimit)),
    retryDelayMinutes: Math.round(clampNumber(merged.retryDelayMinutes, 1, 1440, base.retryDelayMinutes)),
    notifyOnPublish: merged.notifyOnPublish !== false,
  };
}

let settingsCache: Settings | null = null;

export function getSettings(): Settings {
  if (settingsCache) return settingsCache;
  const defaults = defaultSettings();
  const stored = getAllSettingRaws();
  const merged: Settings = { ...defaults };
  const boolKeys: (keyof Settings)[] = [
    'launchAtLogin',
    'notifications',
    'ollamaEnabled',
    'autoResume',
    'keepSourceFiles',
    'setupCompleted',
    'firstRunDone',
    'welcomeSeen',
  ];
  const numKeys: (keyof Settings)[] = [
    'defaultClipCount',
    'defaultClipDuration',
    'ollamaPort',
    'ollamaTemperature',
    'concurrentJobs',
  ];
  const strKeys: (keyof Settings)[] = [
    'language',
    'clipsDir',
    'exportQuality',
    'defaultAspect',
    'defaultFormat',
    'defaultStyle',
    'whisperModel',
    'whisperLanguage',
    'whisperDevice',
    'whisperCompute',
    'ollamaModel',
    'hwAccel',
    'updateFeedUrl',
  ];
  for (const key of boolKeys) {
    if (typeof stored[key] === 'boolean') (merged as unknown as Record<string, unknown>)[key] = stored[key];
  }
  for (const key of numKeys) {
    if (typeof stored[key] === 'number') (merged as unknown as Record<string, unknown>)[key] = stored[key];
  }
  for (const key of strKeys) {
    if (typeof stored[key] === 'string') (merged as unknown as Record<string, unknown>)[key] = stored[key];
  }
  merged.subtitleStyle = normalizeSubtitleStyle(
    stored.subtitleStyle as Partial<SubtitleStyle> | undefined,
    defaults.subtitleStyle,
  );
  merged.customPresets = normalizeCustomPresets(stored.customPresets);
  merged.socialSettings = normalizeSocialSettings(
    stored.socialSettings as Partial<Settings['socialSettings']> | undefined,
    defaults.socialSettings,
  );
  // Sanitize / repair stored values.
  settingsCache = sanitizeSettings(merged, defaults);
  if (!settingsCache.clipsDir || !fs.existsSync(settingsCache.clipsDir)) {
    try {
      ensureDir(settingsCache.clipsDir);
    } catch {
      settingsCache.clipsDir = defaults.clipsDir;
    }
  }
  return settingsCache;
}

function sanitizeSettings(s: Settings, defaults: Settings): Settings {
  const next: Settings = { ...s };
  if (next.language !== 'fr' && next.language !== 'en') next.language = defaults.language;
  if (!QUALITIES.some((q) => q.id === next.exportQuality)) next.exportQuality = defaults.exportQuality;
  if (!ASPECTS.some((a) => a.id === next.defaultAspect)) next.defaultAspect = defaults.defaultAspect;
  if (!ASPECTS.some((a) => a.id === next.defaultFormat)) next.defaultFormat = defaults.defaultFormat;
  if (!CLIP_STYLES.some((st) => st.id === next.defaultStyle)) next.defaultStyle = defaults.defaultStyle;
  next.defaultClipCount = Math.round(clampNumber(next.defaultClipCount, 1, 50, defaults.defaultClipCount));
  next.defaultClipDuration = Math.round(clampNumber(next.defaultClipDuration, 5, 300, defaults.defaultClipDuration));
  if (!WHISPER_MODELS.some((m) => m.id === next.whisperModel)) next.whisperModel = defaults.whisperModel;
  if (!WHISPER_LANGUAGES.some((l) => l.id === next.whisperLanguage)) next.whisperLanguage = 'auto';
  if (!['auto', 'cpu', 'cuda'].includes(next.whisperDevice)) next.whisperDevice = 'auto';
  if (!['auto', 'int8', 'float16', 'int8_float16'].includes(next.whisperCompute)) next.whisperCompute = 'auto';
  next.ollamaPort = Math.round(clampNumber(next.ollamaPort, 1024, 65535, defaults.ollamaPort));
  next.ollamaTemperature = clampNumber(next.ollamaTemperature, 0, 1.5, defaults.ollamaTemperature);
  if (!next.ollamaModel || typeof next.ollamaModel !== 'string') next.ollamaModel = defaults.ollamaModel;
  if (!['auto', 'nvenc', 'amf', 'qsv', 'cpu'].includes(next.hwAccel)) next.hwAccel = 'auto';
  next.concurrentJobs = Math.round(clampNumber(next.concurrentJobs, 1, 4, defaults.concurrentJobs));
  next.updateFeedUrl = typeof next.updateFeedUrl === 'string' ? next.updateFeedUrl.trim() : '';
  if (typeof next.clipsDir !== 'string' || !next.clipsDir.trim()) next.clipsDir = defaults.clipsDir;
  next.customPresets = normalizeCustomPresets(next.customPresets);
  next.socialSettings = normalizeSocialSettings(next.socialSettings, defaults.socialSettings);
  return next;
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const current = getSettings();
  const defaults = defaultSettings();
  const candidate: Settings = { ...current, ...patch };
  if (patch.subtitleStyle) {
    candidate.subtitleStyle = normalizeSubtitleStyle(patch.subtitleStyle, current.subtitleStyle);
  }
  if (patch.customPresets) {
    candidate.customPresets = normalizeCustomPresets(patch.customPresets);
  }
  if (patch.socialSettings) {
    candidate.socialSettings = normalizeSocialSettings(patch.socialSettings, current.socialSettings);
  }
  const next = sanitizeSettings(candidate, defaults);
  if (patch.clipsDir !== undefined) {
    ensureDir(next.clipsDir);
  }
  const keys: (keyof Settings)[] = [
    'language',
    'clipsDir',
    'exportQuality',
    'defaultAspect',
    'defaultFormat',
    'defaultClipCount',
    'defaultClipDuration',
    'defaultStyle',
    'whisperModel',
    'whisperLanguage',
    'whisperDevice',
    'whisperCompute',
    'ollamaPort',
    'ollamaModel',
    'ollamaTemperature',
    'ollamaEnabled',
    'hwAccel',
    'concurrentJobs',
    'launchAtLogin',
    'notifications',
    'subtitleStyle',
    'customPresets',
    'socialSettings',
    'autoResume',
    'keepSourceFiles',
    'updateFeedUrl',
    'setupCompleted',
    'firstRunDone',
    'welcomeSeen',
  ];
  for (const key of keys) {
    if (patch[key] !== undefined || key === 'subtitleStyle') {
      if (JSON.stringify(current[key]) !== JSON.stringify(next[key])) {
        setSettingRaw(key, next[key]);
      }
    }
  }
  settingsCache = next;
  if (patch.launchAtLogin !== undefined && patch.launchAtLogin !== current.launchAtLogin) {
    applyLaunchAtLogin(next.launchAtLogin);
  }
  return next;
}

export function applyLaunchAtLogin(enabled: boolean): void {
  try {
    if (!app.isPackaged) return;
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: process.execPath,
      args: ['--hidden'],
    });
  } catch {
    // Non fatal
  }
}

/** Resolve the subtitle style to use for a project render. */
export function resolveSubtitleStyle(params: GenerationParams, settings: Settings): SubtitleStyle {
  return resolveSubtitleStyleFor(params, settings);
}

export function defaultGenerationParams(settings: Settings): GenerationParams {
  return {
    clipCount: settings.defaultClipCount,
    clipDuration: settings.defaultClipDuration,
    aspect: settings.defaultAspect,
    quality: settings.exportQuality,
    style: settings.defaultStyle,
    reframe: 'auto',
    effects: { zoom: false, fade: true, vignette: false, montage: 'dynamic' },
    music: { ...DEFAULT_MUSIC },
    subtitlesEnabled: true,
    subtitlePreset: settings.subtitleStyle.preset,
    reviewBeforeRender: false,
  };
}

export function normalizeGenerationParams(input: Partial<GenerationParams> | undefined, settings: Settings): GenerationParams {
  const base = defaultGenerationParams(settings);
  const p = { ...base, ...(input ?? {}) };
  const validPresets = new Set([
    ...SUBTITLE_PRESETS.map((s) => s.id),
    ...(settings.customPresets ?? []).map((s) => s.id),
    base.subtitlePreset,
  ]);
  const subtitlePreset = validPresets.has(p.subtitlePreset) ? p.subtitlePreset : base.subtitlePreset;
  const baseStyle = resolveSubtitleStyleFor({ subtitlePreset, subtitleStyle: null }, settings);
  const subtitleStyle =
    p.subtitleStyle && typeof p.subtitleStyle === 'object'
      ? normalizeSubtitleStyle(p.subtitleStyle, baseStyle)
      : undefined;
  const out: GenerationParams = {
    clipCount: Math.round(clampNumber(p.clipCount, 1, 50, base.clipCount)),
    clipDuration: Math.round(clampNumber(p.clipDuration, 5, 300, base.clipDuration)),
    aspect: ASPECTS.some((a) => a.id === p.aspect) ? p.aspect : base.aspect,
    quality: QUALITIES.some((q) => q.id === p.quality) ? p.quality : base.quality,
    style: CLIP_STYLES.some((s) => s.id === p.style) ? p.style : base.style,
    reframe: p.reframe === 'center' ? 'center' : 'auto',
    effects: {
      zoom: !!p.effects?.zoom,
      fade: p.effects?.fade !== false,
      vignette: !!p.effects?.vignette,
      montage:
        p.effects?.montage === 'off' || p.effects?.montage === 'soft' || p.effects?.montage === 'dynamic'
          ? p.effects.montage
          : 'dynamic',
    },
    music: normalizeMusicOptions(p.music),
    subtitlesEnabled: p.subtitlesEnabled !== false,
    subtitlePreset,
    subtitleStyle: subtitleStyle ? { ...subtitleStyle, preset: subtitlePreset } : undefined,
    reviewBeforeRender: !!p.reviewBeforeRender,
  };
  return out;
}

export function getWhisperModelDir(model: WhisperModelId): string {
  return path.join(getPaths().whisperModels, model);
}


/** Reads quality/usage choices written by the Windows installer (one-shot). */
export function applyInstallerPreferences(): void {
  const file = path.join(getPaths().userData, 'installer-prefs.json');
  if (!fs.existsSync(file)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { profile?: string; quality?: string };
    const profiles: Record<string, { whisperModel: WhisperModelId; ollamaModel: string; ollamaEnabled: boolean }> = {
      balanced: { whisperModel: 'small', ollamaModel: 'qwen2.5:3b', ollamaEnabled: true },
      fast: { whisperModel: 'base', ollamaModel: 'qwen2.5:1.5b', ollamaEnabled: true },
      max: { whisperModel: 'large-v3', ollamaModel: 'mistral:7b', ollamaEnabled: true },
      local: { whisperModel: 'small', ollamaModel: 'qwen2.5:3b', ollamaEnabled: false },
    };
    const patch: Partial<Settings> = {};
    const profile = typeof raw.profile === 'string' ? profiles[raw.profile.toLowerCase()] : undefined;
    if (profile) {
      patch.whisperModel = profile.whisperModel;
      patch.ollamaModel = profile.ollamaModel;
      patch.ollamaEnabled = profile.ollamaEnabled;
    }
    if (raw.quality === '720p' || raw.quality === '1080p' || raw.quality === 'original') {
      patch.exportQuality = raw.quality;
    }
    if (Object.keys(patch).length) {
      updateSettings(patch);
      console.info('[ClipForge] Applied installer preferences', patch);
    }
  } catch (err) {
    console.warn('[ClipForge] Could not read installer preferences', err);
  } finally {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      // ignore
    }
  }
}
