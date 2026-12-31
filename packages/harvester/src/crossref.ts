import type { HarvestRecordInput, Source } from '@azerbaycan-scholar/store';
import { z } from 'zod';
import {
  harvestSources,
  type HarvestOptions,
  type HarvestSummary,
  type RunPosition,
} from './harvest-sources.ts';
import { HttpError } from './http-client.ts';

export const CROSSREF_URL = 'https://api.crossref.org';

/** The documented maximum of `rows`. */
const PAGE_SIZE = 1000;
const FIRST = '*';

const pageSchema = z.object({
  message: z.object({
    'total-results': z.number(),
    'next-cursor': z.string().nullish(),
    // Only what the harvester itself needs is checked; the record is stored as it came.
    items: z.array(z.object({ DOI: z.string() })),
  }),
});

/** Names of the per-ISSN entries in the counts of a Crossref run. */
export const totalKey = (issn: string) => `total:${issn}`;
const fetchedKey = (issn: string) => `fetched:${issn}`;

/** Returns null when Crossref does not know the ISSN, or no longer knows the cursor. */
async function fetchPage(options: HarvestOptions, issn: string, cursor: string) {
  const url = new URL(`/journals/${issn}/works`, options.baseUrl ?? CROSSREF_URL);
  url.searchParams.set('rows', String(PAGE_SIZE));
  url.searchParams.set('cursor', cursor);
  let body: unknown;
  try {
    body = await options.client.getJson(url);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
  const { message } = pageSchema.parse(body);
  return {
    total: message['total-results'],
    next: message['next-cursor'] ?? null,
    dois: message.items.map((item) => item.DOI.toLowerCase()),
    payloads: (body as { message: { items: unknown[] } }).message.items,
  };
}

/**
 * Fetches the works of every ISSN of a source. The ISSNs of one journal mostly return the same
 * works; records are keyed by DOI, so each work is stored once. A saved position is
 * "<ISSN> <cursor>".
 */
async function harvestSource(
  options: HarvestOptions,
  source: Source,
  run: RunPosition,
): Promise<Record<string, number>> {
  if (source.issns.length === 0) throw new Error('No ISSN');
  const counts = { ...run.counts };
  const [startIssn = '', startCursor = FIRST] = run.cursor?.split(' ') ?? [];
  // An ISSN that was removed from the source since then means a fresh start.
  const start = Math.max(0, source.issns.indexOf(startIssn));

  for (const [index, issn] of source.issns.entries()) {
    if (index < start) continue;
    const nextIssn = source.issns[index + 1];
    const afterIssn = nextIssn === undefined ? null : `${nextIssn} ${FIRST}`;
    let cursor: string | null = issn === startIssn ? startCursor : FIRST;
    if (cursor === FIRST) counts[fetchedKey(issn)] = 0;

    while (cursor !== null) {
      const page = await fetchPage(options, issn, cursor);
      if (page === null && cursor !== FIRST) {
        // The cursor expired. Read this ISSN again; records already stored are replaced.
        cursor = FIRST;
        counts[fetchedKey(issn)] = 0;
        continue;
      }
      const { total, next, dois, payloads } = page ?? {
        total: 0,
        next: null,
        dois: [],
        payloads: [],
      };
      counts[totalKey(issn)] = total;
      counts[fetchedKey(issn)] = (counts[fetchedKey(issn)] ?? 0) + dois.length;
      // As documented, a page that is not full is the last one.
      cursor = dois.length === PAGE_SIZE ? next : null;

      const records = dois.map((doi, item): HarvestRecordInput => ({
        sourceApi: 'crossref',
        externalId: doi,
        sourceId: source.id,
        payload: payloads[item],
      }));
      await options.store.saveHarvestPage(run.id, records, {
        cursor: cursor === null ? afterIssn : `${issn} ${cursor}`,
        counts,
      });
    }
  }
  return counts;
}

/** Harvests every work that Crossref lists for the ISSNs of the given sources. */
export function harvestCrossref(
  options: HarvestOptions,
  sources: Source[],
): Promise<HarvestSummary> {
  return harvestSources(options, 'crossref', sources, {
    harvest: (source, run) => harvestSource(options, source, run),
    describe: (counts) =>
      Object.entries(counts)
        .filter(([key]) => key.startsWith('fetched:'))
        .map(([key, count]) => `${key.slice('fetched:'.length)} ${count} works`)
        .join(', '),
  });
}
