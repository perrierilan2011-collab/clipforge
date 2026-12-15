import type { Transcript, WordTiming } from '../../shared/types';

export interface Sentence {
  start: number;
  end: number;
  text: string;
  words: WordTiming[];
}

export function cleanWord(word: string): string {
  return word.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
}

export function joinWords(words: WordTiming[]): string {
  let text = '';
  for (const w of words) {
    const word = cleanWord(w.word);
    if (!word) continue;
    if (!text) text = word;
    else if (/^[,.;:!?…»)('’]/.test(word)) text += word;
    else text += ` ${word}`;
  }
  return text.replace(/\s+([,.;:!?…])/g, '$1').replace(/\s+/g, ' ').trim();
}

export function synthesizeWords(text: string, start: number, end: number): WordTiming[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const duration = Math.max(0.5, end - start);
  const per = duration / tokens.length;
  return tokens.map((word, i) => ({
    start: start + i * per,
    end: start + (i + 1) * per,
    word,
  }));
}

export function buildSentences(transcript: Transcript): Sentence[] {
  const words: WordTiming[] = [];
  if (transcript.words?.length) {
    for (const w of transcript.words) {
      const cleaned = cleanWord(w.word);
      if (cleaned && Number.isFinite(w.start) && Number.isFinite(w.end) && w.end >= w.start) {
        words.push({ ...w, word: cleaned });
      }
    }
  } else {
    for (const seg of transcript.segments ?? []) {
      words.push(...synthesizeWords(seg.text, seg.start, seg.end));
    }
  }
  const sentences: Sentence[] = [];
  let current: WordTiming[] = [];
  const flush = () => {
    if (!current.length) return;
    const text = joinWords(current);
    if (text) {
      sentences.push({ start: current[0].start, end: current[current.length - 1].end, text, words: current });
    }
    current = [];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = words[i + 1];
    current.push(w);
    const endsSentence = /[.!?…]["'»”’)]*$/.test(w.word);
    const pause = next ? next.start - w.end : 10;
    const veryLongClause = current.length >= 38;
    if (endsSentence && current.length >= 2) {
      flush();
    } else if (pause > 1.15 && current.length >= 6) {
      flush();
    } else if (veryLongClause && pause > 0.45) {
      flush();
    }
  }
  flush();
  // Merge absurdly short floating sentences into neighbours
  const merged: Sentence[] = [];
  for (const s of sentences) {
    if (merged.length && s.end - s.start < 0.35) {
      const prev = merged[merged.length - 1];
      prev.end = s.end;
      prev.text = joinWords([...prev.words, ...s.words]);
      prev.words = [...prev.words, ...s.words];
    } else {
      merged.push({ ...s, words: [...s.words] });
    }
  }
  return merged;
}

export function wordsInRange(words: WordTiming[], start: number, end: number): WordTiming[] {
  return words.filter((w) => w.end > start + 0.02 && w.start < end - 0.02);
}

export function textInRange(transcript: Transcript, start: number, end: number): string {
  const segs = (transcript.segments ?? []).filter((s) => s.end > start && s.start < end);
  if (segs.length) return segs.map((s) => s.text.trim()).join(' ');
  return joinWords(wordsInRange(transcript.words ?? [], start, end));
}

export interface SnappedRange {
  start: number;
  end: number;
  text: string;
}

/**
 * Snap an approximate time range to sentence boundaries and adjust it to the
 * requested duration. Prevents cuts in the middle of a sentence.
 */
export function snapRange(
  sentences: Sentence[],
  requestedStart: number,
  requestedEnd: number,
  targetDuration: number,
  videoDuration: number,
): SnappedRange {
  if (!sentences.length) {
    const start = Math.max(0, Math.min(requestedStart, Math.max(0, videoDuration - targetDuration)));
    return { start, end: Math.min(videoDuration, start + targetDuration), text: '' };
  }
  const target = Math.max(3, targetDuration);
  const minDuration = Math.max(3, target * 0.68);
  const maxDuration = target * 1.42;

  const nearestIndex = (time: number): number => {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < sentences.length; i++) {
      const d = Math.abs(sentences[i].start - time);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  };

  const anchor = nearestIndex(requestedStart);
  const startCandidates: number[] = [];
  const searchRadius = Math.max(4, Math.ceil(target / 8));
  for (let i = Math.max(0, anchor - searchRadius); i <= Math.min(sentences.length - 1, anchor + searchRadius); i++) {
    startCandidates.push(i);
  }
  // Prefer starts at or slightly before the requested start
  startCandidates.sort((a, b) => {
    const sa = sentences[a].start;
    const sb = sentences[b].start;
    const da = Math.abs(sa - requestedStart) + (sa > requestedStart ? Math.min(8, sa - requestedStart) * 0.5 : 0);
    const db = Math.abs(sb - requestedStart) + (sb > requestedStart ? Math.min(8, sb - requestedStart) * 0.5 : 0);
    return da - db;
  });

  let best: { start: number; end: number; text: string; cost: number } | null = null;

  for (const startIdx of startCandidates) {
    const s = sentences[startIdx];
    if (s.start >= videoDuration - 1) continue;
    let endIdx = startIdx;
    let end = s.end;
    // Expand until we reach the target duration
    while (endIdx < sentences.length - 1 && end - s.start < target * 0.95) {
      const next = sentences[endIdx + 1];
      if (next.start - end > 2.4 && end - s.start > minDuration) break;
      endIdx++;
      end = next.end;
      if (end - s.start > maxDuration) break;
    }
    let duration = end - s.start;
    // Avoid ending with a sentence that makes the clip far too long
    if (duration > maxDuration && endIdx > startIdx) {
      endIdx--;
      end = sentences[endIdx].end;
      duration = end - s.start;
    }
    if (duration < minDuration && endIdx === sentences.length - 1) {
      // last candidate can't grow: accept if reasonably long
      if (duration < 4) continue;
    }
    const durationCost = Math.abs(duration - target) / Math.max(3, target);
    const durationPenalty =
      duration < minDuration ? (minDuration - duration) / target * 2.2 :
      duration > maxDuration ? (duration - maxDuration) / target * 2.2 : 0;
    const promptedDuration = Math.max(3, requestedEnd - requestedStart);
    const promptCost = Math.abs(duration - promptedDuration) / Math.max(3, target) * 0.35;
    const startCost = Math.abs(s.start - requestedStart) / Math.max(3, target) * 0.45;
    const cost = durationCost + durationPenalty + promptCost + startCost;
    if (!best || cost < best.cost) {
      const text = joinWords(
        sentences.slice(startIdx, endIdx + 1).flatMap((x) => x.words),
      );
      best = { start: s.start, end, text, cost };
    }
  }

  if (!best) {
    const s = sentences[Math.min(sentences.length - 1, anchor)];
    return {
      start: Math.max(0, Math.min(s.start, videoDuration - Math.min(target, videoDuration))),
      end: Math.min(videoDuration, s.start + target),
      text: s.text,
    };
  }
  const start = Math.max(0, Math.min(best.start, Math.max(0, videoDuration - 3)));
  const end = Math.max(start + 3, Math.min(videoDuration, best.end));
  return { start, end, text: best.text };
}

export function normalizeForCompare(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

export function jaccard(a: string, b: string): number {
  const setA = new Set(normalizeForCompare(a));
  const setB = new Set(normalizeForCompare(b));
  if (!setA.size || !setB.size) return 0;
  let inter = 0;
  for (const x of setA) if (setB.has(x)) inter++;
  const union = setA.size + setB.size - inter;
  return union > 0 ? inter / union : 0;
}

export function overlapRatio(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const inter = Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
  const minDur = Math.max(1, Math.min(aEnd - aStart, bEnd - bStart));
  return inter / minDur;
}

export function cleanTitle(text: string, maxLength = 80): string {
  let value = text.replace(/\s+/g, ' ').trim();
  value = value.replace(/^[«"“'‘\-–—\s]+/, '').replace(/[»"”'’\s]+$/, '');
  value = value.replace(/[.!?,;:…]+$/, '');
  if (value.length > maxLength) {
    const cut = value.slice(0, maxLength);
    const lastSpace = cut.lastIndexOf(' ');
    value = `${cut.slice(0, lastSpace > maxLength * 0.6 ? lastSpace : maxLength).trim()}…`;
  }
  return value || text.slice(0, maxLength);
}

export function extractHook(text: string, maxWords = 10): string {
  const sentences = text.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const question = sentences.find((s) => s.includes('?'));
  if (question) return cleanTitle(question, 90);
  const short = sentences.find((s) => {
    const count = s.split(/\s+/).length;
    return count >= 3 && count <= 12;
  });
  const source = short ?? sentences[0] ?? text;
  const words = source.trim().split(/\s+/);
  return cleanTitle(words.slice(0, maxWords).join(' '), 90);
}

const STOPWORDS = new Set(
  `le la les un une des du de d au aux a et ou mais donc or ni car que qui quoi dont où ce cet cette ces
  je tu il elle on nous vous ils elles me te se lui leur mon ma mes ton ta tes son sa ses notre nos votre vos leurs
  est sont était étaient être avoir avais avait avons avez ont eu ai as a comme plus moins très trop bien tout tous toute toutes
  pour par avec sans sur sous dans entre vers chez pas ne non oui si alors aussi encore déjà juste fait faire dit dire
  the and or but of to in on for with is are was were be been being this that these those it its as at by from an a i you
  he she we they my your his her our their not no yes so very just also still already`.split(/\s+/),
);

export function keywords(text: string, limit = 6): string[] {
  const counts = new Map<string, number>();
  for (const token of normalizeForCompare(text)) {
    if (STOPWORDS.has(token) || token.length < 4) continue;
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word]) => word);
}

export function hashtagsFor(text: string, limit = 6): string[] {
  const tags = keywords(text, limit).map((w) => `#${w}`);
  if (!tags.includes('#shorts')) tags.push('#shorts');
  return tags.slice(0, limit + 1);
}
