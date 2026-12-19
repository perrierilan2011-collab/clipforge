import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, Pause, Play, RotateCcw, Trash2 } from 'lucide-react';
import {
  buildCaptionCues,
  captionCharCapacity,
  fontUsesBoldFlag,
  hexToRgba,
  layoutCaptionLines,
  SUBTITLE_FONTS,
  subtitleLineHeight,
  subtitleMaxLineFraction,
  type SubtitlePresetView,
} from '../../shared/catalog';
import type { AspectRatio, SubtitleStyle, WordTiming } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { clamp } from '../lib/helpers';
import { Segmented, Toggle } from './ui';

/* ------------------------------------------------------------------ */
/* Overlay (mirrors the ASS renderer)                                  */
/* ------------------------------------------------------------------ */

export interface OverlayWord {
  word: string;
  start: number;
  end: number;
}

export function SubtitleOverlay({
  style,
  words,
  currentTime,
  holdAfterCue = 0.3,
}: {
  style: SubtitleStyle;
  words: OverlayWord[];
  currentTime: number;
  holdAfterCue?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 300, height: 534 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const cues = useMemo(() => buildCaptionCues(words, style.maxWords), [words, style.maxWords]);
  const activeCue = useMemo(() => {
    if (!cues.length) return null;
    let found = null as (typeof cues)[number] | null;
    for (const cue of cues) {
      if (currentTime >= cue.start - 0.12 && currentTime <= cue.end + holdAfterCue) {
        found = cue;
        break;
      }
      if (cue.start > currentTime + 0.12) break;
    }
    if (!found) {
      // keep the previous cue visible briefly during pauses
      for (let i = cues.length - 1; i >= 0; i--) {
        if (cues[i].end <= currentTime && currentTime - cues[i].end < 0.55) {
          found = cues[i];
          break;
        }
      }
    }
    return found;
  }, [cues, currentTime, holdAfterCue]);

  const { width, height } = size;
  const scale = height / 1080;
  const fontPx = Math.max(8, style.fontSize * scale);
  const capacity = captionCharCapacity(width, fontPx, subtitleMaxLineFraction(style));
  const outlinePx = style.background ? 0 : Math.max(0, style.outlineWidth * scale);
  const shadowPx = style.background ? 0 : Math.max(0, style.shadow * scale);
  const fontWeight = fontUsesBoldFlag(style.font, style.bold) ? 700 : 400;
  const family = `'${style.font}', 'Montserrat', 'Segoe UI', sans-serif`;

  let content: ReactNode = null;
  if (activeCue) {
    const activeIndex = (() => {
      let idx = -1;
      activeCue.words.forEach((w, i) => {
        if (currentTime >= w.start - 0.03) idx = i;
      });
      if (idx < 0 && currentTime >= activeCue.start - 0.05) idx = 0;
      return idx;
    })();
    // Wrap into lines respecting the same shared layout as the ASS renderer.
    const lines = layoutCaptionLines(
      activeCue.words.map((word) => ({ text: word.text })),
      capacity,
      style.uppercase,
    );

    const textStyle: CSSProperties = {
      fontFamily: family,
      fontWeight,
      fontSize: `${fontPx}px`,
      lineHeight: subtitleLineHeight(style),
      letterSpacing: `${style.letterSpacing * scale}px`,
      color: style.color,
      textTransform: style.uppercase ? 'uppercase' : 'none',
      WebkitTextStrokeWidth: `${outlinePx}px`,
      WebkitTextStrokeColor: style.outlineColor,
      paintOrder: 'stroke fill',
      textShadow:
        shadowPx > 0
          ? `${(shadowPx * 0.6).toFixed(1)}px ${(shadowPx * 0.8).toFixed(1)}px ${(shadowPx * 1.4).toFixed(1)}px ${
              style.preset === 'neon' ? hexToRgba(style.outlineColor, 75) : 'rgba(0,0,0,0.72)'
            }`
          : 'none',
    };

    const pillStyle: CSSProperties = style.background
      ? {
          backgroundColor: hexToRgba(style.backgroundColor, style.backgroundOpacity),
          padding: `${fontPx * 0.14}px ${fontPx * 0.34}px`,
          borderRadius: `${Math.max(4, fontPx * 0.22)}px`,
          display: 'inline-block',
        }
      : {};

    content = (
      <div className="overlay-caption" style={{ ...textStyle, ...pillStyle }}>
        {lines.map((line, li) => (
          <div key={li} className="overlay-line">
            {line.map((wi, k) => {
              const w = activeCue.words[wi];
              const isActive = wi === activeIndex;
              const text = style.uppercase ? w.text.toLocaleUpperCase() : w.text;
              return (
                <span key={wi} className={`overlay-word ${isActive ? 'is-active' : ''}`}>
                  <span
                    style={{
                      color: isActive ? style.highlightColor : style.color,
                      display: 'inline-block',
                      transform: isActive && style.animation ? 'scale(1.1)' : 'scale(1)',
                      transition: style.animation ? 'transform 120ms cubic-bezier(.2,.9,.3,1.4)' : undefined,
                      WebkitTextStrokeColor: isActive ? style.highlightColor : style.outlineColor,
                    }}
                  >
                    {text}
                  </span>
                  {k < line.length - 1 ? ' ' : ''}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    );
  }

  const top = clamp(style.positionY, 4, 96);
  return (
    <div ref={ref} className="subtitle-overlay">
      {content && (
        <div className="subtitle-overlay-anchor" style={{ top: `${top}%` }}>
          {content}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Demo words                                                          */
/* ------------------------------------------------------------------ */

function buildDemoWords(texts: string[], pauseBetween = 0.55): OverlayWord[] {
  const words: OverlayWord[] = [];
  let t = 0.3;
  for (const text of texts) {
    const tokens = text.split(/\s+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const base = 0.2 + Math.min(0.42, token.replace(/[^\p{L}\p{N}]/gu, '').length * 0.045);
      const dur = /[.!?…]$/.test(token) ? base + 0.22 : /[,;:]$/.test(token) ? base + 0.12 : base;
      words.push({ word: token, start: t, end: t + dur });
      t += dur;
    }
    t += pauseBetween;
  }
  return words;
}

export function useDemoWords(): { words: OverlayWord[]; total: number } {
  const { t } = useApp();
  const demoText = `${t('subs.demo.1')} ${t('subs.demo.2')} ${t('subs.demo.3')}`;
  return useMemo(() => {
    // Split on sentence boundaries to add natural pauses between demo sentences.
    const sentences = demoText.split(/(?<=[.!?…])\s+/).filter(Boolean);
    const words = buildDemoWords(sentences.length ? sentences : [demoText]);
    const total = (words[words.length - 1]?.end ?? 5) + 0.9;
    return { words, total };
  }, [demoText]);
}

/* ------------------------------------------------------------------ */
/* Live preview stage                                                  */
/* ------------------------------------------------------------------ */

export function SubtitlePreview({
  style,
  aspect = '9:16',
  height = 520,
  showControls = true,
  rounded = true,
  backgroundImage = null,
}: {
  style: SubtitleStyle;
  aspect?: AspectRatio;
  height?: number;
  showControls?: boolean;
  rounded?: boolean;
  backgroundImage?: string | null;
}) {
  const { words, total } = useDemoWords();
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const startRef = useRef(performance.now());
  const timeRef = useRef(0);
  timeRef.current = time;

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const loop = () => {
      const elapsed = (performance.now() - startRef.current) / 1000;
      let next = elapsed;
      if (next >= total) {
        startRef.current = performance.now();
        next = 0;
      }
      setTime(next);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
    } else {
      startRef.current = performance.now() - timeRef.current * 1000;
      setPlaying(true);
    }
  };
  const restart = () => {
    startRef.current = performance.now();
    setTime(0);
    setPlaying(true);
  };

  const ratio = aspect === '9:16' ? '9 / 16' : aspect === '16:9' ? '16 / 9' : '1 / 1';
  const ratioValue = aspect === '9:16' ? 9 / 16 : aspect === '16:9' ? 16 / 9 : 1;
  const stageStyle: CSSProperties =
    aspect === '16:9'
      ? { aspectRatio: ratio, width: '100%', height: 'auto', maxHeight: height }
      : { aspectRatio: ratio, height, width: Math.round(height * ratioValue) };
  return (
    <div className="subs-preview">
      <div className={`subs-stage ${rounded ? 'subs-stage-rounded' : ''}`} style={stageStyle}>
        <div className="subs-stage-bg">
          {backgroundImage ? (
            <>
              <img className="subs-stage-photo" src={backgroundImage} alt="" />
              <div className="subs-stage-scrim" />
            </>
          ) : (
            <>
              <div className="subs-orb subs-orb-1" />
              <div className="subs-orb subs-orb-2" />
              <div className="subs-orb subs-orb-3" />
              <div className="subs-grid" />
              <div className="subs-person">
                <div className="subs-person-head" />
                <div className="subs-person-body" />
              </div>
            </>
          )}
        </div>
        <SubtitleOverlay style={style} words={words} currentTime={time} />
        {showControls && (
          <div className="subs-stage-controls">
            <button type="button" className="icon-btn glass-btn" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <button type="button" className="icon-btn glass-btn" onClick={restart} aria-label="Restart">
              <RotateCcw size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Style editor                                                        */
/* ------------------------------------------------------------------ */

const COLOR_FONTS = ['Montserrat', 'Montserrat Medium', 'Montserrat SemiBold', 'Montserrat ExtraBold', 'Montserrat Black', 'Bebas Neue', 'Anton'];

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="color-input">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} />
        <span className="color-swatch" style={{ background: value }} />
        <span className="color-hex">{value}</span>
      </span>
    </label>
  );
}

const FONTS_CATALOG_URL = 'https://perrierilan2011-collab.github.io/clipforge/fonts.html';

function FontPicker({ value, onChange }: { value: string; onChange: (font: string) => void }) {
  const { t, fonts } = useApp();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matches = (label: string) => !q || label.toLowerCase().includes(q);
  const bundled = SUBTITLE_FONTS.filter((font) => font.bundled && matches(font.label));
  const bundledIds = new Set(SUBTITLE_FONTS.map((font) => font.id));
  const installed = fonts.installed.filter((font) => !bundledIds.has(font.family) && matches(font.family));
  const system = SUBTITLE_FONTS.filter((font) => !font.bundled && matches(font.label));
  const totalResults = bundled.length + installed.length;
  return (
    <div className="font-picker">
      <input
        className="input font-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('subs.searchFont')}
        aria-label={t('subs.searchFont')}
      />
      {totalResults === 0 ? (
        <div className="font-empty">{t('subs.noFontFound')}</div>
      ) : (
        <div className="font-grid font-grid-scroll">
          {bundled.map((font) => (
            <button
              key={font.id}
              type="button"
              className={`font-card ${value === font.id ? 'is-active' : ''}`}
              onClick={() => onChange(font.id)}
              style={{ fontFamily: `'${font.id}', 'Montserrat', sans-serif` }}
            >
              <span className="font-card-check">{value === font.id && <Check size={11} strokeWidth={3} />}</span>
              <span className="font-card-sample">Aa</span>
              <span className="font-card-name">{font.label}</span>
            </button>
          ))}
          {installed.map((font) => (
            <button
              key={font.id}
              type="button"
              className={`font-card ${value === font.family ? 'is-active' : ''}`}
              onClick={() => onChange(font.family)}
              style={{ fontFamily: `'${font.family}', 'Montserrat', sans-serif` }}
              title={`${font.family} · ${font.category}`}
            >
              <span className="font-card-check">{value === font.family && <Check size={11} strokeWidth={3} />}</span>
              <span className="font-card-sample">Aa</span>
              <span className="font-card-name">{font.family}</span>
            </button>
          ))}
        </div>
      )}
      {installed.length > 0 && (
        <div className="font-installed-note">
          {t('subs.installedFontsCount', { count: fonts.installed.length })}
        </div>
      )}
      <details className="font-more">
        <summary>{t('subs.moreFonts')}</summary>
        <div className="font-chips">
          {system.map((font) => (
            <button
              key={font.id}
              type="button"
              className={`font-chip ${value === font.id ? 'is-active' : ''}`}
              onClick={() => onChange(font.id)}
              style={{ fontFamily: `'${font.id}', sans-serif` }}
            >
              {value === font.id && <Check size={11} strokeWidth={3} />}
              {font.label}
            </button>
          ))}
        </div>
      </details>
      <button
        type="button"
        className="btn btn-outline btn-sm btn-block font-catalog-btn"
        onClick={() => void window.clipforge.app.openExternal(FONTS_CATALOG_URL)}
      >
        {t('subs.installMoreFonts')}
      </button>
    </div>
  );
}

export function SubtitleEditor({
  style,
  onChange,
}: {
  style: SubtitleStyle;
  onChange: (style: SubtitleStyle) => void;
}) {
  const { t } = useApp();
  const patch = (p: Partial<SubtitleStyle>) => onChange({ ...style, ...p });

  return (
    <div className="subs-editor-grid">
      <div className="subs-editor-block">
        <div className="editor-block-title">{t('subs.font')}</div>
        <FontPicker value={style.font} onChange={(font) => patch({ font })} />
        <div className="slider-row">
          <div className="slider-head">
            <span className="field-label">{t('subs.fontSize')}</span>
            <span className="slider-value">{style.fontSize} px</span>
          </div>
          <input
            type="range"
            min={24}
            max={120}
            step={1}
            value={style.fontSize}
            onChange={(e) => patch({ fontSize: Number(e.target.value) })}
          />
        </div>
        <div className="editor-toggles">
          <div className="toggle-row">
            <span>{t('subs.bold')}</span>
            <Toggle checked={style.bold} onChange={(v) => patch({ bold: v })} />
          </div>
          <div className="toggle-row">
            <span>{t('subs.uppercase')}</span>
            <Toggle checked={style.uppercase} onChange={(v) => patch({ uppercase: v })} />
          </div>
        </div>
      </div>

      <div className="subs-editor-block">
        <div className="editor-block-title">{t('subs.colors')}</div>
        <ColorField label={t('subs.color')} value={style.color} onChange={(v) => patch({ color: v })} />
        <ColorField label={t('subs.highlight')} value={style.highlightColor} onChange={(v) => patch({ highlightColor: v })} />
        <ColorField label={t('subs.outline')} value={style.outlineColor} onChange={(v) => patch({ outlineColor: v })} />
        <div className="slider-row">
          <div className="slider-head">
            <span className="field-label">{t('subs.outlineWidth')}</span>
            <span className="slider-value">{style.outlineWidth}</span>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            step={0.5}
            value={style.outlineWidth}
            onChange={(e) => patch({ outlineWidth: Number(e.target.value) })}
          />
        </div>
        <div className="slider-row">
          <div className="slider-head">
            <span className="field-label">{t('subs.shadow')}</span>
            <span className="slider-value">{style.shadow}</span>
          </div>
          <input
            type="range"
            min={0}
            max={8}
            step={0.5}
            value={style.shadow}
            onChange={(e) => patch({ shadow: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="subs-editor-block">
        <div className="editor-block-title">{t('subs.position')}</div>
        <Segmented
          options={[
            { value: 'top', label: t('subs.position.top') },
            { value: 'center', label: t('subs.position.center') },
            { value: 'bottom', label: t('subs.position.bottom') },
          ]}
          value={style.position}
          onChange={(position) =>
            patch({
              position,
              positionY: position === 'top' ? 18 : position === 'center' ? 50 : 82,
            })
          }
        />
        <div className="slider-row">
          <div className="slider-head">
            <span className="field-label">{t('subs.positionY')}</span>
            <span className="slider-value">{style.positionY} %</span>
          </div>
          <input
            type="range"
            min={8}
            max={94}
            step={1}
            value={style.positionY}
            onChange={(e) => patch({ positionY: Number(e.target.value) })}
          />
        </div>
        <div className="slider-row">
          <div className="slider-head">
            <span className="field-label">{t('subs.maxWords')}</span>
            <span className="slider-value">{style.maxWords}</span>
          </div>
          <input
            type="range"
            min={1}
            max={8}
            step={1}
            value={style.maxWords}
            onChange={(e) => patch({ maxWords: Number(e.target.value) })}
          />
        </div>
        <div className="slider-row">
          <div className="slider-head">
            <span className="field-label">{t('subs.letterSpacing')}</span>
            <span className="slider-value">{style.letterSpacing} px</span>
          </div>
          <input
            type="range"
            min={-2}
            max={12}
            step={0.5}
            value={style.letterSpacing}
            onChange={(e) => patch({ letterSpacing: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="subs-editor-block">
        <div className="editor-block-title">{t('subs.background')}</div>
        <div className="toggle-row">
          <span>{t('subs.background')}</span>
          <Toggle checked={style.background} onChange={(v) => patch({ background: v })} />
        </div>
        {style.background && (
          <>
            <ColorField
              label={t('subs.backgroundColor')}
              value={style.backgroundColor}
              onChange={(v) => patch({ backgroundColor: v })}
            />
            <div className="slider-row">
              <div className="slider-head">
                <span className="field-label">{t('subs.backgroundOpacity')}</span>
                <span className="slider-value">{style.backgroundOpacity} %</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={style.backgroundOpacity}
                onChange={(e) => patch({ backgroundOpacity: Number(e.target.value) })}
              />
            </div>
          </>
        )}
        <div className="toggle-row" style={{ marginTop: 6 }}>
          <span>{t('subs.animation')}</span>
          <Toggle checked={style.animation} onChange={(v) => patch({ animation: v })} />
        </div>
      </div>
    </div>
  );
}

export function PresetGrid({
  presets,
  activePreset,
  onSelect,
  onDelete,
  compact = false,
}: {
  presets: SubtitlePresetView[];
  activePreset: string;
  onSelect: (preset: SubtitlePresetView) => void;
  onDelete?: (preset: SubtitlePresetView) => void;
  compact?: boolean;
}) {
  const { t } = useApp();
  return (
    <div className={`preset-grid ${compact ? 'is-compact' : ''}`}>
      {presets.map((preset) => (
        <div key={preset.id} className={`preset-card-wrap ${activePreset === preset.id ? 'is-active' : ''}`}>
          <button
            type="button"
            className="preset-card"
            aria-pressed={activePreset === preset.id}
            onClick={() => onSelect(preset)}
          >
            {activePreset === preset.id && (
              <span className="preset-selected" aria-hidden="true">
                <Check size={10} strokeWidth={3} />
              </span>
            )}
            <div className="preset-sample" style={{ background: 'linear-gradient(135deg,#15171c,#1d222b 55%,#2a3342)' }}>
              <span
                style={{
                  fontFamily: `'${preset.style.font}', 'Montserrat', sans-serif`,
                  color: preset.style.color,
                  fontWeight: preset.style.bold ? 700 : 400,
                  textTransform: preset.style.uppercase ? 'uppercase' : 'none',
                  textShadow:
                    preset.style.outlineWidth >= 5
                      ? `0 0 2px ${preset.style.outlineColor}, 0 2px 0 ${preset.style.outlineColor}`
                      : '0 1px 4px rgba(0,0,0,.6)',
                  background: preset.style.background
                    ? hexToRgba(preset.style.backgroundColor, preset.style.backgroundOpacity)
                    : 'transparent',
                  padding: preset.style.background ? '2px 8px' : 0,
                  borderRadius: 6,
                  fontSize: clamp(preset.style.fontSize * 0.25, 11, 22),
                  letterSpacing: preset.style.letterSpacing * 0.4,
                }}
              >
                Aa <span style={{ color: preset.style.highlightColor }}>Clip</span>
              </span>
            </div>
            <div className="preset-name">
              {preset.custom ? preset.name : t(preset.labelKey as any)}
              {preset.custom && <span className="preset-tag">{t('common.custom')}</span>}
            </div>
            <div className="preset-desc">
              {preset.custom ? t('subs.customPresetDesc') : t(preset.descKey as any)}
            </div>
          </button>
          {preset.custom && onDelete && (
            <button
              type="button"
              className="preset-delete"
              title={t('subs.deletePreset')}
              aria-label={t('subs.deletePreset')}
              onClick={() => onDelete(preset)}
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export { COLOR_FONTS };
