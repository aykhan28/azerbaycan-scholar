// Pure text functions shared by Node and the browser; no Node-only APIs.
export { invertedIndexToText, jatsToText } from './abstract.ts';
export { isoDate, parseDateParts, type PartialDate } from './date-parts.ts';
export {
  CONFIDENT,
  detectLanguage,
  detectTextLanguage,
  type Language,
  type LanguageGuess,
} from './detect-language.ts';
export { normalizeDoi } from './doi.ts';
export { isValidIssn } from './issn.ts';
export { azLowerCase, fixMixedScript, toAscii } from './letters.ts';
export { nameKey } from './name-key.ts';
export { splitPersonName, type PersonName } from './person-name.ts';
export { query, type QueryVariant } from './query.ts';
export { slugify } from './slug.ts';
export {
  splitAbstract,
  splitSentences,
  type AbstractBlock,
  type SplitAbstractResult,
} from './split-abstract.ts';
export { titleKey } from './title-key.ts';
export {
  azCyrillicToLatin,
  azLatinToCyrillic,
  cyrillicToLatin,
  hasAzCyrillicLetters,
  russianToLatin,
} from './transliterate.ts';
