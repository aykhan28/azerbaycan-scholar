import { azLowerCase } from './letters.ts';

/** Official Azerbaijani Cyrillic (1958–1991) to the current Latin alphabet. */
const AZ_CYRILLIC: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'q',
  ғ: 'ğ',
  д: 'd',
  е: 'e',
  ә: 'ə',
  ж: 'j',
  з: 'z',
  и: 'i',
  ы: 'ı',
  ј: 'y',
  к: 'k',
  ҝ: 'g',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  ө: 'ö',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ү: 'ü',
  ф: 'f',
  х: 'x',
  һ: 'h',
  ч: 'ç',
  ҹ: 'c',
  ш: 'ş',
  // Letters dropped in 1958 or used only in Russian words.
  й: 'y',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  ё: 'yo',
  ц: 's',
  щ: 'ş',
  ъ: '',
  ь: '',
};

/** Russian letters as used in English spellings of names: Гаджиев becomes Gadzhiev. */
const RUSSIAN: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

const AZ_LATIN = Object.fromEntries(
  Object.entries(AZ_CYRILLIC)
    .slice(0, Object.keys(AZ_CYRILLIC).indexOf('й'))
    .map(([cyrillic, latin]) => [latin, cyrillic]),
);

const AZ_CYRILLIC_LETTERS = /[әғһҹјүөҝ]/i;

function azUpperCase(text: string): string {
  return text.replaceAll('i', 'İ').replaceAll('ı', 'I').toUpperCase();
}

function transliterate(
  text: string,
  table: Record<string, string>,
  upper: (text: string) => string,
): string {
  const letters = [...text.normalize('NFC')];
  const isUpper = (letter: string | undefined) =>
    letter !== undefined && letter !== letter.toLowerCase();
  return letters
    .map((letter, index) => {
      const mapped = table[azLowerCase(letter)];
      if (mapped === undefined) return letter;
      if (!isUpper(letter)) return mapped;
      const inCapitals = isUpper(letters[index + 1]) || isUpper(letters[index - 1]);
      return inCapitals ? upper(mapped) : upper(mapped.slice(0, 1)) + mapped.slice(1);
    })
    .join('');
}

/** Whether Cyrillic text has letters that Azerbaijani uses and Russian does not. */
export function hasAzCyrillicLetters(text: string): boolean {
  return AZ_CYRILLIC_LETTERS.test(text);
}

/** `Азәрбајҹан` becomes `Azərbaycan`. */
export function azCyrillicToLatin(text: string): string {
  return transliterate(text, AZ_CYRILLIC, azUpperCase);
}

/** `Azərbaycan` becomes `Азәрбајҹан`. */
export function azLatinToCyrillic(text: string): string {
  return transliterate(text, AZ_LATIN, (letter) => letter.toUpperCase());
}

/** `Мамедов` becomes `Mamedov`. */
export function russianToLatin(text: string): string {
  return transliterate(text, RUSSIAN, (letter) => letter.toUpperCase());
}

/** Uses the Azerbaijani table for words with Azerbaijani letters and the Russian one otherwise. */
export function cyrillicToLatin(text: string): string {
  return text.replace(/\p{Script=Cyrillic}[\p{Script=Cyrillic}\p{M}]*/gu, (word) =>
    hasAzCyrillicLetters(word) ? azCyrillicToLatin(word) : russianToLatin(word),
  );
}
