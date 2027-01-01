import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SourceInput, Store } from '@azerbaycan-scholar/store';
import { openTestStore } from '@azerbaycan-scholar/store/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Decisions } from './decide-works.ts';
import { normalizeWorks } from './normalize-command.ts';
import {
  parseSuppressArgs,
  parseUnsuppressArgs,
  suppressWork,
  unsuppressWork,
} from './suppress-command.ts';
import { parseSuppressionRows, parseSuppressions } from './suppressions.ts';

const SOURCE: SourceInput = {
  id: 'az-med-journal',
  type: 'journal',
  nameOriginal: 'Azərbaycan Tibb Jurnalı',
  nameLatin: null,
  publisher: null,
  country: 'AZ',
  issns: ['0005-2523'],
  doiPrefix: '10.34921',
  openalexSourceId: null,
  homepageUrl: null,
  platform: 'unknown',
  oaiEndpoint: null,
  aakRecognized: true,
  aakFields: ['Tibb elmləri'],
  harvestMethod: 'openalex_crossref',
  active: true,
  notes: null,
};

const DOI = '10.34921/amj.2022.4.011';
const TITLE = 'Kəskin B virus hepatitli xəstələrdə immunoloji göstəricilərin təhlili';
const ABSTRACT =
  'Məqalədə kəskin B virus hepatitli xəstələrdə humoral immunitet göstəriciləri öyrənilmişdir.';

async function seedHarvestRecord(store: Store) {
  await store.upsertSource(SOURCE);
  await store.saveHarvestRecords([
    {
      sourceApi: 'crossref',
      externalId: DOI,
      sourceId: SOURCE.id,
      payload: {
        DOI,
        type: 'journal-article',
        title: [TITLE],
        abstract: `<jats:p>${ABSTRACT}</jats:p>`,
        author: [{ given: 'Vüqar', family: 'Məmmədov' }],
        issued: { 'date-parts': [[2022, 12, 15]] },
        created: { 'date-time': '2022-12-20T00:00:00Z' },
        resource: { primary: { URL: 'https://azmedjournal.com/article/view/250' } },
      },
    },
  ]);
}

describe('admin suppress / unsuppress', () => {
  let directory = '';
  let csvPath = '';
  let store: Store;
  const decisions: Decisions = { languages: new Map(), sites: new Map() };

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'suppress-test-'));
    csvPath = join(directory, 'suppressed.csv');
    writeFileSync(csvPath, 'doi_or_id,reason,date\n', 'utf8');
    store = openTestStore();
    await seedHarvestRecord(store);
    await normalizeWorks(store, decisions, new Map());
  });

  afterEach(async () => {
    await store.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('parses CLI arguments cleanly and rejects invalid forms', () => {
    expect(parseSuppressArgs([DOI, '--reason', 'Author request'])).toEqual({
      target: DOI,
      reason: 'Author request',
    });
    expect(parseSuppressArgs([DOI, '--reason=Duplicate entry'])).toEqual({
      target: DOI,
      reason: 'Duplicate entry',
    });
    expect(() => parseSuppressArgs([DOI])).toThrow('Usage:');
    expect(() => parseSuppressArgs(['--reason', 'Missing target'])).toThrow('Usage:');
    expect(parseUnsuppressArgs([DOI])).toEqual({ target: DOI });
    expect(() => parseUnsuppressArgs([])).toThrow('Usage:');
  });

  it('suppresses by DOI, survives re-harvest and rebuild from an empty database, and unsuppresses by work id', async () => {
    const visibleBefore = await store.listWorks();
    expect(visibleBefore).toHaveLength(1);
    const workId = visibleBefore[0]!.id;

    // Suppress via full DOI URL with uppercase letters and a reason containing commas and quotes.
    const reason = 'Müəllifin müraciəti, "təkrar qeyd"';
    const suppressed = await suppressWork({
      target: `https://doi.org/${DOI.toUpperCase()}`,
      reason,
      csvPath,
      store,
      date: '2026-12-31',
    });
    expect(suppressed).toEqual({ key: DOI, action: 'added', matchedWorkId: workId });

    // Hidden from public queries immediately, but kept in store with reason.
    expect(await store.getWork(workId)).toBeNull();
    expect(await store.listWorks()).toHaveLength(0);
    const hidden = await store.getWork(workId, { includeHidden: true });
    expect(hidden?.suppressed).toBe(true);
    expect(hidden?.suppressedReason).toBe(reason);

    // Updating the reason edits the existing CSV row without creating duplicates.
    const updated = await suppressWork({
      target: workId,
      reason: 'Author takedown request',
      csvPath,
      store,
      date: '2027-01-01',
    });
    expect(updated.action).toBe('updated');
    const csvAfterSuppress = readFileSync(csvPath, 'utf8');
    expect(parseSuppressionRows(csvAfterSuppress)).toEqual([
      { doi_or_id: DOI, reason: 'Author takedown request', date: '2027-01-01' },
    ]);

    // Stays suppressed after a re-harvest + normalize.
    await seedHarvestRecord(store);
    await normalizeWorks(store, decisions, parseSuppressions(csvAfterSuppress));
    expect(await store.getWork(workId)).toBeNull();
    expect(await store.listWorks()).toHaveLength(0);

    // Stays suppressed after rebuilding from a completely empty database.
    const freshStore = openTestStore();
    try {
      await seedHarvestRecord(freshStore);
      await normalizeWorks(freshStore, decisions, parseSuppressions(csvAfterSuppress));
      expect(await freshStore.getWork(workId)).toBeNull();
      expect(await freshStore.listWorks()).toHaveLength(0);
      expect((await freshStore.getWork(workId, { includeHidden: true }))?.suppressed).toBe(true);
    } finally {
      await freshStore.close();
    }

    // Unsuppress by work id even though the CSV entry stored the DOI.
    const restored = await unsuppressWork({ target: workId, csvPath, store });
    expect(restored).toEqual({ removedKeys: [DOI], matchedWorkId: workId });
    expect(parseSuppressionRows(readFileSync(csvPath, 'utf8'))).toEqual([]);
    expect(await store.getWork(workId)).not.toBeNull();
    expect(await store.listWorks()).toHaveLength(1);

    // Unsuppressing a non-suppressed work fails clearly.
    await expect(unsuppressWork({ target: DOI, csvPath, store })).rejects.toThrow('Not suppressed');
  });

  it('edits suppressed.csv cleanly even when no local database is present', async () => {
    const result = await suppressWork({
      target: DOI,
      reason: 'Publisher request',
      csvPath,
      store: null,
      date: '2027-01-01',
    });
    expect(result).toEqual({ key: DOI, action: 'added', matchedWorkId: null });
    expect(parseSuppressions(readFileSync(csvPath, 'utf8')).get(DOI)).toBe('Publisher request');
  });
});
