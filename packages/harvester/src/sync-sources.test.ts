import type { SourceInput, Store } from '@azerbaycan-scholar/store';
import { openMemoryStore } from '@azerbaycan-scholar/store/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { syncSources } from './sync-sources.ts';

const source: SourceInput = {
  id: 'elmi-eser',
  type: 'journal',
  nameOriginal: 'Elmi əsər',
  nameLatin: null,
  publisher: null,
  country: 'AZ',
  issns: ['2663-4619'],
  doiPrefix: null,
  openalexSourceId: null,
  homepageUrl: null,
  platform: 'unknown',
  oaiEndpoint: null,
  aakRecognized: true,
  aakFields: ['Tarix'],
  harvestMethod: 'openalex_crossref',
  active: true,
  notes: null,
};
const other: SourceInput = { ...source, id: 'other', issns: ['3006-1342'] };

let store: Store;

beforeEach(() => {
  store = openMemoryStore();
});

afterEach(() => store.close());

describe('syncSources', () => {
  it('inserts once and changes nothing on the second run', async () => {
    const empty = { inserted: 0, updated: 0, unchanged: 0, notInCsv: [] };
    expect(await syncSources(store, [source, other])).toEqual({ ...empty, inserted: 2 });
    const before = await store.listSources();
    expect(await syncSources(store, [source, other])).toEqual({ ...empty, unchanged: 2 });
    expect(await store.listSources()).toEqual(before);
  });

  it('updates changed rows and keeps what harvesting filled in', async () => {
    await syncSources(store, [{ ...source, openalexSourceId: 'S1' }]);
    const run = await store.startHarvestRun(source.id, 'openalex');
    await store.finishHarvestRun(run, { status: 'succeeded', counts: {} });

    expect(await syncSources(store, [source])).toMatchObject({ updated: 0, unchanged: 1 });
    expect(await syncSources(store, [{ ...source, publisher: 'BDU' }])).toMatchObject({
      updated: 1,
    });
    const stored = await store.getSource(source.id);
    expect(stored).toMatchObject({ publisher: 'BDU', openalexSourceId: 'S1' });
    expect(stored?.lastHarvestedAt).not.toBeNull();
  });

  it('reports a source missing from the CSV without touching it', async () => {
    await syncSources(store, [source, other]);
    const before = await store.getSource('other');
    expect((await syncSources(store, [source])).notInCsv).toEqual(['other']);
    expect(await store.getSource('other')).toEqual(before);
  });
});
