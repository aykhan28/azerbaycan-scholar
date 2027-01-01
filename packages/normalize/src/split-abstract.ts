import { CONFIDENT, detectTextLanguage, type Language } from './detect-language.ts';
import { fixMixedScript } from './letters.ts';

export interface AbstractBlock {
  lang: Language;
  text: string;
}

export interface SplitAbstractResult {
  /**
   * - `split`: confidently separated into 2+ contiguous language blocks (each >= 2 sentences).
   * - `line-broken`: language switch detected, not confident enough to split into separate fields,
   *   so newlines are ensured at language-change boundaries.
   * - `unchanged`: single language; `text` is the original input.
   */
  status: 'split' | 'line-broken' | 'unchanged';
  /** Present when `status === 'split'`: one block per detected language, in order of appearance. */
  blocks: AbstractBlock[];
  /** Original text (`unchanged`) or text with newlines at language switches (`line-broken`). */
  text: string;
}

/** Common abbreviations in Azerbaijani, Turkish, Russian and English that do not end a sentence. */
const ABBREVIATIONS = new Set([
  // Azerbaijani / Turkish
  's',
  'səh',
  'prof',
  'dr',
  'dos',
  'akad',
  'məs',
  'təq',
  'il',
  'ə',
  'əs',
  'm',
  'sm',
  'mm',
  'ml',
  'kq',
  'q',
  'l',
  'h',
  'dəq',
  'san',
  'ş',
  'r',
  'k',
  'b',
  'i',
  'a',
  'v',
  'n',
  // Russian
  'д',
  'п',
  'е',
  'к',
  'н',
  'о',
  'др',
  'пр',
  'г',
  'гг',
  'в',
  'вв',
  'см',
  'ср',
  'стр',
  'с',
  'рис',
  'табл',
  'гл',
  'разд',
  'проф',
  'доц',
  'акад',
  'им',
  'мл',
  'мг',
  'кг',
  'мм',
  'м',
  'л',
  'ч',
  'мин',
  'сек',
  'тыс',
  'млн',
  'млрд',
  'руб',
  'чел',
  'т',
  'ст',
  'ул',
  'обл',
  'авт',
  'ред',
  'изд',
  'пер',
  // English
  'e',
  'g',
  'etc',
  'al',
  'vs',
  'fig',
  'figs',
  'tab',
  'no',
  'vol',
  'pp',
  'p',
  'mr',
  'mrs',
  'ms',
  'st',
  'inc',
  'ltd',
  'approx',
  'ca',
  'cf',
  'ed',
  'eds',
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec',
  'dept',
  'univ',
  'assoc',
  'ref',
  'refs',
  'eq',
  'eqs',
  'ch',
  'sec',
  'min',
  'max',
  'avg',
]);

/** Words that often start a translated abstract block, even when glued to the previous word. */
const HEADING_BOUNDARY =
  /(Abstract|Summary|Annotation|Xülas[əә]|Annotasiya|Özet|Аннотация|Резюме)(?=\s*[:.\-–—]|\s+\p{Lu}|\p{Lu})/gu;

const NON_HEADING_PREFIX = new Set([
  'this',
  'the',
  'an',
  'a',
  'our',
  'bu',
  'həmin',
  'в',
  'на',
  'из',
]);

const KEYWORDS_LINE = /^(?:Ключевые\s+слова|Keywords|Key\s+words|Açar\s+sözlər)\s*[:.–—-]/iu;

/** Words that open a sentence rather than a person's surname, used after a single-letter token like "hepatitis B." */
const SENTENCE_STARTERS = new Set([
  // English
  'the',
  'this',
  'these',
  'that',
  'those',
  'there',
  'therefore',
  'thus',
  'however',
  'moreover',
  'furthermore',
  'meanwhile',
  'during',
  'after',
  'before',
  'while',
  'when',
  'although',
  'because',
  'since',
  'results',
  'methods',
  'conclusions',
  'conclusion',
  'patients',
  'in',
  'for',
  'as',
  'it',
  'we',
  'our',
  'all',
  'both',
  'among',
  'according',
  // Russian
  'таким',
  'однако',
  'кроме',
  'помимо',
  'при',
  'для',
  'под',
  'на',
  'по',
  'было',
  'были',
  'результаты',
  'также',
  'наряду',
  'все',
  'после',
  'согласно',
  'в',
  'с',
  // Azerbaijani
  'məqalədə',
  'tədqiqat',
  'tədqiqatda',
  'tədqiqata',
  'buna',
  'beləliklə',
  'lakin',
  'eyni',
  'həmçinin',
  'nəticədə',
  'nəticələr',
  'araşdırma',
  'araşdırmada',
  'bu',
  'son',
]);

const SENTENCE_CONFIDENCE = 0.55;
const MIN_SENTENCE_LETTERS = 15;
const MIN_BLOCK_LETTERS = 80;

interface Segment {
  text: string;
  para: number;
  lang: Language | null;
}

interface Run {
  lang: Language | null;
  segs: Segment[];
}

function countLetters(text: string): number {
  return text.match(/\p{L}/gu)?.length ?? 0;
}

function wordScript(word: string): 'lat' | 'cyr' | null {
  const fixed = fixMixedScript(word);
  const lat = fixed.match(/\p{Script=Latin}/gu)?.length ?? 0;
  const cyr = fixed.match(/\p{Script=Cyrillic}/gu)?.length ?? 0;
  if (lat === 0 && cyr === 0) return null;
  if (cyr > lat) return 'cyr';
  if (lat > cyr) return 'lat';
  return null;
}

/** Splits an abstract into paragraphs at existing newlines, abstract headings, and script switches. */
function splitHardBoundaries(raw: string): string[] {
  const withHeadings = raw.replace(
    HEADING_BOUNDARY,
    (match, _word, offset: number, str: string) => {
      if (offset === 0) return match;
      const before = str.slice(0, offset);
      if (/\n\s*$/.test(before)) return match;
      const after = str.slice(offset + match.length);
      const hasPunct = /^\s*[:.\-–—]/.test(after);
      const prevWord = /(\p{L}+)\s*$/u.exec(before)?.[1]?.toLowerCase() ?? '';
      if (!hasPunct && NON_HEADING_PREFIX.has(prevWord)) return match;
      return `\n${match}`;
    },
  );

  const paragraphs: string[] = [];
  for (const line of withHeadings.split(/\n+/)) {
    const trimmed = line.trim();
    if (trimmed === '') continue;
    const words = [...trimmed.matchAll(/\S+/g)].map((match) => ({
      index: match.index,
      text: match[0],
      script: wordScript(match[0]),
    }));

    const breakOffsets: number[] = [];
    let currentScript: 'lat' | 'cyr' | null = null;
    let currentRun = 0;
    for (let i = 0; i < words.length; i++) {
      const sc = words[i]!.script;
      if (sc === null) continue;
      if (currentScript === null) {
        currentScript = sc;
        currentRun = 1;
      } else if (sc === currentScript) {
        currentRun++;
      } else {
        // Require a sustained switch so short borrowed terms ("IgG", "MSI", "ОГВ") do not break.
        let nextRun = 0;
        let nextLetters = 0;
        for (let j = i; j < words.length; j++) {
          const nextScript = words[j]!.script;
          if (nextScript === null) continue;
          if (nextScript === sc) {
            nextRun++;
            nextLetters += countLetters(words[j]!.text);
          } else {
            break;
          }
        }
        if (currentRun >= 3 && nextRun >= 3 && nextLetters >= 15) {
          breakOffsets.push(words[i]!.index);
          currentScript = sc;
          currentRun = 1;
        }
      }
    }

    if (breakOffsets.length === 0) {
      paragraphs.push(trimmed);
    } else {
      const points = [0, ...breakOffsets, trimmed.length];
      for (let k = 0; k < points.length - 1; k++) {
        const chunk = trimmed.slice(points[k], points[k + 1]).trim();
        if (chunk !== '') paragraphs.push(chunk);
      }
    }
  }
  return paragraphs;
}

/** Splits one paragraph into sentences, avoiding false splits on abbreviations, initials and numbers. */
export function splitSentences(paragraph: string): string[] {
  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < paragraph.length; i++) {
    const ch = paragraph[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;

    let end = i;
    while (end + 1 < paragraph.length && '.!?'.includes(paragraph[end + 1]!)) end++;
    let afterEnd = end + 1;
    while (afterEnd < paragraph.length && /["”»’')\]}]/.test(paragraph[afterEnd]!)) afterEnd++;

    let nextIdx = afterEnd;
    while (nextIdx < paragraph.length && /\s/.test(paragraph[nextIdx]!)) nextIdx++;
    if (nextIdx >= paragraph.length) break;

    const hadSpace = nextIdx > afterEnd;
    const nextChar = paragraph[nextIdx]!;
    const nextChar2 = paragraph[nextIdx + 1] ?? '';
    const startsSentence =
      /\p{Lu}/u.test(nextChar) || (/[“"«‘'([]/.test(nextChar) && /\p{Lu}/u.test(nextChar2));
    if (!startsSentence) {
      i = end;
      continue;
    }

    if (ch === '.' && end === i) {
      const before = paragraph.slice(start, i);
      // Numbered list item ("1. First") rather than sentence end.
      if (/^\s*\d+$/.test(before)) {
        i = end;
        continue;
      }
      // Without a space, only split when clearly glued sentence-end ("ислама.С", "Резюме.В"),
      // never inside URLs, decimals, or initials ("M.A.").
      if (!hadSpace && !/\p{Ll}{3,}$/u.test(before)) {
        i = end;
        continue;
      }
      // Multi-dot abbreviations ("M.A.", "C.İ.", "т.д.", "e.g.").
      if (/(?:^|[\s(])(?:\p{L}{1,3}\.)+\p{L}{1,3}$/u.test(before)) {
        i = end;
        continue;
      }
      const word = /([\p{L}\p{N}]+)$/u.exec(before)?.[1] ?? '';
      // Single-letter initials or markers ("A.", "B.", "В.") do not end a sentence unless the
      // following token clearly starts a new sentence (e.g. "hepatitis B. Therefore," / "гепатитом В. Таким").
      if (word.length === 1 && /\p{L}/u.test(word)) {
        const nextWordMatch = /^(\p{L}+)(,)?/u.exec(paragraph.slice(nextIdx));
        const nextWord = nextWordMatch?.[1]?.toLowerCase() ?? '';
        const followedByComma = nextWordMatch?.[2] === ',';
        if (!followedByComma && !SENTENCE_STARTERS.has(nextWord)) {
          i = end;
          continue;
        }
      } else if (ABBREVIATIONS.has(word.toLowerCase())) {
        i = end;
        continue;
      }
    }

    const segment = paragraph.slice(start, afterEnd).trim();
    if (segment !== '') sentences.push(segment);
    start = nextIdx;
    i = nextIdx - 1;
  }

  const tail = paragraph.slice(start).trim();
  if (tail !== '') sentences.push(tail);
  return sentences;
}

function classifySentence(sentence: string): Language | null {
  if (countLetters(sentence) < MIN_SENTENCE_LETTERS) return null;
  const guess = detectTextLanguage(sentence);
  if (guess.language === null || guess.confidence < SENTENCE_CONFIDENCE) return null;
  return guess.language;
}

function joinSegments(segments: Segment[]): string {
  let out = '';
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    if (i === 0) {
      out = seg.text;
    } else {
      const sep = seg.para !== segments[i - 1]!.para ? '\n' : ' ';
      out += sep + seg.text;
    }
  }
  return out;
}

function buildRuns(segments: Segment[]): Run[] {
  const runs: Run[] = [];
  for (const seg of segments) {
    const last = runs.at(-1);
    if (last && last.lang === seg.lang) {
      last.segs.push(seg);
    } else {
      runs.push({ lang: seg.lang, segs: [seg] });
    }
  }
  return runs;
}

/**
 * Merges single-sentence islands surrounded by the same language (e.g. a Russian medical sentence
 * containing English terms inside a Russian block) so a language switch must last >= 2 sentences.
 */
function absorbSingleSentenceIslands(initialRuns: Run[]): Run[] {
  const runs = initialRuns.map((run) => ({ lang: run.lang, segs: [...run.segs] }));
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 1; i < runs.length - 1; i++) {
      const prev = runs[i - 1]!;
      const curr = runs[i]!;
      const next = runs[i + 1]!;
      if (curr.segs.length < 2 && prev.lang !== null && prev.lang === next.lang) {
        prev.segs.push(...curr.segs, ...next.segs);
        runs.splice(i, 2);
        changed = true;
        break;
      }
    }
  }
  return runs;
}

function isPureTrAzFalseSplit(majorRuns: Run[]): boolean {
  const langs = new Set(majorRuns.map((run) => run.lang));
  if (langs.size !== 2 || !langs.has('az') || !langs.has('tr')) return false;
  const trRun = majorRuns.find((run) => run.lang === 'tr');
  const firstText = trRun?.segs[0]?.text ?? '';
  return !/^Özet\b/iu.test(firstText);
}

/**
 * Splits a mixed-language abstract (e.g. Russian + Azerbaijani + English joined in one text) into
 * separate per-language blocks when confident, or inserts line breaks at language switches when
 * uncertain.
 */
export function splitAbstract(raw: string): SplitAbstractResult {
  const trimmed = raw.trim();
  if (trimmed === '') return { status: 'unchanged', blocks: [], text: raw };

  const paragraphs = splitHardBoundaries(trimmed);
  const segments: Segment[] = [];
  for (let paraIndex = 0; paraIndex < paragraphs.length; paraIndex++) {
    for (const sentence of splitSentences(paragraphs[paraIndex]!)) {
      segments.push({
        text: sentence,
        para: paraIndex,
        lang: classifySentence(sentence),
      });
    }
  }
  if (segments.length === 0) return { status: 'unchanged', blocks: [], text: raw };

  // Propagate unknown short sentences (such as headings or short titles) to their surrounding block.
  for (let i = 0; i < segments.length; i++) {
    if (segments[i]!.lang !== null) continue;
    const prev = segments[i - 1];
    const next = segments[i + 1];
    const isParaStart = !prev || prev.para !== segments[i]!.para;
    if (isParaStart && next && next.para === segments[i]!.para && next.lang !== null) {
      segments[i]!.lang = next.lang;
    } else if (prev && prev.para === segments[i]!.para && prev.lang !== null) {
      segments[i]!.lang = prev.lang;
    } else if (next && next.lang !== null) {
      segments[i]!.lang = next.lang;
    } else if (prev && prev.lang !== null) {
      segments[i]!.lang = prev.lang;
    }
  }

  const runs = absorbSingleSentenceIslands(buildRuns(segments));
  const majorRuns = runs.filter((run) => run.lang !== null && run.segs.length >= 2);
  const distinctMajorLangs = new Set(majorRuns.map((run) => run.lang));

  if (distinctMajorLangs.size >= 2 && !isPureTrAzFalseSplit(majorRuns)) {
    const isContiguous = majorRuns.length === distinctMajorLangs.size;
    // Check any leftover 1-sentence edge runs (e.g. a stray "Ключевые слова:" prefix).
    const minorRuns = runs.filter((run) => run.segs.length < 2);
    const onlyHarmlessEdgeMinor = minorRuns.every((run) => {
      const idx = runs.indexOf(run);
      const isEdge = idx === 0 || idx === runs.length - 1;
      return isEdge && KEYWORDS_LINE.test(run.segs[0]?.text ?? '');
    });

    if (isContiguous && onlyHarmlessEdgeMinor) {
      const blocks: AbstractBlock[] = [];
      let allConfident = true;
      for (const run of majorRuns) {
        const blockText = joinSegments(run.segs);
        const guess = detectTextLanguage(blockText);
        if (
          guess.language !== run.lang ||
          guess.confidence < CONFIDENT ||
          countLetters(blockText) < MIN_BLOCK_LETTERS
        ) {
          allConfident = false;
          break;
        }
        blocks.push({ lang: run.lang!, text: blockText });
      }
      if (allConfident) {
        return { status: 'split', blocks, text: trimmed };
      }
    }
  }

  // Not confident enough to split into separate language fields: if there is a real switch among
  // az/ru/en, ensure a newline at every language-change boundary so the page separates them visually.
  const distinctCoreLangs = new Set(
    runs.map((run) => run.lang).filter((lang): lang is Language => lang !== null && lang !== 'tr'),
  );
  if (distinctCoreLangs.size >= 2) {
    const lineBroken = runs.map((run) => joinSegments(run.segs)).join('\n');
    return { status: 'line-broken', blocks: [], text: lineBroken };
  }

  return { status: 'unchanged', blocks: [], text: raw };
}
