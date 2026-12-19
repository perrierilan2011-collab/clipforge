import fs from 'node:fs';
import path from 'node:path';
import {
  buildCaptionCues,
  captionCharCapacity,
  fontUsesBoldFlag,
  layoutCaptionLines,
  rgbToAss,
  subtitleLineHeight,
  subtitleMaxLineFraction,
} from '../../shared/catalog';
import type { SubtitleStyle, WordTiming } from '../../shared/types';
import { assFontSizeFactor, fontTextWidthEm } from '../font-metrics';

export interface AssBuildResult {
  ass: string;
  captions: WordTiming[];
  cueCount: number;
  events: number;
  fontPx: number;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, '/')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function assTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100 + 1e-6);
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(Math.min(99, cs)).padStart(2, '0')}`;
}

/** Whisper sometimes emits French elisions as two tokens ("n" + "'est"). */
function mergeElisions(words: WordTiming[]): WordTiming[] {
  const out: WordTiming[] = [];
  for (const raw of words) {
    const word = raw.word.trim();
    if (!word) continue;
    const prev = out[out.length - 1];
    if (prev && word.length > 1 && /^['’]/.test(word)) {
      prev.word += word;
      prev.end = Math.max(prev.end, raw.end);
      continue;
    }
    out.push({ ...raw, word });
  }
  return out;
}

export function roundedRectPath(w: number, h: number, radiusIn: number): string {
  const r = Math.max(0, Math.min(radiusIn, w / 2, h / 2));
  if (r < 0.5) {
    return `m 0 0 l ${w.toFixed(1)} 0 l ${w.toFixed(1)} ${h.toFixed(1)} l 0 ${h.toFixed(1)}`;
  }
  const steps = 6;
  const pts: [number, number][] = [];
  const corners: [number, number, number][] = [
    [w - r, r, -Math.PI / 2],
    [w - r, h - r, 0],
    [r, h - r, Math.PI / 2],
    [r, r, Math.PI],
  ];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= steps; i++) {
      const angle = start + (Math.PI / 2) * (i / steps);
      pts.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
    }
  }
  const [fx, fy] = pts[0];
  return (
    pts
      .map((p, i) => `${i === 0 ? 'm' : 'l'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
      .join(' ') + ` l ${fx.toFixed(1)} ${fy.toFixed(1)}`
  );
}

export function buildAss(opts: {
  words: WordTiming[];
  clipStart: number;
  clipEnd: number;
  style: SubtitleStyle;
  width: number;
  height: number;
}): AssBuildResult {
  const { style, width, height } = opts;
  const clipDuration = Math.max(0.1, opts.clipEnd - opts.clipStart);
  const scale = height / 1080;

  const captions: WordTiming[] = mergeElisions(
    opts.words.map((w) => ({
      ...w,
      start: Math.max(0, w.start - opts.clipStart),
      end: Math.min(clipDuration, w.end - opts.clipStart),
    })),
  )
    .filter((w) => w.word.length > 0 && w.end > 0 && w.start < clipDuration && w.end >= w.start - 0.05)
    .map((w) => ({ ...w, end: Math.max(w.start + 0.05, w.end) }))
    .sort((a, b) => a.start - b.start);

  const fontPx = Math.max(8, Math.min(height * 0.22, style.fontSize * scale));
  const capacity = captionCharCapacity(width, fontPx, subtitleMaxLineFraction(style));
  const cues = buildCaptionCues(captions, style.maxWords);

  const fontName = style.font.replace(/,/g, ' ');
  const bold = fontUsesBoldFlag(style.font, style.bold) ? -1 : 0;
  // Convert the CSS pixel size used by the live preview into the ASS font size
  // libass expects (its size is based on the font's ascent + descent).
  const assFontSize = fontPx * assFontSizeFactor(style.font);
  const baseColor = rgbToAss(style.color, 0);
  const outlineColorAss = rgbToAss(style.outlineColor, 0);
  // CSS strokes are centred on the glyph (fill painted on top hides the inner
  // half), while ASS outlines grow outwards from the glyph edge.
  const outlinePx = style.background ? 0 : Math.max(0, (style.outlineWidth * scale) / 2);
  const shadowPx = style.background ? 0 : Math.max(0, style.shadow * scale);
  const spacing = style.letterSpacing * scale;
  const hasShadow = !style.background && shadowPx > 0;
  const shadowTint = style.preset === 'neon' ? style.outlineColor : '#000000';
  // Inline ASS alpha byte: 0 opaque, 255 transparent (matches CSS 72 %/75 %).
  const shadowAlphaByte = style.preset === 'neon' ? 64 : 71;
  const shadowBlur = shadowPx * 0.7;
  const shadowDx = shadowPx * 0.6;
  const shadowDy = shadowPx * 0.8;
  const backgroundAlpha = Math.round(
    ((100 - Math.min(100, Math.max(0, style.backgroundOpacity))) / 100) * 255,
  );

  const posX = width / 2;
  // Mirror the live preview: anchor clamped between 4 % and 96 % of the frame,
  // vertically centred on the whole caption block.
  const topPct = Math.min(96, Math.max(4, style.positionY));
  const posY = (topPct / 100) * height;
  const lineHeightPx = fontPx * subtitleLineHeight(style);

  const styleLine = [
    'Style: Default',
    fontName,
    assFontSize.toFixed(1),
    baseColor,
    '&H000000FF',
    outlineColorAss,
    '&HFF000000',
    String(bold),
    '0',
    '0',
    '0',
    '100',
    '100',
    spacing.toFixed(1),
    '0',
    '1',
    outlinePx.toFixed(1),
    '0.0',
    '5',
    String(Math.round(width * 0.05)),
    String(Math.round(width * 0.05)),
    '0',
    '1',
  ].join(',');

  const events: string[] = [];
  const highlightColor = rgbToAss(style.highlightColor, 0);
  const shadowColor = rgbToAss(shadowTint, 0);
  const backgroundFill = rgbToAss(style.backgroundColor, 0);
  const textLayer = style.background || hasShadow ? 1 : 0;

  for (let ci = 0; ci < cues.length; ci++) {
    const cue = cues[ci];
    if (!cue.words.length) continue;
    const nextCueStart = ci + 1 < cues.length ? cues[ci + 1].words[0]?.start ?? clipDuration : clipDuration;
    // Shared line layout keeps ASS output identical to the live preview.
    const lines = layoutCaptionLines(
      cue.words.map((word) => ({ text: word.text })),
      capacity,
      style.uppercase,
    );
    const lineCount = lines.length;

    const makeLineText = (lineWords: number[], activeIndex: number): string => {
      let out = '';
      lineWords.forEach((j, k) => {
        const w = cue.words[j];
        const text = escapeAssText(style.uppercase ? w.text.toLocaleUpperCase() : w.text);
        if (j === activeIndex) {
          const anim = style.animation ? '\\fscx110\\fscy110' : '';
          out += `{\\c${highlightColor}\\3c${highlightColor}${anim}}${text}{\\r}`;
        } else {
          out += text;
        }
        if (k < lineWords.length - 1) out += ' ';
      });
      return out;
    };

    const makeShadowLineText = (lineWords: number[], activeIndex: number): string => {
      let out = '';
      lineWords.forEach((j, k) => {
        const w = cue.words[j];
        const text = escapeAssText(style.uppercase ? w.text.toLocaleUpperCase() : w.text);
        if (j === activeIndex && style.animation) {
          out += `{\\fscx110\\fscy110}${text}{\\fscx100\\fscy100}`;
        } else {
          out += text;
        }
        if (k < lineWords.length - 1) out += ' ';
      });
      return out;
    };

    // Pill background geometry mirrors the preview's CSS box.
    let pillLine = '';
    if (style.background) {
      const padX = fontPx * 0.34;
      const padY = fontPx * 0.14;
      const radius = Math.max(4 * scale, fontPx * 0.22);
      let maxLineWidth = 0;
      for (const lineWords of lines) {
        const lineText = lineWords
          .map((j) => (style.uppercase ? cue.words[j].text.toLocaleUpperCase() : cue.words[j].text))
          .join(' ');
        const widthEm = fontTextWidthEm(style.font, lineText);
        const chars = Array.from(lineText).length;
        const lineWidth = widthEm * fontPx + spacing * Math.max(0, chars - 1);
        if (lineWidth > maxLineWidth) maxLineWidth = lineWidth;
      }
      const boxW = maxLineWidth + 2 * padX;
      const boxH = lineCount * lineHeightPx + 2 * padY;
      const boxX = (width - boxW) / 2;
      const boxY = posY - boxH / 2;
      const bgHex = backgroundFill.slice(-6);
      const alphaHex = backgroundAlpha.toString(16).padStart(2, '0').toUpperCase();
      const draw = roundedRectPath(boxW, boxH, radius);
      pillLine = `{\\an7\\pos(${boxX.toFixed(1)},${boxY.toFixed(1)})\\p1\\bord0\\shad0\\1c&H${bgHex}&\\1a&H${alphaHex}&}${draw}`;
    }

    const cueTextEvents: string[] = [];
    const cueShadowEvents: string[] = [];
    let cueFirstStart = Infinity;
    let cueLastEnd = -Infinity;

    for (let i = 0; i < cue.words.length; i++) {
      const w = cue.words[i];
      const start = Math.max(0, Math.min(clipDuration - 0.05, w.start));
      const isLast = i >= cue.words.length - 1;
      // Never let the post-cue hold overlap the next cue's first event.
      const hardEnd = isLast ? Math.min(clipDuration, nextCueStart - 0.01) : cue.words[i + 1].start;
      const holdEnd = isLast ? Math.min(hardEnd, cue.end + 0.3) : hardEnd;
      const end = Math.min(clipDuration, holdEnd);
      if (end - start < 0.03) continue;
      if (start < cueFirstStart) cueFirstStart = start;
      if (end > cueLastEnd) cueLastEnd = end;
      // libass uses the font's own metrics for line spacing, which differs from
      // the preview's CSS line-height. Draw each line as its own centred event
      // positioned on the shared line-height grid instead of using \N.
      for (let li = 0; li < lineCount; li++) {
        const lineWords = lines[li];
        if (!lineWords.length) continue;
        const lineY = posY + (li - (lineCount - 1) / 2) * lineHeightPx;
        const line = `{\\an5\\pos(${posX.toFixed(1)},${lineY.toFixed(1)})}${makeLineText(lineWords, i)}`;
        cueTextEvents.push(
          `Dialogue: ${textLayer},${assTime(start)},${assTime(end)},Default,,0,0,0,,${line}`,
        );
        if (hasShadow) {
          const alphaHex = shadowAlphaByte.toString(16).padStart(2, '0').toUpperCase();
          const shadowLine =
            `{\\an5\\pos(${(posX + shadowDx).toFixed(1)},${(lineY + shadowDy).toFixed(1)})` +
            `\\bord0\\shad0\\blur${shadowBlur.toFixed(2)}\\1c&H${shadowColor.slice(-6)}&\\1a&H${alphaHex}&}` +
            makeShadowLineText(lineWords, i);
          cueShadowEvents.push(
            `Dialogue: 0,${assTime(start)},${assTime(end)},Default,,0,0,0,,${shadowLine}`,
          );
        }
      }
    }

    if (style.background && pillLine && cueFirstStart < cueLastEnd) {
      events.push(
        `Dialogue: 0,${assTime(cueFirstStart)},${assTime(cueLastEnd)},Default,,0,0,0,,${pillLine}`,
      );
    }
    events.push(...cueShadowEvents, ...cueTextEvents);
  }

  const ass = [
    '[Script Info]',
    '; Generated by ClipForge',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    'YCbCr Matrix: TV.709',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    styleLine,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n');

  return { ass, captions, cueCount: cues.length, events: events.length, fontPx: assFontSize };
}

export function writeAssFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

/** Build a simple SRT sidecar from the captions (useful for re-editing). */
export function buildSrt(captions: WordTiming[], maxWords = 5): string {
  const cues = buildCaptionCues(captions, maxWords);
  const fmt = (t: number): string => {
    const ms = Math.max(0, Math.round(t * 1000));
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const r = ms % 1000;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(r).padStart(3, '0')}`;
  };
  return cues
    .map((cue, i) => `${i + 1}\n${fmt(cue.start)} --> ${fmt(cue.end + 0.2)}\n${cue.words.map((w) => w.text).join(' ')}\n`)
    .join('\n');
}
