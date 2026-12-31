import { invertedIndexToText, jatsToText, normalizeDoi } from '@azerbaycan-scholar/normalize';
import type { Store } from '@azerbaycan-scholar/store';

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
  isArticle: boolean;
}

interface OpenAlexWork {
  doi?: string | null;
  title?: string | null;
  alternate_titles?: string[] | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  type?: string | null;
  primary_location?: { landing_page_url?: string | null } | null;
}

interface CrossrefWork {
  title?: string[];
  'original-title'?: string[];
  abstract?: string;
  type?: string;
  resource?: { primary?: { URL?: string } };
}

const clean = (text: string | null | undefined) =>
  jatsToText(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();

function addTitles(work: WorkMetadata, titles: (string | null | undefined)[]): void {
  for (const title of titles.map(clean)) {
    const known = [work.title, ...work.otherTitles].some(
      (other) => other?.toLowerCase() === title.toLowerCase(),
    );
    if (title === '' || known) continue;
    if (work.title === null) work.title = title;
    else work.otherTitles.push(title);
  }
}

/** Reads all harvested works, one per DOI. */
export async function readWorkMetadata(store: Store): Promise<Map<string, WorkMetadata>> {
  const works = new Map<string, WorkMetadata>();
  // OpenAlex first: its title comes first by the merge rules.
  for (const sourceApi of ['openalex', 'crossref'] as const) {
    let afterId: string | undefined;
    for (;;) {
      const records = await store.listHarvestRecords({ sourceApi, afterId, limit: 1000 });
      for (const record of records) {
        const openalex = sourceApi === 'openalex' ? (record.payload as OpenAlexWork) : null;
        const crossref = sourceApi === 'crossref' ? (record.payload as CrossrefWork) : null;
        const doi = openalex
          ? normalizeDoi(openalex.doi ?? '')
          : (normalizeDoi(record.externalId) ?? record.externalId);
        const key = doi ?? record.id;
        let work = works.get(key);
        if (!work) {
          work = {
            key,
            sourceId: record.sourceId,
            title: null,
            otherTitles: [],
            abstract: null,
            url: doi ? `https://doi.org/${encodeURI(doi)}` : null,
            isArticle: true,
          };
          works.set(key, work);
        }
        if (openalex) {
          addTitles(work, [openalex.title, ...(openalex.alternate_titles ?? [])]);
          work.abstract ??= invertedIndexToText(openalex.abstract_inverted_index) || null;
          const landing = openalex.primary_location?.landing_page_url;
          if (landing && !/^https?:\/\/(?:dx\.)?doi\.org\//i.test(landing)) work.url = landing;
          if (openalex.type === 'paratext') work.isArticle = false;
        }
        if (crossref) {
          addTitles(work, [...(crossref.title ?? []), ...(crossref['original-title'] ?? [])]);
          work.abstract = clean(crossref.abstract) || work.abstract;
          work.url = crossref.resource?.primary?.URL ?? work.url;
          if (crossref.type !== 'journal-article') work.isArticle = false;
        }
      }
      if (records.length < 1000) break;
      afterId = records.at(-1)?.id;
    }
  }
  return works;
}
