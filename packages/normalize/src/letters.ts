// Cyrillic letters that look like a Latin one. Publishers mix them into Latin text, most
// often ә (U+04D9) in place of the Azerbaijani ə (U+0259).
const CYRILLIC_LOOKALIKES = 'аеорсухәһіјѕАВЕКМНОРСТУХӘҺІЈЅ';
const LATIN_LOOKALIKES = 'aeopcyxəhijsABEKMHOPCTYXƏHIJS';

const TO_LATIN = new Map([...CYRILLIC_LOOKALIKES].map((c, i) => [c, LATIN_LOOKALIKES.charAt(i)]));
const TO_CYRILLIC = new Map(
  [...LATIN_LOOKALIKES].map((c, i) => [c, CYRILLIC_LOOKALIKES.charAt(i)]),
);

const LATIN = /\p{Script=Latin}/u;
const CYRILLIC = /\p{Script=Cyrillic}/u;

function convertAll(word: string, script: RegExp, table: Map<string, string>): string | null {
  let result = '';
  for (const letter of word) {
    const replacement = script.test(letter) ? table.get(letter) : letter;
    if (replacement === undefined) return null;
    result += replacement;
  }
  return result;
}

/** Rewrites words that mix Latin and Cyrillic letters into the one script they are meant in. */
export function fixMixedScript(text: string): string {
  return text
    .normalize('NFC')
    .replaceAll('ǝ', 'ə')
    .replaceAll('Ǝ', 'Ə')
    .replace(/[\p{L}\p{M}]+/gu, (word) => {
      if (!LATIN.test(word) || !CYRILLIC.test(word)) return word;
      return convertAll(word, CYRILLIC, TO_LATIN) ?? convertAll(word, LATIN, TO_CYRILLIC) ?? word;
    });
}

/** Lowercases with the Azerbaijani (and Turkish) rule İ→i, I→ı. Cyrillic is unaffected. */
export function azLowerCase(text: string): string {
  return text.normalize('NFC').replaceAll('İ', 'i').replaceAll('I', 'ı').toLowerCase();
}

const ASCII_LETTERS: Record<string, string> = { ı: 'i', ø: 'o', ß: 'ss', æ: 'ae', đ: 'd', ł: 'l' };

/**
 * Lowercases and removes diacritics from Latin letters. ə has two common ASCII spellings:
 * `a` in transliterated names (Mammadov) and `e` in informal text (Azerbaycan).
 */
export function toAscii(text: string, schwa: 'a' | 'e'): string {
  return azLowerCase(text)
    .replaceAll('ə', schwa)
    .replace(/[ıøßæđł]/g, (letter) => ASCII_LETTERS[letter] ?? letter)
    .replace(/\p{Script=Latin}\p{M}*/gu, (letter) =>
      letter.normalize('NFD').replace(/\p{M}/gu, ''),
    );
}
