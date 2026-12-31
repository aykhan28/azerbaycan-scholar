import { isDeepStrictEqual } from 'node:util';
import type { SourceInput, Store } from '@azerbaycan-scholar/store';

export interface SyncReport {
  inserted: number;
  updated: number;
  unchanged: number;
  /** Ids in the store that the CSV does not have. They are left as they are. */
  notInCsv: string[];
}

export async function syncSources(store: Store, sources: SourceInput[]): Promise<SyncReport> {
  const existing = new Map((await store.listSources()).map((source) => [source.id, source]));
  const report: SyncReport = { inserted: 0, updated: 0, unchanged: 0, notInCsv: [] };

  for (const source of sources) {
    const stored = existing.get(source.id);
    existing.delete(source.id);
    // The store fills these two in while harvesting; an empty CSV value does not reset them.
    const expected = stored && {
      ...source,
      openalexSourceId: source.openalexSourceId ?? stored.openalexSourceId,
      lastHarvestedAt: stored.lastHarvestedAt,
    };
    if (stored && isDeepStrictEqual(stored, expected)) {
      report.unchanged++;
      continue;
    }
    await store.upsertSource(source);
    if (stored) report.updated++;
    else report.inserted++;
  }

  report.notInCsv = [...existing.keys()];
  return report;
}
