import type { SourceInput, Store } from '@azerbaycan-scholar/store';
import { openTestStore } from '@azerbaycan-scholar/store/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startCrossrefMock, type MockItem } from './crossref-mock.ts';
import { harvestCrossref } from './crossref.ts';
import { createHttpClient } from './http-client.ts';
import { crossrefReport } from './reports.ts';

const PRINT = '2663-4619';
const ONLINE = '2708-986X';

const base: SourceInput = {
  id: 'a',
  type: 'journal',
  nameOriginal: 'Elmi əsər',
  nameLatin: null,
  publisher: null,
  country: 'AZ',
  issns: [PRINT],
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

type Intercept = Awaited<ReturnType<typeof startCrossrefMock>>['intercept'];

let store: Store;
let mock: Awaited<ReturnType<typeof startCrossrefMock>> | undefined;

beforeEach(() => {
  store = openTestStore();
});

afterEach(async () => {
  await store.close();
  await mock?.close();
  mock = undefined;
});

const items = (count: number, prefix = 'A'): MockItem[] =>
  Array.from({ length: count }, (_, index) => ({ DOI: `10.1234/${prefix}.${index}` }));

async function harvest(options: { resume?: boolean } = {}) {
  const client = createHttpClient({
    userAgent: 'TestBot',
    minIntervalMs: 0,
    sleep: async () => {},
  });
  return harvestCrossref(
    { store, client, resume: options.resume ?? false, log: () => {}, baseUrl: mock?.url },
    await store.listSources(),
  );
}

const stored = () => store.countHarvestRecords({ sourceId: 'a', sourceApi: 'crossref' });
const report = async () => crossrefReport(store, await store.listSources());

describe('harvestCrossref', () => {
  it('reads all pages and stores records unchanged under the lowercased DOI', async () => {
    const works = items(1200);
    works[0] = { DOI: '10.1234/A.0', title: ['Şəkilçilər'], abstract: '<jats:p>Mətn</jats:p>' };
    mock = await startCrossrefMock({ [PRINT]: works });
    await store.upsertSource(base);

    expect(await harvest()).toMatchObject({ succeeded: ['a'], failed: [] });
    expect(mock.positions).toEqual([`${PRINT} *`, `${PRINT} 1000`]);
    expect(await stored()).toBe(1200);
    expect((await store.listHarvestRecords({ limit: 1 }))[0]).toMatchObject({
      id: 'crossref:10.1234/a.0',
      externalId: '10.1234/a.0',
      payload: works[0],
    });
  });

  it('stores works listed under two ISSNs once, also on a second run', async () => {
    mock = await startCrossrefMock({ [PRINT]: items(5), [ONLINE]: items(5) });
    await store.upsertSource({ ...base, issns: [PRINT, ONLINE] });
    await harvest();
    await harvest();
    expect(await stored()).toBe(5);
    expect((await report()).lines.join('\n')).not.toContain('different works');
  });

  it('keeps the works of both ISSNs when they differ, and reports it', async () => {
    mock = await startCrossrefMock({ [PRINT]: items(5), [ONLINE]: items(3, 'B') });
    await store.upsertSource({ ...base, issns: [PRINT, ONLINE] });
    await harvest();
    expect(await stored()).toBe(8);
    expect((await report()).lines).toContain(
      `ISSNs return different works: a (${PRINT}: 5, ${ONLINE}: 3; stored 8)`,
    );
  });

  it('reports an ISSN that returns only some of the works', async () => {
    mock = await startCrossrefMock({ [PRINT]: items(5), [ONLINE]: items(4) });
    await store.upsertSource({ ...base, issns: [PRINT, ONLINE] });
    await harvest();
    expect((await report()).lines).toContain(
      `ISSNs return different works: a (${PRINT}: 5, ${ONLINE}: 4; stored 5)`,
    );
  });

  it('counts a DOI registered with and without a final dot as one complete work', async () => {
    mock = await startCrossrefMock({ [PRINT]: [{ DOI: '10.1234/a' }, { DOI: '10.1234/a.' }] });
    await store.upsertSource(base);
    await harvest();
    const { rows, lines } = await report();
    expect(rows).toMatchObject([{ crossref_records: 2, crossref_works: 1 }]);
    expect(lines).toHaveLength(2);
  });

  it('reports ISSNs that Crossref does not know', async () => {
    mock = await startCrossrefMock({ [PRINT]: items(2) });
    await store.upsertSource({ ...base, issns: [PRINT, ONLINE] });
    await store.upsertSource({ ...base, id: 'b', issns: ['3006-1342'] });
    expect(await harvest()).toMatchObject({ succeeded: ['a', 'b'] });
    const { lines } = await report();
    expect(lines).toContain(`ISSN without works: a (${ONLINE})`);
    expect(lines).toContain('No works in Crossref: b (3006-1342)');
  });

  it('reads an ISSN again when the saved cursor has expired', async () => {
    mock = await startCrossrefMock({ [PRINT]: items(3), [ONLINE]: items(2500, 'B') });
    await store.upsertSource({ ...base, issns: [PRINT, ONLINE] });
    const fail = (status: number, cursor: string): Intercept => {
      return (request, response) => {
        if (!request.url?.includes(`cursor=${cursor}`)) return false;
        response.writeHead(status).end('{}');
        return true;
      };
    };
    mock.intercept = fail(403, '1000');
    expect((await harvest()).stopReason).toContain('HTTP 403');
    expect(await store.listHarvestRuns('a')).toMatchObject([{ cursor: `${ONLINE} 1000` }]);

    let expired = false;
    mock.intercept = (request, response) => {
      if (expired) return false;
      expired = true;
      return fail(404, '1000')(request, response);
    };
    mock.positions.length = 0;
    expect(await harvest({ resume: true })).toMatchObject({ succeeded: ['a'] });
    expect(mock.positions).toEqual(['1000', '*', '1000', '2000'].map((at) => `${ONLINE} ${at}`));
    expect(await stored()).toBe(2503);
    expect((await store.listHarvestRuns('a'))[0]?.counts).toMatchObject({
      [`fetched:${PRINT}`]: 3,
      [`fetched:${ONLINE}`]: 2500,
    });
  });
});

describe('crossrefReport', () => {
  it('compares DOIs with OpenAlex and counts abstracts and dates', async () => {
    mock = await startCrossrefMock({
      [PRINT]: [
        { DOI: '10.1234/A', abstract: '<p>x</p>', assertion: [{ name: 'received' }] },
        { DOI: '10.1234/B', assertion: [{ name: 'history', label: 'Date Accepted' }] },
      ],
    });
    await store.upsertSource(base);
    await harvest();
    await store.saveHarvestRecords(
      ['https://doi.org/10.1234/a', 'https://doi.org/10.1234/c', null].map((doi, index) => ({
        sourceApi: 'openalex',
        externalId: `W${index}`,
        sourceId: 'a',
        payload: { doi },
      })),
    );
    expect((await report()).rows).toMatchObject([
      {
        crossref_works: 2,
        openalex_works: 3,
        in_both: 1,
        only_crossref: 1,
        only_openalex: 1,
        openalex_without_doi: 1,
        with_abstract: 1,
        with_received_date: 1,
        with_accepted_date: 1,
      },
    ]);
  });
});
