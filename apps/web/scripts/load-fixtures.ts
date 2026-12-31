// Fills an empty data store with a few real works, because CI has no harvested data.
import { readFileSync } from 'node:fs';
import { openStore, type WorkInput } from '@azerbaycan-scholar/store';

const store = await openStore();
try {
  if ((await store.countWorks({ includeHidden: true })) > 0) {
    throw new Error('The data store already has works; fixtures are for an empty one');
  }
  const path = new URL('../test/fixtures/works.json', import.meta.url);
  const works = JSON.parse(readFileSync(path, 'utf8')) as WorkInput[];
  const ids = [];
  for (const work of works) ids.push((await store.upsertWork(work)).id);
  // One more that must not get a page.
  const [first] = works;
  if (!first) throw new Error('No fixtures');
  const { id } = await store.upsertWork({ ...first, doi: '10.1234/suppressed', openalexId: null });
  await store.setWorkSuppression(id, 'fixture');
  console.log(`${ids.length} works loaded, ${id} suppressed`);
} finally {
  await store.close();
}
