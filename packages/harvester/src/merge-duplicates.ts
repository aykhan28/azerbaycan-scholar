import { nameKey, titleKey } from '@azerbaycan-scholar/normalize';
import type { HarvestedWork } from './work-metadata.ts';

export interface MergedWork {
  work: HarvestedWork;
  /** Other registrations of the same article, best first. */
  duplicates: HarvestedWork[];
}

/** The words of a name in a fixed order, because the APIs disagree which name comes first. */
export function personKey(name: string): string {
  return nameKey(name).split(' ').sort().join(' ');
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
 * The DOI registered first goes first, so that a later registration does not change the id of a
 * published work.
 */
function compare(a: HarvestedWork, b: HarvestedWork, group: HarvestedWork[]): number {
  const text = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  return (
    rank(a, group) - rank(b, group) ||
    text(a.registeredAt ?? '', b.registeredAt ?? '') ||
    a.key.length - b.key.length ||
    text(a.key, b.key)
  );
}

/** Joins the articles that were registered more than once in the same journal. */
export function mergeDuplicates(works: Iterable<HarvestedWork>): MergedWork[] {
  const groups = new Map<string, HarvestedWork[]>();
  for (const work of works) {
    const key = articleKey(work) ?? `only ${work.key}`;
    const group = groups.get(key);
    if (group) group.push(work);
    else groups.set(key, [work]);
  }
  return [...groups.values()].flatMap((group) => {
    const [work, ...duplicates] = [...group].sort((a, b) => compare(a, b, group));
    return work ? [{ work, duplicates }] : [];
  });
}
