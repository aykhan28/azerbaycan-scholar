import type { SourceInput, Store } from '@azerbaycan-scholar/store';
import { openTestStore } from '@azerbaycan-scholar/store/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHttpClient } from './http-client.ts';
import { mockWorks, startOpenAlexMock } from './openalex-mock.ts';
import { harvestOpenAlex } from './openalex.ts';

const base: SourceInput = {
  id: '',
  type: 'journal',
  nameOriginal: 'Elmi əsər',
  nameLatin: null,
  publisher: null,
  country: 'AZ',
  issns: [],
  doiPrefix: null,
  openalexSourceId: null,
  homepageUrl: null,
  platform: 'unknown',
  oaiEndpoint: null,
  aakRecognized: true,
  aakFields: [],
  harvestMethod: 'openalex_crossref',
  active: true,
  notes: null,
};

let store: Store;
let mock: Awaited<ReturnType<typeof startOpenAlexMock>> | undefined;

beforeEach(() => {
  store = openTestStore();
});

afterEach(async () => {
  await store.close();
  await mock?.close();
  mock = undefined;
});

async function harvest(options: { key?: boolean; resume?: boolean } = {}) {
  const key = options.key ?? true;
  const client = createHttpClient({
    userAgent: 'TestBot',
    headers: key ? { Authorization: 'Bearer test' } : {},
    minIntervalMs: 0,
    sleep: async () => {},
  });
  return harvestOpenAlex(
    {
      store,
      client,
      hasApiKey: key,
      resume: options.resume ?? false,
      log: () => {},
      baseUrl: mock?.url,
    },
    await store.listSources(),
  );
}

const stored = (sourceId: string) => store.countHarvestRecords({ sourceId, sourceApi: 'openalex' });

describe('harvestOpenAlex', () => {
  it.each([
    [true, ['S1 *', 'S1 100', 'S1 200', 'S1 250']],
    [false, ['S1 page:1', 'S1 page:2', 'S1 page:3']],
  ])('reads all pages (API key: %s) and stores records unchanged', async (key, positions) => {
    const works = mockWorks(1, 250);
    mock = await startOpenAlexMock({ works: { S1: works } });
    await store.upsertSource({ ...base, id: 'a', openalexSourceId: 'S1' });

    expect(await harvest({ key })).toMatchObject({ succeeded: ['a'], failed: [] });
    expect(mock.positions).toEqual(positions);
    expect(await stored('a')).toBe(250);
    const [first] = await store.listHarvestRecords({ limit: 1 });
    expect(first).toMatchObject({ id: 'openalex:W1', sourceId: 'a', payload: works[0] });
    expect(await store.listHarvestRuns('a')).toMatchObject([
      { status: 'succeeded', counts: { expected: 250, saved: 250, taggedAz: 125 }, cursor: null },
    ]);
  });

  it('adds no duplicates on a second run, and fetches nothing with resume', async () => {
    mock = await startOpenAlexMock({ works: { S1: mockWorks(1, 120) } });
    await store.upsertSource({ ...base, id: 'a', openalexSourceId: 'S1' });
    await harvest();
    await harvest();
    expect(await stored('a')).toBe(120);

    const before = mock.positions.length;
    expect(await harvest({ resume: true })).toMatchObject({ alreadyDone: ['a'], succeeded: [] });
    expect(mock.positions).toHaveLength(before);
  });

  it('continues an interrupted run from the saved page', async () => {
    mock = await startOpenAlexMock({ works: { S1: mockWorks(1, 250), S2: mockWorks(1000, 5) } });
    await store.upsertSource({ ...base, id: 'a', openalexSourceId: 'S1' });
    await store.upsertSource({ ...base, id: 'b', openalexSourceId: 'S2' });
    mock.intercept = (request, response) => {
      if (!request.url?.includes('cursor=200')) return false;
      response.writeHead(429, { 'Retry-After': '9000' }).end('{"message":"Budget spent"}');
      return true;
    };
    const stopped = await harvest();
    expect(stopped).toMatchObject({ failed: [{ id: 'a' }], notReached: ['b'] });
    expect(stopped.stopReason).toContain('Budget spent');
    expect(await store.listHarvestRuns('a')).toMatchObject([
      { status: 'failed', cursor: '200', counts: { saved: 200 } },
    ]);

    mock.intercept = () => false;
    mock.positions.length = 0;
    expect(await harvest({ resume: true })).toMatchObject({ succeeded: ['a', 'b'] });
    expect(mock.positions.slice(0, 2)).toEqual(['S1 200', 'S1 250']);
    expect(await stored('a')).toBe(250);
    expect(await store.listHarvestRuns('a')).toMatchObject([
      { status: 'succeeded', counts: { saved: 250, taggedAz: 125 } },
    ]);
  });

  it('retries a busy server', async () => {
    mock = await startOpenAlexMock({ works: { S1: mockWorks(1, 3) } });
    await store.upsertSource({ ...base, id: 'a', openalexSourceId: 'S1' });
    let refused = 0;
    mock.intercept = (_request, response) => {
      if (refused === 2) return false;
      response.writeHead(refused++ === 0 ? 429 : 503).end('{}');
      return true;
    };
    expect(await harvest()).toMatchObject({ succeeded: ['a'] });
    expect(await stored('a')).toBe(3);
  });

  it('finds sources by ISSN and stores the id', async () => {
    mock = await startOpenAlexMock({
      works: { S1: mockWorks(1, 2) },
      sources: [{ id: 'https://openalex.org/S1', display_name: 'A', issn: ['3006-1342'] }],
    });
    await store.upsertSource({ ...base, id: 'a', issns: ['2663-4619', '3006-1342'] });
    expect(await harvest()).toMatchObject({ succeeded: ['a'] });
    expect((await store.getSource('a'))?.openalexSourceId).toBe('S1');
    await harvest();
    expect(mock.sourceRequests).toBe(1);
  });

  it('skips and reports sources whose ISSN does not identify one OpenAlex source', async () => {
    mock = await startOpenAlexMock({
      works: { S3: mockWorks(1, 2) },
      sources: [
        { id: 'https://openalex.org/S1', display_name: 'Köhnə', issn: ['2663-4619'] },
        { id: 'https://openalex.org/S2', display_name: 'Yeni', issn: ['3006-1342'] },
        { id: 'https://openalex.org/S3', display_name: 'C', issn: ['3006-1318'] },
        { id: 'https://openalex.org/S4', display_name: 'D', issn: ['2708-986X', '2788-516X'] },
      ],
    });
    await store.upsertSource({ ...base, id: 'conflict', issns: ['2663-4619', '3006-1342'] });
    await store.upsertSource({ ...base, id: 'good', issns: ['3006-1318'] });
    await store.upsertSource({ ...base, id: 'no-issn' });
    await store.upsertSource({ ...base, id: 'shared-1', issns: ['2708-986X'] });
    await store.upsertSource({ ...base, id: 'shared-2', issns: ['2788-516X'] });
    await store.upsertSource({ ...base, id: 'unknown', issns: ['2224-9257'] });

    const summary = await harvest();
    expect(summary.succeeded).toEqual(['good']);
    expect(Object.fromEntries(summary.failed.map(({ id, reason }) => [id, reason]))).toEqual({
      conflict:
        'ISSN conflict, several OpenAlex sources: S1 "Köhnə" (2663-4619); S2 "Yeni" (3006-1342)',
      'no-issn': 'No OpenAlex id and no ISSN to look it up by',
      'shared-1': 'ISSN conflict, S4 also matches shared-2',
      'shared-2': 'ISSN conflict, S4 also matches shared-1',
      unknown: 'No OpenAlex source has ISSN 2224-9257',
    });
    expect((await store.getSource('conflict'))?.openalexSourceId).toBeNull();
    expect(await store.listHarvestRuns('conflict')).toMatchObject([
      { status: 'failed', error: expect.stringContaining('ISSN conflict') },
    ]);
  });

  it('does not start a source it cannot finish without a key', async () => {
    mock = await startOpenAlexMock({ works: { S1: mockWorks(1, 10_001) } });
    await store.upsertSource({ ...base, id: 'a', openalexSourceId: 'S1' });
    const { failed } = await harvest({ key: false });
    expect(failed[0]?.reason).toContain('without OPENALEX_API_KEY only 10000');
    expect(mock.positions).toHaveLength(1);
    expect(await stored('a')).toBe(0);
  });
});
