import { openStore, type Source, type Store, type Work } from '@azerbaycan-scholar/store';
import { cache } from 'react';

let store: Promise<Store> | undefined;
const getStore = () => (store ??= openStore());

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
