import type { WorkIdentity } from './work-id.ts';

export interface LocalizedText {
  lang: string;
  text: string;
}

export type SourceApi = 'openalex' | 'crossref' | 'oai';
/** Harvest records also hold what the landing pages of single works say. */
export type RecordOrigin = SourceApi | 'landing';

export interface Source {
  id: string;
  type: 'journal' | 'conference' | 'repository';
  nameOriginal: string;
  nameLatin: string | null;
  publisher: string | null;
  country: string | null;
  issns: string[];
  doiPrefix: string | null;
  openalexSourceId: string | null;
  homepageUrl: string | null;
  platform: 'ojs' | 'own_site' | 'unknown';
  oaiEndpoint: string | null;
  aakRecognized: boolean;
  aakFields: string[];
  /** `openalex`: in OpenAlex without DOIs, so Crossref is skipped. */
  harvestMethod: 'openalex_crossref' | 'openalex' | 'oai_pmh' | 'manual';
  active: boolean;
  lastHarvestedAt: string | null;
  notes: string | null;
}

export type SourceInput = Omit<Source, 'lastHarvestedAt'>;

export interface WorkAuthor {
  /** The name to show. */
  name: string;
  /** The text of the source, which sometimes joins several people. */
  nameRaw: string;
  /** Whether `name` was taken out of a `nameRaw` that joins several people. */
  nameSplit: boolean;
  given: string | null;
  family: string | null;
  nameLatin: string | null;
  orcid: string | null;
  affiliationRaw: string | null;
}

export interface Work extends WorkIdentity {
  id: string;
  /** Other DOIs of the same article, normalized. */
  doiAlt: string[];
  titleAlt: LocalizedText[];
  abstract: string | null;
  abstractAlt: LocalizedText[];
  abstractSource: SourceApi | null;
  language: 'az';
  languageConfidence: number | null;
  languageSource: 'detector' | 'openalex' | 'crossref' | 'manual' | 'landing';
  /** Dates are ISO: `YYYY-MM-DD`, or `YYYY-MM` or `YYYY` when no more is known. */
  dateReceived: string | null;
  dateAccepted: string | null;
  datePublishedOnline: string | null;
  datePublishedPrint: string | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  articleNumber: string | null;
  landingUrl: string | null;
  license: string | null;
  keywords: string[];
  type: string;
  /** In publication order. */
  authors: WorkAuthor[];
  suppressed: boolean;
  suppressedReason: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The id is derived by the store. Suppression has its own function, see `setWorkSuppression`. */
export type WorkInput = Omit<
  Work,
  'id' | 'language' | 'suppressed' | 'suppressedReason' | 'createdAt' | 'updatedAt'
>;

export interface UpsertWorkResult {
  id: string;
  outcome: 'inserted' | 'updated' | 'unchanged';
}

/** A work for `replaceWorks`. A reason hides it, null shows it. */
export interface WorkEntry {
  work: WorkInput;
  suppressedReason: string | null;
}

export interface ReplaceWorksResult {
  inserted: number;
  updated: number;
  unchanged: number;
  deleted: number;
}

export interface VisibilityOptions {
  /** Also return suppressed works and works without a landing URL. Default false. */
  includeHidden?: boolean;
}

export interface WorkFilter extends VisibilityOptions {
  sourceId?: string;
  yearFrom?: number;
  yearTo?: number;
}

export interface ListWorksOptions extends WorkFilter {
  limit?: number;
  offset?: number;
}

export interface HarvestRecordInput {
  sourceApi: RecordOrigin;
  externalId: string;
  sourceId: string;
  payload: unknown;
}

export interface HarvestRecord extends HarvestRecordInput {
  /** `<sourceApi>:<externalId>` */
  id: string;
  fetchedAt: string;
}

export interface ListHarvestRecordsOptions {
  sourceId?: string;
  sourceApi?: RecordOrigin;
  /** Return records after this id; pass the last id of the previous page. */
  afterId?: string;
  limit: number;
}

export interface HarvestRun {
  id: string;
  sourceId: string;
  api: SourceApi;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'succeeded' | 'failed';
  counts: Record<string, number>;
  error: string | null;
  /** The next page to fetch; null before the first page is saved and after success. */
  cursor: string | null;
}

export type HarvestRunResult =
  | { status: 'succeeded'; counts: Record<string, number> }
  | { status: 'failed'; counts: Record<string, number>; error: string };

export interface LanguageReview {
  harvestRecordId: string;
  guess: string | null;
  confidence: number | null;
  decision: 'az' | 'not_az' | null;
}

/** All data access goes through this interface, so another database can implement it. */
export interface Store {
  getSource(id: string): Promise<Source | null>;
  /** Ordered by id. */
  listSources(): Promise<Source[]>;
  /** Keeps a stored OpenAlex id when the input has none. */
  upsertSource(source: SourceInput): Promise<void>;

  /** Stores the id found for a source, so that later runs do not look it up again. */
  setOpenalexSourceId(id: string, openalexSourceId: string): Promise<void>;

  getWork(id: string, options?: VisibilityOptions): Promise<Work | null>;
  /** Newest year first, then by id. */
  listWorks(options?: ListWorksOptions): Promise<Work[]>;
  countWorks(filter?: WorkFilter): Promise<number>;
  /** Throws `WorkIdConflictError` when the derived id already belongs to another work. */
  upsertWork(work: WorkInput): Promise<UpsertWorkResult>;
  /**
   * Makes the stored works exactly these, completely or not at all. Works that did not change are
   * not touched; works that are not in the list are deleted, since they can be built again.
   */
  replaceWorks(entries: WorkEntry[]): Promise<ReplaceWorksResult>;
  /** A reason hides the work, null shows it again. Returns false when the work is unknown. */
  setWorkSuppression(id: string, reason: string | null): Promise<boolean>;

  /** Saves all records or none. A record seen before is replaced. */
  saveHarvestRecords(records: HarvestRecordInput[]): Promise<void>;
  /** Ordered by id. */
  listHarvestRecords(options: ListHarvestRecordsOptions): Promise<HarvestRecord[]>;

  countHarvestRecords(filter: { sourceId: string; sourceApi: RecordOrigin }): Promise<number>;

  /** Returns the id of the new run. */
  startHarvestRun(sourceId: string, api: SourceApi): Promise<string>;
  /**
   * Saves one page of a run together with the cursor of the next page and the counts so far,
   * completely or not at all. A killed process therefore continues exactly after this page.
   */
  saveHarvestPage(
    runId: string,
    records: HarvestRecordInput[],
    progress: { cursor: string | null; counts: Record<string, number> },
  ): Promise<void>;
  /** Marks an unfinished run as running again. Its cursor and counts are kept. */
  resumeHarvestRun(id: string): Promise<void>;
  /** A successful run also updates `lastHarvestedAt` of its source. */
  finishHarvestRun(id: string, result: HarvestRunResult): Promise<void>;
  /** Oldest first. */
  listHarvestRuns(sourceId: string): Promise<HarvestRun[]>;

  /** Makes the stored reviews exactly these. */
  replaceLanguageReviews(reviews: LanguageReview[]): Promise<void>;
  upsertLanguageReview(review: LanguageReview): Promise<void>;
  listLanguageReviews(options?: { undecidedOnly?: boolean }): Promise<LanguageReview[]>;

  close(): Promise<void>;
}
