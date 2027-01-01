import { readFileSync } from 'node:fs';
import type { Source, Work, WorkInput } from '@azerbaycan-scholar/store';
import { openTestStore } from '@azerbaycan-scholar/store/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import fixtures from '../test/fixtures/works.json' with { type: 'json' };
import { formatDefaultApa } from './apa-server.ts';
import { CITATION_STYLES, RUSSIAN_LOCALE } from './citation-formats.ts';
import { formatBibtex, formatRis, formatStyle, setRussianLocale } from './citations.ts';
import { formatDate, publicationDate } from './dates.ts';
import { typeLabel } from './i18n.ts';
import { findPageProblems } from './page-problems.ts';
import {
  highwireTags,
  spellingVariants,
  toCitationItem,
  toJsonLd,
  toPublicJson,
} from './work-metadata.ts';

const source = (id: string): Source => ({
  id,
  type: 'journal',
  nameOriginal: 'Elmi jurnal',
  nameLatin: null,
  publisher: null,
  country: 'AZ',
  issns: ['1234-5679'],
  doiPrefix: null,
  openalexSourceId: null,
  homepageUrl: null,
  platform: 'unknown',
  oaiEndpoint: null,
  aakRecognized: false,
  aakFields: [],
  harvestMethod: 'openalex_crossref',
  active: true,
  notes: null,
  lastHarvestedAt: null,
});

const csl = (file: string) => readFileSync(new URL(`../csl/${file}`, import.meta.url), 'utf8');

const cases: Record<string, { work: Work; source: Source }> = {};
beforeAll(async () => {
  setRussianLocale(csl(RUSSIAN_LOCALE));
  const store = openTestStore();
  const names = ['Cyrillic authors', 'translated title', 'no authors'];
  for (const [index, name] of names.entries()) {
    const input = fixtures[index] as WorkInput;
    await store.upsertSource(source(input.sourceId));
    const work = await store.getWork((await store.upsertWork(input)).id);
    if (!work) throw new Error('Fixture is not visible');
    cases[name] = { work, source: source(input.sourceId) };
  }
  await store.close();
});
const get = (name: string) => cases[name] as { work: Work; source: Source };

describe.each(['Cyrillic authors', 'translated title', 'no authors'])('citation, %s', (name) => {
  it.each(CITATION_STYLES)('formats $label', (style) => {
    const { work, source } = get(name);
    expect(formatStyle(toCitationItem(work, source), style, csl(style.file))).toMatchSnapshot();
  });

  it('formats BibTeX', () => {
    const { work, source } = get(name);
    expect(formatBibtex(toCitationItem(work, source))).toMatchSnapshot();
  });

  it('formats RIS', () => {
    const { work, source } = get(name);
    expect(formatRis(toCitationItem(work, source))).toMatchSnapshot();
  });

  it('pre-renders default APA identically to the client CSL formatter', () => {
    const { work, source } = get(name);
    const item = toCitationItem(work, source);
    expect(formatDefaultApa(item)).toBe(formatStyle(item, CITATION_STYLES[0]!, csl('apa.csl')));
  });
});

describe('work metadata', () => {
  it('has Highwire tags without a link to a file', () => {
    const { work, source } = get('Cyrillic authors');
    const tags = highwireTags(work, source);
    expect(tags).toMatchObject({
      citation_title: work.title,
      citation_author: work.authors.map(({ name }) => name),
      citation_journal_title: 'Elmi jurnal',
    });
    expect(tags).not.toHaveProperty('citation_pdf_url');
    const none = get('no authors');
    expect(highwireTags(none.work, none.source)).not.toHaveProperty('citation_author');
  });

  it('describes the article as JSON-LD', () => {
    const { work, source } = get('translated title');
    expect(toJsonLd(work, source, 'https://site.example/works/x/')).toMatchObject({
      '@type': 'ScholarlyArticle',
      name: work.title,
      url: 'https://site.example/works/x/',
    });
  });

  it('publishes no internal fields', () => {
    const { work, source } = get('translated title');
    const json = JSON.stringify(toPublicJson(work, source));
    expect(json).not.toMatch(/suppressed|languageConfidence|nameRaw|createdAt/);
  });

  it('adds other spellings that are not on the page', () => {
    const { work } = get('Cyrillic authors');
    const words = spellingVariants({
      ...work,
      title: 'İqtisadiyyat',
      authors: work.authors.slice(0, 1).map((author) => ({ ...author, name: 'Rəşad Məmmədov' })),
    }).split(' ');
    expect(words).toEqual(expect.arrayContaining(['mammadov', 'memmedov', 'iqtisadiyyat']));
    expect(words).not.toContain('Məmmədov');
  });
});

describe('dates and types', () => {
  it('shows a date as exactly as it is known', () => {
    expect(formatDate('2024-05-03', 'az')).toBe('3 may 2024');
    expect(formatDate('2024-05', 'az')).toBe('may 2024');
    expect(formatDate('2024', 'az')).toBe('2024');
  });

  it('falls back to the year for the citation', () => {
    const none = { datePublishedOnline: null, datePublishedPrint: null };
    expect(publicationDate({ ...none, pubYear: 2020 })).toBe('2020');
    expect(publicationDate({ ...none, pubYear: null })).toBeNull();
  });

  it('names known and unknown types', () => {
    expect(typeLabel('proceedings-article', 'az')).toBe('Konfrans materialı');
    expect(typeLabel('something-new', 'az')).toBe('Nəşr');
  });
});

describe('findPageProblems', () => {
  it('finds files, embedded documents and links off the base path', () => {
    const html = `<a href="https://x.az/a.PDF?d=1">a</a><a href="/works/1/">b</a>
      <iframe src="https://x.az/"></iframe><embed src="b"><a href="/base/works/1/">ok</a>
      <a href="https://doi.org/10.1234/pdf.1">ok</a>`;
    expect(findPageProblems(html, '/base')).toHaveLength(4);
  });
});
