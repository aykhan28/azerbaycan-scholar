import { nameKey } from '@azerbaycan-scholar/normalize';

export interface HarvestedAuthor {
  name: string;
  /** The text of the source, when `name` is only a part of it or a cleaned form. */
  raw: string;
  /** Whether `raw` names several people. */
  split: boolean;
  given: string | null;
  family: string | null;
  orcid: string | null;
  affiliation: string | null;
}

/** Azerbaijan Science Center registers itself as an author of the articles it publishes. */
const PUBLISHER = /azerbaijan science cent|azerbaycan elm merkezi/i;
const ORGANIZATION =
  /universit|institut|akademi|academy|mərkəz|merkez|\bcent(?:er|re)\b|центр|университет|институт|академия|nazirliy/iu;
/** Degrees, posts and departments, which some records list among the names. */
const NOT_A_NAME =
  /doktor|doctor|dosent|professor|kafedra|magistr|filial|bölmə|şöbə|kurs|branch|(?<!\p{L})(?:dos|prof|dr)\./iu;
const SEPARATOR = /\s*[,;]\s*|\s+(?:və|and|и)\s+/iu;
const PATRONYMIC =
  /(?<!\p{L})(?:oğlu|qızı|qizi|oglu|ogly|o[‘’'`]?g[‘’'`]?li|kızı|gizi|оглы|кызы)$/iu;

// The `i` flag of a pattern does not match İ with i.
const foldCase = (text: string) => text.replaceAll('İ', 'i').toLowerCase();

/** The words of a name in a fixed order, because the APIs disagree which name comes first. */
export function personKey(name: string): string {
  return nameKey(name).split(' ').sort().join(' ');
}

/** Two or three names ("Aynur Rəşid qızı Əliyeva" has four), or a surname with initials. */
function isFullName(text: string): boolean {
  const tokens = text.replace(/\./g, '. ').split(/\s+/).filter(Boolean);
  const isInitial = (token: string) => /^\p{L}{1,2}\.$|^\p{L}$/u.test(token);
  const names = tokens.filter((token) => /^\p{L}[\p{L}\p{M}'’‘-]+$/u.test(token));
  const initials = tokens.filter(isInitial);
  if (names.length + initials.length !== tokens.length) return false;
  const most = names.some((name) => PATRONYMIC.test(foldCase(name))) ? 4 : 3;
  // "İ.H. Mövlayev Ş.Z. Göyüşov" is two people without a separator.
  const oneSetOfInitials = initials.length < 2 || names.length === 1;
  return names.length >= 1 && tokens.length >= 2 && names.length <= most && oneSetOfInitials;
}

/** "A B, C D A B, C D" without its second half. */
function withoutRepetition(text: string): string {
  const tokens = text.split(/\s+/).filter(Boolean);
  const half = tokens.slice(0, tokens.length / 2).join(' ');
  return tokens.length % 2 === 0 && tokens.slice(tokens.length / 2).join(' ') === half
    ? half
    : text;
}

/**
 * The people in a name that joins several, or null when it is not certain that it does:
 * "Abdullayeva, G.B." is one person.
 */
export function splitNames(text: string): string[] | null {
  if (ORGANIZATION.test(foldCase(text)) || NOT_A_NAME.test(foldCase(text))) return null;
  const parts = withoutRepetition(text)
    .split(SEPARATOR)
    .filter((part) => part !== '');
  if (parts.length < 2) return null;
  const last = parts.at(-1) ?? '';
  // Some records repeat the first author at the end: "A B, C D A B".
  const repeated = parts.slice(0, -1).find((part) => last.endsWith(` ${part}`));
  if (repeated) parts[parts.length - 1] = last.slice(0, -repeated.length).trim();
  return parts.every(isFullName) ? parts : null;
}

/** Separates joined names. Who the ORCID and the affiliation belong to is then unknown. */
export function splitAuthors(authors: HarvestedAuthor[]): HarvestedAuthor[] {
  const result = authors.flatMap((author) => {
    const people = splitNames(author.name);
    if (!people) {
      return { ...author, name: author.name.replace(/^[\s,;]+|[\s,;]+$/g, '') || author.name };
    }
    return people.map((name) => ({
      name,
      raw: author.raw,
      split: true,
      given: null,
      family: null,
      orcid: null,
      affiliation: null,
    }));
  });
  if (!result.some(({ split }) => split)) return result;
  // A person may be listed alone as well as in a joined name.
  const seen = new Set<string>();
  return result.filter(({ name }) => seen.size !== seen.add(personKey(name)).size);
}

/** Leaves out organizations among the authors, but keeps one that is the only author. */
export function withoutOrganizations(authors: HarvestedAuthor[]): HarvestedAuthor[] {
  const others = authors.filter(({ name }) => !PUBLISHER.test(foldCase(name)));
  const people = others.filter(({ name }) => !ORGANIZATION.test(foldCase(name)));
  return people.length > 0 ? people : others;
}
