import { titleKey } from '@azerbaycan-scholar/normalize';
import { personKey } from './authors.ts';
import type { HarvestedWork } from './work-metadata.ts';

export interface MergedWork {
  work: HarvestedWork;
  /** Other registrations of the same article, best first. */
  duplicates: HarvestedWork[];
}

/** Journal, title, year and first author; null when one is unknown and nothing can be compared. */
function articleKey(work: HarvestedWork): string | null {
  const title = titleKey(work.title ?? '');
  const author = personKey((work.openalexAuthors[0] ?? work.crossrefAuthors[0])?.name ?? '');
  if (title === '' || author === '' || work.pubYear === null) return null;
  return [work.sourceId, title, work.pubYear, author].join('|');
}

/**
 * Crossref's journal DOI, a journal DOI only OpenAlex knows, a Zenodo DOI, no DOI. Last comes the
 * DOI of a whole issue, registered with the title of an article: 10.1/x.2024.1 and 10.1/x.2024.1.005.
 */
function rank(work: HarvestedWork, group: HarvestedWork[]): number {
  if (group.some(({ doi }) => work.doi !== null && doi?.startsWith(`${work.doi}.`))) return 4;
  if (work.doi === null) return 3;
  if (work.doi.startsWith('10.5281/zenodo.')) return 2;
  return work.registeredAt === null ? 1 : 0;
}

/**
 * This publisher registered many articles twice, once with the pages 1-3 whatever the real ones
 * are (maintainer's decision; no other prefix does this).
 */
export function hasPlaceholderPages(work: HarvestedWork): boolean {
  return (
    (work.doi?.startsWith('10.28942/') ?? false) && /^0*1\s*[-–—]\s*0*3$/.test(work.pages ?? '')
  );
}

/**
 * The DOI registered first goes first, so that a later registration does not change the id of a
 * published work.
 */
function compare(a: HarvestedWork, b: HarvestedWork, group: HarvestedWork[]): number {
  const text = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  return (
    Number(hasPlaceholderPages(a)) - Number(hasPlaceholderPages(b)) ||
    rank(a, group) - rank(b, group) ||
    text(a.registeredAt ?? '', b.registeredAt ?? '') ||
    a.key.length - b.key.length ||
    text(a.key, b.key)
  );
}

/**
 * Whether two registrations can be the same appearance of an article. The same text in two issues
 * is two works; a volume, issue or first page that only one of them states decides nothing.
 */
function samePlace(a: HarvestedWork, b: HarvestedWork): boolean {
  const value = (text: string | null) => text?.toLowerCase().replace(/^0+(?=\d)/, '') ?? null;
  const firstPage = (work: HarvestedWork) => value(work.pages?.split(/\s*[-–—]/)[0] ?? null);
  const pairs = [
    [value(a.volume), value(b.volume)],
    [value(a.issue), value(b.issue)],
  ];
  const sameIssue = pairs.every(([x, y]) => x !== null && x === y);
  if (!sameIssue || !(hasPlaceholderPages(a) || hasPlaceholderPages(b))) {
    pairs.push([firstPage(a), firstPage(b)]);
  }
  return pairs.every(([x, y]) => x === null || y === null || x === y);
}

/** Joins the articles that were registered more than once in the same place of a journal. */
export function mergeDuplicates(works: Iterable<HarvestedWork>): MergedWork[] {
  const groups = new Map<string, HarvestedWork[]>();
  for (const work of works) {
    const key = articleKey(work) ?? `only ${work.key}`;
    const group = groups.get(key);
    if (group) group.push(work);
    else groups.set(key, [work]);
  }
  return [...groups.values()].flatMap((group) => {
    const merged: MergedWork[] = [];
    for (const work of [...group].sort((a, b) => compare(a, b, group))) {
      const same = merged.find((other) =>
        [other.work, ...other.duplicates].every((member) => samePlace(member, work)),
      );
      if (same) same.duplicates.push(work);
      else merged.push({ work, duplicates: [] });
    }
    return merged;
  });
}
