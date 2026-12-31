import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkIdConflictError } from './errors.ts';
import { migrate } from './migrate.ts';
import { createSqliteStore } from './sqlite-store.ts';
import type { SourceInput, Store, WorkAuthor, WorkInput } from './types.ts';

const source: SourceInput = {
  id: 'elmi-eser',
  type: 'journal',
  nameOriginal: 'Elmi əsər',
  nameLatin: null,
  publisher: 'Bakı Dövlət Universiteti',
  country: 'AZ',
  issns: ['2663-4619', '2708-986X'],
  doiPrefix: '10.36719',
  openalexSourceId: null,
  homepageUrl: 'https://example.org/',
  platform: 'ojs',
  oaiEndpoint: null,
  aakRecognized: true,
  aakFields: ['Filologiya', 'Tarix'],
  harvestMethod: 'openalex_crossref',
  active: true,
  notes: null,
};

const author: WorkAuthor = {
  name: 'Мамедов И. Ә.',
  nameRaw: 'Мамедов И. Ә., Əliyeva Aygün',
  nameSplit: true,
  given: 'И. Ә.',
  family: 'Мамедов',
  nameLatin: 'Məmmədov İ. Ə.',
  orcid: '0000-0002-1825-0097',
  affiliationRaw: 'Bakı Dövlət Universiteti',
};

const work: WorkInput = {
  doi: '10.36719/2663-4619/65/12-16',
  doiAlt: ['10.5281/zenodo.1'],
  openalexId: 'W3000000001',
  sourceId: 'elmi-eser',
  title: 'İqtisadi inkişafın ədəbiyyatda işıqlandırılması',
  titleAlt: [
    { lang: 'en', text: 'Coverage of economic development in literature' },
    { lang: 'ru', text: 'Освещение экономического развития в литературе' },
  ],
  abstract: 'Məqalədə İ, ı, ə və Azәрбајҹан hərfləri "dırnaq" içində işlənir.\nİkinci sətir.',
  abstractAlt: [{ lang: 'en', text: 'The article discusses "ə", ı and İ in Azerbaijani.' }],
  abstractSource: 'crossref',
  languageConfidence: 0.97,
  languageSource: 'detector',
  dateReceived: '2021-01-15',
  dateAccepted: null,
  datePublishedOnline: '2021-04-20',
  datePublishedPrint: null,
  pubYear: 2021,
  volume: '65',
  issue: '4',
  pages: '12-16',
  articleNumber: null,
  landingUrl: 'https://doi.org/10.36719/2663-4619/65/12-16',
  license: null,
  keywords: ['iqtisadiyyat', 'ədəbiyyat'],
  type: 'article',
  authors: [author, { ...author, nameRaw: 'Əliyeva Aygün', orcid: null }],
};

let db: Database.Database;
let store: Store;

beforeEach(async () => {
  db = new Database(':memory:');
  migrate(db, join(import.meta.dirname, '../migrations'));
  store = createSqliteStore(db);
  await store.upsertSource(source);
});

afterEach(async () => {
  vi.useRealTimers();
  await store.close();
});

describe('sources', () => {
  it('reads back what was written', async () => {
    expect(await store.getSource('elmi-eser')).toEqual({ ...source, lastHarvestedAt: null });
    expect(await store.getSource('unknown')).toBeNull();
  });

  it('updates in place and keeps a resolved OpenAlex id', async () => {
    await store.upsertSource({ ...source, openalexSourceId: 'S123' });
    await store.upsertSource({ ...source, publisher: 'BDU', active: false });
    const sources = await store.listSources();
    expect(sources).toHaveLength(1);
    expect(sources[0]).toMatchObject({ openalexSourceId: 'S123', publisher: 'BDU', active: false });
  });
});

describe('works', () => {
  it('reads back an az work with an English abstract, letters intact', async () => {
    const { id, outcome } = await store.upsertWork(work);
    expect(outcome).toBe('inserted');
    expect(id).toBe('e6u4lpxpv7rw');
    expect(await store.getWork(id)).toEqual({
      ...work,
      id,
      language: 'az',
      suppressed: false,
      suppressedReason: null,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    const stored = db.prepare('SELECT abstract_alt FROM works').pluck().get();
    expect(stored).toBe(JSON.stringify(work.abstractAlt));
  });

  it('treats other spellings of a DOI as the same work', async () => {
    const first = await store.upsertWork(work);
    const second = await store.upsertWork({
      ...work,
      doi: ' https://doi.org/10.36719/2663-4619/65/12-16 ',
    });
    expect(second).toEqual({ id: first.id, outcome: 'unchanged' });
    expect(await store.countWorks()).toBe(1);
  });

  it('changes updatedAt only when something changed', async () => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
    const { id } = await store.upsertWork(work);
    vi.setSystemTime(new Date('2026-02-01T00:00:00Z'));
    await store.upsertWork(work);
    expect((await store.getWork(id))?.updatedAt).toBe('2026-01-01T00:00:00.000Z');

    expect((await store.upsertWork({ ...work, authors: [author] })).outcome).toBe('updated');
    const updated = await store.getWork(id);
    expect(updated?.authors).toEqual([author]);
    expect(updated?.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(updated?.updatedAt).toBe('2026-02-01T00:00:00.000Z');
  });

  it('refuses an id that already belongs to another DOI and keeps the old work', async () => {
    const { id } = await store.upsertWork(work);
    // A real 60-bit hash collision cannot be produced here, so change the stored DOI instead.
    db.prepare('UPDATE works SET doi = ? WHERE id = ?').run('10.1234/other', id);
    await expect(store.upsertWork({ ...work, title: 'Yeni' })).rejects.toThrow(WorkIdConflictError);
    expect(await store.getWork(id)).toMatchObject({ doi: '10.1234/other', title: work.title });
  });

  it('stores works without a DOI side by side', async () => {
    await store.upsertWork({ ...work, doi: null });
    await store.upsertWork({ ...work, doi: null, openalexId: 'W2' });
    expect(await store.countWorks()).toBe(2);
  });

  it('enforces DOI uniqueness and lowercase, dates and sources in the schema', async () => {
    const { id } = await store.upsertWork(work);
    const other = await store.upsertWork({ ...work, doi: '10.1234/b' });
    const setDoi = db.prepare('UPDATE works SET doi = ? WHERE id = ?');
    expect(() => setDoi.run(work.doi, other.id)).toThrow('UNIQUE');
    expect(() => setDoi.run('10.1234/ABC', id)).toThrow('CHECK');
    await expect(store.upsertWork({ ...work, dateAccepted: '04.2021' })).rejects.toThrow('CHECK');
    await expect(store.upsertWork({ ...work, doi: null, sourceId: 'nope' })).rejects.toThrow(
      'FOREIGN KEY',
    );
  });

  it('stores dates that stop at the month or the year', async () => {
    const dates = { dateAccepted: '2021-04', datePublishedPrint: '2021' };
    const { id } = await store.upsertWork({ ...work, ...dates });
    expect(await store.getWork(id)).toMatchObject(dates);
  });

  it('replaces all works at once, or none when one is invalid', async () => {
    const { id } = await store.upsertWork(work);
    const other = { ...work, doi: '10.1234/b' };
    const entry = { work: other, suppressedReason: null };
    await expect(store.replaceWorks([entry, entry])).rejects.toThrow('Two works');
    expect(await store.getWork(id)).not.toBeNull();
    expect(await store.replaceWorks([entry])).toEqual({
      inserted: 1,
      updated: 0,
      unchanged: 0,
      deleted: 1,
    });
    expect((await store.listWorks()).map(({ doi }) => doi)).toEqual(['10.1234/b']);
  });

  it('hides suppressed works, also after another upsert', async () => {
    const { id } = await store.upsertWork(work);
    expect(await store.setWorkSuppression(id, 'author request')).toBe(true);
    await store.upsertWork({ ...work, title: 'Dəyişdi' });

    expect(await store.getWork(id)).toBeNull();
    expect(await store.listWorks()).toEqual([]);
    expect(await store.getWork(id, { includeHidden: true })).toMatchObject({
      suppressed: true,
      suppressedReason: 'author request',
      title: 'Dəyişdi',
    });

    await store.setWorkSuppression(id, null);
    expect(await store.getWork(id)).toMatchObject({ suppressed: false, suppressedReason: null });
    expect(await store.setWorkSuppression('unknown', 'x')).toBe(false);
  });

  it('hides works without a landing URL', async () => {
    const { id } = await store.upsertWork({ ...work, landingUrl: null });
    expect(await store.getWork(id)).toBeNull();
    expect(await store.countWorks()).toBe(0);
    expect(await store.countWorks({ includeHidden: true })).toBe(1);
  });

  it('filters, sorts and pages', async () => {
    await store.upsertSource({ ...source, id: 'other' });
    await store.upsertWork({ ...work, doi: '10.1234/a', pubYear: 2019 });
    await store.upsertWork({ ...work, doi: '10.1234/b', pubYear: null });
    await store.upsertWork({ ...work, doi: '10.1234/c', pubYear: 2023, sourceId: 'other' });
    await store.upsertWork({ ...work, doi: '10.1234/d', pubYear: 2021 });

    const years = async (options?: Parameters<Store['listWorks']>[0]) =>
      (await store.listWorks(options)).map((item) => item.pubYear);
    expect(await years()).toEqual([2023, 2021, 2019, null]);
    expect(await years({ limit: 2, offset: 1 })).toEqual([2021, 2019]);
    expect(await years({ offset: 3 })).toEqual([null]);
    expect(await years({ yearFrom: 2019, yearTo: 2021 })).toEqual([2021, 2019]);
    expect(await years({ sourceId: 'other' })).toEqual([2023]);
    expect(await store.countWorks({ sourceId: 'elmi-eser' })).toBe(3);
  });
});

describe('harvest data', () => {
  it('replaces a record seen before and pages by id', async () => {
    const record = { sourceApi: 'openalex', sourceId: 'elmi-eser' } as const;
    await store.saveHarvestRecords([
      { ...record, externalId: 'W1', payload: { title: 'köhnə' } },
      { ...record, externalId: 'W2', payload: { title: 'Əsər' } },
    ]);
    await store.saveHarvestRecords([{ ...record, externalId: 'W1', payload: { title: 'yeni' } }]);

    const first = await store.listHarvestRecords({ sourceId: 'elmi-eser', limit: 1 });
    expect(first).toMatchObject([{ id: 'openalex:W1', payload: { title: 'yeni' } }]);
    const rest = await store.listHarvestRecords({ afterId: 'openalex:W1', limit: 10 });
    expect(rest).toMatchObject([{ id: 'openalex:W2', payload: { title: 'Əsər' } }]);
    expect(await store.listHarvestRecords({ sourceApi: 'crossref', limit: 10 })).toEqual([]);
  });

  it('saves a batch completely or not at all', async () => {
    const record = { sourceApi: 'crossref', payload: {} } as const;
    await expect(
      store.saveHarvestRecords([
        { ...record, externalId: 'a', sourceId: 'elmi-eser' },
        { ...record, externalId: 'b', sourceId: 'unknown' },
      ]),
    ).rejects.toThrow('FOREIGN KEY');
    expect(await store.listHarvestRecords({ limit: 10 })).toEqual([]);
  });

  it('records runs and marks the source only after success', async () => {
    const failed = await store.startHarvestRun('elmi-eser', 'openalex');
    await store.finishHarvestRun(failed, { status: 'failed', counts: {}, error: 'HTTP 503' });
    expect((await store.getSource('elmi-eser'))?.lastHarvestedAt).toBeNull();

    const succeeded = await store.startHarvestRun('elmi-eser', 'crossref');
    await store.finishHarvestRun(succeeded, { status: 'succeeded', counts: { saved: 12 } });
    expect((await store.getSource('elmi-eser'))?.lastHarvestedAt).not.toBeNull();

    const runs = await store.listHarvestRuns('elmi-eser');
    expect(runs).toHaveLength(2);
    expect(runs).toContainEqual(
      expect.objectContaining({ id: failed, status: 'failed', error: 'HTTP 503' }),
    );
    expect(runs).toContainEqual(expect.objectContaining({ id: succeeded, counts: { saved: 12 } }));
    await expect(
      store.finishHarvestRun('nope', { status: 'succeeded', counts: {} }),
    ).rejects.toThrow('Unknown harvest run');
  });

  it('saves a page with its cursor, and resumes only unfinished runs', async () => {
    const record = { sourceApi: 'openalex', sourceId: 'elmi-eser', payload: {} } as const;
    const run = await store.startHarvestRun('elmi-eser', 'openalex');
    await store.saveHarvestPage(run, [{ ...record, externalId: 'W1' }], {
      cursor: 'next',
      counts: { saved: 1 },
    });
    await expect(
      store.saveHarvestPage(
        run,
        [
          { ...record, externalId: 'W2' },
          { ...record, externalId: 'W3', sourceId: 'unknown' },
        ],
        { cursor: 'later', counts: { saved: 3 } },
      ),
    ).rejects.toThrow('FOREIGN KEY');
    const filter = { sourceId: 'elmi-eser', sourceApi: 'openalex' } as const;
    expect(await store.countHarvestRecords(filter)).toBe(1);

    await store.finishHarvestRun(run, { status: 'failed', counts: { saved: 1 }, error: 'x' });
    expect(await store.listHarvestRuns('elmi-eser')).toMatchObject([
      { status: 'failed', cursor: 'next', counts: { saved: 1 } },
    ]);
    await store.resumeHarvestRun(run);
    expect(await store.listHarvestRuns('elmi-eser')).toMatchObject([
      { status: 'running', cursor: 'next', error: null, finishedAt: null },
    ]);
    await store.finishHarvestRun(run, { status: 'succeeded', counts: { saved: 1 } });
    expect(await store.listHarvestRuns('elmi-eser')).toMatchObject([{ cursor: null }]);
    await expect(store.resumeHarvestRun(run)).rejects.toThrow('No unfinished harvest run');
    await expect(store.saveHarvestPage(run, [], { cursor: null, counts: {} })).rejects.toThrow(
      'No running harvest run',
    );
  });

  it('keeps language reviews and their decisions', async () => {
    await store.saveHarvestRecords([
      { sourceApi: 'openalex', externalId: 'W1', sourceId: 'elmi-eser', payload: {} },
    ]);
    const review = { harvestRecordId: 'openalex:W1', guess: 'tr', confidence: 0.5, decision: null };
    await store.upsertLanguageReview(review);
    expect(await store.listLanguageReviews({ undecidedOnly: true })).toEqual([review]);
    await store.upsertLanguageReview({ ...review, decision: 'az' });
    expect(await store.listLanguageReviews({ undecidedOnly: true })).toEqual([]);
    expect(await store.listLanguageReviews()).toEqual([{ ...review, decision: 'az' }]);
  });
});
