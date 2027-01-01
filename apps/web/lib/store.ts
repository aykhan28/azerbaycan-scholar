import { openStore, type Source, type Store, type Work } from '@azerbaycan-scholar/store';
import { cache } from 'react';

let store: Promise<Store> | undefined;
const getStore = () => (store ??= openStore());

export interface SourceSummary {
  source: Source;
  workCount: number;
}

export async function listWorkIds(): Promise<string[]> {
  return (await (await getStore()).listWorks()).map(({ id }) => id);
}

/** A visible work with its journal, or null. The page and its metadata share one lookup. */
export const getWorkWithSource = cache(
  async (id: string): Promise<{ work: Work; source: Source } | null> => {
    const data = await getStore();
    const work = await data.getWork(id);
    const source = work && (await data.getSource(work.sourceId));
    return source ? { work, source } : null;
  },
);

export async function listSourceIds(): Promise<string[]> {
  return (await (await getStore()).listSources()).map(({ id }) => id);
}

/** Every source in the store paired with its count of visible indexed works. */
export const listSourcesWithCounts = cache(async (): Promise<SourceSummary[]> => {
  const data = await getStore();
  const [sources, works] = await Promise.all([data.listSources(), data.listWorks()]);
  const counts = new Map<string, number>();
  for (const work of works) counts.set(work.sourceId, (counts.get(work.sourceId) ?? 0) + 1);
  return sources
    .map((source) => ({ source, workCount: counts.get(source.id) ?? 0 }))
    .sort(
      (a, b) =>
        b.workCount - a.workCount ||
        a.source.nameOriginal.localeCompare(b.source.nameOriginal, 'az'),
    );
});

/** A source with its total visible work count and newest works. */
export const getSourceWithWorks = cache(
  async (
    id: string,
    latestLimit = 50,
  ): Promise<{ source: Source; workCount: number; latestWorks: Work[] } | null> => {
    const data = await getStore();
    const source = await data.getSource(id);
    if (!source) return null;
    const [workCount, latestWorks] = await Promise.all([
      data.countWorks({ sourceId: id }),
      data.listWorks({ sourceId: id, limit: latestLimit }),
    ]);
    return { source, workCount, latestWorks };
  },
);
