import { fixMixedScript } from './letters.ts';

export type Language = 'az' | 'tr' | 'ru' | 'en';

export interface LanguageGuess {
  /** Null when the text is empty or in none of the four languages. */
  language: Language | null;
  /** 0 to 1. Not a probability; compare it with `CONFIDENT`. */
  confidence: number;
  /** Why the guess was made, for debugging and for the review tool. */
  reasons: string[];
}

/** Guesses at or above this confidence are used; lower ones need a person to decide. */
export const CONFIDENT = 0.75;

// Words are compared in lowercase with ı written as i, because capitals lose the difference.
const words = (list: string) => new Set(list.split(' '));

/** Frequent words of one language that the other three do not have. */
const FREQUENT_WORDS: Record<Language, Set<string>> = {
  az: words(
    'və ilə üçün isə həm hər də nə kimi üzrə görə haqqinda olunur edilir olunmuşdur edilmişdir ' +
      'edilib olunub deyil yəni onlarin bütün müxtəlif xülasə məqalədə açar sözlər elmi əsas ' +
      'olduğu artiq çox necə yalniz bəzi rolu təhlili inkişafi tədqiqi xüsusiyyətləri',
  ),
  tr: words(
    've ile için olarak değil gibi göre çok kadar üzerine üzerinde tarafindan hakkinda özet ' +
      'anahtar kelimeler çalişmada makalede makale çalişma araştirma ise hem her bağlaminda ' +
      'arasindaki olduğu etkisi incelenmesi değerlendirme örneği türkiye bir yöntem amaci ' +
      'eden ettiği yilinda yüzyil yeni döneminde bazi',
  ),
  ru: words(
    'и в на с по для из от что как не это к о при или их его также были между является статье ' +
      'исследования влияние анализ роль развития особенности',
  ),
  en: words(
    'the of and in to for is on with by from as that are this an at its was were which between ' +
      'their study analysis abstract based using role development features problems problem',
  ),
};

/** Turkish endings where Azerbaijani has q or d: -mak/-maq, -mıştır/-mışdır, -maktadır. */
const TURKISH_ENDING =
  /(?:mak|luk|arak|acak|tadir|tedir|(?:mi|mu|mü)ştir|(?:mu|mü)ştur|(?:mu|mü)ştür)$/;
const ENGLISH_ENDING = /(?:tion|tions|ing|ment|ness|ical|ity|ous|ive|ed)$/;
/** Case and noun endings, enough to tell Russian from other languages in plain Cyrillic. */
const RUSSIAN_ENDING =
  /(?:ого|ему|ый|ий|ой|ая|ое|ые|ых|их|ние|ния|нии|ость|ости|ция|ции|ство|ства|ский|ов|ами|ях|ы)$/;
/** International words: informasiya and riyaziyyat, Turkish enformasyon and riyaziyat. */
const AZ_LOANWORD = /\p{L}{3}(?:[sz]iya|iyyat)/u;
/** q is rare in English outside "qu" and absent from Turkish. */
const AZ_Q = /q(?!u[aeiou])/;

const AZ_CYRILLIC = /[ҹҝј]/u;
const SHARED_CYRILLIC = /[әөүһғ]/u;
/** Kazakh, Uzbek, Tatar, Bashkir, Tajik, Kyrgyz and Ukrainian letters. */
const OTHER_CYRILLIC = /[қңұіўҳҗҙҫҡӣӯїєґ]/u;

type Scores = Record<Language, number>;

function lowerCase(text: string): string {
  return fixMixedScript(text).replaceAll('İ', 'i').toLowerCase().replaceAll('ı', 'i');
}

function countMatches(text: string, pattern: RegExp): number {
  return text.match(new RegExp(pattern, 'gu'))?.length ?? 0;
}

function decide(scores: Scores, reasons: string[]): LanguageGuess {
  const ranked = (Object.entries(scores) as [Language, number][]).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  if (!best || best[1] === 0) {
    return { language: null, confidence: 0, reasons: [...reasons, 'no evidence'] };
  }
  const total = ranked.reduce((sum, [, score]) => sum + score, 0);
  // The share of the evidence, lowered while there is little of it.
  const confidence = (best[1] / total) * (best[1] / (best[1] + 0.4));
  const summary = ranked
    .filter(([, score]) => score > 0)
    .map(([language, score]) => `${language} ${score.toFixed(1)}`)
    .join(', ');
  return {
    language: best[1] === second?.[1] ? null : best[0],
    confidence,
    reasons: [...reasons, `scores: ${summary}`],
  };
}

function isOtherCyrillic(text: string): boolean {
  const other = countMatches(text.toLowerCase(), OTHER_CYRILLIC);
  // A few such letters may come from a quoted name.
  return other > 0 && other * 200 > countMatches(text, /\p{L}/u);
}

function detectCyrillic(text: string, tokens: string[]): LanguageGuess {
  if (isOtherCyrillic(text)) {
    return {
      language: null,
      confidence: 0,
      reasons: ['Cyrillic letters used in neither Azerbaijani nor Russian'],
    };
  }
  const count = (test: (token: string) => boolean) => tokens.filter(test).length;
  const azOnly = count((token) => AZ_CYRILLIC.test(token));
  const shared = count((token) => SHARED_CYRILLIC.test(token));
  const ruWords = count((token) => FREQUENT_WORDS.ru.has(token));
  const ruEndings = count((token) => token.length > 4 && RUSSIAN_ENDING.test(token));
  return decide(
    {
      az: azOnly * 3 + shared,
      ru: ruWords + ruEndings + tokens.length * 0.05,
      tr: 0,
      en: 0,
    },
    [
      `Cyrillic: ${azOnly} words with ҹ ҝ ј, ${shared} with ә ө ү һ ғ`,
      `${ruWords} Russian words, ${ruEndings} Russian endings`,
    ],
  );
}

function detectLatin(tokens: string[]): LanguageGuess {
  const count = (test: (token: string) => boolean) => tokens.filter(test).length;
  const schwa = count((token) => token.includes('ə'));
  const q = count((token) => AZ_Q.test(token));
  const loanwords = count((token) => AZ_LOANWORD.test(token));
  const frequent = (language: Language) => count((token) => FREQUENT_WORDS[language].has(token));
  const azWords = frequent('az');
  const trWords = frequent('tr');
  const enWords = frequent('en');
  const trEndings = count((token) => token.length > 5 && TURKISH_ENDING.test(token));
  const enEndings = count((token) => token.length > 5 && ENGLISH_ENDING.test(token));
  const turkicLetters = count((token) => /[çğöşü]/.test(token));
  // x is an Azerbaijani letter too, but English words have it as well.
  const x = enWords === 0 ? count((token) => token.includes('x')) : 0;

  return decide(
    {
      az: schwa * 2 + q * 1.5 + loanwords + azWords + x * 0.5 + turkicLetters * 0.2,
      tr: trWords * 1.5 + trEndings * 1.5 + (schwa === 0 ? turkicLetters * 0.2 : 0),
      en: enWords * 1.5 + enEndings * 0.5,
      ru: 0,
    },
    [
      `Latin: ${schwa} words with ə, ${q} with q, ${x} with x, ${loanwords} az loanwords`,
      `frequent words: az ${azWords}, tr ${trWords}, en ${enWords}; endings: tr ${trEndings}, en ${enEndings}`,
    ],
  );
}

/** Detects the language of one text, without knowing whether it is a title or an abstract. */
export function detectTextLanguage(text: string): LanguageGuess {
  const lower = lowerCase(text);
  const latin = countMatches(lower, /\p{Script=Latin}/u);
  const cyrillic = countMatches(lower, /\p{Script=Cyrillic}/u);
  const letters = countMatches(lower, /\p{L}/u);
  if (letters === 0 || (latin + cyrillic) * 2 < letters) {
    return { language: null, confidence: 0, reasons: ['no Latin or Cyrillic text'] };
  }
  const tokens = lower.match(/[\p{L}\p{M}]+/gu) ?? [];
  if (cyrillic > latin) {
    return detectCyrillic(
      lower,
      tokens.filter((token) => /\p{Script=Cyrillic}/u.test(token)),
    );
  }
  return detectLatin(tokens.filter((token) => /\p{Script=Latin}/u.test(token)));
}

/**
 * Detects the main language of a work from its title and abstract.
 *
 * Journals add translated abstracts and sometimes register a translated title, so when the two
 * disagree the title counts more, except that English is taken as the translation. A title in
 * another language with an Azerbaijani abstract stays below `CONFIDENT`: it may be an
 * Azerbaijani work with a translated title or a foreign one with an Azerbaijani summary.
 */
export function detectLanguage(work: {
  title: string | null;
  abstract: string | null;
}): LanguageGuess {
  const title = detectTextLanguage(work.title ?? '');
  const abstract = detectTextLanguage(work.abstract ?? '');
  const reasons = [
    ...title.reasons.map((reason) => `title: ${reason}`),
    ...abstract.reasons.map((reason) => `abstract: ${reason}`),
  ];
  // Kazakh or Uzbek, for example: do not let a short title decide against the abstract.
  if (isOtherCyrillic(work.title ?? '') || isOtherCyrillic(work.abstract ?? '')) {
    return { language: null, confidence: 0, reasons };
  }
  const result = (language: Language | null, confidence: number, reason: string) => ({
    language,
    confidence: Math.round(confidence * 100) / 100,
    reasons: [...reasons, reason],
  });

  if (abstract.language === null) return result(title.language, title.confidence, 'title only');
  if (title.language === null) {
    return result(abstract.language, abstract.confidence * 0.9, 'abstract only');
  }
  if (title.language === abstract.language) {
    const doubt = (1 - title.confidence) * (1 - abstract.confidence);
    return result(title.language, 1 - doubt, 'title and abstract agree');
  }
  if (abstract.language === 'az') {
    const language = title.language === 'en' ? 'az' : title.language;
    return result(language, 0.5, `${title.language} title with an az abstract`);
  }
  if (title.language === 'en') {
    return result(
      abstract.language,
      Math.min(abstract.confidence, 0.8),
      'en title is a translation',
    );
  }
  return result(
    title.language,
    Math.min(title.confidence, 0.85),
    `${title.language} title with a translated ${abstract.language} abstract`,
  );
}
