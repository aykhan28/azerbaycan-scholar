import { fixMixedScript, toAscii } from './letters.ts';
import { cyrillicToLatin } from './transliterate.ts';

/**
 * Rules that reduce every spelling of a name to one key, applied in this order to a lowercase
 * Latin word. Spellings differ because Russian has no ə, h, q, c or ü sound, and English
 * transliterations start from either the Azerbaijani or the Russian form.
 *
 * The consonant classes are deliberately few. s/ş/z, c/ç, d/t, b/p, m/n and the vowel groups
 * a-e, i, o, u stay apart, because they are what distinguishes most surnames.
 */
const RULES: [pattern: RegExp, replacement: string, why: string][] = [
  // Consonants written with several letters. `c` stands for the sound of j in "jam".
  [/dzh|dj|zh|j/g, 'c', 'Cəfərov: Dzhafarov, Djafarov, Jafarov'],
  [/ch/g, 'ç', 'Çələbi: Chalabi, Челеби'],
  [/sh/g, 'ş', 'Şükürov: Shukurov, Шукуров'],
  [/^b([ae])kir/, 'b$1Kir', 'Bəkirov is not Bağırov, the one clash of k and ğ in common surnames'],
  [/kh|gh|[hxqkğ]/g, 'g', 'Hüseynov: Guseynov; Quliyev: Kuliyev; Əhmədov: Akhmedov, Ахмедов'],
  [/w/g, 'v', 'Aliyew'],

  // y is written or left out next to vowels.
  [/^ye/, 'e', 'Yelena: Elena, Елена'],
  [/iy(?=[aeiou])/g, 'i', 'Əliyev: Aliev, Алиев'],
  [/([aeou])y(?=[ei])/g, '$1', 'Ağayev: Агаев; İsmayılov: Исмаилов'],
  [/([^aeiouy])y(?=[aeou])/g, '$1', 'Gülnarə: Гюльнара; Kazım: Кязим'],
  [/y/g, 'i', 'Hüseynov: Huseinov; Мурадлы: Muradlı'],

  // After c, ç and ş Russian writes -ev where Azerbaijani has -ov.
  [/ev(a?)$/, 'ov$1', 'Orucov: Оруджев'],
  [/e/g, 'a', 'ə is written a or e: Mammadov, Mamedov'],
  [/(.)\1+/g, '$1', 'Məmmədov: Мамедов'],

  // Names whose Russian form changes more than the rules above cover.
  [/^iusuf/, 'iusif', 'Yusifov: Yusufov'],
  [/^magti/, 'magdi', 'Mehdiyev: Мехтиев'],
  [/^isgag/, 'işag', 'İshaqov: Исхаков, where s and h are two sounds'],

  [/K/g, 'k', 'restore the k kept above'],
  [/ç/g, 'ch', 'keep the key ASCII'],
  [/ş/g, 'sh', 'keep the key ASCII'],
];

/** "Son of" and "daughter of" in patronymics: oğlu, оглы, qızı, кызы. */
const PATRONYMIC_WORDS = new Set(['oglu', 'ogli', 'gizi']);

function wordKey(word: string): string {
  // ş, ç and ğ carry information that plain ASCII folding would lose.
  const kept = word.replace(/[şŞ]/g, 'sh').replace(/[çÇ]/g, 'ch');
  return RULES.reduce(
    (key, [pattern, replacement]) => key.replace(pattern, replacement),
    toAscii(kept, 'a'),
  );
}

/**
 * Key shared by the different spellings of a person's name: Məmmədov, Mamedov, Mammadov and
 * Мамедов all give `mamadov`. Words keep their order and initials stay single letters.
 *
 * The feminine ending is kept (Məmmədova gives `mamadova`): these are different people. The
 * masculine key is a prefix of the feminine one, so a prefix search still finds both.
 */
export function nameKey(name: string): string {
  return cyrillicToLatin(fixMixedScript(name))
    .normalize('NFC')
    .split(/[^\p{L}\p{M}]+/u)
    .map(wordKey)
    .filter((key) => key !== '' && !PATRONYMIC_WORDS.has(key))
    .join(' ');
}
