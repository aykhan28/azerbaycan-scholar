// Writes the public /works/<id>.json files and removes what the exported work pages do not need.
import { readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { openStore } from '@azerbaycan-scholar/store';
import { toPublicJson } from '../lib/work-metadata.ts';

const directory = resolve(import.meta.dirname, '../out/works');
const store = await openStore();
try {
  const sources = new Map((await store.listSources()).map((source) => [source.id, source]));
  const works = await store.listWorks();
  for (const work of works) {
    const source = sources.get(work.sourceId);
    if (!source) throw new Error(`Work ${work.id} has no source`);
    await writeFile(join(directory, `${work.id}.json`), JSON.stringify(toPublicJson(work, source)));
  }
  // Next.js writes every page again as .txt for navigation inside the app, about half of the site.
  // Links to work and source pages load the page itself, so on GitHub Pages these copies only take up space.
  let removed = 0;
  for (const sub of ['works', 'sources']) {
    const subDir = resolve(import.meta.dirname, '../out', sub);
    const copies = (await readdir(subDir, { recursive: true })).filter((file) =>
      file.endsWith('.txt'),
    );
    for (const file of copies) await rm(join(subDir, file));
    removed += copies.length;
  }
  console.log(`${works.length} work JSON files written, ${removed} page copies removed`);
} finally {
  await store.close();
}
