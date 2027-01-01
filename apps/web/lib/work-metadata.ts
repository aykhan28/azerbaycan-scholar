import { fixMixedScript, query, splitPersonName, toAscii } from '@azerbaycan-scholar/normalize';
import type { Source, Work, WorkAuthor } from '@azerbaycan-scholar/store';
import { publicationDate } from './dates.ts';

/** The part of CSL-JSON that the site uses. */
export interface CitationItem {
  id: string;
  type: 'article-journal' | 'paper-conference';
  language: 'az';
  title: string;
  author?: CitationName[];
  'container-title': string;
  volume?: string;
  issue?: string;
  page?: string;
  number?: string;
  issued?: { 'date-parts': number[][] };
  DOI?: string;
  URL?: string;
}

const CONFERENCE_TYPES = new Set(['proceedings-article', 'conference-paper']);

type CitationName = { given: string; family: string } | { literal: string };

/** Writes a Cyrillic initial of a Latin name ("А.S. Əliyev") with the Latin letter it looks like. */
function sameScript(given: string, family: string): string {
  if (/\p{Script=Cyrillic}/u.test(family)) return given;
  return given.replace(/\p{Script=Cyrillic}/gu, (letter) => fixMixedScript(`b${letter}`).slice(1));
}

function citationName({ name, given, family }: WorkAuthor): CitationName {
  // Some publishers register the whole name as the family name.
  const parts = given && family ? { given, family } : splitPersonName(name);
  if (!parts) return { literal: fixMixedScript(name) };
  const fixed = fixMixedScript(parts.family);
  return { given: sameScript(fixMixedScript(parts.given), fixed), family: fixed };
}

/** A label for BibTeX, such as "seferzade2024" would be, in ASCII. */
function citationKey(work: Work): string {
  const [first] = work.authors;
  const name = first && citationName(first);
  const word = name ? ('family' in name ? name.family : name.literal) : work.title;
  const start = toAscii(query(word).find(({ kind }) => kind === 'latin')?.text ?? word, 'e')
    .split(/[^a-z0-9]+/)
    .find((part) => part !== '');
  return `${start ?? 'work'}${work.pubYear ?? ''}`;
}

export function toCitationItem(work: Work, source: Source): CitationItem {
  const date = publicationDate(work);
  const optional = {
    author: work.authors.length > 0 ? work.authors.map(citationName) : undefined,
    volume: work.volume,
    issue: work.issue,
    page: work.pages,
    number: work.articleNumber,
    issued: date && { 'date-parts': [date.split('-').map(Number)] },
    DOI: work.doi,
    URL: work.doi ? null : work.landingUrl,
  };
  return {
    id: citationKey(work),
    type: CONFERENCE_TYPES.has(work.type) ? 'paper-conference' : 'article-journal',
    language: 'az',
    title: work.title,
    'container-title': source.nameOriginal,
    ...(Object.fromEntries(
      Object.entries(optional).filter(([, value]) => value !== null && value !== undefined),
    ) as Partial<CitationItem>),
  };
}

/** Highwire tags, which Google Scholar reads. There is never a `citation_pdf_url`. */
export function highwireTags(work: Work, source: Source): Record<string, string | string[]> {
  const [firstPage, lastPage]: (string | undefined)[] = work.pages?.split(/\s*[-–—]\s*/) ?? [];
  const tags: Record<string, string | string[] | null | undefined> = {
    citation_title: work.title,
    citation_author: work.authors.map(({ name }) => name),
    citation_publication_date: publicationDate(work)?.replaceAll('-', '/'),
    citation_journal_title: source.nameOriginal,
    citation_issn: source.issns[0],
    citation_volume: work.volume,
    citation_issue: work.issue,
    citation_firstpage: firstPage,
    citation_lastpage: lastPage,
    citation_doi: work.doi,
    citation_language: 'az',
  };
  return Object.fromEntries(
    Object.entries(tags).filter(([, value]) => value && value.length > 0),
  ) as Record<string, string | string[]>;
}

export function toJsonLd(work: Work, source: Source, url: string): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'ScholarlyArticle',
    name: work.title,
    headline: work.title,
    alternateName: work.titleAlt.length > 0 ? work.titleAlt.map(({ text }) => text) : undefined,
    inLanguage: 'az',
    url,
    sameAs: [work.doi && `https://doi.org/${work.doi}`, work.landingUrl].filter(
      (address, index, all) => address && all.indexOf(address) === index,
    ),
    identifier: work.doi
      ? { '@type': 'PropertyValue', propertyID: 'DOI', value: work.doi }
      : undefined,
    author: work.authors.map(({ name, orcid }) => ({
      '@type': 'Person',
      name,
      sameAs: orcid ? `https://orcid.org/${orcid}` : undefined,
    })),
    datePublished: publicationDate(work) ?? undefined,
    abstract: work.abstract ?? undefined,
    pagination: work.pages ?? undefined,
    isPartOf: {
      '@type': 'Periodical',
      name: source.nameOriginal,
      issn: source.issns.length > 0 ? source.issns : undefined,
    },
    volumeNumber: work.volume ?? undefined,
    issueNumber: work.issue ?? undefined,
  };
}

/** The public `/works/<id>.json`. Add fields freely, but do not rename or remove one. */
export function toPublicJson(work: Work, source: Source): object {
  return {
    id: work.id,
    title: work.title,
    titleTranslations: work.titleAlt,
    authors: work.authors.map(({ name, orcid }) => ({ name, orcid })),
    language: work.language,
    type: work.type,
    source: { id: source.id, name: source.nameOriginal, issns: source.issns },
    year: work.pubYear,
    volume: work.volume,
    issue: work.issue,
    pages: work.pages,
    articleNumber: work.articleNumber,
    dates: {
      received: work.dateReceived,
      accepted: work.dateAccepted,
      publishedOnline: work.datePublishedOnline,
      publishedPrint: work.datePublishedPrint,
    },
    abstract: work.abstract,
    abstractTranslations: work.abstractAlt,
    doi: work.doi,
    license: work.license,
    publisherUrl: work.landingUrl,
  };
}

/** Words that find the work in another spelling and are not on the page as such. */
export function spellingVariants(work: Work): string {
  const words = (text: string) => text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const texts = [work.title, ...work.authors.map(({ name }) => name)];
  const shown = new Set(texts.flatMap(words));
  const variants = new Set(
    texts.flatMap((text) => query(text).flatMap((variant) => words(variant.text))),
  );
  return [...variants].filter((word) => word.length > 1 && !shown.has(word)).join(' ');
}

/** First lines of the abstract for search result cards, never leaking hidden search tokens. */
export function abstractPreview(work: Pick<Work, 'abstract' | 'abstractAlt'>, max = 280): string {
  const raw = work.abstract ?? work.abstractAlt[0]?.text ?? '';
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd();
  return `${trimmed}…`;
}
