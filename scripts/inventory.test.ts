import { beforeAll, describe, expect, it } from 'vitest';
import { formatSourcesCsv, parseSourcesCsv } from '../packages/harvester/src/sources-csv.ts';
import type { SourceInput } from '../packages/store/src/index.ts';
import { buildSources, type Cell, type Sheet } from './inventory.ts';
import { readInventory } from './read-inventory.ts';

const HEADER = [
  'Ad (orijinal)',
  'Ad (Latin/İngilizce, OpenAlex)',
  'ISSN / eISSN',
  'Yayıncı / kurum',
  'Alan (AAK)',
  'Web sitesi',
  'Platform',
  'Crossref DOI öneki',
  'OpenAlex: Azerbaycanca makale',
  "OpenAlex: DOI'li makale",
  'AAK tanıyor mu',
  'Toplama yöntemi (öneri)',
  'Not',
];

function row(values: Record<string, Cell>): Cell[] {
  const defaults: Record<string, Cell> = {
    'AAK tanıyor mu': 'Evet',
    'Toplama yöntemi (öneri)': 'Kazıma / manuel',
  };
  return HEADER.map((title) => values[title] ?? defaults[title] ?? null);
}

function az(...rows: Cell[][]): Sheet[] {
  return [{ name: 'AZ', country: 'AZ', rows: [HEADER, ...rows] }];
}

const ids = (sources: SourceInput[]) => sources.map((source) => source.id);
const issueTypes = (sheets: Sheet[]) => buildSources(sheets, []).issues.map((issue) => issue.type);

describe('buildSources', () => {
  it('maps a complete row', () => {
    const sheets = az(
      row({
        'Ad (orijinal)': 'Elmi əsər',
        'ISSN / eISSN': '2663-4619, 2708-986X',
        'Yayıncı / kurum': 'BDU',
        'Alan (AAK)': 'Tarix, Sənətşünaslıq və memarlıq',
        'Web sitesi': 'https://example.org/',
        Platform: 'OJS 3.4 (UNEC)',
        'Crossref DOI öneki': '10.36719',
        'Toplama yöntemi (öneri)': 'Otomatik (Crossref/OpenAlex)',
      }),
    );
    expect(buildSources(sheets, [])).toEqual({
      issues: [],
      sources: [
        {
          id: 'elmi-eser',
          type: 'journal',
          nameOriginal: 'Elmi əsər',
          nameLatin: null,
          publisher: 'BDU',
          country: 'AZ',
          issns: ['2663-4619', '2708-986X'],
          doiPrefix: '10.36719',
          openalexSourceId: null,
          homepageUrl: 'https://example.org/',
          platform: 'ojs',
          oaiEndpoint: null,
          aakRecognized: true,
          aakFields: ['Tarix', 'Sənətşünaslıq və memarlıq'],
          harvestMethod: 'openalex_crossref',
          active: true,
          notes: null,
        },
      ],
    });
  });

  it('makes ids from the Latin name and numbers collisions', () => {
    const { sources } = buildSources(
      az(
        row({
          'Ad (orijinal)': 'Экоэнергетика',
          'Ad (Latin/İngilizce, OpenAlex)': 'Ekoènergetika',
        }),
        row({ 'Ad (orijinal)': 'Elmi əsərlər', 'Yayıncı / kurum': 'A' }),
        row({ 'Ad (orijinal)': 'Elmi əsərlər', 'Yayıncı / kurum': 'B' }),
        row({ 'Ad (orijinal)': 'Elmi əsərlər', 'Yayıncı / kurum': 'C' }),
      ),
      [],
    );
    expect(ids(sources)).toEqual([
      'ekoenergetika',
      'elmi-eserler',
      'elmi-eserler-2',
      'elmi-eserler-3',
    ]);
  });

  it('keeps ids by ISSN when names change, rows move and new ones appear', () => {
    const a = { 'Ad (orijinal)': 'Elmi əsərlər', 'ISSN / eISSN': '2663-4619' };
    const b = { 'Ad (orijinal)': 'Elmi əsərlər', 'ISSN / eISSN': '3006-1342' };
    const first = buildSources(az(row(a), row(b)), []).sources;
    expect(ids(first)).toEqual(['elmi-eserler', 'elmi-eserler-2']);

    const second = buildSources(
      az(
        row({ 'Ad (orijinal)': 'Elmi əsərlər', 'ISSN / eISSN': '3006-1318' }),
        row({ ...b, 'Ad (orijinal)': 'Yeni ad', 'ISSN / eISSN': '2708-986X, 3006-1342' }),
        row(a),
      ),
      first,
    ).sources;
    expect(ids(second)).toEqual(['elmi-eserler-3', 'elmi-eserler-2', 'elmi-eserler']);
    expect(second[1]?.nameOriginal).toBe('Yeni ad');
  });

  it('keeps the id of a row without ISSN by name and publisher, also once it gets an ISSN', () => {
    const journal = { 'Ad (orijinal)': 'Dil və ədəbiyyat', 'Yayıncı / kurum': 'BDU' };
    const first = buildSources(az(row(journal)), []).sources.map((source) => ({
      ...source,
      id: 'published-id',
    }));
    expect(ids(buildSources(az(row(journal)), first).sources)).toEqual(['published-id']);
    const withIssn = az(row({ ...journal, 'ISSN / eISSN': '3006-1342' }));
    expect(ids(buildSources(withIssn, first).sources)).toEqual(['published-id']);
  });

  it('does not match a different ISSN by name, and keeps CSV rows the inventory lacks', () => {
    const journal = { 'Ad (orijinal)': 'Xəbərlər', 'ISSN / eISSN': '3006-1342' };
    const first = buildSources(az(row(journal)), []).sources;
    const { sources, issues } = buildSources(
      az(row({ ...journal, 'ISSN / eISSN': '3006-1318' })),
      first,
    );
    expect(ids(sources)).toEqual(['xeberler-2', 'xeberler']);
    expect(issues).toMatchObject([{ type: 'csv_row_not_in_inventory', id: 'xeberler' }]);
  });

  it('keeps values that only the CSV has', () => {
    const sheets = az(row({ 'Ad (orijinal)': 'Dil', 'ISSN / eISSN': '3006-1342' }));
    const csvOnly = {
      openalexSourceId: 'S1',
      oaiEndpoint: 'https://example.org/oai',
      active: false,
    };
    const existing = buildSources(sheets, []).sources.map((source) => ({ ...source, ...csvOnly }));
    expect(buildSources(sheets, existing).sources).toEqual(existing);
  });

  it('reports values it cannot map and does not guess', () => {
    const sheets = az(
      row({
        'Ad (orijinal)': 'Dil',
        'ISSN / eISSN': '2663-4618, 1234',
        Platform: 'WordPress',
        'Crossref DOI öneki': 'DOI var (önek doğrulanmadı)',
        'AAK tanıyor mu': 'Bəlkə',
        'Toplama yöntemi (öneri)': 'OpenAlex üzerinden kısmi',
        Not: 'başqa qeyd',
      }),
    );
    expect(issueTypes(sheets)).toEqual([
      'invalid_issn',
      'invalid_issn',
      'unmapped_harvest_method',
      'unmapped_platform',
      'unverified_doi_prefix',
      'unmapped_aak_value',
      'unmapped_note',
    ]);
    const [source] = buildSources(sheets, []).sources;
    expect(source).toMatchObject({ issns: [], doiPrefix: null, platform: 'unknown' });
    expect(source?.notes).toContain('2663-4618');
  });

  it('reads the country of foreign rows from the note', () => {
    const rows = [
      HEADER,
      row({ 'Ad (orijinal)': 'A', Not: 'Ülke: TR' }),
      row({ 'Ad (orijinal)': 'B', Not: 'Ülke: ?' }),
    ];
    const { sources, issues } = buildSources([{ name: 'Foreign', country: null, rows }], []);
    expect(sources.map((source) => source.country)).toEqual(['TR', null]);
    expect(issues).toMatchObject([{ type: 'unknown_country', location: 'Foreign, row 3' }]);
  });

  it('reports a shared ISSN on both rows', () => {
    const types = issueTypes(
      az(
        row({ 'Ad (orijinal)': 'A', 'ISSN / eISSN': '3006-1342' }),
        row({ 'Ad (orijinal)': 'B', 'ISSN / eISSN': '3006-1342' }),
      ),
    );
    expect(types).toEqual(['shared_issn', 'shared_issn']);
  });

  it('fails when a column is missing', () => {
    expect(() => buildSources([{ name: 'X', country: 'AZ', rows: [['Ad']] }], [])).toThrow(
      'has no column "Ad (orijinal)"',
    );
  });
});

describe('the real inventory', () => {
  let sheets: Sheet[];
  let first: SourceInput[];

  beforeAll(async () => {
    sheets = await readInventory();
    first = buildSources(sheets, []).sources;
  });

  it('gives 258 + 26 sources, 191 of them for OpenAlex and Crossref with an ISSN', () => {
    expect(first).toHaveLength(284);
    expect(first.filter((source) => source.country === 'AZ')).toHaveLength(258);
    const automatic = first.filter((source) => source.harvestMethod === 'openalex_crossref');
    expect(automatic).toHaveLength(191);
    expect(automatic.filter((source) => source.issns.length === 0)).toEqual([]);
    expect(new Set(ids(first)).size).toBe(284);
  });

  it('gives the same result on a second run through the CSV', () => {
    const csv = formatSourcesCsv(first);
    const existing = parseSourcesCsv(csv);
    expect(existing).toEqual(first);
    expect(formatSourcesCsv(buildSources(sheets, existing).sources)).toBe(csv);
  });

  it('keeps every id when the sheet order is reversed', () => {
    const reversed = sheets.map((sheet) => {
      const [header = [], ...rows] = sheet.rows;
      return { ...sheet, rows: [header, ...rows.reverse()] };
    });
    const byName = (sources: SourceInput[]) =>
      sources.map((source) => `${source.id} ${source.nameOriginal} ${source.publisher}`).sort();
    expect(byName(buildSources(reversed, first).sources)).toEqual(byName(first));
  });

  it('flags the two "Xəbərlər məcmuəsi." rows and keeps both', () => {
    const rows = first.filter((source) =>
      source.issns.some((issn) => ['3006-1342', '3006-1318'].includes(issn)),
    );
    expect(rows).toHaveLength(2);
    for (const source of rows) expect(source.notes).toContain('Possible duplicate');
  });
});
