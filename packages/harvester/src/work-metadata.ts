import {
  invertedIndexToText,
  isoDate,
  jatsToText,
  normalizeDoi,
  parseDateParts,
} from '@azerbaycan-scholar/normalize';
import type { Store } from '@azerbaycan-scholar/store';
import { z } from 'zod';

/** What OpenAlex and Crossref together say about one work, as far as language needs it. */
export interface WorkMetadata {
  /** The normalized DOI, or "openalex:W1" without one. */
  key: string;
  sourceId: string;
  title: string | null;
  otherTitles: string[];
  abstract: string | null;
  /** Registered address of the landing page. The DOI resolver when no address is known. */
  url: string | null;
  /** False for records of whole journals, volumes and issues, and for records without a title. */
  isArticle: boolean;
}

export interface HarvestedAuthor {
  name: string;
  given: string | null;
  family: string | null;
  orcid: string | null;
  affiliation: string | null;
}

/** Everything the harvest records of one DOI (or of one OpenAlex work without DOI) state. */
export interface HarvestedWork extends WorkMetadata {
  /** The record a language decision refers to. */
  recordId: string;
  doi: string | null;
  /** The DOI as registered. A few end in a punctuation mark that `doi` lacks. */
  rawDoi: string | null;
  openalexId: string | null;
  /** When Crossref first registered the DOI; null when only OpenAlex knows the work. */
  registeredAt: string | null;
  subtitles: string[];
  /** Crossref first. */
  abstracts: { text: string; source: 'crossref' | 'openalex' }[];
  /** Addresses of the work itself, Crossref first, without the DOI resolver. */
  urls: string[];
  openalexAuthors: HarvestedAuthor[];
  crossrefAuthors: HarvestedAuthor[];
  dateReceived: string | null;
  dateAccepted: string | null;
  datePublishedOnline: string | null;
  datePublishedPrint: string | null;
  pubYear: number | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  articleNumber: string | null;
  license: string | null;
  type: string;
}

const text = z.string().nullish();
const dateParts = z
  .object({ 'date-parts': z.array(z.array(z.number().nullable())).optional() })
  .nullish();

const openalexSchema = z.object({
  id: z.string(),
  doi: text,
  title: text,
  alternate_titles: z.array(z.string()).nullish(),
  abstract_inverted_index: z.record(z.string(), z.array(z.number())).nullish(),
  type: text,
  publication_year: z.number().int().nullish(),
  biblio: z.object({ volume: text, issue: text, first_page: text, last_page: text }).nullish(),
  primary_location: z.object({ landing_page_url: text, license: text }).nullish(),
  authorships: z
    .array(
      z.object({
        raw_author_name: text,
        raw_orcid: text,
        raw_affiliation_strings: z.array(z.string()).nullish(),
        author: z.object({ display_name: text }).nullish(),
      }),
    )
    .nullish(),
});

const crossrefSchema = z.object({
  DOI: z.string(),
  type: text,
  title: z.array(z.string()).nullish(),
  'original-title': z.array(z.string()).nullish(),
  subtitle: z.array(z.string()).nullish(),
  abstract: text,
  resource: z.object({ primary: z.object({ URL: text }).nullish() }).nullish(),
  created: z.object({ 'date-time': text }).nullish(),
  issued: dateParts,
  accepted: dateParts,
  'published-online': dateParts,
  'published-print': dateParts,
  assertion: z.array(z.object({ name: text, value: z.unknown() })).nullish(),
  volume: text,
  issue: text,
  page: text,
  'article-number': text,
  license: z.array(z.object({ URL: text })).nullish(),
  author: z
    .array(
      z.object({
        given: text,
        family: text,
        name: text,
        ORCID: text,
        affiliation: z.array(z.object({ name: text })).nullish(),
      }),
    )
    .nullish(),
});

const CONTAINER_TYPES = new Set(['journal', 'journal-volume', 'journal-issue', 'book-series']);

/** Plain text on one line, or null when nothing is left. */
function line(value: string | null | undefined): string | null {
  // Twice, because some titles hold escaped tags: "&lt;b&gt;".
  const text = jatsToText(jatsToText(value ?? ''));
  return text.replace(/\s+/g, ' ').trim() || null;
}

function orcidOf(value: string | null | undefined): string | null {
  return /\d{4}-\d{4}-\d{4}-\d{3}[\dX]/.exec(value?.toUpperCase() ?? '')?.[0] ?? null;
}

/** Azerbaijan Science Center registers itself as an author of the articles it publishes. */
const PUBLISHER = /azerbaijan science cent|azerbaycan elm merkezi/i;
const ORGANIZATION =
  /universit|institut|akademi|academy|mərkəz|merkez|\bcent(?:er|re)\b|центр|университет|институт|академия|nazirliy/iu;

/** Leaves out organizations among the authors, but keeps one that is the only author. */
export function withoutOrganizations(authors: HarvestedAuthor[]): HarvestedAuthor[] {
  const others = authors.filter(({ name }) => !PUBLISHER.test(name));
  const people = others.filter(({ name }) => !ORGANIZATION.test(name));
  return people.length > 0 ? people : others;
}

function joined(values: (string | null | undefined)[]): string | null {
  return [...new Set(values.map(line).filter((value) => value !== null))].join('; ') || null;
}

function dateOf(value: Parameters<typeof parseDateParts>[0]): string | null {
  const date = parseDateParts(value);
  return date && isoDate(date);
}

/** A date written as ISO text in an assertion. Other formats are not interpreted. */
function assertedDate(value: unknown): string | null {
  const parts = /^(\d{4})(?:-(\d\d))?(?:-(\d\d))?$/.exec(typeof value === 'string' ? value : '');
  if (!parts) return null;
  return dateOf({ 'date-parts': [parts.slice(1).filter(Boolean).map(Number)] });
}

function addTitles(work: WorkMetadata, titles: (string | null | undefined)[]): void {
  for (const title of titles.map(line)) {
    const known = [work.title, ...work.otherTitles].some(
      (other) => other?.toLowerCase() === title?.toLowerCase(),
    );
    if (title === null || known) continue;
    if (work.title === null) work.title = title;
    else work.otherTitles.push(title);
  }
}

function addAbstract(work: HarvestedWork, source: 'crossref' | 'openalex', value: string): void {
  if (value === '') return;
  const known = work.abstracts.some((other) => other.source === source);
  if (known) return;
  if (source === 'crossref') work.abstracts.unshift({ text: value, source });
  else work.abstracts.push({ text: value, source });
  work.abstract = work.abstracts[0]?.text.replace(/\s+/g, ' ') ?? null;
}

function addUrl(work: HarvestedWork, source: 'crossref' | 'openalex', url: string): void {
  if (!/^https?:\/\//i.test(url) || /^https?:\/\/(?:dx\.)?doi\.org\//i.test(url)) return;
  if (source === 'crossref') work.urls.unshift(url);
  else work.urls.push(url);
  work.url = work.urls[0] ?? work.url;
}

function addOpenalex(work: HarvestedWork, record: z.output<typeof openalexSchema>): void {
  const biblio = record.biblio;
  addTitles(work, [record.title, ...(record.alternate_titles ?? [])]);
  addAbstract(work, 'openalex', invertedIndexToText(record.abstract_inverted_index));
  addUrl(work, 'openalex', record.primary_location?.landing_page_url ?? '');
  if (record.type === 'paratext') work.isArticle = false;
  work.openalexId ??= record.id.split('/').at(-1) ?? null;
  work.pubYear ??= record.publication_year ?? null;
  work.volume ??= line(biblio?.volume);
  work.issue ??= line(biblio?.issue);
  const first = line(biblio?.first_page);
  const last = line(biblio?.last_page);
  work.pages ??= first && last && first !== last ? `${first}-${last}` : first;
  work.license ??= record.primary_location?.license ?? null;
  work.type = record.type ?? work.type;
  if (work.openalexAuthors.length === 0) {
    // `author.orcid` is OpenAlex's guess who the author is, so only the ORCID of the paper counts.
    const authors = (record.authorships ?? []).flatMap((author) => {
      const name = line(author.raw_author_name) ?? line(author.author?.display_name);
      return name
        ? {
            name,
            given: null,
            family: null,
            orcid: orcidOf(author.raw_orcid),
            affiliation: joined(author.raw_affiliation_strings ?? []),
          }
        : [];
    });
    work.openalexAuthors = withoutOrganizations(authors);
  }
}

function addCrossref(work: HarvestedWork, record: z.output<typeof crossrefSchema>): void {
  const asserted = (name: string) =>
    assertedDate(record.assertion?.find((assertion) => assertion.name === name)?.value);
  addTitles(work, [...(record.title ?? []), ...(record['original-title'] ?? [])]);
  work.subtitles.push(...(record.subtitle ?? []).map(line).filter((value) => value !== null));
  addAbstract(work, 'crossref', jatsToText(record.abstract ?? ''));
  addUrl(work, 'crossref', record.resource?.primary?.URL ?? '');
  if (CONTAINER_TYPES.has(record.type ?? '')) work.isArticle = false;
  work.registeredAt ??= record.created?.['date-time'] ?? '9999';
  // Crossref has the dates and page numbers the publisher registered, so it goes first here.
  work.pubYear = parseDateParts(record.issued)?.year ?? work.pubYear;
  work.dateReceived ??= asserted('received');
  work.dateAccepted ??= dateOf(record.accepted) ?? asserted('accepted');
  work.datePublishedOnline ??= dateOf(record['published-online']);
  work.datePublishedPrint ??= dateOf(record['published-print']);
  work.volume = line(record.volume) ?? work.volume;
  work.issue = line(record.issue) ?? work.issue;
  work.pages = line(record.page) ?? work.pages;
  work.articleNumber ??= line(record['article-number']);
  work.license = record.license?.[0]?.URL ?? work.license;
  work.type = record.type === 'journal-article' ? 'article' : (record.type ?? work.type);
  if (work.crossrefAuthors.length === 0) {
    const authors = (record.author ?? []).flatMap((author) => {
      const given = line(author.given);
      const family = line(author.family);
      const name = [given, family].filter(Boolean).join(' ') || line(author.name);
      const affiliation = joined((author.affiliation ?? []).map((place) => place.name));
      return name ? { name, given, family, orcid: orcidOf(author.ORCID), affiliation } : [];
    });
    work.crossrefAuthors = withoutOrganizations(authors);
  }
}

/** Reads the harvested works of all sources or of one, joined by DOI. */
export async function readWorkMetadata(
  store: Store,
  sourceId?: string,
): Promise<Map<string, HarvestedWork>> {
  const works = new Map<string, HarvestedWork>();
  const workOf = (key: string, doi: string | null, rawDoi: string | null, record: string[]) => {
    const [recordId = '', recordSource = ''] = record;
    let work = works.get(key);
    if (!work) {
      work = {
        key,
        recordId,
        sourceId: recordSource,
        doi,
        rawDoi,
        openalexId: null,
        registeredAt: null,
        title: null,
        otherTitles: [],
        subtitles: [],
        abstract: null,
        abstracts: [],
        url: rawDoi && doiUrl(rawDoi),
        urls: [],
        openalexAuthors: [],
        crossrefAuthors: [],
        dateReceived: null,
        dateAccepted: null,
        datePublishedOnline: null,
        datePublishedPrint: null,
        pubYear: null,
        volume: null,
        issue: null,
        pages: null,
        articleNumber: null,
        license: null,
        type: 'article',
        isArticle: true,
      };
      works.set(key, work);
    }
    return work;
  };

  // OpenAlex first: its title comes first by the merge rules.
  for (const sourceApi of ['openalex', 'crossref'] as const) {
    let afterId: string | undefined;
    for (;;) {
      const records = await store.listHarvestRecords({ sourceId, sourceApi, afterId, limit: 1000 });
      for (const { id, sourceId: recordSource, payload } of records) {
        if (sourceApi === 'openalex') {
          const record = openalexSchema.parse(payload);
          const doi = normalizeDoi(record.doi ?? '');
          const rawDoi = doi && registeredDoi(record.doi ?? '');
          addOpenalex(workOf(doi ?? id, doi, rawDoi, [id, recordSource]), record);
        } else {
          const record = crossrefSchema.parse(payload);
          const doi = normalizeDoi(record.DOI);
          const work = workOf(doi ?? record.DOI, doi, record.DOI, [id, recordSource]);
          // Registered both with and without a final mark: the clean one is as good a link.
          if (work.registeredAt === null || record.DOI === doi) work.rawDoi = record.DOI;
          addCrossref(work, record);
        }
      }
      if (records.length < 1000) break;
      afterId = records.at(-1)?.id;
    }
  }
  for (const work of works.values()) if (work.title === null) work.isArticle = false;
  return works;
}

/** The DOI in a resolver address, with any final punctuation mark. */
function registeredDoi(url: string): string {
  const doi = url.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  try {
    return decodeURIComponent(doi);
  } catch {
    return doi;
  }
}

/** The resolver address of a DOI as registered, which may hold characters a URL cannot. */
export function doiUrl(rawDoi: string): string {
  return `https://doi.org/${encodeURIComponent(rawDoi).replaceAll('%2F', '/').replaceAll('%3A', ':')}`;
}
