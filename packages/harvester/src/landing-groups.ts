import { createHash } from 'node:crypto';
import {
  CONFIDENT,
  detectLanguage,
  detectTextLanguage,
  type LanguageGuess,
} from '@azerbaycan-scholar/normalize';
import { isFileUrl } from './landing-page.ts';
import type { WorkMetadata } from './work-metadata.ts';

export const GROUPS = [
  'en title, az abstract',
  'en record, az second title',
  'ru title, az abstract',
  'en only, mostly az journal',
] as const;
export const ORIGINAL_TITLE_EN = 'the original title is English';
/** The groups that wait for a person. English-only works are not az in the first release. */
export const REVIEW_GROUPS = GROUPS.slice(0, 3);
export type Group = (typeof GROUPS)[number] | 'az title, en original title';

/** Why the detector could not settle a work, for the three groups of the maintainer's rules. */
export function reviewGroup(guess: LanguageGuess): Group | null {
  const why = guess.reasons.at(-1);
  if (why === 'en title with an az abstract') return 'en title, az abstract';
  if (why === 'ru title with an az abstract') return 'ru title, az abstract';
  if (why === ORIGINAL_TITLE_EN) return 'az title, en original title';
  if (why === 'another title is Azerbaijani' && guess.language === 'en') {
    return 'en record, az second title';
  }
  return null;
}

/** A journal counts as mostly az when this many works with a known language are, and half of them. */
const MIN_KNOWN_WORKS = 10;

/** Finds the works whose metadata does not settle the language, by the kind of doubt. */
export function groupWorks(works: Iterable<WorkMetadata>): Map<Group, WorkMetadata[]> {
  const groups = new Map<Group, WorkMetadata[]>(GROUPS.map((group) => [group, []]));
  const englishOnly: WorkMetadata[] = [];
  const known = new Map<string, { az: number; all: number }>();
  for (const work of works) {
    if (!work.isArticle || work.title === null) continue;
    const guess = detectLanguage(work);
    const group = reviewGroup(guess);
    const title = detectTextLanguage(work.title).language;
    const counts = known.get(work.sourceId) ?? { az: 0, all: 0 };
    known.set(work.sourceId, counts);
    if (group) groups.get(group)?.push(work);
    else if (guess.language === 'en' && guess.confidence >= CONFIDENT) {
      englishOnly.push(work);
      continue;
    }
    counts.all++;
    if (guess.language === 'az' && title !== 'ru') counts.az++;
  }
  groups.set(
    'en only, mostly az journal',
    englishOnly.filter(({ sourceId }) => {
      const { az, all } = known.get(sourceId) ?? { az: 0, all: 0 };
      return all >= MIN_KNOWN_WORKS && az * 2 > all;
    }),
  );
  return groups;
}

/**
 * Picks works that can be opened, one per journal before a second one of any journal. The order
 * is fixed by a hash, so the same data always gives the same sample.
 */
export function pickSpread(
  works: WorkMetadata[],
  count: number,
  used: Map<string, number>,
): WorkMetadata[] {
  const hash = (key: string) => createHash('sha256').update(key).digest('hex');
  const rest = works
    .filter(({ url }) => url !== null && !isFileUrl(url))
    .map((work) => ({ work, order: hash(work.key) }))
    .sort((a, b) => (a.order < b.order ? -1 : 1))
    .map(({ work }) => work);
  const picked: WorkMetadata[] = [];
  while (picked.length < count && rest.length > 0) {
    const fewest = Math.min(...rest.map(({ sourceId }) => used.get(sourceId) ?? 0));
    const index = rest.findIndex(({ sourceId }) => (used.get(sourceId) ?? 0) === fewest);
    const [work] = rest.splice(index, 1);
    if (!work) break;
    used.set(work.sourceId, fewest + 1);
    picked.push(work);
  }
  return picked;
}
