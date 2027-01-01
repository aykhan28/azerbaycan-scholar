import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Work } from '@azerbaycan-scholar/store';
import * as pagefindNode from 'pagefind';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildSearchVariants,
  paginateResults,
  runVariantSearch,
  withBasePath,
  type PagefindApi,
} from './search.ts';
import { abstractPreview, spellingVariants } from './work-metadata.ts';

function workFixture(overrides: Partial<Work> & { id: string; title: string }): Work {
  return {
    doi: null,
    doiAlt: [],
    openalexId: null,
    sourceId: 'src-1',
    titleAlt: [],
    abstract: null,
    abstractAlt: [],
    abstractSource: null,
    language: 'az',
    languageConfidence: 0.99,
    languageSource: 'detector',
    dateReceived: null,
    dateAccepted: null,
    datePublishedOnline: null,
    datePublishedPrint: null,
    pubYear: 2024,
    volume: null,
    issue: null,
    pages: null,
    articleNumber: null,
    landingUrl: 'https://example.az/work',
    license: null,
    keywords: [],
    type: 'article',
    authors: [],
    suppressed: false,
    suppressedReason: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function escapeAttr(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
}

function renderFixtureHtml(work: Work, sourceName: string, aakFields: string[]): string {
  const preview = abstractPreview(work);
  const authors = work.authors.map(({ name }) => name).join('; ');
  return `<html lang="az"><body><article data-pagefind-body>
    <h1 lang="az" data-pagefind-weight="10" data-pagefind-meta="title">${work.title}</h1>
    ${work.titleAlt.length > 0 ? `<div data-pagefind-weight="0.5">${work.titleAlt.map((t) => `<p>${t.text}</p>`).join('')}</div>` : ''}
    ${work.authors.length > 0 ? `<ul data-pagefind-weight="5">${work.authors.map((a) => `<li>${a.name}</li>`).join('')}</ul>` : ''}
    <p><a data-pagefind-meta="source" data-pagefind-filter="source" href="/sources/${work.sourceId}/">${sourceName}</a></p>
    ${authors ? `<span hidden data-pagefind-meta="authors:${escapeAttr(authors)}"></span>` : ''}
    ${work.pubYear ? `<span hidden data-pagefind-meta="year:${work.pubYear}" data-pagefind-filter="year:${work.pubYear}" data-pagefind-sort="year:${work.pubYear}"></span>` : '<span hidden data-pagefind-sort="year:0"></span>'}
    <span hidden data-pagefind-meta="type:${escapeAttr(work.type)}" data-pagefind-filter="type:${escapeAttr(work.type)}"></span>
    ${aakFields.map((f) => `<span hidden data-pagefind-filter="aak_field:${escapeAttr(f)}"></span>`).join('')}
    ${preview ? `<span hidden data-pagefind-meta="abstract:${escapeAttr(preview)}"></span>` : ''}
    ${work.abstract ? `<div lang="az" data-pagefind-weight="1"><p>${work.abstract}</p></div>` : ''}
    ${work.abstractAlt.length > 0 ? `<div data-pagefind-weight="0.5">${work.abstractAlt.map((a) => `<div lang="${a.lang}"><p>${a.text}</p></div>`).join('')}</div>` : ''}
    <div hidden data-pagefind-weight="0.2">${spellingVariants(work)}</div>
  </article></body></html>`;
}

describe('search helpers', () => {
  it('generates Azerbaijani-aware variants including İ→i and phonetic nameKey', () => {
    const variants = buildSearchVariants('İqtisadiyyat');
    expect(variants.map((v) => v.text)).toContain('iqtisadiyyat');

    for (const term of ['Məmmədov', 'Mamedov', 'Мамедов', 'mammadov']) {
      expect(buildSearchVariants(term).map((v) => v.text)).toContain('mamadov');
    }
  });

  it('prefixes basePath safely without doubling it', () => {
    expect(withBasePath('/works/abc/', '/azerbaycan-scholar')).toBe(
      '/azerbaycan-scholar/works/abc/',
    );
    expect(withBasePath('/azerbaycan-scholar/works/abc/', '/azerbaycan-scholar')).toBe(
      '/azerbaycan-scholar/works/abc/',
    );
    expect(withBasePath('/works/abc/', '')).toBe('/works/abc/');
  });

  it('paginates cleanly and clamps out-of-range page numbers', () => {
    const items = Array.from({ length: 45 }, (_, i) => i + 1);
    expect(paginateResults(items, 1, 20)).toEqual({
      slice: items.slice(0, 20),
      page: 1,
      totalPages: 3,
    });
    expect(paginateResults(items, 3, 20)).toEqual({
      slice: items.slice(40, 45),
      page: 3,
      totalPages: 3,
    });
    expect(paginateResults(items, 99, 20).page).toBe(3);
  });

  it('builds a clean abstract preview truncated on word boundaries', () => {
    const longText = 'Azərbaycan iqtisadiyyatında innovasiya '.repeat(12).trim();
    const preview = abstractPreview({ abstract: longText, abstractAlt: [] }, 80);
    expect(preview.length).toBeLessThanOrEqual(80);
    expect(preview.endsWith('…')).toBe(true);
  });

  it('retains strong references to original Pagefind stubs so Web Worker GC cannot invalidate pagination', async () => {
    const originalStub = {
      id: 'az_1',
      score: 1,
      data: async () => ({
        url: '/works/w1/',
        excerpt: '',
        meta: { title: 'Test' },
        filters: {},
      }),
    };
    const mockApi: PagefindApi = {
      init: async () => {},
      filters: async () => ({}),
      search: async () => ({ results: [originalStub], filters: {} }),
    };

    const { results } = await runVariantSearch(mockApi, { queryText: 'Məmmədov' });
    expect(results).toHaveLength(1);
    expect(results[0]!.sourceStub).toBe(originalStub);
  });
});

describe('Pagefind variant search integration', () => {
  let indexDir = '';
  let pf: PagefindApi;
  let savedFetch: typeof globalThis.fetch;
  let savedWindow: unknown;
  let savedDocument: unknown;

  const author = (name: string) => ({
    name,
    nameRaw: name,
    nameSplit: false,
    given: null,
    family: null,
    nameLatin: null,
    orcid: null,
    affiliationRaw: null,
  });

  const fixtureWorks: { work: Work; source: string; aakFields: string[] }[] = [
    {
      work: workFixture({
        id: 'w-az-1',
        title: 'Kəskin B virus hepatitli xəstələrdə immunoloji göstəricilər',
        pubYear: 2023,
        authors: [author('Vüqar Məmmədov')],
        abstract:
          'Məqalədə kəskin B virus hepatitli xəstələrdə humoral immunitet göstəriciləri təhlil edilmişdir.',
        abstractAlt: [
          {
            lang: 'en',
            text: 'This study investigates humoral immunity markers in patients with acute hepatitis B and polyarteritis nodosa.',
          },
        ],
      }),
      source: 'Azərbaycan Tibb Jurnalı',
      aakFields: ['Tibb elmləri'],
    },
    {
      work: workFixture({
        id: 'w-az-2',
        title: 'Böyük verilənlər əsasında regional iqtisadiyyatın modelləşdirilməsi',
        pubYear: 2025,
        authors: [author('Вугар Мамедов')],
        abstract:
          'Tədqiqatda qeyri-neft sektorunun rəqəmsal transformasiyası və regional inkişaf göstəriciləri öyrənilir.',
      }),
      source: 'İqtisadiyyat Jurnalı',
      aakFields: ['İqtisad elmləri'],
    },
    {
      work: workFixture({
        id: 'w-az-3',
        title: 'Şəki ipəkçilik ənənələrinin tarixi inkişaf mərhələləri',
        pubYear: 2021,
        type: 'conference-paper',
        authors: [author('V. Mamedov'), author('Aynur Əliyeva')],
        abstract:
          'Məqalədə Şəkidə ipək istehsalının tarixi və mədəni əhəmiyyəti sənətşünaslıq baxımından araşdırılır.',
      }),
      source: 'Tarix və Mədəniyyət',
      aakFields: ['Tarix'],
    },
  ];

  beforeAll(async () => {
    indexDir = mkdtempSync(join(tmpdir(), 'pagefind-test-'));
    const { index } = await pagefindNode.createIndex();
    if (!index) throw new Error('Failed to create Pagefind index');

    for (const { work, source, aakFields } of fixtureWorks) {
      await index.addHTMLFile({
        url: `/works/${work.id}/`,
        content: renderFixtureHtml(work, source, aakFields),
      });
    }
    const { errors } = await index.writeFiles({ outputPath: indexDir });
    await pagefindNode.close();
    if (errors.length > 0) throw new Error(errors.join('; '));

    savedFetch = globalThis.fetch;
    savedWindow = (globalThis as Record<string, unknown>).window;
    savedDocument = (globalThis as Record<string, unknown>).document;

    (globalThis as Record<string, unknown>).window = {
      location: { origin: 'http://local.test', pathname: '/search/' },
    };
    (globalThis as Record<string, unknown>).document = {
      currentScript: null,
      querySelector: () => ({ getAttribute: () => 'az' }),
    };
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const rel = url.replace(/^.*\/pagefind\//, '').split('?')[0] ?? '';
      const bytes = readFileSync(join(indexDir, rel));
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () =>
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        json: async () => JSON.parse(bytes.toString('utf8')),
        text: async () => bytes.toString('utf8'),
      } as unknown as Response;
    }) as typeof globalThis.fetch;

    pf = (await import(join(indexDir, 'pagefind.js'))) as PagefindApi;
    if (pf.options) await pf.options({ basePath: '/pagefind/' });
    await pf.init();
  });

  afterAll(() => {
    globalThis.fetch = savedFetch;
    (globalThis as Record<string, unknown>).window = savedWindow;
    (globalThis as Record<string, unknown>).document = savedDocument;
    if (indexDir) rmSync(indexDir, { recursive: true, force: true });
  });

  it('returns the same author works for Məmmədov, Mamedov, Мамедов and mammadov', async () => {
    const queries = ['Məmmədov', 'Mamedov', 'Мамедов', 'mammadov'];
    const resultSets: string[][] = [];

    for (const term of queries) {
      const { results } = await runVariantSearch(pf, { queryText: term });
      const items = await Promise.all(results.map((r) => r.data()));
      resultSets.push(items.map((item) => item!.url).sort());
    }

    const expected = ['/works/w-az-1/', '/works/w-az-2/', '/works/w-az-3/'];
    for (const urls of resultSets) {
      expect(urls).toEqual(expected);
    }
  });

  it('finds an Azerbaijani work through its English translated abstract', async () => {
    const { results } = await runVariantSearch(pf, { queryText: 'polyarteritis nodosa' });
    expect(results).toHaveLength(1);
    const data = await results[0]!.data();
    expect(data).not.toBeNull();
    expect(data!.url).toBe('/works/w-az-1/');
    expect(data!.meta.title).toBe('Kəskin B virus hepatitli xəstələrdə immunoloji göstəricilər');
    expect(data!.meta.abstract).not.toContain('mamadov');
  });

  it('supports filtering by year, source, AAK field, and type, and sorting by year', async () => {
    const byField = await runVariantSearch(pf, {
      queryText: 'Məmmədov',
      filters: { aak_field: 'Tibb elmləri' },
    });
    expect(byField.results).toHaveLength(1);
    expect((await byField.results[0]!.data())!.url).toBe('/works/w-az-1/');

    const byType = await runVariantSearch(pf, {
      queryText: '',
      filters: { type: 'conference-paper' },
    });
    expect(byType.results).toHaveLength(1);
    expect((await byType.results[0]!.data())!.url).toBe('/works/w-az-3/');

    const newestFirst = await runVariantSearch(pf, {
      queryText: 'Məmmədov',
      sort: 'year-desc',
    });
    const yearsDesc = await Promise.all(
      newestFirst.results.map(async (r) => (await r.data())!.meta.year),
    );
    expect(yearsDesc).toEqual(['2025', '2023', '2021']);

    const oldestFirst = await runVariantSearch(pf, {
      queryText: 'Məmmədov',
      sort: 'year-asc',
    });
    const yearsAsc = await Promise.all(
      oldestFirst.results.map(async (r) => (await r.data())!.meta.year),
    );
    expect(yearsAsc).toEqual(['2021', '2023', '2025']);
  });
});
