import { describe, expect, it } from 'vitest';
import {
  collectAakFields,
  filterSources,
  safeExternalUrl,
  type SourceListItem,
} from './sources.ts';

const SAMPLE_SOURCES: SourceListItem[] = [
  {
    id: 'azerbaycan-tibb-jurnali',
    nameOriginal: 'Azərbaycan Tibb Jurnalı',
    nameLatin: 'Azerbaijan Medical Journal',
    publisher: 'Azərbaycan Tibb Universiteti',
    country: 'AZ',
    issns: ['0005-2523'],
    aakRecognized: true,
    aakFields: ['Tibb elmləri'],
    workCount: 312,
  },
  {
    id: 'iqtisadiyyat-ve-idareetme',
    nameOriginal: 'İqtisadiyyat və İdarəetmə',
    nameLatin: null,
    publisher: 'UNEC',
    country: 'AZ',
    issns: ['2709-1234'],
    aakRecognized: true,
    aakFields: ['İqtisad elmləri', 'Siyasi elmlər'],
    workCount: 45,
  },
  {
    id: 'riyaziyyat-ve-mexanika',
    nameOriginal: 'Riyaziyyat və Mexanika',
    nameLatin: null,
    publisher: 'AMEA',
    country: 'AZ',
    issns: ['1234-5678'],
    aakRecognized: false,
    aakFields: ['Riyaziyyat və mexanika', 'İqtisad elmləri'],
    workCount: 0,
  },
];

describe('sources helpers', () => {
  it('collects distinct AAK fields ordered by count then Azerbaijani alphabetical order', () => {
    expect(collectAakFields(SAMPLE_SOURCES)).toEqual([
      ['İqtisad elmləri', 2],
      ['Riyaziyyat və mexanika', 1],
      ['Siyasi elmlər', 1],
      ['Tibb elmləri', 1],
    ]);
  });

  it('filters sources by AAK field, work count, and Azerbaijani/ASCII name or ISSN', () => {
    expect(filterSources(SAMPLE_SOURCES, { aakField: 'İqtisad elmləri' }).map((s) => s.id)).toEqual(
      ['iqtisadiyyat-ve-idareetme', 'riyaziyyat-ve-mexanika'],
    );

    expect(
      filterSources(SAMPLE_SOURCES, { aakField: 'İqtisad elmləri', onlyWithWorks: true }).map(
        (s) => s.id,
      ),
    ).toEqual(['iqtisadiyyat-ve-idareetme']);

    // Diacritic-free and Azerbaijani İ/i matching
    expect(filterSources(SAMPLE_SOURCES, { query: 'iqtisadiyyat' }).map((s) => s.id)).toEqual([
      'iqtisadiyyat-ve-idareetme',
    ]);
    expect(filterSources(SAMPLE_SOURCES, { query: 'azerbaycan tibb' }).map((s) => s.id)).toEqual([
      'azerbaycan-tibb-jurnali',
    ]);
    expect(filterSources(SAMPLE_SOURCES, { query: '0005-2523' }).map((s) => s.id)).toEqual([
      'azerbaycan-tibb-jurnali',
    ]);
  });

  it('accepts safe http/https journal homepages and rejects PDF or non-HTTP links', () => {
    expect(safeExternalUrl('https://www.botanic.az/')).toBe('https://www.botanic.az/');
    expect(safeExternalUrl('http://jomardpublishing.com/journals.aspx?id=2')).toBe(
      'http://jomardpublishing.com/journals.aspx?id=2',
    );
    expect(safeExternalUrl('https://example.az/issue.pdf')).toBeNull();
    expect(safeExternalUrl('https://example.az/pdf/')).toBeNull();
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});
