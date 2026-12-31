import type { HarvestRun, Source, SourceApi, Store } from '@azerbaycan-scholar/store';
import { HarvestStoppedError, type HttpClient } from './http-client.ts';

export interface HarvestOptions {
  store: Store;
  client: HttpClient;
  /** Continue unfinished runs and skip sources whose last run succeeded. */
  resume: boolean;
  log: (line: string) => void;
  baseUrl?: string;
}

export interface HarvestSummary {
  succeeded: string[];
  /** Skipped by `resume` because their last run succeeded. */
  alreadyDone: string[];
  failed: { id: string; reason: string }[];
  /** Not reached, because the harvest had to stop. */
  notReached: string[];
  stopReason: string | null;
}

/** Where a run starts: at the beginning, or after the last page an earlier process saved. */
export type RunPosition = Pick<HarvestRun, 'id' | 'cursor' | 'counts'>;

export interface SourceHarvester {
  /** Runs once, before the first source. */
  prepare?: (pending: Source[]) => Promise<void>;
  /** Saves every page with `store.saveHarvestPage` and returns the final counts. */
  harvest: (source: Source, run: RunPosition) => Promise<Record<string, number>>;
  describe: (counts: Record<string, number>) => string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Harvests the sources one after another and records a run for each of them. */
export async function harvestSources(
  options: HarvestOptions,
  api: SourceApi,
  sources: Source[],
  harvester: SourceHarvester,
): Promise<HarvestSummary> {
  const { store, log } = options;
  const summary: HarvestSummary = {
    succeeded: [],
    alreadyDone: [],
    failed: [],
    notReached: [],
    stopReason: null,
  };

  const lastRuns = new Map<string, HarvestRun>();
  for (const source of sources) {
    const runs = await store.listHarvestRuns(source.id);
    const last = runs.findLast((run) => run.api === api);
    if (last) lastRuns.set(source.id, last);
  }
  const pending = sources.filter((source) => {
    const done = options.resume && lastRuns.get(source.id)?.status === 'succeeded';
    if (done) summary.alreadyDone.push(source.id);
    return !done;
  });

  try {
    await harvester.prepare?.(pending);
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
    const run: RunPosition = {
      id: continued ? last.id : await store.startHarvestRun(source.id, api),
      cursor: continued ? last.cursor : null,
      counts: continued && last.cursor !== null ? last.counts : {},
    };

    try {
      if (continued) await store.resumeHarvestRun(run.id);
      const counts = await harvester.harvest(source, run);
      await store.finishHarvestRun(run.id, { status: 'succeeded', counts });
      summary.succeeded.push(source.id);
      const how = run.cursor !== null ? ', resumed' : '';
      log(`${label}: ${harvester.describe(counts)}${how}`);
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
