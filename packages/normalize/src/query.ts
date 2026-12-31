import { azLowerCase, fixMixedScript, toAscii } from './letters.ts';
import { nameKey } from './name-key.ts';
import { azLatinToCyrillic, cyrillicToLatin } from './transliterate.ts';

export interface QueryVariant {
  kind: 'original' | 'lowercase' | 'ascii' | 'latin' | 'cyrillic' | 'nameKey';
  text: string;
}

/**
 * Spelling variants of a text, without repeats. The index stores these for titles and author
 * names and the search page looks up the same ones for what the user typed.
 */
export function query(text: string): QueryVariant[] {
  const original = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (original === '') return [];
  const lower = azLowerCase(fixMixedScript(original));
  const latin = cyrillicToLatin(lower);

  const variants: QueryVariant[] = [
    { kind: 'original', text: original },
    { kind: 'lowercase', text: lower },
    { kind: 'latin', text: latin },
    { kind: 'ascii', text: toAscii(latin, 'a') },
    { kind: 'ascii', text: toAscii(latin, 'e') },
  ];
  if (/\p{Script=Latin}/u.test(lower)) {
    variants.push({ kind: 'cyrillic', text: azLatinToCyrillic(lower) });
  }
  variants.push({ kind: 'nameKey', text: nameKey(original) });

  const seen = new Set<string>();
  return variants.filter((variant) => {
    if (variant.text === '' || seen.has(variant.text)) return false;
    seen.add(variant.text);
    return true;
  });
}
