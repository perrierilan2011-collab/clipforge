import fs from 'node:fs';
import path from 'node:path';
import { buildCaptionCues, captionCharCapacity, layoutCaptionLines, rgbToAss } from '../../shared/catalog';
import type { SubtitleStyle, WordTiming } from '../../shared/types';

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

export function fontUsesBoldFlag(font: string, styleBold: boolean): boolean {
  if (WEIGHT_FAMILY_FONTS.has(font)) return false;
  return styleBold;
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
  const capacity = captionCharCapacity(width, fontPx);
  const cues = buildCaptionCues(captions, style.maxWords);

  const fontName = style.font.replace(/,/g, ' ');
  const bold = fontUsesBoldFlag(style.font, style.bold) ? -1 : 0;
  const baseColor = rgbToAss(style.color, 0);
  const outlineColorAss = rgbToAss(style.outlineColor, 0);
  const outlinePx = style.background ? Math.max(8, Math.round(fontPx * 0.16)) : Math.max(0, style.outlineWidth * scale);
  const shadowPx = style.background ? 0 : Math.max(0, style.shadow * scale);
  const spacing = style.letterSpacing * scale;
  let outlineColour = outlineColorAss;
  const shadowTint = style.preset === 'neon' ? style.outlineColor : '#000000';
  let backColour = rgbToAss(shadowTint, shadowPx > 0 ? (style.preset === 'neon' ? 150 : 110) : 255);
  let borderStyle = 1;
  if (style.background) {
    borderStyle = 3;
    const transparency = Math.round(((100 - style.backgroundOpacity) / 100) * 255);
    outlineColour = rgbToAss(style.backgroundColor, transparency);
    backColour = rgbToAss(style.backgroundColor, transparency);
  }

  const posX = width / 2;
  const rawY = (style.positionY / 100) * height;
  const posY = Math.min(height - fontPx * 0.9, Math.max(fontPx * 0.9, rawY));

  const styleLine = [
    'Style: Default',
    fontName,
    fontPx.toFixed(1),
    baseColor,
    '&H000000FF',
    outlineColour,
    backColour,
    String(bold),
    '0',
    '0',
    '0',
    '100',
    '100',
    spacing.toFixed(1),
    '0',
    String(borderStyle),
    outlinePx.toFixed(1),
    shadowPx.toFixed(1),
    '5',
    String(Math.round(width * 0.05)),
    String(Math.round(width * 0.05)),
    '0',
    '1',
  ].join(',');

  const events: string[] = [];
  const highlightColor = rgbToAss(style.highlightColor, 0);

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
    const lineEnds = new Set<number>();
    for (let li = 0; li < lines.length - 1; li++) {
      const line = lines[li];
      if (line.length) lineEnds.add(line[line.length - 1]);
    }

    const makeLineText = (activeIndex: number): string => {
      let out = '';
      cue.words.forEach((w, j) => {
        const text = escapeAssText(style.uppercase ? w.text.toLocaleUpperCase() : w.text);
        if (j === activeIndex) {
          const anim = style.animation
            ? '\\fscx112\\fscy112\\t(0,90,\\fscx100\\fscy100)'
            : '';
          out += `{\\c${highlightColor}${anim}}${text}{\\r}`;
        } else {
          out += text;
        }
        if (lineEnds.has(j)) out += '\\N';
        else if (j < cue.words.length - 1) out += ' ';
      });
      return out;
    };

    for (let i = 0; i < cue.words.length; i++) {
      const w = cue.words[i];
      const start = Math.max(0, Math.min(clipDuration - 0.05, w.start));
      const isLast = i >= cue.words.length - 1;
      // Never let the post-cue hold overlap the next cue's first event.
      const hardEnd = isLast ? Math.min(clipDuration, nextCueStart - 0.01) : cue.words[i + 1].start;
      const holdEnd = isLast ? Math.min(hardEnd, cue.end + 0.3) : hardEnd;
      const end = Math.min(clipDuration, holdEnd);
      if (end - start < 0.03) continue;
      const line = `{\\an5\\pos(${posX.toFixed(1)},${posY.toFixed(1)})}${makeLineText(i)}`;
      events.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Default,,0,0,0,,${line}`);
    }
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

  return { ass, captions, cueCount: cues.length, events: events.length, fontPx };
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
