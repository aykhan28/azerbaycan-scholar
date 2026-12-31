import type { HarvestRecordInput, HarvestRun, Source, Store } from '@azerbaycan-scholar/store';
import { z } from 'zod';
import { HarvestStoppedError, type HttpClient } from './http-client.ts';

export const OPENALEX_URL = 'https://api.openalex.org';

/** The documented maximum of `per_page` and of values joined with "|" in one filter. */
const PAGE_SIZE = 100;
/** `page` reaches only this many results. Cursors go further, but need an API key. */
const MAX_PAGED_RESULTS = 10_000;

const sourcePageSchema = z.object({
  meta: z.object({ count: z.number() }),
  results: z.array(
    z.object({
      id: z.string(),
      display_name: z.string().nullable(),
      issn: z.array(z.string()).nullable(),
    }),
  ),
});

const workPageSchema = z.object({
  meta: z.object({ count: z.number(), next_cursor: z.string().nullish() }),
  results: z.array(z.object({ id: z.string(), language: z.string().nullish() })),
});

type OpenAlexSource = z.output<typeof sourcePageSchema>['results'][number];

export interface OpenAlexOptions {
  store: Store;
  client: HttpClient;
  /** Cursor paging needs a key; without one the harvester uses page numbers. */
  hasApiKey: boolean;
  /** Continue unfinished runs and skip sources whose last run succeeded. */
  resume: boolean;
  log: (line: string) => void;
  baseUrl?: string;
}

export interface OpenAlexSummary {
  succeeded: string[];
  /** Skipped by `resume` because their last run succeeded. */
  alreadyDone: string[];
  failed: { id: string; reason: string }[];
  /** Not reached, because the harvest had to stop. */
  notReached: string[];
  stopReason: string | null;
}

function shortId(url: string): string {
  return url.slice(url.lastIndexOf('/') + 1);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function findSourcesByIssn(
  options: OpenAlexOptions,
  issns: string[],
): Promise<OpenAlexSource[]> {
  const found = new Map<string, OpenAlexSource>();
  for (let start = 0; start < issns.length; start += PAGE_SIZE) {
    const url = new URL('/sources', options.baseUrl ?? OPENALEX_URL);
    url.searchParams.set('filter', `issn:${issns.slice(start, start + PAGE_SIZE).join('|')}`);
    url.searchParams.set('per_page', String(PAGE_SIZE));
    for (let page = 1; ; page++) {
      url.searchParams.set('page', String(page));
      const { meta, results } = sourcePageSchema.parse(await options.client.getJson(url));
      for (const source of results) found.set(source.id, source);
      if (results.length === 0 || page * PAGE_SIZE >= meta.count) break;
    }
  }
  return [...found.values()];
}

/**
 * Looks up the OpenAlex id of every source that has none. A source with no match, several
 * matches or a match shared with another source gets no id; the result says why.
 */
async function resolveSourceIds(
  options: OpenAlexOptions,
  sources: Source[],
): Promise<{ ids: Map<string, string>; problems: Map<string, string> }> {
  const ids = new Map<string, string>();
  const problems = new Map<string, string>();
  const missing: Source[] = [];
  for (const source of sources) {
    if (source.openalexSourceId !== null) ids.set(source.id, source.openalexSourceId);
    else if (source.issns.length > 0) missing.push(source);
    else problems.set(source.id, 'No OpenAlex id and no ISSN to look it up by');
  }
  if (missing.length === 0) return { ids, problems };

  const candidates = await findSourcesByIssn(options, [
    ...new Set(missing.flatMap((source) => source.issns)),
  ]);
  const owners = new Map<string, string[]>();
  // Every source counts here, also those outside this harvest.
  for (const source of await options.store.listSources()) {
    if (source.openalexSourceId !== null) owners.set(source.openalexSourceId, [source.id]);
  }

  const matches = new Map<string, string>();
  for (const source of missing) {
    const found = candidates.filter((candidate) =>
      candidate.issn?.some((issn) => source.issns.includes(issn)),
    );
    const [match] = found;
    if (!match) {
      problems.set(source.id, `No OpenAlex source has ISSN ${source.issns.join(', ')}`);
    } else if (found.length > 1) {
      const list = found.map(
        ({ id, display_name, issn }) =>
          `${shortId(id)} "${display_name}" (${issn?.join(', ') ?? ''})`,
      );
      problems.set(source.id, `ISSN conflict, several OpenAlex sources: ${list.join('; ')}`);
    } else {
      const id = shortId(match.id);
      matches.set(source.id, id);
      owners.set(id, [...(owners.get(id) ?? []), source.id]);
    }
  }

  for (const [sourceId, id] of matches) {
    const sharing = (owners.get(id) ?? []).filter((owner) => owner !== sourceId);
    if (sharing.length > 0) {
      problems.set(sourceId, `ISSN conflict, ${id} also matches ${sharing.join(', ')}`);
    } else {
      await options.store.setOpenalexSourceId(sourceId, id);
      ids.set(sourceId, id);
    }
  }
  return { ids, problems };
}

function worksUrl(options: OpenAlexOptions, openalexId: string, position: string): URL {
  const url = new URL('/works', options.baseUrl ?? OPENALEX_URL);
  url.searchParams.set('filter', `primary_location.source.id:${openalexId}`);
  // Named explicitly, as the docs advise: the default view could change.
  url.searchParams.set('corpus', 'core');
  // A stored field, so the order does not change between pages.
  url.searchParams.set('sort', 'publication_date:asc');
  url.searchParams.set('per_page', String(PAGE_SIZE));
  const page = /^page:(\d+)$/.exec(position)?.[1];
  if (page === undefined) url.searchParams.set('cursor', position);
  else url.searchParams.set('page', page);
  return url;
}

/** Fetches the works of one source, starting at `run.cursor`, and returns the final counts. */
async function harvestSource(
  options: OpenAlexOptions,
  sourceId: string,
  openalexId: string,
  run: Pick<HarvestRun, 'id' | 'cursor' | 'counts'>,
): Promise<Record<string, number>> {
  let position: string | null = run.cursor ?? (options.hasApiKey ? '*' : 'page:1');
  let counts = { expected: 0, saved: 0, taggedAz: 0, ...run.counts };

  while (position !== null) {
    const body = await options.client.getJson(worksUrl(options, openalexId, position));
    const { meta, results } = workPageSchema.parse(body);
    // Only the fields used here are checked; the records are stored as they came.
    const payloads = (body as { results: unknown[] }).results;
    const page: number = Number(/^page:(\d+)$/.exec(position)?.[1] ?? 0);
    if (page > 0 && meta.count > MAX_PAGED_RESULTS) {
      throw new Error(
        `${meta.count} works; without OPENALEX_API_KEY only ${MAX_PAGED_RESULTS} can be read`,
      );
    }

    if (page === 0) position = results.length > 0 ? (meta.next_cursor ?? null) : null;
    else position = page * PAGE_SIZE < meta.count ? `page:${page + 1}` : null;

    counts = {
      expected: meta.count,
      saved: counts.saved + results.length,
      taggedAz: counts.taggedAz + results.filter((work) => work.language === 'az').length,
    };
    const records = results.map((work, index): HarvestRecordInput => ({
      sourceApi: 'openalex',
      externalId: shortId(work.id),
      sourceId,
      payload: payloads[index],
    }));
    await options.store.saveHarvestPage(run.id, records, { cursor: position, counts });
  }
  return counts;
}

/** Harvests every work of the given sources, in any language, into `harvest_records`. */
export async function harvestOpenAlex(
  options: OpenAlexOptions,
  sources: Source[],
): Promise<OpenAlexSummary> {
  const { store, log } = options;
  const summary: OpenAlexSummary = {
    succeeded: [],
    alreadyDone: [],
    failed: [],
    notReached: [],
    stopReason: null,
  };

  const lastRuns = new Map<string, HarvestRun>();
  for (const source of sources) {
    const runs = await store.listHarvestRuns(source.id);
    const last = runs.findLast((run) => run.api === 'openalex');
    if (last) lastRuns.set(source.id, last);
  }
  const pending = sources.filter((source) => {
    const done = options.resume && lastRuns.get(source.id)?.status === 'succeeded';
    if (done) summary.alreadyDone.push(source.id);
    return !done;
  });

  let resolved;
  try {
    resolved = await resolveSourceIds(options, pending);
  } catch (error) {
    summary.stopReason = errorMessage(error);
    summary.notReached = pending.map((source) => source.id);
    return summary;
  }

  for (const [index, source] of pending.entries()) {
    const label = `[${index + 1}/${pending.length}] ${source.id}`;
    const last = lastRuns.get(source.id);
    // Runs that succeeded are filtered out above, so the last one is unfinished here.
    const continued = options.resume && last !== undefined;
    const run = {
      id: continued ? last.id : await store.startHarvestRun(source.id, 'openalex'),
      cursor: continued ? last.cursor : null,
      counts: continued && last.cursor !== null ? last.counts : {},
    };

    try {
      if (continued) await store.resumeHarvestRun(run.id);
      const openalexId = resolved.ids.get(source.id);
      if (openalexId === undefined) {
        throw new Error(resolved.problems.get(source.id) ?? 'No OpenAlex id');
      }
      const counts = await harvestSource(options, source.id, openalexId, run);
      await store.finishHarvestRun(run.id, { status: 'succeeded', counts });
      summary.succeeded.push(source.id);
      const how = run.cursor !== null ? ', resumed' : '';
      log(`${label}: ${counts.saved} works, ${counts.taggedAz} tagged az${how}`);
    } catch (error) {
      const reason = errorMessage(error);
      const saved = (await store.listHarvestRuns(source.id)).find(({ id }) => id === run.id);
      await store.finishHarvestRun(run.id, {
        status: 'failed',
        counts: saved?.counts ?? {},
        error: reason,
      });
      summary.failed.push({ id: source.id, reason });
      log(`${label}: FAILED ${reason}`);
      if (error instanceof HarvestStoppedError) {
        summary.stopReason = reason;
        summary.notReached = pending.slice(index + 1).map(({ id }) => id);
        break;
      }
    }
  }
  return summary;
}
