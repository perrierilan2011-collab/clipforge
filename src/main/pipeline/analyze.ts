import crypto from 'node:crypto';
import { STYLE_PROMPT_HINTS } from '../../shared/catalog';
import type {
  ClipStyle,
  Locale,
  Passage,
  PassageAlternatives,
  Transcript,
} from '../../shared/types';
import { log } from '../logger';
import { chatOllama, isOllamaModelInstalled, pingOllama } from '../ollama-runtime';
import {
  buildSentences,
  cleanTitle,
  extractHook,
  hashtagsFor,
  jaccard,
  joinWords,
  keywords,
  overlapRatio,
  snapRange,
  type Sentence,
} from './transcript-utils';

export interface AnalyzeOptions {
  projectId: string;
  transcript: Transcript;
  targetCount: number;
  targetDuration: number;
  style: ClipStyle;
  locale: Locale;
  useAi: boolean;
  ollamaPort: number;
  ollamaModel: string;
  temperature: number;
  signal?: AbortSignal;
  onProgress?: (fraction: number, detailKey: 'analyze' | 'enrich' | 'chunk', vars?: Record<string, string | number>) => void;
}

export interface AnalyzeResult {
  passages: Passage[];
  engine: 'ollama' | 'heuristic';
  note?: string;
}

/* ------------------------------------------------------------------ */
/* Keyword scoring                                                     */
/* ------------------------------------------------------------------ */

function norm(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const STYLE_KEYWORDS: Record<ClipStyle, string[]> = {
  auto: [],
  interesting: [
    'comment', 'pourquoi', 'secret', 'methode', 'technique', 'astuce', 'idee', 'exemple', 'histoire',
    'comprendre', 'apprendre', 'decouvrir', 'lecon', 'verite', 'chiffre', 'etude', 'how', 'why', 'method',
    'trick', 'idea', 'example', 'story', 'learn', 'discover', 'study', 'parce que', 'voici',
  ],
  funny: [
    'rire', 'drole', 'marrant', 'blague', 'humour', 'lol', 'mdr', 'hilarant', 'comique', 'anecdote',
    'fou rire', 'funny', 'joke', 'laugh', 'hilarious', 'absurde', 'ridicule', 'galere', 'rate',
  ],
  important: [
    'important', 'essentiel', 'retenez', 'cle', 'erreur', 'conseil', 'attention', 'il faut', 'jamais',
    'toujours', 'secret', 'verite', 'regle', 'lecon', 'revele', 'crucial', 'fondamental', 'key', 'must',
    'never', 'always', 'truth', 'mistake', 'remember', 'critical', 'essential',
  ],
  emotional: [
    'emotion', 'touchant', 'coeur', 'aime', 'aimer', 'amour', 'peur', 'triste', 'joie', 'larmes',
    'pleurer', 'ressenti', 'sincere', 'emouvant', 'passion', 'reve', 'famille', 'merci', 'fier',
    'love', 'cry', 'heart', 'scared', 'dream', 'family', 'proud', 'feel',
  ],
  punchlines: [
    'jamais', 'toujours', 'personne', 'tout', 'rien', 'seul', 'vraie', 'verite', 'argent', 'succes',
    'echec', 'life', 'never', 'always', 'nobody', 'everyone', 'money', 'success', 'failure', 'regle',
  ],
};

const GENERAL_SIGNALS = [
  'incroyable', 'hallucinant', 'dingue', 'enorme', 'meilleur', 'pire', 'premier', 'dernier', 'gratuit',
  'jamais', 'toujours', 'personne', 'tout le monde', 'erreur', 'probleme', 'solution', 'argent',
  'million', 'mille', 'euros', 'dollars', 'pourcent', 'attention', 'secret', 'verite', 'insane',
  'crazy', 'best', 'worst', 'free', 'mistake', 'money', 'why', 'how',
];

const OPENING_CONNECTORS = [
  'et', 'mais', 'donc', 'alors', 'du coup', 'parce que', 'voila', 'bref', 'ensuite', 'apres', 'aussi',
  'and', 'but', 'so', 'then', 'because', 'also', 'well',
];

/** Openers that make a hook feel like a random transcript fragment. */
const WEAK_HOOK_STARTS = [
  'et ', 'mais ', 'donc ', 'alors ', 'du coup ', 'voila ', 'bref ', 'ensuite ', 'apres ', 'aussi ',
  'je ', 'tu ', 'il ', 'elle ', 'on ', 'nous ', 'vous ', 'ils ', 'elles ',
  'and ', 'but ', 'so ', 'then ', 'well ', 'i ', 'you ', 'he ', 'she ', 'we ', 'they ',
];

const GENERIC_HOOK_PATTERNS = [
  /d[ée]couvr/i, /plongez/i, /dans cette vid[ée]o/i, /regardez/i, /vous ne croirez/i,
  /incroyable/i, /hallucinant/i, /fou incroyable/i, /la v[ée]rit[ée] choquante/i,
  /ce que personne ne vous dit/i, /personne ne parle de/i, /vous allez [êe]tre surpris/i,
  /discover/i, /dive into/i, /in this video/i, /you won'?t believe/i, /mind[- ]blowing/i,
  /shocking truth/i, /what nobody tells you/i,
];

const STRUCTURE_FEATURES: Record<Locale, {
  question: string; strong: string; number: string; complete: string; isolated: string;
}> = {
  fr: {
    question: 'une question qui intrigue',
    strong: 'des mots-clés forts',
    number: 'un chiffre marquant',
    complete: 'une idée complète et autonome',
    isolated: 'une ouverture et une chute nettes',
  },
  en: {
    question: 'an intriguing question',
    strong: 'strong keywords',
    number: 'a striking figure',
    complete: 'a complete, self-contained idea',
    isolated: 'a clean opening and ending',
  },
};

function countHits(haystack: string, needles: string[]): number {
  let hits = 0;
  for (const n of needles) {
    if (haystack.includes(n)) hits++;
  }
  return hits;
}

export function heuristicScore(
  text: string,
  wordsCount: number,
  duration: number,
  style: ClipStyle,
): { score: number; features: { question: boolean; strong: boolean; number: boolean; complete: boolean; isolated: boolean } } {
  const t = norm(text);
  const firstWords = t.split(/\s+/).slice(0, 2).join(' ');
  let score = 48;
  const question = text.includes('?');
  if (question) score += 5;
  const exclamations = Math.min(2, (text.match(/!/g) ?? []).length);
  score += exclamations * 2.5;
  const number = /\d/.test(text);
  if (number) score += 4;
  const generalHits = Math.min(4, countHits(t, GENERAL_SIGNALS));
  score += generalHits * 2.2;
  const styleHits = STYLE_KEYWORDS[style].length ? Math.min(4, countHits(t, STYLE_KEYWORDS[style])) : 0;
  score += styleHits * 3.2;
  const wps = duration > 0 ? wordsCount / duration : 0;
  if (wps >= 2.0 && wps <= 4.8) score += 4;
  else if (wps < 1.1 || wps > 6.5) score -= 6;
  const trimmed = t.trim();
  const startsWithConnector = OPENING_CONNECTORS.some((c) => trimmed === c || trimmed.startsWith(`${c} `));
  if (startsWithConnector) score -= 6;
  const complete = /[.!?…]$/.test(text.trim());
  if (complete) score += 4;
  if (style === 'punchlines') {
    if (text.length >= 20 && text.length <= 130) score += 6;
    if (wps > 3.4) score += 2;
  }
  if (style === 'funny' && /!/.test(text)) score += 2;
  const strong = generalHits >= 1 || styleHits >= 1;
  return {
    score: Math.round(Math.max(15, Math.min(98, score))),
    features: { question, strong, number, complete, isolated: !startsWithConnector && complete },
  };
}

/* ------------------------------------------------------------------ */
/* Extractive proposals (heuristic + fallback alternatives)            */
/* ------------------------------------------------------------------ */

function sentenceStrength(sentence: string, style: ClipStyle): number {
  const t = norm(sentence);
  let s = 0;
  if (sentence.includes('?')) s += 4;
  if (sentence.includes('!')) s += 3;
  s += countHits(t, GENERAL_SIGNALS) * 2;
  s += countHits(t, STYLE_KEYWORDS[style]) * 3;
  if (/\d/.test(sentence)) s += 2;
  const len = sentence.length;
  if (len < 22) s -= 3;
  if (len > 240) s -= 2;
  return s;
}

function uniqueStrings(items: string[], max: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    const value = raw.replace(/\s+/g, ' ').trim();
    if (!value) continue;
    const key = norm(value);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= max) break;
  }
  return out;
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return cleanTitle(words.slice(0, maxWords).join(' '), 100);
}

export function extractiveProposals(
  text: string,
  style: ClipStyle,
  locale: Locale,
): {
  titles: string[];
  hooks: string[];
  descriptions: string[];
  hashtags: string[][];
} {
  const sentences = splitSentences(text);
  if (!sentences.length) {
    const fallback = cleanTitle(text || 'Clip', 70);
    return { titles: [fallback], hooks: [fallback], descriptions: [text.trim()], hashtags: [hashtagsFor(text || 'clip')] };
  }
  const ranked = [...sentences].sort((a, b) => sentenceStrength(b, style) - sentenceStrength(a, style));
  const best = ranked[0] ?? sentences[0];
  const second = ranked[1] ?? sentences[Math.min(1, sentences.length - 1)];
  const question = sentences.find((s) => s.includes('?'));
  const hook = question ? cleanTitle(question, 90) : extractHook(text, 10);
  const titles = uniqueStrings(
    [
      cleanTitle(best, 78),
      cleanTitle(second, 78),
      cleanTitle(hook, 78),
      cleanTitle(sentences[sentences.length - 1], 78),
    ],
    4,
  );
  const hooks = uniqueStrings(
    [
      hook,
      truncateWords(question ?? sentences[0], 9),
      truncateWords(best, 9),
      truncateWords(sentences[sentences.length - 1], 9),
    ],
    4,
  );
  const firstPart = sentences.slice(0, 2).join(' ');
  const bestPart = ranked.slice(0, 2).join(' ');
  const descriptions = uniqueStrings(
    [
      firstPart.length > 300 ? `${firstPart.slice(0, 297).trim()}…` : firstPart,
      bestPart.length > 300 ? `${bestPart.slice(0, 297).trim()}…` : bestPart,
    ],
    3,
  );
  const tagsA = hashtagsFor(text, 6);
  const tagsB = hashtagsFor(`${best} ${keywords(text, 5).join(' ')}`, 6);
  const tagsC = ['#shorts', ...keywords(best, 4).map((w) => `#${w}`), '#clip'].slice(0, 7);
  const hashtags = uniqueStrings(tagsA.concat(tagsB, tagsC), 12)
    ? uniqueTagGroups([tagsA, tagsB, tagsC])
    : [tagsA];
  return {
    titles,
    hooks,
    descriptions: descriptions.length ? descriptions : [firstPart],
    hashtags,
  };
}

function uniqueTagGroups(groups: string[][]): string[][] {
  const out: string[][] = [];
  const seen = new Set<string>();
  for (const g of groups) {
    const clean = g.map(normalizeHashtag).filter(Boolean);
    const uniq = [...new Set(clean)];
    if (!uniq.length) continue;
    const key = uniq.join(' ');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(uniq);
  }
  return out;
}

function normalizeHashtag(tag: string): string {
  const cleaned = tag
    .trim()
    .replace(/^#+/, '')
    .replace(/[^\p{L}\p{N}_]/gu, '');
  return cleaned ? `#${cleaned}` : '';
}

function buildReason(score: number, features: ReturnType<typeof heuristicScore>['features'], locale: Locale): string {
  const f = STRUCTURE_FEATURES[locale];
  const parts: string[] = [];
  if (features.question) parts.push(f.question);
  if (features.strong) parts.push(f.strong);
  if (features.number) parts.push(f.number);
  if (features.complete || features.isolated) parts.push(f.complete);
  if (!parts.length) parts.push(f.isolated);
  const list = parts.slice(0, 3).join(', ');
  const intro = score >= 75 ? (locale === 'fr' ? 'Moment fort' : 'Strong moment') : locale === 'fr' ? 'Passage pertinent' : 'Relevant passage';
  return locale === 'fr' ? `${intro} : ${list}.` : `${intro}: ${list}.`;
}

function buildPassage(params: {
  projectId: string;
  index: number;
  start: number;
  end: number;
  text: string;
  title: string;
  hook: string;
  score: number;
  reason: string;
  style: ClipStyle;
  locale: Locale;
  source: 'ai' | 'heuristic';
  alternatives?: Partial<PassageAlternatives>;
}): Passage {
  const fallback = extractiveProposals(params.text, params.style, params.locale);
  const titles = uniqueStrings([params.title, ...(params.alternatives?.titles ?? []), ...fallback.titles], 4);
  const hooks = uniqueStrings([params.hook, ...(params.alternatives?.hooks ?? []), ...fallback.hooks], 4);
  const descriptions = uniqueStrings(
    [
      ...(params.alternatives?.descriptions ?? []),
      ...fallback.descriptions,
    ],
    3,
  );
  const hashtagGroups = uniqueTagGroups([
    ...(params.alternatives?.hashtags ?? []),
    ...fallback.hashtags,
  ]);
  const hashtags = hashtagGroups[0] ?? ['#shorts'];
  const finalTitles = titles.length ? titles : [cleanTitle(params.title || 'Clip', 70)];
  const finalHooks = hooks.length ? hooks : [cleanTitle(params.hook || params.title, 70)];
  return {
    id: crypto.randomUUID(),
    projectId: params.projectId,
    index: params.index,
    start: round2(params.start),
    end: round2(params.end),
    title: finalTitles[0],
    hook: finalHooks[0],
    score: Math.round(params.score),
    reason: params.reason,
    description: descriptions[0] ?? params.text.slice(0, 240),
    hashtags,
    alternatives: {
      titles: finalTitles,
      hooks: finalHooks,
      descriptions: descriptions.length ? descriptions : [params.text.slice(0, 240)],
      hashtags: hashtagGroups,
    },
    selected: true,
    edited: false,
    source: params.source,
    edit: null,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/* ------------------------------------------------------------------ */
/* Heuristic candidate generation                                      */
/* ------------------------------------------------------------------ */

interface RawCandidate {
  start: number;
  end: number;
  text: string;
  score: number;
  reason: string;
  features: ReturnType<typeof heuristicScore>['features'];
}

function heuristicCandidates(
  sentences: Sentence[],
  videoDuration: number,
  targetDuration: number,
  style: ClipStyle,
  locale: Locale,
): RawCandidate[] {
  const candidates: RawCandidate[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    if (s.start >= videoDuration - 2) break;
    const snapped = snapRange(sentences, s.start, s.start + targetDuration, targetDuration, videoDuration);
    if (snapped.end - snapped.start < Math.min(4, targetDuration * 0.5)) continue;
    const words = sentences
      .filter((x) => x.start >= snapped.start - 0.05 && x.end <= snapped.end + 0.05)
      .reduce((acc, x) => acc + x.words.length, 0);
    const duration = snapped.end - snapped.start;
    const text = snapped.text || s.text;
    if (!text.trim()) continue;
    const key = text.trim().slice(0, 60);
    if (seen.has(key)) continue;
    seen.add(key);
    const { score, features } = heuristicScore(text, words, duration, style);
    // Slight penalty for drifting far from the requested duration
    const drift = Math.abs(duration - targetDuration) / Math.max(3, targetDuration);
    const finalScore = Math.round(Math.max(12, Math.min(98, score - drift * 6)));
    candidates.push({
      start: snapped.start,
      end: snapped.end,
      text,
      score: finalScore,
      reason: buildReason(finalScore, features, locale),
      features,
    });
  }
  return candidates.sort((a, b) => b.score - a.score || a.start - b.start);
}

function selectNonOverlapping<T extends { start: number; end: number; text: string }>(
  candidates: T[],
  count: number,
  maxOverlap: number,
  accept?: (c: T) => boolean,
): T[] {
  const accepted: T[] = [];
  for (const c of candidates) {
    if (accepted.length >= count) break;
    if (accept && !accept(c)) continue;
    const clashes = accepted.some(
      (a) => overlapRatio(a.start, a.end, c.start, c.end) > maxOverlap || jaccard(a.text, c.text) > 0.5,
    );
    if (!clashes) accepted.push(c);
  }
  return accepted;
}

function heuristicPipeline(
  opts: AnalyzeOptions,
  sentences: Sentence[],
  exclude: { start: number; end: number; text: string }[] = [],
  countOverride?: number,
): RawCandidate[] {
  const count = countOverride ?? opts.targetCount;
  const remaining = Math.max(0, count - exclude.length);
  if (remaining <= 0) return [];
  const pool = heuristicCandidates(sentences, opts.transcript.duration, opts.targetDuration, opts.style, opts.locale);
  const notClashingWithExcluded = (c: RawCandidate) =>
    !exclude.some((e) => overlapRatio(e.start, e.end, c.start, c.end) > 0.32 || jaccard(e.text, c.text) > 0.5);
  let picked = selectNonOverlapping(pool, remaining, 0.28, notClashingWithExcluded);
  if (picked.length < remaining) {
    const more = selectNonOverlapping(pool, remaining, 0.5, notClashingWithExcluded);
    picked = more;
  }
  return picked;
}

/* ------------------------------------------------------------------ */
/* Ollama analysis                                                     */
/* ------------------------------------------------------------------ */

interface AiMoment {
  start: number;
  end: number;
  title: string;
  hook: string;
  score: number;
  reason: string;
}

interface Chunk {
  start: number;
  end: number;
  sentences: Sentence[];
  text: string;
}

function buildChunks(sentences: Sentence[], maxChars = 4800): Chunk[] {
  const chunks: Chunk[] = [];
  let current: Sentence[] = [];
  let len = 0;
  const flush = () => {
    if (!current.length) return;
    const text = current
      .map((s) => `[${s.start.toFixed(1)} → ${s.end.toFixed(1)}] ${s.text}`)
      .join('\n');
    chunks.push({ start: current[0].start, end: current[current.length - 1].end, sentences: current, text });
    current = [];
    len = 0;
  };
  for (const s of sentences) {
    const lineLen = s.text.length + 24;
    if (current.length && len + lineLen > maxChars) flush();
    current.push(s);
    len += lineLen;
  }
  flush();
  return chunks;
}

function parseJsonLoose<T = unknown>(raw: string): T | null {
  if (!raw) return null;
  let text = raw.trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) text = text.slice(first, last + 1);
  try {
    return JSON.parse(text) as T;
  } catch {
    // Try to repair trailing commas and smart quotes
    try {
      const repaired = text
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(repaired) as T;
    } catch {
      return null;
    }
  }
}

const SYSTEM_ANALYSIS = `Tu es un monteur vidéo professionnel spécialisé dans les clips courts à fort potentiel. Tu analyses des transcriptions horodatées et tu repères les moments qui fonctionnent seuls, sans contexte extérieur.
Règles absolues :
- Tu respectes strictement le sens des propos : tu n'inventes aucune citation, aucun chiffre et aucun fait.
- Tu ne sélectionnes que des passages qui commencent et se terminent sur une phrase complète.
- Tu évites les passages répétitifs ou redondants entre eux.
- Tu privilégies les passages avec une idée forte, un exemple concret, une tension ou une question réelle.
- Tu réponds uniquement avec un objet JSON valide, sans texte autour.`;

const SYSTEM_ENRICH = `Tu es un rédacteur de contenus courts pour les réseaux sociaux. À partir d'un extrait de transcription, tu proposes des titres, des hooks, une description et des hashtags.
Règles absolues :
- Tu restes strictement fidèle au sens du passage : aucune citation inventée, aucun chiffre inventé, aucune promesse absente du texte.
- Les hooks sont courts (5 à 10 mots), autonomes et donnent envie de connaître la suite sans mentir.
- Un bon hook part d'un détail précis du passage : une idée contre-intuitive, un chiffre réel, une erreur, une question que le passage résout vraiment.
- Tu évites les formules creuses et les ouvertures de transcript : « Découvrez », « Plongez », « Dans cette vidéo », « Voici pourquoi », « Incroyable », « Vous ne croirez jamais », « Et », « Donc », « Alors ».
- Tu écris dans la même langue que le passage.
- Tu réponds uniquement avec un objet JSON valide, sans texte autour.`;

const LANGUAGE_NAMES: Record<string, string> = {
  fr: 'français',
  en: 'anglais',
  es: 'espagnol',
  de: 'allemand',
  it: 'italien',
  pt: 'portugais',
  nl: 'néerlandais',
  ja: 'japonais',
  ko: 'coréen',
  zh: 'chinois',
  ar: 'arabe',
  ru: 'russe',
  tr: 'turc',
  pl: 'polonais',
  hi: 'hindi',
};

function languageDirective(code: string, fields: string): string {
  const base = String(code || '').toLowerCase().split('-')[0];
  const name = LANGUAGE_NAMES[base];
  return name
    ? `\n- IMPÉRATIF DE LANGUE : ${fields} doivent être rédigés UNIQUEMENT en ${name}, même si tu connais d'autres langues. N'utilise aucune autre langue et ne traduis pas la transcription.`
    : '';
}

async function analyzeChunkWithOllama(
  chunk: Chunk,
  chunkIndex: number,
  chunkCount: number,
  opts: AnalyzeOptions,
  askCount: number,
): Promise<AiMoment[]> {
  const styleHint = STYLE_PROMPT_HINTS[opts.style];
  const user = `Extrait ${chunkIndex + 1}/${chunkCount} de la transcription (de ${chunk.start.toFixed(1)} s à ${chunk.end.toFixed(1)} s) :
${chunk.text}

Mission :
- Style de clipping recherché : ${styleHint}.
- Durée cible de chaque clip : ${opts.targetDuration} secondes (tolérance ±25 %).
- Propose ${askCount} moments différents et autonomes dans cet extrait.
Contraintes :
- "start" et "end" sont des nombres en secondes, compris entre ${chunk.start.toFixed(1)} et ${chunk.end.toFixed(1)}, alignés sur les bornes des phrases.
- Chaque passage doit être compréhensible sans avoir vu le reste de la vidéo.
- Ne coupe jamais au milieu d'une phrase et ne propose pas deux moments qui répètent la même idée.
- "score" est un entier de 0 à 100 mesurant l'intérêt du passage pour le style demandé.
- "title" : titre accrocheur et fidèle (80 caractères max), sans point final. "hook" : accroche orale de 5 à 10 mots, fidèle, concrète, qui crée une vraie curiosité (question, contraste, chiffre réel ou conséquence). "reason" : une phrase expliquant le choix.
- Interdits dans title et hook : « Découvrez », « Plongez », « Dans cette vidéo », « Incroyable », « Vous ne croirez jamais », et toute promesse absente du passage.
- Même langue que la transcription pour title, hook et reason.${languageDirective(opts.transcript.language, 'title, hook et reason')}
Réponds uniquement avec ce JSON :
{"moments":[{"start":0,"end":30,"title":"...","hook":"...","score":80,"reason":"..."}]}`;
  const raw = await chatOllama(opts.ollamaPort, opts.ollamaModel, SYSTEM_ANALYSIS, user, {
    temperature: opts.temperature,
    json: true,
    signal: opts.signal,
    numCtx: 8192,
    numPredict: 1800,
    timeoutMs: 300_000,
  });
  const parsed = parseJsonLoose<{ moments?: unknown }>(raw);
  const arr = Array.isArray(parsed?.moments) ? (parsed!.moments as unknown[]) : [];
  const moments: AiMoment[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    const start = Number(m.start);
    const end = Number(m.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const title = typeof m.title === 'string' ? m.title.trim().slice(0, 110) : '';
    const hook = typeof m.hook === 'string' ? m.hook.trim().slice(0, 130) : '';
    const reason = typeof m.reason === 'string' ? m.reason.trim().slice(0, 240) : '';
    const score = Number.isFinite(Number(m.score)) ? Number(m.score) : 60;
    moments.push({
      start: Math.min(Math.max(start, chunk.start - 0.5), chunk.end),
      end: Math.min(Math.max(end, chunk.start), chunk.end + 0.5),
      title: title || hook || 'Moment clé',
      hook: hook || title || 'Découvrez ce passage',
      score: Math.min(100, Math.max(0, score)),
      reason,
    });
  }
  return moments;
}

async function enrichWithOllama(
  passages: Passage[],
  textByIndex: Map<number, string>,
  opts: AnalyzeOptions,
  onBatchDone?: (done: number, total: number) => void,
): Promise<Map<number, { titles: string[]; hooks: string[]; description: string; hashtags: string[] }>> {
  const results = new Map<number, { titles: string[]; hooks: string[]; description: string; hashtags: string[] }>();
  // One passage per request: small local models mix up attachment indices in batches.
  const BATCH = 1;
  const totalBatches = Math.ceil(passages.length / BATCH);
  for (let b = 0; b < passages.length; b += BATCH) {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const batch = passages.slice(b, b + BATCH);
    const blocks = batch
      .map((p, i) => {
        const text = (textByIndex.get(p.index) ?? '').slice(0, 1600);
        return `Passage ${i} (index ${i}) — titre actuel : ${p.title} — hook actuel : ${p.hook}\nTexte : ${text}`;
      })
      .join('\n\n');
    const user = `Pour chaque passage ci-dessous, propose :
- "titles" : 4 titres accrocheurs et fidèles (80 caractères max chacun), classés du plus fort au plus faible.
- "hooks" : 4 hooks courts et fidèles (5 à 10 mots chacun), classés du plus fort au plus faible. Chaque hook doit être une phrase autonome, concrète, avec une vraie tension ou curiosité. Interdits : « Découvrez », « Plongez », « Dans cette vidéo », « Incroyable », « Vous ne croirez jamais », et toute affirmation absente du texte.
- "description" : 1 à 2 phrases de description fidèles.
- "hashtags" : 6 hashtags pertinents (chacun commençant par #), en lien direct avec le contenu.
Ne recopie pas forcément les titres et hooks actuels : propose de vraies alternatives, sans inventer de citation ni de chiffre. Garde la langue du passage.${languageDirective(opts.transcript.language, 'titles, hooks et description')}

${blocks}

Réponds uniquement avec ce JSON :
{"clips":[{"index":0,"titles":["...","...","...","..."],"hooks":["...","...","...","..."],"description":"...","hashtags":["#...","#..."]}]}`;
    try {
      const raw = await chatOllama(opts.ollamaPort, opts.ollamaModel, SYSTEM_ENRICH, user, {
        temperature: Math.max(0.2, opts.temperature),
        json: true,
        signal: opts.signal,
        numCtx: 8192,
        numPredict: 2200,
        timeoutMs: 300_000,
      });
      const parsed = parseJsonLoose<{ clips?: unknown }>(raw);
      const clips = Array.isArray(parsed?.clips) ? (parsed!.clips as unknown[]) : [];
      clips.forEach((entry, idx) => {
        if (!entry || typeof entry !== 'object') return;
        const c = entry as Record<string, unknown>;
        const targetIndex = Number.isFinite(Number(c.index)) ? Number(c.index) : idx;
        if (targetIndex < 0 || targetIndex >= batch.length) return;
        const p = batch[targetIndex];
        const titles = Array.isArray(c.titles)
          ? c.titles.filter((x): x is string => typeof x === 'string')
          : [];
        const hooks = Array.isArray(c.hooks)
          ? c.hooks.filter((x): x is string => typeof x === 'string')
          : [];
        const description = typeof c.description === 'string' ? c.description : '';
        const hashtags = Array.isArray(c.hashtags)
          ? c.hashtags.filter((x): x is string => typeof x === 'string')
          : typeof c.hashtags === 'string'
            ? String(c.hashtags).split(/[\s,]+/)
            : [];
        results.set(p.index, { titles, hooks, description, hashtags });
      });
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      log('warn', 'analyze', `Enrichment batch ${b / BATCH + 1} failed`, err);
    }
    onBatchDone?.(Math.floor(b / BATCH) + 1, totalBatches);
  }
  return results;
}

function cleanProposalList(list: string[], maxLen: number, maxWords = 14): string[] {
  const out: string[] = [];
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    let s = raw.replace(/^[\s"'«»“”\-–—•\d.)]+/, '').replace(/\s+/g, ' ').trim();
    s = s.replace(/^["'«“”]+|["'»“”]+$/g, '').trim();
    if (!s) continue;
    const words = s.split(/\s+/);
    if (words.length > maxWords) s = words.slice(0, maxWords).join(' ') + '…';
    if (s.length > maxLen) s = `${s.slice(0, maxLen - 1).trim()}…`;
    if (s) out.push(s);
  }
  return out;
}

const LANGUAGE_MARKERS: Record<string, Set<string>> = {
  fr: new Set(
    `le les une des du et est pas pour avec dans sur aux cette ces nous vous ils elles mais plus sans comme être avoir faire tout très bien journée travail productivité vitesse clarté habitude efficaces personnes choses attention complète aujourd hui`.split(
      ' ',
    ),
  ),
  en: new Set(
    `the and is are was were of to in on for with this that these those you your we our they their it as at by not no from but or very just about what how why when where who can could should would have has had`.split(
      ' ',
    ),
  ),
  es: new Set(
    `el los las una unos unas del y es son para por con sin sobre este esta estos estas pero más ser estar hacer muy día trabajo productividad cuestión velocidad sino claridad hábito personas cosas atención completa hoy`.split(
      ' ',
    ),
  ),
};

/** Heuristic guard against small local models drifting into another language. */
function isForeignLanguage(text: string, expectedCode: string): boolean {
  const expected = String(expectedCode || '').toLowerCase().split('-')[0];
  if (!LANGUAGE_MARKERS[expected]) return false;
  const tokens = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (tokens.length < 3) return false;
  const scores: Record<string, number> = { fr: 0, en: 0, es: 0 };
  for (const token of tokens) {
    for (const [lang, markers] of Object.entries(LANGUAGE_MARKERS)) {
      if (markers.has(token)) scores[lang] += token.length >= 4 ? 2 : 1;
    }
  }
  if (/[ñ¿¡]/u.test(text)) scores.es += 3;
  if (/[çœèêù]/iu.test(text)) scores.fr += 2;
  const expectedScore = scores[expected] ?? 0;
  const otherBest = Object.entries(scores)
    .filter(([lang]) => lang !== expected)
    .reduce((best, [, score]) => Math.max(best, score), 0);
  return otherBest >= 2 && otherBest > expectedScore + 1;
}

/** Prefer short, title-like proposals over raw transcript sentences. */
function titleQuality(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  let score = 100;
  score -= Math.max(0, words.length - 8) * 7;
  score -= Math.max(0, 12 - words.length) * 2;
  if (/[.!?]$/.test(text.trim())) score -= 18;
  if (/[,;:]/.test(text)) score -= 12;
  if (text.includes('…')) score -= 15;
  if (!/^[\p{Lu}\p{N}]/u.test(text.trim())) score -= 8;
  return score;
}

function rankTitles(list: string[], limit = 5, expectedLanguage = ''): string[] {
  return uniqueStrings(
    list.filter((s) => !isForeignLanguage(s, expectedLanguage)).sort((a, b) => titleQuality(b) - titleQuality(a)),
    limit,
  );
}

/** Hooks are short spoken-style lines: questions/exclamations are welcome, truncated fragments are not. */
function hookQuality(text: string): number {
  const trimmed = text.trim();
  const lower = norm(trimmed);
  const words = trimmed.split(/\s+/).filter(Boolean);
  let score = 100;
  score -= Math.max(0, words.length - 10) * 8;
  score -= Math.max(0, 5 - words.length) * 6;
  if (/[?!]$/.test(trimmed)) score += 9;
  else if (/[.,;:]$/.test(trimmed)) score -= 22;
  if (trimmed.includes('…') || /\.\.\.$/.test(trimmed)) score -= 55;
  if (!/^[\p{Lu}\p{N}]/u.test(trimmed)) score -= 12;
  if (WEAK_HOOK_STARTS.some((start) => lower.startsWith(start))) score -= 34;
  const genericHits = GENERIC_HOOK_PATTERNS.filter((pattern) => pattern.test(trimmed)).length;
  if (genericHits) score -= Math.min(3, genericHits) * 38;
  // Reward hooks that promise something concrete rather than vague hype.
  if (/\d/.test(trimmed)) score += 8;
  if (/\b(vous|tu|ton|ta|tes|your|you)\b/i.test(trimmed)) score += 5;
  if (/\b(mais|sauf|pourtant|au lieu|erreur|jamais|personne|contre|but|instead|never|mistake)\b/i.test(trimmed)) score += 6;
  const properNouns = words.slice(1).filter((word) => /^[\p{Lu}]/u.test(word)).length;
  if (properNouns > 0) score += Math.min(6, properNouns * 3);
  // A hook that simply repeats the first sentence is weaker than a crafted angle.
  if (words.length > 12) score -= 10;
  return score;
}

function isGenericHook(text: string): boolean {
  return GENERIC_HOOK_PATTERNS.some((pattern) => pattern.test(text));
}

function rankHooks(list: string[], limit = 5, expectedLanguage = ''): string[] {
  return uniqueStrings(
    list
      .filter((s) => !isForeignLanguage(s, expectedLanguage) && !isGenericHook(s))
      .sort((a, b) => hookQuality(b) - hookQuality(a)),
    limit,
  );
}

function sanitizeDescription(text: string, expectedLanguage = ''): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.replace(/[^\p{L}\p{N}]/gu, '').length < 20) return '';
  if (isForeignLanguage(clean, expectedLanguage)) return '';
  return clean.slice(0, 320);
}

function normalizeTagList(list: string[]): string[] {
  return uniqueStrings(list.map(normalizeHashtag).filter(Boolean), 9);
}

/**
 * Keep the strongest title/hook per passage, then make sure different passages
 * do not all surface the same generic angle. When a duplicate is found we use
 * the next-best alternative instead of dropping the passage.
 */
function dedupePassageProposals(passages: Passage[]): void {
  const usedHooks = new Set<string>();
  const usedTitles = new Set<string>();
  const ordered = [...passages].sort((a, b) => b.score - a.score);
  for (const passage of ordered) {
    const hooks = passage.alternatives.hooks.length ? passage.alternatives.hooks : [passage.hook];
    let hook = hooks.find((candidate) => !usedHooks.has(norm(candidate)));
    if (!hook) hook = hooks[0] ?? passage.hook;
    passage.hook = hook;
    const hookIndex = hooks.indexOf(hook);
    if (hookIndex > 0) passage.alternatives.hooks = [hook, ...hooks.slice(0, hookIndex), ...hooks.slice(hookIndex + 1)];
    usedHooks.add(norm(hook));

    const titles = passage.alternatives.titles.length ? passage.alternatives.titles : [passage.title];
    let title = titles.find((candidate) => !usedTitles.has(norm(candidate)));
    if (!title) title = titles[0] ?? passage.title;
    passage.title = title;
    const titleIndex = titles.indexOf(title);
    if (titleIndex > 0) passage.alternatives.titles = [title, ...titles.slice(0, titleIndex), ...titles.slice(titleIndex + 1)];
    usedTitles.add(norm(title));
  }
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export async function analyzeTranscript(opts: AnalyzeOptions): Promise<AnalyzeResult> {
  const sentences = buildSentences(opts.transcript);
  if (!sentences.length) return { passages: [], engine: 'heuristic' };
  const videoDuration = opts.transcript.duration || sentences[sentences.length - 1].end;

  // Decide whether real local AI can be used
  let aiAvailable = false;
  if (opts.useAi && opts.ollamaModel) {
    try {
      const alive = await pingOllama(opts.ollamaPort, 1500);
      if (alive) {
        const installed = isOllamaModelInstalled(opts.ollamaModel);
        aiAvailable = installed;
      }
    } catch {
      aiAvailable = false;
    }
  }

  let aiPassages: (RawCandidate & { aiScore: number; title: string; hook: string; reason: string })[] = [];

  if (aiAvailable) {
    try {
      const chunks = buildChunks(sentences);
      const totalDuration = Math.max(1, videoDuration);
      for (let ci = 0; ci < chunks.length; ci++) {
        if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const chunk = chunks[ci];
        const chunkShare = (chunk.end - chunk.start) / totalDuration;
        const askCount = Math.min(7, Math.max(2, Math.ceil(opts.targetCount * chunkShare * 2.0)));
        opts.onProgress?.(0.62 * (ci / chunks.length), 'chunk', { i: ci + 1, n: chunks.length });
        let moments: AiMoment[] = [];
        try {
          moments = await analyzeChunkWithOllama(chunk, ci, chunks.length, opts, askCount);
        } catch (err) {
          if (opts.signal?.aborted) throw err;
          log('warn', 'analyze', `Ollama chunk ${ci + 1}/${chunks.length} failed`, err);
        }
        for (const m of moments) {
          if (!(m.end > m.start)) continue;
          const snapped = snapRange(sentences, m.start, m.end, opts.targetDuration, videoDuration);
          const duration = snapped.end - snapped.start;
          if (duration < Math.min(4, opts.targetDuration * 0.5)) continue;
          const text = snapped.text || chunk.sentences.find((s) => s.start >= m.start)?.text || '';
          if (!text.trim()) continue;
          const h = heuristicScore(text, text.split(/\s+/).length, duration, opts.style);
          const score = Math.round(Math.min(99, Math.max(10, m.score * 0.8 + h.score * 0.2)));
          aiPassages.push({
            start: snapped.start,
            end: snapped.end,
            text,
            score,
            aiScore: m.score,
            title: m.title,
            hook: m.hook,
            reason: m.reason || buildReason(score, h.features, opts.locale),
            features: h.features,
          });
        }
        opts.onProgress?.(0.62 * ((ci + 1) / chunks.length), 'analyze');
      }
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      log('warn', 'analyze', 'Ollama analysis failed, falling back to heuristic', err);
      aiPassages = [];
    }
  }

  // Rank and dedupe AI candidates
  aiPassages.sort((a, b) => b.score - a.score || a.start - b.start);
  const chosenAi = selectNonOverlapping(aiPassages, opts.targetCount, 0.3);
  type AiCandidate = RawCandidate & { aiScore?: number; title?: string; hook?: string };
  let chosen: AiCandidate[] = chosenAi;
  if (chosen.length < opts.targetCount) {
    // relax overlap constraint to fill more clips from AI candidates
    const extra = selectNonOverlapping(aiPassages, opts.targetCount, 0.55);
    if (extra.length > chosen.length) chosen = extra;
  }

  // Supplement with heuristic candidates if AI produced too few
  let supplemented = false;
  if (chosen.length < opts.targetCount) {
    const need = opts.targetCount - chosen.length;
    const extra = heuristicPipeline(opts, sentences, chosen, opts.targetCount).slice(0, need);
    if (extra.length) supplemented = true;
    chosen = [...chosen, ...extra];
  }

  if (!chosen.length) {
    return { passages: [], engine: aiAvailable ? 'ollama' : 'heuristic' };
  }

  const engine: 'ollama' | 'heuristic' = aiAvailable && chosenAi.length > 0 ? 'ollama' : 'heuristic';
  // Re-rank combined list: AI moments keep their score, heuristic ones already have theirs
  chosen.sort((a, b) => b.score - a.score || a.start - b.start);
  chosen = chosen.slice(0, opts.targetCount);

  const passages: Passage[] = chosen.map((c, i) => {
    const fallback = extractiveProposals(c.text, opts.style, opts.locale);
    const aiTitle = typeof (c as any).title === 'string' ? (c as any).title : '';
    const aiHook = typeof (c as any).hook === 'string' ? (c as any).hook : '';
    const reasonOk = c.reason && !isForeignLanguage(c.reason, opts.transcript.language);
    const reason = reasonOk
      ? c.reason
      : buildReason(c.score, heuristicScore(c.text, c.text.split(/\s+/).length, c.end - c.start, opts.style).features, opts.locale);
    return buildPassage({
      projectId: opts.projectId,
      index: i,
      start: c.start,
      end: c.end,
      text: c.text,
      title: aiTitle && !isForeignLanguage(aiTitle, opts.transcript.language) ? aiTitle : fallback.titles[0],
      hook: aiHook && !isForeignLanguage(aiHook, opts.transcript.language) ? aiHook : fallback.hooks[0],
      score: c.score,
      reason,
      style: opts.style,
      locale: opts.locale,
      source: aiPassages.some((a) => a === (c as unknown)) ? 'ai' : 'heuristic',
    });
  });

  // Enrich with AI-written titles / hooks / descriptions / hashtags when AI is available
  if (engine === 'ollama') {
    const textByIndex = new Map<number, string>();
    chosen.forEach((c, i) => textByIndex.set(i, c.text));
    try {
      const enrichments = await enrichWithOllama(passages, textByIndex, opts, (done, total) => {
        opts.onProgress?.(0.62 + 0.38 * (done / Math.max(1, total)), 'enrich');
      });
      for (const p of passages) {
        const e = enrichments.get(p.index);
        if (!e) continue;
        const language = opts.transcript.language;
        const titles = cleanProposalList(e.titles, 88, 12);
        const hooks = cleanProposalList(e.hooks, 110, 10);
        const desc = sanitizeDescription(e.description, language);
        const aiTags = normalizeTagList(e.hashtags);
        const mergedTitles = rankTitles([...titles, ...p.alternatives.titles], 5, language);
        const mergedHooks = rankHooks([...hooks, ...p.alternatives.hooks], 5, language);
        const mergedDescs = uniqueStrings([desc, ...p.alternatives.descriptions].filter(Boolean), 4);
        const mergedTags = uniqueTagGroups([aiTags, ...p.alternatives.hashtags].filter((g) => g.length > 0));
        p.alternatives = {
          titles: mergedTitles.length ? mergedTitles : p.alternatives.titles,
          hooks: mergedHooks.length ? mergedHooks : p.alternatives.hooks,
          descriptions: mergedDescs.length ? mergedDescs : p.alternatives.descriptions,
          hashtags: mergedTags.length ? mergedTags : p.alternatives.hashtags,
        };
        if (p.alternatives.titles.length) p.title = p.alternatives.titles[0];
        if (p.alternatives.hooks.length) p.hook = p.alternatives.hooks[0];
        if (p.alternatives.descriptions.length) p.description = p.alternatives.descriptions[0];
        if (p.alternatives.hashtags.length) p.hashtags = p.alternatives.hashtags[0];
        if (p.hashtags.length < 6) {
          const seen = new Set(p.hashtags);
          for (const tag of p.alternatives.hashtags.flat()) {
            if (p.hashtags.length >= 6) break;
            if (!seen.has(tag)) {
              seen.add(tag);
              p.hashtags.push(tag);
            }
          }
          if (p.alternatives.hashtags.length) p.alternatives.hashtags[0] = [...p.hashtags];
        }
      }
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      log('warn', 'analyze', 'Enrichment failed, keeping extractive proposals', err);
    }
  }
  dedupePassageProposals(passages);
  opts.onProgress?.(1, 'analyze');

  return {
    passages,
    engine,
    note: engine === 'heuristic'
      ? undefined
      : supplemented
        ? 'supplemented'
        : undefined,
  };
}

export function passageRangeText(transcript: Transcript, start: number, end: number): string {
  const segs = (transcript.segments ?? []).filter((s) => s.end > start && s.start < end);
  if (segs.length) return segs.map((s) => s.text.trim()).join(' ');
  return joinWords((transcript.words ?? []).filter((w) => w.end > start && w.start < end));
}
