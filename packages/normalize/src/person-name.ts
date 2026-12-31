import { fixMixedScript, toAscii } from './letters.ts';
import { cyrillicToLatin } from './transliterate.ts';

export interface PersonName {
  given: string;
  family: string;
}

/** Endings of Azerbaijani and Russian surnames, in ASCII. Given names such as Əli are shorter. */
const SURNAME = /(?:[oe]v|[oe]va|zade|zada|ski[iy]?|skaya|\p{L}{4}l[iu])$/u;
const INITIALS = /^(?:\p{L}{1,2}\.-?)+$|^\p{L}$/u;

function isSurname(word: string): boolean {
  return SURNAME.test(toAscii(cyrillicToLatin(word), 'a'));
}

/**
 * Splits a full name whose parts the source does not state. Null when it is not clear which word
 * is the surname, because the sources write both "Rəşad Əliyev" and "Əliyev Rəşad".
 */
export function splitPersonName(fullName: string): PersonName | null {
  const name = fixMixedScript(fullName).replace(/\s+/g, ' ').trim();
  const byComma = name.split(/\s*,\s*/);
  if (byComma.length === 2 && byComma[0] && byComma[1]) {
    return { family: byComma[0], given: byComma[1] };
  }
  if (byComma.length > 1) return null;

  // "R.M.Bağırova" has no space after the initials.
  const words = name.replace(/\.(?=\p{L}{3})/gu, '. ').split(' ');
  if (words.length < 2) return null;
  const last = words.at(-1) ?? '';
  const first = words[0] ?? '';
  const full = words.filter((word) => !INITIALS.test(word));
  let family: string;
  if (full.length === 1 && (full[0] === first || full[0] === last)) family = full[0];
  else if (isSurname(last) !== isSurname(first)) family = isSurname(last) ? last : first;
  else return null;
  const given = family === last ? words.slice(0, -1) : words.slice(1);
  return { given: given.join(' '), family };
}
