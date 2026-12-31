import { fixMixedScript } from './letters.ts';

// Letters that Unicode decomposition does not reduce to ASCII. Cyrillic covers Russian and
// the Azerbaijani letters, for journal names that exist only in that script.
const ASCII: Record<string, string> = {
  ə: 'e',
  ı: 'i',
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  ғ: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ә: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  ј: 'y',
  к: 'k',
  ҝ: 'g',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  ө: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ү: 'u',
  ф: 'f',
  х: 'kh',
  һ: 'h',
  ц: 'ts',
  ч: 'ch',
  ҹ: 'c',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

/** Lowercase ASCII words joined by hyphens: `Elmi əsərlər` becomes `elmi-eserler`. */
export function slugify(text: string): string {
  return fixMixedScript(text)
    .toLowerCase()
    .replace(/./gu, (letter) => ASCII[letter] ?? letter)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
